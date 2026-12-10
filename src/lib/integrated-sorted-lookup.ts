import "server-only";

import bounds from "@/data/generated/municipality-chunk-bounds.json";
import {
  INTEGRATED_ROW_CHUNK_ROWS,
  integratedRowChunkCount,
  integratedRowChunkName,
  type IntegratedPublicRow,
} from "@/lib/integrated-source-contract";
import {
  getLoadedIntegratedSourceBundleSync,
  loadIntegratedDatasetChunk,
  loadIntegratedSortedChunkMatches,
  loadIntegratedSourceBundle,
  tryGetSortedChunkMatchesSync,
  type IntegratedSourceBundle,
  type LoadedSortedChunkMatches,
} from "@/lib/integrated-sources";

export type SortedLookup = Readonly<{
  rows: readonly IntegratedPublicRow[];
  headers: readonly string[];
  chunksRead: number;
}>;

const EMPTY_ROWS: readonly IntegratedPublicRow[] = Object.freeze([]);
const expectedHashesByBundle = new WeakMap<
  IntegratedSourceBundle,
  Map<string, readonly (string | undefined)[]>
>();

function getExpectedChunkHashes(
  bundle: IntegratedSourceBundle,
  datasetId: string,
  count: number,
): readonly (string | undefined)[] {
  let byDataset = expectedHashesByBundle.get(bundle);
  if (!byDataset) {
    byDataset = new Map();
    expectedHashesByBundle.set(bundle, byDataset);
  }
  let hashes = byDataset.get(datasetId);
  if (!hashes || hashes.length !== count) {
    const built = new Array<string | undefined>(count);
    const artifactMap = bundle.datasetProof.artifactSha256;
    for (let ordinal = 0; ordinal < count; ordinal += 1) {
      built[ordinal] = artifactMap[`src/data/generated/integrated/rows/${integratedRowChunkName(datasetId, ordinal)}`];
    }
    byDataset.set(datasetId, built);
    hashes = built;
  }
  return hashes;
}

type BoundsEntry = Readonly<{ first: string; last: string; sha256: string }>;

function checkIndexMatchesRelease(
  bundle: IntegratedSourceBundle,
  datasetId: string,
  column: string,
  count: number,
): readonly BoundsEntry[] | null {
  const index = Object.hasOwn(bounds, datasetId)
    ? bounds[datasetId as keyof typeof bounds]
    : undefined;
  if (!index || index.column !== column || index.chunks.length !== count) return null;
  const expectedHashes = getExpectedChunkHashes(bundle, datasetId, count);
  const chunks = index.chunks;
  for (let ordinal = 0; ordinal < count; ordinal += 1) {
    if (chunks[ordinal]!.sha256 !== expectedHashes[ordinal]) return null;
  }
  return chunks;
}

