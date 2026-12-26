/**
 * Contract of «La manovra 2027 nel testo del Governo» (scripts/etl/manovra_2027_riepilogo.py).
 *
 * The reader recomputes every published total from its rows (titles of revenue,
 * the 34 missions, the Ministries, the two sections of the bill, the balance)
 * and refuses a payload where they differ: a refused snapshot is never shown.
 * A year the dossier does not state stays null, never zero. The measures of the
 * summary (net balance to finance, 2027) and the multi-year measures (effects
 * stated by the technical report) are never summed together.
 */

export type Unit = "pct" | "mld" | "mln";
export type Area = "fisco" | "famiglie" | "lavoro" | "sanita" | "imprese" | "difesa" | "pa" | "territorio" | "sezione2";
export type Point = { year: number; value: number; text: string; phrase?: string };
export type Series = { id: string; group: "macro" | "conti" | "bilancio"; label: string; unit: Unit; artefact: string; page: string; phrase: string; points: Point[] };
export type StateRow = { id: string; label: string; mln: number; text: string; phrase: string };
export type Revenue = { id: string; label: string; parent: string | null; blv: number; ddl: number; text: string };
export type Mission = { id: string; code: string | null; parent: string | null; label: string; lv: number; ddl: number; text: string };
export type Measure = { id: string; label: string; ref: string; section: "I" | "II"; mln: number; text: string; phrase: string };
export type Ministry = { id: string; label: string; blv: number; ddl: number; total: number; text: string; phrase: string };
export type YearAmount = { year: number; mln: number | null; text: string | null };
export type MultiYear = { id: string; area: Area; label: string; ref: string; years: YearAmount[]; phrase: string; extraPhrases?: string[]; page: string; note: string };
export type Step = { id: string; label: string; date: string | null; status: "done" | "current" | "next"; phrase: string | null };
export type Source = { id: string; label: string; owner: string; url: string; license: string };
export type Manovra2027Snapshot = {
  version: string;
  observedAt: string;
  act: { id: string; title: string; url: string; articles: number };
  series: Series[];
  state: StateRow[];
  entrate: Revenue[];
  missioni: Mission[];
  misure: Measure[];
  ministeri: Ministry[];
  ministeriTotal: { blv: number; ddl: number; total: number; phrase: string };
  pluriennali: MultiYear[];
  reconciliation: {
    entrate: { rebuilt: number; published: number };
    missioni: { rebuilt: number; published: number; ddl: number };
    ministeri: { blv: number; ddl: number; total: number };
    sezioni: { sezioneI: number; sezioneII: number; manovra: number; conEffettiIndotti: number };
    saldo: number;
  };
  ministeriNote: string;
  iter: Step[];
  pages: Record<"state" | "entrate" | "missioni" | "misure" | "ministeri", string>;
  notes: string[];
  sources: Source[];
};

export const AREA_LABELS: Record<Area, string> = {
  fisco: "Fisco: banche, assicurazioni, energia",
  famiglie: "Famiglie, IRPEF e casa",
  lavoro: "Lavoro e pensioni",
  sanita: "Sanità e anziani",
  imprese: "Imprese, energia e Sud",
  difesa: "Difesa e sicurezza",
  pa: "Pubblica amministrazione e tagli",
  territorio: "Territori ed emergenze",
  sezione2: "Seconda sezione: rifinanziamenti",
};
const AREAS = Object.keys(AREA_LABELS) as Area[];
const UNITS: Unit[] = ["pct", "mld", "mln"];

function fail(message: string): never {
  throw new Error(`manovra 2027: ${message}`);
}
const num = (v: unknown, label: string): number => (typeof v === "number" && Number.isFinite(v) ? v : fail(`${label} non numerico`));
const str = (v: unknown, label: string): string => (typeof v === "string" ? v : fail(`${label} non testuale`));
const arr = (v: unknown, label: string): unknown[] => (Array.isArray(v) ? v : fail(`${label} non è un elenco`));
const obj = (v: unknown, label: string): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(`${label} non è un oggetto`));
/** Within a million per summed row: the dossier rounds each cell to the million. */
const near = (a: number, b: number, rows: number) => Math.abs(a - b) <= rows + 1e-6;

export function yearValue(row: MultiYear, year: number): number | null {
  return row.years.find((y) => y.year === year)?.mln ?? null;
}

/** The bill's article named by a reference such as «art. 9, c. 1»; null for ranges, Ministries and sections. */
export function articleOf(ref: string): number | null {
  const match = /^art\. (\d{1,3})(?:,|$)/u.exec(ref.trim());
  return match ? Number(match[1]) : null;
}

/** Link to the amendments filed on the measure's article, with what the count means. */
export function amendmentsHref(article: number): string {
  return `/parlamento/emendamenti?articolo=${article}#elenco`;
}

export function amendmentsLabel(count: { total: number }): string {
  return `${new Intl.NumberFormat("it-IT", { useGrouping: "always" }).format(count.total)} ${count.total === 1 ? "emendamento" : "emendamenti"}`;
}

export function missionMovers(data: Manovra2027Snapshot): Mission[] {
  return data.missioni.filter((m) => m.parent === null && m.ddl !== 0).sort((a, b) => Math.abs(b.ddl) - Math.abs(a.ddl));
}

export function stateValue(data: Manovra2027Snapshot, id: string): number {
  return data.state.find((r) => r.id === id)?.mln ?? fail(`saldo ${id} assente`);
}

