import { once, unpack } from "@/lib/comuni-map/data";
import type { Rgb } from "@/lib/comuni-map/scale";
import { hexToRgb } from "@/lib/comuni-map/scale";

export type GroupId = "tutti" | "regionali" | "intercity" | "alta";
export type MetricId = "ritardo" | "minuti" | "soppresse" | "fermate";
export type Theme = "dark" | "light";
/** Scheduled stops, measured arrivals, late arrivals, cancelled stops, minutes of delay added up. */
export type Cell = readonly [number, number, number, number, number];
type Columns = readonly [Column, Column, Column, Column, Column];
type Column = readonly (number | null)[];

export type Station = Readonly<{ slug: string; name: string; lat: number | null; lon: number | null; region: string | null }>;
export type Ground = Readonly<{
  regions: readonly Readonly<{ code: string; name: string; polygons: readonly (readonly (readonly [number, number])[])[][] }>[];
  borders: readonly (readonly (readonly [number, number])[])[];
  lines: readonly (readonly (readonly [number, number])[])[];
}>;
/** What the page hands to the browser: file names and the figures for the whole country. */
export type TrainFiles = Readonly<{
  ground: string; stations: string; series: Readonly<Record<GroupId, string>>; monthly: Readonly<Record<string, string>>;
  /** First station of each file, in the order of the stations. */
  routes: readonly (readonly [number, string])[];
  years: readonly string[]; months: readonly string[]; days: readonly (readonly [number, number])[];
  italy: Readonly<Record<string, Readonly<Record<GroupId, Cell | null>>>>; italyMonths: readonly Cell[];
}>;
/** A whole year ("2025") or one month ("2025-06"). */
export type Period = string;

const BASE = "/mappe/treni/";
const json = async <T>(file: string): Promise<T> => JSON.parse(new TextDecoder().decode(await unpack(BASE + file))) as T;
const load = <T>(file: string): Promise<T> => once(BASE + file, () => json<T>(file));

export const slugOf = (name: string) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const loadGround = (files: TrainFiles) => load<Ground>(files.ground);
export const loadStations = (files: TrainFiles): Promise<readonly Station[]> => once("treni:stazioni", async () =>
  (await json<[string, number | null, number | null, string | null][]>(files.stations)).map(([name, lat, lon, region]) => ({ slug: slugOf(name), name, lat, lon, region })));
/** One entry per year, in the order of `files.years`. */
export const loadSeries = (files: TrainFiles, group: GroupId) => load<readonly Columns[]>(files.series[group]);
/** One entry per month of the year; 2026 stops in July. */
export const loadMonths = (files: TrainFiles, year: string) => load<readonly Columns[]>(files.monthly[year]!);

/** Direct trains between two stations in one year, by kind of train. The delay is the one on arrival at the second station. */
export type RouteYear = Readonly<{ year: number; kind: number; cell: Cell; over15: number; months: number }>;
/** Every destination of a station that some train reaches without a change. */
export type Departures = ReadonlyMap<number, readonly RouteYear[]>;
export const ROUTE_KINDS = ["regionali", "intercity", "alta", "altri"] as const;
export function readDepartures(c: readonly (readonly number[])[]): Departures {
  const found = new Map<number, RouteYear[]>();
  c[0]?.forEach((to, i) => {
    if (!found.has(to)) found.set(to, []);
    found.get(to)!.push({ year: c[1]![i]!, kind: c[2]![i]!, cell: [c[3]![i]!, c[4]![i]!, c[5]![i]!, c[6]![i]!, c[7]![i]!], over15: c[8]![i]!, months: c[9]![i]! });
  });
  return found;
}
export async function loadDepartures(files: Pick<TrainFiles, "routes">, station: number): Promise<Departures> {
  const [first, file] = files.routes.findLast(([from]) => from <= station)!;
  return readDepartures((await load<readonly (readonly (readonly number[])[])[]>(file))[station - first] ?? []);
}
export type RouteTotal = Readonly<{ cell: Cell; over15: number; months: number }>;
export function routeTotal(rows: readonly RouteYear[] | undefined, year: number, group: GroupId = "tutti"): RouteTotal | null {
  const own = rows?.filter((row) => row.year === year && (group === "tutti" || ROUTE_KINDS[row.kind] === group)) ?? [], cell = addCells(own.map((row) => row.cell));
  return cell && { cell, over15: own.reduce((sum, row) => sum + row.over15, 0), months: own[0]!.months };
}
/** On one route a hundred measured arrivals are enough: they are the same trains, not a whole station. */
export const ROUTE_LEAST = 100, ROUTE_RANKING = 300;

