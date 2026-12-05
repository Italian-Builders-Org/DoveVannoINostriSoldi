/**
 * Contract of the "Le leggi alla prova dei numeri" snapshot (scripts/etl/leggi.py, issue #945).
 *
 * Every figure is a fact quoted from an official document pinned by SHA-256;
 * the ETL has already checked that the quote is in the document and that the
 * written number is the stored value. The reader repeats the structural rules
 * and recomputes each derived indicator from its inputs, so a payload edited
 * by hand cannot show a ratio that does not follow from its facts. There is no
 * synthetic score: coverage() only says, per dimension of the issue, whether an
 * official figure exists or the dimension is not evaluated.
 */

export type FactKind =
  | "costo-previsto"
  | "costo-aggiornato"
  | "costo-osservato"
  | "platea"
  | "distribuzione"
  | "valutazione"
  | "stato"
  | "voto";
export type LawStatus = "in-vigore" | "modificata" | "in-esaurimento" | "scaduta" | "abrogata" | "sostituita";
export type LeggiSource = { url: string; owner: string; title: string; date: string | null; license: string | null; sha256: string };
export type LeggiFact = {
  id: string;
  kind: FactKind;
  label: string;
  period: string;
  value: number | null;
  unit: string | null;
  valueText: string;
  /** Exact sentence of the document; null only for a figure read from a spreadsheet cell. */
  quote: string | null;
  page: number | null;
  locator: string | null;
  cell: string | null;
  perimeter: string | null;
  note: string | null;
  source: LeggiSource;
};
export type LeggiIndicator = {
  id: string;
  op: "ratio" | "difference";
  label: string;
  unit: string;
  value: number;
  inputs: [string, string];
  caveat: string;
  note: string | null;
};
export type LeggiChartPoint = { value: number; fact: string };
export type LeggiChartBar = LeggiChartPoint & { label: string; role: "previsto" | "osservato" };
export type LeggiChart = {
  id: string;
  title: string;
  caveat: string;
  note: string | null;
  unit: string;
} & (
  | { type: "years"; series: { name: string; role: "previsto" | "osservato"; points: (LeggiChartPoint & { year: number })[] }[] }
  | { type: "bars"; bars: LeggiChartBar[]; total: LeggiChartBar | null }
);
export type LeggiVote = { chamber: string; date: string; act: string; favour: number | null; against: number | null; abstained: number | null; url: string; note: string | null };
export type LeggiMeasure = {
  id: string;
  name: string;
  theme: string | null;
  summary: string | null;
  law: { act: string; normattivaUrl: string | null; conversion?: string | null; government?: string | null; status: LawStatus; statusAsOf: string; statusNote: string };
  facts: LeggiFact[];
  indicators: LeggiIndicator[];
  charts: LeggiChart[];
  rejected: { claim: string; source: string; why: string }[];
  gaps: string[];
  votes: LeggiVote[];
  sources: (LeggiSource & { id: string })[];
};
export type LeggiSnapshot = { schemaVersion: 1; version: string; observedAt: string; method: string | null; measures: LeggiMeasure[] };

const KINDS = new Set<FactKind>(["costo-previsto", "costo-aggiornato", "costo-osservato", "platea", "distribuzione", "valutazione", "stato", "voto"]);
const STATUSES = new Set<LawStatus>(["in-vigore", "modificata", "in-esaurimento", "scaduta", "abrogata", "sostituita"]);

export const STATUS_LABEL: Record<LawStatus, string> = {
  "in-vigore": "In vigore",
  modificata: "In vigore, modificata",
  "in-esaurimento": "In esaurimento",
  scaduta: "Scaduta",
  abrogata: "Abrogata",
  sostituita: "Sostituita",
};

