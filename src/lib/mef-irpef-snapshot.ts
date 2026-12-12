import { join } from "node:path";
import {
  MEF_IRPEF_DATASET_ID,
  MEF_IRPEF_INCOME_BAND_MEASURE_ORDER,
  MEF_IRPEF_INCOME_SOURCE_MEASURE_ORDER,
  MEF_IRPEF_MEASURE_ORDER,
  MEF_IRPEF_SUMMARY_MEASURE_ORDER,
  MEF_IRPEF_TAX_YEAR,
  type MefIrpefAggregateMeasure,
  type MefIrpefIncomeBandMeasureKey,
  type MefIrpefIncomeSourceMeasureKey,
  type MefIrpefMeasureKey,
  type MefIrpefPackedMunicipality,
  type MefIrpefSnapshotData,
  type MefIrpefSnapshotMeta,
  type MefIrpefStoredAggregate,
  type MefIrpefStoredProvince,
  type MefIrpefStoredRegion,
  type MefIrpefSummaryMeasureKey,
  validateMefIrpefMeta,
  validateMefIrpefSnapshot,
} from "@/lib/data/mef-irpef-contract";
import { readJsonSnapshot, readJsonSnapshotWithDigest } from "@/lib/data/read-json-snapshot";
import { swissBorderZoneByIstatCode } from "@/lib/data/swiss-border-municipalities";

export type MefIrpefLevel = "region" | "province" | "municipality";
export type MefIrpefDetail = "summary" | "income-sources" | "income-bands" | "all";

export type MefIrpefQuery = Readonly<{
  year?: number;
  level?: MefIrpefLevel;
  region?: string;
  province?: string;
  code?: string;
  query?: string;
  detail?: MefIrpefDetail;
  limit?: number;
  offset?: number;
}>;

export type ReportedMeasure =
  | Readonly<{
      coverage: "complete";
      frequency: number;
      amountCents: number;
    }>
  | Readonly<{
      coverage: "partial";
      knownFrequency: number;
      knownAmountCents: number;
      suppressedRows: number;
      suppressedFrequencyRows?: number;
      suppressedAmountRows?: number;
    }>;

type MefIrpefMeasureGroup<Key extends MefIrpefMeasureKey> = Readonly<
  Record<Key, ReportedMeasure>
>;

export type MefIrpefMeasures = MefIrpefMeasureGroup<MefIrpefSummaryMeasureKey>;
export type MefIrpefIncomeSources = MefIrpefMeasureGroup<MefIrpefIncomeSourceMeasureKey>;
export type MefIrpefIncomeBands = MefIrpefMeasureGroup<MefIrpefIncomeBandMeasureKey>;
export type MefIrpefBreakdowns = Readonly<{
  incomeSources?: MefIrpefIncomeSources;
  incomeBands?: MefIrpefIncomeBands;
}>;

export type MefIrpefPublicAggregate = Readonly<{
  taxpayers: number;
  measures: MefIrpefMeasures;
  breakdowns?: MefIrpefBreakdowns;
}>;

export type MefIrpefTerritoryRecord = Readonly<{
  territory:
    | Readonly<{ level: "region"; code: string; name: string; sourceNames: readonly string[] }>
    | Readonly<{
        level: "province";
        code: string;
        abbreviation: string;
        regionCode: string;
      }>
    | Readonly<{
        level: "municipality";
        code: string;
        cadastralCode: string;
        name: string;
        provinceCode: string;
        provinceAbbreviation: string;
        regionCode: string;
        /** In the 20 km zone of Annex B (22/12/2023): cross-border income can be missing (#869). */
        swissBorderZone: boolean;
      }>;
  taxpayers: number;
  measures: MefIrpefMeasures;
  breakdowns?: MefIrpefBreakdowns;
}>;

export type MefIrpefPublicDefinitions = Readonly<
  Record<"taxpayers" | MefIrpefSummaryMeasureKey, string> &
  Partial<Record<MefIrpefIncomeSourceMeasureKey | MefIrpefIncomeBandMeasureKey, string>>
>;

export type MefIrpefQueryResult = Readonly<{
  dataset: typeof MEF_IRPEF_DATASET_ID;
  period: MefIrpefSnapshotMeta["period"];
  level: MefIrpefLevel;
  query: Readonly<Required<Pick<MefIrpefQuery, "limit" | "offset">> & Omit<MefIrpefQuery, "limit" | "offset">>;
  pagination: Readonly<{
    total: number;
    offset: number;
    limit: number;
    returned: number;
  }>;
  matchedTotals: MefIrpefPublicAggregate;
  data: readonly MefIrpefTerritoryRecord[];
  national: Readonly<{
    assigned: MefIrpefPublicAggregate;
    unassigned: MefIrpefPublicAggregate & Readonly<{ label: "Mancante/errata" }>;
    allSource: MefIrpefPublicAggregate;
  }>;
  coverage: MefIrpefSnapshotMeta["coverage"];
  definitions: MefIrpefPublicDefinitions;
  methodology: MefIrpefSnapshotMeta["methodology"];
  caveats: readonly string[];
  provenance: Readonly<{
    source: MefIrpefSnapshotMeta["source"];
    lockSha256: string;
    dataArtifactBytes: number;
    dataArtifactSha256: string;
  }>;
}>;

export type MefIrpefQueryErrorCode = "invalid_query" | "not_found";

export class MefIrpefQueryError extends Error {
  readonly code: MefIrpefQueryErrorCode;
  readonly status: 400 | 404;

