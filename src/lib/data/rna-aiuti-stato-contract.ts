import { z } from "zod";

/**
 * Fail-closed contract for the State aid register snapshot (RNA).
 *
 * - `elementCents` and `nominalCents` are different measures: they are never added together;
 * - guarantees have their own forms, so that they cannot be read as grants;
 * - only companies have a name: a personal tax code cannot pass `companySchema`;
 * - every table adds up exactly to the national totals, by year and form.
 */

export const RNA_FORMS = [
  "garanzia-quadro-temporaneo",
  "garanzia-altra",
  "sovvenzione",
  "agevolazione-fiscale",
  "finanziamento-rischio",
  "prestito",
] as const;
export type RnaForm = (typeof RNA_FORMS)[number];

export const RNA_TABLES = ["region", "body", "measure", "sector", "size", "procedure"] as const;
export type RnaTable = (typeof RNA_TABLES)[number];
export const RNA_AID_TABLES = ["region", "body", "measure", "size"] as const;

/** European crisis rules under which an aid was granted. */
export const RNA_FRAMEWORKS = ["covid", "ucraina", "medio-oriente"] as const;
export type RnaFramework = (typeof RNA_FRAMEWORKS)[number];

export const isRnaGuarantee = (form: RnaForm): boolean => form.startsWith("garanzia-");

const LANDING_URL = "https://www.incentivitalia.gov.it/open-data/aiuti";
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const month = z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/);
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const year = z.number().int().min(2016).max(2100);
const count = z.number().int().safe().nonnegative();
const key = z.string().regex(/^[a-z0-9][a-z0-9.-]{0,99}$/);

const amounts = { components: count.positive(), elementCents: count, nominalCents: count };
const totalSchema = z.object({ year, form: z.enum(RNA_FORMS), ...amounts }).strict();
const rowSchema = z.object({ year, key, form: z.enum(RNA_FORMS), ...amounts }).strict();
const aidRowSchema = z.object({ year, key, aids: count.positive() }).strict();
const itemSchema = z
  .object({
    id: key,
    label: z.string().min(1),
    members: count.positive().optional(),
    // Measures only: the most frequent granting body, how many there are, and the largest single aid without guarantees.
    body: z.string().min(1).optional(),
    bodies: count.positive().optional(),
    largestAidCents: count.optional(),
  })
  .strict();
const companySchema = z
  .object({
    taxCode: z.string().regex(/^\d{11}$/),
    name: z.string().min(1),
    aids: count.positive(),
    elementCents: count.positive(),
    largestAidCents: count.positive(),
    mainMeasure: key,
    mainMeasureTitle: z.string().min(1),
  })
  .strict();
const frameworkSchema = z
  .object({ year, framework: z.enum(RNA_FRAMEWORKS), components: count.positive(), elementCents: count })
  .strict();
const periodSchema = z.object({ from: month, to: month, partialMonth: month, lastGrantDate: isoDate }).strict();

export const rnaAiutiStatoDataSchema = z
  .object({
    schemaVersion: z.literal(1),
    datasetId: z.literal("rna-aiuti-stato"),
    period: periodSchema,
    unit: z.literal("centesimi di euro"),
    forms: z.array(z.enum(RNA_FORMS)).length(RNA_FORMS.length),
    caveats: z.array(z.string().min(1)).min(1),
    totals: z.array(totalSchema).min(1),
    aidsByYear: z.array(z.object({ year, aids: count.positive() }).strict()).min(1),
    dimensions: z.object({
      region: z.array(itemSchema), body: z.array(itemSchema), measure: z.array(itemSchema),
      sector: z.array(itemSchema), size: z.array(itemSchema), procedure: z.array(itemSchema),
    }).strict(),
    tables: z.object({
      region: z.array(rowSchema), body: z.array(rowSchema), measure: z.array(rowSchema),
      sector: z.array(rowSchema), size: z.array(rowSchema), procedure: z.array(rowSchema),
    }).strict(),
    aids: z.object({
      region: z.array(aidRowSchema), body: z.array(aidRowSchema), measure: z.array(aidRowSchema), size: z.array(aidRowSchema),
    }).strict(),
    // Aid granted under the crisis rules, guarantees excluded. Already included in the totals.
    frameworks: z.array(frameworkSchema),
    // The largest companies by aid element, guarantees excluded, in descending order.
    companies: z.array(companySchema).min(1).max(50),
    coverage: z.object({
      files: count.positive(),
      months: count.positive(),
      aids: count.positive(),
      duplicateAids: z.literal(0),
      aidsWithoutBody: count,
      nominalOutliers: z.object({ aids: count, nominalCents: count }).strict(),
      aidsByMonth: z.array(z.object({ month, aids: count.positive() }).strict()).min(1),
      filesWithForbiddenCharacters: count,
      forbiddenCharacters: count,
      forbiddenCharacterFields: z.array(z.string().min(1)),
    }).strict(),
  })
  .strict();