export const KIND_LABEL: Record<FactKind, string> = {
  "costo-previsto": "Costo previsto",
  "costo-aggiornato": "Costo aggiornato",
  "costo-osservato": "Costo osservato",
  platea: "Platea",
  distribuzione: "Chi guadagna e chi perde",
  valutazione: "Risultati valutati",
  stato: "Stato",
  voto: "Voto",
};

/** The five questions of issue #945, in the order the page answers them. */
export const DIMENSIONS: { id: "costo-previsto" | "costo-osservato" | "distribuzione" | "valutazione" | "stato"; label: string; kinds: FactKind[] }[] = [
  { id: "costo-previsto", label: "Costo previsto", kinds: ["costo-previsto", "costo-aggiornato"] },
  { id: "costo-osservato", label: "Costo osservato", kinds: ["costo-osservato"] },
  { id: "distribuzione", label: "Chi guadagna e chi perde", kinds: ["distribuzione"] },
  { id: "valutazione", label: "Risultati valutati", kinds: ["valutazione"] },
  { id: "stato", label: "Stato della norma", kinds: ["stato"] },
];

function fail(message: string): never {
  throw new Error(`Snapshot leggi non valido: ${message}`);
}
function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${path} non è un oggetto`);
  return value as Record<string, unknown>;
}
function list(value: unknown, path: string, nonEmpty = false): unknown[] {
  if (!Array.isArray(value) || (nonEmpty && value.length === 0)) fail(`${path} non è un elenco${nonEmpty ? " non vuoto" : ""}`);
  return value;
}
function text(value: unknown, path: string): string {
  if (typeof value !== "string" || value.trim() === "") fail(`${path} non è un testo`);
  return value;
}
function optionalText(value: unknown, path: string): string | null {
  return value === null || value === undefined ? null : text(value, path);
}
function https(value: unknown, path: string): string {
  const url = text(value, path);
  if (!url.startsWith("https://")) fail(`${path} non è un indirizzo https`);
  return url;
}
function finite(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${path} non è un numero finito`);
  return value;
}
function nullableCount(value: unknown, path: string): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) fail(`${path} non è un conteggio`);
  return value;
}

const SCALE: Record<string, number> = { miliardi: 1e9, miliardo: 1e9, mld: 1e9, milioni: 1e6, milione: 1e6, mln: 1e6, migliaia: 1e3, mila: 1e3 };

/** "milioni di euro" -> [1e6, "euro"]: the same rule as unit_scale() in scripts/etl/leggi.py. */
export function unitScale(unit: string | null): [number, string | null] {
  const match = unit?.trim().match(/^(miliardi|miliardo|milioni|milione|migliaia|mila|mld|mln)\s+(?:di\s+)?(.+)$/u);
  return match ? [SCALE[match[1]], match[2]] : [1, unit];
}

function parseSource(value: unknown, path: string): LeggiSource {
  const row = record(value, path);
  const sha = text(row.sha256, `${path}.sha256`);
  if (!/^[0-9a-f]{64}$/u.test(sha)) fail(`${path}.sha256 non valido`);
  return {
    url: https(row.url, `${path}.url`),
    owner: text(row.owner, `${path}.owner`),
    title: text(row.title, `${path}.title`),
    date: optionalText(row.date, `${path}.date`),
    license: optionalText(row.license, `${path}.license`),
    sha256: sha,
  };
}

function parseFact(value: unknown, path: string): LeggiFact {
  const row = record(value, path);
  const id = text(row.id, `${path}.id`);
  const where = `${path} (${id})`;
  if (!KINDS.has(row.kind as FactKind)) fail(`${where}: tipo ${String(row.kind)} non ammesso`);
  const page = row.page === null || row.page === undefined ? null : finite(row.page, `${where}.page`);
  const amount = row.value === null ? null : finite(row.value, `${where}.value`);
  const cell = optionalText(row.cell, `${where}.cell`);
  const quote = row.quote === null && cell ? null : text(row.quote, `${where}.quote`);
  return {
    id,
    kind: row.kind as FactKind,
    label: text(row.label, `${where}.label`),
    period: text(row.period, `${where}.period`),
    value: amount,
    unit: amount === null ? optionalText(row.unit, `${where}.unit`) : text(row.unit, `${where}.unit`),
    valueText: text(row.valueText, `${where}.valueText`),
    quote,
    page,
    locator: optionalText(row.locator, `${where}.locator`),
    cell,
    perimeter: optionalText(row.perimeter, `${where}.perimeter`),
    note: optionalText(row.note, `${where}.note`),
    source: parseSource(row.source, `${where}.source`),
  };
}