  constructor(code: MefIrpefQueryErrorCode, message: string) {
    super(message);
    this.name = "MefIrpefQueryError";
    this.code = code;
    this.status = code === "not_found" ? 404 : 400;
  }
}

type NormalizedQuery = Readonly<{
  year: typeof MEF_IRPEF_TAX_YEAR;
  level: MefIrpefLevel;
  region?: string;
  province?: string;
  code?: string;
  query?: string;
  detail: MefIrpefDetail;
  limit: number;
  offset: number;
}>;

type AggregateInternalRecord = {
  kind: "aggregate";
  territory:
    | Readonly<{ level: "region"; code: string; name: string; sourceNames: readonly string[] }>
    | Readonly<{ level: "province"; code: string; abbreviation: string; regionCode: string }>;
  aggregate: MefIrpefStoredAggregate;
  sortKey: string;
  regionCode: string;
  provinceCode?: string;
  summaryPublic: MefIrpefPublicAggregate | null;
  otherDetailPublic: Partial<Record<MefIrpefDetail, MefIrpefPublicAggregate>> | null;
};

type MunicipalityInternalRecord = {
  kind: "municipality";
  territory: Readonly<{
    level: "municipality";
    code: string;
    cadastralCode: string;
    name: string;
    provinceCode: string;
    provinceAbbreviation: string;
    regionCode: string;
  }>;
  row: MefIrpefPackedMunicipality;
  sortKey: string;
  regionCode: string;
  provinceCode: string;
  searchText: string;
  summaryPublic: MefIrpefPublicAggregate | null;
  otherDetailPublic: Partial<Record<MefIrpefDetail, MefIrpefPublicAggregate>> | null;
};

type InternalRecord = AggregateInternalRecord | MunicipalityInternalRecord;

// Literal paths let Next.js NFT trace both artifacts while keeping 2.58 MB of JSON
// out of TypeScript's typechecker and out of cold module imports.
const META_PATH = join(process.cwd(), "src/data/generated/mef-irpef-2024.meta.json");
const DATA_PATH = join(process.cwd(), "src/data/generated/mef-irpef-2024.data.json");
const MAX_META_BYTES = 128 * 1024;
const MAX_DATA_BYTES = 8 * 1024 * 1024;

export const mefIrpefMetadata: MefIrpefSnapshotMeta = validateMefIrpefMeta(
  readJsonSnapshot(META_PATH, MAX_META_BYTES),
);

const PROVENANCE: MefIrpefQueryResult["provenance"] = Object.freeze({
  source: mefIrpefMetadata.source,
  lockSha256: mefIrpefMetadata.lockSha256,
  dataArtifactBytes: mefIrpefMetadata.dataArtifactBytes,
  dataArtifactSha256: mefIrpefMetadata.dataArtifactSha256,
});

const CAVEATS = Object.freeze([
  "L’imposta netta è l’imposta netta dichiarata nelle statistiche MEF: non è il gettito fiscale totale.",
  "I valori IRPEF non vengono sottratti alla spesa o al saldo CPT: fonti, perimetri e significati non sono equivalenti.",
  "I valori oscurati per tutela statistica restano parziali: non vengono trasformati in zero né stimati.",
  "La riga Mancante/errata resta separata dagli aggregati territoriali e compare soltanto nella riconciliazione nazionale.",
  "Questi aggregati non dimostrano evasione, frode, responsabilità individuali o qualità dei servizi.",
  "swissBorderZone=true indica i Comuni entro 20 km dal confine svizzero (Allegato B dell'accordo amichevole Italia-Svizzera del 22/12/2023): il reddito dei frontalieri tassato in Svizzera può mancare, quindi contribuenti e redditi risultano bassi rispetto ai residenti. Non è un errore della fonte e DVNS non lo stima.",
]);
const INCOME_SOURCE_CAVEAT =
  "Le frequenze delle fonti di reddito si sovrappongono: la stessa persona può comparire in più categorie e non vanno sommate come contribuenti distinti.";
const INCOME_BAND_CAVEAT =
  "Le fasce di reddito complessivo sono disgiunte; la fascia non positiva può avere un ammontare negativo e le celle oscurate impediscono una riconciliazione completa.";

function buildDefinitions(detail: MefIrpefDetail): MefIrpefPublicDefinitions {
  const keys: MefIrpefMeasureKey[] = [...MEF_IRPEF_SUMMARY_MEASURE_ORDER];
  if (detail === "income-sources" || detail === "all") {
    keys.push(...MEF_IRPEF_INCOME_SOURCE_MEASURE_ORDER);
  }
  if (detail === "income-bands" || detail === "all") {
    keys.push(...MEF_IRPEF_INCOME_BAND_MEASURE_ORDER);
  }
  return Object.freeze(Object.fromEntries([
    ["taxpayers", mefIrpefMetadata.definitions.taxpayers],
    ...keys.map((key) => [key, mefIrpefMetadata.definitions[key]]),
  ])) as MefIrpefPublicDefinitions;
}

const DEFINITIONS_BY_DETAIL: Readonly<Record<MefIrpefDetail, MefIrpefPublicDefinitions>> = {
  summary: buildDefinitions("summary"),
  "income-sources": buildDefinitions("income-sources"),
  "income-bands": buildDefinitions("income-bands"),
  all: buildDefinitions("all"),
};

const CAVEATS_BY_DETAIL: Readonly<Record<MefIrpefDetail, readonly string[]>> = {
  summary: CAVEATS,
  "income-sources": Object.freeze([...CAVEATS, INCOME_SOURCE_CAVEAT]),
  "income-bands": Object.freeze([...CAVEATS, INCOME_BAND_CAVEAT]),
  all: Object.freeze([...CAVEATS, INCOME_SOURCE_CAVEAT, INCOME_BAND_CAVEAT]),
};

