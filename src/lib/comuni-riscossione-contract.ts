/**
 * Contract of the "Riscossione IMU, TARI e multe" snapshot, built by scripts/etl/comuni_riscossione.py.
 * The reader is fail-closed: every row is checked and the totals are recomputed from the rows.
 */

export const COMUNI_RISCOSSIONE_DATASET = "comuni-riscossione" as const;

export const VOCI = ["imu", "tari", "multe"] as const;
export type Voce = (typeof VOCI)[number];
export const STATI = ["ordinario", "riequilibrio", "dissesto"] as const;
export type StatoComune = (typeof STATI)[number];

/** Assessed, collected in the year, collected on arrears of previous years. Rate and median in percent. */
export type Aggregato = {
  comuni: number;
  accertato: number;
  riscosso: number;
  residui: number;
  tasso: number | null;
  mediana: number | null;
};
export type Blocco = Record<Voce, Aggregato> & {
  comuni: number;
  conRendiconto: number;
  totale: Aggregato & { completi: number };
};
export type BloccoRegione = Blocco & { code: string; name: string };
export type GruppoPerStato = { name: string; states: Record<StatoComune, Blocco> };

type Cella = readonly [number, number, number];
export type ComuneRiscossione = {
  istat: string;
  name: string;
  regionCode: string;
  population: number;
  state: StatoComune;
  reportedYears: number[];
  voci: Record<Voce, Array<Cella | null>>;
};

export type ComuniRiscossioneSnapshot = {
  version: string;
  observedAt: string;
  years: number[];
  latestYear: number;
  crisis: {
    referenceDate: string;
    deliberation: string;
    official: { dissesto: number; riequilibrio: number };
    named: { dissesto: number; riequilibrio: number };
  };
  national: Record<string, Blocco>;
  byState: Record<string, Record<StatoComune, Blocco>>;
  byRegion: BloccoRegione[];
  byArea: GruppoPerStato[];
  byBand: GruppoPerStato[];
  above100: Array<{ istat: string; name: string; region: string; year: number; voice: Voce; assessed: number; rate: number }>;
  comuni: ComuneRiscossione[];
  sources: Array<{ id: string; label: string; owner: string; url: string }>;
};

/**
 * Row of the public list, as a tuple to keep the download small:
 * istat, name, region code, population, state index, has the latest rendiconto (0/1),
 * rates of IMU, TARI, fines and total (null = voice missing), euro not collected in the year.
 */
export type RigaElenco = [
  string, string, string, number, number, 0 | 1,
  number | null, number | null, number | null, number | null, number | null,
];

const COLUMNS = ["istat", "name", "regionCode", "population", "state", "reportedYears", ...VOCI];

function fail(message: string): never {
  throw new Error(`comuni-riscossione: ${message}`);
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label}: oggetto mancante`);
  return value as Record<string, unknown>;
}

function list(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0) fail(`${label}: elenco mancante`);
  return value;
}

function num(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${label}: numero non valido`);
  return value;
}

function count(value: unknown, label: string): number {
  const parsed = num(value, label);
  if (!Number.isSafeInteger(parsed) || parsed < 0) fail(`${label}: conteggio non valido`);
  return parsed;
}

function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) fail(`${label}: testo mancante`);
  return value;
}

function aggregato(value: unknown, label: string): Aggregato {
  const row = record(value, label);
  const out: Aggregato = {
    comuni: count(row.comuni, `${label}.comuni`),
    accertato: num(row.accertato, `${label}.accertato`),
    riscosso: num(row.riscosso, `${label}.riscosso`),
    residui: num(row.residui, `${label}.residui`),
    tasso: row.tasso === null ? null : num(row.tasso, `${label}.tasso`),
    mediana: row.mediana === null ? null : num(row.mediana, `${label}.mediana`),
  };
  if ((out.tasso === null) !== (out.accertato <= 0)) fail(`${label}: tasso e accertato incoerenti`);
  // Amounts are rounded to the euro and the rate to six decimals.
  if (out.tasso !== null && Math.abs((out.riscosso / out.accertato) * 100 - out.tasso) > 0.02 && out.accertato > 10_000) {
    fail(`${label}: il tasso non corrisponde agli importi`);
  }
  return out;
}

