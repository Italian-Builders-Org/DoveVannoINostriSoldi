import type { MapMetric, RampId } from "@/lib/comuni-map/metrics";

export type Rgb = readonly [number, number, number];
type Ramp = readonly string[];
/** Lightness always moves in one direction, away from the background, so the order reads without the hue. */
const DARK: Record<RampId, Ramp> = {
  brace: ["#33202a", "#5e2030", "#96252f", "#d23c2c", "#f5743d", "#ffb36b", "#ffecc4"],
  mare: ["#1b2c3d", "#1d4560", "#1d6684", "#218da4", "#46b6b8", "#8fdccb", "#e4fbe6"],
  bosco: ["#1c2f2c", "#1f4a40", "#246a52", "#3a8f5f", "#74b663", "#b9d977", "#f6f7bd"],
  viola: ["#2a2440", "#44306b", "#663d95", "#9150b4", "#c26ec4", "#eb9dcb", "#ffe0e4"],
  ocra: ["#2f2823", "#574028", "#83592a", "#b3782d", "#dc9f3f", "#f4c96e", "#fff3c9"],
};
const LIGHT: Record<RampId, Ramp> = {
  brace: ["#f7e3da", "#f6c3ab", "#f09a7d", "#e36a52", "#c63a37", "#93202f", "#561426"],
  mare: ["#dcedee", "#b1dadd", "#7cc0c9", "#469fb3", "#237b9a", "#17567c", "#123456"],
  bosco: ["#e6f0dc", "#c3dfb4", "#94c68b", "#5ea76c", "#358358", "#1d5e48", "#123c35"],
  viola: ["#f1e4f1", "#dfc2e2", "#c598d0", "#a56dba", "#7f479e", "#5a2d7b", "#371b52"],
  ocra: ["#f8edd5", "#f1d59f", "#e3b465", "#cb8f39", "#a56b25", "#784a1e", "#482c17"],
};
const DIVERGING = {
  dark: ["#9fe3f2", "#4fb3d1", "#2b7596", "#37424b", "#a5432f", "#e97545", "#ffc78a"],
  light: ["#0f4c6b", "#2f85a8", "#8fc3d4", "#e6e6e3", "#efab8c", "#cf5540", "#7f1c2b"],
} as const;
const STATE = { dark: ["#2b353c", "#e0a33c", "#f4553a"], light: ["#d6dde2", "#d18d1f", "#b42332"] } as const;
export const EMPTY = { dark: "#20272c", light: "#d9dfe4" } as const;
export type Theme = "dark" | "light";

export const hexToRgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
export const css = ([r, g, b]: Rgb) => `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`;
function along(stops: readonly string[], t: number): Rgb {
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x)), f = x - i;
  const a = hexToRgb(stops[i]!), b = hexToRgb(stops[i + 1]!);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

export type Scale = Readonly<{
  /** Position on the colour ramp, 0 to 1. */
  tone: (value: number) => number;
  colour: (value: number, theme: Theme) => Rgb;
  /** Height, 0 to 1. */
  height: (value: number) => number;
  /** Values at even steps of the ramp, for the legend. */
  ticks: readonly number[];
  sorted: Float64Array;
  /** Values at or above this share the maximum height. */
  cap: number;
  /** "root" when heights follow the square root. */
  growth: "root" | "linear";
  floor: number;
}>;

const quantile = (sorted: ArrayLike<number>, q: number) => {
  const at = (sorted.length - 1) * q, low = Math.floor(at), high = Math.ceil(at);
  return sorted[low]! + (sorted[high]! - sorted[low]!) * (at - low);
};

/**
 * Colour follows the rank, so every shade covers about the same number of
 * places; height follows the value. Diverging metrics keep zero at the centre.
 */
export function buildScale(metric: MapMetric, values: ArrayLike<number | null>, per: boolean): Scale | null {
  const sorted = Float64Array.from(Array.from(values).filter((v): v is number => v !== null && Number.isFinite(v))).sort();
  if (!sorted.length) return null;
  const last = sorted[sorted.length - 1]!, first = sorted[0]!;
  if (metric.unit === "state") {
    const top = Math.max(2, last);
    return {
      tone: (v) => v / top, colour: (v, theme) => hexToRgb(top > 2 ? css2hex(along(ramp(metric, theme), v / top)) : STATE[theme][Math.min(2, Math.max(0, Math.round(v)))]!),
      height: (v) => (top > 2 ? v / top : v === 0 ? 0 : v === 1 ? 0.3 : 0.5), ticks: [0, 1, 2], sorted, cap: top, growth: "linear", floor: 0,
    };
  }
  const rank = (v: number) => {
    let low = 0, high = sorted.length;
    while (low < high) { const mid = (low + high) >> 1; if (sorted[mid]! < v) low = mid + 1; else high = mid; }
    let end = low;
    let top = sorted.length;
    while (end < top) { const mid = (end + top) >> 1; if (sorted[mid]! <= v) end = mid + 1; else top = mid; }
    return sorted.length > 1 ? Math.max(0, Math.min(1, ((low + Math.max(low, end - 1)) / 2) / (sorted.length - 1))) : 0.5;
  };
  const amount = !per && metric.aggregate === "sum" && metric.unit !== "km2";
  if (metric.diverging) {
    const reach = Math.max(quantile(sorted, 0.97), -quantile(sorted, 0.03), 1e-9);
    const tone = (v: number) => 0.5 + 0.5 * Math.max(-1, Math.min(1, v / reach));
    const tall = Math.max(quantile(sorted, 0.997), -quantile(sorted, 0.003), 1e-9);
    return { tone, colour: (v, theme) => along(flip(metric) ? [...DIVERGING[theme]].reverse() : DIVERGING[theme], tone(v)), height: (v) => Math.min(1, Math.abs(v) / tall),
      ticks: [-reach, -reach / 2, 0, reach / 2, reach], sorted, cap: tall, growth: "linear", floor: 0 };
  }
  const floor = metric.fromMinimum ? quantile(sorted, 0.005) : Math.min(0, first);
  const cap = amount ? last : Math.max(quantile(sorted, sorted.length > 200 ? 0.997 : 1), floor + 1e-9);
  const height = (v: number) => { const share = Math.max(0, Math.min(1, (v - floor) / (cap - floor))); return amount ? Math.sqrt(share) : share; };
  return { tone: rank, colour: (v, theme) => along(ramp(metric, theme), rank(v)), height,
    ticks: [0, 0.25, 0.5, 0.75, 1].map((q) => quantile(sorted, q)), sorted, cap, growth: amount ? "root" : "linear", floor };
}
/** For services offered, more is the warm side only when it is less: the poles swap. */
const flip = (metric: MapMetric) => metric.id === "ocServizi";
const css2hex = (rgb: Rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const ramp = (metric: MapMetric, theme: Theme): Ramp => (theme === "dark" ? DARK : LIGHT)[metric.ramp];

/** Colours of the legend bar, left to right. */
export function legendStops(metric: MapMetric, theme: Theme): readonly string[] {
  if (metric.unit === "state") return STATE[theme];
  if (metric.diverging) return flip(metric) ? [...DIVERGING[theme]].reverse() : DIVERGING[theme];
  return ramp(metric, theme);
}
export function rankOf(sorted: Float64Array, value: number): number {
  let low = 0, high = sorted.length;
  while (low < high) { const mid = (low + high) >> 1; if (sorted[mid]! <= value) low = mid + 1; else high = mid; }
  return sorted.length - low + 1;
}
