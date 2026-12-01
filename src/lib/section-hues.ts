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
  projects: "var(--series-7)",
  institutions: "var(--chart-category-slate)",
  entities: "var(--chart-category-blue)",
  checks: "var(--series-8)",
  assistant: "var(--series-7)",
  boards: "var(--color-neutral-700)",
  sources: "var(--chart-category-teal)",
  research: "var(--chart-category-magenta)",
  news: "var(--series-2)",
};
