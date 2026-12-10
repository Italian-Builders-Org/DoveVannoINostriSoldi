import { CANONICAL_REGION_NAMES } from "@/lib/region-query";

export const SIOPE_RECEIPT_TITLES = {
  "0": "Incassi da regolarizzare",
  "1": "Entrate correnti di natura tributaria, contributiva e perequativa",
  "2": "Trasferimenti correnti",
  "3": "Entrate extratributarie",
  "4": "Entrate in conto capitale",
  "5": "Entrate da riduzione di attività finanziarie",
  "6": "Accensione prestiti",
  "7": "Anticipazioni da istituto tesoriere/cassiere",
  "9": "Entrate per conto terzi e partite di giro",
} as const;
export const SIOPE_RECEIPT_TITLE_ORDER = Object.keys(SIOPE_RECEIPT_TITLES);
export type SiopeReceiptTitleCode = keyof typeof SIOPE_RECEIPT_TITLES;

const MONTH_LABELS = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
const CANONICAL_REGION_SET = new Set<string>(CANONICAL_REGION_NAMES);
const TITLE_CODE_SET = new Set<string>(SIOPE_RECEIPT_TITLE_ORDER);
const EXPECTED_DETAIL_COLUMNS = [
  "taxCode",
  "codiceIpa",
  "name",
  "province",
  "region",
  "population",
  "totalCents",
  "titleCents",
] as const;

const SIOPE_BASE = "https://www.siope.it/documenti/siope2/open/last";
const IPA_URL = "https://indicepa.gov.it/ipa-dati/dataset/502ff370-1b2c-4310-94c7-f39ceb7500e3/resource/3ed63523-ff9c-41f6-a6fe-980f3d9e501f/download/amministrazioni.txt";
const SHA256_RE = /^[a-f0-9]{64}$/;
const ISO_DATETIME_OFFSET_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export type SiopeMunicipalReceiptsSnapshot = {
  schemaVersion: 1;
  scope: "municipal-receipts";
  flow: "entrate";
  unit: "EUR";
  accountingBasis: "cash";
  year: 2024 | 2025 | 2026;
  generatedAt: string;
  latestMonth: number;
  latestMonthLabel: string;
  totalCollected: number;
  receiptsWithPopulation: number;
  populationCovered: number;
  nationalPerCapita: number | null;
  coverage: {
    activeSiopeMunicipalities: number;
    matchedToIpaRegion: number;
    unmatchedToIpaRegion: number;
    withMovements: number;
    withRegion: number;
    withoutRegion: number;
    receiptsWithoutRegion: number;
    movementRows: number;
    includedMovementRows: number;
    malformedRows: 0;
    withPopulation: number;
    withoutPopulation: number;
  };
  monthly: Array<{ month: number; label: string; flow: number; cumulative: number }>;
  regions: Array<{
    region: string;
    value: number;
    perCapitaValue: number;
    population: number | null;
    perCapita: number | null;
    municipalities: number;
    municipalitiesWithPopulation: number;
  }>;
  titles: Array<{ code: SiopeReceiptTitleCode; label: string; value: number }>;
  source: {
    siopeOwner: string;
    siopeMovementsUrl: string;
    siopeRegistryUrl: `${typeof SIOPE_BASE}/SIOPE_ANAGRAFICHE.zip`;
    ipaUrl: typeof IPA_URL;
    siopeMovementsLastModified: string | null;
    siopeRegistryLastModified: string | null;
    ipaLastModified: string | null;
    siopeMovementsEtag: string | null;
    siopeRegistryEtag: string | null;
    ipaEtag: string | null;
    siopeMovementsSha256: string;
    siopeRegistrySha256: string;
    ipaSha256: string;
    observedAt: string;
    publicationDate: null;
    acquisitionDate: string;
    checkedAt: string;
    license: "not-declared";
  };
  methodology: {
    measure: string;
    periodicity: string;
    territorialJoin: string;
    populationSource: string;
    populationReference: string;
    populationSourceLastModified: string | null;
    perCapitaCoverage: string;
    warning: string;
  };
};

