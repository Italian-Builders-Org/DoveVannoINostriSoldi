import type { ComuneAnagrafe, ComuniAnagrafeSnapshot } from "@/lib/comuni-anagrafe-contract";

export function binIndex(value: number, max: number, bins: number): number {
  return Math.min(bins - 1, Math.max(0, Math.floor((value / max) * bins)));
}

export function histogram(values: readonly number[], max: number, bins: number): number[] {
  const counts = new Array<number>(bins).fill(0);
  for (const value of values) counts[binIndex(value, max, bins)]! += 1;
  return counts;
}

const STEPS = [10, 20, 30, 40, 60, 80, 100, 120, 160, 200, 300, 400, 600];

export function scaleMax(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const high = (sorted[Math.floor((sorted.length - 1) * 0.95)] ?? 0) * 1.4;
  return STEPS.find((step) => step >= high) ?? STEPS.at(-1)!;
}

export function peerValues(data: ComuniAnagrafeSnapshot, year: number, band: string): number[] {
  const values: number[] = [];
  for (const comune of data.comuni.values()) {
    if (!comune.confrontabile || comune.fascia !== band) continue;
    const item = comune.anni.find((entry) => entry.anno === year);
    if (item?.stato === "Presente" && item.personale! > 0) values.push(item.stipendiPerAbitante!);
  }
  return values;
}

export function neighbours(data: ComuniAnagrafeSnapshot, comune: ComuneAnagrafe, count: number): ComuneAnagrafe[] {
  return [...data.comuni.values()]
    .filter((other) => other.codiceIstat !== comune.codiceIstat && other.confrontabile
      && other.regione === comune.regione && other.fascia === comune.fascia)
    .sort((a, b) => Math.abs(a.abitanti - comune.abitanti) - Math.abs(b.abitanti - comune.abitanti)
      || a.codiceIstat.localeCompare(b.codiceIstat))
    .slice(0, count);
}