export function assertManovra2027Snapshot(value: unknown): Manovra2027Snapshot {
  const root = obj(value, "snapshot");
  if (root.schemaVersion !== 1 || root.datasetId !== "manovra-2027-riepilogo") fail("dataset o schema non riconosciuto");
  const data = root as unknown as Manovra2027Snapshot;

  for (const s of arr(data.series, "serie") as Series[]) {
    if (!UNITS.includes(s.unit)) fail(`${s.id}: unità non ammessa`);
    for (const p of arr(s.points, s.id) as Point[]) num(p.value, `${s.id} ${p.year}`);
  }

  const state = new Map((arr(data.state, "saldi") as StateRow[]).map((r) => [str(r.id, "saldo"), num(r.mln, r.id)]));
  const get = (id: string) => state.get(id) ?? fail(`saldo ${id} assente`);
  if (get("entrateFinali") - get("speseFinali") !== get("saldoNetto2027") || data.reconciliation.saldo !== get("saldoNetto2027")) fail("saldo netto non coerente");

  const titles = (arr(data.entrate, "entrate") as Revenue[]).filter((r) => r.parent === null);
  const revenue = titles.reduce((sum, r) => sum + num(r.blv, r.id) + num(r.ddl, r.id), 0);
  if (revenue !== data.reconciliation.entrate.rebuilt || !near(revenue, get("entrateFinali"), titles.length)) fail("entrate finali non ricostruite dai titoli");

  const missions = arr(data.missioni, "missioni") as Mission[];
  const top = missions.filter((m) => m.parent === null);
  const rebuilt = top.reduce((sum, m) => sum + num(m.lv, m.id) + num(m.ddl, m.id), 0);
  if (rebuilt !== data.reconciliation.missioni.rebuilt || !near(rebuilt, data.reconciliation.missioni.published, top.length)) fail("missioni: somma non coerente");
  const ids = new Set(top.map((m) => m.id));
  if (missions.some((m) => m.parent !== null && !ids.has(m.parent))) fail("missioni: voce «di cui» senza missione");

  for (const r of arr(data.ministeri, "ministeri") as Ministry[]) {
    if (num(r.blv, r.id) + num(r.ddl, r.id) !== num(r.total, r.id)) fail(`${r.id}: totale non coerente`);
  }
  const ministryTotal = data.ministeri.reduce((sum, r) => sum + r.total, 0);
  if (ministryTotal !== data.reconciliation.ministeri.total || !near(ministryTotal, data.ministeriTotal.total, data.ministeri.length)) fail("ministeri: spese finali non coerenti");

  const s = data.reconciliation.sezioni;
  if (Math.abs(s.sezioneI + s.sezioneII - s.manovra) > 0.05 || Math.abs(s.manovra + get("retroazione") + get("interessi") - s.conEffettiIndotti) > 0.05) fail("sezioni della manovra non coerenti");
  if (s.sezioneI !== get("sezione1") || s.sezioneII !== get("sezione2")) fail("sezioni diverse dai saldi");

  for (const m of arr(data.misure, "misure") as Measure[]) {
    if (m.section !== "I" && m.section !== "II") fail(`${m.id}: sezione non ammessa`);
    num(m.mln, m.id);
  }
  for (const row of arr(data.pluriennali, "misure pluriennali") as MultiYear[]) {
    if (!AREAS.includes(row.area)) fail(`${row.id}: area non ammessa`);
    for (const y of arr(row.years, row.id) as YearAmount[]) {
      if (y.mln === null && y.text !== null) fail(`${row.id} ${y.year}: anno null con un testo`);
      if (y.mln !== null) num(y.mln, `${row.id} ${y.year}`);
    }
  }
  const steps = arr(data.iter, "iter") as Step[];
  if (steps.filter((st) => st.status === "current").length !== 1 || steps.some((st) => !["done", "current", "next"].includes(st.status))) fail("iter: stati non validi");
  for (const src of arr(data.sources, "fonti") as Source[]) if (!str(src.url, src.id).startsWith("https://")) fail(`fonte ${src.id} senza https`);
  if (!str(data.act?.url, "atto").startsWith("https://")) fail("atto senza https");
  return data;
}

const fmt = (digits: number) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const f0 = fmt(0);
const f1 = fmt(1);
/** «1.222.274», «+4.058», «−17.154». */
export const mln = (v: number, signed = false) => `${signed && v > 0 ? "+" : ""}${v < 0 ? "−" : ""}${Number.isInteger(v) ? f0.format(Math.abs(v)) : f1.format(Math.abs(v))}`;
/** «2,30 mld €» from millions, or «842,7 mln €». */
export const money = (millions: number, signed = false) => {
  const sign = signed && millions > 0 ? "+" : millions < 0 ? "−" : "";
  const abs = Math.abs(millions);
  return abs >= 1000 ? `${sign}${fmt(abs >= 10000 ? 1 : 2).format(abs / 1000)} mld €` : `${sign}${(Number.isInteger(abs) ? f0 : f1).format(abs)} mln €`;
};
export const pct = (v: number, signed = false) => `${signed && v > 0 ? "+" : ""}${v < 0 ? "−" : ""}${fmt(Math.abs(v) < 1 && Math.round(v * 100) % 10 !== 0 ? 2 : 1).format(Math.abs(v))}%`;
