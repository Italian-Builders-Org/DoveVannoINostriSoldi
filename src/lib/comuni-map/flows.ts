import { loadFile, yearFor, type Listing } from "@/lib/comuni-map/data";

/**
 * Who pays the Comuni and whom they pay. Only the groups with a place on the
 * map become moving dots; the others stay in the list beside it, so that the
 * two columns always add up to the SIOPE total.
 */
export type Direction = "entrano" | "escono";
export type InGroup = "tributi" | "tariffe" | "stato" | "regione" | "enti" | "ue" | "privati" | "patrimonio" | "prestiti" | "tesoreria" | "giri" | "altro";
export type OutGroup = "fornitori" | "opere" | "personale" | "famiglie" | "imprese" | "associazioni" | "enti" | "stato" | "regione" | "banche" | "tesoreria" | "giri" | "altro";
/** Groups drawn on the map. "contratti" are ANAC awards, not SIOPE payments. */
export type Lane = "stato" | "regione" | "ue" | "contratti";

export type FlowFiles = Readonly<{ summary: string; sheets: Readonly<Record<string, string>>; years: readonly string[]; contractYears: readonly string[]; dot: number; openYearUntil: string }>;
type ContractTotals = readonly [count: number, seat: number, abroad: number, unknown: number, several: number];
export type FlowYear = Readonly<{
  months: number; inP: readonly number[][]; inR: readonly number[][]; outP: readonly number[][]; outR: readonly number[][];
  "in-stato": readonly number[][]; inMonth: readonly number[]; outMonth: readonly number[]; "in-regione": readonly number[][]; "in-ue": readonly number[][]; "out-stato": readonly number[][]; "out-regione": readonly number[][];
  /** Pairs: Comune that buys, Comune where the winner has its office. */
  contracts?: readonly number[][]; contractTotals?: Readonly<{ p: readonly ContractTotals[]; r: readonly ContractTotals[] }>;
}>;
export type FlowSummary = Readonly<{ in: readonly InGroup[]; out: readonly OutGroup[]; dot: number; years: Readonly<Record<string, FlowYear>> }>;
export type Contracts = Readonly<{ n: number; abroad: number; unknown: number; several: number; top: readonly (readonly [index: number, euro: number, count: number])[]; rest: readonly [places: number, euro: number, count: number] }>;
export type PlaceFlows = Readonly<Record<string, Readonly<{ in: readonly number[] | null; out: readonly number[] | null; contracts?: Contracts }>>>;

export const loadFlowSummary = (files: FlowFiles): Promise<FlowSummary> => loadFile<FlowSummary>(files.summary);
export const loadPlaceFlows = (files: FlowFiles, province: string, istat: string): Promise<PlaceFlows | null> =>
  loadFile<{ comuni: Record<string, PlaceFlows> }>(files.sheets[province]!).then((data) => data.comuni[istat] ?? null);
export const flowYear = (files: FlowFiles, wanted: string) => yearFor(files.years, wanted);

export const IN_LABELS: Readonly<Record<InGroup, string>> = {
  stato: "Stato", regione: "Regione", ue: "Unione europea ed estero", tributi: "Imposte e tasse comunali", tariffe: "Tariffe, multe, affitti e dividendi", enti: "Altri enti locali e sanitari",
  privati: "Contributi di famiglie e imprese", patrimonio: "Vendite, permessi di costruire e crediti", prestiti: "Mutui e prestiti", tesoreria: "Anticipi del tesoriere", giri: "Giri contabili e conto terzi", altro: "Altro e da regolarizzare",
};
export const OUT_LABELS: Readonly<Record<OutGroup, string>> = {
  fornitori: "Fornitori di beni e servizi", opere: "Opere, terreni e attrezzature", personale: "Personale", famiglie: "Famiglie", imprese: "Contributi a imprese e partecipate", associazioni: "Associazioni e terzo settore",
  enti: "Altri enti locali e sanitari", stato: "Stato, con IVA e ritenute", regione: "Regione, con l'IRAP", banche: "Banche: rate e interessi", tesoreria: "Restituzione al tesoriere", giri: "Giri contabili e conto terzi", altro: "Altro e da regolarizzare",
};
export const LANE_LABELS: Readonly<Record<Lane, string>> = { stato: "Stato", regione: "Regione", ue: "Unione europea ed estero", contratti: "Contratti ai fornitori" };
/** Accounting moves that bring no new money and buy nothing: listed last, whatever their size. */
const LAST = new Set<string>(["tesoreria", "giri", "altro"]);