export type SiopeMunicipalReceiptsDetail = {
  schemaVersion: 1;
  scope: "municipal-receipts-detail";
  flow: "entrate";
  unit: "EUR-cent";
  accountingBasis: "cash";
  year: 2024 | 2025 | 2026;
  latestMonth: number;
  generatedAt: string;
  titleOrder: SiopeReceiptTitleCode[];
  titleLabels: Record<SiopeReceiptTitleCode, string>;
  columns: [
    "taxCode", "codiceIpa", "name", "province",
    "region", "population", "totalCents", "titleCents",
  ];
  coverage: {
    activeMunicipalities: number;
    withMovements: number;
    withoutMovements: number;
    withPopulation: number;
    withRegion: number;
    withIpaIdentifier: number;
  };
  municipalities: Array<[
    string,
    string | null,
    string,
    string,
    string | null,
    number | null,
    number | null,
    number[] | null,
  ]>;
  methodology: { join: string; absence: string; amounts: string };
};

export type SiopeReceiptsPeriod = {
  year: number;
  startMonth: 1;
  endMonth: number;
  completeness: "complete" | "partial";
};

export function siopeReceiptsPeriod(snapshot: { year: number; latestMonth: number; generatedAt: string }): SiopeReceiptsPeriod {
  return {
    year: snapshot.year,
    startMonth: 1,
    endMonth: snapshot.latestMonth,
    completeness: snapshot.latestMonth === 12 && new Date(snapshot.generatedAt).getUTCFullYear() > snapshot.year
      ? "complete" : "partial",
  };
}

function equal(actual: unknown, expected: unknown, field: string) {
  if (actual !== expected) throw new Error(`SIOPE entrate: ${field} non riconciliato`);
}
function addSafe(a: number, b: number): number {
  const result = a + b;
  if (!Number.isSafeInteger(result)) throw new Error("SIOPE entrate: somma fuori intervallo sicuro");
  return result;
}
function sum(values: readonly number[]): number {
  let total = 0;
  for (let i = 0; i < values.length; i += 1) {
    total = addSafe(total, values[i]);
  }
  return total;
}
const toCents = (value: number) => Math.round(value * 100);
function unique(values: readonly string[], field: string) {
  equal(new Set(values).size, values.length, field);
}
function perCapita(amount: number, residents: number | null): number | null {
  return residents ? Math.round(amount / residents) : null;
}

function is11Digits(value: string): boolean {
  if (value.length !== 11) return false;
  for (let i = 0; i < 11; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function isIpaCode(value: string): boolean {
  if (value.length === 0) return false;
  for (let i = 0; i < value.length; i += 1) {
    const c = value.charCodeAt(i);
    const ok =
      (c >= 48 && c <= 57) ||
      (c >= 65 && c <= 90) ||
      (c >= 97 && c <= 122) ||
      c === 95;
    if (!ok) return false;
  }
  return true;
}

function requireObject(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`SIOPE entrate: ${label} oggetto atteso`);
  }
  return value as Record<string, unknown>;
}

function assertExactKeys(value: Record<string, unknown>, expected: readonly string[], label: string): void {
  let ownCount = 0;
  for (const key in value) {
    if (Object.hasOwn(value, key)) ownCount += 1;
  }
  if (ownCount !== expected.length) {
    throw new Error(`SIOPE entrate: ${label} chiavi non valide`);
  }
  for (let i = 0; i < expected.length; i += 1) {
    if (!Object.hasOwn(value, expected[i])) {
      throw new Error(`SIOPE entrate: ${label}.${expected[i]} mancante`);
    }
  }
}

function requireNonEmptyTrimmed(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`SIOPE entrate: ${label} testo atteso`);
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new Error(`SIOPE entrate: ${label} testo vuoto`);
  return trimmed;
}

function requireOptionalText(value: unknown, label: string): string | null {
  return value === null ? null : requireNonEmptyTrimmed(value, label);
}

function requireTimestamp(value: unknown, label: string): string {
  const s = requireNonEmptyTrimmed(value, label);
  if (Number.isNaN(Date.parse(s))) throw new Error(`SIOPE entrate: ${label} data non valida`);
  return s;
}

function requireOptionalTimestamp(value: unknown, label: string): string | null {
  return value === null ? null : requireTimestamp(value, label);
}

function requireIsoDatetimeOffset(value: unknown, label: string): string {
  const s = requireNonEmptyTrimmed(value, label);
  if (!ISO_DATETIME_OFFSET_RE.test(s) || Number.isNaN(Date.parse(s))) {
    throw new Error(`SIOPE entrate: ${label} datetime ISO non valido`);
  }
  return s;
}

function requireSha256(value: unknown, label: string): string {
  if (typeof value !== "string" || !SHA256_RE.test(value)) {
    throw new Error(`SIOPE entrate: ${label} SHA-256 non valido`);
  }
  return value;
}

