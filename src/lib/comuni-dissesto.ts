/**
 * Contract of the "Comuni in dissesto e segnali di cassa" snapshot
 * (scripts/etl/comuni_dissesto.py).
 *
 * Two parts with different legal weight:
 * - the official list of the Corte dei conti: the only Comuni that can be
 *   called "in dissesto" or "in riequilibrio", with source and date;
 * - descriptive cash signals for every Comune (SIOPE, PCC), keyed by codes
 *   only. They are facts, not a judgement: the study page shows them as
 *   distributions, never as a ranking of named Comuni outside the list.
 *
 * The reader refuses a payload whose counts do not hold together. A refused
 * snapshot is never shown.
 */

export type ProcedureKind = "D" | "R";
export type ProcedureStage = "attiva" | "piano-respinto";

export type OfficialRow = {
  istat: string;
  taxCode: string | null;
  name: string;
  sourceName: string | null;
  regionCode: string;
  province: string | null;
  procedure: ProcedureKind;
  years: number[];
  stage: ProcedureStage;
  pact: boolean;
  inhabitants: number | null;
  passiveMassEuro: number | null;
  istatPopulation: number | null;
  sourceRef: string;
};

export type SignalRow = {
  istat: string;
  taxCode: string | null;
  regionCode: string;
  population: number | null;
  peerGroup: number | null;
  advances2024Cents: number | null;
  advances2025Cents: number | null;
  advances2026Cents: number | null;
  currentRevenue2025Cents: number | null;
  advanceShare2025: number | null;
  advancesPerCapita2025: number | null;
  yearsObserved: number;
  yearsWithAdvances: number;
  repaymentShare2025: number | null;
  capitalPerCapita2025: number | null;
  delay2024: number | null;
  delay2025: number | null;
};

export type PeerGroup = {
  id: string;
  label: string;
  municipalities: number;
  withAdvances2025Share: number | null;
  medianAdvanceShareUsers: number | null;
  medianAdvancesPerCapitaUsers: number | null;
  medianRepaymentShare: number | null;
  medianCapitalPerCapita: number | null;
  medianDelay2025: number | null;
};

export type GroupDistribution = {
  key: string | number;
  municipalities: number;
  inProcedure: number;
  withData2025: number;
  withAdvances2025: number;
  withAdvances2025Share: number | null;
  withAdvancesThreeYears: number;
  advances2025Cents: number;
  advancesPerCapita2025: number | null;
  medianAdvanceShareUsers: number | null;
  medianRepaymentShare: number | null;
  medianCapitalPerCapita: number | null;
  medianDelay2025: number | null;
  usersInProcedure: number;
  nonUsersInProcedure: number;
  name?: string;
  label?: string;
  dissesti?: number;
  riequilibri?: number;
  notNamed?: number;
};

export type HistogramBin = { from: number; to: number | null; inProcedure: number; notInProcedure: number };

export type ValidationRow = {
  id: string;
  label: string;
  withSignal: number;
  withSignalInProcedure: number;
  withSignalShare: number | null;
  withoutSignal: number;
  withoutSignalInProcedure: number;
  withoutSignalShare: number | null;
  procedureWithData: number;
  intercepted: number;
  falsePositives: number;
};

export type Gap = { region: string; regionCode: string; procedure: ProcedureKind; missing: number; reason: string };
export type Source = { id: string; label: string; owner: string; url: string; license: string };

export type ComuniDissestoSnapshot = {
  version: string;
  reference: { procedureDate: string; deliberation: string; meetingDate: string; depositDate: string; title: string };
  siope: {
    years: Record<string, { latestMonth: number }>;
    unmatchedCount: number;
    linkedByName: number;
    linkedByTaxCode: number;
  };
  official: {
    totals: { procedures: number; comuni: number; dissesti: number; riequilibri: number; rejectedPlans: number; named: number; notNamed: number };
    rows: OfficialRow[];
    pacts: string[];
    nameFixes: { source: string; istatName: string; reason: string }[];
    additions: { name: string; region: string; sourceRef: string; reason: string }[];
    gaps: Gap[];
  };
  signals: {
    rows: SignalRow[];
    peerGroups: PeerGroup[];
    summary: {
      municipalities: number;
      withData2025: number;
      withAdvances2025: number;
      withAdvancesThreeYears: number;
      advances2025Cents: number;
      withDelay2025: number;
      officialWithoutSiope2025: number;
    };
  };
  distributions: {
    byRegion: GroupDistribution[];
    byArea: GroupDistribution[];
    byPopulationBand: GroupDistribution[];
    advanceShareHistogram: HistogramBin[];
  };
  validation: { signals: ValidationRow[]; byArea: Record<string, ValidationRow>; legalParametersRecallPct: number };
  highAdvanceShare: number;
  sources: Source[];
  provenance: Record<string, { path: string; sha256: string; url?: string }>;
};

