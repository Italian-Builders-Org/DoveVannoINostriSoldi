export const MEF_IRPEF_DATASET_ID = "mef_irpef_comunale" as const;
export const MEF_IRPEF_TAX_YEAR = 2024 as const;
export const MEF_IRPEF_SUMMARY_MEASURE_ORDER = [
  "comprehensiveIncome",
  "taxableIncome",
  "netTaxDeclared",
  "regionalSurtaxDue",
  "municipalSurtaxDue",
] as const;
export const MEF_IRPEF_INCOME_SOURCE_MEASURE_ORDER = [
  "buildingIncome",
  "employmentIncome",
  "pensionIncome",
  "selfEmploymentIncome",
  "ordinaryBusinessIncome",
  "simplifiedBusinessIncome",
  "participationIncome",
] as const;
export const MEF_IRPEF_INCOME_BAND_MEASURE_ORDER = [
  "nonPositiveComprehensiveIncome",
  "comprehensiveIncome0To10000",
  "comprehensiveIncome10000To15000",
  "comprehensiveIncome15000To26000",
  "comprehensiveIncome26000To55000",
  "comprehensiveIncome55000To75000",
  "comprehensiveIncome75000To120000",
  "comprehensiveIncomeOver120000",
] as const;
export const MEF_IRPEF_MEASURE_ORDER = [
  ...MEF_IRPEF_SUMMARY_MEASURE_ORDER,
  ...MEF_IRPEF_INCOME_SOURCE_MEASURE_ORDER,
  ...MEF_IRPEF_INCOME_BAND_MEASURE_ORDER,
] as const;

export type MefIrpefMeasureKey = (typeof MEF_IRPEF_MEASURE_ORDER)[number];
export type MefIrpefSummaryMeasureKey =
  (typeof MEF_IRPEF_SUMMARY_MEASURE_ORDER)[number];
export type MefIrpefIncomeSourceMeasureKey =
  (typeof MEF_IRPEF_INCOME_SOURCE_MEASURE_ORDER)[number];
export type MefIrpefIncomeBandMeasureKey =
  (typeof MEF_IRPEF_INCOME_BAND_MEASURE_ORDER)[number];

export type MefIrpefPackedMunicipality = readonly [
  istatCode: string,
  cadastralCode: string,
  name: string,
  provinceCode: string,
  provinceAbbreviation: string,
  regionCode: string,
  taxpayers: number,
  comprehensiveIncomeFrequency: number | null,
  comprehensiveIncomeAmountCents: number | null,
  taxableIncomeFrequency: number | null,
  taxableIncomeAmountCents: number | null,
  netTaxDeclaredFrequency: number | null,
  netTaxDeclaredAmountCents: number | null,
  regionalSurtaxDueFrequency: number | null,
  regionalSurtaxDueAmountCents: number | null,
  municipalSurtaxDueFrequency: number | null,
  municipalSurtaxDueAmountCents: number | null,
  buildingIncomeFrequency: number | null,
  buildingIncomeAmountCents: number | null,
  employmentIncomeFrequency: number | null,
  employmentIncomeAmountCents: number | null,
  pensionIncomeFrequency: number | null,
  pensionIncomeAmountCents: number | null,
  selfEmploymentIncomeFrequency: number | null,
  selfEmploymentIncomeAmountCents: number | null,
  ordinaryBusinessIncomeFrequency: number | null,
  ordinaryBusinessIncomeAmountCents: number | null,
  simplifiedBusinessIncomeFrequency: number | null,
  simplifiedBusinessIncomeAmountCents: number | null,
  participationIncomeFrequency: number | null,
  participationIncomeAmountCents: number | null,
  nonPositiveComprehensiveIncomeFrequency: number | null,
  nonPositiveComprehensiveIncomeAmountCents: number | null,
  comprehensiveIncome0To10000Frequency: number | null,
  comprehensiveIncome0To10000AmountCents: number | null,
  comprehensiveIncome10000To15000Frequency: number | null,
  comprehensiveIncome10000To15000AmountCents: number | null,
  comprehensiveIncome15000To26000Frequency: number | null,
  comprehensiveIncome15000To26000AmountCents: number | null,
  comprehensiveIncome26000To55000Frequency: number | null,
  comprehensiveIncome26000To55000AmountCents: number | null,
  comprehensiveIncome55000To75000Frequency: number | null,
  comprehensiveIncome55000To75000AmountCents: number | null,
  comprehensiveIncome75000To120000Frequency: number | null,
  comprehensiveIncome75000To120000AmountCents: number | null,
  comprehensiveIncomeOver120000Frequency: number | null,
  comprehensiveIncomeOver120000AmountCents: number | null,
];

export type MefIrpefAggregateMeasure = readonly [
  knownFrequency: number,
  knownAmountCents: number,
  suppressedRows: number,
  suppressedFrequencyRows: number,
  suppressedAmountRows: number,
];

export type MefIrpefStoredAggregate = Readonly<{
  taxpayers: number;
  measures: readonly MefIrpefAggregateMeasure[];
}>;

export type MefIrpefStoredProvince = MefIrpefStoredAggregate & Readonly<{
  code: string;
  abbreviation: string;
  regionCode: string;
}>;