function requireCount(value: unknown, label: string, min = 0): number {
  if (!Number.isSafeInteger(value) || (value as number) < min) {
    throw new Error(`SIOPE entrate: ${label} intero non valido`);
  }
  return value as number;
}

function requireEuros(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`SIOPE entrate: ${label} importo EUR non valido`);
  }
  const rounded = Math.round(value * 100);
  if (!Number.isSafeInteger(rounded) || value !== rounded / 100) {
    throw new Error(`SIOPE entrate: ${label} importo EUR non rappresentabile in centesimi sicuri`);
  }
  return value;
}

function requireOptionalEuros(value: unknown, label: string): number | null {
  return value === null ? null : requireEuros(value, label);
}

function requireMonth(value: unknown, label: string): number {
  const m = requireCount(value, label, 1);
  if (m > 12) throw new Error(`SIOPE entrate: ${label} fuori intervallo`);
  return m;
}

function requireRegion(value: unknown, label: string): string {
  const s = requireNonEmptyTrimmed(value, label);
  if (!CANONICAL_REGION_SET.has(s)) throw new Error(`SIOPE entrate: ${label} Regione IPA non canonica`);
  return s;
}

function requirePopulation(value: unknown, label: string): number | null {
  if (value === null) return null;
  return requireCount(value, label, 2);
}

function requireTitleCode(value: unknown, label: string): SiopeReceiptTitleCode {
  if (typeof value !== "string" || !TITLE_CODE_SET.has(value)) {
    throw new Error(`SIOPE entrate: ${label} codice Titolo non valido`);
  }
  return value as SiopeReceiptTitleCode;
}

function requireUrl(value: unknown, label: string): string {
  if (typeof value !== "string" || !URL.canParse(value)) {
    throw new Error(`SIOPE entrate: ${label} URL non valido`);
  }
  return value;
}

