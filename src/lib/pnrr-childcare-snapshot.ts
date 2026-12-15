import "server-only";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import rawMeta from "@/data/generated/pnrr-childcare.meta.json";
import {
  assertPnrrChildcareReconciliation,
  assertPnrrChildcareData,
  assertPnrrChildcareMeta,
  type PnrrChildcareData,
  type PnrrChildcareProject,
} from "@/lib/data/pnrr-childcare-contract";
import {
  PnrrTextIndex,
  buildTerritoryIndex,
  normalizedPnrrSearch,
  normalizedPnrrTerritoryName,
  sliceBitsetPage,
  sliceIdsPage,
  type TerritoryIndex,
} from "@/lib/pnrr-childcare-search-index";

export const pnrrChildcareMeta = assertPnrrChildcareMeta(rawMeta);

const EN_COLLATOR = new Intl.Collator("en");
const INDEX_PATH = join(process.cwd(), "src/data/generated/pnrr-childcare.index.json");
const DETAILS_DIR = join(process.cwd(), "src/data/generated/pnrr-childcare/details");
const MAX_INDEX_BYTES = 8 * 1024 * 1024;
const MAX_DETAIL_SHARD_BYTES = 1024 * 1024;

type PnrrChildcareProjectStub = Omit<PnrrChildcareProject, "tenders" | "awardees">;
type ProcurementDetail = Pick<PnrrChildcareProject, "tenders" | "awardees">;

type PnrrChildcareIndexArtifact = Readonly<{
  schemaVersion: number;
  dataset: string;
  submeasure: PnrrChildcareData["submeasure"];
  referenceDate: string;
  projectCount: number;
  projects: readonly PnrrChildcareProjectStub[];
}>;

let loadedData: PnrrChildcareData | null = null;
let loadedStubs: readonly PnrrChildcareProjectStub[] | null = null;
const procurementShardCache = new Map<string, Readonly<Record<string, ProcurementDetail>>>();
const materializedProjectCache = new Map<string, PnrrChildcareProject>();
let cachedStubsByCup: Map<string, PnrrChildcareProjectStub> | null = null;
let cachedMunicipalityIndices: Readonly<{
  projectsByImplementerTaxCode: Map<string, PnrrChildcareProjectStub[]>;
  projectsByLocationMunicipality: Map<string, PnrrChildcareProjectStub[]>;
  implementerTaxCodesByEntityName: Map<string, Set<string>>;
}> | null = null;
let cachedTerritoryIndex: TerritoryIndex | null = null;
let cachedTerritoryScratch: Uint32Array | null = null;
let cachedTextIndex: PnrrTextIndex | null = null;

function loadProcurementShard(shardKey: string): Readonly<Record<string, ProcurementDetail>> {
  const cached = procurementShardCache.get(shardKey);
  if (cached) return cached;
  const path = join(DETAILS_DIR, `${shardKey}.json.gz`);
  const compressed = readFileSync(path);
  if (compressed.length > MAX_DETAIL_SHARD_BYTES) {
    throw new Error(`Shard PNRR asili ${shardKey} oltre il budget runtime`);
  }
  const raw = gunzipSync(compressed, { maxOutputLength: MAX_DETAIL_SHARD_BYTES });
  const parsed = JSON.parse(raw.toString("utf8")) as Record<string, ProcurementDetail>;
  procurementShardCache.set(shardKey, parsed);
  return parsed;
}

function materializeProject(stub: PnrrChildcareProjectStub): PnrrChildcareProject {
  const cached = materializedProjectCache.get(stub.cup);
  if (cached) return cached;
  const shardKey = stub.cup.slice(0, 2).toUpperCase();
  const detail = loadProcurementShard(shardKey)[stub.cup];
  if (!detail) throw new Error(`Dettaglio PNRR asili assente per CUP ${stub.cup}`);
  const project = { ...stub, ...detail };
  materializedProjectCache.set(stub.cup, project);
  return project;
}

function ensureIndexLoaded(): readonly PnrrChildcareProjectStub[] {
  if (loadedStubs !== null) return loadedStubs;
  const index = readJsonSnapshot(INDEX_PATH, MAX_INDEX_BYTES) as PnrrChildcareIndexArtifact;
  if (index.schemaVersion !== 1 || index.dataset !== "pnrr_asili") {
    throw new Error("Index PNRR asili: schema non valido");
  }
  if (index.referenceDate !== pnrrChildcareMeta.referenceDate) {
    throw new Error("Index PNRR asili: data di riferimento non riconciliata");
  }
  if (index.projectCount !== pnrrChildcareMeta.coverage.uniqueProjects) {
    throw new Error("Index PNRR asili: conteggio progetti non riconciliato");
  }
  loadedStubs = index.projects;
  return loadedStubs;
}