export type MefIrpefStoredRegion = MefIrpefStoredAggregate & Readonly<{
  code: string;
  name: string;
  sourceNames: readonly string[];
}>;

export type MefIrpefStoredNational = Readonly<{
  assigned: MefIrpefStoredAggregate;
  unassigned: MefIrpefStoredAggregate & Readonly<{ label: "Mancante/errata" }>;
  allSource: MefIrpefStoredAggregate;
}>;

export type MefIrpefSnapshotData = Readonly<{
  schemaVersion: 2;
  datasetId: typeof MEF_IRPEF_DATASET_ID;
  taxYear: typeof MEF_IRPEF_TAX_YEAR;
  measureOrder: typeof MEF_IRPEF_MEASURE_ORDER;
  municipalities: readonly MefIrpefPackedMunicipality[];
  provinces: readonly MefIrpefStoredProvince[];
  regions: readonly MefIrpefStoredRegion[];
  national: MefIrpefStoredNational;
}>;

export type MefIrpefSnapshotMeta = Readonly<{
  schemaVersion: 2;
  datasetId: typeof MEF_IRPEF_DATASET_ID;
  period: Readonly<{
    taxYear: typeof MEF_IRPEF_TAX_YEAR;
    declarationYear: 2025;
    publishedAt: "2026-04-23";
    observedAt: string;
    municipalityAssignmentDateRule: string;
    surtaxDomicileDate: string;
  }>;
  source: Readonly<{
    owner: string;
    landingUrl: string;
    assetUrl: string;
    methodologyUrl: string;
    definitionsUrl: string;
    license: string;
    licenseUrl: "https://creativecommons.org/licenses/by/3.0/it/";
    attribution: string;
    zip: Readonly<{ bytes: number; sha256: string; lastModified: string }>;
    csvMember: Readonly<{ name: string; bytes: number; sha256: string; crc32: string }>;
    methodologyDocument: Readonly<{ bytes: number; sha256: string; lastModified: string }>;
    definitionsDocument: Readonly<{ bytes: number; sha256: string; lastModified: string }>;
    format: Readonly<{
      encoding: string;
      delimiter: string;
      lineEnding: string;
      rawHeaderSha256: string;
      normalizedHeaderSha256: string;
    }>;
  }>;
  coverage: Readonly<{
    sourceRows: 7_897;
    municipalities: 7_896;
    provinces: 107;
    regions: 20;
    unassignedRows: 1;
    taxpayers: Readonly<{
      assigned: number;
      unassigned: number;
      allSource: number;
    }>;
  }>;
  definitions: Readonly<Record<MefIrpefMeasureKey | "taxpayers", string>>;
  methodology: Readonly<{
    municipalityAssignment: string;
    missingValues: string;
    amounts: string;
    aggregation: string;
    incomeSources: string;
    incomeBands: string;
    semanticWarning: string;
  }>;
  lockSha256: string;
  dataArtifactBytes: number;
  dataArtifactSha256: string;
}>;

export type ValidatedMefIrpefSnapshot = Readonly<{
  meta: MefIrpefSnapshotMeta;
  data: MefIrpefSnapshotData;
}>;

export class MefIrpefContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MefIrpefContractError";
  }
}

type MutableAggregate = {
  taxpayers: number;
  measures: Array<[number, number, number, number, number]>;
};

const SIGNED_AMOUNT_MEASURE_INDEX = 12; // nonPositiveComprehensiveIncome
const MEASURE_COUNT = MEF_IRPEF_MEASURE_ORDER.length;
const MUNICIPALITY_TUPLE_SIZE = 7 + MEASURE_COUNT * 2;

const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const ISO_INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const ISTAT_PROVINCE_PATTERN = /^\d{3}$/;
const ISTAT_REGION_PATTERN = /^(?:0[1-9]|1\d|20)$/;
const PROVINCE_ABBREVIATION_PATTERN = /^[A-Z]{2}$/;

function isAsciiDigits(value: string, length: number): boolean {
  if (value.length !== length) return false;
  for (let i = 0; i < length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 48 || code > 57) return false;
  }
  return true;
}

function isCadastralCode(value: string): boolean {
  if (value.length !== 4) return false;
  const c0 = value.charCodeAt(0);
  if (c0 < 65 || c0 > 90) return false;
  for (let i = 1; i < 4; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function isProvinceAbbreviation(value: string): boolean {
  if (value.length !== 2) return false;
  const c0 = value.charCodeAt(0);
  const c1 = value.charCodeAt(1);
  return c0 >= 65 && c0 <= 90 && c1 >= 65 && c1 <= 90;
}

function isRegionCode(value: string): boolean {
  if (value.length !== 2) return false;
  const c0 = value.charCodeAt(0);
  const c1 = value.charCodeAt(1);
  return (
    (c0 === 48 && c1 >= 49 && c1 <= 57) ||
    (c0 === 49 && c1 >= 48 && c1 <= 57) ||
    (c0 === 50 && c1 === 48)
  );
}

function fail(message: string): never {
  throw new MefIrpefContractError(message);
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(`${label}: oggetto atteso.`);
  }
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[], label: string) {
  let ownCount = 0;
  for (const key in value) {
    if (Object.hasOwn(value, key)) ownCount += 1;
  }
  if (ownCount === keys.length) {
    let allPresent = true;
    for (let i = 0; i < keys.length; i += 1) {
      if (!Object.hasOwn(value, keys[i])) {
        allPresent = false;
        break;
      }
    }
    if (allPresent) return;
  }
  const actual = Object.keys(value).sort();
  fail(`${label}: chiavi non conformi (${actual.join(", ")}).`);
}

function text(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0 || value.trim() !== value) {
    fail(`${label}: stringa non vuota e normalizzata attesa.`);
  }
  return value;
}

