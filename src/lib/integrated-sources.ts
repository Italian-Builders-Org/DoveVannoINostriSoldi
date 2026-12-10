import "server-only";
import { getIntegratedLoadState, IntegratedLoadOverloadedError, withIntegratedDatasetLoadSlot } from "@/lib/integrated-load-limiter";
export { IntegratedLoadOverloadedError, withIntegratedDatasetLoadSlot } from "@/lib/integrated-load-limiter";

import { closeSync, fstatSync, readSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import {
  ArtifactCache,
  isRegularFileIdentityUnchanged,
  regularFileIdentityFromStats,
  type RegularFileIdentity,
} from "@/lib/data/artifact-cache";
import {
  compileDatasetChunkTemplate,
  isCanonicalJsonSlice,
  parseAllValidatedPublicRows,
  parseValidatedPublicRowSlice,
  streamParsePublicSourceCatalog,
  streamValidateDatasetChunkText,
  type DatasetChunkSchemaTemplate,
} from "@/lib/integrated-canonical-index";
import { openRegularFileSync } from "@/lib/safe-fs";
import {
  assertArchiveReceipt,
  assertIntegratedDatasetChunk,
  assertIntegratedDatasetCatalog,
  assertIntegratedDatasetProof,
  assertIntegratedReleaseProof,
  assertPublicSourceCatalog,
  canonicalJson,
  containsUnsafePublicUrl,
  INTEGRATED_CORPUS_CONTRACT,
  INTEGRATED_ROW_CHUNK_MAX_RAW_BYTES,
  INTEGRATED_ROW_CHUNK_ROWS,
  integratedRowChunkCount,
  integratedRowChunkName,
  isSafePublicHttpUrl,
  sha256Hex,
  type ArchiveReceipt,
  type IntegratedDatasetCatalog,
  type IntegratedDatasetCatalogEntry,
  type IntegratedDatasetProof,
  type IntegratedPublicRow,
  type IntegratedReleaseProof,
  type PublicSourceCatalogEntry,
} from "@/lib/integrated-source-contract";

const unzip = promisify(gunzip);
const UTF8_FATAL_DECODER = new TextDecoder("utf-8", { fatal: true });
const SOURCE_LEDGER_DIRECTORY = join(process.cwd(), "data", "source-ledger");
const INTEGRATED_DATA_DIRECTORY = join(
  process.cwd(),
  "src",
  "data",
  "generated",
  "integrated",
);
const RELEASE_PROOF_PATH = join(SOURCE_LEDGER_DIRECTORY, "release-proof.json");
const ARCHIVE_RECEIPT_PATH = join(SOURCE_LEDGER_DIRECTORY, "receipt.json");
const SOURCE_CATALOG_PATH = join(SOURCE_LEDGER_DIRECTORY, "sources.jsonl");
const DATASET_PROOF_PATH = join(SOURCE_LEDGER_DIRECTORY, "dataset-proof.json");
const DATASET_CATALOG_PATH = join(INTEGRATED_DATA_DIRECTORY, "catalog.json");
const DATASET_ROWS_DIRECTORY = join(INTEGRATED_DATA_DIRECTORY, "rows");
const MAX_BOOTSTRAP_PROOF_BYTES = 1024 * 1024;
const MAX_ARCHIVE_RECEIPT_BYTES = 1024 * 1024;
const MAX_SOURCE_CATALOG_BYTES = 16 * 1024 * 1024;
const MAX_DATASET_PROOF_BYTES = 2 * 1024 * 1024;
const MAX_DATASET_CATALOG_BYTES = 1024 * 1024;
const MAX_COMPRESSED_DATASET_CHUNK_BYTES = INTEGRATED_ROW_CHUNK_MAX_RAW_BYTES + 64 * 1024;
const MAX_CONSUMERS_PER_CHUNK = 64;
const BOUNDED_READ_BLOCK_BYTES = 1024 * 1024;
const EMPTY_ROWS: readonly IntegratedPublicRow[] = Object.freeze([]);

export type IntegratedSourceBundle = {
  release: IntegratedReleaseProof;
  receipt: ArchiveReceipt;
  catalog: IntegratedDatasetCatalog;
  datasetProof: IntegratedDatasetProof;
  datasetsById: ReadonlyMap<string, IntegratedDatasetCatalogEntry>;
  sources: readonly PublicSourceCatalogEntry[];
};

let bundlePromise: Promise<IntegratedSourceBundle> | undefined;
let resolvedBundle: IntegratedSourceBundle | null = null;

/** Synchronous accessor once loadIntegratedSourceBundle() has resolved; null before bootstrap completes. */
export function getLoadedIntegratedSourceBundleSync(): IntegratedSourceBundle | null {
  return resolvedBundle;
}

export type LoadedIntegratedDatasetChunk = {
  ordinal: number;
  compressedBytes: number;
  uncompressedBytes: number;
  rows: readonly IntegratedPublicRow[];
};

export type ChunkSearchMemo = {
  /** Whether rawText has \u0130 or \u212a (checked once lazily). */
  hasSpecialNonAsciiFold: boolean | null;
};

export type LoadedDatasetChunkHandle = Readonly<{
  cacheKey: string;
  ordinal: number;
  compressedBytes: number;
  uncompressedBytes: number;
  lineCount: number;
  rawText: string | null;
  lineOffsets: Int32Array | null;
  chunk: LoadedIntegratedDatasetChunk;
  getRows: () => readonly IntegratedPublicRow[];
  getRow: (index: number) => IntegratedPublicRow;
  searchMemo: ChunkSearchMemo;
}>;

export type LoadedSortedChunkMatches = Readonly<{
  firstKey: string;
  lastKey: string;
  rows: readonly IntegratedPublicRow[];
}>;

type CachedChunkRecord = {
  handle: LoadedDatasetChunkHandle;
  identity: RegularFileIdentity;
  artifactPath: string;
};

type CompactSortedChunk = {
  ordinal: number;
  identity: RegularFileIdentity;
  artifactPath: string;
  compressed: Buffer;
  compressedBytes: number;
  uncompressedBytes: number;
  firstKey: string;
  lastKey: string;
  /** key -> (startRowIndex << 11) | rowCount */
  keyRanges: ReadonlyMap<string, number>;
};

type HotChunkText = Readonly<{
  text: string;
  lineOffsets: Int32Array;
}>;

type InFlightChunkLoad = {
  promise: Promise<LoadedDatasetChunkHandle>;
  controller: AbortController;
  consumers: number;
  settled: boolean;
};

type InFlightSortedLoadResult = Readonly<{
  entry: CompactSortedChunk;
  initialRowsByKey: ReadonlyMap<string, readonly IntegratedPublicRow[]>;
}>;

type InFlightSortedLoad = {
  promise: Promise<InFlightSortedLoadResult>;
  controller: AbortController;
  consumers: number;
  settled: boolean;
  pendingKeys: Set<string>;
};

type InFlightHotTextLoad = {
  promise: Promise<HotChunkText>;
  controller: AbortController;
  consumers: number;
  settled: boolean;
};

const inFlightChunkLoads = new Map<string, InFlightChunkLoad>();
const inFlightSortedLoads = new Map<string, InFlightSortedLoad>();
const inFlightSortedHotTextLoads = new Map<string, InFlightHotTextLoad>();
const templateCache = new WeakMap<IntegratedDatasetCatalogEntry, DatasetChunkSchemaTemplate>();
type ChunkArtifactMeta = Readonly<{
  artifactKey: string;
  artifactPath: string;
}>;
const chunkArtifactMetaCache = new WeakMap<IntegratedDatasetCatalogEntry, ChunkArtifactMeta[]>();

function getChunkArtifactMeta(dataset: IntegratedDatasetCatalogEntry, ordinal: number): ChunkArtifactMeta {
  let list = chunkArtifactMetaCache.get(dataset);
  if (!list) {
    list = [];
    chunkArtifactMetaCache.set(dataset, list);
  }
  let meta = list[ordinal];
  if (meta === undefined) {
    const artifactName = integratedRowChunkName(dataset.id, ordinal);
    meta = {
      artifactKey: `src/data/generated/integrated/rows/${artifactName}`,
      artifactPath: join(DATASET_ROWS_DIRECTORY, artifactName),
    };
    list[ordinal] = meta;
  }
  return meta;
}

// Keep broad dataset scans from occupying the municipal property's measured working set.
// Weights reflect actual retained in-memory bytes (UTF-16 text + TypedArrays or materialized rows).
const validatedChunks = new ArtifactCache<CachedChunkRecord>(32, 16 * 1024 * 1024);
const validatedPropertyChunks = new ArtifactCache<CachedChunkRecord>(64, 48 * 1024 * 1024);
// Compact sorted-chunk index stores compressed bytes + run-length key ranges.
const sortedChunkCache = new ArtifactCache<CompactSortedChunk>(256, 20 * 1024 * 1024);
// Bounded hot-text LRU keeps recently decompressed sorted chunk texts alive during multi-entity scans.
const sortedHotTextCache = new ArtifactCache<HotChunkText>(12, 10 * 1024 * 1024);
// Bounded cache of parsed matching rows per (sortedChunk, key) for O(1) warm lookups without retaining full 1,000-row chunks.
const sortedKeyRowsCache = new ArtifactCache<readonly IntegratedPublicRow[]>(512, 4 * 1024 * 1024);
const MAX_SPARSE_CACHED_ROWS = 128;

function estimateLazyTextWeight(rawText: string, lineOffsets: Int32Array): number {
  return rawText.length * 2 + lineOffsets.byteLength + 256;
}

function estimateMaterializedRowsWeight(uncompressedBytes: number, lineCount: number): number {
  return Math.max(uncompressedBytes * 3, lineCount * 512, 512);
}

const PROPERTY_DATASETS = new Set([
  "mef-patrimonio-beni-2023",
  "mef-patrimonio-contratti-2023",
  "mef-patrimonio-adempimento-2023",
]);
let completedChunkLoads = 0;
let maxObservedChunkRawBytes = 0;

function abortedError(): Error {
  const error = new Error("Caricamento dei dati integrati annullato.");
  error.name = "AbortError";
  return error;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortedError();
}

function getDatasetTemplate(dataset: IntegratedDatasetCatalogEntry): DatasetChunkSchemaTemplate {
  let template = templateCache.get(dataset);
  if (!template) {
    template = compileDatasetChunkTemplate(dataset.headers, dataset.evidenceLabel);
    templateCache.set(dataset, template);
  }
  return template;
}

function createSearchMemo(): ChunkSearchMemo {
  return {
    hasSpecialNonAsciiFold: null,
  };
}

function createHandleFromRows(
  cacheKey: string,
  ordinal: number,
  compressedBytes: number,
  uncompressedBytes: number,
  rows: readonly IntegratedPublicRow[],
): LoadedDatasetChunkHandle {
  const chunk: LoadedIntegratedDatasetChunk = {
    ordinal,
    compressedBytes,
    uncompressedBytes,
    rows,
  };
  return {
    cacheKey,
    ordinal,
    compressedBytes,
    uncompressedBytes,
    lineCount: rows.length,
    rawText: null,
    lineOffsets: null,
    chunk,
    getRows: () => rows,
    getRow: (index: number) => rows[index]!,
    searchMemo: createSearchMemo(),
  };
}

function createLazyHandleFromValidatedText(
  cacheKey: string,
  ordinal: number,
  compressedBytes: number,
  uncompressedBytes: number,
  rawText: string,
  lineOffsets: Int32Array,
  lineCount: number,
  onMaterialize?: (nextWeight: number) => void,
): LoadedDatasetChunkHandle {
  let currentRawText: string | null = rawText;
  let currentLineOffsets: Int32Array | null = lineOffsets;
  let materializedRows: readonly IntegratedPublicRow[] | null = null;
  let sparseRows: Map<number, IntegratedPublicRow> | null = null;

  const materializeAll = (): readonly IntegratedPublicRow[] => {
    if (materializedRows !== null) return materializedRows;
    const text = currentRawText!;
    materializedRows = parseAllValidatedPublicRows<IntegratedPublicRow>(text);
    // Drop raw text, line offsets, and sparse rows once materialized so we never retain both representations.
    currentRawText = null;
    currentLineOffsets = null;
    sparseRows = null;
    onMaterialize?.(estimateMaterializedRowsWeight(uncompressedBytes, lineCount));
    return materializedRows;
  };

  const chunk = {
    ordinal,
    compressedBytes,
    uncompressedBytes,
  } as LoadedIntegratedDatasetChunk;

  Object.defineProperty(chunk, "rows", {
    enumerable: true,
    configurable: true,
    get() {
      const rows = materializeAll();
      Object.defineProperty(this, "rows", {
        value: rows,
        enumerable: true,
        writable: false,
        configurable: false,
      });
      return rows;
    },
  });

  const getRow = (index: number): IntegratedPublicRow => {
    if (materializedRows !== null) return materializedRows[index]!;
    if (sparseRows !== null) {
      const existing = sparseRows.get(index);
      if (existing !== undefined) return existing;
    } else {
      sparseRows = new Map();
    }
    const text = currentRawText!;
    const offsets = currentLineOffsets!;
    const row = parseValidatedPublicRowSlice<IntegratedPublicRow>(
      text,
      offsets[index * 2]!,
      offsets[index * 2 + 1]!,
    );
    if (sparseRows.size >= MAX_SPARSE_CACHED_ROWS) {
      const oldestKey = sparseRows.keys().next().value;
      if (oldestKey !== undefined) sparseRows.delete(oldestKey);
    }
    sparseRows.set(index, row);
    return row;
  };

  return {
    cacheKey,
    ordinal,
    compressedBytes,
    uncompressedBytes,
    lineCount,
    get rawText() {
      return currentRawText;
    },
    get lineOffsets() {
      return currentLineOffsets;
    },
    chunk,
    getRows: materializeAll,
    getRow,
    searchMemo: createSearchMemo(),
  };
}

function readRegularWithIdentitySync(
  path: string,
  label: string,
  maximumBytes: number,
  expectedBytes?: number,
  signal?: AbortSignal,
): { bytes: Buffer; identity: RegularFileIdentity } {
  let fd: number | undefined;
  try {
    throwIfAborted(signal);
    fd = openRegularFileSync(path);
    const metadata = fstatSync(fd, { bigint: true });
    const sizeNum = Number(metadata.size);
    if (
      !metadata.isFile() ||
      !Number.isSafeInteger(sizeNum) ||
      sizeNum <= 0 ||
      sizeNum > maximumBytes ||
      (expectedBytes !== undefined && sizeNum !== expectedBytes)
    ) {
      throw new Error(`${label} mancante o non regolare.`);
    }
    const bytes = Buffer.allocUnsafe(sizeNum);
    let offset = 0;
    while (offset < bytes.length) {
      throwIfAborted(signal);
      const length = Math.min(BOUNDED_READ_BLOCK_BYTES, bytes.length - offset);
      const bytesRead = readSync(fd, bytes, offset, length, offset);
      if (bytesRead <= 0) throw new Error(`${label} è cambiato durante la lettura.`);
      offset += bytesRead;
    }
    const probe = Buffer.allocUnsafe(1);
    const extraBytes = readSync(fd, probe, 0, 1, bytes.length);
    const finalMetadata = fstatSync(fd, { bigint: true });
    throwIfAborted(signal);
    if (
      extraBytes !== 0 ||
      finalMetadata.size !== metadata.size ||
      finalMetadata.mtimeNs !== metadata.mtimeNs ||
      finalMetadata.ctimeNs !== metadata.ctimeNs
    ) {
      throw new Error(`${label} è cambiato durante la lettura.`);
    }
    return { bytes, identity: regularFileIdentityFromStats(finalMetadata) };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "AbortError" || error.message.startsWith(label))
    ) {
      throw error;
    }
    throw new Error(`${label} mancante o non regolare.`, { cause: error });
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

async function readRegularWithIdentity(
  path: string,
  label: string,
  maximumBytes: number,
  expectedBytes?: number,
  signal?: AbortSignal,
): Promise<{ bytes: Buffer; identity: RegularFileIdentity }> {
  return readRegularWithIdentitySync(path, label, maximumBytes, expectedBytes, signal);
}

async function readRegular(
  path: string,
  label: string,
  maximumBytes: number,
  expectedBytes?: number,
  signal?: AbortSignal,
): Promise<Buffer> {
  const { bytes } = await readRegularWithIdentity(path, label, maximumBytes, expectedBytes, signal);
  return bytes;
}

function decodeUtf8(bytes: Buffer, label: string): string {
  try {
    return UTF8_FATAL_DECODER.decode(bytes);
  } catch {
    throw new Error(`${label} non è UTF-8 valido.`);
  }
}

function parseCanonicalJson(bytes: Buffer, label: string): unknown {
  const text = decodeUtf8(bytes, label);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error(`${label} non è JSON UTF-8 valido.`);
  }
  const canonical = `${canonicalJson(value)}\n`;
  if (text !== canonical) {
    throw new Error(`${label} non usa la serializzazione canonica attesa.`);
  }
  return value;
}