function ensureLoaded(): PnrrChildcareData {
  if (loadedData !== null) return loadedData;
  const stubs = ensureIndexLoaded();
  const projects = stubs.map((stub) => materializeProject(stub));
  const data = assertPnrrChildcareData({
    schemaVersion: 1,
    dataset: "pnrr_asili",
    submeasure: pnrrChildcareMeta.submeasure,
    referenceDate: pnrrChildcareMeta.referenceDate,
    projects,
  });
  assertPnrrChildcareReconciliation(data, pnrrChildcareMeta);
  loadedData = data;
  Object.defineProperties(pnrrChildcareData, {
    schemaVersion: { value: data.schemaVersion, enumerable: true, writable: true, configurable: true },
    dataset: { value: data.dataset, enumerable: true, writable: true, configurable: true },
    submeasure: { value: data.submeasure, enumerable: true, writable: true, configurable: true },
    referenceDate: { value: data.referenceDate, enumerable: true, writable: true, configurable: true },
    projects: { value: data.projects, enumerable: true, writable: true, configurable: true },
  });
  return data;
}

// Lazily materialises projects from the lightweight index + per-shard procurement detail.
// Meta-only consumers (/coesione) never touch the index; list/API routes load stubs first.
export const pnrrChildcareData: PnrrChildcareData = Object.defineProperties({} as PnrrChildcareData, {
  schemaVersion: { get: () => 1, enumerable: true, configurable: true },
  dataset: { get: () => "pnrr_asili" as const, enumerable: true, configurable: true },
  submeasure: { get: () => pnrrChildcareMeta.submeasure, enumerable: true, configurable: true },
  referenceDate: { get: () => pnrrChildcareMeta.referenceDate, enumerable: true, configurable: true },
  projects: { get: () => ensureLoaded().projects, enumerable: true, configurable: true },
});

function getStubsByCup(): Map<string, PnrrChildcareProjectStub> {
  if (cachedStubsByCup !== null) return cachedStubsByCup;
  const stubs = ensureIndexLoaded();
  const map = new Map<string, PnrrChildcareProjectStub>();
  for (let i = 0; i < stubs.length; i += 1) {
    const stub = stubs[i]!;
    map.set(stub.cup, stub);
  }
  cachedStubsByCup = map;
  return map;
}

function entityNameKeys(rawName: string): readonly string[] {
  const normalized = normalizedPnrrTerritoryName(rawName);
  if (!normalized) return [];
  const keys = new Set<string>([normalized]);
  const stripped = normalized
    .replace(/^COMUNE DI\s+/, "")
    .replace(/^CITTA['’]?\s+DI\s+/, "")
    .replace(/^CITTA\s+DI\s+/, "")
    .trim();
  if (stripped) keys.add(stripped);
  if (stripped === "ROMA" || normalized === "ROMA CAPITALE") {
    keys.add("ROMA");
    keys.add("ROMA CAPITALE");
  }
  return [...keys];
}

function getMunicipalityIndices() {
  if (cachedMunicipalityIndices !== null) return cachedMunicipalityIndices;
  const projects = ensureIndexLoaded();
  const projectsByImplementerTaxCode = new Map<string, PnrrChildcareProjectStub[]>();
  const projectsByLocationMunicipality = new Map<string, PnrrChildcareProjectStub[]>();
  const implementerTaxCodesByEntityName = new Map<string, Set<string>>();

  for (let i = 0; i < projects.length; i += 1) {
    const project = projects[i];
    const taxCode = project.implementer.taxCode?.trim();
    if (taxCode) {
      let list = projectsByImplementerTaxCode.get(taxCode);
      if (!list) {
        list = [];
        projectsByImplementerTaxCode.set(taxCode, list);
      }
      list.push(project);
      if (project.implementer.name) {
        const keys = entityNameKeys(project.implementer.name);
        for (let k = 0; k < keys.length; k += 1) {
          const key = keys[k];
          let codes = implementerTaxCodesByEntityName.get(key);
          if (!codes) {
            codes = new Set<string>();
            implementerTaxCodesByEntityName.set(key, codes);
          }
          codes.add(taxCode);
        }
      }
    }
    const locations = project.locations;
    for (let li = 0; li < locations.length; li += 1) {
      const municipality = locations[li].municipality;
      if (!municipality) continue;
      const keys = entityNameKeys(municipality);
      for (let k = 0; k < keys.length; k += 1) {
        const key = keys[k];
        let list = projectsByLocationMunicipality.get(key);
        if (!list) {
          list = [];
          projectsByLocationMunicipality.set(key, list);
        }
        list.push(project);
      }
    }
  }

  cachedMunicipalityIndices = {
    projectsByImplementerTaxCode,
    projectsByLocationMunicipality,
    implementerTaxCodesByEntityName,
  };
  return cachedMunicipalityIndices;
}

function getTerritoryIndex(): TerritoryIndex {
  if (cachedTerritoryIndex !== null) return cachedTerritoryIndex;
  const index = buildTerritoryIndex(ensureIndexLoaded() as readonly PnrrChildcareProject[]);
  cachedTerritoryIndex = index;
  cachedTerritoryScratch = new Uint32Array(index.wordCount);
  return index;
}

// Only validated snapshot references enter this index; user queries are never retained.
// A new snapshot/module has new project references and builds its own index.
function getTextIndex(): PnrrTextIndex {
  if (cachedTextIndex !== null) return cachedTextIndex;
  const index = new PnrrTextIndex(ensureIndexLoaded() as readonly PnrrChildcareProject[]);
  cachedTextIndex = index;
  return index;
}

export type PnrrChildcareQuery = {
  cup?: string;
  query?: string;
  region?: string;
  province?: string;
  limit?: number;
  offset?: number;
};

export class PnrrChildcareQueryError extends Error {
  readonly code: "invalid" | "not_found";

  constructor(
    message: string,
    code: "invalid" | "not_found" = "invalid",
  ) {
    super(message);
    this.name = "PnrrChildcareQueryError";
    this.code = code;
  }
}

function normalizedCup(value: string): string {
  if (typeof value !== "string") throw new PnrrChildcareQueryError("CUP non valido: testo atteso.");
  const cup = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{15}$/.test(cup)) throw new PnrrChildcareQueryError("CUP non valido: sono richiesti 15 caratteri alfanumerici.");
  return cup;
}

function boundedFilter(value: string | undefined, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new PnrrChildcareQueryError(`${field} deve essere testo.`);
  const normalized = value.trim();
  if (normalized.length > 200) throw new PnrrChildcareQueryError(`${field} supera il limite di 200 caratteri.`);
  return normalized || undefined;
}

function boundedInteger(value: number | undefined, fallback: number, minimum: number, maximum: number, field: string): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new PnrrChildcareQueryError(`${field} deve essere un intero tra ${minimum} e ${maximum}.`);
  }
  return value;
}

