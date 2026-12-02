/**
 * Name matching for one Comune asked in everyday words («Roma», «comune di Macerata»).
 * The legal name of Rome is «Roma Capitale»: the key drops «Comune di» and «Capitale»
 * so that «Roma» is an exact name, not one of the 42 names containing the word.
 */
export function municipalityNameKey(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("it-IT")
    .replace(/^comune\s+di\s+/u, "").replace(/[^a-z0-9]+/g, " ").trim()
    .replace(/ capitale$/u, "");
}

/** 0 exact, 1 name starting with the words, 2 whole word inside the name, 3 any other containment; null when not matched. */
export function municipalityNameRank(name: string, queryKey: string): 0 | 1 | 2 | 3 | null {
  const key = municipalityNameKey(name);
  if (!key.includes(queryKey)) return null;
  if (key === queryKey) return 0;
  if (key.startsWith(`${queryKey} `)) return 1;
  if (` ${key} `.includes(` ${queryKey} `)) return 2;
  return 3;
}

/** Exact names first, then the closer forms; inside a rank the larger Comune first, then the name. */
export function rankMunicipalityMatches<T>(rows: readonly T[], queryKey: string, name: (row: T) => string, population: (row: T) => number | null) {
  return rows
    .map((row) => ({ row, rank: municipalityNameRank(name(row), queryKey) }))
    .filter((item): item is { row: T; rank: 0 | 1 | 2 | 3 } => item.rank !== null)
    .sort((left, right) => left.rank - right.rank ||
      (population(right.row) ?? -1) - (population(left.row) ?? -1) ||
      name(left.row).localeCompare(name(right.row), "it"));
}