/** Find first ordinal in sorted bounds whose `last >= key`. */
function firstCandidateOrdinal(chunks: readonly BoundsEntry[], key: string): number {
  let lo = 0;
  let hi = chunks.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (chunks[mid]!.last < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Synchronous warm-path sorted lookup when bundle and matching sorted chunk(s) are
 * already cached and stat-verified on filesystem backend. Returns `null` on any cold miss.
 */
export function trySelectSortedRowsSync(
  datasetId: string,
  column: string,
  key: string,
  signal?: AbortSignal,
  backendOverride?: string,
): SortedLookup | null {
  signal?.throwIfAborted();
  const backend = backendOverride ?? process.env.DVNS_BUILD_DATA_BACKEND ?? process.env.DVNS_DATA_BACKEND ?? "filesystem";
  if (backend !== "filesystem") return null;
  const bundle = getLoadedIntegratedSourceBundleSync();
  if (bundle === null) return null;
  const dataset = bundle.datasetsById.get(datasetId);
  if (!dataset || !dataset.headers.includes(column)) return null;

  const count = integratedRowChunkCount(dataset.publicRows);
  const indexChunks = checkIndexMatchesRelease(bundle, datasetId, column, count);
  if (indexChunks === null) return null;

  const startOrd = firstCandidateOrdinal(indexChunks, key);
  let chunksRead = 0;
  let singleRows: readonly IntegratedPublicRow[] | null = null;
  let multiRows: IntegratedPublicRow[] | null = null;

  for (let ordinal = startOrd; ordinal < indexChunks.length; ordinal += 1) {
    const entry = indexChunks[ordinal]!;
    if (key < entry.first) break;
    if (key > entry.last) continue;
    const loaded = tryGetSortedChunkMatchesSync(bundle, dataset, ordinal, column, key, signal, backend);
    if (loaded === null) return null;
    chunksRead += 1;
    if (loaded.firstKey !== entry.first || loaded.lastKey !== entry.last) {
      throw new Error(`Confini del chunk divergenti in ${datasetId}.`);
    }
    if (loaded.rows.length === 0) continue;
    if (multiRows !== null) {
      for (let i = 0; i < loaded.rows.length; i += 1) multiRows.push(loaded.rows[i]!);
    } else if (singleRows === null) {
      singleRows = loaded.rows;
    } else {
      multiRows = [...singleRows, ...loaded.rows];
      singleRows = null;
    }
  }
  return {
    rows: multiRows ?? singleRows ?? EMPTY_ROWS,
    headers: dataset.headers,
    chunksRead,
  };
}

/**
 * Rows whose `column` equals `key` in a dataset the ETL publishes sorted by that column:
 * use verified chunk boundaries when available, or a binary search over the chunks.
 * Every chunk read is checked for order.
 */
export async function selectSortedRows(
  datasetId: string,
  column: string,
  key: string,
  signal?: AbortSignal,
): Promise<SortedLookup> {
  const syncHit = trySelectSortedRowsSync(datasetId, column, key, signal);
  if (syncHit !== null) return syncHit;

  signal?.throwIfAborted();
  const bundle = getLoadedIntegratedSourceBundleSync() ?? await loadIntegratedSourceBundle();
  const dataset = bundle.datasetsById.get(datasetId);
  if (!dataset) throw new Error(`Dataset ${datasetId} assente dal corpus.`);
  signal?.throwIfAborted();
  if (!dataset.headers.includes(column)) {
    throw new Error(`Il dataset ${datasetId} non ha la colonna ${column}.`);
  }

  const count = integratedRowChunkCount(dataset.publicRows);
  const indexChunks = checkIndexMatchesRelease(bundle, datasetId, column, count);
  const backend = process.env.DVNS_BUILD_DATA_BACKEND ?? process.env.DVNS_DATA_BACKEND ?? "filesystem";

  if (backend === "filesystem") {
    if (indexChunks !== null) {
      const startOrd = firstCandidateOrdinal(indexChunks, key);
      let chunksRead = 0;
      let singleRows: readonly IntegratedPublicRow[] | null = null;
      let multiRows: IntegratedPublicRow[] | null = null;

      for (let ordinal = startOrd; ordinal < indexChunks.length; ordinal += 1) {
        const entry = indexChunks[ordinal]!;
        if (key < entry.first) break;
        if (key > entry.last) continue;
        const loaded =
          tryGetSortedChunkMatchesSync(bundle, dataset, ordinal, column, key, signal) ??
          await loadIntegratedSortedChunkMatches(bundle, dataset, ordinal, column, key, signal);
        if (!loaded) {
          throw new Error(`Backend dati DVNS cambiato durante la lettura di ${datasetId}.`);
        }
        chunksRead += 1;
        if (loaded.firstKey !== entry.first || loaded.lastKey !== entry.last) {
          throw new Error(`Confini del chunk divergenti in ${datasetId}.`);
        }
        if (loaded.rows.length === 0) continue;
        if (multiRows !== null) {
          for (let i = 0; i < loaded.rows.length; i += 1) multiRows.push(loaded.rows[i]!);
        } else if (singleRows === null) {
          singleRows = loaded.rows;
        } else {
          multiRows = [...singleRows, ...loaded.rows];
          singleRows = null;
        }
      }
      return {
        rows: multiRows ?? singleRows ?? EMPTY_ROWS,
        headers: dataset.headers,
        chunksRead,
      };
    }

    const readCache = new Map<number, LoadedSortedChunkMatches>();
    const readCompact = async (ordinal: number): Promise<LoadedSortedChunkMatches> => {
      const cached = readCache.get(ordinal);
      if (cached) return cached;
      const loaded =
        tryGetSortedChunkMatchesSync(bundle, dataset, ordinal, column, key, signal) ??
        await loadIntegratedSortedChunkMatches(bundle, dataset, ordinal, column, key, signal);
      if (!loaded) throw new Error(`Backend dati DVNS cambiato durante la lettura di ${datasetId}.`);
      readCache.set(ordinal, loaded);
      return loaded;
    };

    let low = 0;
    let high = count;
    while (low < high) {
      const middle = (low + high) >> 1;
      const loaded = await readCompact(middle);
      if (loaded.lastKey < key) low = middle + 1;
      else high = middle;
    }

    let singleRows: readonly IntegratedPublicRow[] | null = null;
    let multiRows: IntegratedPublicRow[] | null = null;
    let previousLastKey: string | null = null;
    for (let ordinal = low; ordinal < count; ordinal += 1) {
      const loaded = await readCompact(ordinal);
      if (previousLastKey !== null && previousLastKey > loaded.firstKey) {
        throw new Error(`Dataset ${datasetId} non ordinato per ${column}.`);
      }
      previousLastKey = loaded.lastKey;
      if (loaded.rows.length > 0) {
        if (multiRows !== null) {
          for (let i = 0; i < loaded.rows.length; i += 1) multiRows.push(loaded.rows[i]!);
        } else if (singleRows === null) {
          singleRows = loaded.rows;
        } else {
          multiRows = [...singleRows, ...loaded.rows];
          singleRows = null;
        }
      }
      if (loaded.lastKey > key) {
        return {
          rows: multiRows ?? singleRows ?? EMPTY_ROWS,
          headers: dataset.headers,
          chunksRead: readCache.size,
        };
      }
    }
    return {
      rows: multiRows ?? singleRows ?? EMPTY_ROWS,
      headers: dataset.headers,
      chunksRead: readCache.size,
    };
  }

  // Fallback path (e.g., supabase backend): full chunk read + full row-order verification.
  const value = (row: IntegratedPublicRow) => {
    const cell = row.cells[column];
    if (typeof cell !== "string") {
      throw new Error(`Chiave assente in ${datasetId}, riga ${row.sourceRow}.`);
    }
    return cell;
  };
  const chunks = new Map<number, readonly IntegratedPublicRow[]>();
  const read = async (ordinal: number) => {
    const cached = chunks.get(ordinal);
    if (cached) return cached;
    const { rows } = await loadIntegratedDatasetChunk(bundle, dataset, ordinal, signal);
    for (let idx = 0; idx < rows.length; idx += 1) {
      const row = rows[idx]!;
      if (row.sourceRow !== ordinal * INTEGRATED_ROW_CHUNK_ROWS + idx + 1) {
        throw new Error(`Ordine dei chunk divergente in ${datasetId}.`);
      }
      if (idx > 0 && value(rows[idx - 1]!) > value(row)) {
        throw new Error(`Dataset ${datasetId} non ordinato per ${column}.`);
      }
    }
    chunks.set(ordinal, rows);
    return rows;
  };

  if (indexChunks !== null) {
    const found: IntegratedPublicRow[] = [];
    for (let ordinal = 0; ordinal < indexChunks.length; ordinal += 1) {
      const { first, last } = indexChunks[ordinal]!;
      if (key < first || key > last) continue;
      const rows = await read(ordinal);
      if (value(rows[0]!) !== first || value(rows[rows.length - 1]!) !== last) {
        throw new Error(`Confini del chunk divergenti in ${datasetId}.`);
      }
      for (const row of rows) if (value(row) === key) found.push(row);
    }
    return { rows: found, headers: dataset.headers, chunksRead: chunks.size };
  }

  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >> 1;
    const rows = await read(middle);
    if (value(rows[rows.length - 1]!) < key) low = middle + 1;
    else high = middle;
  }
  const found: IntegratedPublicRow[] = [];
  let previous: string | null = null;
  for (let ordinal = low; ordinal < count; ordinal += 1) {
    for (const row of await read(ordinal)) {
      const current = value(row);
      if (previous !== null && previous > current) {
        throw new Error(`Dataset ${datasetId} non ordinato per ${column}.`);
      }
      previous = current;
      if (current > key) {
        return { rows: found, headers: dataset.headers, chunksRead: chunks.size };
      }
      if (current === key) found.push(row);
    }
  }
  return { rows: found, headers: dataset.headers, chunksRead: chunks.size };
}