export const rnaAiutiStatoMetadataSchema = z
  .object({
    schemaVersion: z.literal(1),
    datasetId: z.literal("rna-aiuti-stato"),
    period: periodSchema,
    observedAt: isoDate,
    source: z.object({
      owner: z.string().min(1),
      landingUrl: z.literal(LANDING_URL),
      licenseId: z.literal("CC-BY-4.0"),
      licenseUrl: z.string().startsWith("https://www.incentivitalia.gov.it/"),
      fileUrlPattern: z.string().startsWith("https://www.incentivitalia.gov.it/open-data/aiuti/"),
      // Date shown on the source page. The single files were published between the two dates below.
      publicationDate: isoDate,
      filesPublishedFrom: isoDate,
      filesPublishedTo: isoDate,
      acquisitionDate: isoDate,
      checkedAt: isoDate,
      partialMonth: month,
      files: count.positive(),
      bytes: count.positive(),
    }).strict(),
    semantics: z.object({
      soldi: z.object({ unit: z.literal("centesimi di euro"), nature: z.string().min(1) }).strict(),
      periodo: z.object({ referencePeriod: z.string().min(1), note: z.string().min(1) }).strict(),
    }).strict(),
    integrity: z.object({
      algorithm: z.literal("sha256"),
      canonicalization: z.string().min(1),
      dataArtifact: z.object({
        path: z.literal("src/data/generated/rna-aiuti-stato.data.json"),
        bytes: count.positive(),
        sha256,
      }).strict(),
      sourceLockSha256: sha256,
    }).strict(),
  })
  .strict();

export type RnaAiutiStatoData = z.infer<typeof rnaAiutiStatoDataSchema>;
export type RnaAiutiStatoMetadata = z.infer<typeof rnaAiutiStatoMetadataSchema>;
export type RnaRow = z.infer<typeof rowSchema>;
export type RnaTotal = z.infer<typeof totalSchema>;
export type RnaFrameworkRow = z.infer<typeof frameworkSchema>;
export type RnaCompany = z.infer<typeof companySchema>;
export type RnaItem = z.infer<typeof itemSchema>;

const fail = (message: string): never => {
  throw new Error(`Snapshot aiuti di Stato: ${message}.`);
};