const ALLOWED_QUERY_KEYS = new Set([
  "year",
  "level",
  "region",
  "province",
  "code",
  "query",
  "detail",
  "limit",
  "offset",
]);

function invalid(message: string): never {
  throw new MefIrpefQueryError("invalid_query", message);
}

function notFound(message: string): never {
  throw new MefIrpefQueryError("not_found", message);
}

function optionalText(value: unknown, label: string, maxLength: number): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") invalid(`Il filtro ${label} deve essere testuale.`);
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    invalid(`Il filtro ${label} deve contenere da 1 a ${maxLength} caratteri.`);
  }
  return normalized;
}

function boundedInteger(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
  label: string,
): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || (value as number) < minimum || (value as number) > maximum) {
    invalid(`Il filtro ${label} deve essere un intero tra ${minimum} e ${maximum}.`);
  }
  return value as number;
}

function inferLevel(query: MefIrpefQuery): MefIrpefLevel {
  if (query.level !== undefined) {
    if (query.level !== "region" && query.level !== "province" && query.level !== "municipality") {
      invalid("Il livello deve essere region, province oppure municipality.");
    }
    return query.level;
  }
  if (typeof query.code === "string") {
    const length = query.code.trim().length;
    if (length === 2) return "region";
    if (length === 3) return "province";
    if (length === 6) return "municipality";
  }
  if (query.query !== undefined || query.province !== undefined) return "municipality";
  return "region";
}

function normalizeQuery(query: MefIrpefQuery | undefined): NormalizedQuery {
  const input = query ?? {};
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    invalid("La query MEF IRPEF deve essere un oggetto.");
  }
  let unsupportedKeys: string[] | null = null;
  for (const key in input) {
    if (Object.hasOwn(input, key) && !ALLOWED_QUERY_KEYS.has(key)) {
      (unsupportedKeys ??= []).push(key);
    }
  }
  if (unsupportedKeys !== null) {
    invalid(`Filtri MEF IRPEF non supportati: ${unsupportedKeys.join(", ")}.`);
  }
  const year = input.year ?? MEF_IRPEF_TAX_YEAR;
  if (year !== MEF_IRPEF_TAX_YEAR) {
    invalid(`Anno d’imposta non disponibile. Anno valido: ${MEF_IRPEF_TAX_YEAR}.`);
  }
  const level = inferLevel(input);
  const region = optionalText(input.region, "region", 100);
  const province = optionalText(input.province, "province", 3);
  const code = optionalText(input.code, "code", 6);
  const term = optionalText(input.query, "query", 100);
  const detail = input.detail ?? "summary";
  if (detail !== "summary" && detail !== "income-sources" && detail !== "income-bands" && detail !== "all") {
    invalid("Il dettaglio deve essere summary, income-sources, income-bands oppure all.");
  }
  const limit = boundedInteger(input.limit, 20, 1, 100, "limit");
  const offset = boundedInteger(input.offset, 0, 0, 100_000, "offset");

  if (code && !/^\d+$/.test(code)) invalid("Il filtro code deve contenere soltanto cifre.");
  const expectedCodeLength = level === "region" ? 2 : level === "province" ? 3 : 6;
  if (code && code.length !== expectedCodeLength) {
    invalid(`Il filtro code deve contenere ${expectedCodeLength} cifre per il livello ${level}.`);
  }
  if (level !== "municipality" && term) invalid("Il filtro query è ammesso soltanto per i Comuni.");
  if (level === "region" && province) invalid("Il filtro province non è ammesso per le Regioni.");
  if (code && term) invalid("Usa code oppure query, non entrambi.");
  if (level === "region" && code && region) invalid("Usa code oppure region, non entrambi.");
  if (level === "province" && code && province) invalid("Usa code oppure province, non entrambi.");
  if (level === "municipality" && !code && !term && !region && !province) {
    invalid("Per interrogare i Comuni indica almeno code, query, region oppure province.");
  }

  return { year, level, region, province, code, query: term, detail, limit, offset };
}

function isPureAscii(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 127) return false;
  }
  return true;
}

function normalizedSearch(value: string): string {
  if (isPureAscii(value)) {
    const trimmed = value.trim();
    const lower = trimmed.toLowerCase();
    return lower.includes("  ") || lower.includes("\t") || lower.includes("\n")
      ? lower.replace(/\s+/g, " ")
      : lower;
  }
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("it-IT")
    .replace(/\s+/g, " ")
    .trim();
}

const italianNameCollator = new Intl.Collator("it-IT", { sensitivity: "base" });

function compareRecords(left: InternalRecord, right: InternalRecord): number {
  const nameOrder = italianNameCollator.compare(left.sortKey, right.sortKey);
  if (nameOrder !== 0) return nameOrder;
  return left.territory.code < right.territory.code ? -1 : left.territory.code > right.territory.code ? 1 : 0;
}

function toReportedMeasure(measure: MefIrpefAggregateMeasure): ReportedMeasure {
  if (measure[2] === 0) {
    return { coverage: "complete", frequency: measure[0], amountCents: measure[1] };
  }
  if (measure[2] !== measure[3] || measure[2] !== measure[4]) {
    return {
      coverage: "partial",
      knownFrequency: measure[0],
      knownAmountCents: measure[1],
      suppressedRows: measure[2],
      suppressedFrequencyRows: measure[3],
      suppressedAmountRows: measure[4],
    };
  }
  return {
    coverage: "partial",
    knownFrequency: measure[0],
    knownAmountCents: measure[1],
    suppressedRows: measure[2],
  };
}

