/**
 * Contract of the "Consumo di suolo nei Comuni" snapshot, built by scripts/etl/comuni_consumo_suolo.py.
 * The reader is fail-closed: groups, Regions and bands must be the ones that the municipal rows give.
 */

export const GRUPPI = ["calaAumenta", "calaAltro", "cresceAumenta", "cresceAltro", "nonConfrontabile"] as const;
export type Gruppo = (typeof GRUPPI)[number];

export type Blocco = {
  comuni: number;
  ettari: number;
  ettariConsumati: number;
  ettariAggiunti: number;
  abitantiInizio: number;
  abitantiFine: number;
  abitanti: number;
  /** Yearly mean over the Comuni that publish the item, with their residents. */
  permessi: { comuni: number; euro: number; abitanti: number };
  calaAumenta: number;
  confrontabili: number;
};
export type Comune = {
  istat: string;
  name: string;
  regionCode: string;
  ettari: number;
  abitanti2015: number | null;
  abitanti2023: number;
  abitanti2024: number;
  quote: number[];
  permessi: Array<number | null>;
  gruppo: Gruppo;
};

export type Permessi = Blocco["permessi"];

export type ConsumoSuolo = {
  version: string;
  observedAt: string;
  soilYears: number[];
  change: [number, number];
  permitYears: number[];
  national: Blocco;
  annual: Array<{ year: number; ettari: number }>;
  /** The two means of the study if a delivered rendiconto without the item meant zero euro. */
  permitsIfZero: { neverDelivered: number; calaAumenta: Permessi; cresceAumenta: Permessi };
  groups: Array<Blocco & { id: Gruppo; name: string }>;
  byRegion: Array<Blocco & { code: string; name: string }>;
  byBand: Array<Blocco & { name: string }>;
  comuni: Comune[];
  sources: Array<{ id: string; label: string; owner: string; url: string }>;
};

/**
 * Row of the public list: istat, name, region, residents 2024, change of residents in percent, consumed soil in percent,
 * hectares added, euro of building permits per resident and year, group. Null where there is no comparable or published value.
 */
export type RigaElenco = readonly [string, string, string, number, number | null, number, number, number | null, Gruppo];

const COLUMNS = ["istat", "name", "regionCode", "ettari", "abitanti2015", "abitanti2023", "abitanti2024", "quote", "permessi", "gruppo"];

