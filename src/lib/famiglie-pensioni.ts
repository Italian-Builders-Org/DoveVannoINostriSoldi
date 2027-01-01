import raw from "../content/studies/famiglie-pensioni-eurostat.json" with { type: "json" };

// Spesa per famiglie e figli contro vecchiaia e superstiti, dai conti ESSPROS di
// Eurostat. Il file è prodotto da scripts/etl/famiglie_pensioni.py con byte
// vincolati da SHA-256. Qui il lettore ricontrolla tutto: copertura piena della
// spesa, nessuna cella doppia, lacune mai trasformate in zero, flag noti e la
// somma vecchiaia + superstiti uguale a quella pubblicata. Se qualcosa non torna
// la pagina non mostra numeri.

export class FamigliePensioniContractError extends Error {}

type Cell = { key: string[]; year: number; value: number; flag: string | null };
type Series = {
  datasetCode: string;
  label: string;
  unit: string;
  url: string;
  landingUrl: string;
  sha256: string;
  sourceUpdated: string;
  cells: Map<string, Cell>;
  gaps: number;
};
export type Geography = { code: string; label: string };
export type FamigliePensioni = {
  acquiredAt: string;
  period: { from: number; to: number };
  flags: Record<string, string>;
  geographies: Geography[];
  series: Record<SeriesName, Series>;
};
type SeriesName = "exp-pc-gdp" | "exp-mio-eur" | "net-pc-gdp" | "population-shares" | "fertility";

const SERIES: Record<SeriesName, { keys: number; decimals: number; complete: boolean }> = {
  "exp-pc-gdp": { keys: 2, decimals: 2, complete: true },
  "exp-mio-eur": { keys: 2, decimals: 2, complete: true },
  "net-pc-gdp": { keys: 3, decimals: 2, complete: true },
  "population-shares": { keys: 2, decimals: 1, complete: false },
  fertility: { keys: 1, decimals: 2, complete: false },
};
const OFFICIAL = "https://ec.europa.eu/eurostat/";
const FLAG = /^[bepN]+$/;
export const EU = "EU27_2020";

function fail(message: string): never {
  throw new FamigliePensioniContractError(message);
}
const id = (key: string[], year: number) => `${key.join("/")}/${year}`;

