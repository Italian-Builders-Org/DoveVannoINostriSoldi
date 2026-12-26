import "server-only";
import { join } from "node:path";

import metadataArtifact from "@/data/generated/rna-aiuti-stato.meta.json";
import { readJsonSnapshotWithDigest } from "@/lib/data/read-json-snapshot";
import {
  RNA_FORMS,
  RNA_TABLES,
  validateRnaAiutiStatoBundle,
  type RnaAiutiStatoData,
  type RnaAiutiStatoMetadata,
  type RnaCompany,
  type RnaForm,
  type RnaFrameworkRow,
  type RnaItem,
  type RnaRow,
  type RnaTable,
} from "@/lib/data/rna-aiuti-stato-contract";

const artifact = readJsonSnapshotWithDigest(
  join(process.cwd(), "src/data/generated/rna-aiuti-stato.data.json"),
  4 * 1024 * 1024,
);
const validated = validateRnaAiutiStatoBundle(artifact.value, metadataArtifact);
if (artifact.sha256 !== validated.metadata.integrity.dataArtifact.sha256) {
  throw new Error("Snapshot aiuti di Stato: hash dei dati divergente.");
}

export const rnaAiutiStatoData: RnaAiutiStatoData = validated.data;
export const rnaAiutiStatoMetadata: RnaAiutiStatoMetadata = validated.metadata;

const SOURCE_FIELDS = [
  "owner", "landingUrl", "licenseId", "publicationDate", "filesPublishedFrom", "filesPublishedTo", "acquisitionDate",
] as const;

export type RnaQuery = Readonly<{ table?: string; year?: number; key?: string; form?: string }>;

export type RnaQueryResult = Readonly<{
  datasetId: string;
  period: RnaAiutiStatoData["period"];
  unit: RnaAiutiStatoData["unit"];
  table: RnaTable | "total" | "company";
  caveats: readonly string[];
  items: readonly RnaItem[];
  rows: readonly (RnaRow | RnaAiutiStatoData["totals"][number])[];
  /** Only with table `total` and no form: aid under the crisis rules, already included in the rows. */
  frameworks: readonly RnaFrameworkRow[] | null;
  /** Only with table `company`: the largest companies over the whole period, guarantees excluded. */
  companies: readonly RnaCompany[] | null;
  /** Number of aids, guarantees included. Null where one aid can fall in more than one row. */
  aids: readonly Readonly<{ year: number; key?: string; aids: number }>[] | null;
  /** Aids of the whole register whose nominal amount looks like a typing error of the source. */
  nominalOutliers: RnaAiutiStatoData["coverage"]["nominalOutliers"];
  source: Readonly<Pick<RnaAiutiStatoMetadata["source"], (typeof SOURCE_FIELDS)[number]>>;
}>;

/** One table at a time: rows of different tables are different cuts of the same total. */
export function queryRnaAiutiStato(query: RnaQuery = {}): RnaQueryResult {
  const table = (query.table ?? "total") as RnaQueryResult["table"];
  if (table !== "total" && table !== "company" && !RNA_TABLES.includes(table)) {
    throw new Error(`Tabella non riconosciuta: usare total, company, ${RNA_TABLES.join(", ")}.`);
  }
  if (table === "company" && (query.year !== undefined || query.key !== undefined || query.form !== undefined)) {
    throw new Error("La tabella company copre tutto il periodo e non accetta altri filtri.");
  }
  const years = rnaAiutiStatoData.aidsByYear.map((row) => row.year);
  if (query.year !== undefined && !years.includes(query.year)) {
    throw new Error(`Anno fuori dal periodo coperto (${years[0]}-${years[years.length - 1]}).`);
  }
  if (query.form !== undefined && !RNA_FORMS.includes(query.form as RnaForm)) {
    throw new Error(`Forma non riconosciuta: usare ${RNA_FORMS.join(", ")}.`);
  }
  const items = table === "total" || table === "company" ? [] : rnaAiutiStatoData.dimensions[table];
  if (query.key !== undefined && !items.some((item) => item.id === query.key)) {
    throw new Error("Voce non riconosciuta: usare un id pubblicato in items per la tabella richiesta.");
  }
  const matches = (row: { year: number; form: RnaForm }) =>
    (query.year === undefined || row.year === query.year) && (query.form === undefined || row.form === query.form);
  const { source } = rnaAiutiStatoMetadata;
  const inYear = (row: { year: number }) => query.year === undefined || row.year === query.year;
  const aids =
    query.form !== undefined || table === "sector" || table === "procedure" || table === "company"
      ? null
      : table === "total"
        ? rnaAiutiStatoData.aidsByYear.filter(inYear).map((row) => ({ year: row.year, aids: row.aids }))
        : rnaAiutiStatoData.aids[table].filter((row) => inYear(row) && (query.key === undefined || row.key === query.key));
  return {
    datasetId: rnaAiutiStatoData.datasetId,
    period: rnaAiutiStatoData.period,
    unit: rnaAiutiStatoData.unit,
    table,
    caveats: rnaAiutiStatoData.caveats,
    items: query.key === undefined ? items : items.filter((item) => item.id === query.key),
    rows:
      table === "total"
        ? rnaAiutiStatoData.totals.filter(matches)
        : table === "company"
          ? []
          : rnaAiutiStatoData.tables[table].filter((row) => matches(row) && (query.key === undefined || row.key === query.key)),
    frameworks: table === "total" && query.form === undefined
      ? rnaAiutiStatoData.frameworks.filter((row) => query.year === undefined || row.year === query.year)
      : null,
    companies: table === "company" ? rnaAiutiStatoData.companies : null,
    aids,
    nominalOutliers: rnaAiutiStatoData.coverage.nominalOutliers,
    source: Object.fromEntries(SOURCE_FIELDS.map((field) => [field, source[field]])) as RnaQueryResult["source"],
  };
}