function parseCanonicalJsonLines(bytes: Buffer, label: string): unknown[] {
  if (bytes.length === 0 || bytes[bytes.length - 1] !== 0x0a) {
    throw new Error(`${label} deve essere non vuoto e terminare con newline.`);
  }
  const text = decodeUtf8(bytes, label);
  const textLen = text.length;
  const out: unknown[] = [];
  let lineStart = 0;
  let index = 0;
  while (lineStart < textLen) {
    const lineEnd = text.indexOf("\n", lineStart);
    if (lineEnd < 0) break;
    const status = isCanonicalJsonSlice(text, lineStart, lineEnd);
    const line = text.slice(lineStart, lineEnd);
    if (status === 1) {
      try {
        out.push(JSON.parse(line));
      } catch {
        throw new Error(`${label}, riga ${index + 1}, non è JSON valido.`);
      }
    } else {
      let value: unknown;
      try {
        value = JSON.parse(line);
      } catch {
        throw new Error(`${label}, riga ${index + 1}, non è JSON valido.`);
      }
      if (line !== canonicalJson(value)) {
        throw new Error(`${label}, riga ${index + 1}, non è canonico.`);
      }
      out.push(value);
    }
    lineStart = lineEnd + 1;
    index += 1;
  }
  return out;
}

async function buildBundle(): Promise<IntegratedSourceBundle> {
  const firstReleaseBytes = await readRegular(
    RELEASE_PROOF_PATH,
    "Prova di rilascio",
    MAX_BOOTSTRAP_PROOF_BYTES,
  );
  const release = assertIntegratedReleaseProof(
    parseCanonicalJson(firstReleaseBytes, "Prova di rilascio"),
  );
  const [receiptBytes, sourceCatalogBytes, datasetProofBytes, datasetCatalogBytes] =
    await Promise.all([
      readRegular(
        ARCHIVE_RECEIPT_PATH,
        "Prova del corpus",
        MAX_ARCHIVE_RECEIPT_BYTES,
        release.archiveReceipt.receiptBytes,
      ),
      readRegular(
        SOURCE_CATALOG_PATH,
        "Catalogo delle fonti",
        MAX_SOURCE_CATALOG_BYTES,
        release.sourceCatalog.catalogBytes,
      ),
      readRegular(
        DATASET_PROOF_PATH,
        "Prova dei dataset",
        MAX_DATASET_PROOF_BYTES,
        release.datasets.proofBytes,
      ),
      readRegular(
        DATASET_CATALOG_PATH,
        "Catalogo dei dataset",
        MAX_DATASET_CATALOG_BYTES,
        release.datasets.catalogBytes,
      ),
    ]);

  const catalog = assertIntegratedDatasetCatalog(
    parseCanonicalJson(datasetCatalogBytes, "Catalogo dei dataset"),
    release,
    datasetCatalogBytes,
  );
  const datasetProof = assertIntegratedDatasetProof(
    parseCanonicalJson(datasetProofBytes, "Prova dei dataset"),
    release,
    datasetProofBytes,
    catalog,
  );
  const receipt = assertArchiveReceipt(
    parseCanonicalJson(receiptBytes, "Prova del corpus"),
    release,
    receiptBytes,
  );

  if (sha256Hex(sourceCatalogBytes) !== release.sourceCatalog.catalogSha256) {
    throw new Error("I byte del catalogo fonti divergono dal rilascio.");
  }

  const secondReleaseBytes = await readRegular(
    RELEASE_PROOF_PATH,
    "Prova di rilascio",
    MAX_BOOTSTRAP_PROOF_BYTES,
    firstReleaseBytes.length,
  );
  if (!firstReleaseBytes.equals(secondReleaseBytes)) {
    throw new Error("La prova di rilascio è cambiata durante il caricamento.");
  }

  // Exact SHA-256 and byte length of sources.jsonl are already verified against the release proof.
  // Decode and schema-validate the 34,071 source identities lazily on first access to bundle.sources,
  // releasing the raw buffer immediately once materialized.
  let pendingSourceBytes: Buffer | null = sourceCatalogBytes;
  let materializedSources: readonly PublicSourceCatalogEntry[] | null = null;
  const bundle: IntegratedSourceBundle = {
    release,
    receipt,
    catalog,
    datasetProof,
    datasetsById: new Map(catalog.datasets.map((dataset) => [dataset.id, dataset])),
    get sources(): readonly PublicSourceCatalogEntry[] {
      if (materializedSources !== null) return materializedSources;
      const bytes = pendingSourceBytes!;
      const sourceCatalogText = decodeUtf8(bytes, "Catalogo delle fonti");
      const streamedSources = streamParsePublicSourceCatalog(
        sourceCatalogText,
        INTEGRATED_CORPUS_CONTRACT.sourceIdentities,
        release.sourceCatalog.published,
        release.sourceCatalog.quarantined,
        isSafePublicHttpUrl,
      );
      const parsed = streamedSources !== null
        ? streamedSources
        : assertPublicSourceCatalog(
            parseCanonicalJsonLines(bytes, "Catalogo delle fonti"),
            release,
            bytes,
          );
      materializedSources = parsed;
      pendingSourceBytes = null;
      Object.defineProperty(this, "sources", {
        value: parsed,
        enumerable: true,
        writable: false,
        configurable: false,
      });
      return parsed;
    },
  };

  resolvedBundle = bundle;
  return bundle;
}

