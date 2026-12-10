import "server-only";

import { ArtifactCache } from "@/lib/data/artifact-cache";
import { readMunicipalityProfileSnapshot } from "@/lib/municipality-profile-snapshot";
import { selectSortedRows, trySelectSortedRowsSync } from "@/lib/integrated-sorted-lookup";
import type { IntegratedPublicRow } from "@/lib/integrated-source-contract";

export const realEstateSource = {
  beniDatasetId: "mef-patrimonio-beni-2023",
  contrattiDatasetId: "mef-patrimonio-contratti-2023",
  adempimentoDatasetId: "mef-patrimonio-adempimento-2023",
  landingUrl:
    "https://www.de.mef.gov.it/it/attivita_istituzionali/patrimonio_pubblico/censimento_immobili_pubblici/open_data_immobili/dati_immobili_2023.html",
  release: "2023",
} as const;

// Titles the source uses for ownership and other real rights; everything else is held from third parties.
const OWNED_TITLES = new Set([
  "Proprietà",
  "Proprietà per l'area",
  "Nuda proprietà",
  "Proprietà superficiaria",
  "Usufrutto",
]);
export const USE_ORDER = [
  "Utilizzato direttamente",
  "Non utilizzato",
  "Inutilizzabile",
  "In ristrutturazione/manutenzione",
  "Non indicato",
] as const;
const ERP = "Edilizia residenziale pubblica";
const TOP = 5;

const BENI_COLUMNS = [
  "Codice fiscale ente", "Titolo", "Utilizzo del bene", "Dato a terzi", "Tipologia bene", "Beni",
  "Comune del bene", "Codice catastale comune del bene", "Codice catastale comune ente",
];
const COMMUNICATION_COLUMNS = ["Invio comunicazione 2023", "Dichiarazione negativa", "Dichiarazione di completezza"];
const CONTRATTI_COLUMNS = [
  "Codice fiscale ente", "Tipo detenzione", "Finalità persona fisica", "Contratti",
  "Contratti con canone zero", "Contratti per rapporto canone/superficie",
  "Canone annuo per rapporto (EUR)", "Superficie per rapporto (m²)",
];
const REAL_ESTATE_SOURCE_IDS = [
  realEstateSource.beniDatasetId,
  realEstateSource.contrattiDatasetId,
  realEstateSource.adempimentoDatasetId,
] as const;

export type Count = Readonly<{ label: string; count: number }>;
export type RentRatio = Readonly<{
  contracts: number;
  ratioContracts: number;
  annualRentEur: number;
  surfaceM2: number;
  /** Declared annual rent over declared surface, per month; null without a usable denominator. */
  eurPerM2Month: number | null;
}>;

export type RealEstateSummary = Readonly<{
  owned: Readonly<{
    total: number;
    byUse: readonly Count[];
    /** Of the owned assets with no declared use, those the source flags as given to third parties. */
    unstatedGivenToThirdParties: number;
    unusedByType: readonly Count[];
    elsewhere: number;
    elsewhereMunicipalities: number;
    locations: readonly Readonly<{ municipality: string; cadastralCode: string; count: number }>[];
  }>;
  heldFromOthers: number;
  contracts: Readonly<{
    total: number;
    byType: readonly Count[];
    zeroRent: number;
    leasedNonErp: RentRatio;
    leasedErp: RentRatio;
  }>;
}>;

/** 2023 communication from the MEF compliance file; negative and complete are null when nothing was sent. */
export type Communication = Readonly<{ sent: boolean; negative: boolean | null; complete: boolean | null }>;

export type MunicipalityRealEstate =
  | Readonly<{
      status: "available";
      data: RealEstateSummary & Readonly<{ taxCode: string }>;
      /** Null when the entity is not in the compliance file. */
      communication: Communication | null;
    }>
  | Readonly<{ status: "not_found"; reason: "no_matching_record"; message: string; communication: Communication | null }>;