const OFFICIAL_COLUMNS = [
  "istat", "taxCode", "name", "sourceName", "regionCode", "province", "procedure", "years", "stage", "pact",
  "inhabitants", "passiveMassEuro", "istatPopulation", "sourceRef",
] as const;
const SIGNAL_COLUMNS = [
  "istat", "taxCode", "regionCode", "population", "peerGroup", "advances2024Cents", "advances2025Cents", "advances2026Cents",
  "currentRevenue2025Cents", "advanceShare2025", "advancesPerCapita2025", "yearsObserved", "yearsWithAdvances",
  "repaymentShare2025", "capitalPerCapita2025", "delay2024", "delay2025",
] as const;
const CENTS_FIELDS = ["advances2024Cents", "advances2025Cents", "advances2026Cents", "currentRevenue2025Cents"] as const;
const NON_NEGATIVE_FIELDS = ["advanceShare2025", "advancesPerCapita2025", "repaymentShare2025", "capitalPerCapita2025"] as const;

class ContractError extends Error {}

function fail(message: string): never {
  throw new ContractError(`Snapshot Comuni in dissesto non valido: ${message}`);
}

function record(value: unknown, where: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${where} non è un oggetto`);
  return value as Record<string, unknown>;
}

function list(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) fail(`${where} non è un elenco`);
  return value;
}

function count(value: unknown, where: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) fail(`${where} non è un conteggio`);
  return value as number;
}

function text(value: unknown, where: string): string {
  if (typeof value !== "string" || !value.trim()) fail(`${where} mancante`);
  return value;
}

function nullableNumber(value: unknown, where: string): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${where} non è un numero`);
  return value;
}

function nullableText(value: unknown, where: string): string | null {
  if (value === null) return null;
  return text(value, where);
}

function share(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.round((part / whole) * 1000) / 10;
}

function columns(value: unknown, expected: readonly string[], where: string): void {
  const got = list(value, where);
  if (got.length !== expected.length || got.some((column, index) => column !== expected[index])) {
    fail(`colonne di ${where} inattese`);
  }
}

function parseOfficialRow(values: unknown, index: number): OfficialRow {
  const row = list(values, `riga ufficiale ${index}`);
  if (row.length !== OFFICIAL_COLUMNS.length) fail(`riga ufficiale ${index}: lunghezza inattesa`);
  const [istat, taxCode, name, sourceName, regionCode, province, procedure, years, stage, pact, inhabitants, mass, population, sourceRef] = row;
  if (typeof istat !== "string" || !/^\d{6}$/u.test(istat)) fail(`riga ufficiale ${index}: codice ISTAT`);
  if (typeof regionCode !== "string" || !/^(0[1-9]|1\d|20)$/u.test(regionCode)) fail(`riga ufficiale ${index}: Regione`);
  if (procedure !== "D" && procedure !== "R") fail(`riga ufficiale ${index}: procedura`);
  if (stage !== "attiva" && stage !== "piano-respinto") fail(`riga ufficiale ${index}: stato`);
  if (typeof pact !== "boolean") fail(`riga ufficiale ${index}: patto`);
  const parsedYears = list(years, `anni ${index}`);
  if (parsedYears.length === 0 || parsedYears.some((year) => !Number.isSafeInteger(year) || (year as number) < 1980 || (year as number) > 2025)) {
    fail(`riga ufficiale ${index}: anni di attivazione`);
  }
  return {
    istat,
    taxCode: nullableText(taxCode, "codice fiscale"),
    name: text(name, "nome"),
    sourceName: nullableText(sourceName, "nome nella fonte"),
    regionCode,
    province: nullableText(province, "provincia"),
    procedure,
    years: parsedYears as number[],
    stage,
    pact,
    inhabitants: inhabitants === null ? null : count(inhabitants, "abitanti"),
    passiveMassEuro: mass === null ? null : count(mass, "massa passiva"),
    istatPopulation: population === null ? null : count(population, "popolazione ISTAT"),
    sourceRef: text(sourceRef, "riferimento"),
  };
}

