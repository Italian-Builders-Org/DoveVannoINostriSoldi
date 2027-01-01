import { z } from "zod";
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

const MONTH_LABELS = [
  "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
  "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre",
];
const CANONICAL_REGION_SET = new Set<string>(CANONICAL_REGION_NAMES);
const TAX_CODE_RE = /^\d{11}$/;
const IPA_CODE_RE = /^[A-Za-z0-9_]+$/;

const text = z.string().trim().min(1);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const cents = z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const euros = z.number().finite().refine((value) =>
  Number.isSafeInteger(Math.round(value * 100)) &&
  value === Math.round(value * 100) / 100,
"Importo EUR non rappresentabile in centesimi sicuri");
const timestamp = text.refine((value) => !Number.isNaN(Date.parse(value)), "Data non valida");
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const year = z.union([z.literal(2024), z.literal(2025), z.literal(2026)]);
const month = z.number().int().min(1).max(12);
const region = text.refine((value) => CANONICAL_REGION_SET.has(value), "Regione IPA non canonica");
const population = count.min(2).nullable();
const titleCode = z.enum(["0", "1", "2", "3", "4", "5", "6", "7", "9"]);
const titleLabels = z.record(titleCode, text);
const SIOPE_BASE = "https://www.siope.it/documenti/siope2/open/last";
const IPA_URL = "https://indicepa.gov.it/ipa-dati/dataset/502ff370-1b2c-4310-94c7-f39ceb7500e3/resource/3ed63523-ff9c-41f6-a6fe-980f3d9e501f/download/amministrazioni.txt";

const summarySchema = z.object({
  schemaVersion: z.literal(1),
  scope: z.literal("municipal-receipts"),
  flow: z.literal("entrate"),
  unit: z.literal("EUR"),
  accountingBasis: z.literal("cash"),
  year,
  generatedAt: timestamp,
  latestMonth: month,
  latestMonthLabel: text,
  totalCollected: euros,
  receiptsWithPopulation: euros,
  populationCovered: count,
  nationalPerCapita: euros.nullable(),
  coverage: z.object({
    activeSiopeMunicipalities: count.positive(),
    matchedToIpaRegion: count,
    unmatchedToIpaRegion: count,
    withMovements: count.positive(),
    withRegion: count,
    withoutRegion: count,
    receiptsWithoutRegion: euros,
    movementRows: count.positive(),
    includedMovementRows: count.positive(),
    malformedRows: z.literal(0),
    withPopulation: count,
    withoutPopulation: count,
  }).strict(),
  monthly: z.array(z.object({ month, label: text, flow: euros, cumulative: euros }).strict()).min(1).max(12),
  regions: z.array(z.object({
    region,
    value: euros,
    perCapitaValue: euros,
    population,
    perCapita: euros.nullable(),
    municipalities: count.positive(),
    municipalitiesWithPopulation: count,
  }).strict()).length(20),
  titles: z.array(z.object({ code: titleCode, label: text, value: euros }).strict()).min(1),
  source: z.object({
    siopeOwner: text,
    siopeMovementsUrl: z.string().url(),
    siopeRegistryUrl: z.literal(`${SIOPE_BASE}/SIOPE_ANAGRAFICHE.zip`),
    ipaUrl: z.literal(IPA_URL),
    siopeMovementsLastModified: timestamp.nullable(),
    siopeRegistryLastModified: timestamp.nullable(),
    ipaLastModified: timestamp.nullable(),
    siopeMovementsEtag: text.nullable(),
    siopeRegistryEtag: text.nullable(),
    ipaEtag: text.nullable(),
    siopeMovementsSha256: sha256,
    siopeRegistrySha256: sha256,
    ipaSha256: sha256,
    observedAt: z.iso.datetime({ offset: true }),
    publicationDate: z.null(),
    acquisitionDate: z.iso.datetime({ offset: true }),
    checkedAt: z.iso.datetime({ offset: true }),
    license: z.literal("not-declared"),
  }).strict(),
  methodology: z.object({
    measure: text,
    periodicity: text,
    territorialJoin: text,
    populationSource: text,
    populationReference: text,
    populationYear: z.number().int().min(2022),
    populationSourceUrl: z.url(),
    populationSourceSha256: sha256,
    perCapitaCoverage: text,
    warning: text,
  }).strict(),
}).strict();

