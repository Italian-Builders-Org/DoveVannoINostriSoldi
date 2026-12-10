import { createHash } from "node:crypto";
import { z } from "zod";

export const ISTAT_PENSION_YEARS = [
  2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022,
] as const;

export const ISTAT_PENSION_CATEGORIES = [
  "ALL", "OLSEN1", "SURV", "DISAB1", "CIVDIS", "NOCONT", "COMP", "WAR",
] as const;

export const istatPensionCategorySchema = z.enum(ISTAT_PENSION_CATEGORIES);
export type IstatPensionCategory = z.infer<typeof istatPensionCategorySchema>;

const ISTAT_PENSION_MIN_YEAR = ISTAT_PENSION_YEARS[0];
const ISTAT_PENSION_MAX_YEAR = ISTAT_PENSION_YEARS[10];
const ISTAT_PENSION_TERRITORY_CODE_MIN = 2;
const ISTAT_PENSION_TERRITORY_CODE_MAX = 6;
const ISTAT_PENSION_TERRITORY_COUNT = 142;
const ISTAT_PENSION_IDENTITIES_COUNT = 2;
const ISTAT_PENSION_BENEFITS_COUNT = 12224;
const ISTAT_PENSION_PENSIONERS_COUNT = 1537;
const ISTAT_PENSION_TERRITORY_KINDS = [
  "totale", "country", "ripartizione", "regione", "provincia", "estero", "non-indicato",
] as const;

const yearSchema = z.number().int().min(ISTAT_PENSION_MIN_YEAR).max(ISTAT_PENSION_MAX_YEAR);
const positiveCountSchema = z.number().int().positive();
const nonNegativeAmountSchema = z.number().int().nonnegative();
const nonNegativeMeanSchema = z.number().finite().nonnegative();
const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);

export const istatPensionTerritoryKindSchema = z.enum(ISTAT_PENSION_TERRITORY_KINDS);

/** ITTOT, ITS e ITNI non sono luoghi: il contratto li marca, non li deduce. */
export const ISTAT_PENSION_NON_GEOGRAPHIC = ["ITTOT", "ITS", "ITNI"] as const;

export const istatPensionTerritorySchema = z.object({
  code: z.string().min(ISTAT_PENSION_TERRITORY_CODE_MIN).max(ISTAT_PENSION_TERRITORY_CODE_MAX),
  label: z.string().min(1),
  kind: istatPensionTerritoryKindSchema,
  geographic: z.boolean(),
  depth: z.number().int().min(0).max(3).optional(),
  parent: z.string().min(ISTAT_PENSION_TERRITORY_CODE_MIN).nullable().optional(),
}).strict();

const territoryCodeSchema = z.string().min(ISTAT_PENSION_TERRITORY_CODE_MIN).max(ISTAT_PENSION_TERRITORY_CODE_MAX);

export const istatPensionBenefitObservationSchema = z.object({
  territory: territoryCodeSchema,
  year: yearSchema,
  pensionType: istatPensionCategorySchema,
  pensionCount: positiveCountSchema,
  grossAnnualThousandEuros: nonNegativeAmountSchema,
  grossAnnualMeanEuros: nonNegativeMeanSchema,
}).strict();

export const istatPensionerObservationSchema = z.object({
  territory: territoryCodeSchema,
  year: yearSchema,
  pensionType: z.literal("ALL"),
  pensionerCount: positiveCountSchema,
  grossAnnualThousandEuros: nonNegativeAmountSchema,
  grossAnnualMeanEuros: nonNegativeMeanSchema,
}).strict();

export const istatPensionAmountReconciliationSchema = z.object({
  territory: territoryCodeSchema,
  year: yearSchema,
  categoryCount: z.number().int().positive(),
  totalCount: z.number().int().positive(),
  categoryGrossAnnualThousandEuros: nonNegativeAmountSchema,
  totalGrossAnnualThousandEuros: nonNegativeAmountSchema,
  deltaThousandEuros: z.number().int(),
}).strict();

export const istatPensionsDataSchema = z.object({
  schemaVersion: z.literal(1),
  datasetId: z.literal("istat-pensions"),
  period: z.object({ from: z.literal(ISTAT_PENSION_MIN_YEAR), to: z.literal(ISTAT_PENSION_MAX_YEAR) }).strict(),
  territories: z.array(istatPensionTerritorySchema).length(ISTAT_PENSION_TERRITORY_COUNT),
  territorialIdentities: z.array(z.object({
    whole: territoryCodeSchema,
    parts: z.array(territoryCodeSchema).min(2),
    // Esatte sui conteggi; sugli importi vale il limite di arrotondamento.
    exactOn: z.literal("conteggi"),
    amountRounding: z.string().min(1),
    note: z.string().min(1),
  }).strict()).length(ISTAT_PENSION_IDENTITIES_COUNT),
  territorialNotes: z.object({
    nonGeographic: z.array(territoryCodeSchema).length(ISTAT_PENSION_NON_GEOGRAPHIC.length),
    overlapping: z.record(z.string(), z.array(territoryCodeSchema)),
    partialCoverage: z.string().min(1),
  }).strict(),
  // La copertura NON e uniforme fra i due asset.
  partialCoverage: z.object({
    pensionBenefits: z.record(z.string(), z.tuple([z.number().int(), z.number().int()])),
    pensioners: z.record(z.string(), z.tuple([z.number().int(), z.number().int()])),
  }).strict(),
  pensionBenefits: z.object({
    observations: z.array(istatPensionBenefitObservationSchema).length(ISTAT_PENSION_BENEFITS_COUNT),
    amountReconciliations: z.array(istatPensionAmountReconciliationSchema).min(1),
  }).strict(),
  pensioners: z.object({
    observations: z.array(istatPensionerObservationSchema).length(ISTAT_PENSION_PENSIONERS_COUNT),
  }).strict(),
  caveats: z.object({
    amounts: z.string().min(1),
    invalidityOverlap: z.string().min(1),
    nominal: z.string().min(1),
    nonGeographic: z.string().min(1),
    partialCoverage: z.string().min(1),
    derivedMean: z.string().min(1),
  }).strict(),
}).strict();