function count(value: string | null | undefined, label: string): number {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Conteggio del patrimonio non valido: ${label}.`);
  }
  const len = value.length;
  const first = value.charCodeAt(0);
  if (first === 0x30) {
    if (len !== 1) throw new Error(`Conteggio del patrimonio non valido: ${label}.`);
    return 0;
  }
  if (first < 0x31 || first > 0x39) {
    throw new Error(`Conteggio del patrimonio non valido: ${label}.`);
  }
  let parsed = first - 0x30;
  for (let i = 1; i < len; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 0x30 || c > 0x39) {
      throw new Error(`Conteggio del patrimonio non valido: ${label}.`);
    }
    parsed = parsed * 10 + (c - 0x30);
  }
  if (!Number.isSafeInteger(parsed)) throw new Error(`Conteggio del patrimonio fuori limite: ${label}.`);
  return parsed;
}

function surface(value: string | null | undefined): number {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("Superficie del patrimonio non valida.");
  }
  const len = value.length;
  let i = 0;
  const first = value.charCodeAt(0);
  if (first === 0x30) {
    i = 1;
  } else if (first >= 0x31 && first <= 0x39) {
    i = 1;
    while (i < len) {
      const c = value.charCodeAt(i);
      if (c >= 0x30 && c <= 0x39) i += 1;
      else break;
    }
  } else {
    throw new Error("Superficie del patrimonio non valida.");
  }
  if (i < len) {
    if (value.charCodeAt(i) !== 0x2e) {
      throw new Error("Superficie del patrimonio non valida.");
    }
    i += 1;
    if (i >= len) throw new Error("Superficie del patrimonio non valida.");
    while (i < len) {
      const c = value.charCodeAt(i);
      if (c < 0x30 || c > 0x39) {
        throw new Error("Superficie del patrimonio non valida.");
      }
      i += 1;
    }
  }
  return Number(value);
}

function tally(map: Map<string, number>, key: string, amount: number) {
  map.set(key, (map.get(key) ?? 0) + amount);
}

function ranked(map: Map<string, number>, limit = Infinity): Count[] {
  if (map.size === 0) return [];
  const items: Count[] = [];
  for (const [label, value] of map) {
    items.push({ label, count: value });
  }
  items.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "it"));
  return items.length > limit ? items.slice(0, limit) : items;
}

function yesNo(value: string | null | undefined, label: string): boolean {
  if (value === "Si") return true;
  if (value === "No") return false;
  throw new Error(`${label} fuori dominio: ${value}.`);
}

// The declarations exist only for entities that sent the communication; the ETL enforces the same rule.
export function readCommunication(cells: Readonly<Record<string, string | null>>): Communication {
  const sent = yesNo(cells["Invio comunicazione 2023"], "Invio comunicazione");
  if (!sent) {
    if (cells["Dichiarazione negativa"] || cells["Dichiarazione di completezza"]) {
      throw new Error("Dichiarazioni fuori dominio senza invio della comunicazione.");
    }
    return { sent, negative: null, complete: null };
  }
  return {
    sent,
    negative: yesNo(cells["Dichiarazione negativa"], "Dichiarazione negativa"),
    complete: yesNo(cells["Dichiarazione di completezza"], "Dichiarazione di completezza"),
  };
}

function emptyStateMessage(communication: Communication | null): string {
  if (communication?.negative) return "Nessun bene nel censimento MEF 2023: il Comune ha dichiarato di non avere beni da comunicare.";
  if (communication && !communication.sent) {
    return "Nessun bene nel censimento MEF 2023 e il Comune non ha inviato la comunicazione 2023: la fonte non dice se possieda immobili.";
  }
  return "Nessun bene di questo Comune nel censimento MEF 2023. Non significa che il Comune non possieda immobili: può non averli comunicati.";
}

/** Pure summary of one entity's rows; independent from how the rows are loaded. */
export function summarizeRealEstate(
  beni: readonly IntegratedPublicRow[],
  contratti: readonly IntegratedPublicRow[],
): RealEstateSummary {
  const useCounts = [0, 0, 0, 0, 0];
  const unusedByType = new Map<string, number>();
  const locations = new Map<string, { municipality: string; cadastralCode: string; count: number }>();
  let owned = 0;
  let heldFromOthers = 0;
  let elsewhere = 0;
  let unstatedGivenToThirdParties = 0;

  for (let i = 0; i < beni.length; i += 1) {
    const cells = beni[i]!.cells;
    const amount = count(cells["Beni"], "beni");
    const title = cells["Titolo"] ?? "";
    if (!OWNED_TITLES.has(title)) {
      heldFromOthers += amount;
      continue;
    }
    owned += amount;
    const use = cells["Utilizzo del bene"] ?? "";
    let useIdx = -1;
    if (use === USE_ORDER[0]) useIdx = 0;
    else if (use === USE_ORDER[1]) useIdx = 1;
    else if (use === USE_ORDER[2]) useIdx = 2;
    else if (use === USE_ORDER[3]) useIdx = 3;
    else if (use === USE_ORDER[4]) useIdx = 4;
    else throw new Error(`Stato d'uso fuori dominio: ${use}.`);
    useCounts[useIdx] += amount;

    if (useIdx === 4) {
      const thirdParty = cells["Dato a terzi"];
      if (thirdParty === "Interamente" || thirdParty === "Parzialmente") {
        unstatedGivenToThirdParties += amount;
      }
    } else if (useIdx === 1) {
      tally(unusedByType, cells["Tipologia bene"] || "Tipologia non indicata", amount);
    }

    const code = cells["Codice catastale comune del bene"] ?? "";
    if (code !== cells["Codice catastale comune ente"]) {
      elsewhere += amount;
      let place = locations.get(code);
      if (!place) {
        place = { municipality: cells["Comune del bene"] ?? code, cadastralCode: code, count: 0 };
        locations.set(code, place);
      }
      place.count += amount;
    }
  }

  const byType = new Map<string, number>();
  let total = 0;
  let zeroRent = 0;
  let nonErpContracts = 0;
  let nonErpRatioContracts = 0;
  let nonErpAnnualRentEur = 0;
  let nonErpSurfaceM2 = 0;
  let erpContracts = 0;
  let erpRatioContracts = 0;
  let erpAnnualRentEur = 0;
  let erpSurfaceM2 = 0;

  for (let i = 0; i < contratti.length; i += 1) {
    const cells = contratti[i]!.cells;
    const amount = count(cells["Contratti"], "contratti");
    total += amount;
    zeroRent += count(cells["Contratti con canone zero"], "canone zero");
    const detention = cells["Tipo detenzione"] ?? "";
    tally(byType, detention, amount);
    if (detention === "in locazione") {
      const ratioContracts = count(cells["Contratti per rapporto canone/superficie"], "contratti per rapporto");
      const annualRentEur = count(cells["Canone annuo per rapporto (EUR)"], "canone per rapporto");
      const surfaceM2 = surface(cells["Superficie per rapporto (m²)"]);
      if (cells["Finalità persona fisica"] === ERP) {
        erpContracts += amount;
        erpRatioContracts += ratioContracts;
        erpAnnualRentEur += annualRentEur;
        erpSurfaceM2 += surfaceM2;
      } else {
        nonErpContracts += amount;
        nonErpRatioContracts += ratioContracts;
        nonErpAnnualRentEur += annualRentEur;
        nonErpSurfaceM2 += surfaceM2;
      }
    }
  }

  const locationList = locations.size === 0
    ? []
    : [...locations.values()]
        .sort((a, b) => b.count - a.count || a.municipality.localeCompare(b.municipality, "it"))
        .slice(0, TOP);

  return {
    owned: {
      total: owned,
      byUse: [
        { label: USE_ORDER[0], count: useCounts[0]! },
        { label: USE_ORDER[1], count: useCounts[1]! },
        { label: USE_ORDER[2], count: useCounts[2]! },
        { label: USE_ORDER[3], count: useCounts[3]! },
        { label: USE_ORDER[4], count: useCounts[4]! },
      ],
      unstatedGivenToThirdParties,
      unusedByType: ranked(unusedByType, TOP),
      elsewhere,
      elsewhereMunicipalities: locations.size,
      locations: locationList,
    },
    heldFromOthers,
    contracts: {
      total,
      byType: ranked(byType),
      zeroRent,
      leasedNonErp: {
        contracts: nonErpContracts,
        ratioContracts: nonErpRatioContracts,
        annualRentEur: nonErpAnnualRentEur,
        surfaceM2: nonErpSurfaceM2,
        eurPerM2Month: nonErpSurfaceM2 > 0 ? nonErpAnnualRentEur / nonErpSurfaceM2 / 12 : null,
      },
      leasedErp: {
        contracts: erpContracts,
        ratioContracts: erpRatioContracts,
        annualRentEur: erpAnnualRentEur,
        surfaceM2: erpSurfaceM2,
        eurPerM2Month: erpSurfaceM2 > 0 ? erpAnnualRentEur / erpSurfaceM2 / 12 : null,
      },
    },
  };
}