function toReportedCell(frequency: number | null, amount: number | null): ReportedMeasure {
  if (frequency !== null && amount !== null) {
    return { coverage: "complete", frequency, amountCents: amount };
  }
  const sf = frequency === null ? 1 : 0;
  const sa = amount === null ? 1 : 0;
  if (sf !== 1 || sa !== 1) {
    return {
      coverage: "partial",
      knownFrequency: frequency ?? 0,
      knownAmountCents: amount ?? 0,
      suppressedRows: 1,
      suppressedFrequencyRows: sf,
      suppressedAmountRows: sa,
    };
  }
  return {
    coverage: "partial",
    knownFrequency: 0,
    knownAmountCents: 0,
    suppressedRows: 1,
  };
}

function toSummaryMeasuresFromAggregate(measures: readonly MefIrpefAggregateMeasure[]): MefIrpefMeasures {
  return {
    comprehensiveIncome: toReportedMeasure(measures[0]),
    taxableIncome: toReportedMeasure(measures[1]),
    netTaxDeclared: toReportedMeasure(measures[2]),
    regionalSurtaxDue: toReportedMeasure(measures[3]),
    municipalSurtaxDue: toReportedMeasure(measures[4]),
  };
}

function toIncomeSourcesFromAggregate(measures: readonly MefIrpefAggregateMeasure[]): MefIrpefIncomeSources {
  return {
    buildingIncome: toReportedMeasure(measures[5]),
    employmentIncome: toReportedMeasure(measures[6]),
    pensionIncome: toReportedMeasure(measures[7]),
    selfEmploymentIncome: toReportedMeasure(measures[8]),
    ordinaryBusinessIncome: toReportedMeasure(measures[9]),
    simplifiedBusinessIncome: toReportedMeasure(measures[10]),
    participationIncome: toReportedMeasure(measures[11]),
  };
}

function toIncomeBandsFromAggregate(measures: readonly MefIrpefAggregateMeasure[]): MefIrpefIncomeBands {
  return {
    nonPositiveComprehensiveIncome: toReportedMeasure(measures[12]),
    comprehensiveIncome0To10000: toReportedMeasure(measures[13]),
    comprehensiveIncome10000To15000: toReportedMeasure(measures[14]),
    comprehensiveIncome15000To26000: toReportedMeasure(measures[15]),
    comprehensiveIncome26000To55000: toReportedMeasure(measures[16]),
    comprehensiveIncome55000To75000: toReportedMeasure(measures[17]),
    comprehensiveIncome75000To120000: toReportedMeasure(measures[18]),
    comprehensiveIncomeOver120000: toReportedMeasure(measures[19]),
  };
}

function toPublicAggregate(
  aggregate: MefIrpefStoredAggregate,
  detail: MefIrpefDetail,
): MefIrpefPublicAggregate {
  const measures = toSummaryMeasuresFromAggregate(aggregate.measures);
  if (detail === "summary") {
    return { taxpayers: aggregate.taxpayers, measures };
  }
  if (detail === "income-sources") {
    return {
      taxpayers: aggregate.taxpayers,
      measures,
      breakdowns: { incomeSources: toIncomeSourcesFromAggregate(aggregate.measures) },
    };
  }
  if (detail === "income-bands") {
    return {
      taxpayers: aggregate.taxpayers,
      measures,
      breakdowns: { incomeBands: toIncomeBandsFromAggregate(aggregate.measures) },
    };
  }
  return {
    taxpayers: aggregate.taxpayers,
    measures,
    breakdowns: {
      incomeSources: toIncomeSourcesFromAggregate(aggregate.measures),
      incomeBands: toIncomeBandsFromAggregate(aggregate.measures),
    },
  };
}

function toPublicAggregateFromRow(
  row: MefIrpefPackedMunicipality,
  detail: MefIrpefDetail,
): MefIrpefPublicAggregate {
  const measures: MefIrpefMeasures = {
    comprehensiveIncome: toReportedCell(row[7], row[8]),
    taxableIncome: toReportedCell(row[9], row[10]),
    netTaxDeclared: toReportedCell(row[11], row[12]),
    regionalSurtaxDue: toReportedCell(row[13], row[14]),
    municipalSurtaxDue: toReportedCell(row[15], row[16]),
  };
  if (detail === "summary") {
    return { taxpayers: row[6], measures };
  }
  const incomeSources = detail === "income-sources" || detail === "all"
    ? {
        buildingIncome: toReportedCell(row[17], row[18]),
        employmentIncome: toReportedCell(row[19], row[20]),
        pensionIncome: toReportedCell(row[21], row[22]),
        selfEmploymentIncome: toReportedCell(row[23], row[24]),
        ordinaryBusinessIncome: toReportedCell(row[25], row[26]),
        simplifiedBusinessIncome: toReportedCell(row[27], row[28]),
        participationIncome: toReportedCell(row[29], row[30]),
      }
    : undefined;
  const incomeBands = detail === "income-bands" || detail === "all"
    ? {
        nonPositiveComprehensiveIncome: toReportedCell(row[31], row[32]),
        comprehensiveIncome0To10000: toReportedCell(row[33], row[34]),
        comprehensiveIncome10000To15000: toReportedCell(row[35], row[36]),
        comprehensiveIncome15000To26000: toReportedCell(row[37], row[38]),
        comprehensiveIncome26000To55000: toReportedCell(row[39], row[40]),
        comprehensiveIncome55000To75000: toReportedCell(row[41], row[42]),
        comprehensiveIncome75000To120000: toReportedCell(row[43], row[44]),
        comprehensiveIncomeOver120000: toReportedCell(row[45], row[46]),
      }
    : undefined;
  return {
    taxpayers: row[6],
    measures,
    breakdowns: {
      ...(incomeSources ? { incomeSources } : {}),
      ...(incomeBands ? { incomeBands } : {}),
    },
  };
}

