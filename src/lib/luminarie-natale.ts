import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";

// Classifica della spesa dei Comuni per luminarie e addobbi di Natale, dagli
// affidamenti ANAC. Il file è prodotto da scripts/etl/luminarie_natale.py.
// Il lettore rifà i conti in centesimi e si blocca se qualcosa non torna:
// meglio una pagina senza numeri che una classifica sbagliata.

export class LuminarieContractError extends Error {}

export type ContractStatus = "incluso" | "sospeso";
export type LuminarieContract = {
  cig: string;
  published: string;
  object: string;
  amount: string;
  amountCents: number;
  amountKind: "aggiudicato" | "base" | "determina";
  procedure: string;
  season: string;
  status: ContractStatus;
  note?: string;
  // Solo con amountKind "determina": importo ANAC sostituito e link all'atto che giustifica la cifra.
  act?: string;
  anacAmountCents?: number;
};
type ComuneBase = { istat: string; name: string; regionCode: string; population: number; populationYear: number; contracts: LuminarieContract[] };
export type RankedComune = ComuneBase & { group: "grandi" | "piccoli"; rank: number; total: string; totalCents: number; perCapita: string; perCapitaCents: number };
export type SuspendedComune = ComuneBase;
export type Luminarie = {
  season: string;
  minPopulation: number;
  cigDetailUrl: string;
  awardsLastModified: string;
  comuniWithoutTaxCode: string[];
  totals: {
    candidateContracts: number;
    includedContracts: number;
    excludedContracts: number;
    suspendedContracts: number;
    includedAmountCents: number;
    rankedComuni: number;
    exclusionReasons: Record<string, number>;
  };
  comuni: RankedComune[];
  suspended: SuspendedComune[];
};

const CIG = /^[A-Z0-9]{10}$/;
const MONEY = /^\d+(\.\d{1,2})?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function fail(message: string): never {
  throw new LuminarieContractError(message);
}
function cents(value: unknown, where: string): number {
  if (typeof value !== "string" || !MONEY.test(value)) fail(`importo non valido in ${where}: ${String(value)}`);
  const [units, decimals = ""] = value.split(".");
  return Number(units) * 100 + Number(decimals.padEnd(2, "0"));
}
function int(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) fail(`intero non valido in ${where}`);
  return value;
}
function text(value: unknown, where: string): string {
  if (typeof value !== "string" || !value.trim()) fail(`testo mancante in ${where}`);
  return value;
}
// Arrotondamento al centesimo con metà verso l'alto, come l'ETL (ROUND_HALF_UP).
function perCapitaCents(totalCents: number, population: number): number {
  return Math.floor((2 * totalCents + population) / (2 * population));
}

function parseContract(input: Record<string, unknown>, where: string, seen: Set<string>): LuminarieContract {
  const cig = text(input.cig, where);
  if (!CIG.test(cig)) fail(`CIG non valido in ${where}: ${cig}`);
  if (seen.has(cig)) fail(`CIG ripetuto: ${cig}`);
  seen.add(cig);
  const published = text(input.published, `${cig}.published`);
  if (!DATE.test(published)) fail(`data non valida per ${cig}`);
  const amountKind = input.amountKind;
  if (amountKind !== "aggiudicato" && amountKind !== "base" && amountKind !== "determina") fail(`tipo di importo non valido per ${cig}`);
  const status = input.status;
  if (status !== "incluso" && status !== "sospeso") fail(`stato non valido per ${cig}`);
  const amountCents = cents(input.amount, cig);
  if (amountCents <= 0) fail(`importo nullo per ${cig}`);
  const note = input.note === undefined ? undefined : text(input.note, `${cig}.note`);
  let fromAct = {};
  if (amountKind === "determina") {
    const act = text(input.act, `${cig}.act`);
    if (!/^https:\/\/\S+$/.test(act)) fail(`link all'atto non valido per ${cig}`);
    const anacAmountCents = cents(input.anacAmount, `${cig}.anacAmount`);
    if (anacAmountCents <= amountCents) fail(`importo da determina non inferiore a quello ANAC per ${cig}`);
    if (!note) fail(`importo da determina senza motivo per ${cig}`);
    fromAct = { act, anacAmountCents };
  } else if (input.act !== undefined || input.anacAmount !== undefined) {
    fail(`link all'atto senza importo da determina per ${cig}`);
  }
  return {
    cig, published, object: text(input.object, `${cig}.object`), amount: input.amount as string, amountCents, amountKind,
    procedure: typeof input.procedure === "string" ? input.procedure : "", season: text(input.season, `${cig}.season`), status,
    ...(note ? { note } : {}),
    ...fromAct,
  };
}

function parseBase(input: Record<string, unknown>, where: string, seen: Set<string>): ComuneBase {
  if (!Array.isArray(input.contracts) || input.contracts.length === 0) fail(`nessun contratto per ${where}`);
  const population = int(input.population, `${where}.population`);
  if (population === 0) fail(`popolazione nulla per ${where}`);
  return {
    istat: text(input.istat, `${where}.istat`), name: text(input.name, `${where}.name`), regionCode: text(input.regionCode, `${where}.regionCode`),
    population, populationYear: int(input.populationYear, `${where}.populationYear`),
    contracts: (input.contracts as Record<string, unknown>[]).map((c, i) => parseContract(c, `${where}.contracts[${i}]`, seen)),
  };
}

