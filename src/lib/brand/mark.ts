/**
 * Geometry of the DVNS mark ("D a spicchi").
 *
 * The mark is a capital D: the stem is what comes in (entrate), the bowl is a
 * half-donut chart of where it goes. Each wedge is a real share of Italian
 * general-government expenditure by function (COFOG, 2024), read from the
 * repository snapshot `src/data/generated/eurostat-cofog-2014-2024.data.json`
 * and checked by `tests/brand-assets.test.mjs`. The first wedge (social
 * protection, the largest function) carries the accent colour.
 *
 * Three optical sizes, like a type family: at small sizes the smallest wedges
 * merge into "altro" (as a well-made chart would group them) and cuts widen.
 * One threshold rule, applied to every context (header, avatars, favicon
 * frames, app icons): micro up to 27 px of mark height, text to 63, display
 * from 64.
 *
 * Units: the mark is drawn 120 units tall (10 modules of 12). Angles are in
 * degrees, clockwise from 12 o'clock, so the bowl runs from 0° to 180°.
 */

export const MARK_SOURCE = {
  dataset: "eurostat-cofog",
  snapshot: "src/data/generated/eurostat-cofog-2014-2024.data.json",
  geo: "IT",
  year: 2024,
  measure: "Spesa delle amministrazioni pubbliche per funzione (COFOG), quota sul totale",
} as const;

/**
 * The mark's two colours, the same on light and dark grounds: each stays
 * above 3:1 (WCAG non-text contrast) on both white and black, so there is no
 * dark-theme variant to keep in sync. They belong to the brand, not to the
 * site palette (`--color-*` tokens), and are shared by <BrandMark> and the
 * asset generator.
 */
export const BRAND_COLORS = {
  /** Stem and wedges: 4.4:1 on white, 4.8:1 on black. */
  green: "#0b8a57",
  /** First wedge (social protection) and the wordmark's question mark: 4.4:1 on white, 4.8:1 on black. */
  red: "#e63027",
} as const;

export type MarkSegment = { code: string; label: string; share: number };

/** Largest functions first (pie-chart convention), "altro" last. Shares in % rounded to 0.1. */
const DISPLAY_SEGMENTS: readonly MarkSegment[] = [
  { code: "GF10", label: "Protezione sociale", share: 42.2 },
  { code: "GF01", label: "Servizi generali, interessi inclusi", share: 15.4 },
  { code: "GF07", label: "Sanità", share: 13.2 },
  { code: "altro", label: "Tutte le altre funzioni", share: 29.2 },
];

export type MarkOptic = "display" | "text" | "micro";

type OpticSpec = {
  /** Outer and inner radius of the bowl. */
  R: number;
  r: number;
  /** Stem width, gap between stem and bowl, width of the cuts between wedges. */
  stem: number;
  gap: number;
  slit: number;
  /** How many named wedges survive before the rest merges into "altro". */
  named: number;
  /**
   * Micro only: the single cut is a horizontal band [top, bottom] in units
   * from the bowl's centre (negative = above). A cut along the ray would be
   * a soft diagonal at 24 px; a horizontal one lands on whole pixel rows.
   */
  cut?: readonly [number, number];
};

/**
 * Display: ≥64 px. Ring 25 vs stem 24: a curved stroke reads thinner than a
 * straight one of the same width, so the bowl is ~4% heavier.
 * Text: 28–63 px. Three wedges, heavier strokes, wider voids. The narrow
 * wedge keeps an inner edge of ≥2 px at 28 px (r 34.5, cuts 7.5): with a
 * thinner ring or wider cuts its inner end becomes a point and reads as "◄".
 * Micro: ≤27 px. Two wedges, accent and the rest, split by a horizontal cut
 * as tall as the stem gap. The cut sits 10 units above the centre: at
 * mid-ring that is 77.2°, the data angle (76.0°) rounded to the pixel row at
 * 24 px (scale 0.2: stem 6, gap 2, ring 6, cut 2 — the inline avatar and the
 * 32 px favicon). The 16 px favicon moves it one row (see generate-icons).
 */
export const MARK_OPTICS: Readonly<Record<MarkOptic, OpticSpec>> = {
  display: { R: 60, r: 35, stem: 24, gap: 6, slit: 6, named: 3 },
  text: { R: 60, r: 34.5, stem: 25.5, gap: 7.5, slit: 7.5, named: 2 },
  micro: { R: 60, r: 30, stem: 30, gap: 10, slit: 10, named: 1, cut: [-15, -5] },
};

export const MARK_HEIGHT = 120;

export function opticForSize(px: number): MarkOptic {
  if (px < 28) return "micro";
  if (px < 64) return "text";
  return "display";
}

export function markSegments(optic: MarkOptic): MarkSegment[] {
  const { named } = MARK_OPTICS[optic];
  const kept = DISPLAY_SEGMENTS.filter((segment) => segment.code !== "altro").slice(0, named);
  const rest = 100 - kept.reduce((sum, segment) => sum + segment.share, 0);
  return [...kept.map((segment) => ({ ...segment })), { code: "altro", label: "Tutte le altre funzioni", share: Math.round(rest * 10) / 10 }];
}

export function markWidth(optic: MarkOptic) {
  const { stem, gap, R } = MARK_OPTICS[optic];
  return stem + gap + R;
}