export const siopeReceiptMunicipalityRowSchema = z.tuple([
  z.string().regex(TAX_CODE_RE),
  z.string().regex(IPA_CODE_RE).nullable(),
  text,
  text,
  region.nullable(),
  population,
  cents.nullable(),
  z.array(cents).length(9).nullable(),
]);

const detailHeaderSchema = z.object({
  schemaVersion: z.literal(1),
  scope: z.literal("municipal-receipts-detail"),
  flow: z.literal("entrate"),
  unit: z.literal("EUR-cent"),
  accountingBasis: z.literal("cash"),
  year,
  latestMonth: month,
  generatedAt: timestamp,
  titleOrder: z.array(titleCode).length(9),
  titleLabels,
  columns: z.tuple([
    z.literal("taxCode"), z.literal("codiceIpa"), z.literal("name"), z.literal("province"),
    z.literal("region"), z.literal("population"), z.literal("totalCents"), z.literal("titleCents"),
  ]),
  coverage: z.object({
    activeMunicipalities: count.positive(),
    withMovements: count.positive(),
    withoutMovements: count,
    withPopulation: count,
    withRegion: count,
    withIpaIdentifier: count,
  }).strict(),
  municipalities: z.array(z.unknown()).min(1),
  methodology: z.object({ join: text, absence: text, amounts: text }).strict(),
}).strict();

export const siopeReceiptsDetailZodSchema = detailHeaderSchema.extend({
  municipalities: z.array(siopeReceiptMunicipalityRowSchema).min(1),
}).strict();

export const siopeReceiptsSummaryZodSchema = summarySchema;

export type SiopeMunicipalReceiptsSnapshot = z.infer<typeof summarySchema>;
export type SiopeReceiptMunicipalityRow = z.infer<typeof siopeReceiptMunicipalityRowSchema>;
export type SiopeMunicipalReceiptsDetail = z.infer<typeof siopeReceiptsDetailZodSchema>;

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
const toCents = (value: number) => Math.round(value * 100);
function unique(values: readonly string[], field: string) {
  equal(new Set(values).size, values.length, field);
}
function perCapita(amount: number, residents: number | null): number | null {
  return residents ? Math.round(amount / residents) : null;
}