function getRecordPublicAggregate(record: InternalRecord, detail: MefIrpefDetail): MefIrpefPublicAggregate {
  if (detail === "summary") {
    let cached = record.summaryPublic;
    if (cached === null) {
      cached = record.kind === "municipality"
        ? toPublicAggregateFromRow(record.row, "summary")
        : toPublicAggregate(record.aggregate, "summary");
      record.summaryPublic = cached;
    }
    return cached;
  }
  const map = (record.otherDetailPublic ??= {});
  let cached = map[detail];
  if (!cached) {
    cached = record.kind === "municipality"
      ? toPublicAggregateFromRow(record.row, detail)
      : toPublicAggregate(record.aggregate, detail);
    map[detail] = cached;
  }
  return cached;
}

function toPublicRecord(
  record: InternalRecord,
  detail: MefIrpefDetail,
): MefIrpefTerritoryRecord {
  const pub = getRecordPublicAggregate(record, detail);
  const t = record.territory;
  let territory: MefIrpefTerritoryRecord["territory"];
  if (t.level === "municipality") {
    territory = {
      level: "municipality",
      code: t.code,
      cadastralCode: t.cadastralCode,
      name: t.name,
      provinceCode: t.provinceCode,
      provinceAbbreviation: t.provinceAbbreviation,
      regionCode: t.regionCode,
      swissBorderZone: swissBorderZoneByIstatCode(t.code) !== null,
    };
  } else if (t.level === "province") {
    territory = {
      level: "province",
      code: t.code,
      abbreviation: t.abbreviation,
      regionCode: t.regionCode,
    };
  } else {
    territory = {
      level: "region",
      code: t.code,
      name: t.name,
      sourceNames: t.sourceNames.slice(),
    };
  }
  return pub.breakdowns
    ? { territory, taxpayers: pub.taxpayers, measures: pub.measures, breakdowns: pub.breakdowns }
    : { territory, taxpayers: pub.taxpayers, measures: pub.measures };
}

function foldRecordsForDetail(
  records: readonly InternalRecord[],
  detail: MefIrpefDetail,
): MefIrpefPublicAggregate {
  if (records.length === 1) {
    return getRecordPublicAggregate(records[0], detail);
  }
  const measureIndices: readonly number[] = detail === "summary"
    ? [0, 1, 2, 3, 4]
    : detail === "income-sources"
      ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
      : detail === "income-bands"
        ? [0, 1, 2, 3, 4, 12, 13, 14, 15, 16, 17, 18, 19]
        : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

  const measures = new Array<[number, number, number, number, number]>(MEF_IRPEF_MEASURE_ORDER.length);
  for (let i = 0; i < measureIndices.length; i += 1) {
    measures[measureIndices[i]] = [0, 0, 0, 0, 0];
  }
  let taxpayers = 0;
  for (let r = 0; r < records.length; r += 1) {
    const rec = records[r];
    if (rec.kind === "municipality") {
      const row = rec.row;
      taxpayers += row[6];
      for (let i = 0; i < measureIndices.length; i += 1) {
        const idx = measureIndices[i];
        const slot = measures[idx];
        const freq = row[7 + idx * 2] as number | null;
        const amt = row[8 + idx * 2] as number | null;
        if (freq === null || amt === null) slot[2] += 1;
        if (freq === null) slot[3] += 1;
        else slot[0] += freq;
        if (amt === null) slot[4] += 1;
        else slot[1] += amt;
      }
    } else {
      const agg = rec.aggregate;
      taxpayers += agg.taxpayers;
      const aggMeasures = agg.measures;
      for (let i = 0; i < measureIndices.length; i += 1) {
        const idx = measureIndices[i];
        const slot = measures[idx];
        const m = aggMeasures[idx];
        slot[0] += m[0];
        slot[1] += m[1];
        slot[2] += m[2];
        slot[3] += m[3];
        slot[4] += m[4];
      }
    }
  }
  return toPublicAggregate({ taxpayers, measures }, detail);
}

let cachedSnapshotData: MefIrpefSnapshotData | null = null;

function getSnapshotData(): MefIrpefSnapshotData {
  if (cachedSnapshotData) return cachedSnapshotData;
  const loaded = readJsonSnapshotWithDigest(DATA_PATH, MAX_DATA_BYTES);
  const validated = validateMefIrpefSnapshot(mefIrpefMetadata, loaded.value, {
    bytes: loaded.bytes,
    sha256: loaded.sha256,
  });
  cachedSnapshotData = validated.data;
  return cachedSnapshotData;
}

/** Declared comprehensive income per municipality (ISTAT code) for peer comparisons. */
export type MefIrpefMunicipalIncome = Readonly<{
  taxpayers: number;
  /** Null when the source suppresses the frequency or the amount. */
  comprehensiveIncomeFrequency: number | null;
  comprehensiveIncomeAmountCents: number | null;
}>;

let municipalIncome: ReadonlyMap<string, MefIrpefMunicipalIncome> | null = null;