function parseSignalRow(values: unknown, index: number, groups: number): SignalRow {
  const row = list(values, `segnale ${index}`);
  if (row.length !== SIGNAL_COLUMNS.length) fail(`segnale ${index}: lunghezza inattesa`);
  const item = Object.fromEntries(SIGNAL_COLUMNS.map((column, position) => [column, row[position]])) as Record<string, unknown>;
  if (typeof item.istat !== "string" || !/^\d{6}$/u.test(item.istat)) fail(`segnale ${index}: codice ISTAT`);
  for (const field of CENTS_FIELDS) {
    const value = item[field];
    if (value !== null && (!Number.isSafeInteger(value) || (value as number) < 0)) fail(`segnale ${index}: ${field} non è in centesimi interi`);
  }
  for (const field of NON_NEGATIVE_FIELDS) {
    const value = nullableNumber(item[field], `${field} ${index}`);
    if (value !== null && value < 0) fail(`segnale ${index}: ${field} negativo`);
  }
  const observed = count(item.yearsObserved, "anni osservati");
  const withAdvances = count(item.yearsWithAdvances, "anni con anticipazioni");
  if (observed > 3 || withAdvances > observed) fail(`segnale ${index}: anni con anticipazioni incoerenti`);
  const peer = item.peerGroup;
  if (peer !== null && (!Number.isSafeInteger(peer) || (peer as number) < 0 || (peer as number) >= groups)) fail(`segnale ${index}: gruppo`);
  return {
    istat: item.istat,
    taxCode: nullableText(item.taxCode, "codice fiscale SIOPE"),
    regionCode: text(item.regionCode, "Regione"),
    population: item.population === null ? null : count(item.population, "popolazione"),
    peerGroup: peer as number | null,
    advances2024Cents: item.advances2024Cents as number | null,
    advances2025Cents: item.advances2025Cents as number | null,
    advances2026Cents: item.advances2026Cents as number | null,
    currentRevenue2025Cents: item.currentRevenue2025Cents as number | null,
    advanceShare2025: item.advanceShare2025 as number | null,
    advancesPerCapita2025: item.advancesPerCapita2025 as number | null,
    yearsObserved: observed,
    yearsWithAdvances: withAdvances,
    repaymentShare2025: item.repaymentShare2025 as number | null,
    capitalPerCapita2025: item.capitalPerCapita2025 as number | null,
    delay2024: nullableNumber(item.delay2024, "ritardo 2024"),
    delay2025: nullableNumber(item.delay2025, "ritardo 2025"),
  };
}

function parseValidation(value: unknown, where: string): ValidationRow {
  const row = record(value, where);
  const parsed: ValidationRow = {
    id: text(row.id, "id"),
    label: text(row.label, "etichetta"),
    withSignal: count(row.withSignal, "con segnale"),
    withSignalInProcedure: count(row.withSignalInProcedure, "con segnale in procedura"),
    withSignalShare: nullableNumber(row.withSignalShare, "quota con segnale"),
    withoutSignal: count(row.withoutSignal, "senza segnale"),
    withoutSignalInProcedure: count(row.withoutSignalInProcedure, "senza segnale in procedura"),
    withoutSignalShare: nullableNumber(row.withoutSignalShare, "quota senza segnale"),
    procedureWithData: count(row.procedureWithData, "in procedura con dati"),
    intercepted: count(row.intercepted, "intercettati"),
    falsePositives: count(row.falsePositives, "falsi positivi"),
  };
  if (
    parsed.withSignalInProcedure > parsed.withSignal ||
    parsed.withoutSignalInProcedure > parsed.withoutSignal ||
    parsed.procedureWithData !== parsed.withSignalInProcedure + parsed.withoutSignalInProcedure ||
    parsed.intercepted !== parsed.withSignalInProcedure ||
    parsed.falsePositives !== parsed.withSignal - parsed.withSignalInProcedure ||
    parsed.withSignalShare !== share(parsed.withSignalInProcedure, parsed.withSignal) ||
    parsed.withoutSignalShare !== share(parsed.withoutSignalInProcedure, parsed.withoutSignal)
  ) {
    fail(`validazione ${parsed.id} incoerente`);
  }
  return parsed;
}

function parseGroups(value: unknown, where: string, total: number, named: number): GroupDistribution[] {
  const groups = list(value, where).map((item) => record(item, where) as unknown as GroupDistribution);
  const municipalities = groups.reduce((sum, item) => sum + count(item.municipalities, `${where} Comuni`), 0);
  const inProcedure = groups.reduce((sum, item) => sum + count(item.inProcedure, `${where} in procedura`), 0);
  if (municipalities !== total || inProcedure !== named) fail(`${where}: i gruppi non coprono tutti i Comuni`);
  for (const item of groups) {
    count(item.withAdvances2025, `${where} con anticipazioni`);
    count(item.advances2025Cents, `${where} anticipazioni`);
    if (item.withAdvances2025 > item.withData2025 || item.withData2025 > item.municipalities) fail(`${where}: conteggi incoerenti`);
  }
  return groups;
}

