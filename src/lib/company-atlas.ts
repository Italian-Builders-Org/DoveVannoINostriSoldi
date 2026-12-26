import "server-only";

import { join } from "node:path";
import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import type {
  CompanyAtlasMetric,
  CompanyAtlasObservation,
  CompanyAtlasSnapshot,
  CompanyAtlasSource,
} from "@/lib/company-atlas-contract";
import { createCompanyAtlasObservationIndex } from "@/lib/company-atlas-index";

export const COMPANY_ATLAS_ALL = "all" as const;

export const COMPANY_ATLAS_METRICS = [
  {
    id: "active_enterprises",
    label: "Imprese attive",
    shortLabel: "Imprese attive",
    unit: "sedi di impresa",
    sourceId: "active-stock",
    periodKey: "activeStock",
    description: "Stock mensile delle sedi di impresa attive.",
  },
  {
    id: "employees",
    label: "Addetti",
    shortLabel: "Addetti",
    unit: "addetti",
    sourceId: "workforce",
    periodKey: "workforce",
    description: "Addetti aggregati al livello regionale e di sezione ATECO.",
  },
  {
    id: "active_local_units",
    label: "Localizzazioni attive",
    shortLabel: "Localizzazioni",
    unit: "localizzazioni",
    sourceId: "workforce",
    periodKey: "workforce",
    description: "Localizzazioni attive aggregate al livello regionale e di sezione ATECO.",
  },
  {
    id: "production_value_band_count",
    label: "Fasce di valore della produzione",
    shortLabel: "Valore della produzione",
    unit: "unità nei bilanci",
    sourceId: "production-value",
    periodKey: "productionValue",
    description: "Numero di unità attive per fascia di valore della produzione dichiarata nei bilanci.",
  },
] as const satisfies ReadonlyArray<{
  id: CompanyAtlasMetric;
  label: string;
  shortLabel: string;
  unit: string;
  sourceId: keyof CompanyAtlasSnapshot["sources"];
  periodKey: keyof CompanyAtlasSnapshot["periods"];
  description: string;
}>;

export type CompanyAtlasMetricId = (typeof COMPANY_ATLAS_METRICS)[number]["id"];

export type CompanyAtlasFilters = Readonly<{
  metric?: string;
  period?: string;
  region?: string;
  sector?: string;
  band?: string;
}>;

export type CompanyAtlasPoint = Readonly<{
  code: string;
  name: string;
  value: number | null;
}>;

export type CompanyAtlasSectorPoint = Readonly<{
  code: string;
  label: string;
  value: number | null;
}>;

export type CompanyAtlasView = Readonly<{
  metric: CompanyAtlasMetricId;
  metricLabel: string;
  metricUnit: string;
  metricDescription: string;
  period: string;
  periodLabel: string;
  region: string;
  sector: string;
  band: string;
  selectedRegion: CompanyAtlasPoint | null;
  selectedSectorLabel: string;
  selectedBandLabel: string;
  nationalValue: number | null;
  regionPoints: CompanyAtlasPoint[];
  ranking: CompanyAtlasPoint[];
  sectorBreakdown: CompanyAtlasSectorPoint[];
  sources: CompanyAtlasSource[];
  caveats: string[];
  matchedObservationCount: number;
}>;

export type CompanyAtlasDatasetId =
  | "company_active_enterprises"
  | "company_workforce"
  | "company_production_value_bands";

export type CompanyAtlasDatasetQuery = Readonly<{
  dataset: CompanyAtlasDatasetId;
  period?: string;
  region?: string;
  sector?: string;
  band?: string;
  limit?: number;
  offset?: number;
}>;

// --------------------------------------------------------------------------- //
// Strict fail-closed snapshot validator matching company-atlas-contract.ts
// --------------------------------------------------------------------------- //

const EXPECTED_REGION_CODES = [
  "01", "02", "03", "04", "05", "06", "07", "08", "09", "10",
  "11", "12", "13", "14", "15", "16", "17", "18", "19", "20",
] as const;
const EXPECTED_REGION_SET = new Set<string>(EXPECTED_REGION_CODES);
const EXPECTED_SECTOR_CODES = [
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L",
  "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "X",
] as const;
const EXPECTED_SECTOR_SET = new Set<string>(EXPECTED_SECTOR_CODES);
const EXPECTED_SOURCE_KEYS = ["active-stock", "workforce", "production-value"] as const;
const WORKFORCE_PERIOD = "2026-Q2";
const WORKFORCE_ROWS = 118_673;
const WORKFORCE_EMPLOYEES = 19_490_025;
const WORKFORCE_LOCAL_UNITS = 6_394_474;
const RE_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const RE_TWO_DIGITS = /^\d{2}$/;