function blocco(value: unknown, label: string): Blocco {
  const row = record(value, label);
  const totale = record(row.totale, `${label}.totale`);
  const out: Blocco = {
    comuni: count(row.comuni, `${label}.comuni`),
    conRendiconto: count(row.conRendiconto, `${label}.conRendiconto`),
    imu: aggregato(row.imu, `${label}.imu`),
    tari: aggregato(row.tari, `${label}.tari`),
    multe: aggregato(row.multe, `${label}.multe`),
    totale: { ...aggregato(totale, `${label}.totale`), completi: count(totale.completi, `${label}.completi`) },
  };
  if (out.conRendiconto > out.comuni) fail(`${label}: più rendiconti che Comuni`);
  if (Math.abs(out.imu.accertato + out.tari.accertato + out.multe.accertato - out.totale.accertato) > 3) {
    fail(`${label}: il totale non è la somma delle tre voci`);
  }
  return out;
}

function perStato(value: unknown, label: string): Record<StatoComune, Blocco> {
  const row = record(value, label);
  return {
    ordinario: blocco(row.ordinario, `${label}.ordinario`),
    riequilibrio: blocco(row.riequilibrio, `${label}.riequilibrio`),
    dissesto: blocco(row.dissesto, `${label}.dissesto`),
  };
}

function gruppi(value: unknown, label: string): GruppoPerStato[] {
  return list(value, label).map((item, index) => {
    const row = record(item, `${label}[${index}]`);
    return { name: text(row.name, `${label}[${index}].name`), states: perStato(row.states, `${label}[${index}]`) };
  });
}

function cella(value: unknown, label: string): Cella | null {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length !== 3) fail(`${label}: importi non validi`);
  const [accertato, riscosso, residui] = value.map((item) => num(item, label));
  if (accertato <= 0) fail(`${label}: accertato non positivo, doveva essere mancante`);
  return [accertato, riscosso, residui];
}

function comune(value: unknown, index: number, years: number[]): ComuneRiscossione {
  const label = `comuni[${index}]`;
  if (!Array.isArray(value) || value.length !== COLUMNS.length) fail(`${label}: colonne incoerenti`);
  const [istat, name, regionCode, population, state, reported, ...voci] = value as unknown[];
  if (typeof istat !== "string" || !/^\d{6}$/u.test(istat)) fail(`${label}: codice ISTAT non valido`);
  const stato = STATI[count(state, `${label}.state`)] ?? fail(`${label}: stato non valido`);
  if (!Array.isArray(reported) || reported.some((year) => !years.includes(year as number))) fail(`${label}: anni non validi`);
  const cells = voci.map((series, i) => {
    if (!Array.isArray(series) || series.length !== years.length) fail(`${label}.${VOCI[i]}: serie incompleta`);
    return series.map((cell) => cella(cell, `${label}.${VOCI[i]}`));
  });
  return {
    istat,
    name: text(name, `${label}.name`),
    regionCode: text(regionCode, `${label}.regionCode`),
    population: count(population, `${label}.population`),
    state: stato,
    reportedYears: reported as number[],
    voci: { imu: cells[0], tari: cells[1], multe: cells[2] },
  };
}