function matchingText(value: unknown, pattern: RegExp, label: string): string {
  const parsed = text(value, label);
  if (!pattern.test(parsed)) fail(`${label}: formato non valido.`);
  return parsed;
}

function safeInteger(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    fail(`${label}: intero non negativo sicuro atteso.`);
  }
  return value as number;
}

function signedSafeInteger(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value)) fail(`${label}: intero sicuro atteso.`);
  return value as number;
}

function cents(value: unknown, label: string, allowNegative = false): number {
  const parsed = allowNegative ? signedSafeInteger(value, label) : safeInteger(value, label);
  if (parsed % 100 !== 0) fail(`${label}: il dato MEF deve mantenere la risoluzione di un euro.`);
  return parsed;
}

function measureCentsByIndex(value: unknown, metricIndex: number, label: string): number {
  const allowNegative = metricIndex === SIGNED_AMOUNT_MEASURE_INDEX;
  const parsed = cents(value, label, allowNegative);
  if (allowNegative && parsed > 0) {
    fail(`${label}: ammontare non positivo atteso.`);
  }
  return parsed;
}

function sha256(value: unknown, label: string): string {
  return matchingText(value, SHA256_PATTERN, label);
}

function httpsUrl(value: unknown, label: string): string {
  const parsed = text(value, label);
  let url: URL;
  try {
    url = new URL(parsed);
  } catch {
    fail(`${label}: URL non valido.`);
  }
  if (url.protocol !== "https:") fail(`${label}: è richiesto HTTPS.`);
  return parsed;
}

function assertJsonValue(value: unknown, label: string): void {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) fail(`${label}: numero JSON non finito.`);
    return;
  }
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      assertJsonValue(value[index], `${label}[${index}]`);
    }
    return;
  }
  const parsed = record(value, label);
  for (const [key, item] of Object.entries(parsed)) assertJsonValue(item, `${label}.${key}`);
}

function parseAggregateMeasure(
  value: unknown,
  metricIndex: number,
  label: string,
): MefIrpefAggregateMeasure {
  if (!Array.isArray(value) || value.length !== 5) {
    fail(`${label}.${MEF_IRPEF_MEASURE_ORDER[metricIndex]}: quintupla aggregata attesa.`);
  }
  const v0 = value[0];
  const v1 = value[1];
  const v2 = value[2];
  const v3 = value[3];
  const v4 = value[4];
  const isSigned = metricIndex === SIGNED_AMOUNT_MEASURE_INDEX;
  if (
    !Number.isSafeInteger(v0) || (v0 as number) < 0 ||
    !Number.isSafeInteger(v1) || (v1 as number) % 100 !== 0 ||
    (isSigned ? (v1 as number) > 0 : (v1 as number) < 0) ||
    !Number.isSafeInteger(v2) || (v2 as number) < 0 ||
    !Number.isSafeInteger(v3) || (v3 as number) < 0 ||
    !Number.isSafeInteger(v4) || (v4 as number) < 0
  ) {
    const metricLabel = `${label}.${MEF_IRPEF_MEASURE_ORDER[metricIndex]}`;
    safeInteger(v0, `${metricLabel}.knownFrequency`);
    measureCentsByIndex(v1, metricIndex, `${metricLabel}.knownAmountCents`);
    safeInteger(v2, `${metricLabel}.suppressedRows`);
    safeInteger(v3, `${metricLabel}.suppressedFrequencyRows`);
    safeInteger(v4, `${metricLabel}.suppressedAmountRows`);
  }
  const f = v0 as number;
  const a = v1 as number;
  const s = v2 as number;
  const sf = v3 as number;
  const sa = v4 as number;
  if (s < (sf > sa ? sf : sa) || s > sf + sa) {
    fail(`${label}.${MEF_IRPEF_MEASURE_ORDER[metricIndex]}: suppressedRows non riconcilia le celle soppresse.`);
  }
  return [f, a, s, sf, sa] as const;
}

function parseMeasures(value: unknown, label: string): readonly MefIrpefAggregateMeasure[] {
  if (!Array.isArray(value) || value.length !== MEASURE_COUNT) {
    fail(`${label}: attese esattamente ${MEASURE_COUNT} metriche.`);
  }
  const out = new Array<MefIrpefAggregateMeasure>(MEASURE_COUNT);
  for (let index = 0; index < MEASURE_COUNT; index += 1) {
    out[index] = parseAggregateMeasure(value[index], index, label);
  }
  return out;
}

function parseAggregate(value: unknown, label: string): MefIrpefStoredAggregate {
  const parsed = record(value, label);
  exactKeys(parsed, ["taxpayers", "measures"], label);
  return {
    taxpayers: safeInteger(parsed.taxpayers, `${label}.taxpayers`),
    measures: parseMeasures(parsed.measures, `${label}.measures`),
  };
}

