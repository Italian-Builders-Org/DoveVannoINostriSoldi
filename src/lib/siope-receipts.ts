import "server-only";

import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import {
  siopeReceiptsPeriod,
  validateSiopeReceiptsArtifacts,
  type SiopeMunicipalReceiptsDetail,
  type SiopeMunicipalReceiptsSnapshot,
} from "@/lib/data/siope-receipts-contract";
import { getSiopeMunicipalSnapshot } from "@/lib/siope-snapshot";
import { getSiopeMunicipalityDetail } from "@/lib/siope-municipality-detail";
import { eurosPerSquareKilometreCents, getMunicipalityGeographyByTaxCodeIfNameAgrees } from "@/lib/municipality-geography";
import { formatRegionNotFoundError, resolveCanonicalRegionName } from "@/lib/region-query";
import { municipalityNameKey, rankPrecomputedMunicipalityMatches } from "@/lib/municipality-name-match";

export type { SiopeMunicipalReceiptsSnapshot, SiopeReceiptsPeriod } from "@/lib/data/siope-receipts-contract";
export const availableSiopeReceiptsYears: readonly number[] = [2026, 2025, 2024];

const MAX_SUMMARY_BYTES = 128 * 1024;
const MAX_DETAIL_BYTES = 4 * 1024 * 1024;
const RECEIPT_PATHS: Readonly<Record<number, Readonly<{ summary: string; detail: string }>>> = {
  2026: {
    summary: join(process.cwd(), "src/data/generated/siope-municipal-receipts-2026.json"),
    detail: join(process.cwd(), "src/data/generated/siope-municipal-receipts-detail-2026.json"),
  },
  2025: {
    summary: join(process.cwd(), "src/data/generated/siope-municipal-receipts-2025.json"),
    detail: join(process.cwd(), "src/data/generated/siope-municipal-receipts-detail-2025.json"),
  },
  2024: {
    summary: join(process.cwd(), "src/data/generated/siope-municipal-receipts-2024.json"),
    detail: join(process.cwd(), "src/data/generated/siope-municipal-receipts-detail-2024.json"),
  },
};

type PackedRow = SiopeMunicipalReceiptsDetail["municipalities"][number];

type LoadedYearArtifact = {
  snapshot: SiopeMunicipalReceiptsSnapshot;
  detail: SiopeMunicipalReceiptsDetail;
  orderedTitleLabels: readonly string[];
  byTaxCode: Map<string, PackedRow>;
  byIpaCode: Map<string, PackedRow>;
  nameKeys: string[] | null;
  receiptCache: Map<string, SiopeMunicipalityReceipts>;
};

const artifacts = new Map<number, LoadedYearArtifact>();

function artifactFor(year: number): LoadedYearArtifact {
  const cached = artifacts.get(year);
  if (cached) return cached;
  const paths = RECEIPT_PATHS[year];
  if (!paths) {
    throw new Error(`Anno SIOPE entrate non disponibile. Anni validi: ${availableSiopeReceiptsYears.join(", ")}.`);
  }
  const validated = validateSiopeReceiptsArtifacts(
    readJsonSnapshot(paths.summary, MAX_SUMMARY_BYTES),
    readJsonSnapshot(paths.detail, MAX_DETAIL_BYTES),
    year,
  );
  const rows = validated.detail.municipalities;
  const byTaxCode = new Map<string, PackedRow>();
  const byIpaCode = new Map<string, PackedRow>();
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    byTaxCode.set(row[0], row);
    if (row[1] !== null) byIpaCode.set(row[1], row);
  }
  const orderedTitleLabels = validated.detail.titleOrder.map((code) => validated.detail.titleLabels[code]);
  const entry: LoadedYearArtifact = {
    snapshot: validated.snapshot,
    detail: validated.detail,
    orderedTitleLabels,
    byTaxCode,
    byIpaCode,
    nameKeys: null,
    receiptCache: new Map(),
  };
  artifacts.set(year, entry);
  return entry;
}

function getNameKeys(artifact: LoadedYearArtifact): readonly string[] {
  if (artifact.nameKeys) return artifact.nameKeys;
  const rows = artifact.detail.municipalities;
  const keys = new Array<string>(rows.length);
  for (let i = 0; i < rows.length; i += 1) {
    keys[i] = municipalityNameKey(rows[i][2]);
  }
  artifact.nameKeys = keys;
  return keys;
}