function parseSummaryFast(rawSummary: unknown): SiopeMunicipalReceiptsSnapshot {
  const s = requireObject(rawSummary, "summary");
  assertExactKeys(s, [
    "schemaVersion",
    "scope",
    "flow",
    "unit",
    "accountingBasis",
    "year",
    "generatedAt",
    "latestMonth",
    "latestMonthLabel",
    "totalCollected",
    "receiptsWithPopulation",
    "populationCovered",
    "nationalPerCapita",
    "coverage",
    "monthly",
    "regions",
    "titles",
    "source",
    "methodology",
  ], "summary");

  if (
    s.schemaVersion !== 1 ||
    s.scope !== "municipal-receipts" ||
    s.flow !== "entrate" ||
    s.unit !== "EUR" ||
    s.accountingBasis !== "cash"
  ) {
    throw new Error("SIOPE entrate: intestazione summary non valida");
  }
  if (s.year !== 2024 && s.year !== 2025 && s.year !== 2026) {
    throw new Error("SIOPE entrate: anno summary non valido");
  }
  requireTimestamp(s.generatedAt, "generatedAt");
  requireMonth(s.latestMonth, "latestMonth");
  requireNonEmptyTrimmed(s.latestMonthLabel, "latestMonthLabel");
  requireEuros(s.totalCollected, "totalCollected");
  requireEuros(s.receiptsWithPopulation, "receiptsWithPopulation");
  requireCount(s.populationCovered, "populationCovered");
  requireOptionalEuros(s.nationalPerCapita, "nationalPerCapita");

  const cov = requireObject(s.coverage, "coverage");
  assertExactKeys(cov, [
    "activeSiopeMunicipalities",
    "matchedToIpaRegion",
    "unmatchedToIpaRegion",
    "withMovements",
    "withRegion",
    "withoutRegion",
    "receiptsWithoutRegion",
    "movementRows",
    "includedMovementRows",
    "malformedRows",
    "withPopulation",
    "withoutPopulation",
  ], "coverage");
  requireCount(cov.activeSiopeMunicipalities, "coverage.activeSiopeMunicipalities", 1);
  requireCount(cov.matchedToIpaRegion, "coverage.matchedToIpaRegion");
  requireCount(cov.unmatchedToIpaRegion, "coverage.unmatchedToIpaRegion");
  requireCount(cov.withMovements, "coverage.withMovements", 1);
  requireCount(cov.withRegion, "coverage.withRegion");
  requireCount(cov.withoutRegion, "coverage.withoutRegion");
  requireEuros(cov.receiptsWithoutRegion, "coverage.receiptsWithoutRegion");
  requireCount(cov.movementRows, "coverage.movementRows", 1);
  requireCount(cov.includedMovementRows, "coverage.includedMovementRows", 1);
  if (cov.malformedRows !== 0) throw new Error("SIOPE entrate: coverage.malformedRows deve essere 0");
  requireCount(cov.withPopulation, "coverage.withPopulation");
  requireCount(cov.withoutPopulation, "coverage.withoutPopulation");

  if (!Array.isArray(s.monthly) || s.monthly.length < 1 || s.monthly.length > 12) {
    throw new Error("SIOPE entrate: monthly non valido");
  }
  for (let i = 0; i < s.monthly.length; i += 1) {
    const item = requireObject(s.monthly[i], `monthly[${i}]`);
    assertExactKeys(item, ["month", "label", "flow", "cumulative"], `monthly[${i}]`);
    requireMonth(item.month, `monthly[${i}].month`);
    requireNonEmptyTrimmed(item.label, `monthly[${i}].label`);
    requireEuros(item.flow, `monthly[${i}].flow`);
    requireEuros(item.cumulative, `monthly[${i}].cumulative`);
  }

  if (!Array.isArray(s.regions) || s.regions.length !== 20) {
    throw new Error("SIOPE entrate: regions deve contenere 20 Regioni");
  }
  for (let i = 0; i < s.regions.length; i += 1) {
    const item = requireObject(s.regions[i], `regions[${i}]`);
    assertExactKeys(item, [
      "region",
      "value",
      "perCapitaValue",
      "population",
      "perCapita",
      "municipalities",
      "municipalitiesWithPopulation",
    ], `regions[${i}]`);
    requireRegion(item.region, `regions[${i}].region`);
    requireEuros(item.value, `regions[${i}].value`);
    requireEuros(item.perCapitaValue, `regions[${i}].perCapitaValue`);
    requirePopulation(item.population, `regions[${i}].population`);
    requireOptionalEuros(item.perCapita, `regions[${i}].perCapita`);
    requireCount(item.municipalities, `regions[${i}].municipalities`, 1);
    requireCount(item.municipalitiesWithPopulation, `regions[${i}].municipalitiesWithPopulation`);
  }

  if (!Array.isArray(s.titles) || s.titles.length < 1) {
    throw new Error("SIOPE entrate: titles non valido");
  }
  for (let i = 0; i < s.titles.length; i += 1) {
    const item = requireObject(s.titles[i], `titles[${i}]`);
    assertExactKeys(item, ["code", "label", "value"], `titles[${i}]`);
    requireTitleCode(item.code, `titles[${i}].code`);
    requireNonEmptyTrimmed(item.label, `titles[${i}].label`);
    requireEuros(item.value, `titles[${i}].value`);
  }

  const src = requireObject(s.source, "source");
  assertExactKeys(src, [
    "siopeOwner",
    "siopeMovementsUrl",
    "siopeRegistryUrl",
    "ipaUrl",
    "siopeMovementsLastModified",
    "siopeRegistryLastModified",
    "ipaLastModified",
    "siopeMovementsEtag",
    "siopeRegistryEtag",
    "ipaEtag",
    "siopeMovementsSha256",
    "siopeRegistrySha256",
    "ipaSha256",
    "observedAt",
    "publicationDate",
    "acquisitionDate",
    "checkedAt",
    "license",
  ], "source");
  requireNonEmptyTrimmed(src.siopeOwner, "source.siopeOwner");
  requireUrl(src.siopeMovementsUrl, "source.siopeMovementsUrl");
  if (src.siopeRegistryUrl !== `${SIOPE_BASE}/SIOPE_ANAGRAFICHE.zip`) {
    throw new Error("SIOPE entrate: source.siopeRegistryUrl non valido");
  }
  if (src.ipaUrl !== IPA_URL) throw new Error("SIOPE entrate: source.ipaUrl non valido");
  requireOptionalTimestamp(src.siopeMovementsLastModified, "source.siopeMovementsLastModified");
  requireOptionalTimestamp(src.siopeRegistryLastModified, "source.siopeRegistryLastModified");
  requireOptionalTimestamp(src.ipaLastModified, "source.ipaLastModified");
  requireOptionalText(src.siopeMovementsEtag, "source.siopeMovementsEtag");
  requireOptionalText(src.siopeRegistryEtag, "source.siopeRegistryEtag");
  requireOptionalText(src.ipaEtag, "source.ipaEtag");
  requireSha256(src.siopeMovementsSha256, "source.siopeMovementsSha256");
  requireSha256(src.siopeRegistrySha256, "source.siopeRegistrySha256");
  requireSha256(src.ipaSha256, "source.ipaSha256");
  requireIsoDatetimeOffset(src.observedAt, "source.observedAt");
  if (src.publicationDate !== null) throw new Error("SIOPE entrate: source.publicationDate deve essere null");
  requireIsoDatetimeOffset(src.acquisitionDate, "source.acquisitionDate");
  requireIsoDatetimeOffset(src.checkedAt, "source.checkedAt");
  if (src.license !== "not-declared") throw new Error("SIOPE entrate: source.license non valida");

  const meth = requireObject(s.methodology, "methodology");
  assertExactKeys(meth, [
    "measure",
    "periodicity",
    "territorialJoin",
    "populationSource",
    "populationReference",
    "populationSourceLastModified",
    "perCapitaCoverage",
    "warning",
  ], "methodology");
  requireNonEmptyTrimmed(meth.measure, "methodology.measure");
  requireNonEmptyTrimmed(meth.periodicity, "methodology.periodicity");
  requireNonEmptyTrimmed(meth.territorialJoin, "methodology.territorialJoin");
  requireNonEmptyTrimmed(meth.populationSource, "methodology.populationSource");
  requireNonEmptyTrimmed(meth.populationReference, "methodology.populationReference");
  requireOptionalTimestamp(meth.populationSourceLastModified, "methodology.populationSourceLastModified");
  requireNonEmptyTrimmed(meth.perCapitaCoverage, "methodology.perCapitaCoverage");
  requireNonEmptyTrimmed(meth.warning, "methodology.warning");

  return s as unknown as SiopeMunicipalReceiptsSnapshot;
}