function reconcile(data: RnaAiutiStatoData): void {
  if (data.forms.some((form, index) => form !== RNA_FORMS[index])) fail("forme degli aiuti inattese");
  const expected = new Map(data.totals.map((row) => [`${row.year}/${row.form}`, row]));
  if (expected.size !== data.totals.length) fail("totali ripetuti");
  for (const table of RNA_TABLES) {
    const known = new Set(data.dimensions[table].map((item) => item.id));
    if (known.size !== data.dimensions[table].length) fail(`voci ripetute in ${table}`);
    const seen = new Set<string>();
    const sums = new Map<string, [number, number, number]>();
    for (const row of data.tables[table]) {
      const id = `${row.year}/${row.key}/${row.form}`;
      if (!known.has(row.key) || seen.has(id)) fail(`riga sconosciuta o ripetuta in ${table}`);
      seen.add(id);
      const total = sums.get(`${row.year}/${row.form}`) ?? [0, 0, 0];
      sums.set(`${row.year}/${row.form}`, [
        total[0] + row.components, total[1] + row.elementCents, total[2] + row.nominalCents,
      ]);
    }
    if (sums.size !== expected.size) fail(`${table} non copre tutti gli anni e le forme`);
    for (const [id, total] of expected) {
      const sum = sums.get(id);
      if (!sum || sum[0] !== total.components || sum[1] !== total.elementCents || sum[2] !== total.nominalCents) {
        fail(`${table} non somma al totale nazionale per ${id}`);
      }
    }
  }
  const byYear = new Map(data.aidsByYear.map((row) => [row.year, row.aids]));
  for (const table of RNA_AID_TABLES) {
    const known = new Set(data.dimensions[table].map((item) => item.id));
    const sums = new Map<number, number>();
    if (new Set(data.aids[table].map((row) => `${row.year}/${row.key}`)).size !== data.aids[table].length) {
      fail(`righe ripetute negli aiuti per ${table}`);
    }
    for (const row of data.aids[table]) {
      if (!known.has(row.key)) fail(`voce sconosciuta negli aiuti per ${table}`);
      sums.set(row.year, (sums.get(row.year) ?? 0) + row.aids);
    }
    if (sums.size !== byYear.size || [...byYear].some(([item, aids]) => sums.get(item) !== aids)) {
      fail(`gli aiuti per ${table} non sommano al totale nazionale`);
    }
  }
  if (new Set(data.frameworks.map((row) => `${row.year}/${row.framework}`)).size !== data.frameworks.length) fail("regole di crisi ripetute");
  for (const { year: crisisYear } of data.frameworks) {
    const plain = data.totals.filter((row) => row.year === crisisYear && !isRnaGuarantee(row.form));
    const crisis = data.frameworks.filter((row) => row.year === crisisYear);
    const sum = (rows: readonly { elementCents: number }[]) => rows.reduce((value, row) => value + row.elementCents, 0);
    if (sum(crisis) > sum(plain)) fail(`regole di crisi oltre il totale del ${crisisYear}`);
  }
  const { companies, coverage } = data;
  const granted = data.totals.filter((row) => !isRnaGuarantee(row.form)).reduce((sum, row) => sum + row.elementCents, 0);
  if (new Set(companies.map((row) => row.taxCode)).size !== companies.length) fail("società ripetute");
  if (companies.some((row, index) => index > 0 && row.elementCents > companies[index - 1].elementCents)) fail("società fuori ordine");
  if (companies.some((row) => row.largestAidCents > row.elementCents)) fail("aiuto singolo oltre il totale della società");
  if (companies.reduce((sum, row) => sum + row.elementCents, 0) > granted) fail("società oltre il totale nazionale");
  const monthly = coverage.aidsByMonth.reduce((sum, row) => sum + row.aids, 0);
  const yearly = data.aidsByYear.reduce((sum, row) => sum + row.aids, 0);
  if (coverage.aids !== monthly || coverage.aids !== yearly) fail("numero di aiuti divergente");
  if (coverage.months !== coverage.aidsByMonth.length) fail("numero di mesi divergente");
  const { period } = data;
  const serial = (value: string) => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7));
  const first = serial(period.from);
  if (
    coverage.aidsByMonth.some((row, index) => serial(row.month) !== first + index) ||
    coverage.aidsByMonth.at(-1)?.month !== period.to
  ) {
    fail("mesi mancanti o diversi dal periodo");
  }
  if (period.partialMonth !== period.to || !period.lastGrantDate.startsWith(period.to)) fail("ultimo mese divergente");
}

export function validateRnaAiutiStatoBundle(
  data: unknown,
  metadata: unknown,
): { data: RnaAiutiStatoData; metadata: RnaAiutiStatoMetadata } {
  const parsed = rnaAiutiStatoDataSchema.parse(data);
  const parsedMetadata = rnaAiutiStatoMetadataSchema.parse(metadata);
  const { period } = parsedMetadata;
  if ((Object.keys(period) as (keyof typeof period)[]).some((field) => period[field] !== parsed.period[field])) {
    fail("periodo diverso tra dati e metadati");
  }
  if (parsedMetadata.source.files !== parsed.coverage.files) fail("numero di file diverso tra dati e metadati");
  reconcile(parsed);
  return { data: parsed, metadata: parsedMetadata };
}