export function parseLuminarie(input: unknown): Luminarie {
  const data = input as Record<string, unknown>;
  if (data?.schemaVersion !== 1 || data.datasetId !== "luminarie-natale-2025") fail("schema non riconosciuto");
  const minPopulation = int(data.minPopulation, "minPopulation");
  const sources = data.sources as Record<string, unknown> & { awards: Record<string, unknown>; population: Record<string, unknown> };
  const seen = new Set<string>();
  const istats = new Set<string>();

  const comuni = (data.comuni as Record<string, unknown>[]).map((c, i): RankedComune => {
    const base = parseBase(c, `comuni[${i}]`, seen);
    if (istats.has(base.istat)) fail(`Comune ripetuto: ${base.name}`);
    istats.add(base.istat);
    if (base.contracts.some((k) => k.status !== "incluso")) fail(`contratto non incluso nella classifica di ${base.name}`);
    const totalCents = cents(c.total, `${base.name}.total`);
    if (totalCents !== base.contracts.reduce((s, k) => s + k.amountCents, 0)) fail(`il totale di ${base.name} non torna`);
    const pc = cents(c.perCapita, `${base.name}.perCapita`);
    if (pc !== perCapitaCents(totalCents, base.population)) fail(`la spesa per abitante di ${base.name} non torna`);
    const group = base.population >= minPopulation ? "grandi" : "piccoli";
    if (c.group !== group) fail(`gruppo errato per ${base.name}`);
    return { ...base, group, rank: int(c.rank, `${base.name}.rank`), total: c.total as string, totalCents, perCapita: c.perCapita as string, perCapitaCents: pc };
  });

  for (const group of ["grandi", "piccoli"] as const) {
    const list = comuni.filter((c) => c.group === group);
    list.forEach((c, i) => {
      if (c.rank !== i + 1) fail(`posizione errata per ${c.name}`);
      if (i > 0 && list[i - 1].perCapitaCents < c.perCapitaCents) fail(`classifica non ordinata a ${c.name}`);
    });
  }

  const suspended = (data.suspended as Record<string, unknown>[]).map((c, i) => {
    const base = parseBase(c, `suspended[${i}]`, seen);
    if (istats.has(base.istat)) fail(`Comune sospeso presente anche in classifica: ${base.name}`);
    istats.add(base.istat);
    if (!base.contracts.some((k) => k.status === "sospeso" && k.note)) fail(`sospensione senza motivo per ${base.name}`);
    return base;
  });

  const t = data.totals as Record<string, unknown>;
  const ranked = comuni.flatMap((c) => c.contracts);
  const totals = {
    candidateContracts: int(t.candidateContracts, "totals.candidateContracts"),
    includedContracts: int(t.includedContracts, "totals.includedContracts"),
    excludedContracts: int(t.excludedContracts, "totals.excludedContracts"),
    suspendedContracts: int(t.suspendedContracts, "totals.suspendedContracts"),
    includedAmountCents: cents(t.includedAmount, "totals.includedAmount"),
    rankedComuni: int(t.rankedComuni, "totals.rankedComuni"),
    exclusionReasons: t.exclusionReasons as Record<string, number>,
  };
  if (totals.includedContracts !== ranked.length) fail("il numero di contratti inclusi non torna");
  if (totals.includedAmountCents !== ranked.reduce((s, k) => s + k.amountCents, 0)) fail("l'importo totale non torna");
  if (totals.rankedComuni !== comuni.length) fail("il numero di Comuni non torna");
  const suspendedCount = suspended.flatMap((c) => c.contracts).filter((k) => k.status === "sospeso").length;
  if (totals.suspendedContracts !== suspendedCount) fail("il numero di contratti sospesi non torna");
  const reasonSum = Object.values(totals.exclusionReasons).reduce((s, n) => s + int(n, "exclusionReasons"), 0);
  if (reasonSum < totals.excludedContracts) fail("motivi di esclusione mancanti");
  const inSuspendedComuni = suspended.flatMap((c) => c.contracts).length;
  if (totals.candidateContracts !== totals.includedContracts + totals.excludedContracts + inSuspendedComuni) fail("i contratti candidati non tornano");

  return {
    season: text(data.season, "season"),
    minPopulation,
    cigDetailUrl: text(sources.cigDetailUrl, "sources.cigDetailUrl"),
    awardsLastModified: text(sources.awards.sourceLastModified, "sources.awards.sourceLastModified"),
    comuniWithoutTaxCode: (sources.population.comuniWithoutTaxCode as string[]) ?? [],
    totals,
    comuni,
    suspended,
  };
}

export const luminarie: Luminarie = parseLuminarie(
  readJsonSnapshot(join(process.cwd(), "src/content/studies/luminarie-natale-2025.json"), 4 * 1024 * 1024),
);

export function rankingOf(data: Luminarie, group: "grandi" | "piccoli"): RankedComune[] {
  return data.comuni.filter((c) => c.group === group);
}

export function cigUrl(data: Luminarie, cig: string): string {
  return `${data.cigDetailUrl}${encodeURIComponent(cig)}`;
}
