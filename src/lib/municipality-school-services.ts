import "server-only";

import spec from "../../scripts/etl/specs/mim-school-services.source.json";
import { ArtifactCache } from "@/lib/data/artifact-cache";
import { readMunicipalityProfileSnapshot, type MunicipalitySchoolRow } from "@/lib/municipality-profile-snapshot";
import {
  getIntegratedPublicDatasetMetadata,
  selectIntegratedSortedDatasetRows,
  trySelectIntegratedSortedDatasetRowsSync,
  type IntegratedDatasetMetadata,
} from "@/lib/integrated-public-view";
import { schoolServicesSource } from "@/lib/mim-school-services-source";
import type { MefIrpefTerritoryRecord } from "@/lib/mef-irpef-snapshot";

export { schoolServicesSource };

type MunicipalIdentity = Extract<MefIrpefTerritoryRecord["territory"], { level: "municipality" }>;

export type MunicipalitySchoolServices =
  | Readonly<{
      status: "available";
      data: Readonly<{
        istatCode: string;
        cadastralCode: string;
        schoolYear: string;
        dataAsOf: string;
        schoolSites: number;
        otherRegistryCodes: number;
        rowId: string;
        dataset: IntegratedDatasetMetadata;
      }>;
    }>
  | Readonly<{
      status: "not_found" | "out_of_scope";
      reason: "no_matching_record" | "outside_source_scope";
      message: string;
    }>;

const EXPECTED_HEADERS_KEY = spec.publicHeaders.join("\n");
const SCHOOL_SOURCE_IDS = [spec.datasetId] as const;
const verifiedSchoolHeaders = new WeakSet<readonly string[]>();

type CachedSchoolResult = Readonly<{
  rowsRef: readonly MunicipalitySchoolRow[];
  datasetRef: IntegratedDatasetMetadata;
  result: MunicipalitySchoolServices;
}>;
const schoolResultCache = new ArtifactCache<CachedSchoolResult>(512, 2 * 1024 * 1024);

function count(value: string | null | undefined): number {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("Conteggio delle sedi scolastiche non valido.");
  }
  const len = value.length;
  const first = value.charCodeAt(0);
  if (first === 0x30) {
    if (len !== 1) throw new Error("Conteggio delle sedi scolastiche non valido.");
    return 0;
  }
  if (first < 0x31 || first > 0x39) {
    throw new Error("Conteggio delle sedi scolastiche non valido.");
  }
  let parsed = first - 0x30;
  for (let i = 1; i < len; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 0x30 || c > 0x39) {
      throw new Error("Conteggio delle sedi scolastiche non valido.");
    }
    parsed = parsed * 10 + (c - 0x30);
  }
  if (!Number.isSafeInteger(parsed) || parsed > spec.expected.sourceRecords) {
    throw new Error("Conteggio delle sedi scolastiche fuori perimetro.");
  }
  return parsed;
}

/** Synchronous warm-path school services lookup when MIM sorted chunk is cached and stat-verified. */
export function tryGetMunicipalitySchoolServicesSync(
  identity: MunicipalIdentity | null,
  signal?: AbortSignal,
  backendOverride?: string,
): MunicipalitySchoolServices | null {
  if (!identity || !/^[0-9]{6}$/.test(identity.code) || !/^[A-Z][0-9]{3}$/.test(identity.cadastralCode)) {
    return {
      status: "not_found",
      reason: "no_matching_record",
      message: "Identità comunale non riconciliata: non è possibile collegare l’anagrafe delle scuole.",
    };
  }
  if (Object.hasOwn(spec.excludedRegions, identity.regionCode)) {
    return {
      status: "out_of_scope",
      reason: "outside_source_scope",
      message: "Il file MIM delle scuole statali esclude Aosta, Trento e Bolzano. Per questo territorio il conteggio non è disponibile.",
    };
  }
  const backend = backendOverride ?? process.env.DVNS_BUILD_DATA_BACKEND ?? process.env.DVNS_DATA_BACKEND ?? "filesystem";
  if (backend !== "filesystem") return null;
  const result = trySelectIntegratedSortedDatasetRowsSync(
    spec.datasetId,
    "Codice ISTAT comune",
    identity.code,
    signal,
    backend,
  );
  if (result === null) return null;
  const cacheKey = `${identity.code}\0${identity.cadastralCode}`;
  const cached = schoolResultCache.get(cacheKey);
  if (cached && cached.rowsRef === result.rows && cached.datasetRef === result.dataset) {
    return cached.result;
  }
  return null;
}