const ROOT_KEYS = [
  "schemaVersion", "generatedAt", "observationType", "geographyVersion",
  "atecoVersion", "sources", "periods", "regions", "sectors",
  "productionBands", "observations", "coverage",
] as const;
const SOURCE_KEYS = [
  "id", "label", "url", "publisher", "license", "updatedAt",
  "observedAt", "cadence", "coverage", "caveat",
] as const;
const COVERAGE_KEYS = [
  "activeStockObservations", "activeStockNullValues", "workforceRowsRead",
  "workforceRowsAccepted", "workforceRegionCount", "workforceSectorCount",
  "workforceRegionSectorCells", "workforceObservedCells", "workforceMissingCells",
  "workforceNullObservations", "workforceEmployeesTotal", "workforceLocalUnitsTotal",
  "workforceObservations", "productionValueObservations", "productionValueNullValues",
] as const;

function fail(message: string): never {
  throw new Error(`Company Atlas snapshot non valido: ${message}`);
}

function asStrictObj(value: unknown, expectedKeys: readonly string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label}: oggetto atteso`);
  const rec = value as Record<string, unknown>;
  let count = 0;
  for (const k in rec) {
    if (Object.hasOwn(rec, k)) count += 1;
  }
  if (count !== expectedKeys.length) fail(`${label}: chiavi inattese`);
  for (let i = 0; i < expectedKeys.length; i += 1) {
    if (!Object.hasOwn(rec, expectedKeys[i]!)) fail(`${label}: chiave mancante ${expectedKeys[i]}`);
  }
  return rec;
}

function nonEmptyStr(value: unknown, label: string, maxLen = 0): string {
  if (typeof value !== "string" || value.length === 0 || (maxLen > 0 && value.length > maxLen)) {
    fail(`${label}: stringa non valida`);
  }
  return value;
}

function nonNegInt(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) fail(`${label}: intero >= 0 atteso`);
  return value as number;
}

function validateCompanyAtlasSnapshotFast(raw: unknown): CompanyAtlasSnapshot {
  const root = asStrictObj(raw, ROOT_KEYS, "root");
  if (root.schemaVersion !== 1 || root.observationType !== "aggregate" || root.atecoVersion !== "ATECO 2025") {
    fail("intestazione non valida");
  }
  const generatedAt = nonEmptyStr(root.generatedAt, "generatedAt");
  if (!RE_TIMESTAMP.test(generatedAt)) fail("Timestamp con fuso orario non valido");
  nonEmptyStr(root.geographyVersion, "geographyVersion");

  if (!root.sources || typeof root.sources !== "object" || Array.isArray(root.sources)) fail("sources");
  const sources = root.sources as Record<string, unknown>;
  const sourceKeys = Object.keys(sources);
  if (sourceKeys.length !== EXPECTED_SOURCE_KEYS.length) fail("Le fonti devono essere esattamente quelle dichiarate");
  for (const sid of EXPECTED_SOURCE_KEYS) {
    if (!Object.hasOwn(sources, sid)) fail("Le fonti devono essere esattamente quelle dichiarate");
    const src = asStrictObj(sources[sid], SOURCE_KEYS, `sources.${sid}`);
    if (src.id !== sid || src.observedAt !== generatedAt) {
      fail("Identità o observedAt della fonte divergente dallo snapshot");
    }
    nonEmptyStr(src.label, `sources.${sid}.label`);
    if (typeof src.url !== "string" || !URL.canParse(src.url)) fail(`sources.${sid}.url`);
    nonEmptyStr(src.publisher, `sources.${sid}.publisher`);
    if (src.license !== "CC BY 4.0") fail(`sources.${sid}.license`);
    nonEmptyStr(src.updatedAt, `sources.${sid}.updatedAt`);
    nonEmptyStr(src.cadence, `sources.${sid}.cadence`);
    nonEmptyStr(src.coverage, `sources.${sid}.coverage`);
    nonEmptyStr(src.caveat, `sources.${sid}.caveat`);
  }
  const workforceCaveat = (sources.workforce as CompanyAtlasSource).caveat;
  if (
    !/posizioni previdenziali attive/i.test(workforceCaveat) ||
    !/trimestre precedente/i.test(workforceCaveat) ||
    !/occupazione/i.test(workforceCaveat) ||
    !/istat.*asia/i.test(workforceCaveat)
  ) {
    fail("Caveat ufficiale workforce assente o incompleto");
  }

  const periods = asStrictObj(root.periods, ["activeStock", "workforce", "productionValue"], "periods");
  const validatePeriodList = (list: unknown, exactLen: number, label: string): Array<{ id: string; label: string }> => {
    if (!Array.isArray(list) || (exactLen > 0 ? list.length !== exactLen : list.length < 1)) fail(label);
    for (let i = 0; i < list.length; i += 1) {
      const p = asStrictObj(list[i], ["id", "label"], `${label}[${i}]`);
      nonEmptyStr(p.id, `${label}[${i}].id`, 20);
      nonEmptyStr(p.label, `${label}[${i}].label`);
    }
    return list as Array<{ id: string; label: string }>;
  };
  const activePeriodsList = validatePeriodList(periods.activeStock, 0, "periods.activeStock");
  const workforcePeriodsList = validatePeriodList(periods.workforce, 1, "periods.workforce");
  const productionPeriodsList = validatePeriodList(periods.productionValue, 1, "periods.productionValue");
  if (workforcePeriodsList[0]!.id !== WORKFORCE_PERIOD) {
    fail(`Il periodo workforce deve essere ${WORKFORCE_PERIOD}`);
  }
  const activePeriodSet = new Set<string>();
  const activePeriodIndex = new Map<string, number>();
  for (let i = 0; i < activePeriodsList.length; i += 1) {
    const pid = activePeriodsList[i]!.id;
    if (activePeriodSet.has(pid)) fail("Periodi active-stock duplicati");
    activePeriodSet.add(pid);
    activePeriodIndex.set(pid, i);
  }
  const productionPeriod = productionPeriodsList[0]!.id;

  if (!Array.isArray(root.regions) || root.regions.length !== 20) fail("regions");
  const regionNameByCode = new Map<string, string>();
  const regionIndexByCode = new Map<string, number>();
  for (let i = 0; i < root.regions.length; i += 1) {
    const r = asStrictObj(root.regions[i], ["code", "name"], `regions[${i}]`);
    const code = nonEmptyStr(r.code, `regions[${i}].code`);
    if (!RE_TWO_DIGITS.test(code) || !EXPECTED_REGION_SET.has(code) || regionNameByCode.has(code)) {
      fail("La copertura deve contenere esattamente le 20 regioni attese");
    }
    const name = nonEmptyStr(r.name, `regions[${i}].name`);
    regionNameByCode.set(code, name);
    regionIndexByCode.set(code, i);
  }

  if (!Array.isArray(root.sectors) || root.sectors.length !== 23) fail("sectors");
  const sectorIndexByCode = new Map<string, number>();
  for (let i = 0; i < root.sectors.length; i += 1) {
    const s = asStrictObj(root.sectors[i], ["code", "label"], `sectors[${i}]`);
    const code = nonEmptyStr(s.code, `sectors[${i}].code`, 2);
    if (!EXPECTED_SECTOR_SET.has(code) || sectorIndexByCode.has(code)) {
      fail("La copertura deve contenere esattamente le 23 sezioni ATECO attese");
    }
    nonEmptyStr(s.label, `sectors[${i}].label`);
    sectorIndexByCode.set(code, i);
  }

  if (!Array.isArray(root.productionBands) || root.productionBands.length !== 10) fail("productionBands");
  const bandIndexByCode = new Map<string, number>();
  for (let i = 0; i < root.productionBands.length; i += 1) {
    const b = asStrictObj(root.productionBands[i], ["code", "label"], `productionBands[${i}]`);
    const code = nonEmptyStr(b.code, `productionBands[${i}].code`, 30);
    nonEmptyStr(b.label, `productionBands[${i}].label`);
    bandIndexByCode.set(code, i);
  }

  const coverage = asStrictObj(root.coverage, COVERAGE_KEYS, "coverage");
  for (let i = 0; i < COVERAGE_KEYS.length; i += 1) {
    nonNegInt(coverage[COVERAGE_KEYS[i]!], `coverage.${COVERAGE_KEYS[i]}`);
  }

  if (!Array.isArray(root.observations) || root.observations.length < 1) fail("observations");
  const expectedCellCount = 20 * 23;
  const expectedActiveCount = activePeriodsList.length * expectedCellCount;
  const expectedProductionCount = expectedCellCount * 10;
  const expectedObservationCount = expectedActiveCount + expectedCellCount * 2 + expectedProductionCount;
  if (root.observations.length !== expectedObservationCount) {
    fail(`Cardinalità complessiva inattesa: attese ${expectedObservationCount}`);
  }

  // Dense bit-flags for exact cell coverage & duplicate detection (zero string allocations per row)
  const activeSeen = new Uint8Array(expectedActiveCount);
  const empSeen = new Uint8Array(expectedCellCount);
  const empValues = new Float64Array(expectedCellCount);
  const empIsNull = new Uint8Array(expectedCellCount);
  const luSeen = new Uint8Array(expectedCellCount);
  const luValues = new Float64Array(expectedCellCount);
  const luIsNull = new Uint8Array(expectedCellCount);
  const prodSeen = new Uint8Array(expectedProductionCount);

  let activeStockCount = 0;
  let activeStockNullValues = 0;
  let empCount = 0;
  let luCount = 0;
  let prodCount = 0;
  let productionValueNullValues = 0;

  const observations = root.observations as CompanyAtlasObservation[];
  for (let i = 0; i < observations.length; i += 1) {
    const o = observations[i] as unknown as Record<string, unknown>;
    if (!o || typeof o !== "object" || Array.isArray(o)) fail(`observations[${i}]`);
    const hasBandCode = Object.hasOwn(o, "bandCode") && o.bandCode !== undefined;
    const hasBandLabel = Object.hasOwn(o, "bandLabel") && o.bandLabel !== undefined;
    let keyCount = 0;
    for (const k in o) {
      if (Object.hasOwn(o, k)) keyCount += 1;
    }
    const expectedObsKeys = 11 + (Object.hasOwn(o, "bandCode") ? 1 : 0) + (Object.hasOwn(o, "bandLabel") ? 1 : 0);
    if (keyCount !== expectedObsKeys) fail(`observations[${i}]: chiavi inattese`);
    if (
      o.observationType !== "aggregate" ||
      o.geographyLevel !== "region" ||
      o.atecoVersion !== "ATECO 2025"
    ) {
      fail(`observations[${i}]: metadati non validi`);
    }
    const geoCode = o.geographyCode;
    const regionIdx = typeof geoCode === "string" ? regionIndexByCode.get(geoCode) : undefined;
    const secCode = o.sectorCode;
    const sectorIdx = typeof secCode === "string" ? sectorIndexByCode.get(secCode) : undefined;
    if (regionIdx === undefined || sectorIdx === undefined) {
      fail(`observations[${i}]: Geografia o sezione non dichiarata nel catalogo snapshot`);
    }
    if (o.geographyName !== regionNameByCode.get(geoCode as string)) {
      fail(`observations[${i}]: Nome geografico non coerente con il catalogo`);
    }
    nonEmptyStr(o.sectorLabel, `observations[${i}].sectorLabel`);
    const period = nonEmptyStr(o.period, `observations[${i}].period`, 20);
    const val = o.value;
    if (val !== null && (!Number.isSafeInteger(val) || (val as number) < 0)) {
      fail(`observations[${i}].value`);
    }
    if (hasBandCode) nonEmptyStr(o.bandCode, `observations[${i}].bandCode`, 30);
    if (hasBandLabel) nonEmptyStr(o.bandLabel, `observations[${i}].bandLabel`);

    const cellIdx = regionIdx * 23 + sectorIdx;
    const sourceId = o.sourceId;
    const metric = o.metric;
    if (sourceId === "active-stock") {
      if (metric !== "active_enterprises" || hasBandCode) fail(`observations[${i}]: Schema active-stock non coerente`);
      const pIdx = activePeriodIndex.get(period);
      if (pIdx === undefined) fail(`observations[${i}]: periodo active-stock non dichiarato`);
      const slot = pIdx * expectedCellCount + cellIdx;
      if (activeSeen[slot]) fail(`observations[${i}]: Osservazione duplicata`);
      activeSeen[slot] = 1;
      activeStockCount += 1;
      if (val === null) activeStockNullValues += 1;
    } else if (sourceId === "workforce") {
      if ((metric !== "employees" && metric !== "active_local_units") || hasBandCode || period !== WORKFORCE_PERIOD) {
        fail(`observations[${i}]: Schema workforce non coerente`);
      }
      if (metric === "employees") {
        if (empSeen[cellIdx]) fail(`observations[${i}]: Osservazione duplicata`);
        empSeen[cellIdx] = 1;
        empCount += 1;
        if (val === null) empIsNull[cellIdx] = 1;
        else empValues[cellIdx] = val as number;
      } else {
        if (luSeen[cellIdx]) fail(`observations[${i}]: Osservazione duplicata`);
        luSeen[cellIdx] = 1;
        luCount += 1;
        if (val === null) luIsNull[cellIdx] = 1;
        else luValues[cellIdx] = val as number;
      }
    } else if (sourceId === "production-value") {
      const bandIdx = hasBandCode ? bandIndexByCode.get(o.bandCode as string) : undefined;
      if (metric !== "production_value_band_count" || bandIdx === undefined || period !== productionPeriod) {
        fail(`observations[${i}]: Schema production-value non coerente`);
      }
      const slot = cellIdx * 10 + bandIdx;
      if (prodSeen[slot]) fail(`observations[${i}]: Osservazione duplicata`);
      prodSeen[slot] = 1;
      prodCount += 1;
      if (val === null) productionValueNullValues += 1;
    } else {
      fail(`observations[${i}].sourceId`);
    }
  }

  if (activeStockCount !== expectedActiveCount) fail("Cardinalità active-stock inattesa");
  if (empCount !== expectedCellCount || luCount !== expectedCellCount) fail("Cardinalità workforce inattesa");
  if (prodCount !== expectedProductionCount) fail("Cardinalità production-value inattesa");

  let workforceObservedCells = 0;
  let workforceMissingCells = 0;
  let workforceNullObservations = 0;
  let workforceEmployeesTotal = 0;
  let workforceLocalUnitsTotal = 0;
  for (let c = 0; c < expectedCellCount; c += 1) {
    if (!empSeen[c] || !luSeen[c]) fail("Cella workforce incompleta");
    const eNull = empIsNull[c] === 1;
    const lNull = luIsNull[c] === 1;
    if (eNull !== lNull) fail("Null workforce parziale");
    if (eNull) {
      workforceMissingCells += 1;
      workforceNullObservations += 2;
    } else {
      workforceObservedCells += 1;
      workforceEmployeesTotal += empValues[c]!;
      workforceLocalUnitsTotal += luValues[c]!;
    }
  }
  if (workforceEmployeesTotal !== WORKFORCE_EMPLOYEES || workforceLocalUnitsTotal !== WORKFORCE_LOCAL_UNITS) {
    fail("Totali workforce non riconciliati con la release ufficiale");
  }

  const expectedCoverage: Record<string, number> = {
    activeStockObservations: expectedActiveCount,
    activeStockNullValues,
    workforceRowsRead: WORKFORCE_ROWS,
    workforceRowsAccepted: WORKFORCE_ROWS,
    workforceRegionCount: 20,
    workforceSectorCount: 23,
    workforceRegionSectorCells: expectedCellCount,
    workforceObservedCells,
    workforceMissingCells,
    workforceNullObservations,
    workforceEmployeesTotal: WORKFORCE_EMPLOYEES,
    workforceLocalUnitsTotal: WORKFORCE_LOCAL_UNITS,
    workforceObservations: expectedCellCount * 2,
    productionValueObservations: expectedProductionCount,
    productionValueNullValues,
  };
  for (const [k, expected] of Object.entries(expectedCoverage)) {
    if (coverage[k] !== expected) fail(`coverage.${k}: atteso ${expected}`);
  }

  return raw as CompanyAtlasSnapshot;
}

// --------------------------------------------------------------------------- //
// Lazy snapshot state and indexes
// --------------------------------------------------------------------------- //

const metricById = new Map(COMPANY_ATLAS_METRICS.map((metric) => [metric.id, metric]));
const IT_BASE_COLLATOR = new Intl.Collator("it", { sensitivity: "base" });

type LoadedCompanyAtlas = {
  snapshot: CompanyAtlasSnapshot;
  regionByCode: Map<string, CompanyAtlasSnapshot["regions"][number]>;
  sectorByCode: Map<string, CompanyAtlasSnapshot["sectors"][number]>;
  bandByCode: Map<string, CompanyAtlasSnapshot["productionBands"][number]>;
  periodByMetricAndId: Map<string, Map<string, string>>;
  byMetricPeriod: Map<string, CompanyAtlasObservation[]>;
  fullIndex: ReturnType<typeof createCompanyAtlasObservationIndex> | null;
};

let loadedAtlas: LoadedCompanyAtlas | null = null;

function getLoadedAtlas(): LoadedCompanyAtlas {
  if (loadedAtlas) return loadedAtlas;
  const snapshot = readCachedJsonSnapshot(
    "company-atlas-snapshot",
    join(process.cwd(), "src/data/generated/company-atlas-snapshot.json"),
    16 * 1024 * 1024,
    validateCompanyAtlasSnapshotFast,
  );
  const regionByCode = new Map(snapshot.regions.map((region) => [region.code, region]));
  const sectorByCode = new Map(snapshot.sectors.map((sector) => [sector.code, sector]));
  const bandByCode = new Map(snapshot.productionBands.map((band) => [band.code, band]));
  const periodByMetricAndId = new Map<string, Map<string, string>>();
  for (const m of COMPANY_ATLAS_METRICS) {
    const opts = snapshot.periods[m.periodKey];
    periodByMetricAndId.set(m.id, new Map(opts.map((p) => [p.id, p.label])));
  }
  const byMetricPeriod = new Map<string, CompanyAtlasObservation[]>();
  const obs = snapshot.observations;
  for (let i = 0; i < obs.length; i += 1) {
    const row = obs[i]!;
    const key = `${row.metric}\u001f${row.period}`;
    let bucket = byMetricPeriod.get(key);
    if (!bucket) {
      bucket = [];
      byMetricPeriod.set(key, bucket);
    }
    bucket.push(row);
  }
  loadedAtlas = {
    snapshot,
    regionByCode,
    sectorByCode,
    bandByCode,
    periodByMetricAndId,
    byMetricPeriod,
    fullIndex: null,
  };
  return loadedAtlas;
}

function getObservationIndex() {
  const atlas = getLoadedAtlas();
  return atlas.fullIndex ??= createCompanyAtlasObservationIndex(atlas.snapshot.observations);
}

function metricDefinition(metric: string | undefined) {
  return metricById.get(metric as CompanyAtlasMetricId) ?? metricById.get("active_enterprises")!;
}

function periodOptions(metric: CompanyAtlasMetricId) {
  const definition = metricById.get(metric)!;
  return getLoadedAtlas().snapshot.periods[definition.periodKey];
}

function normalizeValue(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed && trimmed.length <= 80 ? trimmed : fallback;
}

function normalizeRegion(value: string | undefined): string {
  const normalized = normalizeValue(value, COMPANY_ATLAS_ALL);
  if (normalized === COMPANY_ATLAS_ALL) return normalized;
  const atlas = getLoadedAtlas();
  const byCode = atlas.regionByCode.get(normalized);
  if (byCode) return byCode.code;
  const regions = atlas.snapshot.regions;
  for (let i = 0; i < regions.length; i += 1) {
    const region = regions[i]!;
    if (IT_BASE_COLLATOR.compare(region.name, normalized) === 0) return region.code;
  }
  return COMPANY_ATLAS_ALL;
}

function normalizeSector(value: string | undefined): string {
  const normalized = normalizeValue(value, COMPANY_ATLAS_ALL).toUpperCase();
  return getLoadedAtlas().sectorByCode.has(normalized) ? normalized : COMPANY_ATLAS_ALL;
}

function normalizeBand(value: string | undefined): string {
  const normalized = normalizeValue(value, COMPANY_ATLAS_ALL);
  return getLoadedAtlas().bandByCode.has(normalized) ? normalized : COMPANY_ATLAS_ALL;
}

function normalizePeriod(metric: CompanyAtlasMetricId, value: string | undefined): string {
  const atlas = getLoadedAtlas();
  if (value && atlas.periodByMetricAndId.get(metric)!.has(value)) return value;
  const options = periodOptions(metric);
  return options[options.length - 1]!.id;
}

function observationsForMetrics(
  metrics: readonly CompanyAtlasMetric[],
  period: string,
  region: string,
  sector: string,
  band: string,
): readonly CompanyAtlasObservation[] {
  return getObservationIndex().selectMany(metrics, period, region, sector, band);
}

function periodLabel(metric: CompanyAtlasMetricId, period: string): string {
  return getLoadedAtlas().periodByMetricAndId.get(metric)?.get(period) ?? period;
}

function sourceForMetric(metric: CompanyAtlasMetricId): CompanyAtlasSource {
  const sourceId = metricById.get(metric)!.sourceId;
  return getLoadedAtlas().snapshot.sources[sourceId];
}

function caveatsFor(metric: CompanyAtlasMetricId): string[] {
  const source = sourceForMetric(metric);
  const common = "Il POC espone soltanto aggregati regionali: non contiene nomi, identificativi o ricavi esatti di singole aziende.";
  return metric === "production_value_band_count"
    ? [source.caveat, common]
    : [source.caveat, common];
}

export function normalizeCompanyAtlasFilters(filters: CompanyAtlasFilters = {}) {
  const definition = metricDefinition(filters.metric);
  const metric = definition.id;
  return {
    metric,
    period: normalizePeriod(metric, filters.period),
    region: normalizeRegion(filters.region),
    sector: normalizeSector(filters.sector),
    band: metric === "production_value_band_count" ? normalizeBand(filters.band) : COMPANY_ATLAS_ALL,
  } as const;
}

const MAX_VIEW_CACHE = 512;
const viewCache = new Map<string, CompanyAtlasView>();

export function getCompanyAtlasView(filters: CompanyAtlasFilters = {}): CompanyAtlasView {
  const normalized = normalizeCompanyAtlasFilters(filters);
  const cacheKey = `${normalized.metric}\u0000${normalized.period}\u0000${normalized.region}\u0000${normalized.sector}\u0000${normalized.band}`;
  const cachedView = viewCache.get(cacheKey);
  if (cachedView) return cachedView;

  const atlas = getLoadedAtlas();
  const definition = metricById.get(normalized.metric)!;
  const bucket = atlas.byMetricPeriod.get(`${normalized.metric}\u001f${normalized.period}`) ?? [];
  const filterRegion = normalized.region;
  const filterSector = normalized.sector;
  const filterBand = normalized.band;

  const valuesByRegion = new Map<string, number | null>();
  const valuesBySector = new Map<string, number | null>();
  let nationalTotal = 0;
  let nationalHasValue = false;
  let matchedObservationCount = 0;

  for (let i = 0; i < bucket.length; i += 1) {
    const row = bucket[i]!;
    if (filterBand !== COMPANY_ATLAS_ALL && row.bandCode !== filterBand) continue;
    const regionMatch = filterRegion === COMPANY_ATLAS_ALL || row.geographyCode === filterRegion;
    const sectorMatch = filterSector === COMPANY_ATLAS_ALL || row.sectorCode === filterSector;

    if (sectorMatch) {
      const code = row.geographyCode;
      if (!valuesByRegion.has(code)) valuesByRegion.set(code, null);
      if (row.value !== null) valuesByRegion.set(code, (valuesByRegion.get(code) ?? 0) + row.value);
    }
    if (regionMatch) {
      const code = row.sectorCode;
      if (!valuesBySector.has(code)) valuesBySector.set(code, null);
      if (row.value !== null) valuesBySector.set(code, (valuesBySector.get(code) ?? 0) + row.value);
    }
    if (regionMatch && sectorMatch) {
      matchedObservationCount += 1;
      if (row.value !== null) {
        nationalTotal += row.value;
        nationalHasValue = true;
      }
    }
  }

  const regionPoints = atlas.snapshot.regions.map((region) => ({
    code: region.code,
    name: region.name,
    value: valuesByRegion.get(region.code) ?? null,
  }));
  const ranking = [...regionPoints].sort((left, right) => (right.value ?? -1) - (left.value ?? -1));
  const sectorBreakdown = atlas.snapshot.sectors
    .map((sector) => ({
      code: sector.code,
      label: sector.label,
      value: valuesBySector.get(sector.code) ?? null,
    }))
    .sort((left, right) => (right.value ?? -1) - (left.value ?? -1));
  const selectedRegion = filterRegion === COMPANY_ATLAS_ALL
    ? null
    : regionPoints.find((region) => region.code === filterRegion) ?? null;
  const selectedSectorLabel = filterSector === COMPANY_ATLAS_ALL
    ? "Tutti i settori"
    : atlas.sectorByCode.get(filterSector)?.label ?? filterSector;
  const selectedBandLabel = filterBand === COMPANY_ATLAS_ALL
    ? "Tutte le fasce"
    : atlas.bandByCode.get(filterBand)?.label ?? filterBand;

  const view: CompanyAtlasView = {
    metric: normalized.metric,
    metricLabel: definition.label,
    metricUnit: definition.unit,
    metricDescription: definition.description,
    period: normalized.period,
    periodLabel: periodLabel(normalized.metric, normalized.period),
    region: filterRegion,
    sector: filterSector,
    band: filterBand,
    selectedRegion,
    selectedSectorLabel,
    selectedBandLabel,
    nationalValue: nationalHasValue ? nationalTotal : null,
    regionPoints,
    ranking,
    sectorBreakdown,
    sources: [sourceForMetric(normalized.metric)],
    caveats: caveatsFor(normalized.metric),
    matchedObservationCount,
  };

  if (viewCache.size >= MAX_VIEW_CACHE) {
    const oldest = viewCache.keys().next().value;
    if (oldest !== undefined) viewCache.delete(oldest);
  }
  viewCache.set(cacheKey, view);
  return view;
}

function resolveDatasetMetric(dataset: CompanyAtlasDatasetId): CompanyAtlasMetric[] {
  switch (dataset) {
    case "company_active_enterprises":
      return ["active_enterprises"];
    case "company_production_value_bands":
      return ["production_value_band_count"];
    case "company_workforce":
      return ["employees", "active_local_units"];
    default:
      throw new Error(`Dataset business non riconosciuto: ${String(dataset)}.`);
  }
}

function datasetCaveat(dataset: CompanyAtlasDatasetId): string {
  if (dataset === "company_production_value_bands") {
    return "Le fasce indicano il valore della produzione dichiarato nei bilanci depositati; non sono ricavi esatti e non identificano singole aziende.";
  }
  return "Le righe sono aggregati regionali per sezione ATECO 2025; non sono un elenco di aziende e non contengono dati personali.";
}

function filterValueIsAll(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === COMPANY_ATLAS_ALL;
}

function validateCompanyAtlasQueryFilters(
  query: CompanyAtlasDatasetQuery,
  metric: CompanyAtlasMetricId,
  normalized: ReturnType<typeof normalizeCompanyAtlasFilters>,
) {
  const atlas = getLoadedAtlas();
  if (query.period !== undefined) {
    const period = query.period.trim();
    if (!period || !atlas.periodByMetricAndId.get(metric)!.has(period)) {
      const available = periodOptions(metric).map((option) => option.id).join(", ");
      throw new Error(`Periodo non disponibile per ${query.dataset}. Periodi validi: ${available}.`);
    }
  }
  if (query.region !== undefined && !filterValueIsAll(query.region) && normalized.region === COMPANY_ATLAS_ALL) {
    throw new Error(`Regione non trovata nell'Atlante Imprese Italia: ${query.region}.`);
  }
  if (query.sector !== undefined && !filterValueIsAll(query.sector) && normalized.sector === COMPANY_ATLAS_ALL) {
    const available = atlas.snapshot.sectors.map((sector) => sector.code).join(", ");
    throw new Error(`Settore ATECO non trovato: ${query.sector}. Codici validi: ${available}.`);
  }
  if (query.band !== undefined && query.dataset !== "company_production_value_bands") {
    throw new Error(`Filtro band non supportato per ${query.dataset}.`);
  }
  if (query.band !== undefined && !filterValueIsAll(query.band) && normalized.band === COMPANY_ATLAS_ALL) {
    const available = atlas.snapshot.productionBands.map((band) => band.code).join(", ");
    throw new Error(`Fascia di valore della produzione non trovata: ${query.band}. Codici validi: ${available}.`);
  }
}

