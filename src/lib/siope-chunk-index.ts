import "server-only";

/**
 * The SIOPE archives hold up to 334,000 rows in chunks of a thousand. Reading
 * them all to find one Region exceeds the MCP deadline, so a committed index
 * says which chunks can contain a match. It only skips chunks: the rows are
 * still filtered one by one.
 */
type Index = { receiptSha256: string; columns: string[]; groups: [(string | null)[], number[]][]; words: string[] };
type Filter = {
  q: string | null;
  equals: readonly (readonly [string, string])[];
  matchAnyEquals: readonly (readonly (readonly [string, string])[])[];
};

export async function siopeChunks(datasetId: string, receiptSha256: string, filter: Filter): Promise<readonly number[] | null> {
  if (!datasetId.startsWith("siope-uscite-")) return null;
  const { default: file } = await import("@/data/generated/siope-chunk-index.json");
  const index = (file.datasets as unknown as Record<string, Index | undefined>)[datasetId];
  // A newer archive makes the index stale: read everything, as before.
  if (!index || index.receiptSha256 !== receiptSha256) return null;
  const { q } = filter;
  // Numbers and spending items change from row to row: the index cannot rule them out.
  const byText = q !== null && /\p{L}/u.test(q) && !/\d/u.test(q) && !index.words.some((word) => word.includes(q));
  const fits = (values: readonly (string | null)[], pairs: readonly (readonly [string, string])[]) => pairs.every(([header, expected]) => {
    const column = index.columns.indexOf(header);
    return column < 0 || values[column]?.toLowerCase() === expected;
  });
  const chunks = new Set<number>();
  for (const [values, ordinals] of index.groups) {
    if (!fits(values, filter.equals)) continue;
    if (filter.matchAnyEquals.length > 0 && !filter.matchAnyEquals.some((pairs) => fits(values, pairs))) continue;
    if (byText && !values.some((value) => value?.toLowerCase().includes(q))) continue;
    for (const ordinal of ordinals) chunks.add(ordinal);
  }
  return [...chunks].sort((a, b) => a - b);
}
