import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { constants, gunzip, gzip } from "node:zlib";
import { ArtifactCache } from "@/lib/data/artifact-cache";
import {
  assertIntegratedDatasetChunk, canonicalJson, sha256Hex,
  INTEGRATED_ROW_CHUNK_MAX_RAW_BYTES,
  type IntegratedDatasetCatalogEntry,
  type IntegratedPublicRow,
} from "@/lib/integrated-source-contract";
import type { IntegratedSourceBundle } from "@/lib/integrated-sources";

type ChunkProofs = Record<string, readonly [rawSha256: string, compressedBytes: number]>;
let chunkProofs: Promise<ChunkProofs> | undefined;
type DatabaseRow = { ordinal: string; payload: unknown };
export type DatabaseReceipt = {
  snapshot_id: string; metadata: unknown; compressed_sha256: string; rows_count: number | string;
  verified_rows: number | string; rows_sha256: string; expected_rows_sha256: string | null;
};

import { database, databaseConnectionUrl } from "@/lib/snapshot-database";

export { database, databaseConnectionUrl };

export async function validateDatabaseChunk(
  dataset: IntegratedDatasetCatalogEntry, ordinal: number,
  records: readonly DatabaseRow[], expectedHash: string,
) {
  if (records.some((row, index) => Number(row.ordinal) !== ordinal * 1000 + index + 1)) {
    throw new Error("Ordinali PostgreSQL DVNS divergenti.");
  }
  const rows = assertIntegratedDatasetChunk(dataset, ordinal, records.map((row) => row.payload));
  const raw = Buffer.from(rows.map((row) => `${canonicalJson(row)}\n`).join(""));
  if (raw.length > INTEGRATED_ROW_CHUNK_MAX_RAW_BYTES) throw new Error("Chunk PostgreSQL DVNS oltre il limite byte.");
  // The committed proof links the published gzip hash to its decompressed bytes.
  // Recompressing here would depend on the runtime's zlib implementation.
  chunkProofs ??= readFile(join(process.cwd(), "src/data/supabase-chunk-digests.json"), "utf8")
    .then((manifest): ChunkProofs => JSON.parse(manifest));
  const proof = (await chunkProofs)[expectedHash];
  if (!proof || sha256Hex(raw) !== proof[0]) throw new Error("Payload PostgreSQL DVNS divergente dalla prova di rilascio.");
  return { ordinal, rows, compressedBytes: proof[1], uncompressedBytes: raw.length };
}

/**
 * A release imports only the datasets it adds or changes: unchanged ones stay in
 * the import where they were first verified. The import is therefore chosen by
 * content (catalog entry, chunk digest, readback receipt), never by release id.
 */
export function selectDatabaseReceipt(
  receipts: readonly DatabaseReceipt[], dataset: IntegratedDatasetCatalogEntry, expectedHash: string,
): DatabaseReceipt {
  const expected = canonicalJson(dataset);
  const proof = receipts.find((receipt) =>
    canonicalJson(receipt.metadata) === expected && receipt.compressed_sha256 === expectedHash &&
    Number(receipt.verified_rows) === dataset.publicRows && receipt.rows_sha256 === receipt.expected_rows_sha256);
  if (!proof) throw new Error("Ricevuta PostgreSQL DVNS assente o divergente.");
  return proof;
}

export type DatabaseChunk = Awaited<ReturnType<typeof validateDatabaseChunk>>;
type RetainedChunk = Readonly<{ gzipped: Buffer; compressedBytes: number; uncompressedBytes: number }>;

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

/**
 * Verified chunks already read by this server instance. Every read from
 * PostgreSQL is billed as egress, and sorted lookups revisit the same pivot
 * chunks for every key. Entries never go stale: the key holds the release
 * digest that the rows were checked against, so a new release misses. Rows are
 * retained compressed, because parsed they weigh many times more, and in the
 * key order PostgreSQL returned, so that repeated responses stay identical.
 */
const verifiedChunks = new ArtifactCache<RetainedChunk>(1024, 64 * 1024 * 1024);

/** Reads a chunk once per instance; failures and aborted reads are not retained. */
export async function readDatabaseChunk(
  bundle: IntegratedSourceBundle, dataset: IntegratedDatasetCatalogEntry,
  ordinal: number, expectedHash: string, signal?: AbortSignal,
  read: typeof readVerifiedChunk = readVerifiedChunk,
): Promise<DatabaseChunk> {
  const key = `${dataset.id}:${ordinal}:${expectedHash}`;
  const retained = verifiedChunks.get(key);
  if (retained) {
    const text = await gunzipAsync(retained.gzipped);
    if (signal?.aborted) throw abortedError();
    const rows: IntegratedPublicRow[] = JSON.parse(text.toString("utf8"));
    return {
      ordinal, rows,
      compressedBytes: retained.compressedBytes, uncompressedBytes: retained.uncompressedBytes,
    };
  }
  const chunk = await read(bundle, dataset, ordinal, expectedHash, signal);
  const gzipped = await gzipAsync(JSON.stringify(chunk.rows), { level: constants.Z_BEST_SPEED });
  verifiedChunks.set(key, {
    gzipped, compressedBytes: chunk.compressedBytes, uncompressedBytes: chunk.uncompressedBytes,
  }, gzipped.length);
  return chunk;
}

function abortedError(): Error {
  const error = new Error("Caricamento dei dati integrati annullato.");
  error.name = "AbortError";
  return error;
}

async function readVerifiedChunk(
  bundle: IntegratedSourceBundle, dataset: IntegratedDatasetCatalogEntry,
  ordinal: number, expectedHash: string, signal?: AbortSignal,
) {
  const boundedSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000);
  try {
    const sql = database();
    return await sql.begin("read only", async (tx) => {
      await tx`set local statement_timeout = '10s'`;
      await tx`set local lock_timeout = '2s'`;
      const receipts = await tx<DatabaseReceipt[]>`
        select d.snapshot_id, d.metadata, c.compressed_sha256, c.rows_count, i.verified_rows,
               i.rows_sha256, d.receipt->>'rowsSha256' as expected_rows_sha256
        from dvns_metadata.datasets d
        join dvns_metadata.chunks c on c.snapshot_id=d.snapshot_id and c.dataset_id=d.id
        join dvns_metadata.imports i on i.snapshot_id=d.snapshot_id and i.dataset_id=d.id
        where d.id=${dataset.id} and c.chunk_index=${ordinal}
          and c.compressed_sha256=${expectedHash}`.signal(boundedSignal);
      const proof = selectDatabaseReceipt(receipts, dataset, expectedHash);
      const records = await tx<DatabaseRow[]>`
        select r.ordinal::text, r.payload from dvns_corpus.rows r
        where snapshot_id=${proof.snapshot_id} and dataset_id=${dataset.id}
          and ordinal>${ordinal * 1000} and ordinal<=${(ordinal + 1) * 1000}
        order by r.ordinal limit 1000`.signal(boundedSignal);
      if (records.length !== Number(proof.rows_count)) throw new Error("Chunk PostgreSQL DVNS incompleto.");
      return await validateDatabaseChunk(dataset, ordinal, records, expectedHash);
    });
  } catch {
    if (signal?.aborted) throw abortedError();
    // Drivers may attach SQL, connection details or credentials to errors.
    throw new Error("Lettura del corpus Supabase non disponibile o non verificata.");
  }
}