/** Internal, server-only entry point. Public routes must use integrated-public-view.ts. */
export function loadIntegratedSourceBundle(): Promise<IntegratedSourceBundle> {
  bundlePromise ??= buildBundle();
  return bundlePromise;
}

async function readDatasetChunkHandle(
  bundle: IntegratedSourceBundle,
  dataset: IntegratedDatasetCatalogEntry,
  ordinal: number,
  signal?: AbortSignal,
): Promise<LoadedDatasetChunkHandle> {
  if (dataset.publication !== "rows" && dataset.publication !== "source-index") {
    throw new Error(`Il dataset ${dataset.id} non espone chunk pubblici.`);
  }
  const chunkCount = integratedRowChunkCount(dataset.publicRows);
  if (!Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal >= chunkCount) {
    throw new Error(`Indice chunk fuori perimetro per ${dataset.id}.`);
  }
  const { artifactKey, artifactPath } = getChunkArtifactMeta(dataset, ordinal);
  const expectedHash = bundle.datasetProof.artifactSha256[artifactKey];
  if (!expectedHash) throw new Error(`Chunk righe non allowlisted per ${dataset.id}.`);

  const backend = process.env.DVNS_BUILD_DATA_BACKEND ?? process.env.DVNS_DATA_BACKEND ?? "filesystem";
  if (backend === "supabase") {
    const { readDatabaseChunk } = await import("@/lib/integrated-supabase-reader");
    const loaded = await readDatabaseChunk(bundle, dataset, ordinal, expectedHash, signal);
    completedChunkLoads += 1;
    maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, loaded.uncompressedBytes);
    return createHandleFromRows(
      `${artifactKey}:${expectedHash}`,
      loaded.ordinal,
      loaded.compressedBytes,
      loaded.uncompressedBytes,
      loaded.rows,
    );
  }
  if (backend !== "filesystem") throw new Error("Backend dati DVNS non valido.");

  const cacheKey = `${artifactKey}:${expectedHash}`;
  const cache = PROPERTY_DATASETS.has(dataset.id) ? validatedPropertyChunks : validatedChunks;
  const cached = cache.get(cacheKey);
  if (cached && isRegularFileIdentityUnchanged(artifactPath, cached.identity)) {
    throwIfAborted(signal);
    completedChunkLoads += 1;
    maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, cached.handle.uncompressedBytes);
    return cached.handle;
  }

  const { bytes: compressed, identity } = await readRegularWithIdentity(
    artifactPath,
    `Chunk ${ordinal} del dataset ${dataset.id}`,
    MAX_COMPRESSED_DATASET_CHUNK_BYTES,
    undefined,
    signal,
  );
  if (sha256Hex(compressed) !== expectedHash) {
    throw new Error(`I byte del chunk divergono dalla prova per ${dataset.id}.`);
  }
  if (cached) {
    cached.identity = identity;
    completedChunkLoads += 1;
    maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, cached.handle.uncompressedBytes);
    return cached.handle;
  }

  const uncompressed = await gunzipBounded(compressed, dataset.id, signal);
  const label = `Chunk ${ordinal} del dataset ${dataset.id}`;
  const text = decodeUtf8(uncompressed, label);
  const firstSourceRow = ordinal * INTEGRATED_ROW_CHUNK_ROWS + 1;
  const expectedRows = Math.min(
    INTEGRATED_ROW_CHUNK_ROWS,
    dataset.publicRows - firstSourceRow + 1,
  );
  const template = getDatasetTemplate(dataset);
  const streamed = streamValidateDatasetChunkText(
    text,
    template,
    dataset.id,
    firstSourceRow,
    expectedRows,
    isSafePublicHttpUrl,
    containsUnsafePublicUrl,
  );

  let handle: LoadedDatasetChunkHandle;
  let initialWeight: number;
  if (streamed.status === "ok") {
    handle = createLazyHandleFromValidatedText(
      cacheKey,
      ordinal,
      compressed.length,
      uncompressed.length,
      text,
      streamed.lineOffsets,
      streamed.lineCount,
      (nextWeight) => {
        cache.updateBytes(cacheKey, nextWeight);
      },
    );
    initialWeight = estimateLazyTextWeight(text, streamed.lineOffsets);
  } else {
    const rows = assertIntegratedDatasetChunk(
      dataset,
      ordinal,
      parseCanonicalJsonLines(uncompressed, label),
    );
    handle = createHandleFromRows(cacheKey, ordinal, compressed.length, uncompressed.length, rows);
    initialWeight = estimateMaterializedRowsWeight(uncompressed.length, rows.length);
  }

  completedChunkLoads += 1;
  maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, uncompressed.length);
  cache.set(cacheKey, { handle, identity, artifactPath }, initialWeight);
  return handle;
}