const assetColumnsSchema = z.array(z.string().min(1)).min(1);
const sourceAssetSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  dataflowId: z.string().min(1),
  dsd: z.string().min(1),
  url: z.string().url(),
  queryKey: z.string().min(1),
  accept: z.literal("application/vnd.sdmx.data+csv;version=1.0.0"),
  format: z.literal("SDMX-CSV 1.0.0"),
  encoding: z.literal("UTF-8"),
  delimiter: z.literal(","),
  lineEnding: z.literal("CRLF"),
  bytes: z.number().int().positive(),
  sha256: sha256Schema,
  rawHeaderSha256: sha256Schema,
  rows: z.number().int().positive(),
  referencePeriod: z.object({ from: z.literal(2012), to: z.literal(2022) }).strict(),
  // La copertura territoriale non e uniforme fra i due asset: le province sarde
  // soppresse chiudono nel 2016 sulle pensioni e nel 2017 sui pensionati.
  partialCoverage: z.record(z.string(), z.tuple([z.number().int(), z.number().int()])).optional(),
  observedAt: z.string().datetime({ offset: true }),
  columns: assetColumnsSchema,
}).strict();

export const istatPensionsMetadataSchema = z.object({
  schemaVersion: z.literal(1),
  datasetId: z.literal("istat-pensions"),
  period: z.object({ from: z.literal(2012), to: z.literal(2022) }).strict(),
  source: z.object({
    owner: z.literal("Istat"),
    landingUrl: z.string().url(),
    licenseStatus: z.literal("not-declared"),
    licenseNote: z.string().min(1),
    assets: z.object({
      pensionBenefits: sourceAssetSchema,
      pensioners: sourceAssetSchema,
    }).strict(),
  }).strict(),
  transformation: z.object({
    version: z.literal(1),
    description: z.string().min(1),
    pensionBenefitsRows: z.literal(12224),
    pensionerRows: z.literal(1537),
    units: z.object({
      grossAnnualThousandEuros: z.literal("migliaia di euro"),
      grossAnnualMeanEuros: z.literal("euro"),
      counts: z.literal("unità"),
    }).strict(),
  }).strict(),
  overlap: z.object({
    dataset: z.literal("inps_invalidita_civile"),
    relation: z.string().min(1),
    additive: z.literal(false),
  }).strict(),
  integrity: z.object({
    algorithm: z.literal("sha256"),
    canonicalization: z.string().min(1),
    dataArtifact: z.object({
      path: z.literal("src/data/generated/istat-pensions-2012-2022.data.json"),
      bytes: z.number().int().positive(),
      sha256: sha256Schema,
    }).strict(),
    sourceLockSha256: sha256Schema,
  }).strict(),
}).strict();

export type IstatPensionBenefitObservation = z.infer<typeof istatPensionBenefitObservationSchema>;
export type IstatPensionerObservation = z.infer<typeof istatPensionerObservationSchema>;
export type IstatPensionAmountReconciliation = z.infer<typeof istatPensionAmountReconciliationSchema>;
export type IstatPensionsData = z.infer<typeof istatPensionsDataSchema>;
export type IstatPensionsMetadata = z.infer<typeof istatPensionsMetadataSchema>;

