/**
 * Contract of the "Affidamenti senza gara" snapshot, built by scripts/etl/anac_senza_gara_territori.py.
 * The reader is fail-closed: every breakdown must add up to the total it comes from.
 */

export const FAMIGLIE = ["diretto", "negoziata", "ristretta", "aperta", "altra"] as const;
export type Famiglia = (typeof FAMIGLIE)[number];
export const CLASSI = ["urgenza", "collegamento", "nessuna", "nonApplicabile", "codiceSenzaTesto", "vuoto"] as const;
export type Classe = (typeof CLASSI)[number];
export const TIPI_TERRITORIO = ["comuni", "province", "regioni", "sanita", "scuole", "universita", "altri"] as const;

/** Procedures and euro (contracts of 100 million or more are left out of the euro). */
export type Cella = readonly [procedure: number, euro: number];
export type Blocco = Record<Famiglia, Cella>;
/** oltre100Milioni: contracts of 100 million or more, counted in the procedures but not in the euro. */
export type Anno = Blocco & { year: number; oltre100Milioni: Blocco };
export type Regione = { code: string; name: string; years: Blocco[]; recenti: Blocco; sopraSoglia: number };
export type Provincia = Blocco & { code: string; name: string; sign: string; region: string; sopraSoglia: number };
/** name, body type, position of the province, direct awards, negotiated, all procedures, euro of direct awards, cases above threshold. */
export type Stazione = readonly [string, string, number | null, number, number, number, number, number];
/** CIG, year, position of the station, amount, threshold, class. */
export type Caso = readonly [string, number, number, number, number, Classe];

export type AppaltiSenzaGara = {
  version: string;
  observedAt: string;
  years: number[];
  recentYears: number[];
  minimumStation: number;
  national: Anno[];
  negotiatedCodes: Array<{ code: string; years: number[] }>;
  awardCoverage: Array<{ year: number; diretto: number | null; aperta: number | null }>;
  /** Direct awards per year that would be cases, but have no published winner: they are not among the cases. */
  withoutWinner: number[];
  byType: Array<Blocco & { id: string; name: string }>;
  byRegion: Regione[];
  byProvince: Provincia[];
  stations: Stazione[];
  classes: Array<{ id: Classe; name: string; years: number[]; total: number }>;
  /** Cases per year without a real product category: exceptions by subject cannot be recognised there. */
  genericCpv: number[];
  reasons: Array<{ class: string; name: string; n: number }>;
  cases: Caso[];
  sources: Array<{ id: string; label: string; owner: string; url: string; license: string }>;
};

const STATION_COLUMNS = ["nome", "tipo", "provincia", "diretti", "negoziate", "procedure", "euroDiretti", "sopraSoglia"];
const CASE_COLUMNS = ["cig", "anno", "stazione", "importo", "soglia", "classe"];

