import type { CSSProperties } from "react";
import type { NavIcon } from "@/lib/site-navigation";

/**
 * One hue per section of the menu, from the data palette (design-system.css):
 * the section icon wears it in the menu and in the «Altro in» ending, so a
 * reader can tell where they are by colour as well as by name. Never the
 * action red. Text keeps the text tokens; only icons and small marks are tinted.
 */
export const SECTION_HUES: Record<NavIcon, string> = {
  home: "var(--color-neutral-700)",
  money: "var(--series-1)",
  business: "var(--series-2)",
  education: "var(--series-3)",
  society: "var(--series-5)",
  economy: "var(--series-4)",
  map: "var(--series-6)",
  projects: "var(--chart-category-amber)",
  institutions: "var(--series-7)",
  entities: "var(--chart-category-slate)",
  checks: "var(--series-8)",
  // DVNS Appalti: the teal of the services in its charts.
  receipt: "var(--series-3)",
  assistant: "var(--series-7)",
  sources: "var(--chart-category-teal)",
  research: "var(--chart-category-magenta)",
  // Fiscal what-if tools: same hue as Economia, the topic they model.
  simulators: "var(--series-4)",
  news: "var(--series-2)",
};

/** Inline style that tints a block's data marks (bars, map) with a section hue. */
export function sectionHue(icon: NavIcon): CSSProperties {
  return { "--chart-data-primary": SECTION_HUES[icon] } as CSSProperties;
}