/** Fast fail-closed structural parser for municipal receipts detail artifacts. */
function parseDetailFast(rawDetail: unknown): SiopeMunicipalReceiptsDetail {
  const d = requireObject(rawDetail, "dettaglio");
  assertExactKeys(d, [
    "schemaVersion",
    "scope",
    "flow",
    "unit",
    "accountingBasis",
    "year",
    "latestMonth",
    "generatedAt",
    "titleOrder",
    "titleLabels",
    "columns",
    "coverage",
    "municipalities",
    "methodology",
  ], "dettaglio");

  if (d.schemaVersion !== 1 || d.scope !== "municipal-receipts-detail" || d.flow !== "entrate" ||
      d.unit !== "EUR-cent" || d.accountingBasis !== "cash") {
    throw new Error("SIOPE entrate: intestazione dettaglio non valida");
  }
  if (d.year !== 2024 && d.year !== 2025 && d.year !== 2026) {
    throw new Error("SIOPE entrate: anno dettaglio non valido");
  }
  requireMonth(d.latestMonth, "latestMonth");
  requireTimestamp(d.generatedAt, "generatedAt");

  if (!Array.isArray(d.titleOrder) || d.titleOrder.length !== 9) {
    throw new Error("SIOPE entrate: titleOrder non valido");
  }
  for (let i = 0; i < 9; i += 1) {
    if (d.titleOrder[i] !== SIOPE_RECEIPT_TITLE_ORDER[i]) {
      throw new Error("SIOPE entrate: ordine Titoli non riconciliato");
    }
  }
  const rawLabels = requireObject(d.titleLabels, "titleLabels");
  assertExactKeys(rawLabels, SIOPE_RECEIPT_TITLE_ORDER, "titleLabels");
  for (let i = 0; i < SIOPE_RECEIPT_TITLE_ORDER.length; i += 1) {
    const code = SIOPE_RECEIPT_TITLE_ORDER[i];
    requireNonEmptyTrimmed(rawLabels[code], `titleLabels.${code}`);
  }
  if (!Array.isArray(d.columns) || d.columns.length !== 8) {
    throw new Error("SIOPE entrate: columns non valido");
  }
  for (let i = 0; i < 8; i += 1) {
    if (d.columns[i] !== EXPECTED_DETAIL_COLUMNS[i]) {
      throw new Error("SIOPE entrate: columns non riconciliato");
    }
  }

  const cov = requireObject(d.coverage, "coverage");
  assertExactKeys(cov, [
    "activeMunicipalities",
    "withMovements",
    "withoutMovements",
    "withPopulation",
    "withRegion",
    "withIpaIdentifier",
  ], "coverage");
  requireCount(cov.activeMunicipalities, "coverage.activeMunicipalities", 1);
  requireCount(cov.withMovements, "coverage.withMovements", 1);
  requireCount(cov.withoutMovements, "coverage.withoutMovements", 0);
  requireCount(cov.withPopulation, "coverage.withPopulation", 0);
  requireCount(cov.withRegion, "coverage.withRegion", 0);
  requireCount(cov.withIpaIdentifier, "coverage.withIpaIdentifier", 0);

  const meth = requireObject(d.methodology, "methodology");
  assertExactKeys(meth, ["join", "absence", "amounts"], "methodology");
  requireNonEmptyTrimmed(meth.join, "methodology.join");
  requireNonEmptyTrimmed(meth.absence, "methodology.absence");
  requireNonEmptyTrimmed(meth.amounts, "methodology.amounts");

  const rawRows = d.municipalities;
  if (!Array.isArray(rawRows) || rawRows.length < 1) {
    throw new Error("SIOPE entrate: municipalities vuoto o non valido");
  }
  for (let i = 0; i < rawRows.length; i += 1) {
    const row = rawRows[i];
    if (!Array.isArray(row) || row.length !== 8) {
      throw new Error(`SIOPE entrate: riga ${i} tupla non valida`);
    }
    const taxCode = row[0];
    if (typeof taxCode !== "string" || !is11Digits(taxCode)) {
      throw new Error(`SIOPE entrate: codice fiscale non valido alla riga ${i}`);
    }
    const ipaCode = row[1];
    if (ipaCode !== null && (typeof ipaCode !== "string" || !isIpaCode(ipaCode))) {
      throw new Error(`SIOPE entrate: codice IPA non valido alla riga ${i}`);
    }
    const name = row[2];
    if (typeof name !== "string" || name.length === 0 || name.trim().length === 0) {
      throw new Error(`SIOPE entrate: nome non valido alla riga ${i}`);
    }
    const province = row[3];
    if (typeof province !== "string" || province.length === 0 || province.trim().length === 0) {
      throw new Error(`SIOPE entrate: provincia non valida alla riga ${i}`);
    }
    const reg = row[4];
    if (reg !== null) {
      if (typeof reg !== "string" || !CANONICAL_REGION_SET.has(reg.trim())) {
        throw new Error(`SIOPE entrate: Regione IPA non canonica alla riga ${i}`);
      }
    }
    const pop = row[5];
    if (pop !== null && (!Number.isSafeInteger(pop) || (pop as number) < 2)) {
      throw new Error(`SIOPE entrate: popolazione non valida alla riga ${i}`);
    }
    const totalVal = row[6];
    if (totalVal !== null && !Number.isSafeInteger(totalVal)) {
      throw new Error(`SIOPE entrate: totalCents non valido alla riga ${i}`);
    }
    const titles = row[7];
    if (titles !== null) {
      if (!Array.isArray(titles) || titles.length !== 9) {
        throw new Error(`SIOPE entrate: titleCents non valido alla riga ${i}`);
      }
      for (let t = 0; t < 9; t += 1) {
        if (!Number.isSafeInteger(titles[t])) {
          throw new Error(`SIOPE entrate: titleCents[${t}] non valido alla riga ${i}`);
        }
      }
    }
  }
  return d as unknown as SiopeMunicipalReceiptsDetail;
}