/**
 * Synchronous verified-cache hit for internal public-view scans when no queue pressure is active.
 * Returns `null` on miss, non-filesystem backend, in-flight load, or any stat/racy-stat mismatch
 * so caller falls through to the full async bounded loader.
 */
export function tryGetCachedDatasetChunkHandleSync(
  bundle: IntegratedSourceBundle,
  dataset: IntegratedDatasetCatalogEntry,
  ordinal: number,
  signal?: AbortSignal,
  backendOverride?: string,
): LoadedDatasetChunkHandle | null {
  throwIfAborted(signal);
  if (bundle.datasetsById.get(dataset.id) !== dataset) {
    throw new Error("Dataset non proveniente dalla allowlist validata.");
  }
  const backend = backendOverride ?? process.env.DVNS_BUILD_DATA_BACKEND ?? process.env.DVNS_DATA_BACKEND ?? "filesystem";
  if (backend !== "filesystem") return null;
  const loadState = getIntegratedLoadState();
  if (loadState.activeLoads !== 0 || loadState.queuedLoads !== 0) return null;
  if (inFlightChunkLoads.size > 0 && inFlightChunkLoads.has(`${dataset.id}:${ordinal}`)) return null;
  if (dataset.publication !== "rows" && dataset.publication !== "source-index") return null;
  const chunkCount = integratedRowChunkCount(dataset.publicRows);
  if (!Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal >= chunkCount) return null;
  const { artifactKey } = getChunkArtifactMeta(dataset, ordinal);
  const expectedHash = bundle.datasetProof.artifactSha256[artifactKey];
  if (!expectedHash) return null;
  const cache = PROPERTY_DATASETS.has(dataset.id) ? validatedPropertyChunks : validatedChunks;
  const cached = cache.get(`${artifactKey}:${expectedHash}`);
  if (!cached || !isRegularFileIdentityUnchanged(cached.artifactPath, cached.identity)) {
    return null;
  }
  completedChunkLoads += 1;
  maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, cached.handle.uncompressedBytes);
  return cached.handle;
}