export function getPnrrChildcareProject(rawCup: string): PnrrChildcareProject | null {
  const stub = getStubsByCup().get(normalizedCup(rawCup));
  return stub ? materializeProject(stub) : null;
}

export function getPnrrChildcareProjectsByImplementerTaxCode(
  rawTaxCode: string,
): readonly PnrrChildcareProject[] {
  const taxCode = rawTaxCode.trim();
  if (!/^\d{11}$/.test(taxCode)) return [];
  const stubs = getMunicipalityIndices().projectsByImplementerTaxCode.get(taxCode) ?? [];
  return stubs.map((stub) => materializeProject(stub));
}

/**
 * Official ReGiS/Italia Domani often publish a municipal CF that differs from
 * the current SIOPE/IPA fiscal code (e.g. Roma Capitale). Resolve alternate
 * implementer codes by exact entity-name match on the committed snapshot.
 */
export function getPnrrImplementerTaxCodesForMunicipality(
  taxCode: string,
  entityName: string,
): readonly string[] {
  const codes = new Set<string>();
  const primary = taxCode.trim();
  if (/^\d{11}$/.test(primary)) codes.add(primary);
  const { implementerTaxCodesByEntityName } = getMunicipalityIndices();
  for (const key of entityNameKeys(entityName)) {
    for (const code of implementerTaxCodesByEntityName.get(key) ?? []) codes.add(code);
  }
  return [...codes].sort();
}

/**
 * Childcare projects localised on the municipality by official place name.
 * Municipality codes in the snapshot are not ISTAT-6; name match is the
 * fail-closed join available without inventing geography.
 */
export function getPnrrChildcareProjectsForMunicipality(input: Readonly<{
  taxCode: string;
  entityName: string;
}>): readonly PnrrChildcareProject[] {
  const { projectsByImplementerTaxCode, projectsByLocationMunicipality } = getMunicipalityIndices();
  const byCup = new Map<string, PnrrChildcareProjectStub>();
  for (const code of getPnrrImplementerTaxCodesForMunicipality(input.taxCode, input.entityName)) {
    for (const stub of projectsByImplementerTaxCode.get(code) ?? []) {
      byCup.set(stub.cup, stub);
    }
  }
  for (const key of entityNameKeys(input.entityName)) {
    for (const stub of projectsByLocationMunicipality.get(key) ?? []) {
      byCup.set(stub.cup, stub);
    }
  }
  return [...byCup.values()]
    .map((stub) => materializeProject(stub))
    .sort((left, right) => EN_COLLATOR.compare(left.cup, right.cup));
}