// All three releases are sorted by fiscal code, including the communication file.
export const realEstateDatasetColumns = {
  [realEstateSource.beniDatasetId]: BENI_COLUMNS,
  [realEstateSource.contrattiDatasetId]: CONTRATTI_COLUMNS,
  [realEstateSource.adempimentoDatasetId]: COMMUNICATION_COLUMNS,
};

const verifiedHeadersCache = new WeakMap<readonly string[], Set<string>>();

function assertColumnsPresent(datasetId: string, headers: readonly string[], columns: readonly string[]): void {
  let verified = verifiedHeadersCache.get(headers);
  if (verified?.has(datasetId)) return;
  if (columns.some((column) => !headers.includes(column))) {
    throw new Error(`Schema divergente nel dataset ${datasetId}.`);
  }
  if (!verified) {
    verified = new Set();
    verifiedHeadersCache.set(headers, verified);
  }
  verified.add(datasetId);
}

async function entityRows(datasetId: string, taxCode: string, columns: readonly string[], signal?: AbortSignal) {
  const { rows, headers } = await selectSortedRows(datasetId, "Codice fiscale ente", taxCode, signal);
  assertColumnsPresent(datasetId, headers, columns);
  return { rows };
}

type CachedRealEstateProjection = Readonly<{
  beniRows: readonly IntegratedPublicRow[];
  contrattiRows: readonly IntegratedPublicRow[];
  adempimentoRows: readonly IntegratedPublicRow[];
  result: MunicipalityRealEstate;
}>;