export function cellAt(columns: Columns, station: number): Cell | null {
  return columns[0][station] == null ? null : [columns[0][station]!, columns[1][station]!, columns[2][station]!, columns[3][station]!, columns[4][station]!];
}
export function addCells(cells: Iterable<Cell | null>): Cell | null {
  let sum: [number, number, number, number, number] | null = null;
  for (const cell of cells) if (cell) { sum ??= [0, 0, 0, 0, 0]; for (let k = 0; k < 5; k += 1) sum[k]! += cell[k]!; }
  return sum;
}
export const isMonth = (period: Period) => period.length === 7;
export const yearOf = (period: Period) => period.slice(0, 4);
/** Days the source covers in a period: the divisor of the daily averages. */
export function coveredDays(files: Pick<TrainFiles, "months" | "days">, period: Period): number {
  return files.months.reduce((sum, month, i) => sum + (month.startsWith(period) ? files.days[i]![0] : 0), 0);
}
/** Fewer measured arrivals than this and a percentage says nothing: the station stays grey. */
export const minimumArrivals = (period: Period) => (isMonth(period) ? 25 : 300);
/** The ranking asks for more, so that a handful of trains cannot lead it. */
export const rankingArrivals = (period: Period) => (isMonth(period) ? 250 : 3000);

export function valueOf(metric: MetricId, cell: Cell | null, days: number, least = 0): number | null {
  if (!cell || !cell[0]) return null;
  if (metric === "fermate") return days ? cell[0] / days : null;
  if (cell[1] < Math.max(1, least)) return null;
  if (metric === "ritardo") return (100 * cell[2]) / cell[1];
  if (metric === "minuti") return cell[4] / cell[1];
  return (100 * cell[3]) / cell[0];
}

type Metric = Readonly<{ id: MetricId; label: string; short: string; description: string; top: Readonly<{ near: number; far: number }>; root?: boolean }>;
export const METRICS: readonly Metric[] = [
  { id: "ritardo", label: "Arrivi in ritardo", short: "In ritardo", top: { near: 60, far: 80 },
    description: "Arrivi in stazione con più di 4 minuti di ritardo, sul totale degli arrivi misurati." },
  { id: "minuti", label: "Ritardo medio", short: "Minuti", top: { near: 10, far: 20 },
    description: "Minuti di ritardo per arrivo, in media. Un treno in anticipo conta zero." },
  { id: "soppresse", label: "Fermate soppresse", short: "Soppresse", top: { near: 8, far: 8 },
    description: "Fermate previste dall'orario che il treno non ha fatto, perché cancellato, limitato o deviato." },
  { id: "fermate", label: "Fermate al giorno", short: "Fermate", top: { near: 800, far: 150 }, root: true,
    description: "Treni che prevedono la fermata in stazione, in media al giorno." },
];
export const metricOf = (id: MetricId) => METRICS.find((item) => item.id === id)!;
export const GROUPS: readonly Readonly<{ id: GroupId; label: string }>[] = [
  { id: "tutti", label: "Tutti i treni" }, { id: "regionali", label: "Regionali e metropolitani" }, { id: "intercity", label: "Intercity" }, { id: "alta", label: "Frecce" },
];
const number = (digits: number) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const whole = number(0), one = number(1);
export const integer = (value: number) => whole.format(value);
export function format(metric: MetricId, value: number | null): string {
  if (value === null) return "n.d.";
  if (metric === "minuti") return `${one.format(value)} min`;
  if (metric === "fermate") return value < 10 ? one.format(value) : whole.format(value);
  return `${one.format(value)}%`;
}

