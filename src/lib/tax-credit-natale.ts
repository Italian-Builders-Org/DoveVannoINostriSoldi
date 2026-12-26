/**
 * Contract of the Christmas tax credit study (scripts/etl/tax_credit_natale.py).
 *
 * The reader refuses a payload whose sums do not hold: every title must equal
 * the sum of its rows, the total must equal the titles, and the breakdowns by
 * year and by kind must add up to the same total. A refused snapshot is never
 * shown.
 */

export type Kind = "cinema" | "tv" | "web";
export type CreditRow = { year: number; measure: string; company: string; companyKey: string; amountEur: number };
export type Link = { label: string; url: string };
export type Release = { channel: "sala" | "piattaforma"; where: string; date?: string };
export type BoxOfficeQuality = "totale" | "parziale" | "mancante" | "niente_sala";
export type BoxOffice = {
  quality: BoxOfficeQuality;
  eur: number | null;
  note: string;
  source: Link | null;
  spectators: number | null;
  spectatorsSource: Link | null;
  upgraded?: boolean;
};
export type Sector = "cinema" | "banca" | "assicurazione" | "altra_impresa" | "societa_pubblica" | "non_identificata";
export type Beneficiary = {
  key: string;
  name: string;
  sector: Sector;
  activity?: string;
  creditEur: number;
  byMeasure: Record<string, number>;
  titles: string[];
};
export type ChristmasTitle = {
  key: string;
  title: string;
  kind: Kind;
  release: Release;
  boxOffice?: BoxOffice;
  grantzyEur?: number;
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
  beneficiaries: Beneficiary[];
  grantzy: {
    url: string;
    titles: number;
    creditEur: number;
    differences: { title: string; grantzyEur: number; creditEur: number; repeatedEur: number }[];
  };
  boxOfficeSources: { lumiere: Link };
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
const isLink = (value: unknown): value is Link => {
  const link = value as Link | null;
  return !!link && typeof link.label === "string" && link.label.length > 0 && typeof link.url === "string" && link.url.startsWith("https://");
};
const QUALITIES: readonly BoxOfficeQuality[] = ["totale", "parziale", "mancante", "niente_sala"];
const SECTORS: readonly Sector[] = ["cinema", "banca", "assicurazione", "altra_impresa", "societa_pubblica", "non_identificata"];

/** Box office with its quality: a figure needs a source, a gap stays a gap, a film without cinemas has no figure. */
function checkBoxOffice(title: ChristmasTitle) {
  const release = title.release;
  const name = title.title;
  if (!release || (release.channel !== "sala" && release.channel !== "piattaforma") || typeof release.where !== "string") fail(name + ": uscita");
  const box = title.boxOffice;
  if (!box) {
    if (release.channel === "sala") fail(name + ": film in sala senza dati sugli incassi");
    return;
  }
  if (!QUALITIES.includes(box.quality) || typeof box.note !== "string" || !box.note) fail(name + ": qualità dell'incasso");
  const figure = box.eur;
  if ((box.quality === "totale" || box.quality === "parziale") && (figure === null || !(figure > 0) || !isLink(box.source))) fail(name + ": incasso senza cifra o fonte");
  if ((box.quality === "mancante" || box.quality === "niente_sala") && figure !== null) fail(name + ": incasso indicato come mancante");
  if (box.quality === "niente_sala" && (release.channel !== "piattaforma" || box.spectators !== null)) fail(name + ": film senza sala");
  if (box.quality !== "niente_sala" && release.channel !== "sala") fail(name + ": uscita e incasso incoerenti");
  if (box.spectators !== null && (!Number.isSafeInteger(box.spectators) || box.spectators <= 0 || !isLink(box.spectatorsSource))) fail(name + ": spettatori");
  if (box.source !== null && !isLink(box.source)) fail(name + ": fonte dell'incasso");
}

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
    if (!title.rows.every((row) => typeof row.companyKey === "string" && row.companyKey.length > 0)) fail(title.title + ": beneficiari");
    checkBoxOffice(title);
  }

  const total = sum(data.titles.map((title) => title.creditEur));
  if (Math.abs(total - data.totals.creditEur) > CENT * data.titles.length) fail("totale diverso dalla somma dei titoli");
  if (data.totals.titles !== data.titles.length) fail("numero di titoli");
  if (Math.abs(sum(data.byYear.map((year) => year.creditEur)) - total) > 1) fail("anni diversi dal totale");
  const kinds = KINDS.map((kind) => data.byKind[kind]).filter((slot) => slot !== undefined);
  if (Math.abs(sum(kinds.map((slot) => slot.creditEur)) - total) > 1 || sum(kinds.map((slot) => slot.titles)) !== data.titles.length) fail("tipi diversi dal totale");
  if (!data.rates?.rows?.length || !data.rates.rows.every((row) => row.after < row.before)) fail("aliquote");

  const people = data.beneficiaries;
  if (!Array.isArray(people) || people.length === 0 || !people.every((item) => SECTORS.includes(item.sector) && isAmount(item.creditEur))) fail("beneficiari");
  if (Math.abs(sum(people.map((item) => item.creditEur)) - total) > CENT * people.length) fail("beneficiari diversi dal totale");
  if (people.some((item) => (item.byMeasure["investitori esterni"] ?? 0) > 0 && item.sector === "cinema")) fail("investitore esterno senza settore");
  if (data.grantzy?.url !== "https://grantzy.com" || !Number.isSafeInteger(data.grantzy.titles) || !isAmount(data.grantzy.creditEur)) fail("fonte Grantzy");
  if (!isLink(data.boxOfficeSources?.lumiere)) fail("fonte degli spettatori");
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