/** Join only the municipality identity already reconciled between IPA and MEF. */
export async function getMunicipalitySchoolServices(
  identity: MunicipalIdentity | null,
  signal?: AbortSignal,
): Promise<MunicipalitySchoolServices> {
  const syncHit = tryGetMunicipalitySchoolServicesSync(identity, signal);
  if (syncHit !== null) return syncHit;
  if (!identity || !/^[0-9]{6}$/.test(identity.code) || !/^[A-Z][0-9]{3}$/.test(identity.cadastralCode)) {
    return {
      status: "not_found",
      reason: "no_matching_record",
      message: "Identità comunale non riconciliata: non è possibile collegare l’anagrafe delle scuole.",
    };
  }
  if (Object.hasOwn(spec.excludedRegions, identity.regionCode)) {
    return {
      status: "out_of_scope",
      reason: "outside_source_scope",
      message: "Il file MIM delle scuole statali esclude Aosta, Trento e Bolzano. Per questo territorio il conteggio non è disponibile.",
    };
  }
  const snapshot = await readMunicipalityProfileSnapshot(identity.code, SCHOOL_SOURCE_IDS, signal);
  const stored = snapshot?.schools[identity.code];
  const result = snapshot
    ? { dataset: await getIntegratedPublicDatasetMetadata(spec.datasetId), rows: stored ? [stored] : [] }
    : await selectIntegratedSortedDatasetRows(spec.datasetId, "Codice ISTAT comune", identity.code, signal);

  const cacheKey = `${identity.code}\0${identity.cadastralCode}`;
  if (!snapshot) {
    const cached = schoolResultCache.get(cacheKey);
    if (cached && cached.rowsRef === result.rows && cached.datasetRef === result.dataset) {
      return cached.result;
    }
  }

  if (result.dataset.publicRows !== spec.expected.municipalities) {
    throw new Error("Vista delle sedi scolastiche incompleta o schema divergente.");
  }
  if (!verifiedSchoolHeaders.has(result.dataset.headers)) {
    if (result.dataset.headers.join("\n") !== EXPECTED_HEADERS_KEY) {
      throw new Error("Vista delle sedi scolastiche incompleta o schema divergente.");
    }
    verifiedSchoolHeaders.add(result.dataset.headers);
  }

  let matchedRow: MunicipalitySchoolRow | undefined;
  for (let i = 0; i < result.rows.length; i += 1) {
    const candidate = result.rows[i]!;
    if (candidate.cells["Codice ISTAT comune"] === identity.code) {
      if (matchedRow !== undefined) {
        throw new Error("Più record scolastici per lo stesso Comune.");
      }
      matchedRow = candidate;
    }
  }

  let output: MunicipalitySchoolServices;
  if (!matchedRow || matchedRow.cells["Codice catastale"] !== identity.cadastralCode) {
    output = {
      status: "not_found",
      reason: "no_matching_record",
      message: "Nessun record MIM collegabile a questo Comune nel file 2026/27. Non significa che sul territorio non esistano scuole.",
    };
  } else {
    if (matchedRow.cells["Anno scolastico"] !== spec.schoolYearLabel) {
      throw new Error("Anno scolastico divergente nella vista comunale.");
    }
    output = {
      status: "available",
      data: {
        istatCode: identity.code,
        cadastralCode: identity.cadastralCode,
        schoolYear: spec.schoolYearLabel,
        dataAsOf: spec.dataAsOf,
        schoolSites: count(matchedRow.cells["Sedi scolastiche statali"]),
        otherRegistryCodes: count(matchedRow.cells["Altri codici anagrafici"]),
        rowId: matchedRow.id,
        dataset: result.dataset,
      },
    };
  }

  if (!snapshot) {
    schoolResultCache.set(cacheKey, { rowsRef: result.rows, datasetRef: result.dataset, result: output }, 512);
  }
  return output;
}