/** Internal handle loader sharing the exact bounded slot, in-flight dedup and cache. */
export function loadIntegratedDatasetChunkHandle(
  bundle: IntegratedSourceBundle,
  dataset: IntegratedDatasetCatalogEntry,
  ordinal: number,
  signal?: AbortSignal,
): Promise<LoadedDatasetChunkHandle> {
  const fastHit = tryGetCachedDatasetChunkHandleSync(bundle, dataset, ordinal, signal);
  if (fastHit !== null) return Promise.resolve(fastHit);
  const key = `${dataset.id}:${ordinal}`;
  const existing = inFlightChunkLoads.get(key);
  if (existing) return attachConsumer(existing, signal);

  const controller = new AbortController();
  const pending = {} as InFlightChunkLoad;
  pending.controller = controller;
  pending.consumers = 0;
  pending.settled = false;
  pending.promise = withIntegratedDatasetLoadSlot(
    () => readDatasetChunkHandle(bundle, dataset, ordinal, controller.signal),
    controller.signal,
  ).finally(() => {
    pending.settled = true;
    if (inFlightChunkLoads.get(key) === pending) {
      inFlightChunkLoads.delete(key);
    }
  });
  inFlightChunkLoads.set(key, pending);
  return attachConsumer(pending, signal);
}

/** The dataset argument must come from the validated allowlist in the bundle. */
export function loadIntegratedDatasetChunk(
  bundle: IntegratedSourceBundle,
  dataset: IntegratedDatasetCatalogEntry,
  ordinal: number,
  signal?: AbortSignal,
): Promise<LoadedIntegratedDatasetChunk> {
  throwIfAborted(signal);
  const allowlisted = bundle.datasetsById.get(dataset.id);
  if (allowlisted !== dataset) {
    throw new Error("Dataset non proveniente dalla allowlist validata.");
  }
  const key = `${dataset.id}:${ordinal}`;
  const existing = inFlightChunkLoads.get(key);
  if (existing) return attachConsumer(existing, signal).then((handle) => handle.chunk);

  const controller = new AbortController();
  const pending = {} as InFlightChunkLoad;
  pending.controller = controller;
  pending.consumers = 0;
  pending.settled = false;
  pending.promise = withIntegratedDatasetLoadSlot(
    () => readDatasetChunkHandle(bundle, dataset, ordinal, controller.signal),
    controller.signal,
  ).finally(() => {
    pending.settled = true;
    if (inFlightChunkLoads.get(key) === pending) {
      inFlightChunkLoads.delete(key);
    }
  });
  inFlightChunkLoads.set(key, pending);
  return attachConsumer(pending, signal).then((handle) => handle.chunk);
}

function buildLineOffsetsFromText(text: string): Int32Array {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) count += 1;
  }
  const offsets = new Int32Array(count * 2);
  let row = 0;
  let lineStart = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) {
      offsets[row * 2] = lineStart;
      offsets[row * 2 + 1] = i;
      row += 1;
      lineStart = i + 1;
    }
  }
  return offsets;
}