export function assertComuniRiscossioneSnapshot(payload: unknown): ComuniRiscossioneSnapshot {
  const root = record(payload, "payload");
  if (root.schemaVersion !== 2 || root.datasetId !== COMUNI_RISCOSSIONE_DATASET) fail("versione o dataset non riconosciuti");
  const years = list(root.years, "years").map((year) => count(year, "years"));
  const latestYear = count(root.latestYear, "latestYear");
  if (years.at(-1) !== latestYear) fail("l'ultimo anno non chiude la serie");
  const table = record(root.comuni, "comuni");
  if (JSON.stringify(table.columns) !== JSON.stringify(COLUMNS)) fail("schema delle colonne non riconosciuto");
  const comuni = list(table.rows, "comuni.rows").map((row, index) => comune(row, index, years));
  if (new Set(comuni.map((row) => row.istat)).size !== comuni.length) fail("Comuni ripetuti");

  const nationalRaw = record(root.national, "national");
  const byStateRaw = record(root.byState, "byState");
  const national: ComuniRiscossioneSnapshot["national"] = {};
  const byState: ComuniRiscossioneSnapshot["byState"] = {};
  years.forEach((year, y) => {
    const key = String(year);
    national[key] = blocco(nationalRaw[key], `national.${key}`);
    byState[key] = perStato(byStateRaw[key], `byState.${key}`);
    if (national[key].comuni !== comuni.length) fail(`${key}: numero di Comuni diverso dalle righe`);
    for (const voce of VOCI) {
      const cells = comuni.map((row) => row.voci[voce][y]).filter((cell) => cell !== null);
      const accertato = cells.reduce((sum, cell) => sum + cell[0], 0);
      const riscosso = cells.reduce((sum, cell) => sum + cell[1], 0);
      const total = national[key][voce];
      if (cells.length !== total.comuni || Math.abs(accertato - total.accertato) > 1 || Math.abs(riscosso - total.riscosso) > 1) {
        fail(`${key} ${voce}: il totale nazionale non corrisponde alle righe`);
      }
    }
  });

  const byRegion = list(root.byRegion, "byRegion").map((item, index) => {
    const row = record(item, `byRegion[${index}]`);
    return {
      ...blocco(row, `byRegion[${index}]`),
      code: text(row.code, `byRegion[${index}].code`),
      name: text(row.name, `byRegion[${index}].name`),
    };
  });
  const byArea = gruppi(root.byArea, "byArea");
  const byBand = gruppi(root.byBand, "byBand");
  const partitions: Array<[string, Blocco[]]> = [
    ["Regioni", byRegion],
    ["stati", Object.values(byState[String(latestYear)])],
    ["aree", byArea.flatMap((group) => Object.values(group.states))],
    ["fasce", byBand.flatMap((group) => Object.values(group.states))],
  ];
  for (const [label, blocks] of partitions) {
    const sum = blocks.reduce((total, block) => total + block.totale.accertato, 0);
    if (blocks.reduce((total, block) => total + block.comuni, 0) !== comuni.length
      || Math.abs(sum - national[String(latestYear)].totale.accertato) > blocks.length) {
      fail(`${label}: la somma non torna con il totale nazionale`);
    }
  }

  const crisis = record(root.crisis, "crisis");
  const pair = (value: unknown, label: string) => {
    const row = record(value, label);
    return { dissesto: count(row.dissesto, label), riequilibrio: count(row.riequilibrio, label) };
  };
  const named = pair(crisis.named, "crisis.named");
  for (const state of ["dissesto", "riequilibrio"] as const) {
    if (comuni.filter((row) => row.state === state).length !== named[state]) fail(`${state}: conteggio diverso dalle righe`);
  }

  return {
    version: text(root.version, "version"),
    observedAt: text(root.observedAt, "observedAt"),
    years,
    latestYear,
    crisis: {
      referenceDate: text(crisis.referenceDate, "crisis.referenceDate"),
      deliberation: text(crisis.deliberation, "crisis.deliberation"),
      official: pair(crisis.official, "crisis.official"),
      named,
    },
    national,
    byState,
    byRegion,
    byArea,
    byBand,
    above100: (Array.isArray(root.above100) ? root.above100 : fail("above100: elenco mancante")).map((item, index) => {
      const row = record(item, `above100[${index}]`);
      const voice = VOCI.find((voce) => voce === row.voice) ?? fail(`above100[${index}]: voce non valida`);
      return {
        istat: text(row.istat, "above100.istat"),
        name: text(row.name, "above100.name"),
        region: text(row.region, "above100.region"),
        year: count(row.year, "above100.year"),
        voice,
        assessed: num(row.assessed, "above100.assessed"),
        rate: num(row.rate, "above100.rate"),
      };
    }),
    comuni,
    sources: list(root.sources, "sources").map((item, index) => {
      const row = record(item, `sources[${index}]`);
      const url = text(row.url, "sources.url");
      if (!url.startsWith("https://")) fail("fonte senza indirizzo sicuro");
      return { id: text(row.id, "sources.id"), label: text(row.label, "sources.label"), owner: text(row.owner, "sources.owner"), url };
    }),
  };
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Public list of the latest year, largest Comuni first. */
export function righeElenco(snapshot: ComuniRiscossioneSnapshot): RigaElenco[] {
  const y = snapshot.years.length - 1;
  return [...snapshot.comuni]
    .sort((a, b) => b.population - a.population || a.name.localeCompare(b.name, "it"))
    .map((row) => {
      const cells = VOCI.map((voce) => row.voci[voce][y]);
      const present = cells.filter((cell) => cell !== null);
      const accertato = present.reduce((sum, cell) => sum + cell[0], 0);
      const riscosso = present.reduce((sum, cell) => sum + cell[1], 0);
      const [imu, tari, multe] = cells.map((cell) => (cell ? round1((cell[1] / cell[0]) * 100) : null));
      return [
        row.istat, row.name, row.regionCode, row.population, STATI.indexOf(row.state),
        row.reportedYears.includes(snapshot.latestYear) ? 1 : 0,
        imu, tari, multe,
        present.length ? round1((riscosso / accertato) * 100) : null,
        present.length ? Math.round(accertato - riscosso) : null,
      ];
    });
}
