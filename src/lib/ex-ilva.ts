/**
 * Contract of the ex Ilva public money snapshot (scripts/etl/ex_ilva_costi_pubblici.py).
 *
 * Levels never mix: money paid out, loans repaid, ceilings set by law, the
 * Taranto area programme, other public companies and the Riva money keep
 * separate totals. The reader recomputes every total and the year series from
 * the items and refuses a payload where they differ: a refused snapshot is
 * never shown.
 */

export type Level = "paid" | "repaid" | "authorized" | "territory" | "otherPublic" | "riva";
export type Category = "loans" | "equity" | "guarantees" | "workers" | "suppliers" | "cleanup" | "damages" | "territory" | "settlement" | "riva";
export type Item = {
  id: string;
  level: Level;
  category: Category;
  year: number | null;
  yearLabel: string;
  euro: number;
  label: string;
  legalBasis: string;
  note: string;
  sourceId: string;
  page: string;
  quote: string;
};
export type YearRow = { year: number; paid: Partial<Record<Category, number>>; authorized: Partial<Record<Category, number>> };
export type Source = { id: string; label: string; owner: string; url: string; license: string };
export type ExIlvaSnapshot = {
  version: string;
  observedAt: string;
  observedYear: number;
  totals: { paidEuro: number; repaidEuro: number; authorizedEuro: number; authorizedThroughEuro: number; otherPublicEuro: number };
  byYear: YearRow[];
  items: Item[];
  /** A published total rebuilt from our paid total plus named, signed differences. */
  reconciliation: { claimLabel: string; claimEuro: number; baseEuro: number; steps: { id: string; label: string; euro: number }[]; wideClaimEuro: number; wideRebuiltEuro: number; wideSteps: { id: string; label: string; euro: number; why: string }[]; wideNote: string };
  excluded: { id: string; label: string; euro: number | null; reason: string }[];
  sources: Source[];
  upstream: { label: string; url: string };
};

const LEVEL_CATEGORIES: Record<Level, Category[]> = {
  paid: ["loans", "equity", "guarantees"],
  repaid: ["loans"],
  authorized: ["loans", "workers", "suppliers", "cleanup", "damages"],
  territory: ["territory"],
  otherPublic: ["settlement"],
  riva: ["riva"],
};
const DATED: Level[] = ["paid", "repaid", "authorized"];

export const CATEGORY_LABELS: Record<Category, string> = {
  loans: "Prestiti dello Stato",
  equity: "Capitale e finanziamenti di Invitalia",
  guarantees: "Garanzie di Invitalia pagate",
  workers: "Lavoratori: integrazioni e sostegni",
  suppliers: "Imprese dell'indotto",
  cleanup: "Bonifiche delle aree dell'ex Ilva",
  damages: "Indennizzi per le case di Taranto",
  territory: "Area di Taranto",
  settlement: "Altre società pubbliche",
  riva: "Fondi dei Riva",
};

export const LEVEL_LABELS: Record<Level, string> = {
  paid: "Versati",
  repaid: "Prestati e restituiti",
  authorized: "Stanziati per legge",
  territory: "Area di Taranto",
  otherPublic: "Altre società pubbliche",
  riva: "Fondi dei Riva (privati)",
};

const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
/** Rounded only for display: «2,01 mld €», «236,0 mln €». */
export const money = (euro: number) => (euro >= 1e9 ? `${two.format(euro / 1e9)} mld €` : `${one.format(euro / 1e6)} mln €`);

function fail(message: string): never {
  throw new Error(`Snapshot ex Ilva non valido: ${message}`);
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
  if (typeof value !== "string" || !value.trim()) fail(`${path} non è un testo`);
  return value;
}
const close = (a: number, b: number) => Math.abs(a - b) < 0.01;

export function levelItems(data: ExIlvaSnapshot, level: Level): Item[] {
  return data.items.filter((item) => item.level === level);
}

function sum(items: Item[], level: Level, through?: number): number {
  return items.filter((i) => i.level === level && (through === undefined || (i.year ?? 0) <= through)).reduce((a, i) => a + i.euro, 0);
}

