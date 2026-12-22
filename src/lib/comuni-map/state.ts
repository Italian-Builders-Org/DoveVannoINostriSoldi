import { metricById, type MapMetric } from "@/lib/comuni-map/metrics";
import type { Level } from "@/lib/comuni-map/data";
import type { Direction } from "@/lib/comuni-map/flows";

/** Everything a link must reproduce. */
export type MapView = Readonly<{
  metric: string;
  /** Metric of the colour. Null: same series as the height. Same id as the height: its per-inhabitant series. */
  colour: string | null; year: string; per: boolean; level: Level; solid: boolean;
  region: string | null; people: PeopleBand; selected: string | null;
  /** Only on the payments map: money coming in or going out. */
  direction: Direction;
}>;
export const PEOPLE_BANDS = [
  { id: "tutti", label: "Tutti", from: 0, to: Infinity },
  { id: "fino-5000", label: "Fino a 5.000 abitanti", from: 0, to: 5_000 },
  { id: "5000-20000", label: "Da 5.000 a 20.000", from: 5_000, to: 20_000 },
  { id: "20000-100000", label: "Da 20.000 a 100.000", from: 20_000, to: 100_000 },
  { id: "oltre-100000", label: "Oltre 100.000", from: 100_000, to: Infinity },
] as const;
export type PeopleBand = (typeof PEOPLE_BANDS)[number]["id"];
export const DEFAULT_VIEW: MapView = { metric: "spesa", colour: "spesa", year: "2025", per: false, level: "comuni", solid: false, region: null, people: "tutti", selected: null, direction: "entrano" };

/** A total mostly shows where people live: its colour starts from the amount per inhabitant. */
export const defaultColour = (metric: MapMetric, per: boolean): string | null => (!per && metric.per ? metric.id : null);

/** The payments map keeps only the year, the Region and the place: it has no metric, level or relief. */
export function parseFlowView(search: string): MapView {
  const { year, region, selected, direction } = parseView(search);
  return { ...DEFAULT_VIEW, year, region, direction, selected: selected?.length === 6 ? selected : null };
}
/** Reads a link; anything unknown falls back to the opening view instead of breaking the page. */
export function parseView(search: string): MapView {
  const query = new URLSearchParams(search), metric = metricById(query.get("dato")) ?? metricById(DEFAULT_VIEW.metric)!, colour = metricById(query.get("colore"));
  const per = query.get("per-abitante") === "1" && Boolean(metric.per);
  const year = query.get("anno"), level = query.get("livello"), region = query.get("regione"), selected = query.get("scelto"), people = query.get("abitanti");
  return {
    metric: metric.id,
    colour: query.get("colore") === "altezza" ? null : !colour ? defaultColour(metric, per) : colour.id === metric.id ? defaultColour(metric, per) : colour.id,
    year: year && /^20\d{2}$/u.test(year) ? year : DEFAULT_VIEW.year,
    per,
    level: level === "province" || level === "regioni" ? level : "comuni",
    solid: query.get("vista") === "3d",
    region: region && /^\d{2}$/u.test(region) ? region : null,
    people: PEOPLE_BANDS.find((band) => band.id === people)?.id ?? "tutti",
    selected: selected && /^\d{2,6}$/u.test(selected) ? selected : null,
    direction: query.get("soldi") === "escono" ? "escono" : "entrano",
  };
}
export function viewQuery(view: MapView): string {
  const query = new URLSearchParams();
  if (view.metric !== DEFAULT_VIEW.metric) query.set("dato", view.metric);
  if (view.colour !== defaultColour(metricById(view.metric)!, view.per)) query.set("colore", view.colour ?? "altezza");
  if (view.year !== DEFAULT_VIEW.year) query.set("anno", view.year);
  if (view.per) query.set("per-abitante", "1");
  if (view.level !== "comuni") query.set("livello", view.level);
  if (view.solid) query.set("vista", "3d");
  if (view.direction !== DEFAULT_VIEW.direction) query.set("soldi", view.direction);
  if (view.region) query.set("regione", view.region);
  if (view.people !== "tutti") query.set("abitanti", view.people);
  if (view.selected) query.set("scelto", view.selected);
  const text = query.toString();
  return text ? `?${text}` : "";
}