export const QUALITY_LABEL: Record<BoxOfficeQuality, string> = {
  totale: "Totale",
  parziale: "Parziale",
  mancante: "Non trovato",
  niente_sala: "Senza sala",
};

export const SECTOR_LABEL: Record<Sector, string> = {
  cinema: "Cinema e audiovisivo",
  banca: "Banca o finanza",
  assicurazione: "Assicurazione",
  altra_impresa: "Impresa di altri settori",
  societa_pubblica: "Società pubblica",
  non_identificata: "Non identificata",
};

export type BoxOfficeRow = ChristmasTitle & {
  boxOffice: BoxOffice;
  /** Euro of credit per euro of tickets: exact for a total, an upper bound for a partial figure. */
  perEuro: number | null;
  perSpectator: number | null;
};

/** Titles released in cinemas, with the ratios the box office allows, sorted by credit per spectator. */
export function boxOfficeRows(data: TaxCreditNataleSnapshot): BoxOfficeRow[] {
  return data.titles
    .filter((title): title is ChristmasTitle & { boxOffice: BoxOffice } => !!title.boxOffice && title.release.channel === "sala")
    .map((title) => ({
      ...title,
      perEuro: title.boxOffice.eur ? title.creditEur / title.boxOffice.eur : null,
      perSpectator: title.boxOffice.spectators ? title.creditEur / title.boxOffice.spectators : null,
    }))
    .sort((a, b) => (b.perSpectator ?? -1) - (a.perSpectator ?? -1) || b.creditEur - a.creditEur);
}

/** Titles that never went through a cinema: platforms, TV and the 2020 releases with cinemas closed. */
export function platformTitles(data: TaxCreditNataleSnapshot): ChristmasTitle[] {
  return data.titles.filter((title) => title.release.channel === "piattaforma").sort((a, b) => b.creditEur - a.creditEur);
}

/** External investors with the sector of each company, largest first. */
export function externalInvestors(data: TaxCreditNataleSnapshot) {
  return data.beneficiaries
    .map((item) => ({ ...item, investedEur: item.byMeasure["investitori esterni"] ?? 0 }))
    .filter((item) => item.investedEur > 0)
    .sort((a, b) => b.investedEur - a.investedEur);
}

/** Titles with more than one beneficiary: who else, besides the producer, took a credit. */
export function beneficiaries(title: ChristmasTitle): string[] {
  return [...new Set(title.rows.map((row) => row.company).filter(Boolean))];
}
