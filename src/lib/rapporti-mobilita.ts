/**
 * Contract of the mobility reports snapshot (scripts/etl/rapporti_mobilita.py).
 *
 * One entry per official report (city and edition). The reader refuses a
 * payload whose computed variation does not follow from its values, whose
 * published variation is flagged as consistent while it is not, or whose
 * pages fall outside the pinned PDF. A refused snapshot is never shown.
 */

export type MobilityRow = {
  id: string;
  label: string;
  current: number;
  previous: number;
  decimals: { current: number; previous: number; change: number };
  publishedChangePct: number;
  computedChangePct: number;
  changeConsistent: boolean;
  footnote: boolean;
};
export type MobilityTable = {
  id: string;
  section: string;
  title: string;
  pdfPage: number;
  currentYear: number;
  baseYear: number;
  note: string | null;
  rows: MobilityRow[];
};
export type MobilityHighlight = {
  id: string;
  group: "sintesi" | "genere";
  section: string;
  label: string;
  value: number;
  unit: string;
  valueText: string;
  page: number;
  quote: string;
};
export type MobilityReport = {
  id: string;
  city: string;
  title: string;
  editionNumber: number;
  dataYear: number;
  publisher: string;
  publishedAt: string;
  updatedAt: string;
  pageUrl: string;
  rights: string;
  pdf: { url: string; sha256: string; bytes: number; pages: number };
  sections: { id: string; title: string; anchorPage: number }[];
  highlights: MobilityHighlight[];
  tables: MobilityTable[];
};
export type MobilitySource = { id: string; label: string; owner: string; url: string; license: string };
export type MobilityReportsSnapshot = {
  version: string;
  observedAt: string;
  reports: MobilityReport[];
  sources: MobilitySource[];
};

/** Report ids are URL segments: lowercase letters, digits and hyphens. */
export const REPORT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/**
 * Pages listed in the sitemap. The sitemap must not read the database, so the
 * published ids are declared here; a test keeps them equal to the ETL spec.
 */
export const PUBLISHED_REPORT_PATHS = ["/mobilita/rapporti/roma-2025"] as const;

function fail(message: string): never {
  throw new Error(`Snapshot rapporti mobilità non valido: ${message}`);
}
function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${path} non è un oggetto`);
  return value as Record<string, unknown>;
}
function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0) fail(`${path} non è un elenco non vuoto`);
  return value;
}
function num(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${path} non è un numero valido`);
  return value;
}
function text(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "") fail(`${path} non è un testo`);
  return value;
}
function https(value: unknown, path: string): string {
  const url = text(value, path);
  if (!url.startsWith("https://")) fail(`${path}: il collegamento deve essere https`);
  return url;
}
function page(value: unknown, path: string, pages: number): number {
  const n = num(value, path);
  if (!Number.isInteger(n) || n < 1 || n > pages) fail(`${path}: pagina ${n} fuori dal PDF`);
  return n;
}

function assertRow(value: unknown, path: string): void {
  const row = record(value, path);
  text(row.id, `${path}.id`);
  text(row.label, `${path}.label`);
  const current = num(row.current, `${path}.current`);
  const previous = num(row.previous, `${path}.previous`);
  const decimals = record(row.decimals, `${path}.decimals`);
  for (const key of ["current", "previous", "change"]) {
    const d = num(decimals[key], `${path}.decimals.${key}`);
    if (!Number.isInteger(d) || d < 0 || d > 4) fail(`${path}.decimals.${key} non valido`);
  }
  const published = num(row.publishedChangePct, `${path}.publishedChangePct`);
  const computed = num(row.computedChangePct, `${path}.computedChangePct`);
  if (previous === 0 || Math.abs((current / previous - 1) * 100 - computed) > 0.051) {
    fail(`${path}: variazione ricalcolata incoerente con i valori`);
  }
  if (typeof row.changeConsistent !== "boolean" || typeof row.footnote !== "boolean") fail(`${path}: flag mancanti`);
  const expected = changeWithinRounding({ current, previous, publishedChangePct: published, decimals: decimals as MobilityRow["decimals"] });
  if (row.changeConsistent !== expected) fail(`${path}: variazione pubblicata segnata in modo incoerente con l'arrotondamento`);
}

/**
 * Same rule as the ETL: the published change is possible given how the two
 * values and the change itself were rounded in the report.
 */
