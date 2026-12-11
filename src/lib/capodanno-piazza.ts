import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";

// Spesa dei Comuni per la notte di Capodanno 2025/2026, dagli affidamenti ANAC.
// Il file è prodotto da scripts/etl/capodanno_piazza.py, che calcola anche
// regioni, confronto con la Sardegna e scomposizioni. Qui non si ricalcola
// niente per la pagina: si rifanno i conti in centesimi solo per controllarli
// e ci si blocca se qualcosa non torna.

export class CapodannoContractError extends Error {}

export type Awardee = { name: string } | { name: null; naturalPerson: true };
export type Check = { outcome: "riscontrato" | "non verificabile"; note: string; links?: string[] };
export type CapodannoContract = {
  cig: string;
  published: string;
  object: string;
  amount: string;
  amountCents: number;
  amountKind: "aggiudicato" | "base";
  procedure: string;
  season: string;
  status: "incluso" | "sospeso";
  mix: "solo" | "misto";
  components: string[];
  awardees: Awardee[];
  note?: string;
  links?: string[];
  check?: Check;
};
type ComuneBase = { istat: string; name: string; regionCode: string; population: number; populationYear: number; contracts: CapodannoContract[] };
export type RankedComune = ComuneBase & { group: "grandi" | "piccoli"; rank: number; total: string; totalCents: number; perCapita: string; perCapitaCents: number };
export type SuspendedComune = ComuneBase;
export type Region = {
  regionCode: string;
  comuni: number;
  population: number;
  comuniWithContracts: number;
  contracts: number;
  totalCents: number;
  perCapitaMilli: number;
};
export type Area = { comuni: number; comuniWithContracts: number; sharePercent: string; population: number; totalCents: number; perCapitaMilli: number };
export type Slice = { contracts: number; amountCents: number };
export const COMPONENT_KEYS = ["artista", "palco_service", "sicurezza", "siae", "pirotecnico", "pulizia", "promozione", "generico"] as const;
export type ComponentKey = (typeof COMPONENT_KEYS)[number];

export type Capodanno = {
  season: string;
  publishedFrom: string;
  publishedTo: string;
  missingMonths: string[];
  minPopulation: number;
  cigDetailUrl: string;
  awardsLastModified: string;
  overridesPath: string;
  luminarieContracts: number;
  comuniWithoutTaxCode: string[];
  totals: {
    candidateContracts: number;
    includedContracts: number;
    excludedContracts: number;
    suspendedContracts: number;
    includedAmountCents: number;
    rankedComuni: number;
    withAwardee: number;
    exclusionReasons: Record<string, number>;
    mix: Record<"solo" | "misto", Slice>;
    components: Record<ComponentKey, Slice>;
    procedures: Record<"diretto" | "negoziata" | "altre", Slice>;
    months: Record<string, number>;
  };
  regions: Region[];
  comparison: { regionCode: string; region: Area; rest: Area };
  outOfScopeBuyers: { buyer: string; contracts: number; amountCents: number }[];
  comuni: RankedComune[];
  suspended: SuspendedComune[];
};

const CIG = /^[A-Z0-9]{10}$/;
const MONEY = /^\d+(\.\d{1,2})?$/;
const MILLI = /^\d+\.\d{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const URL = /^https:\/\/\S+$/;

function fail(message: string): never {
  throw new CapodannoContractError(message);
}
function record(value: unknown, where: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`oggetto mancante in ${where}`);
  return value as Record<string, unknown>;
}
function list(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) fail(`elenco mancante in ${where}`);
  return value;
}
function cents(value: unknown, where: string): number {
  if (typeof value !== "string" || !MONEY.test(value)) fail(`importo non valido in ${where}: ${String(value)}`);
  const [units, decimals = ""] = value.split(".");
  return Number(units) * 100 + Number(decimals.padEnd(2, "0"));
}
function milli(value: unknown, where: string): number {
  if (typeof value !== "string" || !MILLI.test(value)) fail(`valore per abitante non valido in ${where}: ${String(value)}`);
  return Number(value.replace(".", ""));
}
function int(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) fail(`intero non valido in ${where}`);
  return value;
}
function text(value: unknown, where: string): string {
  if (typeof value !== "string" || !value.trim()) fail(`testo mancante in ${where}`);
  return value;
}
function links(value: unknown, where: string): string[] {
  const items = list(value, where);
  if (items.length === 0 || !items.every((u) => typeof u === "string" && URL.test(u))) fail(`link non validi in ${where}`);
  return items as string[];
}
// Arrotondamento a metà verso l'alto, come l'ETL (ROUND_HALF_UP): centesimi per i Comuni, millesimi di euro per le regioni.
function perCapitaCents(totalCents: number, population: number): number {
  return Math.floor((2 * totalCents + population) / (2 * population));
}
function perCapitaMilli(totalCents: number, population: number): number {
  return Math.floor((20 * totalCents + population) / (2 * population));
}
function sum<T>(items: T[], pick: (item: T) => number): number {
  return items.reduce((s, item) => s + pick(item), 0);
}