const realEstateProjectionCache = new ArtifactCache<CachedRealEstateProjection>(512, 4 * 1024 * 1024);

/** Synchronous warm-path real estate lookup when all 3 sorted datasets are cached and stat-verified. */
export function tryGetMunicipalityRealEstateSync(
  taxCode: string,
  signal?: AbortSignal,
  backendOverride?: string,
): MunicipalityRealEstate | null {
  if (!/^[0-9]{11}$/.test(taxCode)) {
    return {
      status: "not_found",
      reason: "no_matching_record",
      message: "Codice fiscale dell’ente non valido: il censimento MEF non è collegabile.",
      communication: null,
    };
  }
  const backend = backendOverride ?? process.env.DVNS_BUILD_DATA_BACKEND ?? process.env.DVNS_DATA_BACKEND ?? "filesystem";
  if (backend !== "filesystem") return null;
  const beni = trySelectSortedRowsSync(realEstateSource.beniDatasetId, "Codice fiscale ente", taxCode, signal, backend);
  if (beni === null) return null;
  const contratti = trySelectSortedRowsSync(realEstateSource.contrattiDatasetId, "Codice fiscale ente", taxCode, signal, backend);
  if (contratti === null) return null;
  const adempimento = trySelectSortedRowsSync(realEstateSource.adempimentoDatasetId, "Codice fiscale ente", taxCode, signal, backend);
  if (adempimento === null) return null;
  assertColumnsPresent(realEstateSource.beniDatasetId, beni.headers, BENI_COLUMNS);
  assertColumnsPresent(realEstateSource.contrattiDatasetId, contratti.headers, CONTRATTI_COLUMNS);
  assertColumnsPresent(realEstateSource.adempimentoDatasetId, adempimento.headers, COMMUNICATION_COLUMNS);
  const cached = realEstateProjectionCache.get(taxCode);
  if (
    cached &&
    cached.beniRows === beni.rows &&
    cached.contrattiRows === contratti.rows &&
    cached.adempimentoRows === adempimento.rows
  ) {
    return cached.result;
  }
  const result = projectMunicipalityRealEstate(taxCode, beni.rows, contratti.rows, adempimento.rows);
  realEstateProjectionCache.set(
    taxCode,
    { beniRows: beni.rows, contrattiRows: contratti.rows, adempimentoRows: adempimento.rows, result },
    2048,
  );
  return result;
}