export function mefIrpefMunicipalIncome(): ReadonlyMap<string, MefIrpefMunicipalIncome> {
  if (municipalIncome) return municipalIncome;
  const municipalities = getSnapshotData().municipalities;
  const map = new Map<string, MefIrpefMunicipalIncome>();
  for (let i = 0; i < municipalities.length; i += 1) {
    const row = municipalities[i];
    map.set(row[0], {
      taxpayers: row[6],
      comprehensiveIncomeFrequency: row[7],
      comprehensiveIncomeAmountCents: row[8],
    });
  }
  municipalIncome = map;
  return municipalIncome;
}

type SelectionCacheEntry = {
  matches: readonly InternalRecord[];
  matchedTotalsByDetail: Partial<Record<MefIrpefDetail, MefIrpefPublicAggregate>>;
};

type QueryState = {
  snapshot: MefIrpefSnapshotData;
  regionRecords: readonly AggregateInternalRecord[];
  provinceRecords: readonly AggregateInternalRecord[];
  municipalityRecords: readonly MunicipalityInternalRecord[];
  regionsByCode: ReadonlyMap<string, AggregateInternalRecord>;
  provincesByCode: ReadonlyMap<string, AggregateInternalRecord>;
  municipalitiesByCode: ReadonlyMap<string, MunicipalityInternalRecord>;
  regionCodeByLookup: ReadonlyMap<string, string>;
  provinceCodeByLookup: ReadonlyMap<string, string>;
  provincesByRegion: ReadonlyMap<string, readonly AggregateInternalRecord[]>;
  municipalitiesByRegion: ReadonlyMap<string, readonly MunicipalityInternalRecord[]>;
  municipalitiesByProvince: ReadonlyMap<string, readonly MunicipalityInternalRecord[]>;
  nationalByDetail: Readonly<Record<MefIrpefDetail, MefIrpefQueryResult["national"]>>;
  selectionCache: Map<string, SelectionCacheEntry>;
  trigramIndex: Map<string, Int32Array> | null;
};

const MAX_SELECTION_CACHE_ENTRIES = 128;

let cachedQueryState: QueryState | null = null;

function buildNationalByDetail(snapshot: MefIrpefSnapshotData): QueryState["nationalByDetail"] {
  const build = (detail: MefIrpefDetail): MefIrpefQueryResult["national"] => {
    const unassigned = toPublicAggregate(snapshot.national.unassigned, detail);
    return {
      assigned: toPublicAggregate(snapshot.national.assigned, detail),
      unassigned: { label: "Mancante/errata", ...unassigned },
      allSource: toPublicAggregate(snapshot.national.allSource, detail),
    };
  };
  return {
    summary: build("summary"),
    "income-sources": build("income-sources"),
    "income-bands": build("income-bands"),
    all: build("all"),
  };
}

function getQueryState(): QueryState {
  if (cachedQueryState) return cachedQueryState;
  const snapshot = getSnapshotData();

  const regionRecords: AggregateInternalRecord[] = snapshot.regions.map((region: MefIrpefStoredRegion): AggregateInternalRecord => ({
    kind: "aggregate",
    aggregate: region,
    sortKey: normalizedSearch(region.name),
    regionCode: region.code,
    territory: {
      level: "region",
      code: region.code,
      name: region.name,
      sourceNames: region.sourceNames,
    },
    summaryPublic: null,
    otherDetailPublic: null,
  })).sort(compareRecords);

  const provinceRecords: AggregateInternalRecord[] = snapshot.provinces.map((province: MefIrpefStoredProvince): AggregateInternalRecord => ({
    kind: "aggregate",
    aggregate: province,
    sortKey: normalizedSearch(province.abbreviation),
    regionCode: province.regionCode,
    provinceCode: province.code,
    territory: {
      level: "province",
      code: province.code,
      abbreviation: province.abbreviation,
      regionCode: province.regionCode,
    },
    summaryPublic: null,
    otherDetailPublic: null,
  })).sort(compareRecords);

  const rawMunicipalities = snapshot.municipalities;
  const municipalityRecords = new Array<MunicipalityInternalRecord>(rawMunicipalities.length);
  for (let i = 0; i < rawMunicipalities.length; i += 1) {
    const row = rawMunicipalities[i];
    const sortKey = normalizedSearch(row[2]);
    municipalityRecords[i] = {
      kind: "municipality",
      row,
      sortKey,
      regionCode: row[5],
      provinceCode: row[3],
      searchText: `${row[0]}\n${row[1].toLowerCase()}\n${sortKey}`,
      territory: {
        level: "municipality",
        code: row[0],
        cadastralCode: row[1],
        name: row[2],
        provinceCode: row[3],
        provinceAbbreviation: row[4],
        regionCode: row[5],
      },
      summaryPublic: null,
      otherDetailPublic: null,
    };
  }
  municipalityRecords.sort(compareRecords);

  const regionsByCode = new Map<string, AggregateInternalRecord>();
  const regionCodeByLookup = new Map<string, string>();
  for (const rec of regionRecords) {
    regionsByCode.set(rec.regionCode, rec);
    regionCodeByLookup.set(rec.regionCode, rec.regionCode);
    regionCodeByLookup.set(rec.sortKey, rec.regionCode);
    if (rec.territory.level === "region") {
      for (const sourceName of rec.territory.sourceNames) {
        const key = normalizedSearch(sourceName);
        if (!regionCodeByLookup.has(key)) regionCodeByLookup.set(key, rec.regionCode);
      }
    }
  }

  const provincesByCode = new Map<string, AggregateInternalRecord>();
  const provinceCodeByLookup = new Map<string, string>();
  const provincesByRegion = new Map<string, AggregateInternalRecord[]>();
  for (const rec of provinceRecords) {
    provincesByCode.set(rec.territory.code, rec);
    provinceCodeByLookup.set(rec.territory.code, rec.territory.code);
    if (rec.territory.level === "province") {
      provinceCodeByLookup.set(rec.territory.abbreviation, rec.territory.code);
    }
    let list = provincesByRegion.get(rec.regionCode);
    if (!list) {
      list = [];
      provincesByRegion.set(rec.regionCode, list);
    }
    list.push(rec);
  }

  const municipalitiesByCode = new Map<string, MunicipalityInternalRecord>();
  const municipalitiesByRegion = new Map<string, MunicipalityInternalRecord[]>();
  const municipalitiesByProvince = new Map<string, MunicipalityInternalRecord[]>();
  for (let i = 0; i < municipalityRecords.length; i += 1) {
    const rec = municipalityRecords[i];
    municipalitiesByCode.set(rec.territory.code, rec);
    let byReg = municipalitiesByRegion.get(rec.regionCode);
    if (!byReg) {
      byReg = [];
      municipalitiesByRegion.set(rec.regionCode, byReg);
    }
    byReg.push(rec);
    let byProv = municipalitiesByProvince.get(rec.provinceCode);
    if (!byProv) {
      byProv = [];
      municipalitiesByProvince.set(rec.provinceCode, byProv);
    }
    byProv.push(rec);
  }

  cachedQueryState = {
    snapshot,
    regionRecords,
    provinceRecords,
    municipalityRecords,
    regionsByCode,
    provincesByCode,
    municipalitiesByCode,
    regionCodeByLookup,
    provinceCodeByLookup,
    provincesByRegion,
    municipalitiesByRegion,
    municipalitiesByProvince,
    nationalByDetail: buildNationalByDetail(snapshot),
    selectionCache: new Map(),
    trigramIndex: null,
  };
  return cachedQueryState;
}