export const SIOPE_RECEIPTS_CAVEATS = [
  "Incassi di cassa SIOPE dei soli Comuni: non accertamenti né entrate di competenza.",
  "Il 2026 può essere parziale; il periodo indica l’ultimo mese osservato, non un anno intero garantito.",
  "Gli aggregati regionali seguono la sede IPA, non il luogo in cui il denaro è stato raccolto; gli incassi senza Regione restano nel nazionale.",
  "I valori pro capite usano la popolazione residente ISTAT al 31 dicembre dell’anno o, se manca, l’ultima disponibile; i valori per km² usano la superficie ISTAT abbinata per codice fiscale.",
  "Entrate e uscite sono flussi di cassa distinti. Nessun saldo di bilancio, residuo fiscale o ranking di efficienza o spreco viene calcolato.",
  "Le somme nazionali includono trasferimenti fra enti e partite di giro: non sono entrate consolidate della PA né pressione fiscale.",
  "national resta il contesto nazionale anche con filtri; selection descrive tutti i Comuni selezionati, non soltanto la pagina restituita. Gli importi nazionali sono in euro, i campi con suffisso Cents in centesimi.",
] as const;

export function getSiopeMunicipalReceiptsSnapshot(year = availableSiopeReceiptsYears[0]): SiopeMunicipalReceiptsSnapshot {
  return artifactFor(year).snapshot;
}

export type SiopeMunicipalityReceipts = {
  taxCode: string;
  codiceIpa: string | null;
  name: string;
  province: string;
  region: string | null;
  population: number | null;
  totalCents: number | null;
  perCapitaCents: number | null;
  perSquareKmCents: number | null;
  titles: readonly { code: string; label: string; amountCents: number }[];
};

const MAX_RECEIPT_CACHE = 2048;

function municipality(row: PackedRow, artifact: LoadedYearArtifact): SiopeMunicipalityReceipts {
  const cached = artifact.receiptCache.get(row[0]);
  if (cached) return cached;
  const detail = artifact.detail;
  const geography = getMunicipalityGeographyByTaxCodeIfNameAgrees(detail.year, row[0], row[2]);
  const rawTitles = row[7];
  const titles = rawTitles
    ? rawTitles.map((amountCents, index) => ({
        code: detail.titleOrder[index],
        label: artifact.orderedTitleLabels[index],
        amountCents,
      }))
    : [];
  const result: SiopeMunicipalityReceipts = {
    taxCode: row[0],
    codiceIpa: row[1],
    name: row[2],
    province: row[3],
    region: row[4],
    population: row[5],
    totalCents: row[6],
    perCapitaCents: row[6] !== null && row[5] !== null ? Math.round(row[6] / row[5]) : null,
    perSquareKmCents: eurosPerSquareKilometreCents(row[6], geography?.surfaceSquareMetres ?? null),
    titles,
  };
  if (artifact.receiptCache.size >= MAX_RECEIPT_CACHE) {
    const oldest = artifact.receiptCache.keys().next().value;
    if (oldest !== undefined) artifact.receiptCache.delete(oldest);
  }
  artifact.receiptCache.set(row[0], result);
  return result;
}

export function getSiopeMunicipalityReceipts(taxCode: string, year = availableSiopeReceiptsYears[0]): SiopeMunicipalityReceipts | null {
  const artifact = artifactFor(year);
  const row = artifact.byTaxCode.get(taxCode.trim());
  return row ? municipality(row, artifact) : null;
}

