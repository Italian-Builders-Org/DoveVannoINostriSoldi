import { createElement as h, type ReactElement, type ReactNode } from "react";
import { ImageResponse } from "next/og";
import { BRAND_COLORS, markGeometry } from "@/lib/brand/mark";
import {
  SHARE_FACT_CARD_SIZE,
  SHARE_FACT_COLORS,
  type ShareFactCardParsed,
  type ShareFactVisual,
} from "@/lib/share-fact-card";

const CACHE_CONTROL = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
const MARK = markGeometry("text");
const MARK_SRC = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK.width} ${MARK.height}"><path d="${MARK.stem}" fill="${BRAND_COLORS.green}"/>${MARK.segments
    .map((segment) => `<path d="${segment.d}" fill="${segment.accent ? BRAND_COLORS.red : BRAND_COLORS.green}"/>`)
    .join("")}</svg>`,
).toString("base64")}`;
const TEXT = "#182b3a";
const MUTED = "#536474";
const TRACK = "#e5eaf0";
const CONTEXT = "#8b9aa8";

function box(
  style: Record<string, string | number>,
  ...children: ReactNode[]
): ReactElement {
  return h(
    "div",
    { style: { display: "flex", ...style } },
    ...children.filter((child) => child != null && child !== false),
  );
}

/** The figure fills the width of the card on one line: about .46em per character on 936 px. */
function valueFontSize(value: string): number {
  return Math.max(40, Math.min(200, Math.floor(936 / (value.length * 0.46))));
}

function drawing(visual: ShareFactVisual, value: string, color: string): ReactElement {
  if (visual.kind === "dots") {
    const perRow = visual.of > 10 ? Math.ceil(visual.of / 2) : visual.of;
    const size = Math.floor((936 - (perRow - 1) * 16) / perRow);
    return box(
      { flexDirection: "column", gap: 36 },
      box(
        { flexWrap: "wrap", gap: 16 },
        ...Array.from({ length: visual.of }, (_, index) =>
          box({ width: size, height: size, borderRadius: size, background: index < visual.on ? color : TRACK })),
      ),
      box({ fontSize: 76, fontWeight: 700, letterSpacing: "-0.04em" }, value),
    );
  }
  return box(
    { flexDirection: "column", gap: 40 },
    ...visual.bars.map((bar, index) =>
      box(
        { flexDirection: "column", gap: 14 },
        box(
          { justifyContent: "space-between", alignItems: "flex-end" },
          box({ fontSize: 40 }, bar.label),
          box({ fontSize: 76, fontWeight: 700, lineHeight: 1, letterSpacing: "-0.04em" }, bar.amount),
        ),
        box(
          { width: "100%", height: 52, borderRadius: 26, background: TRACK },
          box({ width: `${bar.width}%`, height: 52, borderRadius: 26, background: index === 0 ? color : CONTEXT }),
        ),
      )),
  );
}

export function createShareFactCardImageResponse(fact: ShareFactCardParsed): ImageResponse {
  const color = SHARE_FACT_COLORS[fact.color ?? "red"];
  const root = box(
    {
      width: "100%",
      height: "100%",
      flexDirection: "column",
      justifyContent: "space-between",
      padding: "64px 72px 60px",
      background: "#fff",
      color: TEXT,
      borderTop: `20px solid ${color}`,
    },
    box({ fontSize: fact.visual ? 68 : 52, fontWeight: 700, lineHeight: 1.15, letterSpacing: "-0.03em" }, fact.title),
    fact.visual
      ? drawing(fact.visual, fact.value, color)
      : box({ fontSize: valueFontSize(fact.value), fontWeight: 700, letterSpacing: "-0.05em", lineHeight: 1, color }, fact.value),
    fact.detail ? box({ fontSize: 40, lineHeight: 1.3 }, fact.detail) : null,
    box(
      { alignItems: "center", gap: 28, borderTop: `2px solid ${TRACK}`, paddingTop: 28 },
      h("img", { src: MARK_SRC, alt: "", height: 104, width: Math.round((104 * MARK.width) / MARK.height) }),
      box(
        { flexDirection: "column", gap: 6, fontSize: 28, color: MUTED },
        box({ fontSize: 34, color: TEXT }, "Fonte: DoveVannoINostriSoldi (DVNS)"),
        box({ color: TEXT }, `${fact.hostLabel}${fact.path === "/" ? "" : fact.path}`),
        fact.source ? box({}, `Dati: ${fact.source}`) : null,
      ),
    ),
  );

  return new ImageResponse(root, {
    width: SHARE_FACT_CARD_SIZE,
    height: SHARE_FACT_CARD_SIZE,
    headers: {
      "Cache-Control": CACHE_CONTROL,
      "Content-Disposition": 'inline; filename="dvns-dato.png"',
    },
  });
}