function getTrigramIndex(state: QueryState): Map<string, Int32Array> {
  if (state.trigramIndex) return state.trigramIndex;
  const buckets = new Map<string, number[]>();
  const records = state.municipalityRecords;
  for (let i = 0; i < records.length; i += 1) {
    const text = records[i].searchText;
    const len = text.length;
    for (let pos = 0; pos <= len - 3; pos += 1) {
      const gram = text.slice(pos, pos + 3);
      let list = buckets.get(gram);
      if (!list) {
        list = [i];
        buckets.set(gram, list);
      } else if (list[list.length - 1] !== i) {
        list.push(i);
      }
    }
  }
  const index = new Map<string, Int32Array>();
  for (const [gram, list] of buckets) {
    index.set(gram, Int32Array.from(list));
  }
  state.trigramIndex = index;
  return index;
}

function searchMunicipalitiesByTerm(
  state: QueryState,
  term: string,
  regionCode: string | undefined,
  provinceCode: string | undefined,
): MunicipalityInternalRecord[] {
  const pool = provinceCode
    ? (state.municipalitiesByProvince.get(provinceCode) ?? [])
    : regionCode
      ? (state.municipalitiesByRegion.get(regionCode) ?? [])
      : null;

  if (pool !== null) {
    const out: MunicipalityInternalRecord[] = [];
    for (let i = 0; i < pool.length; i += 1) {
      const rec = pool[i];
      if ((!regionCode || rec.regionCode === regionCode) && rec.searchText.includes(term)) {
        out.push(rec);
      }
    }
    return out;
  }

  if (term.length >= 3) {
    const trigramIndex = getTrigramIndex(state);
    let shortest: Int32Array | undefined;
    for (let pos = 0; pos <= term.length - 3; pos += 1) {
      const posting = trigramIndex.get(term.slice(pos, pos + 3));
      if (!posting) return [];
      if (!shortest || posting.length < shortest.length) shortest = posting;
    }
    const records = state.municipalityRecords;
    const out: MunicipalityInternalRecord[] = [];
    if (shortest) {
      for (let i = 0; i < shortest.length; i += 1) {
        const rec = records[shortest[i]];
        if (rec.searchText.includes(term)) out.push(rec);
      }
    }
    return out;
  }

  const records = state.municipalityRecords;
  const out: MunicipalityInternalRecord[] = [];
  for (let i = 0; i < records.length; i += 1) {
    const rec = records[i];
    if (rec.searchText.includes(term)) out.push(rec);
  }
  return out;
}

function resolveRegionCode(state: QueryState, value: string): string {
  const direct = state.regionCodeByLookup.get(value);
  if (direct) return direct;
  const found = state.regionCodeByLookup.get(normalizedSearch(value));
  if (!found) notFound(`Regione non trovata: ${value}.`);
  return found;
}

function resolveProvinceCode(state: QueryState, value: string): string {
  const direct = state.provinceCodeByLookup.get(value);
  if (direct) return direct;
  const found = state.provinceCodeByLookup.get(value.toLocaleUpperCase("it-IT"));
  if (!found) notFound(`Provincia non trovata: ${value}.`);
  return found;
}

