/**
 * Categorical fills for additive institutional compositions, in the same
 * hue order as the --series-* data palette (blue, orange, teal, gold, magenta,
 * green, violet) plus slate for the remainder.
 * Product CTA colour stays out of these category tokens.
 */
export const INSTITUTIONAL_CATEGORY_COLORS = [
  "var(--chart-category-blue)",
  "var(--chart-category-orange)",
  "var(--chart-category-teal)",
  "var(--chart-category-amber)",
  "var(--chart-category-magenta)",
  "var(--chart-category-green)",
  "var(--chart-category-purple)",
  "var(--chart-category-slate)",
] as const;

export function institutionalCategoryColor(index: number): string {
  return INSTITUTIONAL_CATEGORY_COLORS[index % INSTITUTIONAL_CATEGORY_COLORS.length]!;
}