function loadSortedHotTextBounded(
  sortedCacheKey: string,
  compressed: Buffer,
  datasetId: string,
  ordinal: number,
  signal?: AbortSignal,
): Promise<HotChunkText> {
  throwIfAborted(signal);
  const cached = sortedHotTextCache.get(sortedCacheKey);
  if (cached !== undefined) return Promise.resolve(cached);

  const existing = inFlightSortedHotTextLoads.get(sortedCacheKey);
  if (existing) return attachConsumer(existing, signal);

  const controller = new AbortController();
  const pending = {} as InFlightHotTextLoad;
  pending.controller = controller;
  pending.consumers = 0;
  pending.settled = false;
  pending.promise = withIntegratedDatasetLoadSlot(async (): Promise<HotChunkText> => {
    const uncompressed = await gunzipBounded(compressed, datasetId, controller.signal);
    const text = decodeUtf8(uncompressed, `Chunk ${ordinal} del dataset ${datasetId}`);
    const hot: HotChunkText = {
      text,
      lineOffsets: buildLineOffsetsFromText(text),
    };
    sortedHotTextCache.set(
      sortedCacheKey,
      hot,
      text.length * 2 + hot.lineOffsets.byteLength + 128,
    );
    return hot;
  }, controller.signal).finally(() => {
    pending.settled = true;
    if (inFlightSortedHotTextLoads.get(sortedCacheKey) === pending) {
      inFlightSortedHotTextLoads.delete(sortedCacheKey);
    }
  });
  inFlightSortedHotTextLoads.set(sortedCacheKey, pending);
  return attachConsumer(pending, signal);
}

function parseSliceFromLineOffsets(
  text: string,
  lineOffsets: Int32Array,
  startRow: number,
  rowCount: number,
): readonly IntegratedPublicRow[] {
  if (rowCount === 0) return EMPTY_ROWS;
  const out = new Array<IntegratedPublicRow>(rowCount);
  for (let i = 0; i < rowCount; i += 1) {
    const r = startRow + i;
    out[i] = parseValidatedPublicRowSlice<IntegratedPublicRow>(
      text,
      lineOffsets[r * 2]!,
      lineOffsets[r * 2 + 1]!,
    );
  }
  return out;
}

function estimateKeyRowsWeight(rows: readonly IntegratedPublicRow[]): number {
  return Math.max(256, rows.length * 1536);
}

function buildSortedKeyRangesFromRows(
  rows: readonly IntegratedPublicRow[],
  datasetId: string,
  column: string,
  firstSourceRow: number,
): { firstKey: string; lastKey: string; keyRanges: Map<string, number> } {
  const keyRanges = new Map<string, number>();
  let firstKey = "";
  let prevKey: string | null = null;
  let runStart = 0;
  let runCount = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]!;
    if (row.sourceRow !== firstSourceRow + i) {
      throw new Error(`Ordine dei chunk divergente in ${datasetId}.`);
    }
    const cell = row.cells[column];
    if (typeof cell !== "string") {
      throw new Error(`Chiave assente in ${datasetId}, riga ${row.sourceRow}.`);
    }
    if (i === 0) {
      firstKey = cell;
      prevKey = cell;
      runStart = 0;
      runCount = 1;
    } else if (prevKey === cell) {
      runCount += 1;
    } else {
      if (prevKey !== null && prevKey > cell) {
        throw new Error(`Dataset ${datasetId} non ordinato per ${column}.`);
      }
      keyRanges.set(prevKey!, (runStart << 11) | runCount);
      prevKey = cell;
      runStart = i;
      runCount = 1;
    }
  }
  if (prevKey !== null) {
    keyRanges.set(prevKey, (runStart << 11) | runCount);
  }
  return { firstKey, lastKey: prevKey ?? "", keyRanges };
}

/**
 * Synchronous verified-cache hit for sorted-chunk lookups on filesystem backend.
 * Returns `null` on cold miss, non-filesystem backend, or any stat/racy-stat mismatch.
 */
export function tryGetSortedChunkMatchesSync(
  bundle: IntegratedSourceBundle,
  dataset: IntegratedDatasetCatalogEntry,
  ordinal: number,
  column: string,
  key: string,
  signal?: AbortSignal,
  backendOverride?: string,
): LoadedSortedChunkMatches | null {
  throwIfAborted(signal);
  if (bundle.datasetsById.get(dataset.id) !== dataset) {
    throw new Error("Dataset non proveniente dalla allowlist validata.");
  }
  const backend = backendOverride ?? process.env.DVNS_BUILD_DATA_BACKEND ?? process.env.DVNS_DATA_BACKEND ?? "filesystem";
  if (backend !== "filesystem") return null;
  if (dataset.publication !== "rows" && dataset.publication !== "source-index") return null;
  const chunkCount = integratedRowChunkCount(dataset.publicRows);
  if (!Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal >= chunkCount) return null;

  const { artifactKey } = getChunkArtifactMeta(dataset, ordinal);
  const expectedHash = bundle.datasetProof.artifactSha256[artifactKey];
  if (!expectedHash) return null;

  const sortedCacheKey = `${artifactKey}:${expectedHash}:${column}`;
  const existingEntry = sortedChunkCache.get(sortedCacheKey);
  if (!existingEntry || !isRegularFileIdentityUnchanged(existingEntry.artifactPath, existingEntry.identity)) {
    return null;
  }

  const packed = existingEntry.keyRanges.get(key);
  if (packed === undefined) {
    completedChunkLoads += 1;
    maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, existingEntry.uncompressedBytes);
    return { firstKey: existingEntry.firstKey, lastKey: existingEntry.lastKey, rows: EMPTY_ROWS };
  }

  const rowCacheKey = `${sortedCacheKey}\0${key}`;
  const cachedRows = sortedKeyRowsCache.get(rowCacheKey);
  if (cachedRows !== undefined) {
    completedChunkLoads += 1;
    maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, existingEntry.uncompressedBytes);
    return { firstKey: existingEntry.firstKey, lastKey: existingEntry.lastKey, rows: cachedRows };
  }

  const startRow = packed >>> 11;
  const rowCount = packed & 0x7ff;

  const hotText = sortedHotTextCache.get(sortedCacheKey);
  if (hotText !== undefined) {
    const rows = parseSliceFromLineOffsets(hotText.text, hotText.lineOffsets, startRow, rowCount);
    sortedKeyRowsCache.set(rowCacheKey, rows, estimateKeyRowsWeight(rows));
    completedChunkLoads += 1;
    maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, existingEntry.uncompressedBytes);
    return { firstKey: existingEntry.firstKey, lastKey: existingEntry.lastKey, rows };
  }

  const fullCacheKey = `${artifactKey}:${expectedHash}`;
  const fullCache = PROPERTY_DATASETS.has(dataset.id) ? validatedPropertyChunks : validatedChunks;
  const fullCached = fullCache.get(fullCacheKey);
  if (fullCached && isRegularFileIdentityUnchanged(fullCached.artifactPath, fullCached.identity)) {
    const rows = fullCached.handle.rawText !== null && fullCached.handle.lineOffsets !== null
      ? parseSliceFromLineOffsets(fullCached.handle.rawText, fullCached.handle.lineOffsets, startRow, rowCount)
      : fullCached.handle.getRows().slice(startRow, startRow + rowCount);
    sortedKeyRowsCache.set(rowCacheKey, rows, estimateKeyRowsWeight(rows));
    completedChunkLoads += 1;
    maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, existingEntry.uncompressedBytes);
    return { firstKey: existingEntry.firstKey, lastKey: existingEntry.lastKey, rows };
  }

  return null;
}