function addIssue(ctx: z.RefinementCtx, path: (string | number)[], message: string): void {
  ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "number" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  if (typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(",")}}`;
  }
  throw new Error("Valore non serializzabile nel data artifact ISTAT pensioni");
}

/**
 * Limite derivato, non scelto: il totale e pubblicato in MIGLIAIA di euro
 * arrotondate, quindi l'incertezza sulla media vale 500/conteggio euro, piu mezzo
 * centesimo per l'arrotondamento della media stessa. Nazionalmente e strettissimo;
 * su una cella con poche pensioni si allarga quanto la fonte impone, e non oltre.
 */
function meanBound(count: number): number {
  return 500 / count + 0.005;
}

function validateDataInvariants(data: IstatPensionsData, ctx: z.RefinementCtx): void {
  const territories = new Map(data.territories.map((entry) => [entry.code, entry]));
  const nonGeographic = new Set(
    data.territories.filter((entry) => entry.geographic === false).map((entry) => entry.code),
  );
  for (const code of ISTAT_PENSION_NON_GEOGRAPHIC) {
    if (!nonGeographic.has(code)) {
      addIssue(ctx, ["territories"], `${code} non e un territorio e deve restare marcato come tale`);
    }
  }
  if (nonGeographic.size !== ISTAT_PENSION_NON_GEOGRAPHIC.length) {
    addIssue(ctx, ["territories"], "Codici non geografici inattesi");
  }

  const inCoverage = (scope: "pensionBenefits" | "pensioners", code: string, year: number): boolean => {
    const span = data.partialCoverage[scope][code];
    if (!span) return true;
    return year >= span[0] && year <= span[1];
  };

  const byCell = new Map<string, IstatPensionBenefitObservation>();
  const benefitKeys = new Set<string>();
  for (const [index, row] of data.pensionBenefits.observations.entries()) {
    const path = ["pensionBenefits", "observations", index];
    const key = `${row.territory}|${row.year}|${row.pensionType}`;
    if (benefitKeys.has(key)) addIssue(ctx, path, `Osservazione duplicata: ${key}`);
    benefitKeys.add(key);
    if (!territories.has(row.territory)) addIssue(ctx, path, `Territorio fuori anagrafica: ${row.territory}`);
    // La riforma sarda del 2016 e un fatto dichiarato: un territorio non puo
    // comparire fuori dalla propria finestra.
    if (!inCoverage("pensionBenefits", row.territory, row.year)) {
      addIssue(ctx, path, `${row.territory} fuori dalla copertura dichiarata nel ${row.year}`);
    }
    byCell.set(`${row.territory}|${row.year}|${row.pensionType}`, row);
    const expectedMean = row.grossAnnualThousandEuros * 1000 / row.pensionCount;
    if (Math.abs(expectedMean - row.grossAnnualMeanEuros) > meanBound(row.pensionCount)) {
      addIssue(ctx, path, "La media non riconcilia col totale oltre il limite di arrotondamento");
    }
  }

  const reconciliationKeys = new Set<string>();
  for (const [index, reconciliation] of data.pensionBenefits.amountReconciliations.entries()) {
    const path = ["pensionBenefits", "amountReconciliations", index];
    const key = `${reconciliation.territory}|${reconciliation.year}`;
    if (reconciliationKeys.has(key)) addIssue(ctx, path, `Riconciliazione duplicata: ${key}`);
    reconciliationKeys.add(key);
    if (reconciliation.categoryCount !== reconciliation.totalCount) {
      addIssue(ctx, path, "La somma delle categorie non coincide col totale pensioni");
    }
    if (Math.abs(reconciliation.deltaThousandEuros) > 2) {
      addIssue(ctx, path, "Delta importi oltre l'arrotondamento ammesso dalla fonte");
    }
    const total = byCell.get(`${reconciliation.territory}|${reconciliation.year}|ALL`);
    const categories = ISTAT_PENSION_CATEGORIES.slice(1)
      .map((category) => byCell.get(`${reconciliation.territory}|${reconciliation.year}|${category}`));
    if (!total || categories.some((row) => !row)) continue;
    const rows = categories as IstatPensionBenefitObservation[];
    const categoryCount = rows.reduce((sum, row) => sum + row.pensionCount, 0);
    const categoryAmount = rows.reduce((sum, row) => sum + row.grossAnnualThousandEuros, 0);
    if (
      reconciliation.categoryCount !== categoryCount ||
      reconciliation.categoryGrossAnnualThousandEuros !== categoryAmount ||
      reconciliation.totalCount !== total.pensionCount ||
      reconciliation.totalGrossAnnualThousandEuros !== total.grossAnnualThousandEuros ||
      reconciliation.deltaThousandEuros !== total.grossAnnualThousandEuros - categoryAmount
    ) {
      addIssue(ctx, path, "Riconciliazione non coerente con le righe");
    }
  }

  const expectedReconciliations = new Set(
    data.pensionBenefits.observations
      .filter((row) => row.pensionType === "ALL" && ISTAT_PENSION_CATEGORIES.every(
        (category) => benefitKeys.has(`${row.territory}|${row.year}|${category}`),
      ))
      .map((row) => `${row.territory}|${row.year}`),
  );
  if (reconciliationKeys.size !== expectedReconciliations.size
    || [...expectedReconciliations].some((key) => !reconciliationKeys.has(key))) {
    addIssue(ctx, ["pensionBenefits", "amountReconciliations"], "Riconciliazioni incomplete o fuori perimetro");
  }

  // Le identita territoriali: ESATTE sui conteggi, limite di arrotondamento sugli
  // importi. ITTOT non e l'Italia, ed e qui che la differenza diventa verificabile.
  for (const [index, identity] of data.territorialIdentities.entries()) {
    const path = ["territorialIdentities", index];
    const amountBound = Math.ceil((identity.parts.length + 1) / 2);
    for (const year of ISTAT_PENSION_YEARS) {
      const total = byCell.get(`${identity.whole}|${year}|ALL`);
      if (!total) continue;
      const pieces = identity.parts.map((part) => byCell.get(`${part}|${year}|ALL`));
      if (pieces.some((piece) => !piece)) {
        addIssue(ctx, path, `Identita ${identity.whole}: manca una parte nel ${year}`);
        continue;
      }
      const rows = pieces as IstatPensionBenefitObservation[];
      if (total.pensionCount !== rows.reduce((sum, row) => sum + row.pensionCount, 0)) {
        addIssue(ctx, path, `Identita ${identity.whole} non esatta sui conteggi nel ${year}`);
      }
      const delta = Math.abs(
        total.grossAnnualThousandEuros - rows.reduce((sum, row) => sum + row.grossAnnualThousandEuros, 0),
      );
      if (delta > amountBound) {
        addIssue(ctx, path, `Identita ${identity.whole}: scarto ${delta} migliaia nel ${year}, oltre l'arrotondamento`);
      }
    }
  }

  const pensionerKeys = new Set<string>();
  for (const [index, row] of data.pensioners.observations.entries()) {
    const path = ["pensioners", "observations", index];
    const key = `${row.territory}|${row.year}`;
    if (pensionerKeys.has(key)) addIssue(ctx, path, `Osservazione pensionati duplicata: ${key}`);
    pensionerKeys.add(key);
    if (!territories.has(row.territory)) addIssue(ctx, path, `Territorio fuori anagrafica: ${row.territory}`);
    if (!inCoverage("pensioners", row.territory, row.year)) {
      addIssue(ctx, path, `${row.territory} fuori dalla copertura dichiarata nel ${row.year}`);
    }
    const expectedMean = row.grossAnnualThousandEuros * 1000 / row.pensionerCount;
    if (Math.abs(expectedMean - row.grossAnnualMeanEuros) > meanBound(row.pensionerCount)) {
      addIssue(ctx, path, "La media pensionati non riconcilia oltre il limite di arrotondamento");
    }
  }
}

export const validatedIstatPensionsDataSchema = istatPensionsDataSchema.superRefine(validateDataInvariants);

export function validateIstatPensionsSnapshot(input: unknown): IstatPensionsData {
  return validatedIstatPensionsDataSchema.parse(input);
}