/** The scale stays the same in every month and year, so the colours of two periods can be compared. */
export function scaleOf(id: MetricId, group: GroupId, route = false) {
  const metric = metricOf(id), top = group === "intercity" || group === "alta" || (route && id === "fermate") ? metric.top.far : metric.top.near;
  const share = (value: number) => { const t = Math.max(0, Math.min(1, value / top)); return metric.root ? Math.sqrt(t) : t; };
  return { top, share, ticks: [0, 0.25, 0.5, 0.75, 1].map((t) => top * (metric.root ? t * t : t)) };
}
const RAMP = {
  dark: ["#4a6076", "#7b6a86", "#b0607d", "#de5f5f", "#f58148", "#fdb35a", "#ffe7a6"],
  light: ["#f3cfae", "#efac84", "#e58460", "#d25a49", "#b03540", "#841e3a", "#50112f"],
} as const;
export const rampOf = (theme: Theme): readonly string[] => RAMP[theme];
export function colourAt(share: number, theme: Theme): Rgb {
  const stops = RAMP[theme], x = Math.max(0, Math.min(1, share)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  const a = hexToRgb(stops[i]!), b = hexToRgb(stops[i + 1]!);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export type View = Readonly<{ metric: MetricId; period: Period; group: GroupId; region: string | null; station: string | null; from: string | null; to: string | null; solid: boolean }>;
export const DEFAULT_VIEW: View = { metric: "ritardo", period: "2025", group: "tutti", region: null, station: null, from: null, to: null, solid: true };
/** The link is written by people too: anything outside the published values falls back to the first view. Phones open flat, where columns would hide one another. */
export function parseView(search: string, files: Pick<TrainFiles, "years" | "months">, phone = false): View {
  const query = new URLSearchParams(search), pick = <T extends string>(key: string, known: readonly T[], other: T): T => (known.includes(query.get(key) as T) ? (query.get(key) as T) : other);
  const name = (key: string) => { const value = query.get(key); return value && /^[a-z0-9-]{1,80}$/.test(value) ? value : null; };
  const from = name("da"), asked = pick("periodo", [...files.years, ...files.months], DEFAULT_VIEW.period), region = query.get("regione"), look = query.get("vista");
  // Routes are published by year.
  const period = from ? yearOf(asked) : asked;
  return {
    metric: pick("dato", METRICS.map((item) => item.id), DEFAULT_VIEW.metric), period,
    group: isMonth(period) ? "tutti" : pick("treni", GROUPS.map((item) => item.id), "tutti"),
    region: region && /^\d{2}$/.test(region) ? region : null, station: from ? null : name("stazione"), from, to: from ? name("a") : null, solid: look === "2d" ? false : look === "3d" ? true : !phone,
  };
}
export function viewQuery(view: View, phone = false): string {
  const query = new URLSearchParams();
  if (view.metric !== DEFAULT_VIEW.metric) query.set("dato", view.metric);
  if (view.period !== DEFAULT_VIEW.period) query.set("periodo", view.period);
  if (view.group !== "tutti") query.set("treni", view.group);
  if (view.region) query.set("regione", view.region);
  if (view.station) query.set("stazione", view.station);
  if (view.from) query.set("da", view.from);
  if (view.from && view.to) query.set("a", view.to);
  if (view.solid === phone) query.set("vista", view.solid ? "3d" : "2d");
  const text = query.toString();
  return text ? `?${text}` : "";
}
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
export function periodName(period: Period, files: Pick<TrainFiles, "months">): string {
  if (isMonth(period)) return `${MONTHS[Number(period.slice(5)) - 1]} ${yearOf(period)}`;
  const last = files.months.filter((month) => month.startsWith(period)).at(-1)!;
  return last.endsWith("-12") ? period : `gennaio-${MONTHS[Number(last.slice(5)) - 1]} ${period}`;
}