/**
 * Compact, fail-closed sorted-chunk lookup for filesystem backend.
 * Returns `null` when backend is not `"filesystem"` so caller falls back to full chunk reads.
 * Preserves exact SHA-256 verification, canonical JSON validation, sortedness checks,
 * bounded concurrency, AbortSignal, and file stability detection without retaining
 * full 1,000-row JS object arrays across municipal scans.
 */
export async function loadIntegratedSortedChunkMatches(
  bundle: IntegratedSourceBundle,
  dataset: IntegratedDatasetCatalogEntry,
  ordinal: number,
  column: string,
  key: string,
  signal?: AbortSignal,
): Promise<LoadedSortedChunkMatches | null> {
  const fastHit = tryGetSortedChunkMatchesSync(bundle, dataset, ordinal, column, key, signal);
  if (fastHit !== null) return fastHit;

  throwIfAborted(signal);
  const allowlisted = bundle.datasetsById.get(dataset.id);
  if (allowlisted !== dataset) {
    throw new Error("Dataset non proveniente dalla allowlist validata.");
  }
  if (dataset.publication !== "rows" && dataset.publication !== "source-index") {
    throw new Error(`Il dataset ${dataset.id} non espone chunk pubblici.`);
  }
  const chunkCount = integratedRowChunkCount(dataset.publicRows);
  if (!Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal >= chunkCount) {
    throw new Error(`Indice chunk fuori perimetro per ${dataset.id}.`);
  }
  const backend = process.env.DVNS_BUILD_DATA_BACKEND ?? process.env.DVNS_DATA_BACKEND ?? "filesystem";
  if (backend !== "filesystem") return null;

  const { artifactKey, artifactPath } = getChunkArtifactMeta(dataset, ordinal);
  const expectedHash = bundle.datasetProof.artifactSha256[artifactKey];
  if (!expectedHash) throw new Error(`Chunk righe non allowlisted per ${dataset.id}.`);

  const sortedCacheKey = `${artifactKey}:${expectedHash}:${column}`;
  const existingEntry = sortedChunkCache.get(sortedCacheKey);
  if (existingEntry && isRegularFileIdentityUnchanged(artifactPath, existingEntry.identity)) {
    const packed = existingEntry.keyRanges.get(key);
    if (packed === undefined) {
      completedChunkLoads += 1;
      maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, existingEntry.uncompressedBytes);
      return { firstKey: existingEntry.firstKey, lastKey: existingEntry.lastKey, rows: EMPTY_ROWS };
    }
    const rowCacheKey = `${sortedCacheKey}\0${key}`;
    const cachedRows = sortedKeyRowsCache.get(rowCacheKey);
    if (cachedRows !== undefined) {
      completedChunkLoads += 1;
      maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, existingEntry.uncompressedBytes);
      return { firstKey: existingEntry.firstKey, lastKey: existingEntry.lastKey, rows: cachedRows };
    }
    const startRow = packed >>> 11;
    const rowCount = packed & 0x7ff;
    const hot = await loadSortedHotTextBounded(
      sortedCacheKey,
      existingEntry.compressed,
      dataset.id,
      ordinal,
      signal,
    );
    const rows = parseSliceFromLineOffsets(hot.text, hot.lineOffsets, startRow, rowCount);
    sortedKeyRowsCache.set(rowCacheKey, rows, estimateKeyRowsWeight(rows));
    completedChunkLoads += 1;
    maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, existingEntry.uncompressedBytes);
    return { firstKey: existingEntry.firstKey, lastKey: existingEntry.lastKey, rows };
  }

  // Cold load or file changed/racy: go through bounded load slot and in-flight deduplication.
  const inFlightKey = `${dataset.id}:${ordinal}:${column}`;
  let pending = inFlightSortedLoads.get(inFlightKey);
  if (!pending) {
    const controller = new AbortController();
    const pendingKeys = new Set<string>([key]);
    pending = {
      controller,
      consumers: 0,
      settled: false,
      pendingKeys,
      promise: withIntegratedDatasetLoadSlot(async (): Promise<InFlightSortedLoadResult> => {
        const { bytes: compressed, identity } = await readRegularWithIdentity(
          artifactPath,
          `Chunk ${ordinal} del dataset ${dataset.id}`,
          MAX_COMPRESSED_DATASET_CHUNK_BYTES,
          undefined,
          controller.signal,
        );
        if (sha256Hex(compressed) !== expectedHash) {
          throw new Error(`I byte del chunk divergono dalla prova per ${dataset.id}.`);
        }

        const uncompressed = await gunzipBounded(compressed, dataset.id, controller.signal);
        const label = `Chunk ${ordinal} del dataset ${dataset.id}`;
        const text = decodeUtf8(uncompressed, label);
        const firstSourceRow = ordinal * INTEGRATED_ROW_CHUNK_ROWS + 1;
        const expectedRows = Math.min(
          INTEGRATED_ROW_CHUNK_ROWS,
          dataset.publicRows - firstSourceRow + 1,
        );
        const template = getDatasetTemplate(dataset);
        const streamed = streamValidateDatasetChunkText(
          text,
          template,
          dataset.id,
          firstSourceRow,
          expectedRows,
          isSafePublicHttpUrl,
          containsUnsafePublicUrl,
          column,
        );

        let firstKey: string;
        let lastKey: string;
        let keyRanges: Map<string, number>;
        const initialRowsByKey = new Map<string, readonly IntegratedPublicRow[]>();

        if (streamed.status === "ok") {
          if (streamed.sortError !== undefined) {
            throw new Error(streamed.sortError);
          }
          firstKey = streamed.firstKey ?? "";
          lastKey = streamed.lastKey ?? "";
          keyRanges = streamed.keyRanges!;
          // Keep hot decompressed text + offsets in bounded LRU to avoid re-gunzip across sibling keys in scans.
          sortedHotTextCache.set(
            sortedCacheKey,
            { text, lineOffsets: streamed.lineOffsets },
            text.length * 2 + streamed.lineOffsets.byteLength + 128,
          );
          for (const requestedKey of pendingKeys) {
            const packed = keyRanges.get(requestedKey);
            if (packed === undefined) {
              initialRowsByKey.set(requestedKey, EMPTY_ROWS);
            } else {
              const slice = parseSliceFromLineOffsets(
                text,
                streamed.lineOffsets,
                packed >>> 11,
                packed & 0x7ff,
              );
              initialRowsByKey.set(requestedKey, slice);
              sortedKeyRowsCache.set(
                `${sortedCacheKey}\0${requestedKey}`,
                slice,
                estimateKeyRowsWeight(slice),
              );
            }
          }
        } else {
          const allRows = assertIntegratedDatasetChunk(
            dataset,
            ordinal,
            parseCanonicalJsonLines(uncompressed, label),
          );
          const built = buildSortedKeyRangesFromRows(allRows, dataset.id, column, firstSourceRow);
          firstKey = built.firstKey;
          lastKey = built.lastKey;
          keyRanges = built.keyRanges;
          for (const requestedKey of pendingKeys) {
            const packed = keyRanges.get(requestedKey);
            if (packed === undefined) {
              initialRowsByKey.set(requestedKey, EMPTY_ROWS);
            } else {
              const startRow = packed >>> 11;
              const slice = allRows.slice(startRow, startRow + (packed & 0x7ff));
              initialRowsByKey.set(requestedKey, slice);
              sortedKeyRowsCache.set(
                `${sortedCacheKey}\0${requestedKey}`,
                slice,
                estimateKeyRowsWeight(slice),
              );
            }
          }
        }

        const entry: CompactSortedChunk = {
          ordinal,
          identity,
          artifactPath,
          compressed,
          compressedBytes: compressed.length,
          uncompressedBytes: uncompressed.length,
          firstKey,
          lastKey,
          keyRanges,
        };
        const weight = compressed.length + keyRanges.size * 64 + 256;
        sortedChunkCache.set(sortedCacheKey, entry, weight);
        completedChunkLoads += 1;
        maxObservedChunkRawBytes = Math.max(maxObservedChunkRawBytes, uncompressed.length);
        return { entry, initialRowsByKey };
      }, controller.signal).finally(() => {
        pending!.settled = true;
        if (inFlightSortedLoads.get(inFlightKey) === pending) {
          inFlightSortedLoads.delete(inFlightKey);
        }
      }),
    };
    inFlightSortedLoads.set(inFlightKey, pending);
  } else {
    pending.pendingKeys.add(key);
  }

  const loaded = await attachConsumer(pending, signal);
  const direct = loaded.initialRowsByKey.get(key);
  if (direct !== undefined) {
    return { firstKey: loaded.entry.firstKey, lastKey: loaded.entry.lastKey, rows: direct };
  }
  const packed = loaded.entry.keyRanges.get(key);
  if (packed === undefined) {
    return { firstKey: loaded.entry.firstKey, lastKey: loaded.entry.lastKey, rows: EMPTY_ROWS };
  }
  const rowCacheKey = `${sortedCacheKey}\0${key}`;
  const cachedRows = sortedKeyRowsCache.get(rowCacheKey);
  if (cachedRows !== undefined) {
    return { firstKey: loaded.entry.firstKey, lastKey: loaded.entry.lastKey, rows: cachedRows };
  }
  const hot =
    sortedHotTextCache.get(sortedCacheKey) ??
    await loadSortedHotTextBounded(
      sortedCacheKey,
      loaded.entry.compressed,
      dataset.id,
      ordinal,
      signal,
    );
  const rows = parseSliceFromLineOffsets(hot.text, hot.lineOffsets, packed >>> 11, packed & 0x7ff);
  sortedKeyRowsCache.set(rowCacheKey, rows, estimateKeyRowsWeight(rows));
  return { firstKey: loaded.entry.firstKey, lastKey: loaded.entry.lastKey, rows };
}