export function queryCompanyAtlasDataset(query: CompanyAtlasDatasetQuery) {
  const metrics = resolveDatasetMetric(query.dataset);
  const metric = metrics[0]!;
  const normalized = normalizeCompanyAtlasFilters({
    metric,
    period: query.period,
    region: query.region,
    sector: query.sector,
    band: query.band,
  });
  validateCompanyAtlasQueryFilters(query, metric, normalized);
  const atlas = getLoadedAtlas();
  const observations = observationsForMetrics(
    metrics,
    normalized.period,
    normalized.region,
    normalized.sector,
    normalized.band,
  );
  const limit = Math.min(100, Math.max(1, Math.trunc(query.limit ?? 50)));
  const offset = Math.min(100_000, Math.max(0, Math.trunc(query.offset ?? 0)));
  const items = observations.slice(offset, offset + limit);
  const sourceIds = [...new Set(observations.map((observation) => observation.sourceId))];
  return {
    schemaVersion: 1,
    dataset: query.dataset,
    observationType: "aggregate",
    geographyLevel: "region",
    atecoVersion: atlas.snapshot.atecoVersion,
    query: {
      period: normalized.period,
      region: normalized.region,
      sector: normalized.sector,
      band: normalized.band,
    },
    pagination: {
      total: observations.length,
      offset,
      limit,
      returned: items.length,
      hasMore: offset + items.length < observations.length,
      nextOffset: offset + items.length < observations.length ? offset + items.length : null,
    },
    data: items,
    provenance: sourceIds.map((sourceId) => atlas.snapshot.sources[sourceId]),
    caveat: datasetCaveat(query.dataset),
  };
}

export function companyAtlasMetricOptions() {
  return COMPANY_ATLAS_METRICS.map(({ id, label, description }) => ({ id, label, description }));
}

export function companyAtlasPeriodOptions(metric: string | undefined) {
  const normalizedMetric = metricDefinition(metric).id;
  return periodOptions(normalizedMetric);
}

export function companyAtlasRegionOptions() {
  return getLoadedAtlas().snapshot.regions;
}

export function companyAtlasSectorOptions() {
  return getLoadedAtlas().snapshot.sectors;
}

export function companyAtlasBandOptions() {
  return getLoadedAtlas().snapshot.productionBands;
}
