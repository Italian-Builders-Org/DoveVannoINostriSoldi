/**
 * Contract of scripts/etl/bilancio_stato.py (issues #759 and #773). Amounts in
 * millions of euro. Accertato, incassato and previsioni are separate measures
 * and are never added together; the 2025 missions keep the 2025 budget
 * structure and stay outside the 2015-2024 reclassified series.
 *
 * Pure types and helpers, safe for Client Components: the validated file is
 * loaded on the server by bilancio-stato-data.ts and pages pass only the slice
 * a chart needs.
 */
export type RevenueTotal = { year: number; accertato: number; incassato: number; previsioni: number };
export type TaxSeries = { id: string; name: string; label: string; from: number; values: { year: number; accertato: number; incassato: number }[] };
export type CompositionItem = { code: string; label: string; accertato: number; incassato: number };
export type MissionValue = { year: number; stanziamenti: number; impegni: number; pagamenti: number };
export type Mission = {
  code: string;
  label: string;
  values: MissionValue[];
  y2025: { label: string; stanziamenti: number; impegni: number; pagamenti: number; residui: number };
};
export type SpendingMeasure = "stanziamenti" | "impegni" | "pagamenti";
export type BilancioSource = { id: string; label: string; owner: string; url: string; license: string };
export type BilancioStato = {
  version: string;
  observedAt: string;
  unit: "milioni di euro";
  entrate: {
    sourceId: string;
    checkSourceIds: string[];
    firstYear: number;
    lastYear: number;
    classificationBreak: number;
    totals: RevenueTotal[];
    taxes: TaxSeries[];
    composition: { year: number; items: CompositionItem[] }[];
  };
  /** Article 3 of the draft law of the Rendiconto 2025: competence revenue and spending by title. */
  competenza2025: {
    sourceId: string;
    entrate: { id: "tributarie" | "extraTributarie" | "alienazioni" | "prestiti"; label: string; value: number }[];
    spese: { id: "correnti" | "capitale" | "rimborsoPassivita"; label: string; value: number }[];
  };
  spesa: {
    sourceId: string;
    y2025SourceId: string;
    reclassifiedYears: number[];
    totals: MissionValue[];
    series: {
      sourceId: string;
      unit: "miliardi di euro";
      years: number[];
      complessiva: Record<"stanziamenti" | "impegni" | "pagamentiCompetenza" | "pagamentiResidui", number[]>;
      primaria: Record<"stanziamenti" | "impegni" | "pagamentiCompetenza" | "pagamentiResidui", number[]>;
    };
    missions: Mission[];
  };
  checks: string[];
  sources: BilancioSource[];
};

export const DEBT_MISSION = "034";
const MEASURES: SpendingMeasure[] = ["stanziamenti", "impegni", "pagamenti"];

function fail(message: string): never {
  throw new Error(`Dati del bilancio dello Stato non validi: ${message}`);
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const same = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
const positive = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0;

export function assertBilancioStato(value: unknown): BilancioStato {
  const data = value as BilancioStato;
  if (!data || typeof data !== "object" || data.unit !== "milioni di euro" || !data.entrate || !data.spesa) fail("schema inatteso");
  const sources = new Set((data.sources ?? []).map((s) => s.id));
  if (data.sources.some((s) => !s.url.startsWith("https://") || !s.license || !s.label)) fail("fonte incompleta");
  const { entrate, spesa, competenza2025: law } = data;
  if (!law || law.entrate?.length !== 4 || law.spese?.length !== 3 || [...law.entrate, ...law.spese].some((i) => !positive(i.value))) fail("competenza 2025 incompleta");
  for (const id of [entrate.sourceId, ...entrate.checkSourceIds, spesa.sourceId, spesa.y2025SourceId, spesa.series.sourceId, law.sourceId]) {
    if (!sources.has(id)) fail(`fonte ${id} non dichiarata`);
  }
  if (!same(entrate.totals.map((t) => t.year), range(entrate.firstYear, entrate.lastYear))) fail("entrate: anni mancanti");
  if (entrate.totals.some((t) => !positive(t.accertato) || !positive(t.incassato) || !positive(t.previsioni))) fail("entrate: importo non positivo");
  if (entrate.classificationBreak !== 2023) fail("entrate: la riclassificazione delle tipologie è del 2023");
  for (const tax of entrate.taxes) {
    if (!same(tax.values.map((v) => v.year), range(tax.from, entrate.lastYear))) fail(`${tax.name}: anni mancanti`);
    if (tax.values.some((v) => !positive(v.accertato) || !positive(v.incassato))) fail(`${tax.name}: importo non positivo`);
  }
  if (spesa.missions.length !== 34 || spesa.missions.some((m, i) => m.code !== String(i + 1).padStart(3, "0"))) fail("spesa: servono le 34 missioni");
  for (const mission of spesa.missions) {
    if (!same(mission.values.map((v) => v.year), spesa.reclassifiedYears)) fail(`missione ${mission.code}: anni fuori serie`);
    if (!mission.y2025 || mission.values.some((v) => MEASURES.some((m) => !(v[m] >= 0)))) fail(`missione ${mission.code}: importi`);
  }
  return data;
}

/** Value of a mission in a year of the reclassified series (2015, 2022-2024); null outside it. */
export function missionValue(mission: Mission, year: number, measure: SpendingMeasure): number | null {
  return mission.values.find((v) => v.year === year)?.[measure] ?? null;
}

export type RankedMission = { code: string; label: string; value: number; share: number };

export function missionRanking(missions: Mission[], year: number, measure: SpendingMeasure, withoutDebt: boolean): RankedMission[] {
  const rows = missions
    .filter((m) => !withoutDebt || m.code !== DEBT_MISSION)
    .map((m) => ({ code: m.code, label: m.label, value: missionValue(m, year, measure) ?? 0 }));
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return rows.map((row) => ({ ...row, share: total > 0 ? (row.value / total) * 100 : 0 })).sort((a, b) => b.value - a.value || a.code.localeCompare(b.code));
}

const ACCENTS: Record<string, string> = { a: "à", e: "è", i: "ì", o: "ò", u: "ù" };

/** The source writes accents as an apostrophe ("societa'"); an elision ("dell'ambiente") is left alone. */
export function readable(label: string): string {
  return label.replace(/([aeiou])'(?=\s|,|$)/gu, (_, vowel: string) => ACCENTS[vowel]);
}