function parseIndicator(value: unknown, path: string, facts: Map<string, LeggiFact>): LeggiIndicator {
  const row = record(value, path);
  const id = text(row.id, `${path}.id`);
  const where = `${path} (${id})`;
  const op = row.op;
  if (op !== "ratio" && op !== "difference") fail(`${where}: operazione non ammessa`);
  const inputs = list(row.inputs, `${where}.inputs`).map((ref, i) => text(ref, `${where}.inputs[${i}]`));
  if (inputs.length !== 2) fail(`${where}: servono due fatti`);
  const [a, b] = inputs.map((ref) => {
    const found = facts.get(ref);
    if (!found || found.value === null) fail(`${where}: fatto ${ref} assente o senza valore`);
    return found.value * unitScale(found.unit)[0];
  });
  const stored = finite(row.value, `${where}.value`);
  if (op === "ratio" && b === 0) fail(`${where}: denominatore nullo`);
  const expected = op === "ratio" ? a / b : a - b;
  if (Math.abs(expected - stored) > Math.max(1e-9, Math.abs(expected) * 1e-9)) fail(`${where}: valore ${stored} diverso da ${expected}`);
  return {
    id,
    op,
    label: text(row.label, `${where}.label`),
    unit: text(row.unit, `${where}.unit`),
    value: stored,
    inputs: [inputs[0], inputs[1]],
    caveat: text(row.caveat, `${where}.caveat`),
    note: optionalText(row.note, `${where}.note`),
  };
}

const ROLE_KINDS: Record<"previsto" | "osservato", FactKind[]> = { previsto: ["costo-previsto", "costo-aggiornato"], osservato: ["costo-osservato"] };

