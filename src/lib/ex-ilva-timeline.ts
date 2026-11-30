/**
 * Time scale of the plant model: every key year takes the same room, the gaps
 * between them are compressed (1.5 key years at most, however long).
 */
export type TimeScale = {
  first: number;
  last: number;
  total: number;
  /** Left edge of a year. */
  start(year: number): number;
  centre(year: number): number;
  yearAt(position: number): number;
};

const QUIET_YEAR = 0.3;
const LONGEST_GAP = 1.5;

export function timeScale(first: number, last: number, keyYears: ReadonlySet<number>): TimeScale {
  const weight = new Map<number, number>();
  for (let year = first; year <= last; ) {
    if (keyYears.has(year)) {
      weight.set(year, 1);
      year += 1;
      continue;
    }
    let end = year;
    while (end + 1 <= last && !keyYears.has(end + 1)) end += 1;
    const share = Math.min(QUIET_YEAR, LONGEST_GAP / (end - year + 1));
    for (; year <= end; year += 1) weight.set(year, share);
  }
  const edge = new Map<number, number>();
  let total = 0;
  for (let year = first; year <= last; year += 1) {
    edge.set(year, total);
    total += weight.get(year)!;
  }
  const clamp = (year: number) => Math.min(last, Math.max(first, year));
  return {
    first,
    last,
    total,
    start: (year) => (year > last ? total : edge.get(clamp(year))!),
    centre: (year) => edge.get(clamp(year))! + weight.get(clamp(year))! / 2,
    yearAt(position) {
      for (let year = first; year < last; year += 1) if (position < edge.get(year + 1)!) return year;
      return last;
    },
  };
}