function parseMunicipality(value: unknown, index: number): MefIrpefPackedMunicipality {
  if (!Array.isArray(value) || value.length !== MUNICIPALITY_TUPLE_SIZE) {
    fail(`data.municipalities[${index}]: tupla di ${MUNICIPALITY_TUPLE_SIZE} campi attesa.`);
  }

  const istatCode = value[0];
  const cadastralCode = value[1];
  const name = value[2];
  const provinceCode = value[3];
  const provinceAbbreviation = value[4];
  const regionCode = value[5];
  const taxpayers = value[6];

  if (typeof istatCode !== "string" || !isAsciiDigits(istatCode, 6)) {
    fail(`data.municipalities[${index}].istatCode: formato non valido.`);
  }
  if (typeof cadastralCode !== "string" || !isCadastralCode(cadastralCode)) {
    fail(`data.municipalities[${index}].cadastralCode: formato non valido.`);
  }
  if (typeof name !== "string" || name.length === 0 || name.trim() !== name) {
    fail(`data.municipalities[${index}].name: stringa non vuota e normalizzata attesa.`);
  }
  if (typeof provinceCode !== "string" || !isAsciiDigits(provinceCode, 3)) {
    fail(`data.municipalities[${index}].provinceCode: formato non valido.`);
  }
  if (typeof provinceAbbreviation !== "string" || !isProvinceAbbreviation(provinceAbbreviation)) {
    fail(`data.municipalities[${index}].provinceAbbreviation: formato non valido.`);
  }
  if (typeof regionCode !== "string" || !isRegionCode(regionCode)) {
    fail(`data.municipalities[${index}].regionCode: formato non valido.`);
  }
  if (!Number.isSafeInteger(taxpayers) || (taxpayers as number) < 0) {
    fail(`data.municipalities[${index}].taxpayers: intero non negativo sicuro atteso.`);
  }

  if (
    istatCode.charCodeAt(0) !== provinceCode.charCodeAt(0) ||
    istatCode.charCodeAt(1) !== provinceCode.charCodeAt(1) ||
    istatCode.charCodeAt(2) !== provinceCode.charCodeAt(2)
  ) {
    fail(`data.municipalities[${index}]: il codice provincia non coincide con le prime tre cifre ISTAT.`);
  }

  for (let metricIndex = 0; metricIndex < MEASURE_COUNT; metricIndex += 1) {
    const frequency = value[7 + metricIndex * 2];
    const amount = value[8 + metricIndex * 2];
    if (frequency !== null && (!Number.isSafeInteger(frequency) || (frequency as number) < 0)) {
      fail(`data.municipalities[${index}].${MEF_IRPEF_MEASURE_ORDER[metricIndex]}.frequency: intero non negativo sicuro atteso.`);
    }
    if (amount !== null) {
      if (metricIndex === SIGNED_AMOUNT_MEASURE_INDEX) {
        if (!Number.isSafeInteger(amount)) {
          fail(`data.municipalities[${index}].${MEF_IRPEF_MEASURE_ORDER[metricIndex]}.amountCents: intero sicuro atteso.`);
        }
        if ((amount as number) % 100 !== 0) {
          fail(`data.municipalities[${index}].${MEF_IRPEF_MEASURE_ORDER[metricIndex]}.amountCents: il dato MEF deve mantenere la risoluzione di un euro.`);
        }
        if ((amount as number) > 0) {
          fail(`data.municipalities[${index}].${MEF_IRPEF_MEASURE_ORDER[metricIndex]}.amountCents: ammontare non positivo atteso.`);
        }
      } else {
        if (!Number.isSafeInteger(amount) || (amount as number) < 0) {
          fail(`data.municipalities[${index}].${MEF_IRPEF_MEASURE_ORDER[metricIndex]}.amountCents: intero non negativo sicuro atteso.`);
        }
        if ((amount as number) % 100 !== 0) {
          fail(`data.municipalities[${index}].${MEF_IRPEF_MEASURE_ORDER[metricIndex]}.amountCents: il dato MEF deve mantenere la risoluzione di un euro.`);
        }
      }
    }
  }

  // Inline income band reconciliation (measure 0 vs measures 12..19).
  const comprehensiveFrequency = value[7] as number | null;
  const comprehensiveAmountCents = value[8] as number | null;
  let knownBandFreq = 0;
  let allBandFreqKnown = true;
  let totalBandAmount = 0;
  let allBandAmountKnown = true;
  for (let metricIndex = 12; metricIndex < 20; metricIndex += 1) {
    const bf = value[7 + metricIndex * 2] as number | null;
    const ba = value[8 + metricIndex * 2] as number | null;
    if (bf === null) {
      allBandFreqKnown = false;
    } else {
      knownBandFreq += bf;
    }
    if (ba === null) {
      allBandAmountKnown = false;
    } else {
      totalBandAmount += ba;
    }
  }

  if (comprehensiveFrequency !== null) {
    if (!Number.isSafeInteger(knownBandFreq)) {
      fail(`data.municipalities[${index}].incomeBands.knownFrequency: intero sicuro atteso.`);
    }
    if (knownBandFreq > comprehensiveFrequency) {
      fail(`data.municipalities[${index}]: le frequenze note delle fasce superano il reddito complessivo.`);
    }
    if (allBandFreqKnown && knownBandFreq !== comprehensiveFrequency) {
      fail(`data.municipalities[${index}]: le frequenze complete delle fasce non riconciliano il reddito complessivo.`);
    }
  }

  if (comprehensiveAmountCents !== null && allBandAmountKnown) {
    if (!Number.isSafeInteger(totalBandAmount)) {
      fail(`data.municipalities[${index}].incomeBands.amountCents: intero sicuro atteso.`);
    }
    if (totalBandAmount !== comprehensiveAmountCents) {
      fail(`data.municipalities[${index}]: gli ammontari completi delle fasce non riconciliano il reddito complessivo.`);
    }
  }

  return value as unknown as MefIrpefPackedMunicipality;
}