export function validateIstatPensionsMetadata(input: unknown): IstatPensionsMetadata {
  const metadata = istatPensionsMetadataSchema.parse(input);
  if (!metadata.source.landingUrl.startsWith("https://esploradati.istat.it/")) {
    throw new z.ZodError([{ code: z.ZodIssueCode.custom, path: ["source", "landingUrl"], message: "Landing URL ISTAT non ufficiale" }]);
  }
  const benefits = metadata.source.assets.pensionBenefits;
  const pensioners = metadata.source.assets.pensioners;
  if (benefits.id !== "istat-pension-benefits-2012-2022" || benefits.title !== "Istat - Pensioni (Casellario dei pensionati)" || pensioners.id !== "istat-pensioners-2012-2022" || pensioners.title !== "Istat - Pensionati (Casellario dei pensionati)") {
    throw new z.ZodError([{ code: z.ZodIssueCode.custom, path: ["source", "assets"], message: "Titolo/ID sorgente non autorizzati" }]);
  }
  if (benefits.dataflowId !== "IT1,46_813,1.0" || benefits.dsd !== "DCAR_PENSIONI2" || pensioners.dataflowId !== "IT1,46_812,1.0" || pensioners.dsd !== "DCAR_PENSIONATI2") {
    throw new z.ZodError([{ code: z.ZodIssueCode.custom, path: ["source", "assets"], message: "Dataflow/DSD ISTAT non autorizzati" }]);
  }
  const expectedBenefitsUrl = "https://esploradati.istat.it/SDMXWS/rest/data/IT1,46_813,1.0/A..P_NSNU+ANP_NS+AMEP_NS.ALL+OLSEN1+SURV+DISAB1+CIVDIS+NOCONT+COMP+WAR.TOTAL.9.9.TOTAL.99";
  const expectedPensionersUrl = "https://esploradati.istat.it/SDMXWS/rest/data/IT1,46_812,1.0/A..P_RSNU+ANP_RS+AMEP_RS.ALL.TOTAL.9.TOTAL";
  if (benefits.queryKey !== "A..P_NSNU+ANP_NS+AMEP_NS.ALL+OLSEN1+SURV+DISAB1+CIVDIS+NOCONT+COMP+WAR.TOTAL.9.9.TOTAL.99" || pensioners.queryKey !== "A..P_RSNU+ANP_RS+AMEP_RS.ALL.TOTAL.9.TOTAL" || benefits.url !== expectedBenefitsUrl || pensioners.url !== expectedPensionersUrl) {
    throw new z.ZodError([{ code: z.ZodIssueCode.custom, path: ["source", "assets"], message: "Query key ISTAT non autorizzata o wildcard" }]);
  }
  if (benefits.bytes !== 3035542 || benefits.sha256 !== "7c18d7a3c4c952a71913dda4d29b2529d8900753fb5ae04a50e031f0b4896f26" || pensioners.bytes !== 345803 || pensioners.sha256 !== "376d151aa54f7c282fede4a9980c1fe027746962f0def63ff566e74ea19ffdf1") {
    throw new z.ZodError([{ code: z.ZodIssueCode.custom, path: ["source", "assets"], message: "Hash/byte size raw ISTAT non autorizzati" }]);
  }
  if (benefits.queryKey.toLowerCase().includes("all/") || pensioners.queryKey.toLowerCase() === "all" || benefits.queryKey.toLowerCase() === "all" || !benefits.url.endsWith(benefits.queryKey) || !pensioners.url.endsWith(pensioners.queryKey)) {
    throw new z.ZodError([{ code: z.ZodIssueCode.custom, path: ["source", "assets"], message: "Query wildcard non ammessa" }]);
  }
  return metadata;
}

export function validateIstatPensionsBundle(data: unknown, metadata: unknown): { data: IstatPensionsData; metadata: IstatPensionsMetadata } {
  const validatedMetadata = validateIstatPensionsMetadata(metadata);
  const serializedData = canonicalJson(data);
  const actualBytes = Buffer.byteLength(serializedData, "utf8");
  const actualSha256 = createHash("sha256").update(serializedData, "utf8").digest("hex");
  if (
    actualBytes !== validatedMetadata.integrity.dataArtifact.bytes ||
    actualSha256 !== validatedMetadata.integrity.dataArtifact.sha256
  ) {
    throw new z.ZodError([{
      code: z.ZodIssueCode.custom,
      path: ["integrity", "dataArtifact"],
      message: "Binding byte/SHA-256 del data artifact non valido",
    }]);
  }
  const validatedData = validateIstatPensionsSnapshot(data);
  return { data: validatedData, metadata: validatedMetadata };
}

const TERRITORY_KINDS = new Set<string>(ISTAT_PENSION_TERRITORY_KINDS);
const PENSION_CATEGORY_SET = new Set<string>(ISTAT_PENSION_CATEGORIES);
const NON_ALL_CATEGORIES = ISTAT_PENSION_CATEGORIES.slice(1);

function failIstatPensions(message: string): never {
  throw new Error(message);
}

function ownKeyCount(obj: Record<string, unknown>): number {
  let count = 0;
  for (const key in obj) {
    if (Object.hasOwn(obj, key)) count += 1;
  }
  return count;
}

function expectStrictObj(value: unknown, keys: readonly string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    failIstatPensions(`${label}: oggetto atteso`);
  }
  const rec = value as Record<string, unknown>;
  if (ownKeyCount(rec) !== keys.length) failIstatPensions(`${label}: chiavi inattese`);
  for (let i = 0; i < keys.length; i += 1) {
    if (!Object.hasOwn(rec, keys[i]!)) failIstatPensions(`${label}: chiave mancante ${keys[i]}`);
  }
  return rec;
}

function expectStrRange(value: unknown, min: number, max: number, label: string): string {
  if (typeof value !== "string" || value.length < min || value.length > max) {
    failIstatPensions(`${label}: stringa non valida`);
  }
  return value;
}

function expectNonEmptyStr(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) {
    failIstatPensions(`${label}: stringa non vuota attesa`);
  }
  return value;
}

function expectPartialCoverageRecord(value: unknown, label: string): Record<string, [number, number]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    failIstatPensions(`${label}: record atteso`);
  }
  const rec = value as Record<string, unknown>;
  for (const key in rec) {
    if (!Object.hasOwn(rec, key)) continue;
    const tuple = rec[key];
    if (
      !Array.isArray(tuple) ||
      tuple.length !== 2 ||
      !Number.isInteger(tuple[0]) ||
      !Number.isInteger(tuple[1])
    ) {
      failIstatPensions(`${label}.${key}: intervallo non valido`);
    }
  }
  return rec as Record<string, [number, number]>;
}