function validateAndNormalizeMunicipalityRow(rawRow: unknown, rowIndex: number): SiopeReceiptMunicipalityRow {
  if (!Array.isArray(rawRow) || rawRow.length !== 8) {
    throw new Error(`SIOPE entrate: municipalities[${rowIndex}] tupla di 8 elementi attesa`);
  }
  const taxCode = rawRow[0];
  if (typeof taxCode !== "string" || !TAX_CODE_RE.test(taxCode)) {
    throw new Error(`SIOPE entrate: municipalities[${rowIndex}].taxCode non valido`);
  }
  const codiceIpa = rawRow[1];
  if (codiceIpa !== null && (typeof codiceIpa !== "string" || !IPA_CODE_RE.test(codiceIpa))) {
    throw new Error(`SIOPE entrate: municipalities[${rowIndex}].codiceIpa non valido`);
  }
  const rawName = rawRow[2];
  if (typeof rawName !== "string") {
    throw new Error(`SIOPE entrate: municipalities[${rowIndex}].name testo atteso`);
  }
  const name = rawName.trim();
  if (name.length === 0) {
    throw new Error(`SIOPE entrate: municipalities[${rowIndex}].name testo vuoto`);
  }
  const rawProvince = rawRow[3];
  if (typeof rawProvince !== "string") {
    throw new Error(`SIOPE entrate: municipalities[${rowIndex}].province testo atteso`);
  }
  const province = rawProvince.trim();
  if (province.length === 0) {
    throw new Error(`SIOPE entrate: municipalities[${rowIndex}].province testo vuoto`);
  }
  const rawRegion = rawRow[4];
  let reg: string | null = null;
  if (rawRegion !== null) {
    if (typeof rawRegion !== "string") {
      throw new Error(`SIOPE entrate: municipalities[${rowIndex}].region testo atteso`);
    }
    const trimmedRegion = rawRegion.trim();
    if (trimmedRegion.length === 0 || !CANONICAL_REGION_SET.has(trimmedRegion)) {
      throw new Error(`SIOPE entrate: municipalities[${rowIndex}].region Regione IPA non canonica`);
    }
    reg = trimmedRegion;
  }
  const pop = rawRow[5];
  if (pop !== null && (!Number.isSafeInteger(pop) || (pop as number) < 2)) {
    throw new Error(`SIOPE entrate: municipalities[${rowIndex}].population non valida`);
  }
  const totalCents = rawRow[6];
  if (totalCents !== null && !Number.isSafeInteger(totalCents)) {
    throw new Error(`SIOPE entrate: municipalities[${rowIndex}].totalCents non valido`);
  }
  const rawTitleCents = rawRow[7];
  let titleCents: number[] | null = null;
  if (rawTitleCents !== null) {
    if (!Array.isArray(rawTitleCents) || rawTitleCents.length !== 9) {
      throw new Error(`SIOPE entrate: municipalities[${rowIndex}].titleCents 9 valori attesi`);
    }
    titleCents = new Array<number>(9);
    for (let j = 0; j < 9; j += 1) {
      const value = rawTitleCents[j];
      if (!Number.isSafeInteger(value)) {
        throw new Error(`SIOPE entrate: municipalities[${rowIndex}].titleCents[${j}] non valido`);
      }
      titleCents[j] = value as number;
    }
  }
  return [
    taxCode,
    codiceIpa as string | null,
    name,
    province,
    reg,
    pop as number | null,
    totalCents as number | null,
    titleCents,
  ];
}