const fmt = (value: number) => {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? "0" : String(rounded);
};
const rad = (deg: number) => (deg * Math.PI) / 180;
/** Unit vector along the ray at angle t, and the normal pointing clockwise. */
const along = (t: number): [number, number] => [Math.sin(t), -Math.cos(t)];
const normal = (t: number): [number, number] => [Math.cos(t), Math.sin(t)];

/**
 * One wedge of the half-donut. The cut between two wedges is a channel of
 * constant width (both edges offset by slit/2 from the ray), not a thinner
 * angular wedge: that is what keeps cuts even from the inner to the outer edge.
 */
function ringSegment(cx: number, cy: number, R: number, r: number, from: number, to: number, headOffset: number, tailOffset: number) {
  const A = rad(from);
  const B = rad(to);
  const point = (radius: number, angle: number, offset: number, side: 1 | -1) => {
    const [dx, dy] = along(angle);
    const [nx, ny] = normal(angle);
    const t = Math.sqrt(radius * radius - offset * offset);
    return [cx + side * offset * nx + t * dx, cy + side * offset * ny + t * dy] as const;
  };
  const o1 = point(R, A, headOffset, 1);
  const o2 = point(R, B, tailOffset, -1);
  const i2 = point(r, B, tailOffset, -1);
  const i1 = point(r, A, headOffset, 1);
  const large = to - from > 180 ? 1 : 0;
  return (
    `M${fmt(i1[0])} ${fmt(i1[1])}L${fmt(o1[0])} ${fmt(o1[1])}` +
    `A${fmt(R)} ${fmt(R)} 0 ${large} 1 ${fmt(o2[0])} ${fmt(o2[1])}` +
    `L${fmt(i2[0])} ${fmt(i2[1])}A${fmt(r)} ${fmt(r)} 0 ${large} 0 ${fmt(i1[0])} ${fmt(i1[1])}Z`
  );
}

/** Accent above a horizontal cut, the rest below, both cut from the right half-ring. */
function horizontalCut(cx: number, cy: number, R: number, r: number, top: number, bottom: number) {
  const at = (radius: number, dy: number) => cx + Math.sqrt(radius * radius - dy * dy);
  const accent =
    `M${fmt(cx)} ${fmt(cy - r)}L${fmt(cx)} ${fmt(cy - R)}A${fmt(R)} ${fmt(R)} 0 0 1 ${fmt(at(R, top))} ${fmt(cy + top)}` +
    `L${fmt(at(r, top))} ${fmt(cy + top)}A${fmt(r)} ${fmt(r)} 0 0 0 ${fmt(cx)} ${fmt(cy - r)}Z`;
  const rest =
    `M${fmt(at(r, bottom))} ${fmt(cy + bottom)}L${fmt(at(R, bottom))} ${fmt(cy + bottom)}A${fmt(R)} ${fmt(R)} 0 0 1 ${fmt(cx)} ${fmt(cy + R)}` +
    `L${fmt(cx)} ${fmt(cy + r)}A${fmt(r)} ${fmt(r)} 0 0 0 ${fmt(at(r, bottom))} ${fmt(cy + bottom)}Z`;
  return [accent, rest];
}

export type MarkGeometry = {
  optic: MarkOptic;
  width: number;
  height: number;
  stem: string;
  segments: { d: string; from: number; to: number; code: string; accent: boolean }[];
};

/**
 * Paths for one optical size, drawn at (x, y) and scaled by `scale`
 * (1 = 120 units tall). Pixel layouts pass their own scale and offset so
 * stems land on whole pixels.
 */
export function markGeometry(
  optic: MarkOptic,
  { x = 0, y = 0, scale = 1, tune }: { x?: number; y?: number; scale?: number; tune?: Partial<Omit<OpticSpec, "R" | "named">> } = {},
): MarkGeometry {
  // `tune` lets a hand-fitted pixel layout (favicon frames) move stem, gap,
  // cuts and inner radius onto whole pixels. `from`/`to` always report the
  // data angles; the micro cut is the horizontal approximation of the first.
  const spec = { ...MARK_OPTICS[optic], ...tune };
  const R = spec.R * scale;
  const r = spec.r * scale;
  const stem = spec.stem * scale;
  const half = (spec.slit * scale) / 2;
  const cx = x + stem + spec.gap * scale;
  const cy = y + R;
  const shares = markSegments(optic);
  const cut = spec.cut && shares.length === 2 ? horizontalCut(cx, cy, R, r, spec.cut[0] * scale, spec.cut[1] * scale) : null;
  let from = 0;
  const segments = shares.map((segment, index) => {
    // The last wedge ends exactly at 180°: no floating-point gap at the bottom.
    const to = index === shares.length - 1 ? 180 : from + (180 * segment.share) / 100;
    const d = cut ? cut[index] : ringSegment(cx, cy, R, r, from, to, index === 0 ? 0 : half, index === shares.length - 1 ? 0 : half);
    const item = { d, from, to, code: segment.code, accent: index === 0 };
    from = to;
    return item;
  });
  return {
    optic,
    width: (spec.stem + spec.gap + spec.R) * scale,
    height: MARK_HEIGHT * scale,
    stem: `M${fmt(x)} ${fmt(y)}H${fmt(x + stem)}V${fmt(y + 2 * R)}H${fmt(x)}Z`,
    segments,
  };
}