/**
 * Fast strict fail-closed validator for the committed ISTAT pensions data artifact.
 * Enforces every schema, strict-key, range, partial-coverage, mean-bound,
 * reconciliation, and territorial-identity invariant without Zod per-row overhead.
 */
export function validateIstatPensionsSnapshotFast(input: unknown): IstatPensionsData {
  const root = expectStrictObj(
    input,
    [
      "schemaVersion",
      "datasetId",
      "period",
      "territories",
      "territorialIdentities",
      "territorialNotes",
      "partialCoverage",
      "pensionBenefits",
      "pensioners",
      "caveats",
    ],
    "istatPensionsData",
  );
  if (root.schemaVersion !== 1) failIstatPensions("schemaVersion non valido");
  if (root.datasetId !== "istat-pensions") failIstatPensions("datasetId non valido");
  const period = expectStrictObj(root.period, ["from", "to"], "period");
  if (period.from !== ISTAT_PENSION_MIN_YEAR || period.to !== ISTAT_PENSION_MAX_YEAR) failIstatPensions("period non valido");

  if (!Array.isArray(root.territories) || root.territories.length !== ISTAT_PENSION_TERRITORY_COUNT) {
    failIstatPensions(`territories: ${ISTAT_PENSION_TERRITORY_COUNT} elementi attesi`);
  }
  const territoryCodes = new Set<string>();
  const nonGeographic = new Set<string>();
  const territoriesOut: IstatPensionsData["territories"] = new Array(root.territories.length);
  for (let i = 0; i < root.territories.length; i += 1) {
    const rawT = root.territories[i];
    if (!rawT || typeof rawT !== "object" || Array.isArray(rawT)) {
      failIstatPensions("territories: oggetto atteso");
    }
    const t = rawT as Record<string, unknown>;
    let expectedKeys = 4;
    const hasDepth = Object.hasOwn(t, "depth");
    if (hasDepth) {
      expectedKeys += 1;
      const d = t.depth;
      if (d !== undefined && (!Number.isInteger(d) || (d as number) < 0 || (d as number) > 3)) {
        failIstatPensions("territories.depth non valido");
      }
    }
    const hasParent = Object.hasOwn(t, "parent");
    if (hasParent) {
      expectedKeys += 1;
      const p = t.parent;
      if (p !== undefined && p !== null && (typeof p !== "string" || p.length < ISTAT_PENSION_TERRITORY_CODE_MIN)) {
        failIstatPensions("territories.parent non valido");
      }
    }
    if (ownKeyCount(t) !== expectedKeys) failIstatPensions("territories: chiavi inattese");
    const code = expectStrRange(t.code, ISTAT_PENSION_TERRITORY_CODE_MIN, ISTAT_PENSION_TERRITORY_CODE_MAX, "territories.code");
    const label = expectNonEmptyStr(t.label, "territories.label");
    if (typeof t.kind !== "string" || !TERRITORY_KINDS.has(t.kind)) {
      failIstatPensions("territories.kind non valido");
    }
    if (typeof t.geographic !== "boolean") failIstatPensions("territories.geographic non valido");
    territoryCodes.add(code);
    if (t.geographic === false) nonGeographic.add(code);
    const outT: IstatPensionsData["territories"][number] = {
      code,
      label,
      kind: t.kind as IstatPensionsData["territories"][number]["kind"],
      geographic: t.geographic,
    };
    if (hasDepth && t.depth !== undefined) outT.depth = t.depth as number;
    if (hasParent && t.parent !== undefined) outT.parent = t.parent as string | null;
    territoriesOut[i] = outT;
  }
  for (let i = 0; i < ISTAT_PENSION_NON_GEOGRAPHIC.length; i += 1) {
    const code = ISTAT_PENSION_NON_GEOGRAPHIC[i]!;
    if (!nonGeographic.has(code)) {
      failIstatPensions(`${code} non e un territorio e deve restare marcato come tale`);
    }
  }
  if (nonGeographic.size !== ISTAT_PENSION_NON_GEOGRAPHIC.length) {
    failIstatPensions("Codici non geografici inattesi");
  }

  if (!Array.isArray(root.territorialIdentities) || root.territorialIdentities.length !== ISTAT_PENSION_IDENTITIES_COUNT) {
    failIstatPensions(`territorialIdentities: ${ISTAT_PENSION_IDENTITIES_COUNT} elementi attesi`);
  }
  const identities = root.territorialIdentities as Array<{ whole: string; parts: string[] }>;
  const identitiesOut: IstatPensionsData["territorialIdentities"] = new Array(identities.length);
  for (let i = 0; i < identities.length; i += 1) {
    const idObj = expectStrictObj(
      identities[i],
      ["whole", "parts", "exactOn", "amountRounding", "note"],
      "territorialIdentities",
    );
    const whole = expectStrRange(idObj.whole, ISTAT_PENSION_TERRITORY_CODE_MIN, ISTAT_PENSION_TERRITORY_CODE_MAX, "territorialIdentities.whole");
    if (!Array.isArray(idObj.parts) || idObj.parts.length < 2) {
      failIstatPensions("territorialIdentities.parts non valido");
    }
    const parts = new Array<string>(idObj.parts.length);
    for (let j = 0; j < idObj.parts.length; j += 1) {
      parts[j] = expectStrRange(idObj.parts[j], ISTAT_PENSION_TERRITORY_CODE_MIN, ISTAT_PENSION_TERRITORY_CODE_MAX, "territorialIdentities.parts");
    }
    if (idObj.exactOn !== "conteggi") failIstatPensions("territorialIdentities.exactOn non valido");
    const amountRounding = expectNonEmptyStr(idObj.amountRounding, "territorialIdentities.amountRounding");
    const note = expectNonEmptyStr(idObj.note, "territorialIdentities.note");
    identitiesOut[i] = { whole, parts, exactOn: "conteggi", amountRounding, note };
  }

  const tNotes = expectStrictObj(
    root.territorialNotes,
    ["nonGeographic", "overlapping", "partialCoverage"],
    "territorialNotes",
  );
  if (!Array.isArray(tNotes.nonGeographic) || tNotes.nonGeographic.length !== ISTAT_PENSION_NON_GEOGRAPHIC.length) {
    failIstatPensions("territorialNotes.nonGeographic non valido");
  }
  const nonGeoOut = new Array<string>(tNotes.nonGeographic.length);
  for (let i = 0; i < tNotes.nonGeographic.length; i += 1) {
    nonGeoOut[i] = expectStrRange(tNotes.nonGeographic[i], ISTAT_PENSION_TERRITORY_CODE_MIN, ISTAT_PENSION_TERRITORY_CODE_MAX, "territorialNotes.nonGeographic");
  }
  if (!tNotes.overlapping || typeof tNotes.overlapping !== "object" || Array.isArray(tNotes.overlapping)) {
    failIstatPensions("territorialNotes.overlapping non valido");
  }
  const overlapping = tNotes.overlapping as Record<string, unknown>;
  const overlappingOut: Record<string, string[]> = {};
  for (const key in overlapping) {
    if (!Object.hasOwn(overlapping, key)) continue;
    const arr = overlapping[key];
    if (!Array.isArray(arr)) failIstatPensions("territorialNotes.overlapping non valido");
    const copy = new Array<string>(arr.length);
    for (let j = 0; j < arr.length; j += 1) {
      copy[j] = expectStrRange(arr[j], ISTAT_PENSION_TERRITORY_CODE_MIN, ISTAT_PENSION_TERRITORY_CODE_MAX, "territorialNotes.overlapping");
    }
    overlappingOut[key] = copy;
  }
  const partialCoverageNote = expectNonEmptyStr(tNotes.partialCoverage, "territorialNotes.partialCoverage");
  const territorialNotesOut: IstatPensionsData["territorialNotes"] = {
    nonGeographic: nonGeoOut,
    overlapping: overlappingOut,
    partialCoverage: partialCoverageNote,
  };

  const partialCoverageObj = expectStrictObj(
    root.partialCoverage,
    ["pensionBenefits", "pensioners"],
    "partialCoverage",
  );
  const benefitsCoverage = expectPartialCoverageRecord(partialCoverageObj.pensionBenefits, "partialCoverage.pensionBenefits");
  const pensionersCoverage = expectPartialCoverageRecord(partialCoverageObj.pensioners, "partialCoverage.pensioners");

  const caveats = expectStrictObj(
    root.caveats,
    ["amounts", "invalidityOverlap", "nominal", "nonGeographic", "partialCoverage", "derivedMean"],
    "caveats",
  );
  const caveatsOut: IstatPensionsData["caveats"] = {
    amounts: expectNonEmptyStr(caveats.amounts, "caveats.amounts"),
    invalidityOverlap: expectNonEmptyStr(caveats.invalidityOverlap, "caveats.invalidityOverlap"),
    nominal: expectNonEmptyStr(caveats.nominal, "caveats.nominal"),
    nonGeographic: expectNonEmptyStr(caveats.nonGeographic, "caveats.nonGeographic"),
    partialCoverage: expectNonEmptyStr(caveats.partialCoverage, "caveats.partialCoverage"),
    derivedMean: expectNonEmptyStr(caveats.derivedMean, "caveats.derivedMean"),
  };

  const pbObj = expectStrictObj(root.pensionBenefits, ["observations", "amountReconciliations"], "pensionBenefits");
  if (!Array.isArray(pbObj.observations) || pbObj.observations.length !== ISTAT_PENSION_BENEFITS_COUNT) {
    failIstatPensions(`pensionBenefits.observations: ${ISTAT_PENSION_BENEFITS_COUNT} elementi attesi`);
  }
  if (!Array.isArray(pbObj.amountReconciliations) || pbObj.amountReconciliations.length < 1) {
    failIstatPensions("pensionBenefits.amountReconciliations: elenco non vuoto atteso");
  }

  const byCell = new Map<string, IstatPensionBenefitObservation>();
  const allRows: IstatPensionBenefitObservation[] = [];
  const pbObs = pbObj.observations as unknown[];
  const pbObsOut: IstatPensionBenefitObservation[] = new Array(pbObs.length);
  for (let i = 0; i < pbObs.length; i += 1) {
    const rawRow = pbObs[i];
    if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) {
      failIstatPensions("pensionBenefits.observations: oggetto atteso");
    }
    const r = rawRow as Record<string, unknown>;
    if (ownKeyCount(r) !== 6) failIstatPensions("pensionBenefits.observations: chiavi inattese");
    const territory = r.territory;
    const year = r.year;
    const pensionType = r.pensionType;
    const pensionCount = r.pensionCount;
    const grossAnnualThousandEuros = r.grossAnnualThousandEuros;
    const grossAnnualMeanEuros = r.grossAnnualMeanEuros;
    if (typeof territory !== "string" || territory.length < ISTAT_PENSION_TERRITORY_CODE_MIN || territory.length > ISTAT_PENSION_TERRITORY_CODE_MAX) {
      failIstatPensions("pensionBenefits.territory non valido");
    }
    if (!Number.isInteger(year) || (year as number) < ISTAT_PENSION_MIN_YEAR || (year as number) > ISTAT_PENSION_MAX_YEAR) {
      failIstatPensions("pensionBenefits.year non valido");
    }
    if (typeof pensionType !== "string" || !PENSION_CATEGORY_SET.has(pensionType)) {
      failIstatPensions("pensionBenefits.pensionType non valido");
    }
    if (!Number.isInteger(pensionCount) || (pensionCount as number) <= 0) {
      failIstatPensions("pensionBenefits.pensionCount non valido");
    }
    if (!Number.isInteger(grossAnnualThousandEuros) || (grossAnnualThousandEuros as number) < 0) {
      failIstatPensions("pensionBenefits.grossAnnualThousandEuros non valido");
    }
    if (typeof grossAnnualMeanEuros !== "number" || !Number.isFinite(grossAnnualMeanEuros) || grossAnnualMeanEuros < 0) {
      failIstatPensions("pensionBenefits.grossAnnualMeanEuros non valido");
    }
    const key = `${territory}|${year as number}|${pensionType}`;
    if (byCell.has(key)) failIstatPensions(`Osservazione duplicata: ${key}`);
    if (!territoryCodes.has(territory)) failIstatPensions(`Territorio fuori anagrafica: ${territory}`);
    const span = benefitsCoverage[territory];
    if (span !== undefined && ((year as number) < span[0] || (year as number) > span[1])) {
      failIstatPensions(`${territory} fuori dalla copertura dichiarata nel ${year as number}`);
    }
    const expectedMean = ((grossAnnualThousandEuros as number) * 1000) / (pensionCount as number);
    if (Math.abs(expectedMean - grossAnnualMeanEuros) > meanBound(pensionCount as number)) {
      failIstatPensions("La media non riconcilia col totale oltre il limite di arrotondamento");
    }
    const typedRow: IstatPensionBenefitObservation = {
      territory,
      year: year as number,
      pensionType: pensionType as IstatPensionCategory,
      pensionCount: pensionCount as number,
      grossAnnualThousandEuros: grossAnnualThousandEuros as number,
      grossAnnualMeanEuros,
    };
    pbObsOut[i] = typedRow;
    byCell.set(key, typedRow);
    if (pensionType === "ALL") allRows.push(typedRow);
  }

  const reconciliationKeys = new Set<string>();
  const recons = pbObj.amountReconciliations as unknown[];
  const reconsOut: IstatPensionAmountReconciliation[] = new Array(recons.length);
  for (let i = 0; i < recons.length; i += 1) {
    const rawRec = recons[i];
    if (!rawRec || typeof rawRec !== "object" || Array.isArray(rawRec)) {
      failIstatPensions("amountReconciliations: oggetto atteso");
    }
    const r = rawRec as Record<string, unknown>;
    if (ownKeyCount(r) !== 7) failIstatPensions("amountReconciliations: chiavi inattese");
    const territory = expectStrRange(r.territory, ISTAT_PENSION_TERRITORY_CODE_MIN, ISTAT_PENSION_TERRITORY_CODE_MAX, "amountReconciliations.territory");
    const year = r.year;
    const categoryCount = r.categoryCount;
    const totalCount = r.totalCount;
    const categoryGross = r.categoryGrossAnnualThousandEuros;
    const totalGross = r.totalGrossAnnualThousandEuros;
    const delta = r.deltaThousandEuros;
    if (!Number.isInteger(year) || (year as number) < ISTAT_PENSION_MIN_YEAR || (year as number) > ISTAT_PENSION_MAX_YEAR) {
      failIstatPensions("amountReconciliations.year non valido");
    }
    if (!Number.isInteger(categoryCount) || (categoryCount as number) <= 0) {
      failIstatPensions("amountReconciliations.categoryCount non valido");
    }
    if (!Number.isInteger(totalCount) || (totalCount as number) <= 0) {
      failIstatPensions("amountReconciliations.totalCount non valido");
    }
    if (!Number.isInteger(categoryGross) || (categoryGross as number) < 0) {
      failIstatPensions("amountReconciliations.categoryGrossAnnualThousandEuros non valido");
    }
    if (!Number.isInteger(totalGross) || (totalGross as number) < 0) {
      failIstatPensions("amountReconciliations.totalGrossAnnualThousandEuros non valido");
    }
    if (!Number.isInteger(delta)) failIstatPensions("amountReconciliations.deltaThousandEuros non valido");
    const key = `${territory}|${year as number}`;
    if (reconciliationKeys.has(key)) failIstatPensions(`Riconciliazione duplicata: ${key}`);
    reconciliationKeys.add(key);
    if (categoryCount !== totalCount) {
      failIstatPensions("La somma delle categorie non coincide col totale pensioni");
    }
    if (Math.abs(delta as number) > 2) {
      failIstatPensions("Delta importi oltre l'arrotondamento ammesso dalla fonte");
    }
    reconsOut[i] = {
      territory,
      year: year as number,
      categoryCount: categoryCount as number,
      totalCount: totalCount as number,
      categoryGrossAnnualThousandEuros: categoryGross as number,
      totalGrossAnnualThousandEuros: totalGross as number,
      deltaThousandEuros: delta as number,
    };
    const total = byCell.get(`${key}|ALL`);
    if (!total) continue;
    let sumCount = 0;
    let sumAmount = 0;
    let complete = true;
    for (let j = 0; j < NON_ALL_CATEGORIES.length; j += 1) {
      const catRow = byCell.get(`${key}|${NON_ALL_CATEGORIES[j]!}`);
      if (!catRow) {
        complete = false;
        break;
      }
      sumCount += catRow.pensionCount;
      sumAmount += catRow.grossAnnualThousandEuros;
    }
    if (!complete) continue;
    if (
      categoryCount !== sumCount ||
      categoryGross !== sumAmount ||
      totalCount !== total.pensionCount ||
      totalGross !== total.grossAnnualThousandEuros ||
      delta !== total.grossAnnualThousandEuros - sumAmount
    ) {
      failIstatPensions("Riconciliazione non coerente con le righe");
    }
  }

  let expectedReconCount = 0;
  for (let i = 0; i < allRows.length; i += 1) {
    const row = allRows[i]!;
    const prefix = `${row.territory}|${row.year}`;
    let hasAll = true;
    for (let j = 0; j < NON_ALL_CATEGORIES.length; j += 1) {
      if (!byCell.has(`${prefix}|${NON_ALL_CATEGORIES[j]!}`)) {
        hasAll = false;
        break;
      }
    }
    if (hasAll) {
      expectedReconCount += 1;
      if (!reconciliationKeys.has(prefix)) {
        failIstatPensions("Riconciliazioni incomplete o fuori perimetro");
      }
    }
  }
  if (reconciliationKeys.size !== expectedReconCount) {
    failIstatPensions("Riconciliazioni incomplete o fuori perimetro");
  }

  for (let i = 0; i < identities.length; i += 1) {
    const identity = identities[i]!;
    const amountBound = Math.ceil((identity.parts.length + 1) / 2);
    for (let y = 0; y < ISTAT_PENSION_YEARS.length; y += 1) {
      const year = ISTAT_PENSION_YEARS[y]!;
      const total = byCell.get(`${identity.whole}|${year}|ALL`);
      if (!total) continue;
      let sumCount = 0;
      let sumAmount = 0;
      for (let p = 0; p < identity.parts.length; p += 1) {
        const piece = byCell.get(`${identity.parts[p]!}|${year}|ALL`);
        if (!piece) failIstatPensions(`Identita ${identity.whole}: manca una parte nel ${year}`);
        sumCount += piece.pensionCount;
        sumAmount += piece.grossAnnualThousandEuros;
      }
      if (total.pensionCount !== sumCount) {
        failIstatPensions(`Identita ${identity.whole} non esatta sui conteggi nel ${year}`);
      }
      const delta = Math.abs(total.grossAnnualThousandEuros - sumAmount);
      if (delta > amountBound) {
        failIstatPensions(`Identita ${identity.whole}: scarto ${delta} migliaia nel ${year}, oltre l'arrotondamento`);
      }
    }
  }

  const pObj = expectStrictObj(root.pensioners, ["observations"], "pensioners");
  if (!Array.isArray(pObj.observations) || pObj.observations.length !== ISTAT_PENSION_PENSIONERS_COUNT) {
    failIstatPensions(`pensioners.observations: ${ISTAT_PENSION_PENSIONERS_COUNT} elementi attesi`);
  }
  const pensionerKeys = new Set<string>();
  const pObs = pObj.observations as unknown[];
  const pObsOut: IstatPensionerObservation[] = new Array(pObs.length);
  for (let i = 0; i < pObs.length; i += 1) {
    const rawRow = pObs[i];
    if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) {
      failIstatPensions("pensioners.observations: oggetto atteso");
    }
    const r = rawRow as Record<string, unknown>;
    if (ownKeyCount(r) !== 6) failIstatPensions("pensioners.observations: chiavi inattese");
    const territory = r.territory;
    const year = r.year;
    const pensionType = r.pensionType;
    const pensionerCount = r.pensionerCount;
    const grossAnnualThousandEuros = r.grossAnnualThousandEuros;
    const grossAnnualMeanEuros = r.grossAnnualMeanEuros;
    if (typeof territory !== "string" || territory.length < ISTAT_PENSION_TERRITORY_CODE_MIN || territory.length > ISTAT_PENSION_TERRITORY_CODE_MAX) {
      failIstatPensions("pensioners.territory non valido");
    }
    if (!Number.isInteger(year) || (year as number) < ISTAT_PENSION_MIN_YEAR || (year as number) > ISTAT_PENSION_MAX_YEAR) {
      failIstatPensions("pensioners.year non valido");
    }
    if (pensionType !== "ALL") failIstatPensions("pensioners.pensionType non valido");
    if (!Number.isInteger(pensionerCount) || (pensionerCount as number) <= 0) {
      failIstatPensions("pensioners.pensionerCount non valido");
    }
    if (!Number.isInteger(grossAnnualThousandEuros) || (grossAnnualThousandEuros as number) < 0) {
      failIstatPensions("pensioners.grossAnnualThousandEuros non valido");
    }
    if (typeof grossAnnualMeanEuros !== "number" || !Number.isFinite(grossAnnualMeanEuros) || grossAnnualMeanEuros < 0) {
      failIstatPensions("pensioners.grossAnnualMeanEuros non valido");
    }
    const key = `${territory}|${year as number}`;
    if (pensionerKeys.has(key)) failIstatPensions(`Osservazione pensionati duplicata: ${key}`);
    pensionerKeys.add(key);
    if (!territoryCodes.has(territory)) failIstatPensions(`Territorio fuori anagrafica: ${territory}`);
    const span = pensionersCoverage[territory];
    if (span !== undefined && ((year as number) < span[0] || (year as number) > span[1])) {
      failIstatPensions(`${territory} fuori dalla copertura dichiarata nel ${year as number}`);
    }
    const expectedMean = ((grossAnnualThousandEuros as number) * 1000) / (pensionerCount as number);
    if (Math.abs(expectedMean - grossAnnualMeanEuros) > meanBound(pensionerCount as number)) {
      failIstatPensions("La media pensionati non riconcilia oltre il limite di arrotondamento");
    }
    pObsOut[i] = {
      territory,
      year: year as number,
      pensionType: "ALL",
      pensionerCount: pensionerCount as number,
      grossAnnualThousandEuros: grossAnnualThousandEuros as number,
      grossAnnualMeanEuros,
    };
  }

  return {
    schemaVersion: 1,
    datasetId: "istat-pensions",
    period: { from: 2012, to: 2022 },
    territories: territoriesOut,
    territorialIdentities: identitiesOut,
    territorialNotes: territorialNotesOut,
    partialCoverage: {
      pensionBenefits: benefitsCoverage,
      pensioners: pensionersCoverage,
    },
    pensionBenefits: {
      observations: pbObsOut,
      amountReconciliations: reconsOut,
    },
    pensioners: {
      observations: pObsOut,
    },
    caveats: caveatsOut,
  };
}

export function validateIstatPensionsBundleFromDigest(
  data: unknown,
  bytes: number,
  sha256: string,
  metadata: unknown,
): { data: IstatPensionsData; metadata: IstatPensionsMetadata } {
  const validatedMetadata = validateIstatPensionsMetadata(metadata);
  if (
    bytes !== validatedMetadata.integrity.dataArtifact.bytes ||
    sha256 !== validatedMetadata.integrity.dataArtifact.sha256
  ) {
    throw new z.ZodError([{
      code: z.ZodIssueCode.custom,
      path: ["integrity", "dataArtifact"],
      message: "Binding byte/SHA-256 del data artifact non valido",
    }]);
  }
  const validatedData = validateIstatPensionsSnapshotFast(data);
  return { data: validatedData, metadata: validatedMetadata };
}