export function validateSiopeReceiptsArtifacts(rawSummary: unknown, rawDetail: unknown, expectedYear: number) {
  const snapshot = parseSummaryFast(rawSummary);
  const detail = parseDetailFast(rawDetail);
  equal(snapshot.year, expectedYear, "anno snapshot");
  equal(detail.year, expectedYear, "anno dettaglio");
  equal(detail.latestMonth, snapshot.latestMonth, "periodo dettaglio");
  equal(snapshot.latestMonthLabel, MONTH_LABELS[snapshot.latestMonth - 1], "ultimo mese");
  const observation = new Date(snapshot.generatedAt);
  if (snapshot.year > observation.getUTCFullYear() ||
      (snapshot.year === observation.getUTCFullYear() && snapshot.latestMonth > observation.getUTCMonth() + 1)) {
    throw new Error("SIOPE entrate: periodo successivo all’osservazione");
  }
  equal(detail.generatedAt, snapshot.generatedAt, "acquisizione dettaglio");
  equal(snapshot.source.observedAt, snapshot.generatedAt, "osservazione");
  if (Date.parse(snapshot.source.acquisitionDate) > Date.parse(snapshot.source.observedAt) ||
      Date.parse(snapshot.source.checkedAt) < Date.parse(snapshot.source.acquisitionDate)) {
    throw new Error("SIOPE entrate: ordine delle date di provenienza non valido");
  }
  equal(snapshot.source.siopeMovementsUrl, `${SIOPE_BASE}/SIOPE_ENTRATE.${expectedYear}.zip`, "URL movimenti");
  equal(snapshot.methodology.populationSourceLastModified, snapshot.source.siopeRegistryLastModified, "fonte popolazione");
  for (let i = 0; i < SIOPE_RECEIPT_TITLE_ORDER.length; i += 1) {
    const code = SIOPE_RECEIPT_TITLE_ORDER[i] as SiopeReceiptTitleCode;
    equal(detail.titleLabels[code], SIOPE_RECEIPT_TITLES[code], `etichetta Titolo ${code}`);
  }
  unique(snapshot.regions.map((row) => row.region), "Regioni duplicate");
  unique(snapshot.titles.map((row) => row.code), "Titoli duplicati");

  // Single pass over all municipal rows for identity uniqueness, title sum,
  // national/coverage/regional/title reconciliations.
  const rows = detail.municipalities;
  const seenTax = new Set<string>();
  const seenIpa = new Set<string>();
  type RegionAcc = {
    value: number;
    municipalities: number;
    coveredMunicipalities: number;
    population: number;
    perCapitaValue: number;
  };
  const regionAccs = new Map<string, RegionAcc>();
  for (let i = 0; i < snapshot.regions.length; i += 1) {
    regionAccs.set(snapshot.regions[i].region, {
      value: 0,
      municipalities: 0,
      coveredMunicipalities: 0,
      population: 0,
      perCapitaValue: 0,
    });
  }
  const titleTotals = [0, 0, 0, 0, 0, 0, 0, 0, 0];

  let observedCount = 0;
  let withPopObservedCount = 0;
  let withoutRegionObservedCount = 0;
  let total = 0;
  let receiptsWithPopulation = 0;
  let populationCovered = 0;
  let receiptsWithoutRegion = 0;
  let matchedToIpaRegion = 0;
  let detailWithPopulation = 0;
  let detailWithIpaIdentifier = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const taxCode = row[0];
    if (seenTax.has(taxCode)) throw new Error("SIOPE entrate: codici fiscali duplicati non riconciliato");
    seenTax.add(taxCode);
    const ipa = row[1];
    if (ipa !== null) {
      if (seenIpa.has(ipa)) throw new Error("SIOPE entrate: codici IPA duplicati non riconciliato");
      seenIpa.add(ipa);
      detailWithIpaIdentifier += 1;
    }
    const reg = row[4];
    if (reg !== null) matchedToIpaRegion += 1;
    const pop = row[5];
    if (pop !== null) detailWithPopulation += 1;

    const totalVal = row[6];
    const titles = row[7];
    equal(totalVal === null, titles === null, `assenza ${taxCode}`);
    if (totalVal !== null && titles !== null) {
      let rowSum = 0;
      for (let t = 0; t < 9; t += 1) {
        rowSum = addSafe(rowSum, titles[t]);
        titleTotals[t] = addSafe(titleTotals[t], titles[t]);
      }
      equal(rowSum, totalVal, `Titoli del Comune ${taxCode}`);
      observedCount += 1;
      total = addSafe(total, totalVal);
      if (pop !== null) {
        withPopObservedCount += 1;
        receiptsWithPopulation = addSafe(receiptsWithPopulation, totalVal);
        populationCovered = addSafe(populationCovered, pop);
      }
      if (reg === null) {
        withoutRegionObservedCount += 1;
        receiptsWithoutRegion = addSafe(receiptsWithoutRegion, totalVal);
      } else {
        const acc = regionAccs.get(reg);
        if (acc) {
          acc.value = addSafe(acc.value, totalVal);
          acc.municipalities += 1;
          if (pop !== null) {
            acc.coveredMunicipalities += 1;
            acc.population = addSafe(acc.population, pop);
            acc.perCapitaValue = addSafe(acc.perCapitaValue, totalVal);
          }
        }
      }
    }
  }

  equal(total, toCents(snapshot.totalCollected), "totale nazionale");
  equal(receiptsWithPopulation, toCents(snapshot.receiptsWithPopulation), "incassi con popolazione");
  equal(populationCovered, snapshot.populationCovered, "popolazione");
  equal(snapshot.nationalPerCapita === null ? null : toCents(snapshot.nationalPerCapita),
    perCapita(toCents(snapshot.receiptsWithPopulation), snapshot.populationCovered), "pro capite nazionale");
  const coverage = snapshot.coverage;
  equal(rows.length, coverage.activeSiopeMunicipalities, "Comuni attivi");
  equal(observedCount, coverage.withMovements, "Comuni con movimenti");
  equal(withoutRegionObservedCount, coverage.withoutRegion, "Comuni senza Regione");
  equal(observedCount - withoutRegionObservedCount, coverage.withRegion, "Comuni con Regione");
  equal(receiptsWithoutRegion, toCents(coverage.receiptsWithoutRegion), "incassi senza Regione");
  equal(withPopObservedCount, coverage.withPopulation, "Comuni con popolazione");
  equal(observedCount - withPopObservedCount, coverage.withoutPopulation, "Comuni senza popolazione");
  equal(matchedToIpaRegion, coverage.matchedToIpaRegion, "join IPA");
  equal(rows.length - coverage.matchedToIpaRegion, coverage.unmatchedToIpaRegion, "join IPA assente");
  if (coverage.includedMovementRows > coverage.movementRows || coverage.includedMovementRows < observedCount) {
    throw new Error("SIOPE entrate: conteggi delle righe movimento non validi");
  }
  equal(detail.coverage.activeMunicipalities, rows.length, "copertura dettaglio");
  equal(detail.coverage.withMovements, observedCount, "movimenti dettaglio");
  equal(detail.coverage.withoutMovements, rows.length - observedCount, "assenze dettaglio");
  equal(detail.coverage.withPopulation, detailWithPopulation, "popolazione dettaglio");
  equal(detail.coverage.withRegion, coverage.matchedToIpaRegion, "Regioni dettaglio");
  equal(detail.coverage.withIpaIdentifier, detailWithIpaIdentifier, "identificativi IPA");

  equal(snapshot.monthly.length, snapshot.latestMonth, "copertura mesi consecutivi");
  let cumulative = 0;
  for (let index = 0; index < snapshot.monthly.length; index += 1) {
    const point = snapshot.monthly[index];
    equal(point.month, index + 1, "ordine mesi");
    equal(point.label, MONTH_LABELS[index], "etichetta mese");
    cumulative = addSafe(cumulative, toCents(point.flow));
    equal(toCents(point.cumulative), cumulative, "cumulato mensile");
  }
  equal(cumulative, total, "flussi mensili");
  equal(sum(snapshot.regions.map((row) => toCents(row.value))) + toCents(coverage.receiptsWithoutRegion), total, "totale Regioni");
  equal(sum(snapshot.titles.map((row) => toCents(row.value))), total, "totale Titoli");
  for (let i = 0; i < snapshot.regions.length; i += 1) {
    const item = snapshot.regions[i];
    const acc = regionAccs.get(item.region)!;
    equal(toCents(item.value), acc.value, `totale ${item.region}`);
    equal(item.municipalities, acc.municipalities, `Comuni ${item.region}`);
    equal(item.municipalitiesWithPopulation, acc.coveredMunicipalities, `copertura ${item.region}`);
    equal(item.population, acc.coveredMunicipalities ? acc.population : null, `popolazione ${item.region}`);
    equal(toCents(item.perCapitaValue), acc.perCapitaValue, `numeratore ${item.region}`);
    equal(item.perCapita === null ? null : toCents(item.perCapita), perCapita(toCents(item.perCapitaValue), item.population), `pro capite ${item.region}`);
  }
  const titleByCode = new Map(snapshot.titles.map((row) => [row.code, row]));
  for (let index = 0; index < detail.titleOrder.length; index += 1) {
    const code = detail.titleOrder[index];
    const amount = titleTotals[index];
    const title = titleByCode.get(code);
    equal(title ? toCents(title.value) : 0, amount, `Titolo ${code}`);
    if (title) equal(title.label, detail.titleLabels[code], `etichetta Titolo ${code}`);
  }
  return { snapshot, detail };
}