export function assertExIlvaSnapshot(value: unknown): ExIlvaSnapshot {
  const root = record(value, "snapshot");
  if (root.schemaVersion !== 1 || root.datasetId !== "ex-ilva-costi-pubblici") fail("schema o dataset inattesi");
  text(root.version, "version");
  text(root.observedAt, "observedAt");
  const observedYear = num(root.observedYear, "observedYear");

  const sources = list(root.sources, "sources").map((s, i) => {
    const row = record(s, `sources[${i}]`);
    for (const key of ["id", "label", "owner", "url", "license"]) text(row[key], `sources[${i}].${key}`);
    if (!String(row.url).startsWith("https://")) fail(`sources[${i}]: url senza https`);
    return row as unknown as Source;
  });
  const sourceIds = new Set(sources.map((s) => s.id));

  const seen = new Set<string>();
  const items = list(root.items, "items").map((value, i) => {
    const row = record(value, `items[${i}]`);
    const id = text(row.id, `items[${i}].id`);
    if (seen.has(id)) fail(`voce duplicata ${id}`);
    seen.add(id);
    const level = row.level as Level;
    if (!(level in LEVEL_CATEGORIES)) fail(`${id}: livello non ammesso`);
    if (!LEVEL_CATEGORIES[level].includes(row.category as Category)) fail(`${id}: categoria non ammessa`);
    if (row.year === null) {
      if (DATED.includes(level)) fail(`${id}: anno mancante`);
    } else if (!Number.isInteger(row.year) || (row.year as number) < 2012 || (row.year as number) > 2030) fail(`${id}: anno fuori dal periodo`);
    if (num(row.euro, `${id}.euro`) <= 0) fail(`${id}: importo non positivo`);
    for (const key of ["yearLabel", "label", "sourceId", "quote"]) text(row[key], `${id}.${key}`);
    if (typeof row.legalBasis !== "string" || typeof row.note !== "string" || typeof row.page !== "string") fail(`${id}: campi di testo mancanti`);
    if (!sourceIds.has(row.sourceId as string)) fail(`${id}: fonte non dichiarata`);
    return row as unknown as Item;
  });

  const totals = record(root.totals, "totals");
  const checks: [string, string, number][] = [
    ["paidEuro", "versati", sum(items, "paid")],
    ["repaidEuro", "restituiti", sum(items, "repaid")],
    ["authorizedEuro", "stanziati", sum(items, "authorized")],
    ["authorizedThroughEuro", "stanziati fino all'anno di osservazione", sum(items, "authorized", observedYear)],
    ["otherPublicEuro", "altre società pubbliche", sum(items, "otherPublic")],
  ];
  for (const [key, label, expected] of checks) {
    if (!close(num(totals[key], `totals.${key}`), expected)) fail(`il totale dei ${label} non è la somma delle sue voci`);
  }

  const expectedYears = new Map<number, YearRow>();
  for (const item of items) {
    if (item.level !== "paid" && item.level !== "authorized") continue;
    const row = expectedYears.get(item.year as number) ?? { year: item.year as number, paid: {}, authorized: {} };
    row[item.level][item.category] = (row[item.level][item.category] ?? 0) + item.euro;
    expectedYears.set(item.year as number, row);
  }
  const byYear = list(root.byYear, "byYear").map((value, i) => {
    const row = record(value, `byYear[${i}]`);
    const year = num(row.year, `byYear[${i}].year`);
    const expected = expectedYears.get(year);
    if (!expected) fail(`anno ${year} senza voci`);
    for (const level of ["paid", "authorized"] as const) {
      const got = record(row[level], `byYear[${i}].${level}`);
      const keys = new Set([...Object.keys(got), ...Object.keys(expected[level])]);
      for (const key of keys) {
        if (!close(Number(got[key] ?? 0), expected[level][key as Category] ?? 0)) fail(`anno ${year}: ${level} ${key} non coincide con le voci`);
      }
    }
    return row as unknown as YearRow;
  });
  if (byYear.length !== expectedYears.size) fail("serie per anno incompleta");

  const rec = record(root.reconciliation, "reconciliation");
  text(rec.claimLabel, "reconciliation.claimLabel");
  text(rec.wideNote, "reconciliation.wideNote");
  num(rec.wideClaimEuro, "reconciliation.wideClaimEuro");
  const steps = list(rec.steps, "reconciliation.steps").map((step, i) => {
    const row = record(step, `reconciliation.steps[${i}]`);
    text(row.label, `reconciliation.steps[${i}].label`);
    return num(row.euro, `reconciliation.steps[${i}].euro`);
  });
  if (!close(num(rec.baseEuro, "reconciliation.baseEuro"), sum(items, "paid"))) fail("riconciliazione: la base non è il totale versato");
  if (Math.abs(sum(items, "paid") + steps.reduce((a, b) => a + b, 0) - num(rec.claimEuro, "reconciliation.claimEuro")) > 0.5) fail("riconciliazione: i passaggi non portano al totale citato");

  const wideSteps = list(rec.wideSteps, "reconciliation.wideSteps").map((step, i) => {
    const row = record(step, `reconciliation.wideSteps[${i}]`);
    text(row.label, `reconciliation.wideSteps[${i}].label`);
    text(row.why, `reconciliation.wideSteps[${i}].why`);
    return num(row.euro, `reconciliation.wideSteps[${i}].euro`);
  });
  const wideRebuilt = num(rec.claimEuro, "reconciliation.claimEuro") + wideSteps.reduce((a, b) => a + b, 0);
  if (Math.abs(wideRebuilt - num(rec.wideRebuiltEuro, "reconciliation.wideRebuiltEuro")) > 0.5 || Math.abs(wideRebuilt - (rec.wideClaimEuro as number)) > 0.03 * (rec.wideClaimEuro as number)) fail("stima ampia: le voci non portano al totale citato");

  const excluded = Array.isArray(root.excluded) ? root.excluded : fail("excluded non è un elenco");
  const upstream = record(root.upstream, "upstream");
  text(upstream.url, "upstream.url");
  return { ...(root as unknown as ExIlvaSnapshot), items, byYear, sources, excluded: excluded as ExIlvaSnapshot["excluded"] };
}