function parseProvince(value: unknown, index: number): MefIrpefStoredProvince {
  const label = `data.provinces[${index}]`;
  const parsed = record(value, label);
  exactKeys(parsed, ["code", "abbreviation", "regionCode", "taxpayers", "measures"], label);
  return {
    code: matchingText(parsed.code, ISTAT_PROVINCE_PATTERN, `${label}.code`),
    abbreviation: matchingText(
      parsed.abbreviation,
      PROVINCE_ABBREVIATION_PATTERN,
      `${label}.abbreviation`,
    ),
    regionCode: matchingText(parsed.regionCode, ISTAT_REGION_PATTERN, `${label}.regionCode`),
    taxpayers: safeInteger(parsed.taxpayers, `${label}.taxpayers`),
    measures: parseMeasures(parsed.measures, `${label}.measures`),
  };
}

function parseRegion(value: unknown, index: number): MefIrpefStoredRegion {
  const label = `data.regions[${index}]`;
  const parsed = record(value, label);
  exactKeys(parsed, ["code", "name", "sourceNames", "taxpayers", "measures"], label);
  if (!Array.isArray(parsed.sourceNames) || parsed.sourceNames.length === 0) {
    fail(`${label}.sourceNames: elenco non vuoto atteso.`);
  }
  const sourceNames = parsed.sourceNames.map((item, sourceIndex) =>
    text(item, `${label}.sourceNames[${sourceIndex}]`));
  if (new Set(sourceNames).size !== sourceNames.length) fail(`${label}.sourceNames: duplicati.`);
  return {
    code: matchingText(parsed.code, ISTAT_REGION_PATTERN, `${label}.code`),
    name: text(parsed.name, `${label}.name`),
    sourceNames,
    taxpayers: safeInteger(parsed.taxpayers, `${label}.taxpayers`),
    measures: parseMeasures(parsed.measures, `${label}.measures`),
  };
}

function emptyAggregate(): MutableAggregate {
  const measures = new Array<[number, number, number, number, number]>(MEASURE_COUNT);
  for (let i = 0; i < MEASURE_COUNT; i += 1) {
    measures[i] = [0, 0, 0, 0, 0];
  }
  return { taxpayers: 0, measures };
}

function addMunicipality(target: MutableAggregate, row: MefIrpefPackedMunicipality) {
  const nextTaxpayers = target.taxpayers + row[6];
  if (!Number.isSafeInteger(nextTaxpayers)) fail("Riconciliazione contribuenti fuori intervallo sicuro.");
  target.taxpayers = nextTaxpayers;
  const measures = target.measures;
  for (let index = 0; index < MEASURE_COUNT; index += 1) {
    const frequency = row[7 + index * 2] as number | null;
    const amount = row[8 + index * 2] as number | null;
    const slot = measures[index];
    if (frequency === null || amount === null) slot[2] += 1;
    if (frequency === null) {
      slot[3] += 1;
    } else {
      const nf = slot[0] + frequency;
      if (!Number.isSafeInteger(nf)) fail(`Riconciliazione ${MEF_IRPEF_MEASURE_ORDER[index]} fuori intervallo sicuro.`);
      slot[0] = nf;
    }
    if (amount === null) {
      slot[4] += 1;
    } else {
      const na = slot[1] + amount;
      if (!Number.isSafeInteger(na)) fail(`Riconciliazione ${MEF_IRPEF_MEASURE_ORDER[index]} fuori intervallo sicuro.`);
      slot[1] = na;
    }
  }
}

function addStoredAggregate(target: MutableAggregate, source: MefIrpefStoredAggregate) {
  target.taxpayers += source.taxpayers;
  if (!Number.isSafeInteger(target.taxpayers)) {
    fail("Riconciliazione aggregata fuori intervallo sicuro.");
  }
  for (let index = 0; index < MEASURE_COUNT; index += 1) {
    const measure = source.measures[index];
    const slot = target.measures[index];
    slot[0] += measure[0];
    slot[1] += measure[1];
    slot[2] += measure[2];
    slot[3] += measure[3];
    slot[4] += measure[4];
    if (
      !Number.isSafeInteger(slot[0]) ||
      !Number.isSafeInteger(slot[1]) ||
      !Number.isSafeInteger(slot[2]) ||
      !Number.isSafeInteger(slot[3]) ||
      !Number.isSafeInteger(slot[4])
    ) {
      fail("Riconciliazione aggregata fuori intervallo sicuro.");
    }
  }
}