export function assertComuniDissestoSnapshot(value: unknown): ComuniDissestoSnapshot {
  const root = record(value, "snapshot");
  if (root.schemaVersion !== 1 || root.datasetId !== "comuni-dissesto") fail("versione o dataset");
  const reference = record(root.reference, "riferimento");
  const official = record(root.official, "elenco ufficiale");
  const totals = record(official.totals, "totali");
  columns(official.columns, OFFICIAL_COLUMNS, "elenco ufficiale");
  const officialRows = list(official.rows, "righe ufficiali").map(parseOfficialRow);
  const istats = new Set(officialRows.map((row) => row.istat));
  if (istats.size !== officialRows.length) fail("Comune ripetuto nell'elenco ufficiale");
  const gaps = list(official.gaps, "mancanti").map((item) => record(item, "mancante") as unknown as Gap);
  const missing = gaps.reduce((sum, gap) => sum + count(gap.missing, "mancanti"), 0);
  const parsedTotals = {
    procedures: count(totals.procedures, "procedure"),
    comuni: count(totals.comuni, "Comuni"),
    dissesti: count(totals.dissesti, "dissesti"),
    riequilibri: count(totals.riequilibri, "riequilibri"),
    rejectedPlans: count(totals.rejectedPlans, "piani respinti"),
    named: count(totals.named, "nominati"),
    notNamed: count(totals.notNamed, "non nominati"),
  };
  if (parsedTotals.named !== officialRows.length || parsedTotals.named + parsedTotals.notNamed !== parsedTotals.comuni) {
    fail("i Comuni dell'elenco ufficiale non tornano con il totale della Relazione");
  }
  if (missing !== parsedTotals.notNamed) fail("i Comuni mancanti dichiarati non tornano con il totale");
  if (parsedTotals.dissesti + parsedTotals.riequilibri + parsedTotals.rejectedPlans !== parsedTotals.procedures) fail("totale delle procedure");

  const signals = record(root.signals, "segnali");
  columns(signals.columns, SIGNAL_COLUMNS, "segnali");
  const peerGroups = list(signals.peerGroups, "gruppi di Comuni simili").map((item) => record(item, "gruppo") as unknown as PeerGroup);
  const signalRows = list(signals.rows, "righe dei segnali").map((row, index) => parseSignalRow(row, index, peerGroups.length));
  if (new Set(signalRows.map((row) => row.istat)).size !== signalRows.length) fail("Comune ripetuto nei segnali");
  const summary = record(signals.summary, "riepilogo dei segnali") as unknown as ComuniDissestoSnapshot["signals"]["summary"];
  if (count(summary.municipalities, "Comuni con segnali") !== signalRows.length) fail("riepilogo dei segnali");
  const withAdvances = signalRows.filter((row) => (row.advances2025Cents ?? 0) > 0).length;
  if (count(summary.withAdvances2025, "con anticipazioni") !== withAdvances) fail("riepilogo delle anticipazioni");
  const namedWithSignals = signalRows.filter((row) => istats.has(row.istat)).length;

  const distributions = record(root.distributions, "distribuzioni");
  const byRegion = parseGroups(distributions.byRegion, "Regioni", signalRows.length, namedWithSignals);
  const byArea = parseGroups(distributions.byArea, "aree", signalRows.length, namedWithSignals);
  const byPopulationBand = parseGroups(distributions.byPopulationBand, "fasce di popolazione", signalRows.length, namedWithSignals);
  const histogram = list(distributions.advanceShareHistogram, "istogramma").map((item) => record(item, "classe") as unknown as HistogramBin);
  const histogramTotal = histogram.reduce((sum, bin) => sum + count(bin.inProcedure, "classe") + count(bin.notInProcedure, "classe"), 0);
  if (histogramTotal > withAdvances) fail("istogramma");

  const validation = record(root.validation, "validazione");
  const byAreaValidation = record(validation.byArea, "validazione per area");
  const siope = record(root.siope, "SIOPE");
  const rules = record(root.rules, "regole");

  return {
    version: text(root.version, "versione"),
    reference: {
      procedureDate: text(reference.procedureDate, "data di riferimento"),
      deliberation: text(reference.deliberation, "deliberazione"),
      meetingDate: text(reference.meetingDate, "adunanza"),
      depositDate: text(reference.depositDate, "deposito"),
      title: text(reference.title, "titolo"),
    },
    siope: {
      years: record(siope.years, "anni SIOPE") as Record<string, { latestMonth: number }>,
      unmatchedCount: list(siope.unmatched, "enti SIOPE non abbinati").length,
      linkedByName: count(siope.linkedByName, "abbinati per nome"),
      linkedByTaxCode: count(siope.linkedByTaxCode, "abbinati per codice fiscale"),
    },
    official: {
      totals: parsedTotals,
      rows: officialRows,
      pacts: list(official.pacts, "patti").map((item) => text(item, "patto")),
      nameFixes: list(official.nameFixes, "correzioni").map((item) => record(item, "correzione") as never),
      additions: list(official.additions, "aggiunte").map((item) => record(item, "aggiunta") as never),
      gaps,
    },
    signals: { rows: signalRows, peerGroups, summary },
    distributions: { byRegion, byArea, byPopulationBand, advanceShareHistogram: histogram },
    validation: {
      signals: list(validation.signals, "validazione").map((item, index) => parseValidation(item, `validazione ${index}`)),
      byArea: Object.fromEntries(Object.entries(byAreaValidation).map(([area, item]) => [area, parseValidation(item, `validazione ${area}`)])),
      legalParametersRecallPct: nullableNumber(validation.legalParametersRecallPct, "quota dei parametri di legge") ?? fail("quota dei parametri di legge"),
    },
    highAdvanceShare: nullableNumber(rules.highAdvanceShare, "soglia") ?? fail("soglia"),
    sources: list(root.sources, "fonti").map((item) => {
      const source = record(item, "fonte");
      const url = text(source.url, "url");
      if (!url.startsWith("https://")) fail("fonte senza https");
      return { id: text(source.id, "id"), label: text(source.label, "fonte"), owner: text(source.owner, "titolare"), url, license: text(source.license, "licenza") };
    }),
    provenance: record(root.provenance, "provenienza") as ComuniDissestoSnapshot["provenance"],
  };
}