function fail(message: string): never {
  throw new Error(`comuni-consumo-suolo: ${message}`);
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label}: oggetto mancante`);
  return value as Record<string, unknown>;
}

function list(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value) || value.length === 0) fail(`${label}: elenco mancante`);
  return value;
}

function number(value: unknown, label: string, min = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min) fail(`${label}: numero non valido`);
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

function permessi(value: unknown, label: string): Permessi {
  const row = record(value, `${label}.permessi`);
  return { comuni: count(row.comuni, label), euro: count(row.euro, label), abitanti: count(row.abitanti, label) };
}

function blocco(value: unknown, label: string): Blocco {
  const row = record(value, label);
  return {
    comuni: count(row.comuni, label), ettari: number(row.ettari, label), ettariConsumati: number(row.ettariConsumati, label),
    ettariAggiunti: number(row.ettariAggiunti, label, -Infinity), abitantiInizio: count(row.abitantiInizio, label),
    abitantiFine: count(row.abitantiFine, label), abitanti: count(row.abitanti, label),
    permessi: permessi(row.permessi, label),
    calaAumenta: count(row.calaAumenta, label), confrontabili: count(row.confrontabili, label),
  };
}

export const media = (values: ReadonlyArray<number | null>): number | null => {
  const present = values.filter((value): value is number => value !== null);
  return present.length === 0 ? null : present.reduce((sum, value) => sum + value, 0) / present.length;
};

export const quotaSuolo = (block: Blocco): number => (block.ettariConsumati / block.ettari) * 100;
export const euroPerAbitante = (block: Pick<Blocco, "permessi">): number | null => (block.permessi.abitanti === 0 ? null : block.permessi.euro / block.permessi.abitanti);
/** Share of Comuni where residents fall and consumed soil rises, among those with comparable borders. */
export const quotaCalaAumenta = (block: Blocco): number | null => (block.confrontabili === 0 ? null : (block.calaAumenta / block.confrontabili) * 100);

export function assertConsumoSuolo(payload: unknown): ConsumoSuolo {
  const root = record(payload, "payload");
  if (root.schemaVersion !== 1 || root.datasetId !== "comuni-consumo-suolo") fail("versione o dataset non riconosciuti");
  const soilYears = list(root.soilYears, "soilYears").map((year) => count(year, "soilYears"));
  const permitYears = list(root.permitYears, "permitYears").map((year) => count(year, "permitYears"));
  const [start, end] = list(root.change, "change").map((year) => count(year, "change"));
  const first = soilYears.indexOf(start);
  const last = soilYears.indexOf(end);
  // The last year belongs to another edition of the source: a change must never reach it.
  if (first < 0 || last <= first || last === soilYears.length - 1) fail("periodo della variazione non valido");

  const table = record(root.comuni, "comuni");
  if (JSON.stringify(table.columns) !== JSON.stringify(COLUMNS)) fail("colonne dei Comuni non riconosciute");
  const comuni = list(table.rows, "comuni.rows").map((item, i): Comune => {
    if (!Array.isArray(item) || item.length !== COLUMNS.length) fail(`Comune ${i}: colonne incoerenti`);
    const [istat, name, regionCode, ettari, inizio, fine, abitanti, quote, permessi, gruppo] = item as unknown[];
    if (typeof istat !== "string" || !/^\d{6}$/u.test(istat)) fail(`Comune ${i}: codice ISTAT non valido`);
    const shares = list(quote, istat).map((value) => number(value, istat));
    const amounts = list(permessi, istat).map((value) => (value === null ? null : number(value, istat)));
    if (shares.length !== soilYears.length || shares.some((value) => value > 100) || amounts.length !== permitYears.length) fail(`${istat}: serie non valide`);
    const abitanti2015 = inizio === null ? null : count(inizio, istat);
    const abitanti2023 = count(fine, istat);
    const added = Math.round((shares[last] - shares[first]) * 100) > 0;
    const expected = abitanti2015 === null ? "nonConfrontabile" : `${abitanti2023 < abitanti2015 ? "cala" : "cresce"}${added ? "Aumenta" : "Altro"}`;
    if (gruppo !== expected) fail(`${istat}: gruppo diverso dai dati`);
    return {
      istat, name: text(name, istat), regionCode: text(regionCode, istat), ettari: number(ettari, istat), abitanti2015, abitanti2023,
      abitanti2024: count(abitanti, istat), quote: shares, permessi: amounts, gruppo: expected as Gruppo,
    };
  });
  if (new Set(comuni.map((row) => row.istat)).size !== comuni.length) fail("Comuni ripetuti");

  const check = (block: Blocco, own: Comune[], label: string) => {
    const hectares = own.reduce((sum, row) => sum + (row.ettari * (row.quote[last] - row.quote[first])) / 100, 0);
    const euro = own.reduce((sum, row) => sum + (media(row.permessi) ?? 0), 0);
    if (
      block.comuni !== own.length || block.calaAumenta !== own.filter((row) => row.gruppo === "calaAumenta").length
      || block.abitanti !== own.reduce((sum, row) => sum + row.abitanti2024, 0)
      || Math.abs(block.ettariAggiunti - hectares) > 0.2 || Math.abs(block.permessi.euro - euro) > 1
    ) fail(`${label}: la somma dei Comuni non torna`);
  };
  const national = blocco(root.national, "national");
  check(national, comuni, "Italia");
  const groups = list(root.groups, "groups").map((item, i) => {
    const row = record(item, "groups");
    if (row.id !== GRUPPI[i]) fail("gruppi non riconosciuti");
    const block = blocco(row, GRUPPI[i]);
    check(block, comuni.filter((comune) => comune.gruppo === GRUPPI[i]), GRUPPI[i]);
    return { id: GRUPPI[i], name: text(row.name, "groups.name"), ...block };
  });
  if (groups.length !== GRUPPI.length) fail("gruppi incompleti");
  const zero = record(root.permitsIfZero, "permitsIfZero");
  const ifZero = (id: "calaAumenta" | "cresceAumenta") => {
    const value = permessi(zero[id], `permitsIfZero.${id}`);
    const base = groups[GRUPPI.indexOf(id)].permessi;
    // A zero can only add Comuni and lower the yearly means.
    if (value.comuni < base.comuni || value.abitanti < base.abitanti || value.euro > base.euro + 1) fail(`permitsIfZero.${id}: valori incoerenti`);
    return value;
  };
  const permitsIfZero = { neverDelivered: count(zero.neverDelivered, "permitsIfZero"), calaAumenta: ifZero("calaAumenta"), cresceAumenta: ifZero("cresceAumenta") };
  const byRegion = list(root.byRegion, "byRegion").map((item) => {
    const row = record(item, "byRegion");
    const code = text(row.code, "byRegion.code");
    const block = blocco(row, `Regione ${code}`);
    check(block, comuni.filter((comune) => comune.regionCode === code), `Regione ${code}`);
    return { code, name: text(row.name, "byRegion.name"), ...block };
  });
  const byBand = list(root.byBand, "byBand").map((item) => ({ name: text(record(item, "byBand").name, "byBand.name"), ...blocco(item, "byBand") }));
  for (const [label, blocks] of [["Regioni", byRegion], ["fasce", byBand]] as const) {
    if (blocks.reduce((sum, block) => sum + block.comuni, 0) !== national.comuni) fail(`${label}: numero di Comuni diverso dal nazionale`);
  }
  const annual = list(root.annual, "annual").map((item, i) => {
    const row = record(item, "annual");
    if (row.year !== soilYears[first + 1 + i]) fail("anni della variazione fuori ordine");
    return { year: row.year as number, ettari: number(row.ettari, "annual", -Infinity) };
  });
  if (annual.length !== last - first || Math.abs(annual.reduce((sum, row) => sum + row.ettari, 0) - national.ettariAggiunti) > 1) fail("variazioni annue incoerenti");

  return {
    version: text(root.version, "version"), observedAt: text(root.observedAt, "observedAt"), soilYears, change: [start, end], permitYears,
    national, annual, groups, permitsIfZero, byRegion, byBand, comuni,
    sources: list(root.sources, "sources").map((item) => {
      const row = record(item, "sources");
      const url = text(row.url, "sources.url");
      if (!url.startsWith("https://")) fail("fonte senza indirizzo sicuro");
      return { id: text(row.id, "sources.id"), label: text(row.label, "sources.label"), owner: text(row.owner, "sources.owner"), url };
    }),
  };
}

/** Public list, largest Comune first. Shares keep six decimals: the browser rounds once, or -1.749975% would become -1.8%. */
export function righeElenco(data: ConsumoSuolo): RigaElenco[] {
  const first = data.soilYears.indexOf(data.change[0]);
  const last = data.soilYears.indexOf(data.change[1]);
  return [...data.comuni].sort((a, b) => b.abitanti2024 - a.abitanti2024).map((row) => {
    const euro = media(row.permessi);
    return [
      row.istat, row.name, row.regionCode, row.abitanti2024,
      row.abitanti2015 === null ? null : Number(((row.abitanti2023 / row.abitanti2015 - 1) * 100).toFixed(6)),
      Number(row.quote[row.quote.length - 1].toFixed(6)),
      // "+ 0" turns the -0 of a tiny decrease into 0: the table would read "-0,0".
      Number(((row.ettari * (row.quote[last] - row.quote[first])) / 100).toFixed(1)) + 0,
      euro === null ? null : Number((euro / row.abitanti2024).toFixed(1)),
      row.gruppo,
    ];
  });
}