function assertAggregateEqual(
  expected: MefIrpefStoredAggregate,
  actual: MutableAggregate,
  label: string,
) {
  if (expected.taxpayers !== actual.taxpayers) fail(`${label}: contribuenti non riconciliati.`);
  for (let index = 0; index < MEASURE_COUNT; index += 1) {
    const exp = expected.measures[index];
    const act = actual.measures[index];
    if (
      exp[0] !== act[0] ||
      exp[1] !== act[1] ||
      exp[2] !== act[2] ||
      exp[3] !== act[3] ||
      exp[4] !== act[4]
    ) {
      fail(`${label}: metrica ${MEF_IRPEF_MEASURE_ORDER[index]} non riconciliata.`);
    }
  }
}

function parseMeta(value: unknown): MefIrpefSnapshotMeta {
  const meta = record(value, "meta");
  exactKeys(meta, [
    "schemaVersion",
    "datasetId",
    "period",
    "source",
    "coverage",
    "definitions",
    "methodology",
    "lockSha256",
    "dataArtifactBytes",
    "dataArtifactSha256",
  ], "meta");
  if (meta.schemaVersion !== 2) fail("meta.schemaVersion: atteso 2.");
  if (meta.datasetId !== MEF_IRPEF_DATASET_ID) fail("meta.datasetId non valido.");

  const period = record(meta.period, "meta.period");
  exactKeys(period, [
    "taxYear",
    "declarationYear",
    "publishedAt",
    "observedAt",
    "municipalityAssignmentDateRule",
    "surtaxDomicileDate",
  ], "meta.period");
  if (period.taxYear !== MEF_IRPEF_TAX_YEAR) fail("meta.period.taxYear non valido.");
  if (period.declarationYear !== 2025) fail("meta.period.declarationYear non valido.");
  if (period.publishedAt !== "2026-04-23") fail("meta.period.publishedAt non valido.");
  matchingText(period.observedAt, ISO_INSTANT_PATTERN, "meta.period.observedAt");
  text(period.municipalityAssignmentDateRule, "meta.period.municipalityAssignmentDateRule");
  text(period.surtaxDomicileDate, "meta.period.surtaxDomicileDate");

  const coverage = record(meta.coverage, "meta.coverage");
  exactKeys(coverage, [
    "sourceRows",
    "municipalities",
    "provinces",
    "regions",
    "unassignedRows",
    "taxpayers",
  ], "meta.coverage");
  if (coverage.sourceRows !== 7_897) fail("meta.coverage.sourceRows non valido.");
  if (coverage.municipalities !== 7_896) fail("meta.coverage.municipalities non valido.");
  if (coverage.provinces !== 107) fail("meta.coverage.provinces non valido.");
  if (coverage.regions !== 20) fail("meta.coverage.regions non valido.");
  if (coverage.unassignedRows !== 1) fail("meta.coverage.unassignedRows non valido.");
  const taxpayers = record(coverage.taxpayers, "meta.coverage.taxpayers");
  exactKeys(taxpayers, ["assigned", "unassigned", "allSource"], "meta.coverage.taxpayers");
  safeInteger(taxpayers.assigned, "meta.coverage.taxpayers.assigned");
  safeInteger(taxpayers.unassigned, "meta.coverage.taxpayers.unassigned");
  safeInteger(taxpayers.allSource, "meta.coverage.taxpayers.allSource");
  if ((taxpayers.assigned as number) + (taxpayers.unassigned as number) !== taxpayers.allSource) {
    fail("meta.coverage.taxpayers: assegnati e non assegnati non riconciliati.");
  }

  const source = record(meta.source, "meta.source");
  exactKeys(source, [
    "owner",
    "landingUrl",
    "assetUrl",
    "methodologyUrl",
    "definitionsUrl",
    "license",
    "licenseUrl",
    "attribution",
    "zip",
    "csvMember",
    "methodologyDocument",
    "definitionsDocument",
    "format",
  ], "meta.source");
  text(source.owner, "meta.source.owner");
  httpsUrl(source.landingUrl, "meta.source.landingUrl");
  httpsUrl(source.assetUrl, "meta.source.assetUrl");
  httpsUrl(source.methodologyUrl, "meta.source.methodologyUrl");
  httpsUrl(source.definitionsUrl, "meta.source.definitionsUrl");
  if (source.license !== "CC BY 3.0") fail("meta.source.license non valida.");
  if (source.licenseUrl !== "https://creativecommons.org/licenses/by/3.0/it/") {
    fail("meta.source.licenseUrl non valido.");
  }
  text(source.attribution, "meta.source.attribution");

  const zip = record(source.zip, "meta.source.zip");
  exactKeys(zip, ["bytes", "sha256", "lastModified"], "meta.source.zip");
  safeInteger(zip.bytes, "meta.source.zip.bytes");
  sha256(zip.sha256, "meta.source.zip.sha256");
  matchingText(zip.lastModified, ISO_INSTANT_PATTERN, "meta.source.zip.lastModified");

  const csvMember = record(source.csvMember, "meta.source.csvMember");
  exactKeys(csvMember, ["name", "bytes", "sha256", "crc32"], "meta.source.csvMember");
  text(csvMember.name, "meta.source.csvMember.name");
  safeInteger(csvMember.bytes, "meta.source.csvMember.bytes");
  sha256(csvMember.sha256, "meta.source.csvMember.sha256");
  matchingText(csvMember.crc32, /^[a-f0-9]{8}$/, "meta.source.csvMember.crc32");

  for (const documentKey of ["methodologyDocument", "definitionsDocument"] as const) {
    const document = record(source[documentKey], `meta.source.${documentKey}`);
    exactKeys(document, ["bytes", "sha256", "lastModified"], `meta.source.${documentKey}`);
    safeInteger(document.bytes, `meta.source.${documentKey}.bytes`);
    sha256(document.sha256, `meta.source.${documentKey}.sha256`);
    matchingText(
      document.lastModified,
      ISO_INSTANT_PATTERN,
      `meta.source.${documentKey}.lastModified`,
    );
  }

  const format = record(source.format, "meta.source.format");
  exactKeys(format, [
    "encoding",
    "delimiter",
    "lineEnding",
    "rawHeaderSha256",
    "normalizedHeaderSha256",
  ], "meta.source.format");
  if (format.encoding !== "ascii") fail("meta.source.format.encoding non valido.");
  if (format.delimiter !== ";") fail("meta.source.format.delimiter non valido.");
  if (format.lineEnding !== "CRLF") fail("meta.source.format.lineEnding non valido.");
  sha256(format.rawHeaderSha256, "meta.source.format.rawHeaderSha256");
  sha256(format.normalizedHeaderSha256, "meta.source.format.normalizedHeaderSha256");

  const definitions = record(meta.definitions, "meta.definitions");
  exactKeys(definitions, ["taxpayers", ...MEF_IRPEF_MEASURE_ORDER], "meta.definitions");
  for (const [key, value] of Object.entries(definitions)) text(value, `meta.definitions.${key}`);
  const methodology = record(meta.methodology, "meta.methodology");
  exactKeys(methodology, [
    "municipalityAssignment",
    "missingValues",
    "amounts",
    "aggregation",
    "incomeSources",
    "incomeBands",
    "semanticWarning",
  ], "meta.methodology");
  for (const [key, value] of Object.entries(methodology)) text(value, `meta.methodology.${key}`);
  assertJsonValue(source, "meta.source");
  sha256(meta.lockSha256, "meta.lockSha256");
  safeInteger(meta.dataArtifactBytes, "meta.dataArtifactBytes");
  sha256(meta.dataArtifactSha256, "meta.dataArtifactSha256");

  return meta as unknown as MefIrpefSnapshotMeta;
}