export function parseFamigliePensioni(input: unknown): FamigliePensioni {
  type RawSeries = { url: unknown; landingUrl: unknown; sha256: string; decimals: number; datasetCode: string; label: string; unit: string; sourceUpdated: string; cells: unknown[][]; gaps: unknown[][] };
  const doc = input as { schemaVersion?: number; datasetId?: string; license?: { id?: string }; period: { from: number; to: number }; geographies: Geography[]; flags: Record<string, string>; acquiredAt: string; series?: Record<string, RawSeries> };
  if (doc?.schemaVersion !== 1 || doc.datasetId !== "famiglie-pensioni-eurostat") fail("schema non riconosciuto");
  if (doc.license?.id !== "CC-BY-4.0") fail("licenza inattesa");
  const period = doc.period as { from: number; to: number };
  const geographies = doc.geographies as Geography[];
  if (!Array.isArray(geographies) || geographies.length !== 28 || !geographies.some((g) => g.code === EU)) fail("geografie inattese");
  const geoCodes = new Set(geographies.map((g) => g.code));
  const flags = doc.flags as Record<string, string>;

  const series = {} as Record<SeriesName, Series>;
  for (const [name, rule] of Object.entries(SERIES) as [SeriesName, (typeof SERIES)[SeriesName]][]) {
    const s = doc.series?.[name];
    if (!s) fail(`serie ${name} mancante`);
    for (const field of ["url", "landingUrl"] as const) {
      const url = s[field];
      if (typeof url !== "string" || !url.startsWith(OFFICIAL)) fail(`${name}: ${field} non ufficiale`);
    }
    if (!/^[a-f0-9]{64}$/.test(s.sha256)) fail(`${name}: sha256 non valido`);
    if (s.decimals !== rule.decimals) fail(`${name}: precisione inattesa`);
    const cells = new Map<string, Cell>();
    const divisor = 10 ** rule.decimals;
    for (const c of s.cells) {
      const key = c.slice(0, rule.keys) as string[];
      const [year, value, flag] = c.slice(rule.keys) as [number, number, string | null];
      if (!Number.isInteger(year) || year < period.from || year > period.to) fail(`${name}: anno fuori periodo`);
      if (!Number.isInteger(value) || value < 0) fail(`${name}: valore non intero in ${id(key, year)}`);
      if (flag !== null && (!FLAG.test(flag) || [...flag].some((l) => !(l in flags)))) fail(`${name}: flag sconosciuto in ${id(key, year)}`);
      if (!geoCodes.has(key[key.length - 1])) fail(`${name}: geografia sconosciuta`);
      const k = id(key, year);
      if (cells.has(k)) fail(`${name}: cella ripetuta ${k}`);
      cells.set(k, { key, year, value: value / divisor, flag });
    }
    for (const g of s.gaps) {
      const k = id(g.slice(0, rule.keys) as string[], g[rule.keys] as number);
      if (cells.has(k)) fail(`${name}: ${k} è sia valore sia lacuna`);
    }
    if (rule.complete && s.gaps.length) fail(`${name}: la spesa non ammette lacune`);
    series[name] = {
      datasetCode: s.datasetCode, label: s.label, unit: s.unit, url: s.url as string, landingUrl: s.landingUrl as string,
      sha256: s.sha256, sourceUpdated: s.sourceUpdated, cells, gaps: s.gaps.length,
    };
  }

  const years = period.to - period.from + 1;
  for (const name of ["exp-pc-gdp", "exp-mio-eur"] as const) {
    const geos = name === "exp-mio-eur" ? ["IT", EU] : [...geoCodes];
    if (series[name].cells.size !== 5 * geos.length * years) fail(`${name}: copertura incompleta`);
    for (const geo of geos) {
      for (let year = period.from; year <= period.to; year++) {
        const get = (fn: string) => series[name].cells.get(id([fn, geo], year))?.value ?? fail(`${name}: manca ${fn}/${geo}/${year}`);
        const gap = Math.abs(Math.round((get("OLD") + get("SRV") - get("OLD_SRV")) * 100));
        if (gap > 1) fail(`${name}: vecchiaia + superstiti non torna per ${geo}/${year}`);
        if (get("TOTAL") < get("OLD_SRV") + get("FAM")) fail(`${name}: il totale è minore delle sue parti per ${geo}/${year}`);
      }
    }
  }
  return { acquiredAt: doc.acquiredAt, period, flags, geographies, series };
}

export const famigliePensioni: FamigliePensioni = parseFamigliePensioni(raw);

function value(data: FamigliePensioni, name: SeriesName, key: string[], year: number): Cell | undefined {
  return data.series[name].cells.get(id(key, year));
}
function need(data: FamigliePensioni, name: SeriesName, key: string[], year: number): Cell {
  return value(data, name, key, year) ?? fail(`${name}: manca ${id(key, year)}`);
}

export function geoLabel(data: FamigliePensioni, code: string): string {
  return COUNTRY_IT[code] ?? data.geographies.find((g) => g.code === code)?.label ?? code;
}

function spending(data: FamigliePensioni, geo: string, year: number) {
  const old = need(data, "exp-pc-gdp", ["OLD_SRV", geo], year);
  const fam = need(data, "exp-pc-gdp", ["FAM", geo], year);
  return {
    geo,
    oldSurvivors: old.value,
    oldAge: need(data, "exp-pc-gdp", ["OLD", geo], year).value,
    survivors: need(data, "exp-pc-gdp", ["SRV", geo], year).value,
    family: fam.value,
    total: need(data, "exp-pc-gdp", ["TOTAL", geo], year).value,
    ratio: old.value / fam.value,
    flag: old.flag ?? fam.flag,
    oldSurvivorsFlag: old.flag,
    familyFlag: fam.flag,
  };
}