export function awardeesForTender(project: PnrrChildcareProject, tender: PnrrChildcareProject["tenders"][number]) {
  const cig = tender.cig;
  const internalCode = tender.internalProcedureCode;
  const userCode = tender.userProcedureCode;
  if (cig === null && internalCode === null && userCode === null) return [];
  const awardees = project.awardees;
  const matched: PnrrChildcareProject["awardees"] = [];
  for (let i = 0; i < awardees.length; i += 1) {
    const awardee = awardees[i];
    if (
      awardee.cig === cig &&
      awardee.internalProcedureCode === internalCode &&
      awardee.userProcedureCode === userCode
    ) {
      matched.push(awardee);
    }
  }
  return matched;
}

export function queryPnrrChildcare(query: PnrrChildcareQuery = {}) {
  const limit = boundedInteger(query.limit, 24, 1, 100, "limit");
  const offset = boundedInteger(query.offset, 0, 0, 100_000, "offset");
  if (query.cup && (query.query || query.region || query.province)) {
    throw new PnrrChildcareQueryError("Con cup non usare anche q, region o province.");
  }

  let total = 0;
  let page: PnrrChildcareProject[];
  const stubs = ensureIndexLoaded();
  const catalog = stubs as readonly PnrrChildcareProject[];

  if (query.cup) {
    const cup = normalizedCup(query.cup);
    const stub = getStubsByCup().get(cup);
    if (!stub) throw new PnrrChildcareQueryError(`Nessun progetto trovato per il CUP ${cup}.`, "not_found");
    total = 1;
    page = offset === 0 ? [materializeProject(stub)] : [];
  } else {
    const term = boundedFilter(query.query, "q");
    const region = boundedFilter(query.region, "region");
    const province = boundedFilter(query.province, "province");
    const normalizedTerm = term ? normalizedPnrrSearch(term) : "";
    const normalizedRegion = region ? normalizedPnrrSearch(region) : "";
    const normalizedProvince = province ? normalizedPnrrSearch(province) : "";

    let filterBits: Uint32Array | null = null;
    let regionIds: Uint16Array | undefined;
    let provinceIds: Uint16Array | undefined;
    let emptyTerritory = false;

    if (normalizedRegion || normalizedProvince) {
      const territory = getTerritoryIndex();
      let rBits: Uint32Array | undefined;
      let pBits: Uint32Array | undefined;
      if (normalizedRegion) {
        rBits = territory.regionBits.get(normalizedRegion);
        if (!rBits) emptyTerritory = true;
        else if (!normalizedTerm) regionIds = territory.regionIds.get(normalizedRegion);
      }
      if (!emptyTerritory && normalizedProvince) {
        pBits = territory.provinceBits.get(normalizedProvince);
        if (!pBits) emptyTerritory = true;
        else if (!normalizedTerm) provinceIds = territory.provinceIds.get(normalizedProvince);
      }
      if (!emptyTerritory) {
        if (rBits && pBits) {
          const combined = cachedTerritoryScratch!;
          let any = 0;
          for (let w = 0; w < territory.wordCount; w += 1) {
            const v = rBits[w] & pBits[w];
            combined[w] = v;
            any |= v;
          }
          if (any === 0) emptyTerritory = true;
          else filterBits = combined;
        } else {
          filterBits = (rBits ?? pBits) ?? null;
        }
      }
    }

    if (emptyTerritory) {
      total = 0;
      page = [];
    } else if (!normalizedTerm) {
      if (regionIds && provinceIds) {
        const res = sliceBitsetPage(filterBits!, catalog, offset, limit);
        total = res.total;
        page = res.page;
      } else if (regionIds) {
        const res = sliceIdsPage(regionIds, catalog, offset, limit);
        total = res.total;
        page = res.page;
      } else if (provinceIds) {
        const res = sliceIdsPage(provinceIds, catalog, offset, limit);
        total = res.total;
        page = res.page;
      } else {
        total = stubs.length;
        page = catalog.slice(offset, offset + limit);
      }
    } else {
      const res = getTextIndex().query(normalizedTerm, filterBits, offset, limit);
      total = res.total;
      page = res.page;
    }
  }

  page = page.map((project) =>
    "tenders" in project ? project : materializeProject(project as PnrrChildcareProjectStub),
  );

  return {
    dataset: "pnrr_asili" as const,
    referenceDate: pnrrChildcareMeta.referenceDate,
    query: { ...query, limit, offset },
    pagination: { total, limit, offset, returned: page.length },
    data: page,
    coverage: pnrrChildcareMeta.coverage,
    totals: pnrrChildcareMeta.totals,
    methodology: pnrrChildcareMeta.methodology,
    provenance: pnrrChildcareMeta.source,
  };
}