function parseData(value: unknown): MefIrpefSnapshotData {
  const data = record(value, "data");
  exactKeys(data, [
    "schemaVersion",
    "datasetId",
    "taxYear",
    "measureOrder",
    "municipalities",
    "provinces",
    "regions",
    "national",
  ], "data");
  if (data.schemaVersion !== 2) fail("data.schemaVersion: atteso 2.");
  if (data.datasetId !== MEF_IRPEF_DATASET_ID) fail("data.datasetId non valido.");
  if (data.taxYear !== MEF_IRPEF_TAX_YEAR) fail("data.taxYear non valido.");
  if (
    !Array.isArray(data.measureOrder) ||
    data.measureOrder.length !== MEF_IRPEF_MEASURE_ORDER.length ||
    data.measureOrder.some((item, index) => item !== MEF_IRPEF_MEASURE_ORDER[index])
  ) {
    fail("data.measureOrder non valido.");
  }
  if (!Array.isArray(data.municipalities) || data.municipalities.length !== 7_896) {
    fail("data.municipalities: attesi 7.896 record.");
  }
  if (!Array.isArray(data.provinces) || data.provinces.length !== 107) {
    fail("data.provinces: attesi 107 record.");
  }
  if (!Array.isArray(data.regions) || data.regions.length !== 20) {
    fail("data.regions: attesi 20 record.");
  }

  const rawMunicipalities = data.municipalities;
  const municipalities = new Array<MefIrpefPackedMunicipality>(rawMunicipalities.length);
  const cadastralCodes = new Set<string>();
  const provinceHierarchy = new Map<string, { abbreviation: string; regionCode: string }>();
  const foldedProvinces = new Map<string, MutableAggregate>();
  const foldedRegions = new Map<string, MutableAggregate>();
  const foldedAssigned = emptyAggregate();
  let previousMunicipalCode = "";

  for (let index = 0; index < rawMunicipalities.length; index += 1) {
    const municipality = parseMunicipality(rawMunicipalities[index], index);
    municipalities[index] = municipality;
    const istatCode = municipality[0];
    if (istatCode <= previousMunicipalCode) fail("data.municipalities non ordinati o duplicati.");
    previousMunicipalCode = istatCode;
    const cadastral = municipality[1];
    if (cadastralCodes.has(cadastral)) fail(`Codice catastale duplicato: ${cadastral}.`);
    cadastralCodes.add(cadastral);
    const provCode = municipality[3];
    const provAbbr = municipality[4];
    const regCode = municipality[5];
    const existing = provinceHierarchy.get(provCode);
    if (existing) {
      if (existing.abbreviation !== provAbbr || existing.regionCode !== regCode) {
        fail(`Gerarchia provinciale incoerente: ${provCode}.`);
      }
    } else {
      provinceHierarchy.set(provCode, { abbreviation: provAbbr, regionCode: regCode });
    }
    let province = foldedProvinces.get(provCode);
    if (!province) {
      province = emptyAggregate();
      foldedProvinces.set(provCode, province);
    }
    let region = foldedRegions.get(regCode);
    if (!region) {
      region = emptyAggregate();
      foldedRegions.set(regCode, region);
    }
    addMunicipality(province, municipality);
    addMunicipality(region, municipality);
    addMunicipality(foldedAssigned, municipality);
  }

  const provinces = data.provinces.map(parseProvince);
  const regions = data.regions.map(parseRegion);
  const nationalRecord = record(data.national, "data.national");
  exactKeys(nationalRecord, ["assigned", "unassigned", "allSource"], "data.national");
  const assigned = parseAggregate(nationalRecord.assigned, "data.national.assigned");
  const unassignedRecord = record(nationalRecord.unassigned, "data.national.unassigned");
  exactKeys(unassignedRecord, ["label", "taxpayers", "measures"], "data.national.unassigned");
  if (unassignedRecord.label !== "Mancante/errata") {
    fail("data.national.unassigned.label non valido.");
  }
  const unassigned = {
    label: "Mancante/errata" as const,
    taxpayers: safeInteger(unassignedRecord.taxpayers, "data.national.unassigned.taxpayers"),
    measures: parseMeasures(unassignedRecord.measures, "data.national.unassigned.measures"),
  };
  const allSource = parseAggregate(nationalRecord.allSource, "data.national.allSource");

  let previousProvinceCode = "";
  for (const province of provinces) {
    if (province.code <= previousProvinceCode) fail("data.provinces non ordinate o duplicate.");
    previousProvinceCode = province.code;
    const hierarchy = provinceHierarchy.get(province.code);
    if (!hierarchy) fail(`Provincia senza Comuni: ${province.code}.`);
    if (
      hierarchy.abbreviation !== province.abbreviation ||
      hierarchy.regionCode !== province.regionCode
    ) {
      fail(`Gerarchia della provincia ${province.code} non riconciliata.`);
    }
  }

  const regionsByCode = new Set<string>();
  let previousRegionCode = "";
  for (const region of regions) {
    if (region.code <= previousRegionCode) fail("data.regions non ordinate o duplicate.");
    previousRegionCode = region.code;
    regionsByCode.add(region.code);
  }
  for (const province of provinces) {
    if (!regionsByCode.has(province.regionCode)) {
      fail(`Regione della provincia ${province.code} non presente.`);
    }
  }

  for (const province of provinces) {
    assertAggregateEqual(province, foldedProvinces.get(province.code) ?? emptyAggregate(), `Provincia ${province.code}`);
  }
  for (const region of regions) {
    assertAggregateEqual(region, foldedRegions.get(region.code) ?? emptyAggregate(), `Regione ${region.code}`);
  }
  assertAggregateEqual(assigned, foldedAssigned, "Nazionale assegnato");
  const foldedAllSource = emptyAggregate();
  addStoredAggregate(foldedAllSource, assigned);
  addStoredAggregate(foldedAllSource, unassigned);
  assertAggregateEqual(allSource, foldedAllSource, "Nazionale fonte completa");

  return {
    schemaVersion: 2,
    datasetId: MEF_IRPEF_DATASET_ID,
    taxYear: MEF_IRPEF_TAX_YEAR,
    measureOrder: MEF_IRPEF_MEASURE_ORDER,
    municipalities,
    provinces,
    regions,
    national: { assigned, unassigned, allSource },
  };
}