export type FlowRow = Readonly<{ id: string; label: string; euro: number; lane: Lane | null }>;
export function flowRows(summary: FlowSummary, direction: Direction, values: readonly number[]): FlowRow[] {
  const inbound = direction === "entrano", names: readonly string[] = inbound ? summary.in : summary.out;
  const lanes: readonly string[] = inbound ? ["stato", "regione", "ue"] : ["stato", "regione"];
  return names.map((id, at) => ({ id, label: inbound ? IN_LABELS[id as InGroup] : OUT_LABELS[id as OutGroup], euro: values[at]!, lane: lanes.includes(id) ? (id as Lane) : null }))
    .filter((row) => row.euro !== 0)
    .sort((a, b) => Number(LAST.has(a.id)) - Number(LAST.has(b.id)) || b.euro - a.euro);
}
export const sumRows = (rows: readonly (readonly number[])[]): number[] => rows.reduce<number[]>((sum, row) => row.map((value, at) => value + (sum[at] ?? 0)), []);

/** Where the Regions pay from: the chief town, or Trento and Bolzano for their own autonomous province. */
const SEATS: Readonly<Record<string, string>> = {
  "01": "Torino", "02": "Aosta", "03": "Milano", "04": "Trento", "05": "Venezia", "06": "Trieste", "07": "Genova", "08": "Bologna", "09": "Firenze", "10": "Perugia",
  "11": "Ancona", "12": "Roma", "13": "L'Aquila", "14": "Campobasso", "15": "Napoli", "16": "Bari", "17": "Potenza", "18": "Catanzaro", "19": "Palermo", "20": "Cagliari",
};
export type Seats = Readonly<{ rome: number; of: (comune: number) => number; all: readonly Readonly<{ index: number; name: string }>[] }>;
export function regionalSeats(listing: Listing): Seats {
  const find = (region: number, name: string) => {
    const index = listing.comuni.findIndex((item) => item.region === region && item.name.split("/")[0]!.replace("’", "'").toLowerCase().startsWith(name.toLowerCase()) && (item.name.length === name.length || /^\W/u.test(item.name.slice(name.length))));
    if (index < 0) throw new Error(`Capoluogo assente: ${name}`);
    return index;
  };
  const byRegion = listing.regions.map((item, region) => find(region, SEATS[item.code]!));
  const alpine = listing.regions.findIndex((item) => item.code === "04"), bolzano = find(alpine, "Bolzano"), bolzanoProvince = listing.comuni[bolzano]!.province;
  return {
    rome: byRegion[listing.regions.findIndex((item) => item.code === "12")]!,
    of: (comune) => (listing.comuni[comune]!.province === bolzanoProvince ? bolzano : byRegion[listing.comuni[comune]!.region]!),
    all: [...byRegion.map((index, at) => ({ index, name: listing.regions[at]!.name.split("/")[0]! })), { index: bolzano, name: "Bolzano" }],
  };
}

/** A round trip of one dot: from, to, when it leaves (in months). ABROAD stands for a point outside the country. */
export const ABROAD = -1;
export type Dot = Readonly<{ lane: Lane; from: number; to: number; at: number; bend: number }>;
/** Same number for the same dot at every visit, so that a paused picture can be shared. */
export function scatter(seed: number): number { let x = (seed + 0x9e3779b9) | 0; x = Math.imul(x ^ (x >>> 16), 0x21f0aaad); x = Math.imul(x ^ (x >>> 15), 0x735a2d97); return ((x ^ (x >>> 15)) >>> 0) / 2 ** 32; }