export async function getMunicipalityRealEstate(taxCode: string, signal?: AbortSignal): Promise<MunicipalityRealEstate> {
  const syncHit = tryGetMunicipalityRealEstateSync(taxCode, signal);
  if (syncHit !== null) return syncHit;
  if (!/^[0-9]{11}$/.test(taxCode)) {
    return {
      status: "not_found",
      reason: "no_matching_record",
      message: "Codice fiscale dell’ente non valido: il censimento MEF non è collegabile.",
      communication: null,
    };
  }
  const snapshot = await readMunicipalityProfileSnapshot(taxCode, REAL_ESTATE_SOURCE_IDS, signal);
  if (snapshot) return snapshot.realEstate[taxCode] ?? projectMunicipalityRealEstate(taxCode, [], [], []);
  const [beni, contratti, adempimento] = await Promise.all([
    entityRows(realEstateSource.beniDatasetId, taxCode, BENI_COLUMNS, signal),
    entityRows(realEstateSource.contrattiDatasetId, taxCode, CONTRATTI_COLUMNS, signal),
    entityRows(realEstateSource.adempimentoDatasetId, taxCode, COMMUNICATION_COLUMNS, signal),
  ]);
  const cached = realEstateProjectionCache.get(taxCode);
  if (
    cached &&
    cached.beniRows === beni.rows &&
    cached.contrattiRows === contratti.rows &&
    cached.adempimentoRows === adempimento.rows
  ) {
    return cached.result;
  }
  const result = projectMunicipalityRealEstate(taxCode, beni.rows, contratti.rows, adempimento.rows);
  realEstateProjectionCache.set(
    taxCode,
    { beniRows: beni.rows, contrattiRows: contratti.rows, adempimentoRows: adempimento.rows, result },
    2048,
  );
  return result;
}

export function projectMunicipalityRealEstate(
  taxCode: string,
  beni: readonly IntegratedPublicRow[],
  contratti: readonly IntegratedPublicRow[],
  adempimento: readonly IntegratedPublicRow[],
): MunicipalityRealEstate {
  if (adempimento.length > 1) throw new Error("Ente ripetuto nel file di adempimento MEF.");
  const communication = adempimento[0] ? readCommunication(adempimento[0].cells) : null;
  if (beni.length === 0 && contratti.length === 0) {
    return { status: "not_found", reason: "no_matching_record", message: emptyStateMessage(communication), communication };
  }
  return {
    status: "available",
    data: { taxCode, ...summarizeRealEstate(beni, contratti) },
    communication,
  };
}
