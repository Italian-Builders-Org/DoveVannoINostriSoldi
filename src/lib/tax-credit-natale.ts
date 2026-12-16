/**
 * Contract of the Christmas tax credit study (scripts/etl/tax_credit_natale.py).
 *
 * The reader refuses a payload whose sums do not hold: every title must equal
 * the sum of its rows, the total must equal the titles, and the breakdowns by
 * year and by kind must add up to the same total. A refused snapshot is never
 * shown.
 */

export type Kind = "cinema" | "tv" | "web";
export type CreditRow = { year: number; measure: string; company: string; amountEur: number };
export type ChristmasTitle = {
  key: string;
  title: string;
  kind: Kind;
  creditEur: number;
  years: number[];
  rows: CreditRow[];
  repeated: { year: number; amountEur: number }[];
};
export type TaxCreditNataleSnapshot = {
  schemaVersion: 1;
  datasetId: "tax-credit-natale";
  version: string;
  observedAt: string;
  keyword: string;
  repeatedEur: number;
  totals: { creditEur: number; titles: number; rows: number };
  byKind: Partial<Record<Kind, { creditEur: number; titles: number }>>;
  byMeasure: Record<string, number>;
  byYear: { year: number; creditEur: number }[];
  titles: ChristmasTitle[];
  excluded: { title: string; reason: string; creditEur: number }[];
  rates: { decree: string; amends: string; article: string; rows: { who: string; before: number; after: number }[] };
  sources: {
    listsPage: string;
    lists: { year: number; url: string; sha256: string }[];
    decree: { url: string; sha256: string };
  };
};

const KINDS: readonly Kind[] = ["cinema", "tv", "web"];
const CENT = 0.011;

function fail(message: string): never {
  throw new Error(`Snapshot tax credit Natale non valido: ${message}`);
}

const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const isOfficialUrl = (value: unknown) => typeof value === "string" && value.startsWith("https://cinema.cultura.gov.it/");

export function assertTaxCreditNataleSnapshot(value: unknown): TaxCreditNataleSnapshot {
  const data = value as TaxCreditNataleSnapshot;
  if (!data || typeof data !== "object" || data.schemaVersion !== 1 || data.datasetId !== "tax-credit-natale") fail("intestazione");
  if (!Array.isArray(data.titles) || data.titles.length === 0) fail("nessun titolo");
  const years = new Set((data.sources?.lists ?? []).map((list) => list.year));
  if (years.size === 0 || !data.sources.lists.every((list) => isOfficialUrl(list.url) && /^[0-9a-f]{64}$/u.test(list.sha256))) fail("fonti");
  if (!isOfficialUrl(data.sources.decree?.url) || !isOfficialUrl(data.sources.listsPage)) fail("fonti");

  const keys = new Set<string>();
  for (const title of data.titles) {
    if (typeof title.title !== "string" || !title.title || keys.has(title.key)) fail(`titolo ${title.key}`);
    keys.add(title.key);
    if (!KINDS.includes(title.kind)) fail(`${title.title}: tipo ${title.kind}`);
    if (!isAmount(title.creditEur) || !Array.isArray(title.rows) || title.rows.length === 0) fail(`${title.title}: importo`);
    if (!title.rows.every((row) => isAmount(row.amountEur) && years.has(row.year))) fail(`${title.title}: righe`);
    if (Math.abs(sum(title.rows.map((row) => row.amountEur)) - title.creditEur) > CENT) fail(`${title.title}: righe diverse dal totale`);
    const rowYears = [...new Set(title.rows.map((row) => row.year))].sort((a, b) => a - b);
    if (rowYears.join() !== title.years.join()) fail(`${title.title}: anni`);
  }

  const total = sum(data.titles.map((title) => title.creditEur));
  if (Math.abs(total - data.totals.creditEur) > CENT * data.titles.length) fail("totale diverso dalla somma dei titoli");
  if (data.totals.titles !== data.titles.length) fail("numero di titoli");
  if (Math.abs(sum(data.byYear.map((year) => year.creditEur)) - total) > 1) fail("anni diversi dal totale");
  const kinds = KINDS.map((kind) => data.byKind[kind]).filter((slot) => slot !== undefined);
  if (Math.abs(sum(kinds.map((slot) => slot.creditEur)) - total) > 1 || sum(kinds.map((slot) => slot.titles)) !== data.titles.length) fail("tipi diversi dal totale");
  if (!data.rates?.rows?.length || !data.rates.rows.every((row) => row.after < row.before)) fail("aliquote");
  return data;
}

export const KIND_LABEL: Record<Kind, string> = { cinema: "Cinema", tv: "TV", web: "Web e streaming" };

/** Titles sorted by credit, with the share of the largest one: the bars of the ranking. */
export function ranking(data: TaxCreditNataleSnapshot) {
  const max = Math.max(...data.titles.map((title) => title.creditEur));
  return data.titles
    .slice()
    .sort((a, b) => b.creditEur - a.creditEur)
    .map((title) => ({ ...title, widthPct: (100 * title.creditEur) / max }));
}

/** Titles with more than one beneficiary: who else, besides the producer, took a credit. */
export function beneficiaries(title: ChristmasTitle): string[] {
  return [...new Set(title.rows.map((row) => row.company).filter(Boolean))];
}
