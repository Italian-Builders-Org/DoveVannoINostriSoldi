/**
 * Visitor-driven share cards: a square fact image visitors can download
 * and post, so sharing is intrinsic to the product rather than manual
 * social posting by the maintainers.
 */

import { PUBLIC_SITE_URL } from "@/lib/site";

export const SHARE_FACT_CARD_SIZE = 1080;

const TITLE_MAX = 80;
const VALUE_MAX = 48;
const DETAIL_MAX = 180;
const SOURCE_MAX = 100;
const PATH_MAX = 120;
const PATH_RE = /^\/[a-z0-9/_-]*$/i;

/** The site's chart colours in light mode (design-system.css): the shared image has no CSS variables. */
export const SHARE_FACT_COLORS = {
  red: "#b42332",
  blue: "#2f6fb5",
  orange: "#cc6020",
  teal: "#13968a",
  ochre: "#ad8200",
  violet: "#6d55c9",
} as const;
export type ShareFactColor = keyof typeof SHARE_FACT_COLORS;

export type ShareFactBar = Readonly<{ label: string; amount: string; /** 1 to 100, the longest is 100. */ width: number }>;
/** The drawing of the card: two amounts side by side, or «1 in 18». */
export type ShareFactVisual =
  | Readonly<{ kind: "bars"; bars: readonly [ShareFactBar, ShareFactBar] }>
  | Readonly<{ kind: "dots"; on: number; of: number }>;

export type ShareFactCardInput = {
  title: string;
  value: string;
  detail?: string;
  source?: string;
  /** Page path on the public site, e.g. `/debito`. */
  path: string;
  color?: ShareFactColor;
  visual?: ShareFactVisual;
};

export type ShareFactCardParsed = {
  title: string;
  value: string;
  detail: string | null;
  source: string | null;
  path: string;
  pageUrl: string;
  hostLabel: string;
  color: ShareFactColor | null;
  visual: ShareFactVisual | null;
};

export class ShareFactCardError extends Error {
  readonly code: "invalid_params";

  constructor(message: string) {
    super(message);
    this.name = "ShareFactCardError";
    this.code = "invalid_params";
  }
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function requireField(raw: string | null, label: string, max: number): string {
  if (raw == null) {
    throw new ShareFactCardError(`missing_${label}`);
  }
  const value = collapseWhitespace(raw);
  if (!value) {
    throw new ShareFactCardError(`empty_${label}`);
  }
  if (value.length > max) {
    throw new ShareFactCardError(`${label}_too_long`);
  }
  return value;
}

function optionalField(raw: string | null, label: string, max: number): string | null {
  if (raw == null) return null;
  const value = collapseWhitespace(raw);
  if (!value) return null;
  if (value.length > max) {
    throw new ShareFactCardError(`${label}_too_long`);
  }
  return value;
}

function parsePath(raw: string | null): string {
  const path = requireField(raw ?? "/", "path", PATH_MAX);
  if (!PATH_RE.test(path) || path.includes("//")) {
    throw new ShareFactCardError("invalid_path");
  }
  return path === "" ? "/" : path;
}

function parseColor(raw: string | null): ShareFactColor | null {
  if (raw === null) return null;
  if (!Object.hasOwn(SHARE_FACT_COLORS, raw)) throw new ShareFactCardError("invalid_color");
  return raw as ShareFactColor;
}

function parseCount(raw: string | undefined, max: number): number {
  const value = /^\d{1,3}$/.test(raw ?? "") ? Number(raw) : 0;
  if (value < 1 || value > max) throw new ShareFactCardError("invalid_visual");
  return value;
}

function parseVisual(raw: string | null): ShareFactVisual | null {
  if (raw === null) return null;
  const [kind, ...parts] = raw.split(";");
  if (kind === "dots" && parts.length === 2) {
    const of = parseCount(parts[1], 20);
    return { kind, on: parseCount(parts[0], of), of };
  }
  if (kind === "bars" && parts.length === 6) {
    const bar = (at: number): ShareFactBar => ({
      label: requireField(parts[at], "label", 32),
      amount: requireField(parts[at + 1], "amount", 16),
      width: parseCount(parts[at + 2], 100),
    });
    return { kind, bars: [bar(0), bar(3)] };
  }
  throw new ShareFactCardError("invalid_visual");
}

function serializeVisual(visual: ShareFactVisual): string {
  return visual.kind === "dots"
    ? `dots;${visual.on};${visual.of}`
    : `bars;${visual.bars.map((bar) => `${bar.label};${bar.amount};${bar.width}`).join(";")}`;
}

export function parseShareFactCardSearchParams(
  params: URLSearchParams,
): ShareFactCardParsed {
  const title = requireField(params.get("title"), "title", TITLE_MAX);
  const value = requireField(params.get("value"), "value", VALUE_MAX);
  const detail = optionalField(params.get("detail"), "detail", DETAIL_MAX);
  const source = optionalField(params.get("source"), "source", SOURCE_MAX);
  const path = parsePath(params.get("path"));
  const pageUrl = new URL(path, PUBLIC_SITE_URL).toString();
  const hostLabel = new URL(PUBLIC_SITE_URL).host.replace(/^www\./, "");

  const color = parseColor(params.get("color"));
  const visual = parseVisual(params.get("visual"));

  return { title, value, detail, source, path, pageUrl, hostLabel, color, visual };
}

export function buildShareFactCardPath(input: ShareFactCardInput): string {
  const params = new URLSearchParams();
  params.set("title", collapseWhitespace(input.title));
  params.set("value", collapseWhitespace(input.value));
  if (input.detail?.trim()) params.set("detail", collapseWhitespace(input.detail));
  if (input.source?.trim()) params.set("source", collapseWhitespace(input.source));
  params.set("path", input.path.trim() || "/");
  if (input.color) params.set("color", input.color);
  if (input.visual) params.set("visual", serializeVisual(input.visual));
  // Validate before exposing the URL to the client.
  parseShareFactCardSearchParams(params);
  return `/api/share/card?${params.toString()}`;
}

export function buildShareFactMessage(input: ShareFactCardInput, pageUrl?: string): string {
  const parsed = parseShareFactCardSearchParams(
    new URLSearchParams({
      title: input.title,
      value: input.value,
      ...(input.detail ? { detail: input.detail } : {}),
      ...(input.source ? { source: input.source } : {}),
      path: input.path,
    }),
  );
  const url = pageUrl ?? parsed.pageUrl;
  const detailLine = parsed.detail ? ` ${parsed.detail}` : "";
  return (
    `${parsed.title}: ${parsed.value}.${detailLine} ` +
    `Fonte e dettaglio su Dove Vanno I Nostri Soldi: ${url}`
  ).replace(/\s+/g, " ").trim();
}