export type SiopeReceiptsQuery = {
  year?: number;
  region?: string;
  code?: string;
  query?: string;
  limit?: number;
  offset?: number;
};
function bounded(value: number | undefined, fallback: number, min: number, max: number, field: string) {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${field}: intero tra ${min} e ${max} richiesto.`);
  return value;
}
function filterText(value: string | undefined, field: string): string | null {
  if (value === undefined) return null;
  if (typeof value !== "string" || !value.trim() || value.trim().length > 120) {
    throw new Error(`${field}: testo non vuoto di massimo 120 caratteri richiesto.`);
  }
  return value.trim();
}

export function querySiopeMunicipalReceipts(query: SiopeReceiptsQuery = {}) {
  const artifact = artifactFor(query.year ?? availableSiopeReceiptsYears[0]);
  const { snapshot: national, detail } = artifact;
  const limit = bounded(query.limit, 50, 1, 100, "limit");
  const offset = bounded(query.offset, 0, 0, 100_000, "offset");
  const regionInput = filterText(query.region, "region");
  const region = regionInput === null ? null : resolveCanonicalRegionName(regionInput);
  if (regionInput && region === null) throw new Error(formatRegionNotFoundError(regionInput));
  const code = filterText(query.code, "code");
  if (code !== null && !/^[A-Za-z0-9_]+$/.test(code)) throw new Error("code: codice fiscale o Codice IPA non valido.");
  const name = filterText(query.query, "query");
  const nameQuery = name === null ? "" : municipalityNameKey(name);
  if (name !== null && !nameQuery) throw new Error("query: nome del Comune non valido.");

  let selected: readonly PackedRow[];
  if (code !== null) {
    const hit = artifact.byTaxCode.get(code) ?? artifact.byIpaCode.get(code);
    const filtered = hit && (region === null || hit[4] === region) ? [hit] : [];
    selected = name === null
      ? filtered
      : rankPrecomputedMunicipalityMatches(
          filtered,
          filtered.map((row) => municipalityNameKey(row[2])),
          nameQuery,
          (row) => row[2],
          (row) => row[5],
        ).map((item) => item.row);
  } else if (name === null) {
    if (region === null) {
      selected = detail.municipalities;
    } else {
      const filtered: PackedRow[] = [];
      const rows = detail.municipalities;
      for (let i = 0; i < rows.length; i += 1) {
        if (rows[i][4] === region) filtered.push(rows[i]);
      }
      selected = filtered;
    }
  } else {
    const keys = getNameKeys(artifact);
    selected = rankPrecomputedMunicipalityMatches(
      detail.municipalities,
      keys,
      nameQuery,
      (row) => row[2],
      (row) => row[5],
      region === null ? undefined : (row) => row[4] === region,
    ).map((item) => item.row);
  }

  let withMovements = 0;
  let totalCents = 0;
  for (let i = 0; i < selected.length; i += 1) {
    const amount = selected[i][6];
    if (amount !== null) {
      withMovements += 1;
      const next = totalCents + amount;
      if (!Number.isSafeInteger(next)) throw new Error("Totale selezionato fuori intervallo sicuro.");
      totalCents = next;
    }
  }

  const end = Math.min(selected.length, offset + limit);
  const count = end > offset ? end - offset : 0;
  const municipalities = new Array<SiopeMunicipalityReceipts>(count);
  for (let i = 0; i < count; i += 1) {
    municipalities[i] = municipality(selected[offset + i], artifact);
  }

  return {
    dataset: "siope_entrate_comuni" as const,
    national,
    period: siopeReceiptsPeriod(national),
    municipalities,
    pagination: { total: selected.length, limit, offset, returned: municipalities.length },
    filters: { region, code, query: name },
    selection: {
      municipalities: selected.length,
      withMovements,
      totalCents: withMovements > 0 ? totalCents : null,
    },
    caveats: SIOPE_RECEIPTS_CAVEATS,
  };
}

export function areSiopeCashPeriodsComparable(
  receipts: Pick<SiopeMunicipalReceiptsSnapshot, "year" | "latestMonth" | "generatedAt" | "source">,
  payments: { year: number; latestMonth: number; generatedAt: string; source: { siopeMovementsLastModified: string | null; siopeRegistrySha256: string; ipaSha256: string } },
): boolean {
  if (receipts.year !== payments.year || receipts.latestMonth !== payments.latestMonth) return false;
  const receiptCompleteness = siopeReceiptsPeriod(receipts).completeness;
  const paymentCompleteness = siopeReceiptsPeriod(payments).completeness;
  if (receiptCompleteness !== paymentCompleteness) return false;
  if (receiptCompleteness === "complete") return true;
  // A running month is comparable only within the same official release and registry join.
  const receiptDate = receipts.source.siopeMovementsLastModified;
  const paymentDate = payments.source.siopeMovementsLastModified;
  return receiptDate !== null && paymentDate !== null && Date.parse(receiptDate) === Date.parse(paymentDate) &&
    receipts.source.siopeRegistrySha256 === payments.source.siopeRegistrySha256 && receipts.source.ipaSha256 === payments.source.ipaSha256;
}

export function getSiopeMunicipalityCashComparison(taxCode: string, year: number) {
  const snapshot = getSiopeMunicipalReceiptsSnapshot(year);
  const receipts = getSiopeMunicipalityReceipts(taxCode, year);
  const paymentSnapshot = getSiopeMunicipalSnapshot(year);
  const payment = getSiopeMunicipalityDetail(taxCode)?.years.find((row) => row.year === year);
  const aligned = areSiopeCashPeriodsComparable(snapshot, paymentSnapshot);
  const comparable = aligned && receipts?.totalCents != null && payment?.totalCents != null;
  return {
    receipts,
    paymentsCents: comparable ? payment.totalCents : null,
    comparable,
    reason: comparable ? null : aligned
      ? "Incassi o pagamenti non osservati per questo Comune: l’assenza non è uno zero."
      : "Periodi o rilasci SIOPE non allineati: i pagamenti non vengono affiancati agli incassi.",
    period: siopeReceiptsPeriod(snapshot),
  };
}