function fail(message: string): never {
  throw new Error(`appalti-senza-gara: ${message}`);
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label}: oggetto mancante`);
  return value as Record<string, unknown>;
}

function list(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0) fail(`${label}: elenco mancante`);
  return value;
}

function count(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) fail(`${label}: conteggio non valido`);
  return value as number;
}

function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) fail(`${label}: testo mancante`);
  return value;
}

function blocco(value: unknown, label: string): Blocco {
  const row = record(value, label);
  return Object.fromEntries(FAMIGLIE.map((famiglia) => {
    const cell = row[famiglia];
    if (!Array.isArray(cell) || cell.length !== 2) fail(`${label}.${famiglia}: cella non valida`);
    return [famiglia, [count(cell[0], `${label}.${famiglia}`), count(cell[1], `${label}.${famiglia}`)] as const];
  })) as Blocco;
}

export function somma(blocks: Blocco[]): Blocco {
  return Object.fromEntries(FAMIGLIE.map((famiglia) => [famiglia, [
    blocks.reduce((sum, block) => sum + block[famiglia][0], 0),
    blocks.reduce((sum, block) => sum + block[famiglia][1], 0),
  ]])) as unknown as Blocco;
}

export const procedure = (block: Blocco): number => FAMIGLIE.reduce((sum, famiglia) => sum + block[famiglia][0], 0);

/** Share in percent of the given families, on the number of procedures (0) or on the euro (1). Null without a base. */
export function quota(block: Blocco, famiglie: readonly Famiglia[], misura: 0 | 1 = 0): number | null {
  const total = FAMIGLIE.reduce((sum, famiglia) => sum + block[famiglia][misura], 0);
  return total === 0 ? null : (famiglie.reduce((sum, famiglia) => sum + block[famiglia][misura], 0) / total) * 100;
}

function same(parts: Blocco[], total: Blocco, label: string): void {
  const sum = somma(parts);
  for (const famiglia of FAMIGLIE) {
    if (sum[famiglia][0] !== total[famiglia][0]) fail(`${label}: la somma non torna (${famiglia})`);
  }
}

export function assertAppaltiSenzaGara(payload: unknown): AppaltiSenzaGara {
  const root = record(payload, "payload");
  if (root.schemaVersion !== 1 || root.datasetId !== "appalti-senza-gara") fail("versione o dataset non riconosciuti");
  if (JSON.stringify(root.families) !== JSON.stringify(FAMIGLIE)) fail("famiglie di procedure non riconosciute");
  const years = list(root.years, "years").map((year) => count(year, "years"));
  const recentYears = list(root.recentYears, "recentYears").map((year) => count(year, "recentYears"));
  if (recentYears.some((year) => !years.includes(year))) fail("anni recenti fuori dalla serie");
  const perYear = (value: unknown, label: string) => {
    const values = list(value, label).map((item) => count(item, label));
    if (values.length !== years.length) fail(`${label}: serie incompleta`);
    return values;
  };

  const national = list(root.national, "national").map((item, i) => {
    const year = count(record(item, "national").year, "national.year");
    if (year !== years[i]) fail("anni nazionali fuori ordine");
    const block = blocco(item, `national.${year}`);
    const large = blocco(record(item, "national").oltre100Milioni, `national.${year}.oltre100Milioni`);
    if (FAMIGLIE.some((famiglia) => large[famiglia][0] > block[famiglia][0] || large[famiglia][1] < large[famiglia][0] * 100_000_000)) fail(`${year}: importi oltre 100 milioni incoerenti`);
    return { year, ...block, oltre100Milioni: large };
  });
  const recent = national.filter((row) => recentYears.includes(row.year));
  const byType = list(root.byType, "byType").map((item, i) => {
    const row = record(item, `byType[${i}]`);
    return { id: text(row.id, "byType.id"), name: text(row.name, "byType.name"), ...blocco(row, `byType[${i}]`) };
  });
  same(byType, somma(recent), "tipi di ente");

  const byProvince = list(root.byProvince, "byProvince").map((item, i) => {
    const row = record(item, `byProvince[${i}]`);
    return {
      code: text(row.code, "byProvince.code"), name: text(row.name, "byProvince.name"), sign: text(row.sign, "byProvince.sign"),
      region: text(row.region, "byProvince.region"), sopraSoglia: count(row.sopraSoglia, "byProvince.sopraSoglia"), ...blocco(row, `byProvince[${i}]`),
    };
  });
  const byRegion = list(root.byRegion, "byRegion").map((item, i) => {
    const row = record(item, `byRegion[${i}]`);
    const code = text(row.code, "byRegion.code");
    const series = list(row.years, `byRegion.${code}`).map((block) => blocco(block, `byRegion.${code}`));
    if (series.length !== years.length) fail(`Regione ${code}: serie incompleta`);
    const recenti = somma(series.filter((_, y) => recentYears.includes(years[y])));
    const own = byProvince.filter((province) => province.region === code);
    same(own, recenti, `Regione ${code}`);
    const sopraSoglia = count(row.sopraSoglia, "byRegion.sopraSoglia");
    if (own.reduce((sum, province) => sum + province.sopraSoglia, 0) !== sopraSoglia) fail(`Regione ${code}: casi sopra soglia incoerenti`);
    return { code, name: text(row.name, "byRegion.name"), years: series, recenti, sopraSoglia };
  });

  const table = record(root.stations, "stations");
  if (JSON.stringify(table.columns) !== JSON.stringify(STATION_COLUMNS)) fail("colonne delle stazioni non riconosciute");
  const types = new Set(byType.map((row) => row.id));
  const stations = list(table.rows, "stations.rows").map((item, i) => {
    if (!Array.isArray(item) || item.length !== STATION_COLUMNS.length) fail(`stazione ${i}: colonne incoerenti`);
    const [name, type, province, ...numbers] = item as unknown[];
    if (!types.has(type as string)) fail(`stazione ${i}: tipo non riconosciuto`);
    if (province !== null && !byProvince[count(province, `stazione ${i}`)]) fail(`stazione ${i}: provincia non riconosciuta`);
    const [direct, negotiated, all, euro, above] = numbers.map((value) => count(value, `stazione ${i}`));
    if (direct + negotiated > all) fail(`stazione ${i}: più affidamenti che procedure`);
    return [text(name, `stazione ${i}`), type as string, province as number | null, direct, negotiated, all, euro, above] as const;
  });

  const casesTable = record(root.cases, "cases");
  if (JSON.stringify(casesTable.columns) !== JSON.stringify(CASE_COLUMNS)) fail("colonne dei casi non riconosciute");
  const perStation = new Array<number>(stations.length).fill(0);
  const perClass = new Map<string, number>();
  const cases = list(casesTable.rows, "cases.rows").map((item, i) => {
    if (!Array.isArray(item) || item.length !== CASE_COLUMNS.length) fail(`caso ${i}: colonne incoerenti`);
    const [cig, year, station, amount, threshold, kind] = item as [unknown, number, number, number, number, Classe];
    if (typeof cig !== "string" || !/^[0-9A-Z]{2,10}$/u.test(cig)) fail(`caso ${i}: CIG non valido`);
    if (!stations[station] || !years.includes(year) || !CLASSI.includes(kind)) fail(`caso ${cig}: riferimenti non validi`);
    if (!(amount > threshold && threshold > 0)) fail(`caso ${cig}: importo non sopra la soglia`);
    perStation[station] += 1;
    perClass.set(`${kind}|${year}`, (perClass.get(`${kind}|${year}`) ?? 0) + 1);
    return [cig, year, station, amount, threshold, kind] as const;
  });
  if (new Set(cases.map((row) => row[0])).size !== cases.length) fail("casi ripetuti");
  if (stations.some((row, i) => row[7] !== perStation[i])) fail("casi sopra soglia diversi tra elenco e stazioni");

  const reasons = record(root.reasons, "reasons");
  const classes = list(reasons.classes, "reasons.classes").map((item) => {
    const row = record(item, "reasons.classes");
    const id = CLASSI.find((kind) => kind === row.id) ?? fail("classe di motivo non riconosciuta");
    const series = perYear(row.years, `reasons.${id}`);
    if (series.some((n, y) => n !== (perClass.get(`${id}|${years[y]}`) ?? 0))) fail(`${id}: conteggio diverso dai casi`);
    return { id, name: text(row.name, "reasons.name"), years: series, total: series.reduce((sum, n) => sum + n, 0) };
  });
  if (classes.reduce((sum, row) => sum + row.total, 0) !== cases.length) fail("classi incomplete");

  const share = (value: unknown) => (value === null ? null : typeof value === "number" && value >= 0 && value <= 100 ? value : fail("copertura non valida"));
  return {
    version: text(root.version, "version"),
    observedAt: text(root.observedAt, "observedAt"),
    years,
    recentYears,
    minimumStation: count(root.minimumStation, "minimumStation"),
    national,
    negotiatedCodes: list(root.negotiatedCodes, "negotiatedCodes").map((item) => {
      const row = record(item, "negotiatedCodes");
      return { code: text(row.code, "negotiatedCodes.code"), years: perYear(row.years, "negotiatedCodes.years") };
    }),
    awardCoverage: list(root.awardCoverage, "awardCoverage").map((item) => {
      const row = record(item, "awardCoverage");
      return { year: count(row.year, "awardCoverage.year"), diretto: share(row.diretto), aperta: share(row.aperta) };
    }),
    withoutWinner: perYear(root.withoutWinner, "withoutWinner"),
    byType,
    byRegion,
    byProvince,
    stations,
    classes,
    genericCpv: perYear(reasons.genericCpv, "reasons.genericCpv"),
    reasons: (Array.isArray(reasons.detail) ? reasons.detail : fail("motivi mancanti")).map((item) => {
      const row = record(item, "reasons.detail");
      return { class: text(row.class, "reasons.class"), name: text(row.name, "reasons.name"), n: count(row.n, "reasons.n") };
    }),
    cases,
    sources: list(root.sources, "sources").map((item) => {
      const row = record(item, "sources");
      const url = text(row.url, "sources.url");
      if (!url.startsWith("https://")) fail("fonte senza indirizzo sicuro");
      return { id: text(row.id, "sources.id"), label: text(row.label, "sources.label"), owner: text(row.owner, "sources.owner"), url, license: text(row.license, "sources.license") };
    }),
  };
}

const LABEL: Record<Classe, string> = {
  urgenza: "urgenza indicata", collegamento: "collegato a un contratto precedente", nessuna: "nessuna urgenza",
  nonApplicabile: "non applicabile", codiceSenzaTesto: "non applicabile (codice senza descrizione)", vuoto: "campo vuoto",
};

/** Every case above threshold as CSV: names that a spreadsheet would run as a formula are quoted as text. */
export function casiCsv(data: AppaltiSenzaGara): string {
  const cell = (value: string) => `"${(/^\s*[=+\-@]|^[\t\r]/u.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
  const rows = data.cases.map(([cig, year, station, amount, threshold, kind]) => {
    const [name, , province] = data.stations[station];
    return [cig, year, cell(name), cell(province === null ? "" : data.byProvince[province].sign), amount.toFixed(2), threshold, cell(LABEL[kind])].join(",");
  });
  return `\uFEFFcig,anno,stazione_appaltante,provincia_sede,importo_euro,soglia_euro,campo_urgenza\n${rows.join("\n")}\n`;
}
