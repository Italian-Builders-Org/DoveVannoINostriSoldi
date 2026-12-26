import type { ParlamentariRedditiSnapshot } from "@/lib/parlamentari-redditi";

export const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
export const euro = (value: number | null) => (value === null ? "n.d." : `${integer.format(value)} €`);

export function kpiForYear(
  years: ParlamentariRedditiSnapshot["yearKpis"],
  year: number,
) {
  return years.find((row) => row.declarationYear === year);
}
export const signedEuro = (value: number) => {
  const text = integer.format(Math.abs(value));
  if (value > 0) return `+${text} €`;
  if (value < 0) return `−${text} €`;
  return `${text} €`;
};
