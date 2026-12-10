const italianCollator = new Intl.Collator("it");

function isPureAscii(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 127) return false;
  }
  return true;
}

/**
 * Name matching for one Comune asked in everyday words («Roma», «comune di Macerata»).
 * The legal name of Rome is «Roma Capitale»: the key drops «Comune di» and «Capitale»
 * so that «Roma» is an exact name, not one of the 42 names containing the word.
 */
export function municipalityNameKey(value: string): string {
  const folded = isPureAscii(value)
    ? value.toLowerCase()
    : value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("it-IT");
  return folded
    .replace(/^comune\s+di\s+/u, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/ capitale$/u, "");
}

/** Rank a pre-normalized key against an already-normalized queryKey. */
export function rankMunicipalityKey(key: string, queryKey: string): 0 | 1 | 2 | 3 | null {
  const pos = key.indexOf(queryKey);
  if (pos === -1) return null;
  if (key.length === queryKey.length) return 0;
  if (pos === 0 && key.charCodeAt(queryKey.length) === 32) return 1;
  // Whole word inside the name: check boundaries around any occurrence of queryKey.
  let idx = pos;
  const qLen = queryKey.length;
  const kLen = key.length;
  while (idx !== -1) {
    const leftOk = idx === 0 || key.charCodeAt(idx - 1) === 32;
    const rightOk = idx + qLen === kLen || key.charCodeAt(idx + qLen) === 32;
    if (leftOk && rightOk) return 2;
    idx = key.indexOf(queryKey, idx + 1);
  }
  return 3;
}

/** 0 exact, 1 name starting with the words, 2 whole word inside the name, 3 any other containment; null when not matched. */
export function municipalityNameRank(name: string, queryKey: string): 0 | 1 | 2 | 3 | null {
  return rankMunicipalityKey(municipalityNameKey(name), queryKey);
}

/** Exact names first, then the closer forms; inside a rank the larger Comune first, then the name. */
export function rankMunicipalityMatches<T>(
  rows: readonly T[],
  queryKey: string,
  name: (row: T) => string,
  population: (row: T) => number | null,
) {
  const matched: Array<{ row: T; rank: 0 | 1 | 2 | 3 }> = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const rank = municipalityNameRank(name(row), queryKey);
    if (rank !== null) matched.push({ row, rank });
  }
  return matched.sort((left, right) => left.rank - right.rank ||
    (population(right.row) ?? -1) - (population(left.row) ?? -1) ||
    italianCollator.compare(name(left.row), name(right.row)));
}

/** Rank matches using precomputed normalized keys without re-running Unicode normalization. */
export function rankPrecomputedMunicipalityMatches<T>(
  rows: readonly T[],
  keys: readonly string[],
  queryKey: string,
  name: (row: T) => string,
  population: (row: T) => number | null,
  predicate?: (row: T) => boolean,
): Array<{ row: T; rank: 0 | 1 | 2 | 3 }> {
  const matched: Array<{ row: T; rank: 0 | 1 | 2 | 3 }> = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (predicate && !predicate(row)) continue;
    const rank = rankMunicipalityKey(keys[i], queryKey);
    if (rank !== null) matched.push({ row, rank });
  }
  return matched.sort((left, right) => left.rank - right.rank ||
    (population(right.row) ?? -1) - (population(left.row) ?? -1) ||
    italianCollator.compare(name(left.row), name(right.row)));
}