export function headline(data: FamigliePensioni, year: number) {
  const mio = (fn: string) => need(data, "exp-mio-eur", [fn, "IT"], year).value;
  return {
    year,
    it: { ...spending(data, "IT", year), oldSurvivorsMioEur: mio("OLD_SRV"), familyMioEur: mio("FAM") },
    eu: spending(data, EU, year),
  };
}

export function amounts(data: FamigliePensioni, geo: "IT" | typeof EU, year: number) {
  const mio = (fn: string) => need(data, "exp-mio-eur", [fn, geo], year).value;
  return { year, oldSurvivorsMioEur: mio("OLD_SRV"), familyMioEur: mio("FAM") };
}

export function ranking(data: FamigliePensioni, year: number) {
  return data.geographies
    .filter((g) => g.code !== EU)
    .map((g) => spending(data, g.code, year))
    .sort((a, b) => b.ratio - a.ratio);
}

export function trend(data: FamigliePensioni, geo: string) {
  const out = [];
  for (let year = data.period.from; year <= data.period.to; year++) out.push({ year, ...spending(data, geo, year) });
  return out;
}

// Spesa per ogni persona della fascia d'età, in rapporto al PIL pro capite:
// (spesa in % del PIL) / (quota della fascia in % della popolazione).
export function perHead(data: FamigliePensioni, year: number) {
  const rows = [];
  for (const g of data.geographies) {
    const elders = value(data, "population-shares", ["PC_Y65_MAX", g.code], year);
    const minors = value(data, "population-shares", ["PC_Y0_17", g.code], year);
    if (!elders || !minors) continue;
    const s = spending(data, g.code, year);
    const perElder = s.oldSurvivors / elders.value;
    const perChild = s.family / minors.value;
    rows.push({ geo: g.code, elders: elders.value, minors: minors.value, perElder, perChild, ratio: perElder / perChild, popFlag: elders.flag ?? minors.flag });
  }
  return rows;
}

export function netComparison(data: FamigliePensioni, year: number) {
  const pick = (geo: string) => {
    const g = (fn: string, ind: string) => need(data, "net-pc-gdp", [fn, ind, geo], year).value;
    return { oldGross: g("OLD_SRV", "GSP_PC_GDP"), oldNet: g("OLD_SRV", "NSP_PC_GDP"), familyGross: g("FAM", "GSP_PC_GDP"), familyNet: g("FAM", "NSP_PC_GDP") };
  };
  return { year, it: pick("IT"), eu: pick(EU) };
}

export function fertility(data: FamigliePensioni) {
  const series = (geo: string) => {
    const rows = [];
    for (let year = data.period.from; year <= data.period.to; year++) {
      const c = value(data, "fertility", [geo], year);
      if (c) rows.push({ year, value: c.value, flag: c.flag });
    }
    return rows;
  };
  return { it: series("IT"), eu: series(EU) };
}

export function fertilityRanking(data: FamigliePensioni, year: number) {
  return data.geographies
    .filter((g) => g.code !== EU)
    .flatMap((g) => {
      const c = value(data, "fertility", [g.code], year);
      return c ? [{ geo: g.code, value: c.value }] : [];
    })
    .sort((a, b) => a.value - b.value);
}

export const COUNTRY_IT: Record<string, string> = {
  EU27_2020: "UE a 27", BE: "Belgio", BG: "Bulgaria", CZ: "Cechia", DK: "Danimarca", DE: "Germania", EE: "Estonia",
  IE: "Irlanda", EL: "Grecia", ES: "Spagna", FR: "Francia", HR: "Croazia", IT: "Italia", CY: "Cipro", LV: "Lettonia",
  LT: "Lituania", LU: "Lussemburgo", HU: "Ungheria", MT: "Malta", NL: "Paesi Bassi", AT: "Austria", PL: "Polonia",
  PT: "Portogallo", RO: "Romania", SI: "Slovenia", SK: "Slovacchia", FI: "Finlandia", SE: "Svezia",
};