export function changeWithinRounding(row: Pick<MobilityRow, "current" | "previous" | "publishedChangePct" | "decimals">): boolean {
  const half = (d: number) => 0.5 * 10 ** -d;
  const { current, previous, publishedChangePct: published, decimals } = row;
  const low = ((current - half(decimals.current)) / (previous + half(decimals.previous)) - 1) * 100;
  const high = ((current + half(decimals.current)) / (previous - half(decimals.previous)) - 1) * 100;
  return published + half(decimals.change) >= low - 1e-9 && published - half(decimals.change) <= high + 1e-9;
}

function assertReport(value: unknown, path: string): MobilityReport {
  const report = record(value, path);
  const id = text(report.id, `${path}.id`);
  if (!REPORT_ID.test(id)) fail(`${path}.id non valido`);
  for (const key of ["city", "title", "publisher", "rights", "publishedAt", "updatedAt"]) text(report[key], `${path}.${key}`);
  num(report.editionNumber, `${path}.editionNumber`);
  num(report.dataYear, `${path}.dataYear`);
  https(report.pageUrl, `${path}.pageUrl`);
  const pdf = record(report.pdf, `${path}.pdf`);
  https(pdf.url, `${path}.pdf.url`);
  if (typeof pdf.sha256 !== "string" || !/^[0-9a-f]{64}$/u.test(pdf.sha256)) fail(`${path}.pdf.sha256 non valido`);
  const pages = num(pdf.pages, `${path}.pdf.pages`);
  num(pdf.bytes, `${path}.pdf.bytes`);

  const sections = new Set(
    list(report.sections, `${path}.sections`).map((item, i) => {
      const section = record(item, `${path}.sections[${i}]`);
      text(section.title, `${path}.sections[${i}].title`);
      page(section.anchorPage, `${path}.sections[${i}].anchorPage`, pages);
      return text(section.id, `${path}.sections[${i}].id`);
    }),
  );
  list(report.highlights, `${path}.highlights`).forEach((item, i) => {
    const h = record(item, `${path}.highlights[${i}]`);
    if (h.group !== "sintesi" && h.group !== "genere") fail(`${path}.highlights[${i}].group non valido`);
    if (!sections.has(h.section as string)) fail(`${path}.highlights[${i}]: sezione inesistente`);
    num(h.value, `${path}.highlights[${i}].value`);
    for (const key of ["id", "label", "unit", "valueText", "quote"]) text(h[key], `${path}.highlights[${i}].${key}`);
    page(h.page, `${path}.highlights[${i}].page`, pages);
  });
  list(report.tables, `${path}.tables`).forEach((item, i) => {
    const table = record(item, `${path}.tables[${i}]`);
    if (!sections.has(table.section as string)) fail(`${path}.tables[${i}]: sezione inesistente`);
    page(table.pdfPage, `${path}.tables[${i}].pdfPage`, pages);
    if (num(table.baseYear, `${path}.tables[${i}].baseYear`) >= num(table.currentYear, `${path}.tables[${i}].currentYear`)) {
      fail(`${path}.tables[${i}]: anno di confronto non precedente`);
    }
    list(table.rows, `${path}.tables[${i}].rows`).forEach((row, j) => assertRow(row, `${path}.tables[${i}].rows[${j}]`));
  });
  return report as unknown as MobilityReport;
}

export function assertMobilityReportsSnapshot(value: unknown): MobilityReportsSnapshot {
  const root = record(value, "snapshot");
  if (root.schemaVersion !== 1 || root.datasetId !== "rapporti-mobilita") fail("schema o dataset inattesi");
  text(root.version, "version");
  text(root.observedAt, "observedAt");
  const ids = list(root.reports, "reports").map((item, i) => assertReport(item, `reports[${i}]`).id);
  if (new Set(ids).size !== ids.length) fail("rapporti duplicati");
  list(root.sources, "sources").forEach((item, i) => https(record(item, `sources[${i}]`).url, `sources[${i}].url`));
  return root as unknown as MobilityReportsSnapshot;
}

export function findReport(snapshot: MobilityReportsSnapshot, id: string): MobilityReport | undefined {
  return snapshot.reports.find((report) => report.id === id);
}

/** A value with the decimals printed in the report. */
export function formatIndicator(value: number, decimals: number): string {
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: "always" }).format(value);
}

/** A percentage change with an explicit sign; zero has none. */
export function formatChange(value: number, decimals: number): string {
  const body = formatIndicator(Math.abs(value), decimals);
  if (value > 0) return `+${body}%`;
  if (value < 0) return `−${body}%`;
  return `${body}%`;
}
