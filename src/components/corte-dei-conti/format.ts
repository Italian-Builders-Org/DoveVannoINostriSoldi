export const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
export const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
export const two = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });

export function pct(value: number): string {
  return `${two.format(value)}%`;
}

/** Percentuale a un decimale, per etichette e grafici. */
export function pct1(value: number): string {
  return `${one.format(value)}%`;
}

export function day(iso: string | null): string {
  if (!iso) return "n.d.";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}