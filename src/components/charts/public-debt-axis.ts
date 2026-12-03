const billions = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

/** Y-axis tick of the public debt chart: whole billions ("3.210 mld"), one short line. */
export function debtAxisLabel(euro: number): string {
  return `${billions.format(Math.round(euro / 1_000_000_000))} mld`;
}