// ── views ───────────────────────────────────────────────────────────────────

export function procedureLabel(row: Pick<OfficialRow, "procedure" | "stage" | "pact">): string {
  if (row.procedure === "D") return "In dissesto";
  if (row.stage === "piano-respinto") return "Riequilibrio con piano respinto";
  return row.pact ? "In riequilibrio, con Patto con il Governo" : "In riequilibrio";
}

/** What the study page may show: the official list and aggregates. No per-Comune signal row. */
export type StudyView = Omit<ComuniDissestoSnapshot, "signals" | "provenance" | "official"> & {
  signals: { summary: ComuniDissestoSnapshot["signals"]["summary"] };
  official: ComuniDissestoSnapshot["official"]["rows"];
  officialMeta: Omit<ComuniDissestoSnapshot["official"], "rows">;
  provenance: { key: string; path: string; sha256: string; url: string | null }[];
};

export function studyView(data: ComuniDissestoSnapshot): StudyView {
  const { rows, ...officialMeta } = data.official;
  return {
    ...data,
    official: rows,
    officialMeta,
    signals: { summary: data.signals.summary },
    provenance: Object.entries(data.provenance).map(([key, item]) => ({ key, path: item.path, sha256: item.sha256, url: item.url ?? null })),
  };
}

export type MunicipalityView = {
  procedure: OfficialRow | null;
  signals: SignalRow;
  peer: PeerGroup | null;
  reference: ComuniDissestoSnapshot["reference"];
  latestMonth2026: number | null;
};

const indexCache = new WeakMap<ComuniDissestoSnapshot, { byTax: Map<string, SignalRow>; official: Map<string, OfficialRow> }>();

/** Facts for one Comune of the /comuni dossier, looked up by the SIOPE tax code. */
export function municipalityView(data: ComuniDissestoSnapshot, taxCode: string): MunicipalityView | null {
  let index = indexCache.get(data);
  if (!index) {
    index = {
      byTax: new Map(data.signals.rows.flatMap((row) => (row.taxCode ? [[row.taxCode, row] as const] : []))),
      official: new Map(data.official.rows.map((row) => [row.istat, row])),
    };
    indexCache.set(data, index);
  }
  const signals = index.byTax.get(taxCode);
  if (!signals) return null;
  return {
    procedure: index.official.get(signals.istat) ?? null,
    signals,
    peer: signals.peerGroup === null ? null : data.signals.peerGroups[signals.peerGroup] ?? null,
    reference: data.reference,
    latestMonth2026: data.siope.years["2026"]?.latestMonth ?? null,
  };
}