export function validateSiopeReceiptsArtifacts(
  rawSummary: unknown,
  rawDetail: unknown,
  expectedYear: number,
): { snapshot: SiopeMunicipalReceiptsSnapshot; detail: SiopeMunicipalReceiptsDetail } {
  const snapshot = summarySchema.parse(rawSummary);
  const detailHeader = detailHeaderSchema.parse(rawDetail);

  equal(snapshot.year, expectedYear, "anno snapshot");
  equal(detailHeader.year, expectedYear, "anno dettaglio");
  equal(detailHeader.latestMonth, snapshot.latestMonth, "periodo dettaglio");
  equal(snapshot.latestMonthLabel, MONTH_LABELS[snapshot.latestMonth - 1], "ultimo mese");
  const observation = new Date(snapshot.generatedAt);
  if (
    snapshot.year > observation.getUTCFullYear() ||
    (snapshot.year === observation.getUTCFullYear() && snapshot.latestMonth > observation.getUTCMonth() + 1)
  ) {
    throw new Error("SIOPE entrate: periodo successivo all’osservazione");
  }
  equal(detailHeader.generatedAt, snapshot.generatedAt, "acquisizione dettaglio");
  equal(snapshot.source.observedAt, snapshot.generatedAt, "osservazione");
  if (
    Date.parse(snapshot.source.acquisitionDate) > Date.parse(snapshot.source.observedAt) ||
    Date.parse(snapshot.source.checkedAt) < Date.parse(snapshot.source.acquisitionDate)
  ) {
    throw new Error("SIOPE entrate: ordine delle date di provenienza non valido");
  }
  equal(snapshot.source.siopeMovementsUrl, `${SIOPE_BASE}/SIOPE_ENTRATE.${expectedYear}.zip`, "URL movimenti");
  if (snapshot.methodology.populationYear > snapshot.year) {
    throw new Error("SIOPE entrate: popolazione successiva all’anno degli incassi");
  }
  equal(detailHeader.titleOrder.join(","), SIOPE_RECEIPT_TITLE_ORDER.join(","), "ordine Titoli");
  for (const code of SIOPE_RECEIPT_TITLE_ORDER) {
    const k = code as SiopeReceiptTitleCode;
    equal(detailHeader.titleLabels[k], SIOPE_RECEIPT_TITLES[k], `etichetta Titolo ${code}`);
  }
  unique(snapshot.regions.map((row) => row.region), "Regioni duplicate");
  unique(snapshot.titles.map((row) => row.code), "Titoli duplicati");

  const rawRows = detailHeader.municipalities;
  const rowCount = rawRows.length;
  const rows = new Array<SiopeReceiptMunicipalityRow>(rowCount);
  const seenTaxCodes = new Set<string>();
  const seenIpaCodes = new Set<string>();

  let observedCount = 0;
  let withPopulationObservedCount = 0;
  let withoutRegionObservedCount = 0;
  let allWithPopulationCount = 0;
  let allWithRegionCount = 0;
  let allWithIpaCount = 0;
  let total = 0;
  let totalWithPopulation = 0;
  let populationCovered = 0;
  let totalWithoutRegion = 0;
  const titleSums = [0, 0, 0, 0, 0, 0, 0, 0, 0];

  type RegionAccum = {
    value: number;
    perCapitaValue: number;
    population: number;
    municipalities: number;
    municipalitiesWithPopulation: number;
  };
  const regionMap = new Map<string, RegionAccum>();
  for (const item of snapshot.regions) {
    regionMap.set(item.region, {
      value: 0,
      perCapitaValue: 0,
      population: 0,
      municipalities: 0,
      municipalitiesWithPopulation: 0,
    });
  }

  for (let i = 0; i < rowCount; i += 1) {
    const row = validateAndNormalizeMunicipalityRow(rawRows[i], i);
    rows[i] = row;

    const taxCode = row[0];
    if (seenTaxCodes.has(taxCode)) {
      throw new Error("SIOPE entrate: codici fiscali duplicati non riconciliato");
    }
    seenTaxCodes.add(taxCode);

    const ipa = row[1];
    if (ipa !== null) {
      if (seenIpaCodes.has(ipa)) {
        throw new Error("SIOPE entrate: codici IPA duplicati non riconciliato");
      }
      seenIpaCodes.add(ipa);
      allWithIpaCount += 1;
    }

    const reg = row[4];
    if (reg !== null) allWithRegionCount += 1;

    const pop = row[5];
    if (pop !== null) allWithPopulationCount += 1;

    const rowTotal = row[6];
    const rowTitles = row[7];
    equal(rowTotal === null, rowTitles === null, `assenza ${taxCode}`);

    if (rowTotal !== null && rowTitles !== null) {
      let rowTitleSum = 0;
      for (let j = 0; j < 9; j += 1) {
        rowTitleSum = addSafe(rowTitleSum, rowTitles[j]);
        titleSums[j] = addSafe(titleSums[j], rowTitles[j]);
      }
      equal(rowTitleSum, rowTotal, `Titoli del Comune ${taxCode}`);

      observedCount += 1;
      total = addSafe(total, rowTotal);

      if (pop !== null) {
        withPopulationObservedCount += 1;
        totalWithPopulation = addSafe(totalWithPopulation, rowTotal);
        populationCovered = addSafe(populationCovered, pop);
      }

      if (reg === null) {
        withoutRegionObservedCount += 1;
        totalWithoutRegion = addSafe(totalWithoutRegion, rowTotal);
      } else {
        const acc = regionMap.get(reg);
        if (acc !== undefined) {
          acc.value = addSafe(acc.value, rowTotal);
          acc.municipalities += 1;
          if (pop !== null) {
            acc.perCapitaValue = addSafe(acc.perCapitaValue, rowTotal);
            acc.population = addSafe(acc.population, pop);
            acc.municipalitiesWithPopulation += 1;
          }
        }
      }
    }
  }

  equal(total, toCents(snapshot.totalCollected), "totale nazionale");
  equal(totalWithPopulation, toCents(snapshot.receiptsWithPopulation), "incassi con popolazione");
  equal(populationCovered, snapshot.populationCovered, "popolazione");
  equal(
    snapshot.nationalPerCapita === null ? null : toCents(snapshot.nationalPerCapita),
    perCapita(toCents(snapshot.receiptsWithPopulation), snapshot.populationCovered),
    "pro capite nazionale",
  );

  const coverage = snapshot.coverage;
  equal(rowCount, coverage.activeSiopeMunicipalities, "Comuni attivi");
  equal(observedCount, coverage.withMovements, "Comuni con movimenti");
  equal(withoutRegionObservedCount, coverage.withoutRegion, "Comuni senza Regione");
  equal(observedCount - withoutRegionObservedCount, coverage.withRegion, "Comuni con Regione");
  equal(totalWithoutRegion, toCents(coverage.receiptsWithoutRegion), "incassi senza Regione");
  equal(withPopulationObservedCount, coverage.withPopulation, "Comuni con popolazione");
  equal(observedCount - withPopulationObservedCount, coverage.withoutPopulation, "Comuni senza popolazione");
  equal(allWithRegionCount, coverage.matchedToIpaRegion, "join IPA");
  equal(rowCount - coverage.matchedToIpaRegion, coverage.unmatchedToIpaRegion, "join IPA assente");
  if (coverage.includedMovementRows > coverage.movementRows || coverage.includedMovementRows < observedCount) {
    throw new Error("SIOPE entrate: conteggi delle righe movimento non validi");
  }

  equal(detailHeader.coverage.activeMunicipalities, rowCount, "copertura dettaglio");
  equal(detailHeader.coverage.withMovements, observedCount, "movimenti dettaglio");
  equal(detailHeader.coverage.withoutMovements, rowCount - observedCount, "assenze dettaglio");
  equal(detailHeader.coverage.withPopulation, allWithPopulationCount, "popolazione dettaglio");
  equal(detailHeader.coverage.withRegion, coverage.matchedToIpaRegion, "Regioni dettaglio");
  equal(detailHeader.coverage.withIpaIdentifier, allWithIpaCount, "identificativi IPA");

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

  let regionsValueTotal = 0;
  for (const item of snapshot.regions) {
    regionsValueTotal = addSafe(regionsValueTotal, toCents(item.value));
  }
  equal(addSafe(regionsValueTotal, toCents(coverage.receiptsWithoutRegion)), total, "totale Regioni");

  let titlesValueTotal = 0;
  for (const item of snapshot.titles) {
    titlesValueTotal = addSafe(titlesValueTotal, toCents(item.value));
  }
  equal(titlesValueTotal, total, "totale Titoli");

  for (const item of snapshot.regions) {
    const acc = regionMap.get(item.region)!;
    equal(toCents(item.value), acc.value, `totale ${item.region}`);
    equal(item.municipalities, acc.municipalities, `Comuni ${item.region}`);
    equal(item.municipalitiesWithPopulation, acc.municipalitiesWithPopulation, `copertura ${item.region}`);
    equal(item.population, acc.municipalitiesWithPopulation ? acc.population : null, `popolazione ${item.region}`);
    equal(toCents(item.perCapitaValue), acc.perCapitaValue, `numeratore ${item.region}`);
    equal(
      item.perCapita === null ? null : toCents(item.perCapita),
      perCapita(toCents(item.perCapitaValue), item.population),
      `pro capite ${item.region}`,
    );
  }

  for (let index = 0; index < detailHeader.titleOrder.length; index += 1) {
    const code = detailHeader.titleOrder[index];
    const title = snapshot.titles.find((row) => row.code === code);
    equal(title ? toCents(title.value) : 0, titleSums[index], `Titolo ${code}`);
    if (title) equal(title.label, detailHeader.titleLabels[code], `etichetta Titolo ${code}`);
  }

  const detail: SiopeMunicipalReceiptsDetail = {
    ...detailHeader,
    municipalities: rows,
  };
  return { snapshot, detail };
}
