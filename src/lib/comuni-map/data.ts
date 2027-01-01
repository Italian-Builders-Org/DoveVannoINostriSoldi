import { decodeComuniGeometry, type ComuniGeometry } from "@/lib/comuni-map/geometry";

/** Values of one series: Comuni, provinces, Regions, Italy, and how many Comuni have the figure. */
export type Series = Readonly<{
  c: readonly (number | null)[]; p?: readonly (number | null)[]; pn?: readonly number[];
  r?: readonly (number | null)[]; rn?: readonly number[]; i?: number | null; n: number;
}>;
export type YearSeries = Series & Readonly<{ per?: Series }>;
export type MetricData = Readonly<{ id: string; years: Readonly<Record<string, YearSeries>> }>;
export type Level = "comuni" | "province" | "regioni";
export type Unit = Readonly<{ code: string; name: string; sign?: string; region?: number }>;
export type Comune = Readonly<{ istat: string; name: string; province: number; region: number; ipa: string | null; population: number | null; surface: number; altitude: number | null; coastal: boolean }>;
export type Listing = Readonly<{ comuni: readonly Comune[]; provinces: readonly Unit[]; regions: readonly Unit[] }>;
export type Sheet = Readonly<{
  v: Readonly<Record<string, readonly (readonly (number | null)[])[]>>;
  irpef: Readonly<{ bande: readonly (number | null)[]; dipendente: number | null; pensione: number | null; autonomo: number | null }> | null;
  indice: readonly (number | string | null)[];
  crisi: readonly (readonly ["D" | "R", readonly number[], string])[] | null;
}>;
/** What the page hands to the browser: file names only, the numbers are loaded when needed. */
export type MapFiles = Readonly<{
  geometry: string; listing: string; values: Readonly<Record<string, string>>; sheets: Readonly<Record<string, string>>;
  years: Readonly<Record<string, readonly string[]>>; openYearUntil: string;
}>;

const BASE = "/mappe/comuni/";

/** Reads a packed file by its full path. */
export async function unpack(path: string): Promise<ArrayBuffer> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const data = await response.arrayBuffer(), head = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  // Some hosts send .gz files already decompressed: the first two bytes say which one arrived.
  if (head[0] !== 0x1f || head[1] !== 0x8b) return data;
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
const json = async <T>(file: string): Promise<T> => JSON.parse(new TextDecoder().decode(await unpack(BASE + file))) as T;

const memory = new Map<string, Promise<unknown>>();
/** One request per file; a failed one is forgotten, so the reader can try again. */
export function once<T>(file: string, load: () => Promise<T>): Promise<T> {
  let known = memory.get(file) as Promise<T> | undefined;
  if (!known) { known = load(); memory.set(file, known); known.catch(() => memory.delete(file)); }
  return known;
}

/** Any other packed JSON of the map, kept in memory like the rest. */
export const loadFile = <T>(file: string): Promise<T> => once(file, () => json<T>(file));

type RawListing = { rows: [string, string, number, number, string | null, number | null, number, number | null, 0 | 1][]; provinces: Unit[]; regions: Unit[] };
export const loadListing = (files: MapFiles): Promise<Listing> => once(files.listing, async () => {
  const raw = await json<RawListing>(files.listing);
  return { provinces: raw.provinces, regions: raw.regions, comuni: raw.rows.map(([istat, name, province, region, ipa, population, surface, altitude, coastal]) => ({ istat, name, province, region, ipa, population, surface, altitude, coastal: coastal === 1 })) };
});
export const loadGeometry = (files: MapFiles, listing: Listing): Promise<ComuniGeometry> => once(files.geometry, async () =>
  decodeComuniGeometry(await unpack(BASE + files.geometry), listing.comuni.map((item) => item.province), listing.comuni.map((item) => item.region)));
export const loadMetric = (files: MapFiles, id: string): Promise<MetricData> => once(files.values[id]!, () => json<MetricData>(files.values[id]!));
export const loadSheet = (files: MapFiles, province: string, istat: string): Promise<Sheet | null> => once(files.sheets[province]!, () => json<{ comuni: Record<string, Sheet> }>(files.sheets[province]!)).then((data) => data.comuni[istat] ?? null);

/** The metric's own year closest to the one asked, never later when an earlier one exists. */
export function yearFor(years: readonly string[], wanted: string): string {
  if (years.includes(wanted)) return wanted;
  const before = years.filter((year) => Number(year) < Number(wanted));
  return before.length ? before[before.length - 1]! : years[0]!;
}
export const seriesOf = (data: MetricData, year: string, per: boolean): Series => { const entry = data.years[year]!; return per && entry.per ? entry.per : entry; };
export function valuesAt(series: Series, level: Level): readonly (number | null)[] {
  return level === "comuni" ? series.c : (level === "province" ? series.p : series.r) ?? [];
}
export const normalise = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/gu, "").toLocaleLowerCase("it-IT").replace(/[^a-z0-9]+/gu, " ").trim();