async function gunzipBounded(
  compressed: Buffer,
  datasetId: string,
  signal?: AbortSignal,
): Promise<Buffer> {
  throwIfAborted(signal);
  let uncompressed: Buffer;
  try {
    uncompressed = await unzip(compressed, {
      maxOutputLength: INTEGRATED_ROW_CHUNK_MAX_RAW_BYTES,
    });
  } catch (error) {
    throw new Error(`Chunk compresso non valido o oltre limite per ${datasetId}.`, {
      cause: error,
    });
  }
  throwIfAborted(signal);
  if (uncompressed.length > INTEGRATED_ROW_CHUNK_MAX_RAW_BYTES) {
    throw new Error(`Chunk decompresso troppo grande per ${datasetId}.`);
  }
  return uncompressed;
}

function attachConsumer<T>(
  pending: { promise: Promise<T>; controller: AbortController; consumers: number; settled: boolean },
  signal?: AbortSignal,
): Promise<T> {
  throwIfAborted(signal);
  if (pending.consumers >= MAX_CONSUMERS_PER_CHUNK) {
    return Promise.reject(new IntegratedLoadOverloadedError());
  }
  pending.consumers += 1;
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = () => {
      if (finished) return false;
      finished = true;
      signal?.removeEventListener("abort", onAbort);
      pending.consumers -= 1;
      if (pending.consumers === 0 && !pending.settled) pending.controller.abort();
      return true;
    };
    const onAbort = () => {
      if (finish()) reject(abortedError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    pending.promise.then(
      (value) => {
        if (finish()) resolve(value);
      },
      (error) => {
        if (finish()) reject(error);
      },
    );
  });
}

/** Test-only observability for the bounded, server-internal artifact loader. */
export function getIntegratedDatasetLoaderDiagnosticsForTests() {
  return {
    ...getIntegratedLoadState(),
    maxConsumersPerChunk: MAX_CONSUMERS_PER_CHUNK,
    inFlightChunkKeys: [...inFlightChunkLoads.keys()],
    completedChunkLoads,
    maxObservedChunkRawBytes,
  } as const;
}

export function resetIntegratedDatasetLoaderDiagnosticsForTests(): void {
  const { activeLoads, queuedLoads } = getIntegratedLoadState();
  if (activeLoads !== 0 || queuedLoads !== 0 || inFlightChunkLoads.size !== 0) {
    throw new Error("Impossibile azzerare la diagnostica durante un caricamento.");
  }
  completedChunkLoads = 0;
  maxObservedChunkRawBytes = 0;
}

export function readRegularFileForTests(path: string, maximumBytes: number): Promise<Buffer> {
  return readRegular(path, "File di test", maximumBytes);
}

export function parseCanonicalJsonLinesForTests(bytes: Buffer): unknown[] {
  return parseCanonicalJsonLines(bytes, "JSONL di test");
}

export function gunzipDatasetChunkForTests(bytes: Buffer): Promise<Buffer> {
  return gunzipBounded(bytes, "test");
}