/** Every point must be the fact it names, scaled to the base unit: a chart never carries a number of its own. */
function parseChart(value: unknown, path: string, facts: Map<string, LeggiFact>): LeggiChart {
  const row = record(value, path);
  const id = text(row.id, `${path}.id`);
  const where = `${path} (${id})`;
  const unit = text(row.unit, `${where}.unit`);
  const point = (raw: unknown, p: string, kinds?: FactKind[]): LeggiChartPoint => {
    const item = record(raw, p);
    const ref = text(item.fact, `${p}.fact`);
    const found = facts.get(ref);
    if (!found || found.value === null) fail(`${p}: fatto ${ref} assente o senza valore`);
    if (kinds && !kinds.includes(found.kind)) fail(`${p}: ${ref} (${found.kind}) fuori dalla serie`);
    const [factor, base] = unitScale(found.unit);
    if (base !== unit) fail(`${p}: ${ref} in ${base}, il grafico è in ${unit}`);
    const stored = finite(item.value, `${p}.value`);
    const expected = found.value * factor;
    if (Math.abs(expected - stored) > Math.max(1e-6, Math.abs(expected) * 1e-9)) fail(`${p}: ${ref} vale ${expected}, non ${stored}`);
    return { value: stored, fact: ref };
  };
  const base = { id, title: text(row.title, `${where}.title`), caveat: text(row.caveat, `${where}.caveat`), note: optionalText(row.note, `${where}.note`), unit };
  if (row.type === "years") {
    const series = list(row.series, `${where}.series`, true).map((raw, i) => {
      const s = record(raw, `${where}.series[${i}]`);
      if (s.role !== "previsto" && s.role !== "osservato") fail(`${where}.series[${i}]: ruolo non ammesso`);
      const role: "previsto" | "osservato" = s.role;
      const years = new Set<number>();
      const points = list(s.points, `${where}.series[${i}].points`, true).map((pt, j) => {
        const p = `${where}.series[${i}].points[${j}]`;
        const year = finite(record(pt, p).year, `${p}.year`);
        if (!Number.isInteger(year) || years.has(year)) fail(`${p}: anno ${year} non valido o ripetuto`);
        years.add(year);
        return { year, ...point(pt, p, ROLE_KINDS[role]) };
      });
      return { name: text(s.name, `${where}.series[${i}].name`), role, points };
    });
    return { ...base, type: "years", series };
  }
  if (row.type === "bars") {
    // The role (forecast or observed) must follow from the kind of the fact, as in role_of() of the ETL.
    const bar = (raw: unknown, p: string): LeggiChartBar => {
      const item = record(raw, p);
      const pt = point(item, p);
      const expected = ROLE_KINDS.previsto.includes(facts.get(pt.fact)!.kind) ? "previsto" : "osservato";
      if (item.role !== expected) fail(`${p}: ruolo ${String(item.role)} diverso da ${expected}`);
      return { label: text(item.label, `${p}.label`), ...pt, role: expected };
    };
    const bars = list(row.bars, `${where}.bars`, true).map((raw, i) => bar(raw, `${where}.bars[${i}]`));
    let total: LeggiChartBar | null = null;
    if (row.total != null) {
      total = bar(row.total, `${where}.total`);
      const sum = bars.reduce((acc, b) => acc + b.value, 0);
      // Same tolerance as the ETL: half of the last decimal the source writes (0,05 of its unit).
      const factor = unitScale(facts.get(total.fact)?.unit ?? null)[0];
      if (Math.abs(sum - total.value) > 0.05 * factor + 1e-6) fail(`${where}: le componenti non tornano col totale ${total.fact}`);
    }
    return { ...base, type: "bars", bars, total };
  }
  return fail(`${where}: tipo di grafico non ammesso`);
}

function parseMeasure(value: unknown, path: string): LeggiMeasure {
  const row = record(value, path);
  const id = text(row.id, `${path}.id`);
  const where = `${path} (${id})`;
  const law = record(row.law, `${where}.law`);
  if (!STATUSES.has(law.status as LawStatus)) fail(`${where}: stato normativo non ammesso`);
  const facts = list(row.facts, `${where}.facts`, true).map((f, i) => parseFact(f, `${where}.facts[${i}]`));
  const byId = new Map<string, LeggiFact>();
  for (const f of facts) {
    if (byId.has(f.id)) fail(`${where}: fatto ${f.id} duplicato`);
    byId.set(f.id, f);
  }
  return {
    id,
    name: text(row.name, `${where}.name`),
    theme: optionalText(row.theme, `${where}.theme`),
    summary: optionalText(row.summary, `${where}.summary`),
    law: {
      act: text(law.act, `${where}.law.act`),
      normattivaUrl: law.normattivaUrl ? https(law.normattivaUrl, `${where}.law.normattivaUrl`) : null,
      conversion: optionalText(law.conversion, `${where}.law.conversion`),
      government: optionalText(law.government, `${where}.law.government`),
      status: law.status as LawStatus,
      statusAsOf: text(law.statusAsOf, `${where}.law.statusAsOf`),
      statusNote: text(law.statusNote, `${where}.law.statusNote`),
    },
    facts,
    indicators: list(row.indicators ?? [], `${where}.indicators`).map((ind, i) => parseIndicator(ind, `${where}.indicators[${i}]`, byId)),
    charts: list(row.charts ?? [], `${where}.charts`).map((c, i) => parseChart(c, `${where}.charts[${i}]`, byId)),
    rejected: list(row.rejected ?? [], `${where}.rejected`).map((r, i) => {
      const item = record(r, `${where}.rejected[${i}]`);
      return { claim: text(item.claim, `${where}.rejected[${i}].claim`), source: text(item.source, `${where}.rejected[${i}].source`), why: text(item.why, `${where}.rejected[${i}].why`) };
    }),
    gaps: list(row.gaps ?? [], `${where}.gaps`).map((g, i) => text(g, `${where}.gaps[${i}]`)),
    votes: list(row.votes ?? [], `${where}.votes`).map((v, i) => {
      const vote = record(v, `${where}.votes[${i}]`);
      const p = `${where}.votes[${i}]`;
      return {
        chamber: text(vote.chamber, `${p}.chamber`),
        date: text(vote.date, `${p}.date`),
        act: text(vote.act, `${p}.act`),
        favour: nullableCount(vote.favour, `${p}.favour`),
        against: nullableCount(vote.against, `${p}.against`),
        abstained: nullableCount(vote.abstained, `${p}.abstained`),
        url: https(vote.url, `${p}.url`),
        note: optionalText(vote.note, `${p}.note`),
      };
    }),
    sources: list(row.sources, `${where}.sources`, true).map((s, i) => ({ id: text(record(s, `${where}.sources[${i}]`).id, `${where}.sources[${i}].id`), ...parseSource(s, `${where}.sources[${i}]`) })),
  };
}