function parseAwardees(value: unknown, where: string): Awardee[] {
  return list(value, where).map((item, i) => {
    const a = record(item, `${where}[${i}]`);
    if (a.name === null) {
      if (a.naturalPerson !== true) fail(`aggiudicatario senza nome non marcato in ${where}`);
      return { name: null, naturalPerson: true };
    }
    // Le persone fisiche non vanno mai nominate: un nome accanto a naturalPerson è un errore dell'ETL.
    if (a.naturalPerson !== undefined) fail(`persona fisica con nome in ${where}`);
    return { name: text(a.name, `${where}[${i}].name`) };
  });
}

function parseContract(input: unknown, where: string, seen: Set<string>): CapodannoContract {
  const c = record(input, where);
  const cig = text(c.cig, where);
  if (!CIG.test(cig)) fail(`CIG non valido in ${where}: ${cig}`);
  if (seen.has(cig)) fail(`CIG ripetuto: ${cig}`);
  seen.add(cig);
  const published = text(c.published, `${cig}.published`);
  if (!DATE.test(published)) fail(`data non valida per ${cig}`);
  if (c.amountKind !== "aggiudicato" && c.amountKind !== "base") fail(`tipo di importo non valido per ${cig}`);
  if (c.status !== "incluso" && c.status !== "sospeso") fail(`stato non valido per ${cig}`);
  if (c.mix !== "solo" && c.mix !== "misto") fail(`tipo di oggetto non valido per ${cig}`);
  const amountCents = cents(c.amount, cig);
  if (amountCents <= 0) fail(`importo nullo per ${cig}`);
  const components = list(c.components, `${cig}.components`) as string[];
  if (!components.every((k) => (COMPONENT_KEYS as readonly string[]).includes(k) && k !== "generico")) fail(`componente sconosciuta per ${cig}`);
  const note = c.note === undefined ? undefined : text(c.note, `${cig}.note`);
  const contractLinks = c.links === undefined ? undefined : links(c.links, `${cig}.links`);
  if (contractLinks && !note) fail(`link senza motivo per ${cig}`);
  let check: Check | undefined;
  if (c.check !== undefined) {
    const k = record(c.check, `${cig}.check`);
    if (k.outcome !== "riscontrato" && k.outcome !== "non verificabile") fail(`esito di verifica non valido per ${cig}`);
    check = { outcome: k.outcome, note: text(k.note, `${cig}.check.note`), ...(k.links === undefined ? {} : { links: links(k.links, `${cig}.check.links`) }) };
  }
  return {
    cig, published, object: text(c.object, `${cig}.object`), amount: c.amount as string, amountCents, amountKind: c.amountKind,
    procedure: typeof c.procedure === "string" ? c.procedure : "", season: text(c.season, `${cig}.season`), status: c.status, mix: c.mix,
    components, awardees: parseAwardees(c.awardees, `${cig}.awardees`),
    ...(note ? { note } : {}), ...(contractLinks ? { links: contractLinks } : {}), ...(check ? { check } : {}),
  };
}

function parseBase(input: Record<string, unknown>, where: string, seen: Set<string>): ComuneBase {
  const contracts = list(input.contracts, `${where}.contracts`);
  if (contracts.length === 0) fail(`nessun contratto per ${where}`);
  const population = int(input.population, `${where}.population`);
  if (population === 0) fail(`popolazione nulla per ${where}`);
  return {
    istat: text(input.istat, `${where}.istat`), name: text(input.name, `${where}.name`), regionCode: text(input.regionCode, `${where}.regionCode`),
    population, populationYear: int(input.populationYear, `${where}.populationYear`),
    contracts: contracts.map((c, i) => parseContract(c, `${where}.contracts[${i}]`, seen)),
  };
}