export function nationalDots(year: FlowYear, direction: Direction, seats: Seats, included: (comune: number) => boolean): Dot[] {
  const dots: Dot[] = [];
  const add = (lane: Lane, from: number, to: number, month: number) => dots.push({ lane, from, to, at: month + scatter(dots.length * 2 + 1), bend: 0.6 + scatter(dots.length * 2) * 0.8 });
  const inbound = direction === "entrano";
  for (const lane of ["stato", "regione", "ue"] as const) {
    if (!inbound && lane === "ue") continue;
    (inbound ? year[`in-${lane}`] : year[`out-${lane as "stato" | "regione"}`]).forEach((list, month) => { for (const comune of list) {
      if (!included(comune)) continue;
      const other = lane === "stato" ? seats.rome : lane === "regione" ? seats.of(comune) : ABROAD;
      add(lane, inbound ? other : comune, inbound ? comune : other, month);
    } });
  }
  if (!inbound) year.contracts?.forEach((list, month) => { for (let k = 0; k < list.length; k += 2) if (included(list[k]!)) add("contratti", list[k]!, list[k + 1]!, month); });
  return dots.sort((a, b) => a.at - b.at);
}

/** A line on the national map: every payment between two provinces, or from abroad to one. */
export type Line = Readonly<{ lane: Lane; from: number; to: number; count: number }>;
/**
 * Joins the dots into one line per province, so that the weight of a line can be
 * read. Regional money and contracts inside a province stay loose: their way is
 * too short for a line.
 */
export function bundle(dots: readonly Dot[], provinceOf: (comune: number) => number, chief: (province: number) => number): { lines: Line[]; dots: Dot[] } {
  const lines = new Map<string, { lane: Lane; from: number; to: number; count: number }>();
  const anchor = (comune: number) => (comune === ABROAD ? comune : chief(provinceOf(comune)));
  const joined = dots.map((dot) => {
    if (dot.lane === "regione" || (dot.from !== ABROAD && dot.to !== ABROAD && provinceOf(dot.from) === provinceOf(dot.to))) return dot;
    const from = anchor(dot.from), to = anchor(dot.to), key = `${dot.lane} ${from} ${to}`, line = lines.get(key);
    if (line) line.count += 1; else lines.set(key, { lane: dot.lane, from, to, count: 1 });
    return { ...dot, from, to, bend: 1 };
  });
  return { lines: [...lines.values()].sort((a, b) => a.count - b.count), dots: joined };
}

export type Route = Readonly<{ lane: Lane; from: number; to: number; euro: number; count?: number }>;
/** The routes of one Comune, largest first. */
export function placeRoutes(flows: PlaceFlows[string], summary: FlowSummary, comune: number, direction: Direction, seats: Seats): Route[] {
  const inbound = direction === "entrano", values = inbound ? flows.in : flows.out, names: readonly string[] = inbound ? summary.in : summary.out, routes: Route[] = [];
  for (const lane of inbound ? (["stato", "regione", "ue"] as const) : (["stato", "regione"] as const)) {
    const euro = values?.[names.indexOf(lane)] ?? 0, other = lane === "stato" ? seats.rome : lane === "regione" ? seats.of(comune) : ABROAD;
    if (euro > 0) routes.push({ lane, from: inbound ? other : comune, to: inbound ? comune : other, euro });
  }
  if (!inbound) for (const [to, euro, count] of flows.contracts?.top ?? []) routes.push({ lane: "contratti", from: comune, to, euro, count });
  return routes.sort((a, b) => b.euro - a.euro);
}
const NICE = [1, 2, 5];
/** A round amount per dot that gives about `wanted` dots. */
export function dotValue(total: number, wanted: number): number {
  const raw = Math.max(1, total / wanted), power = 10 ** Math.floor(Math.log10(raw));
  return (NICE.find((step) => step * power >= raw) ?? 10) * power;
}
export function placeDots(routes: readonly Route[], value: number): Dot[] {
  const dots: Dot[] = [];
  routes.forEach((route, line) => { const count = Math.round(route.euro / value); for (let k = 0; k < count; k += 1) dots.push({ lane: route.lane, from: route.from, to: route.to, at: ((k + scatter(line * 997 + 7)) / count) * 12, bend: 1 }); });
  return dots.sort((a, b) => a.at - b.at);
}