export function validateMefIrpefSnapshot(
  metaValue: unknown,
  dataValue: unknown,
  actualDataArtifact: Readonly<{ bytes: number; sha256: string }>,
): ValidatedMefIrpefSnapshot {
  const meta = parseMeta(metaValue);
  const data = parseData(dataValue);
  const actualBytes = safeInteger(actualDataArtifact.bytes, "actualDataArtifact.bytes");
  const actualSha256 = sha256(actualDataArtifact.sha256, "actualDataArtifact.sha256");
  if (meta.dataArtifactBytes !== actualBytes) fail("Dimensione artefatto dati non riconciliata.");
  if (meta.dataArtifactSha256 !== actualSha256) fail("SHA-256 artefatto dati non riconciliato.");
  if (meta.coverage.taxpayers.assigned !== data.national.assigned.taxpayers) {
    fail("Contribuenti assegnati meta/data non riconciliati.");
  }
  if (meta.coverage.taxpayers.unassigned !== data.national.unassigned.taxpayers) {
    fail("Contribuenti non assegnati meta/data non riconciliati.");
  }
  if (meta.coverage.taxpayers.allSource !== data.national.allSource.taxpayers) {
    fail("Contribuenti complessivi meta/data non riconciliati.");
  }
  return { meta, data };
}

export function validateMefIrpefMeta(value: unknown): MefIrpefSnapshotMeta {
  return parseMeta(value);
}

export function validateMefIrpefData(value: unknown): MefIrpefSnapshotData {
  return parseData(value);
}