function getOrSelect(state: QueryState, query: NormalizedQuery): {
  matches: readonly InternalRecord[];
  matchedTotals: MefIrpefPublicAggregate;
} {
  const regionCode = query.region ? resolveRegionCode(state, query.region) : undefined;
  const provinceCode = query.province ? resolveProvinceCode(state, query.province) : undefined;

  if (query.level === "region") {
    if (query.code) {
      const match = state.regionsByCode.get(query.code);
      if (!match) notFound(`Regione non trovata: ${query.code}.`);
      return { matches: [match], matchedTotals: getRecordPublicAggregate(match, query.detail) };
    }
    if (regionCode) {
      const match = state.regionsByCode.get(regionCode);
      const matches = match ? [match] : [];
      const matchedTotals = match
        ? getRecordPublicAggregate(match, query.detail)
        : foldRecordsForDetail(matches, query.detail);
      return { matches, matchedTotals };
    }
    return {
      matches: state.regionRecords,
      matchedTotals: state.nationalByDetail[query.detail].assigned,
    };
  }

  if (query.level === "province") {
    if (query.code) {
      const match = state.provincesByCode.get(query.code);
      if (!match || (regionCode && match.regionCode !== regionCode)) {
        notFound(`Provincia non trovata: ${query.code}.`);
      }
      return { matches: [match], matchedTotals: getRecordPublicAggregate(match, query.detail) };
    }
    if (provinceCode) {
      const match = state.provincesByCode.get(provinceCode);
      if (match && (!regionCode || match.regionCode === regionCode)) {
        return { matches: [match], matchedTotals: getRecordPublicAggregate(match, query.detail) };
      }
      return { matches: [], matchedTotals: foldRecordsForDetail([], query.detail) };
    }
    if (regionCode) {
      const matches = state.provincesByRegion.get(regionCode) ?? [];
      const reg = state.regionsByCode.get(regionCode);
      return {
        matches,
        matchedTotals: reg ? getRecordPublicAggregate(reg, query.detail) : foldRecordsForDetail(matches, query.detail),
      };
    }
    return {
      matches: state.provinceRecords,
      matchedTotals: state.nationalByDetail[query.detail].assigned,
    };
  }

  // Municipality level
  if (query.code) {
    const match = state.municipalitiesByCode.get(query.code);
    if (
      !match ||
      (regionCode && match.regionCode !== regionCode) ||
      (provinceCode && match.provinceCode !== provinceCode)
    ) {
      notFound(`Comune non trovato: ${query.code}.`);
    }
    return { matches: [match], matchedTotals: getRecordPublicAggregate(match, query.detail) };
  }

  const term = query.query ? normalizedSearch(query.query) : undefined;
  if (!term) {
    if (provinceCode) {
      const prov = state.provincesByCode.get(provinceCode);
      if (prov && (!regionCode || prov.regionCode === regionCode)) {
        return {
          matches: state.municipalitiesByProvince.get(provinceCode) ?? [],
          matchedTotals: getRecordPublicAggregate(prov, query.detail),
        };
      }
      return { matches: [], matchedTotals: foldRecordsForDetail([], query.detail) };
    }
    if (regionCode) {
      const reg = state.regionsByCode.get(regionCode);
      return {
        matches: state.municipalitiesByRegion.get(regionCode) ?? [],
        matchedTotals: reg ? getRecordPublicAggregate(reg, query.detail) : foldRecordsForDetail([], query.detail),
      };
    }
  }

  const cacheKey = `${regionCode ?? ""}\u001f${provinceCode ?? ""}\u001f${term ?? ""}`;
  let entry = state.selectionCache.get(cacheKey);
  if (entry) {
    // Refresh LRU order.
    state.selectionCache.delete(cacheKey);
    state.selectionCache.set(cacheKey, entry);
  } else {
    const matches = term
      ? searchMunicipalitiesByTerm(state, term, regionCode, provinceCode)
      : state.municipalityRecords;
    entry = { matches, matchedTotalsByDetail: {} };
    if (state.selectionCache.size >= MAX_SELECTION_CACHE_ENTRIES) {
      const oldestKey = state.selectionCache.keys().next().value;
      if (oldestKey !== undefined) state.selectionCache.delete(oldestKey);
    }
    state.selectionCache.set(cacheKey, entry);
  }

  let matchedTotals = entry.matchedTotalsByDetail[query.detail];
  if (!matchedTotals) {
    matchedTotals = foldRecordsForDetail(entry.matches, query.detail);
    entry.matchedTotalsByDetail[query.detail] = matchedTotals;
  }
  return { matches: entry.matches, matchedTotals };
}

export function queryMefMunicipalIrpef(query?: MefIrpefQuery): MefIrpefQueryResult {
  const normalized = normalizeQuery(query);
  const state = getQueryState();
  const { matches, matchedTotals } = getOrSelect(state, normalized);
  if (matches.length > 0 && normalized.offset >= matches.length) {
    notFound(`Offset oltre i ${matches.length} risultati disponibili.`);
  }
  const end = Math.min(matches.length, normalized.offset + normalized.limit);
  const pageLength = end > normalized.offset ? end - normalized.offset : 0;
  const data = new Array<MefIrpefTerritoryRecord>(pageLength);
  for (let i = 0; i < pageLength; i += 1) {
    data[i] = toPublicRecord(matches[normalized.offset + i], normalized.detail);
  }

  return {
    dataset: MEF_IRPEF_DATASET_ID,
    period: mefIrpefMetadata.period,
    level: normalized.level,
    query: normalized,
    pagination: {
      total: matches.length,
      offset: normalized.offset,
      limit: normalized.limit,
      returned: pageLength,
    },
    matchedTotals,
    data,
    national: state.nationalByDetail[normalized.detail],
    coverage: mefIrpefMetadata.coverage,
    definitions: DEFINITIONS_BY_DETAIL[normalized.detail],
    methodology: mefIrpefMetadata.methodology,
    caveats: CAVEATS_BY_DETAIL[normalized.detail],
    provenance: PROVENANCE,
  };
}