function slice(value: unknown, where: string): Slice {
  const s = record(value, where);
  return { contracts: int(s.contracts, `${where}.contracts`), amountCents: cents(s.amount, `${where}.amount`) };
}
function sameSlice(actual: Slice, items: CapodannoContract[], where: string) {
  if (actual.contracts !== items.length || actual.amountCents !== sum(items, (k) => k.amountCents)) fail(`${where} non torna`);
}

export function parseCapodanno(input: unknown): Capodanno {
  const data = record(input, "snapshot");
  if (data.schemaVersion !== 1 || data.datasetId !== "capodanno-piazza-2025") fail("schema non riconosciuto");
  const minPopulation = int(data.minPopulation, "minPopulation");
  const sources = record(data.sources, "sources");
  const seen = new Set<string>();
  const istats = new Set<string>();

  const comuni = list(data.comuni, "comuni").map((item, i): RankedComune => {
    const c = record(item, `comuni[${i}]`);
    const base = parseBase(c, `comuni[${i}]`, seen);
    if (istats.has(base.istat)) fail(`Comune ripetuto: ${base.name}`);
    istats.add(base.istat);
    if (base.contracts.some((k) => k.status !== "incluso")) fail(`contratto non incluso nella classifica di ${base.name}`);
    const totalCents = cents(c.total, `${base.name}.total`);
    if (totalCents !== sum(base.contracts, (k) => k.amountCents)) fail(`il totale di ${base.name} non torna`);
    const pc = cents(c.perCapita, `${base.name}.perCapita`);
    if (pc !== perCapitaCents(totalCents, base.population)) fail(`la spesa per abitante di ${base.name} non torna`);
    const group = base.population >= minPopulation ? "grandi" : "piccoli";
    if (c.group !== group) fail(`gruppo errato per ${base.name}`);
    return { ...base, group, rank: int(c.rank, `${base.name}.rank`), total: c.total as string, totalCents, perCapita: c.perCapita as string, perCapitaCents: pc };
  });
  for (const group of ["grandi", "piccoli"] as const) {
    const ranked = comuni.filter((c) => c.group === group);
    ranked.forEach((c, i) => {
      if (c.rank !== i + 1) fail(`posizione errata per ${c.name}`);
      if (i > 0 && ranked[i - 1].perCapitaCents < c.perCapitaCents) fail(`classifica non ordinata a ${c.name}`);
    });
  }

  const suspended = list(data.suspended, "suspended").map((item, i) => {
    const base = parseBase(record(item, `suspended[${i}]`), `suspended[${i}]`, seen);
    if (istats.has(base.istat)) fail(`Comune sospeso presente anche in classifica: ${base.name}`);
    istats.add(base.istat);
    if (!base.contracts.some((k) => k.status === "sospeso" && k.note)) fail(`sospensione senza motivo per ${base.name}`);
    return base;
  });

  const ranked = comuni.flatMap((c) => c.contracts);
  const regions = list(data.regions, "regions").map((item, i): Region => {
    const r = record(item, `regions[${i}]`);
    const regionCode = text(r.regionCode, `regions[${i}].regionCode`);
    const population = int(r.population, `${regionCode}.population`);
    if (population === 0) fail(`popolazione nulla per la regione ${regionCode}`);
    const members = comuni.filter((c) => c.regionCode === regionCode);
    const totalCents = cents(r.total, `${regionCode}.total`);
    if (totalCents !== sum(members, (c) => c.totalCents)) fail(`il totale della regione ${regionCode} non torna`);
    const comuniWithContracts = int(r.comuniWithContracts, `${regionCode}.comuniWithContracts`);
    if (comuniWithContracts !== members.length) fail(`i Comuni della regione ${regionCode} non tornano`);
    const contracts = int(r.contracts, `${regionCode}.contracts`);
    if (contracts !== sum(members, (c) => c.contracts.length)) fail(`i contratti della regione ${regionCode} non tornano`);
    const comuniCount = int(r.comuni, `${regionCode}.comuni`);
    if (comuniWithContracts > comuniCount) fail(`più Comuni con contratti che Comuni nella regione ${regionCode}`);
    const pm = milli(r.perCapita, `${regionCode}.perCapita`);
    if (pm !== perCapitaMilli(totalCents, population)) fail(`la spesa per abitante della regione ${regionCode} non torna`);
    return { regionCode, comuni: comuniCount, population, comuniWithContracts, contracts, totalCents, perCapitaMilli: pm };
  });
  if (new Set(regions.map((r) => r.regionCode)).size !== regions.length) fail("regione ripetuta");
  if (comuni.some((c) => !regions.some((r) => r.regionCode === c.regionCode))) fail("Comune in una regione non elencata");
  for (let i = 1; i < regions.length; i += 1) if (regions[i - 1].perCapitaMilli < regions[i].perCapitaMilli) fail("regioni non ordinate");

  const area = (value: unknown, selected: Region[], where: string): Area => {
    const a = record(value, where);
    const out = {
      comuni: int(a.comuni, `${where}.comuni`), comuniWithContracts: int(a.comuniWithContracts, `${where}.comuniWithContracts`),
      sharePercent: text(a.sharePercent, `${where}.sharePercent`), population: int(a.population, `${where}.population`),
      totalCents: cents(a.total, `${where}.total`), perCapitaMilli: milli(a.perCapita, `${where}.perCapita`),
    };
    if (out.comuni !== sum(selected, (r) => r.comuni) || out.comuniWithContracts !== sum(selected, (r) => r.comuniWithContracts)
      || out.population !== sum(selected, (r) => r.population) || out.totalCents !== sum(selected, (r) => r.totalCents)
      || out.perCapitaMilli !== perCapitaMilli(out.totalCents, out.population)
      || out.sharePercent !== ((Math.round((out.comuniWithContracts * 1000) / out.comuni) / 10).toFixed(1))) fail(`${where} non torna`);
    return out;
  };
  const cmp = record(data.comparison, "comparison");
  const focus = text(cmp.regionCode, "comparison.regionCode");
  const comparison = {
    regionCode: focus,
    region: area(cmp.region, regions.filter((r) => r.regionCode === focus), "comparison.region"),
    rest: area(cmp.rest, regions.filter((r) => r.regionCode !== focus), "comparison.rest"),
  };

  const t = record(data.totals, "totals");
  const mixRaw = record(t.mix, "totals.mix");
  const componentsRaw = record(t.components, "totals.components");
  const proceduresRaw = record(t.procedures, "totals.procedures");
  const totals = {
    candidateContracts: int(t.candidateContracts, "totals.candidateContracts"),
    includedContracts: int(t.includedContracts, "totals.includedContracts"),
    excludedContracts: int(t.excludedContracts, "totals.excludedContracts"),
    suspendedContracts: int(t.suspendedContracts, "totals.suspendedContracts"),
    includedAmountCents: cents(t.includedAmount, "totals.includedAmount"),
    rankedComuni: int(t.rankedComuni, "totals.rankedComuni"),
    withAwardee: int(t.withAwardee, "totals.withAwardee"),
    exclusionReasons: record(t.exclusionReasons, "totals.exclusionReasons") as Record<string, number>,
    mix: { solo: slice(mixRaw.solo, "mix.solo"), misto: slice(mixRaw.misto, "mix.misto") },
    components: Object.fromEntries(COMPONENT_KEYS.map((k) => [k, slice(componentsRaw[k], `components.${k}`)])) as Record<ComponentKey, Slice>,
    procedures: {
      diretto: slice(proceduresRaw.diretto, "procedures.diretto"),
      negoziata: slice(proceduresRaw.negoziata, "procedures.negoziata"),
      altre: slice(proceduresRaw.altre, "procedures.altre"),
    },
    months: record(t.months, "totals.months") as Record<string, number>,
  };
  if (totals.includedContracts !== ranked.length) fail("il numero di contratti inclusi non torna");
  if (totals.includedAmountCents !== sum(ranked, (k) => k.amountCents)) fail("l'importo totale non torna");
  if (totals.rankedComuni !== comuni.length) fail("il numero di Comuni non torna");
  if (totals.withAwardee > ranked.length) fail("aggiudicatari oltre i contratti");
  const suspendedCount = suspended.flatMap((c) => c.contracts).filter((k) => k.status === "sospeso").length;
  if (totals.suspendedContracts !== suspendedCount) fail("il numero di contratti sospesi non torna");
  const reasonSum = sum(Object.values(totals.exclusionReasons), (n) => int(n, "exclusionReasons"));
  if (reasonSum < totals.excludedContracts) fail("motivi di esclusione mancanti");
  const inSuspended = suspended.flatMap((c) => c.contracts).length;
  if (totals.candidateContracts !== totals.includedContracts + totals.excludedContracts + inSuspended) fail("i contratti candidati non tornano");
  if (regions.reduce((s, r) => s + r.totalCents, 0) !== totals.includedAmountCents) fail("le regioni non tornano con il totale");
  sameSlice(totals.mix.solo, ranked.filter((k) => k.mix === "solo"), "la quota solo Capodanno");
  sameSlice(totals.mix.misto, ranked.filter((k) => k.mix === "misto"), "la quota mista");
  for (const key of COMPONENT_KEYS) {
    sameSlice(totals.components[key], ranked.filter((k) => (key === "generico" ? k.components.length === 0 : k.components.includes(key))), `la componente ${key}`);
  }
  sameSlice(totals.procedures.diretto, ranked.filter((k) => k.procedure === "AFFIDAMENTO DIRETTO"), "l'affidamento diretto");
  sameSlice(totals.procedures.negoziata, ranked.filter((k) => k.procedure !== "AFFIDAMENTO DIRETTO" && k.procedure.includes("NEGOZIATA")), "la procedura negoziata");
  sameSlice(totals.procedures.altre, ranked.filter((k) => k.procedure !== "AFFIDAMENTO DIRETTO" && !k.procedure.includes("NEGOZIATA")), "le altre procedure");
  if (sum(Object.values(totals.months), (n) => int(n, "months")) !== ranked.length) fail("i mesi non tornano");

  const awards = record(sources.awards, "sources.awards");
  const population = record(sources.population, "sources.population");
  const lights = record(sources.luminarie, "sources.luminarie");
  return {
    season: text(data.season, "season"),
    publishedFrom: text(data.publishedFrom, "publishedFrom"),
    publishedTo: text(data.publishedTo, "publishedTo"),
    missingMonths: list(sources.missingMonths, "sources.missingMonths") as string[],
    minPopulation,
    cigDetailUrl: text(sources.cigDetailUrl, "sources.cigDetailUrl"),
    awardsLastModified: text(awards.sourceLastModified, "sources.awards.sourceLastModified"),
    overridesPath: text(sources.overrides, "sources.overrides"),
    luminarieContracts: int(lights.contracts, "sources.luminarie.contracts"),
    comuniWithoutTaxCode: (population.comuniWithoutTaxCode as string[]) ?? [],
    totals,
    regions,
    comparison,
    outOfScopeBuyers: list(data.outOfScopeBuyers, "outOfScopeBuyers").map((item, i) => {
      const b = record(item, `outOfScopeBuyers[${i}]`);
      return { buyer: text(b.buyer, "buyer"), contracts: int(b.contracts, "contracts"), amountCents: cents(b.amount, "amount") };
    }),
    comuni,
    suspended,
  };
}

export const capodanno: Capodanno = parseCapodanno(
  readJsonSnapshot(join(process.cwd(), "src/content/studies/capodanno-piazza-2025.json"), 2 * 1024 * 1024),
);

export function rankingOf(data: Capodanno, group: "grandi" | "piccoli"): RankedComune[] {
  return data.comuni.filter((c) => c.group === group);
}

export type LargestContract = CapodannoContract & { comune: string; regionCode: string };
export function largestContracts(data: Capodanno, limit: number): LargestContract[] {
  return data.comuni
    .flatMap((c) => c.contracts.map((k) => ({ ...k, comune: c.name, regionCode: c.regionCode })))
    .sort((a, b) => b.amountCents - a.amountCents || a.cig.localeCompare(b.cig))
    .slice(0, limit);
}

export function cigUrl(data: Capodanno, cig: string): string {
  return `${data.cigDetailUrl}${encodeURIComponent(cig)}`;
}