export function assertLeggiSnapshot(value: unknown): LeggiSnapshot {
  const root = record(value, "snapshot");
  if (root.schemaVersion !== 1) fail("schemaVersion diverso da 1");
  const measures = list(root.measures, "measures", true).map((m, i) => parseMeasure(m, `measures[${i}]`));
  if (new Set(measures.map((m) => m.id)).size !== measures.length) fail("misura duplicata");
  return {
    schemaVersion: 1,
    version: text(root.version, "version"),
    observedAt: text(root.observedAt, "observedAt"),
    method: optionalText(root.method, "method"),
    measures,
  };
}

export type CoverageRow = { id: (typeof DIMENSIONS)[number]["id"]; label: string; status: "presente" | "non-valutato"; facts: number };

/** Per dimension: is there at least one official figure, or is it not evaluated? Never a score. */
export function coverage(measure: LeggiMeasure): CoverageRow[] {
  return DIMENSIONS.map((d) => {
    const facts = measure.facts.filter((f) => d.kinds.includes(f.kind)).length;
    // The legal status is always stated by the spec, even without a separate quoted fact.
    const present = d.id === "stato" ? true : facts > 0;
    return { id: d.id, label: d.label, status: present ? "presente" : "non-valutato", facts };
  });
}

export type ChartScale = "mld" | "mln" | "unit";

/** One scale for every value of a chart: billions only if two decimals keep every digit the sources wrote. */
export function chartScale(values: number[], unit: string): ChartScale {
  if (unit !== "euro") return "unit";
  const nonZero = values.filter((v) => v !== 0).map(Math.abs);
  if (nonZero.length && nonZero.every((v) => v >= 1e9 && Math.abs(Math.round(v / 1e7) - v / 1e7) < 1e-6)) return "mld";
  return nonZero.length && nonZero.every((v) => v >= 1e6) ? "mln" : "unit";
}

/** Amount for chart labels, tooltips and tables: short, but never fewer digits than the source wrote. */
export function chartAmount(value: number, unit: string, scale: ChartScale = chartScale([value], unit)): string {
  const format = (n: number) => n.toLocaleString("it-IT", { maximumFractionDigits: 2, useGrouping: "always" });
  if (unit !== "euro") return `${format(value)} ${unit}`;
  if (scale === "mld") return `${format(value / 1e9)} mld €`;
  if (scale === "mln") return `${format(value / 1e6)} mln €`;
  return `${format(value)} €`;
}
