import "server-only";

import { siopeChunks } from "@/lib/siope-chunk-index";
import {
  getLoadedIntegratedSourceBundleSync,
  loadIntegratedDatasetChunk,
  loadIntegratedDatasetChunkHandle,
  loadIntegratedSourceBundle,
  tryGetCachedDatasetChunkHandleSync,
  type IntegratedSourceBundle,
  type LoadedDatasetChunkHandle,
} from "@/lib/integrated-sources";
import { ArtifactCache } from "@/lib/data/artifact-cache";
import {
  findAsciiCandidateRowsInChunkText,
  isPrintableAsciiWithoutQuoteOrBackslash,
  parseValidatedPublicRowSlice,
} from "@/lib/integrated-canonical-index";
import type {
  IntegratedDatasetCatalogEntry,
  IntegratedEvidenceLabel,
  IntegratedLicenseStatus,
  IntegratedPublication,
  IntegratedPublicRow,
  IntegratedSourceMetadata,
  PublicSourceCatalogEntry,
} from "@/lib/integrated-source-contract";
import {
  canonicalJson,
  INTEGRATED_ROW_CHUNK_MAX_RAW_BYTES,
  INTEGRATED_ROW_CHUNK_ROWS,
  sha256Hex,
} from "@/lib/integrated-source-contract";

export const INTEGRATED_DEFAULT_LIMIT = 50;
export const INTEGRATED_MAX_LIMIT = 100;
export const INTEGRATED_MAX_QUERY_LENGTH = 200;
export const INTEGRATED_MAX_CURSOR_LENGTH = 512;
export const INTEGRATED_MAX_SEARCH_CHUNKS = 8;
export const INTEGRATED_MAX_SEARCH_ROWS = 8_000;
export const INTEGRATED_MAX_SEARCH_RAW_BYTES = 16 * 1024 * 1024;
const INTEGRATED_MAX_SOURCE_OFFSET = 100_000;

export class IntegratedQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IntegratedQueryError";
  }
}

export class IntegratedDatasetNotFoundError extends Error {
  constructor(datasetId: string) {
    super(`Dataset non trovato: ${datasetId}`);
    this.name = "IntegratedDatasetNotFoundError";
  }
}

export type IntegratedDatasetMetadata = {
  id: string;
  title: string;
  domain: string;
  authority: string;
  licenseStatus: IntegratedLicenseStatus;
  publication: IntegratedPublication;
  evidenceLabel: IntegratedEvidenceLabel;
  sourceRows: number;
  publicRows: number;
  rowsWithPublicSource: number;
  headers: readonly string[];
  caveats: readonly string[];
  sourceMetadata: IntegratedSourceMetadata;
  provenanceHref: string;
  queryable: boolean;
  publicationNote: string;
  reuseNote: string;
};

export type IntegratedDatasetResult = {
  dataset: IntegratedDatasetMetadata;
  query: string | null;
  limit: number;
  offset: number | null;
  /** Exact without q; exact for a filtered scan only when one response exhausts it; otherwise null. */
  matchedRows: number | null;
  rows: readonly IntegratedPublicRow[];
  pagination: {
    returned: number;
    scannedRows: number;
    scanStartSourceRow: number | null;
    scanEndSourceRow: number | null;
    /** Resumes at the next unscanned source row and is bound to dataset, release and normalized q. */
    nextCursor: string | null;
    exhausted: boolean;
  };
};

export type PublicSourceResult = {
  query: string | null;
  disposition: "published" | "quarantined" | null;
  limit: number;
  offset: number;
  matchedSources: number;
  sources: readonly PublicSourceCatalogEntry[];
};

type DatasetSelectorInput = {
  datasetId: unknown;
  q?: unknown;
  /** Exact cell matches on public headers; used with cursor pagination, not offset. */
  equals?: Readonly<Record<string, string>>;
  /**
   * Alternative exact matches: a row is kept if it satisfies `equals` and at least one
   * entry of `matchAnyEquals` (each entry is an AND over its own columns).
   */
  matchAnyEquals?: readonly Readonly<Record<string, string>>[];
  limit?: unknown;
  offset?: unknown;
  cursor?: unknown;
  signal?: AbortSignal;
};

type SourceSelectorInput = {
  q?: unknown;
  disposition?: unknown;
  limit?: unknown;
  offset?: unknown;
};

function singleString(value: unknown, label: string, optional = true): string | undefined {
  if (value === undefined || value === null || value === "") {
    if (optional) return undefined;
    throw new IntegratedQueryError(`Il parametro ${label} è obbligatorio.`);
  }
  if (Array.isArray(value) || typeof value !== "string") {
    throw new IntegratedQueryError(`Il parametro ${label} deve comparire una sola volta.`);
  }
  return value;
}

function boundedInteger(
  value: unknown,
  label: string,
  fallback: number,
  maximum: number,
  minimum = 0,
): number {
  if (value === undefined || value === null || value === "") return fallback;
  if (Array.isArray(value)) {
    throw new IntegratedQueryError(`Il parametro ${label} deve comparire una sola volta.`);
  }
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^\d+$/.test(text)) {
    throw new IntegratedQueryError(`Il parametro ${label} deve essere un intero non negativo.`);
  }
  const parsed = Number(text);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new IntegratedQueryError(
      `Il parametro ${label} deve essere compreso tra ${minimum} e ${maximum}.`,
    );
  }
  return parsed;
}

function normalizedQuery(value: unknown): string | null {
  const text = singleString(value, "q");
  if (text === undefined) return null;
  const trimmed = text.trim();
  if (trimmed.length > INTEGRATED_MAX_QUERY_LENGTH) {
    throw new IntegratedQueryError(
      `Il parametro q non può superare ${INTEGRATED_MAX_QUERY_LENGTH} caratteri.`,
    );
  }
  return trimmed === "" ? null : trimmed;
}

type IntegratedCursorPayload = {
  datasetId: string;
  nextSourceRow: number;
  querySha256: string;
  releaseSetSha256: string;
  v: 2;
};

const CURSOR_KEYS = [
  "datasetId",
  "nextSourceRow",
  "querySha256",
  "releaseSetSha256",
  "v",
] as const;

type DatasetScanFilter = {
  q: string | null;
  equals: Readonly<Record<string, string>>;
  matchAnyEquals: readonly Readonly<Record<string, string>>[];
};

const EMPTY_EQUALS: Readonly<Record<string, string>> = Object.freeze({});
const EMPTY_MATCH_ANY: readonly Readonly<Record<string, string>>[] = Object.freeze([]);
const EMPTY_FOLDED_EQUALS: readonly (readonly [string, string])[] = Object.freeze([]);
const EMPTY_FOLDED_MATCH_ANY: readonly (readonly (readonly [string, string])[])[] = Object.freeze([]);

function normalizeEquals(
  value: DatasetSelectorInput["equals"],
  headers: readonly string[],
): Readonly<Record<string, string>> {
  if (value === undefined) return EMPTY_EQUALS;
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new IntegratedQueryError("Il parametro equals non è valido.");
  }
  const allowed = new Set(headers);
  const normalized: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(value)) {
    const key = rawKey.trim();
    if (!allowed.has(key)) {
      throw new IntegratedQueryError(`Il filtro colonna ${key} non appartiene a questo dataset.`);
    }
    if (typeof rawValue !== "string" || rawValue.trim() === "") {
      throw new IntegratedQueryError(`Il filtro colonna ${key} deve essere una stringa non vuota.`);
    }
    if (rawValue.length > INTEGRATED_MAX_QUERY_LENGTH) {
      throw new IntegratedQueryError(
        `Il filtro colonna ${key} non può superare ${INTEGRATED_MAX_QUERY_LENGTH} caratteri.`,
      );
    }
    normalized[key] = rawValue.trim();
  }
  return Object.fromEntries(Object.entries(normalized).sort(([left], [right]) => left.localeCompare(right)));
}

function normalizeMatchAnyEquals(
  value: DatasetSelectorInput["matchAnyEquals"],
  headers: readonly string[],
): readonly Readonly<Record<string, string>>[] {
  if (value === undefined) return EMPTY_MATCH_ANY;
  if (!Array.isArray(value) || value.length === 0) {
    throw new IntegratedQueryError("Il parametro matchAnyEquals non è valido.");
  }
  return value.map((entry) => normalizeEquals(entry, headers));
}

const pureQueryCursorHashCache = new ArtifactCache<string>(128, 32 * 1024);
const pureQueryEncodedCursorCache = new ArtifactCache<string>(128, 64 * 1024);

function cursorFilterSha256(filter: DatasetScanFilter): string {
  if (
    filter.matchAnyEquals.length === 0 &&
    (filter.equals === EMPTY_EQUALS || Object.keys(filter.equals).length === 0)
  ) {
    const folded = filter.q?.toLowerCase() ?? null;
    const key = folded === null ? "\0" : `q:${folded}`;
    let cached = pureQueryCursorHashCache.get(key);
    if (cached === undefined) {
      cached = sha256Hex(canonicalJson({
        equals: filter.equals,
        matchAnyEquals: filter.matchAnyEquals,
        q: folded,
      }));
      pureQueryCursorHashCache.set(key, cached, key.length + 64);
    }
    return cached;
  }
  return sha256Hex(canonicalJson({
    equals: filter.equals,
    matchAnyEquals: filter.matchAnyEquals,
    q: filter.q?.toLowerCase() ?? null,
  }));
}

function encodeDatasetCursor(
  dataset: IntegratedDatasetCatalogEntry,
  releaseSetSha256: string,
  filter: DatasetScanFilter,
  nextSourceRow: number,
): string {
  const isPureQ =
    filter.matchAnyEquals.length === 0 &&
    (filter.equals === EMPTY_EQUALS || Object.keys(filter.equals).length === 0);
  if (isPureQ) {
    const folded = filter.q?.toLowerCase() ?? null;
    const cacheKey = JSON.stringify([dataset.id, releaseSetSha256, folded, nextSourceRow]);
    let cached = pureQueryEncodedCursorCache.get(cacheKey);
    if (cached !== undefined) return cached;
    const payload: IntegratedCursorPayload = {
      datasetId: dataset.id,
      nextSourceRow,
      querySha256: cursorFilterSha256(filter),
      releaseSetSha256,
      v: 2,
    };
    cached = Buffer.from(canonicalJson(payload), "utf8").toString("base64url");
    pureQueryEncodedCursorCache.set(cacheKey, cached, cached.length + 64);
    return cached;
  }
  const payload: IntegratedCursorPayload = {
    datasetId: dataset.id,
    nextSourceRow,
    querySha256: cursorFilterSha256(filter),
    releaseSetSha256,
    v: 2,
  };
  return Buffer.from(canonicalJson(payload), "utf8").toString("base64url");
}

function decodeDatasetCursor(
  value: unknown,
  dataset: IntegratedDatasetCatalogEntry,
  releaseSetSha256: string,
  filter: DatasetScanFilter,
): IntegratedCursorPayload | null {
  const token = singleString(value, "cursor");
  if (token === undefined) return null;
  if (
    token.length > INTEGRATED_MAX_CURSOR_LENGTH ||
    token.length < 16 ||
    !/^[A-Za-z0-9_-]+$/.test(token)
  ) {
    throw new IntegratedQueryError("Il parametro cursor non è valido.");
  }
  let decoded: Buffer;
  let raw: unknown;
  try {
    decoded = Buffer.from(token, "base64url");
    if (decoded.toString("base64url") !== token) throw new Error("base64url non canonico");
    raw = JSON.parse(decoded.toString("utf8"));
  } catch {
    throw new IntegratedQueryError("Il parametro cursor non è valido.");
  }
  if (
    raw === null ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    canonicalJson(raw) !== decoded.toString("utf8") ||
    Object.keys(raw).join("\n") !== CURSOR_KEYS.join("\n")
  ) {
    throw new IntegratedQueryError("Il parametro cursor non è canonico.");
  }
  const cursor = raw as Record<string, unknown>;
  if (
    cursor.v !== 2 ||
    cursor.datasetId !== dataset.id ||
    cursor.releaseSetSha256 !== releaseSetSha256 ||
    cursor.querySha256 !== cursorFilterSha256(filter) ||
    typeof cursor.querySha256 !== "string" ||
    !/^[0-9a-f]{64}$/.test(cursor.querySha256) ||
    typeof cursor.releaseSetSha256 !== "string" ||
    !/^[0-9a-f]{64}$/.test(cursor.releaseSetSha256) ||
    !Number.isSafeInteger(cursor.nextSourceRow) ||
    (cursor.nextSourceRow as number) < 1 ||
    (cursor.nextSourceRow as number) > dataset.publicRows + 1
  ) {
    throw new IntegratedQueryError(
      "Il parametro cursor non appartiene a questo dataset, rilascio o filtro.",
    );
  }
  return cursor as IntegratedCursorPayload;
}

function isQueryable(dataset: IntegratedDatasetCatalogEntry): boolean {
  return dataset.publication === "rows" || dataset.publication === "source-index";
}

function publicationNote(dataset: IntegratedDatasetCatalogEntry): string {
  if (dataset.publication === "rows") {
    return "Le righe pubbliche sono interrogabili senza cambiare i valori della sorgente.";
  }
  if (dataset.publication === "source-index") {
    return "L'indice pubblico delle fonti è interrogabile riga per riga.";
  }
  if (dataset.publication === "catalog-only") {
    return "Il dataset è integrato e contato, ma non produce righe pubbliche in questa vista.";
  }
  return "Il materiale è integrato e contato come derivato, senza trasformarlo in righe di fonte.";
}

function reuseNote(dataset: IntegratedDatasetCatalogEntry): string {
  if (dataset.licenseStatus === "verified-open-cad-art52-cc-by-4.0") {
    return "Riuso ai sensi dell’art. 52 CAD e delle linee guida AgID: CC BY 4.0 per apertura predefinita; nessuna licenza specifica indicata dalla fonte.";
  }
  if (dataset.licenseStatus === "verified-open-cc-by-sa-4.0") {
    return "Riuso verificato: CC BY-SA 4.0. Attribuire la fonte e condividere gli adattamenti con la stessa licenza.";
  }
  if (dataset.licenseStatus === "verified-open-eu-reuse") {
    return "Riuso degli avvisi GUUE consentito dalla nota TED, salvo diversa indicazione (decisione 2011/833/UE); metadati SIMAP CC0 1.0.";
  }
  if (dataset.licenseStatus === "verified-open-iodl-2.0") {
    return "Riuso verificato: Italian Open Data License (IODL) 2.0.";
  }
  if (dataset.licenseStatus === "verified-open-cc-by-4.0") {
    return "Riuso verificato: CC BY 4.0.";
  }
  if (dataset.licenseStatus === "verified-open-cc-by-3.0") {
    return "Riuso verificato: CC BY 3.0.";
  }
  if (dataset.licenseStatus === "verified-open-cc-by-3.0-it") {
    return "Riuso verificato: CC BY 3.0 IT (portale open data AdE/MEF).";
  }
  return "Condizioni di riuso non dichiarate nella sorgente: verificare l'asset primario prima di riutilizzarlo.";
}

/** Public titles that should read clearer than the raw catalog slug/title. */
const PUBLIC_DATASET_TITLES: Readonly<Record<string, string>> = {
  vincitori: "Fornitori per settore e importo",
  "gruppi-vincitori": "Gruppi societari dei fornitori",
  "vincitori-cig": "Collegamenti fornitore-CIG",
};

function publicTitle(dataset: IntegratedDatasetCatalogEntry): string {
  return PUBLIC_DATASET_TITLES[dataset.id] ?? dataset.title;
}

const metadataCache = new WeakMap<IntegratedDatasetCatalogEntry, IntegratedDatasetMetadata>();

function publicMetadata(dataset: IntegratedDatasetCatalogEntry): IntegratedDatasetMetadata {
  let cached = metadataCache.get(dataset);
  if (cached) return cached;
  cached = {
    id: dataset.id,
    title: publicTitle(dataset),
    domain: dataset.domain,
    authority: dataset.authority,
    licenseStatus: dataset.licenseStatus,
    publication: dataset.publication,
    evidenceLabel: dataset.evidenceLabel,
    sourceRows: dataset.rows,
    publicRows: dataset.publicRows,
    rowsWithPublicSource: dataset.rowsWithPublicSource,
    headers: dataset.headers,
    caveats: dataset.caveats,
    sourceMetadata: dataset.sourceMetadata,
    provenanceHref: `/fonti/copertura#dataset-${dataset.id}`,
    queryable: isQueryable(dataset),
    publicationNote: publicationNote(dataset),
    reuseNote: reuseNote(dataset),
  };
  metadataCache.set(dataset, cached);
  return cached;
}

const EMPTY_INT32 = new Int32Array(0);
type ChunkMegaHaystack = Readonly<{ haystack: string; rowStarts: Int32Array }>;
// Dedicated bounded caches for non-ASCII haystacks and pure-query hit lists so full corpus scans
// cannot accumulate untracked retained memory inside validatedChunks.
const chunkMegaHaystackCache = new ArtifactCache<ChunkMegaHaystack>(8, 4 * 1024 * 1024);
const chunkQueryHitsCache = new ArtifactCache<Int32Array>(64, 512 * 1024);

function rowContains(row: IntegratedPublicRow, foldedQuery: string): boolean {
  const cells = row.cells;
  for (const key in cells) {
    if (!Object.hasOwn(cells, key)) continue;
    const value = cells[key];
    if (value !== null && value !== undefined && value.toLowerCase().includes(foldedQuery)) {
      return true;
    }
  }
  return false;
}

function rowMatchesEquals(
  row: IntegratedPublicRow,
  equals: readonly (readonly [string, string])[],
): boolean {
  for (let i = 0; i < equals.length; i += 1) {
    const pair = equals[i]!;
    const actual = row.cells[pair[0]];
    if (actual === null || actual === undefined) return false;
    if (actual.toLowerCase() !== pair[1]) return false;
  }
  return true;
}

function prepareRowFilter(filter: DatasetScanFilter) {
  const foldEquals = (equals: Readonly<Record<string, string>>) =>
    equals === EMPTY_EQUALS
      ? EMPTY_FOLDED_EQUALS
      : Object.entries(equals).map(([header, expected]) => [header, expected.toLowerCase()] as const);
  return {
    q: filter.q?.toLowerCase() ?? null,
    equals: foldEquals(filter.equals),
    matchAnyEquals: filter.matchAnyEquals.length === 0
      ? EMPTY_FOLDED_MATCH_ANY
      : filter.matchAnyEquals.map(foldEquals),
  };
}

function rowMatchesFilter(row: IntegratedPublicRow, filter: ReturnType<typeof prepareRowFilter>): boolean {
  if (filter.equals.length > 0 && !rowMatchesEquals(row, filter.equals)) return false;
  if (
    filter.matchAnyEquals.length > 0
    && !filter.matchAnyEquals.some((candidate) => rowMatchesEquals(row, candidate))
  ) {
    return false;
  }
  if (filter.q === null) return true;
  return rowContains(row, filter.q);
}

function ensureChunkMegaHaystack(handle: LoadedDatasetChunkHandle): ChunkMegaHaystack {
  const cached = chunkMegaHaystackCache.get(handle.cacheKey);
  if (cached !== undefined) return cached;

  const count = handle.lineCount;
  const rowStarts = new Int32Array(count + 1);
  const parts = new Array<string>(count);
  let offset = 0;

  // Build directly from rawText slices when available so non-ASCII queries do not force
  // full chunk row materialization and retain 1,000 parsed JS row objects.
  const rawText = handle.rawText;
  const lineOffsets = handle.lineOffsets;
  if (rawText !== null && lineOffsets !== null) {
    for (let i = 0; i < count; i += 1) {
      rowStarts[i] = offset;
      const row = parseValidatedPublicRowSlice<IntegratedPublicRow>(
        rawText,
        lineOffsets[i * 2]!,
        lineOffsets[i * 2 + 1]!,
      );
      const cells = row.cells;
      let rowStr = "";
      let first = true;
      for (const key in cells) {
        if (!Object.hasOwn(cells, key)) continue;
        const value = cells[key];
        if (value === null || value === undefined) continue;
        if (!first) rowStr += "\0";
        rowStr += value.toLowerCase();
        first = false;
      }
      parts[i] = rowStr;
      offset += rowStr.length + 1;
    }
  } else {
    const rows = handle.getRows();
    for (let i = 0; i < count; i += 1) {
      rowStarts[i] = offset;
      const cells = rows[i]!.cells;
      let rowStr = "";
      let first = true;
      for (const key in cells) {
        if (!Object.hasOwn(cells, key)) continue;
        const value = cells[key];
        if (value === null || value === undefined) continue;
        if (!first) rowStr += "\0";
        rowStr += value.toLowerCase();
        first = false;
      }
      parts[i] = rowStr;
      offset += rowStr.length + 1;
    }
  }
  rowStarts[count] = offset;
  const haystack = parts.join("\x01");
  const entry: ChunkMegaHaystack = { haystack, rowStarts };
  chunkMegaHaystackCache.set(
    handle.cacheKey,
    entry,
    haystack.length * 2 + rowStarts.byteLength + 128,
  );
  return entry;
}

function matchChunkPureQuery(handle: LoadedDatasetChunkHandle, foldedQuery: string): Int32Array {
  const memo = handle.searchMemo;
  const hitsKey = JSON.stringify([handle.cacheKey, foldedQuery]);
  const cached = chunkQueryHitsCache.get(hitsKey);
  if (cached !== undefined) return cached;

  let hits: Int32Array;
  const rawText = handle.rawText;
  const lineOffsets = handle.lineOffsets;
  if (
    rawText !== null &&
    lineOffsets !== null &&
    isPrintableAsciiWithoutQuoteOrBackslash(foldedQuery)
  ) {
    if (memo.hasSpecialNonAsciiFold === null) {
      memo.hasSpecialNonAsciiFold =
        rawText.includes("\u0130") || rawText.includes("\u212a");
    }
    if (!memo.hasSpecialNonAsciiFold) {
      const candidates = findAsciiCandidateRowsInChunkText(
        rawText,
        lineOffsets,
        handle.lineCount,
        foldedQuery,
        0,
        handle.lineCount,
      );
      if (candidates.length === 0) {
        hits = EMPTY_INT32;
      } else {
        const verified: number[] = [];
        for (let i = 0; i < candidates.length; i += 1) {
          const rowIdx = candidates[i]!;
          if (rowContains(handle.getRow(rowIdx), foldedQuery)) {
            verified.push(rowIdx);
          }
        }
        hits = verified.length === 0 ? EMPTY_INT32 : Int32Array.from(verified);
      }
      chunkQueryHitsCache.set(hitsKey, hits, hits.byteLength + hitsKey.length * 2 + 64);
      return hits;
    }
  }

  if (!foldedQuery.includes("\0") && !foldedQuery.includes("\x01")) {
    const { haystack, rowStarts } = ensureChunkMegaHaystack(handle);
    const count = handle.lineCount;
    const matched: number[] = [];
    let pos = 0;
    let row = 0;
    for (;;) {
      const idx = haystack.indexOf(foldedQuery, pos);
      if (idx < 0) break;
      let lo = row;
      let hi = count - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (rowStarts[mid + 1]! <= idx) lo = mid + 1;
        else hi = mid;
      }
      matched.push(lo);
      row = lo + 1;
      if (row >= count) break;
      pos = rowStarts[row]!;
    }
    hits = matched.length === 0 ? EMPTY_INT32 : Int32Array.from(matched);
  } else {
    const rows = handle.getRows();
    const matched: number[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      if (rowContains(rows[i]!, foldedQuery)) matched.push(i);
    }
    hits = matched.length === 0 ? EMPTY_INT32 : Int32Array.from(matched);
  }

  chunkQueryHitsCache.set(hitsKey, hits, hits.byteLength + hitsKey.length * 2 + 64);
  return hits;
}

function lowerBoundInt32(arr: Int32Array, target: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid]! < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

type IntegratedDataOverview = Readonly<{
  complete: true;
  generatedAt: string;
  totals: IntegratedSourceBundle["catalog"]["totals"];
  datasets: IntegratedDatasetMetadata[];
}>;

const overviewCache = new WeakMap<IntegratedSourceBundle, IntegratedDataOverview>();

export async function getIntegratedDataOverview() {
  const bundle = await loadIntegratedSourceBundle();
  let cached = overviewCache.get(bundle);
  if (!cached) {
    cached = {
      complete: bundle.release.complete,
      generatedAt: bundle.catalog.generatedAt,
      totals: bundle.catalog.totals,
      datasets: bundle.catalog.datasets.map(publicMetadata),
    } as const;
    overviewCache.set(bundle, cached);
  }
  return cached;
}

const SORTED_PUBLIC_COLUMNS: Readonly<Record<string, string>> = {
  "mim-scuole-statali-comuni": "Codice ISTAT comune",
  "mef-patrimonio-beni-2023": "Codice fiscale ente",
  "mef-patrimonio-contratti-2023": "Codice fiscale ente",
  "mef-patrimonio-adempimento-2023": "Codice fiscale ente",
  "mef-patrimonio-fabbricati-fermi-2023": "Codice regione del bene",
};

export async function getIntegratedPublicDatasetMetadata(datasetId: string): Promise<IntegratedDatasetMetadata> {
  const bundle = await loadIntegratedSourceBundle();
  const dataset = bundle.datasetsById.get(datasetId);
  if (!dataset) throw new IntegratedDatasetNotFoundError(datasetId);
  const metadata = publicMetadata(dataset);
  if (!metadata.queryable) throw new IntegratedQueryError("Il dataset non espone righe pubbliche.");
  return metadata;
}

let sortedLookupModule: typeof import("@/lib/integrated-sorted-lookup") | null = null;
let sortedLookupPromise: Promise<typeof import("@/lib/integrated-sorted-lookup")> | null = null;

async function getSortedLookupModule() {
  if (sortedLookupModule) return sortedLookupModule;
  sortedLookupPromise ??= import("@/lib/integrated-sorted-lookup").then((mod) => {
    sortedLookupModule = mod;
    return mod;
  });
  return sortedLookupPromise;
}

/** Synchronous warm-path sorted dataset lookup for server callers. Returns null on cold miss. */
export function trySelectIntegratedSortedDatasetRowsSync(
  datasetId: string,
  column: string,
  key: string,
  signal?: AbortSignal,
  backendOverride?: string,
) {
  if (SORTED_PUBLIC_COLUMNS[datasetId] !== column) {
    throw new IntegratedQueryError("Il dataset non ha un ordinamento verificato per questa colonna.");
  }
  if (sortedLookupModule === null) return null;
  const bundle = getLoadedIntegratedSourceBundleSync();
  if (bundle === null) return null;
  const dataset = bundle.datasetsById.get(datasetId);
  if (!dataset) throw new IntegratedDatasetNotFoundError(datasetId);
  const metadata = publicMetadata(dataset);
  if (!metadata.queryable) throw new IntegratedQueryError("Il dataset non espone righe pubbliche.");
  const result = sortedLookupModule.trySelectSortedRowsSync(datasetId, column, key, signal, backendOverride);
  if (result === null) return null;
  return { ...result, dataset: metadata };
}

/** Only ETL-proven orderings may bypass a scan; rows still pass the release proof. */
export async function selectIntegratedSortedDatasetRows(datasetId: string, column: string, key: string, signal?: AbortSignal) {
  const syncHit = trySelectIntegratedSortedDatasetRowsSync(datasetId, column, key, signal);
  if (syncHit !== null) return syncHit;
  if (SORTED_PUBLIC_COLUMNS[datasetId] !== column) {
    throw new IntegratedQueryError("Il dataset non ha un ordinamento verificato per questa colonna.");
  }
  const metadata = await getIntegratedPublicDatasetMetadata(datasetId);
  const { selectSortedRows } = await getSortedLookupModule();
  const result = await selectSortedRows(datasetId, column, key, signal);
  return { ...result, dataset: metadata };
}

/** Budgeted selector for public search, filters and pagination. */
export async function selectIntegratedDataset(
  input: DatasetSelectorInput,
): Promise<IntegratedDatasetResult> {
  const datasetId = singleString(input.datasetId, "dataset", false)!;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(datasetId)) {
    throw new IntegratedDatasetNotFoundError(datasetId);
  }
  const q = normalizedQuery(input.q);
  const limit = boundedInteger(input.limit, "limit", INTEGRATED_DEFAULT_LIMIT, INTEGRATED_MAX_LIMIT, 1);
  const bundle = getLoadedIntegratedSourceBundleSync() ?? await loadIntegratedSourceBundle();
  const dataset = bundle.datasetsById.get(datasetId);
  if (!dataset) throw new IntegratedDatasetNotFoundError(datasetId);
  const metadata = publicMetadata(dataset);
  const equals = normalizeEquals(input.equals, dataset.headers);
  const matchAnyEquals = normalizeMatchAnyEquals(input.matchAnyEquals, dataset.headers);
  const filter: DatasetScanFilter = { q, equals, matchAnyEquals };
  const hasStructuredFilter =
    (equals !== EMPTY_EQUALS && Object.keys(equals).length > 0) || matchAnyEquals.length > 0;
  const hasScanFilter = q !== null || hasStructuredFilter;
  const offsetProvided = input.offset !== undefined && input.offset !== null && input.offset !== "";
  const cursorProvided = input.cursor !== undefined && input.cursor !== null && input.cursor !== "";
  if (offsetProvided && cursorProvided) {
    throw new IntegratedQueryError("Usa offset oppure cursor, non entrambi.");
  }
  if (hasScanFilter && offsetProvided) {
    throw new IntegratedQueryError(
      "Offset è disponibile soltanto senza ricerca o filtri di colonna; per continuare usa cursor.",
    );
  }
  if (!metadata.queryable) {
    if (cursorProvided) {
      throw new IntegratedQueryError("Questo dataset non espone un cursor di righe.");
    }
    const offset = boundedInteger(input.offset, "offset", 0, 0);
    return {
      dataset: metadata,
      query: q,
      limit,
      offset,
      matchedRows: 0,
      rows: [],
      pagination: {
        returned: 0,
        scannedRows: 0,
        scanStartSourceRow: null,
        scanEndSourceRow: null,
        nextCursor: null,
        exhausted: true,
      },
    };
  }
  const cursor = decodeDatasetCursor(
    input.cursor,
    dataset,
    bundle.release.releaseSetSha256,
    filter,
  );
  const maximumOffset = dataset.publicRows === 0 ? 0 : dataset.publicRows - 1;
  const offset = cursor === null
    ? boundedInteger(input.offset, "offset", 0, maximumOffset)
    : null;
  let nextSourceRow = cursor?.nextSourceRow ?? (offset! + 1);
  const scanStartSourceRow = nextSourceRow <= dataset.publicRows ? nextSourceRow : null;
  let scanEndSourceRow: number | null = null;
  let scannedRows = 0;
  let skippedRows = 0;
  let loadedChunks = 0;
  let loadedRawBytes = 0;
  const selected: IntegratedPublicRow[] = [];
  // Free-text search stays budgeted; structured equals may scan the whole public corpus.
  const maxSearchChunks = hasStructuredFilter ? Number.POSITIVE_INFINITY : INTEGRATED_MAX_SEARCH_CHUNKS;
  const maxSearchRows = hasStructuredFilter ? Number.POSITIVE_INFINITY : INTEGRATED_MAX_SEARCH_ROWS;
  // Prepare only this request's matcher; the original filter still binds cursors.
  const rowFilter = prepareRowFilter(filter);

  // Preselect longest printable-ASCII `equals` value (if any) to skip non-matching chunks without parsing all rows.
  let equalsPrefilter: string | null = null;
  if (rowFilter.equals.length > 0) {
    for (let i = 0; i < rowFilter.equals.length; i += 1) {
      const val = rowFilter.equals[i]![1];
      if (
        isPrintableAsciiWithoutQuoteOrBackslash(val) &&
        (equalsPrefilter === null || val.length > equalsPrefilter.length)
      ) {
        equalsPrefilter = val;
      }
    }
  }

  const scanBackend = process.env.DVNS_BUILD_DATA_BACKEND ?? process.env.DVNS_DATA_BACKEND ?? "filesystem";
  const candidateChunks = hasScanFilter ? await siopeChunks(dataset.id, dataset.receiptSha256, rowFilter) : null;
  scan: while (nextSourceRow <= dataset.publicRows && selected.length < limit) {
    let ordinal = Math.floor((nextSourceRow - 1) / INTEGRATED_ROW_CHUNK_ROWS);
    if (candidateChunks !== null && !candidateChunks.includes(ordinal)) {
      // No row of the chunks in between can match: they count as read.
      const next = candidateChunks.find((candidate) => candidate > ordinal);
      const resume = next === undefined ? dataset.publicRows + 1 : next * INTEGRATED_ROW_CHUNK_ROWS + 1;
      scannedRows += resume - nextSourceRow;
      skippedRows += resume - nextSourceRow;
      scanEndSourceRow = resume - 1;
      nextSourceRow = resume;
      if (next === undefined) break;
      ordinal = next;
    }
    if (hasScanFilter && loadedChunks >= maxSearchChunks) break;
    const handle =
      tryGetCachedDatasetChunkHandleSync(bundle, dataset, ordinal, input.signal, scanBackend) ??
      await loadIntegratedDatasetChunkHandle(bundle, dataset, ordinal, input.signal);
    loadedChunks += 1;
    loadedRawBytes += handle.uncompressedBytes;
    if (
      handle.uncompressedBytes > INTEGRATED_ROW_CHUNK_MAX_RAW_BYTES ||
      (!hasStructuredFilter && loadedRawBytes > INTEGRATED_MAX_SEARCH_RAW_BYTES)
    ) {
      throw new Error(`Budget di decompressione superato per ${dataset.id}.`);
    }
    const chunkFirstSourceRow = ordinal * INTEGRATED_ROW_CHUNK_ROWS + 1;
    const startIndex = nextSourceRow - chunkFirstSourceRow;
    const lineCount = handle.lineCount;

    if (!hasScanFilter) {
      for (let index = startIndex; index < lineCount; index += 1) {
        const row = handle.getRow(index);
        if (!row || row.sourceRow !== nextSourceRow) {
          throw new Error(`Ordine chunk divergente durante la lettura di ${dataset.id}.`);
        }
        scannedRows += 1;
        scanEndSourceRow = row.sourceRow;
        nextSourceRow = row.sourceRow + 1;
        selected.push(row);
        if (selected.length >= limit) break scan;
      }
      continue;
    }

    const remainingRowBudget = Number.isFinite(maxSearchRows)
      ? Math.max(0, maxSearchRows - (scannedRows - skippedRows))
      : lineCount;
    const maxRowEnd = Math.min(lineCount, startIndex + remainingRowBudget);
    if (startIndex >= maxRowEnd) {
      if (scannedRows - skippedRows >= maxSearchRows) break scan;
      continue;
    }

    if (!hasStructuredFilter && rowFilter.q !== null) {
      // Pure free-text query fast path (zero per-cell toLocaleLowerCase, zero parsing of non-matching rows).
      if (handle.rawText === null) {
        const rows = handle.getRows();
        for (let i = startIndex; i < maxRowEnd; i += 1) {
          if (rows[i]?.sourceRow !== chunkFirstSourceRow + i) {
            throw new Error(`Ordine chunk divergente durante la lettura di ${dataset.id}.`);
          }
        }
      }
      const hits = matchChunkPureQuery(handle, rowFilter.q);
      let hIdx = lowerBoundInt32(hits, startIndex);
      while (hIdx < hits.length) {
        const rowIdx = hits[hIdx]!;
        if (rowIdx >= maxRowEnd) break;
        const row = handle.getRow(rowIdx);
        if (!row || row.sourceRow !== chunkFirstSourceRow + rowIdx) {
          throw new Error(`Ordine chunk divergente durante la lettura di ${dataset.id}.`);
        }
        selected.push(row);
        if (selected.length >= limit) {
          scannedRows += rowIdx - startIndex + 1;
          scanEndSourceRow = row.sourceRow;
          nextSourceRow = row.sourceRow + 1;
          break scan;
        }
        hIdx += 1;
      }
      scannedRows += maxRowEnd - startIndex;
      scanEndSourceRow = chunkFirstSourceRow + maxRowEnd - 1;
      nextSourceRow = scanEndSourceRow + 1;
      if (scannedRows - skippedRows >= maxSearchRows) break scan;
      continue;
    }

    // Structured filter with optional rawText ASCII prefilter on `equals`.
    if (equalsPrefilter !== null && handle.rawText !== null && handle.lineOffsets !== null) {
      if (handle.searchMemo.hasSpecialNonAsciiFold === null) {
        handle.searchMemo.hasSpecialNonAsciiFold =
          handle.rawText.includes("\u0130") || handle.rawText.includes("\u212a");
      }
      if (!handle.searchMemo.hasSpecialNonAsciiFold) {
        const candidates = findAsciiCandidateRowsInChunkText(
          handle.rawText,
          handle.lineOffsets,
          lineCount,
          equalsPrefilter,
          startIndex,
          maxRowEnd,
        );
        for (let c = 0; c < candidates.length; c += 1) {
          const rowIdx = candidates[c]!;
          const row = handle.getRow(rowIdx);
          if (!row || row.sourceRow !== chunkFirstSourceRow + rowIdx) {
            throw new Error(`Ordine chunk divergente durante la lettura di ${dataset.id}.`);
          }
          if (rowMatchesFilter(row, rowFilter)) {
            selected.push(row);
            if (selected.length >= limit) {
              scannedRows += rowIdx - startIndex + 1;
              scanEndSourceRow = row.sourceRow;
              nextSourceRow = row.sourceRow + 1;
              break scan;
            }
          }
        }
        scannedRows += maxRowEnd - startIndex;
        scanEndSourceRow = chunkFirstSourceRow + maxRowEnd - 1;
        nextSourceRow = scanEndSourceRow + 1;
        if (scannedRows - skippedRows >= maxSearchRows) break scan;
        continue;
      }
    }

    const chunkRows = handle.getRows();
    for (let index = startIndex; index < maxRowEnd; index += 1) {
      const row = chunkRows[index];
      if (!row || row.sourceRow !== nextSourceRow) {
        throw new Error(`Ordine chunk divergente durante la lettura di ${dataset.id}.`);
      }
      scannedRows += 1;
      scanEndSourceRow = row.sourceRow;
      nextSourceRow = row.sourceRow + 1;
      if (rowMatchesFilter(row, rowFilter)) selected.push(row);
      if (selected.length >= limit) break scan;
    }
    if (scannedRows - skippedRows >= maxSearchRows) break scan;
  }
  const exhausted = nextSourceRow > dataset.publicRows;
  const nextCursor = exhausted
    ? null
    : encodeDatasetCursor(
        dataset,
        bundle.release.releaseSetSha256,
        filter,
        nextSourceRow,
      );
  return {
    dataset: metadata,
    query: q,
    limit,
    offset,
    matchedRows:
      !hasScanFilter
        ? dataset.publicRows
        : scanStartSourceRow === 1 && exhausted
          ? selected.length
          : null,
    rows: selected,
    pagination: {
      returned: selected.length,
      scannedRows,
      scanStartSourceRow,
      scanEndSourceRow,
      nextCursor,
      exhausted,
    },
  };
}

/**
 * Every public row matching a free-text query, reading each chunk once.
 * Same rows, order, query and errors as paging selectIntegratedDataset to the
 * end; paging re-reads a chunk for each 100-row page, and on the Supabase
 * backend each read is a transaction, so a 1,707-row dataset took ~12 s.
 */
export async function selectAllIntegratedDatasetRows(
  datasetIdInput: unknown,
  qInput: unknown,
  signal?: AbortSignal,
): Promise<{ dataset: IntegratedDatasetMetadata; query: string | null; rows: IntegratedPublicRow[] }> {
  const datasetId = singleString(datasetIdInput, "dataset", false)!;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(datasetId)) {
    throw new IntegratedDatasetNotFoundError(datasetId);
  }
  const q = normalizedQuery(qInput);
  const bundle = await loadIntegratedSourceBundle();
  const dataset = bundle.datasetsById.get(datasetId);
  if (!dataset) throw new IntegratedDatasetNotFoundError(datasetId);
  const metadata = publicMetadata(dataset);
  const rows: IntegratedPublicRow[] = [];
  if (!metadata.queryable) return { dataset: metadata, query: q, rows };
  const rowFilter = prepareRowFilter({ q, equals: {}, matchAnyEquals: [] });
  let nextSourceRow = 1;
  for (let ordinal = 0; nextSourceRow <= dataset.publicRows; ordinal += 1) {
    const handle = await loadIntegratedDatasetChunkHandle(bundle, dataset, ordinal, signal);
    if (handle.uncompressedBytes > INTEGRATED_ROW_CHUNK_MAX_RAW_BYTES) {
      throw new Error(`Budget di decompressione superato per ${dataset.id}.`);
    }
    if (handle.lineCount === 0) throw new Error(`Chunk vuoto durante la lettura di ${dataset.id}.`);
    const chunkFirstSourceRow = ordinal * INTEGRATED_ROW_CHUNK_ROWS + 1;
    if (q === null) {
      const chunkRows = handle.getRows();
      for (let i = 0; i < chunkRows.length; i += 1) {
        const row = chunkRows[i]!;
        if (row.sourceRow !== nextSourceRow) {
          throw new Error(`Ordine chunk divergente durante la lettura di ${dataset.id}.`);
        }
        nextSourceRow += 1;
        rows.push(row);
      }
    } else {
      if (nextSourceRow !== chunkFirstSourceRow) {
        throw new Error(`Ordine chunk divergente durante la lettura di ${dataset.id}.`);
      }
      if (handle.rawText === null) {
        const chunkRows = handle.getRows();
        for (let i = 0; i < chunkRows.length; i += 1) {
          if (chunkRows[i]?.sourceRow !== chunkFirstSourceRow + i) {
            throw new Error(`Ordine chunk divergente durante la lettura di ${dataset.id}.`);
          }
        }
      }
      const hits = matchChunkPureQuery(handle, rowFilter.q!);
      for (let h = 0; h < hits.length; h += 1) {
        rows.push(handle.getRow(hits[h]!));
      }
      nextSourceRow += handle.lineCount;
    }
  }
  return { dataset: metadata, query: q, rows };
}

function sourceContains(source: PublicSourceCatalogEntry, foldedQuery: string): boolean {
  if (source.id.includes(foldedQuery)) return true;
  if (source.classification.includes(foldedQuery)) return true;
  if (source.disposition.includes(foldedQuery)) return true;
  if (source.publicValue !== null && source.publicValue.toLowerCase().includes(foldedQuery)) return true;
  for (let i = 0; i < source.reasonCodes.length; i += 1) {
    if (source.reasonCodes[i]!.toLowerCase().includes(foldedQuery)) return true;
  }
  return false;
}

type SourceCatalogIndex = {
  readonly count: number;
  readonly publishedSources: readonly PublicSourceCatalogEntry[];
  readonly quarantinedSources: readonly PublicSourceCatalogEntry[];
  readonly publishedMask: Uint8Array;
  readonly quarantinedMask: Uint8Array;
  /** Flat '\x01'-delimited lowercased haystacks ('\0' between fields) for SIMD indexOf. */
  readonly megaHaystack: string;
  readonly rowStarts: Int32Array;
  readonly queryCache: ArtifactCache<Int32Array>;
};

const sourceCatalogIndexCache = new WeakMap<IntegratedSourceBundle, SourceCatalogIndex>();

function getSourceCatalogIndex(bundle: IntegratedSourceBundle): SourceCatalogIndex {
  let cached = sourceCatalogIndexCache.get(bundle);
  if (cached) return cached;
  const sources = bundle.sources;
  const count = sources.length;
  const publishedSources: PublicSourceCatalogEntry[] = [];
  const quarantinedSources: PublicSourceCatalogEntry[] = [];
  const publishedMask = new Uint8Array(count);
  const quarantinedMask = new Uint8Array(count);
  const parts = new Array<string>(count);
  const rowStarts = new Int32Array(count + 1);
  let offset = 0;

  for (let i = 0; i < count; i += 1) {
    const source = sources[i]!;
    if (source.disposition === "published") {
      publishedSources.push(source);
      publishedMask[i] = 1;
    } else {
      quarantinedSources.push(source);
      quarantinedMask[i] = 1;
    }
    rowStarts[i] = offset;
    // id, classification, disposition and reasonCodes are strictly lowercase ASCII.
    let haystack = `${source.id}\0${source.classification}\0${source.disposition}`;
    if (source.publicValue !== null) {
      haystack += `\0${source.publicValue.toLowerCase()}`;
    }
    const reasons = source.reasonCodes;
    for (let r = 0; r < reasons.length; r += 1) {
      haystack += `\0${reasons[r]}`;
    }
    parts[i] = haystack;
    offset += haystack.length + 1;
  }
  rowStarts[count] = offset;

  cached = {
    count,
    publishedSources,
    quarantinedSources,
    publishedMask,
    quarantinedMask,
    megaHaystack: parts.join("\x01"),
    rowStarts,
    queryCache: new ArtifactCache<Int32Array>(128, 4 * 1024 * 1024),
  };
  sourceCatalogIndexCache.set(bundle, cached);
  return cached;
}

function searchSourceCatalogMegaHaystack(
  index: SourceCatalogIndex,
  foldedQuery: string,
  mask: Uint8Array | undefined,
): Int32Array {
  const haystack = index.megaHaystack;
  const rowStarts = index.rowStarts;
  const count = index.count;
  const matched: number[] = [];
  let pos = 0;
  let row = 0;
  for (;;) {
    const hit = haystack.indexOf(foldedQuery, pos);
    if (hit < 0) break;
    let lo = row;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (rowStarts[mid + 1]! <= hit) lo = mid + 1;
      else hi = mid;
    }
    if (mask === undefined || mask[lo] === 1) {
      matched.push(lo);
    }
    row = lo + 1;
    if (row >= count) break;
    pos = rowStarts[row]!;
  }
  return matched.length === 0 ? EMPTY_INT32 : Int32Array.from(matched);
}

/** Sole source-identity selector used by both pages and APIs. */
export async function selectPublicSourceCatalog(
  input: SourceSelectorInput = {},
): Promise<PublicSourceResult> {
  const q = normalizedQuery(input.q);
  const dispositionValue = singleString(input.disposition, "disposition");
  if (
    dispositionValue !== undefined &&
    dispositionValue !== "published" &&
    dispositionValue !== "quarantined"
  ) {
    throw new IntegratedQueryError("Il parametro disposition non è riconosciuto.");
  }
  const disposition = dispositionValue ?? null;
  const limit = boundedInteger(input.limit, "limit", INTEGRATED_DEFAULT_LIMIT, INTEGRATED_MAX_LIMIT, 1);
  const offset = boundedInteger(input.offset, "offset", 0, INTEGRATED_MAX_SOURCE_OFFSET);
  const bundle = await loadIntegratedSourceBundle();
  const foldedQuery = q?.toLowerCase() ?? null;
  const index = getSourceCatalogIndex(bundle);

  if (foldedQuery === null) {
    const list =
      disposition === "published"
        ? index.publishedSources
        : disposition === "quarantined"
          ? index.quarantinedSources
          : bundle.sources;
    return {
      query: q,
      disposition,
      limit,
      offset,
      matchedSources: list.length,
      sources: list.slice(offset, offset + limit),
    };
  }

  if (foldedQuery.includes("\0") || foldedQuery.includes("\x01")) {
    const matching = bundle.sources.filter(
      (source) =>
        (disposition === null || source.disposition === disposition) &&
        sourceContains(source, foldedQuery),
    );
    return {
      query: q,
      disposition,
      limit,
      offset,
      matchedSources: matching.length,
      sources: matching.slice(offset, offset + limit),
    };
  }

  const cacheKey = `${disposition ?? ""}\0${foldedQuery}`;
  let matchedIds = index.queryCache.get(cacheKey);
  if (matchedIds === undefined) {
    const mask =
      disposition === "published"
        ? index.publishedMask
        : disposition === "quarantined"
          ? index.quarantinedMask
          : undefined;
    matchedIds = searchSourceCatalogMegaHaystack(index, foldedQuery, mask);
    index.queryCache.set(cacheKey, matchedIds, matchedIds.byteLength + 64);
  }

  const matchedCount = matchedIds.length;
  const end = Math.min(offset + limit, matchedCount);
  const pageLen = end > offset ? end - offset : 0;
  const page = new Array<PublicSourceCatalogEntry>(pageLen);
  const allSources = bundle.sources;
  for (let i = 0; i < pageLen; i += 1) {
    page[i] = allSources[matchedIds[offset + i]!]!;
  }
  return {
    query: q,
    disposition,
    limit,
    offset,
    matchedSources: matchedCount,
    sources: page,
  };
}

const coverageCache = new WeakMap<IntegratedSourceBundle, ReturnType<typeof buildSourceCoverage>>();

function buildSourceCoverage(bundle: IntegratedSourceBundle) {
  return {
    complete: bundle.release.complete,
    releaseSetSha256: bundle.release.releaseSetSha256,
    archive: {
      expectedEntries: bundle.receipt.expected.entries,
      observedEntries: bundle.receipt.observed.entries,
      regular: bundle.receipt.observed.regular,
      hardlink: bundle.receipt.observed.hardlink,
      symlink: bundle.receipt.observed.symlink,
      storedBytes: bundle.receipt.observed.storedBytes,
      logicalBytes: bundle.receipt.observed.logicalBytes,
      dispositions: bundle.receipt.observed.dispositions,
      contentClasses: bundle.receipt.observed.contentClasses,
      families: bundle.receipt.observed.families,
    },
    sources: {
      expectedIdentities: bundle.release.sourceCatalog.identities,
      observedIdentities: bundle.sources.length,
      published: bundle.release.sourceCatalog.published,
      quarantined: bundle.release.sourceCatalog.quarantined,
      totalOccurrences: bundle.release.sourceCatalog.totalOccurrences,
    },
    datasets: {
      ...bundle.catalog.totals,
      entries: bundle.catalog.datasets.map(publicMetadata),
    },
  } as const;
}

export async function getIntegratedSourceCoverage() {
  const bundle = await loadIntegratedSourceBundle();
  let cached = coverageCache.get(bundle);
  if (!cached) {
    cached = buildSourceCoverage(bundle);
    coverageCache.set(bundle, cached);
  }
  return cached;
}

export type PnrrProjectSelectorInput = Partial<Record<import("@/lib/pnrr-projects-index").PnrrFilter | "limit" | "cursor", unknown>> & { signal?: AbortSignal };

export type OpenCupProjectSelectorInput = {
  cup: unknown;
  limit?: unknown;
  cursor?: unknown;
  signal?: AbortSignal;
};

type OpenCupCursorPayload = {
  datasetId: "opencup-progetti-bulk";
  filterSha256: string;
  next: number;
  releaseId: string;
  v: 1;
};

export function normalizeOpenCupCup(value: unknown): string {
  const cup = singleString(value, "cup", false)!.trim().toUpperCase();
  if (!/^[A-Z0-9]{15}$/.test(cup)) {
    throw new IntegratedQueryError("Il parametro cup richiede un codice alfanumerico esatto di 15 caratteri.");
  }
  return cup;
}

/** Exact OpenCUP lookup shared by UI, HTTP and MCP. */
export async function selectOpenCupProjects(input: OpenCupProjectSelectorInput) {
  const {
    OPENCUP_PROJECT_DATASET,
    OpenCupUnavailableError,
    loadOpenCupRows,
    openCupPostingRefs,
  } = await import("@/lib/opencup-projects-index");
  const cup = normalizeOpenCupCup(input.cup);
  const limit = boundedInteger(input.limit, "limit", 20, 100, 1);
  const deadline = AbortSignal.timeout(5_000);
  const signal = input.signal ? AbortSignal.any([input.signal, deadline]) : deadline;
  const filterSha256 = sha256Hex(canonicalJson({ cup }));
  const token = singleString(input.cursor, "cursor");
  let start = 0;
  let expectedRelease: string | undefined;
  if (token !== undefined) {
    if (token.length > INTEGRATED_MAX_CURSOR_LENGTH || !/^[A-Za-z0-9_-]+$/.test(token)) {
      throw new IntegratedQueryError("Cursor OpenCUP non valido.");
    }
    try {
      const bytes = Buffer.from(token, "base64url");
      if (bytes.toString("base64url") !== token) throw new Error();
      const cursor = JSON.parse(bytes.toString("utf8")) as OpenCupCursorPayload;
      if (
        canonicalJson(cursor) !== bytes.toString("utf8") ||
        Object.keys(cursor).join("\n") !== ["datasetId", "filterSha256", "next", "releaseId", "v"].join("\n") ||
        cursor.v !== 1 ||
        cursor.datasetId !== OPENCUP_PROJECT_DATASET ||
        cursor.filterSha256 !== filterSha256 ||
        !/^[0-9a-f]{64}$/.test(cursor.releaseId) ||
        !Number.isSafeInteger(cursor.next) ||
        cursor.next <= 0
      ) throw new Error();
      start = cursor.next;
      expectedRelease = cursor.releaseId;
    } catch {
      throw new IntegratedQueryError("Cursor OpenCUP non valido o riferito a filtri diversi.");
    }
  }
  let match;
  try {
    match = await openCupPostingRefs(cup, start, limit, signal, expectedRelease);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Cursor OpenCUP")) {
      throw new IntegratedQueryError(error.message);
    }
    if (error instanceof OpenCupUnavailableError) throw error;
    throw new OpenCupUnavailableError("Indice OpenCUP non valido.", { cause: error });
  }
  try {
    if (signal.aborted) throw new OpenCupUnavailableError("Timeout della ricerca OpenCUP.");
    const bundle = await loadIntegratedSourceBundle();
    if (signal.aborted) throw new OpenCupUnavailableError("Timeout della ricerca OpenCUP.");
    const catalogDataset = bundle.datasetsById.get(OPENCUP_PROJECT_DATASET);
    if (!catalogDataset) throw new OpenCupUnavailableError("Dataset OpenCUP assente dal catalogo integrato.");
    const fixtureMode = "fixtureOnly" in match.manifest;
    if (!fixtureMode && (
      catalogDataset.publication !== "rows" ||
      catalogDataset.receiptSha256 !== match.manifest.receiptSha256 ||
      catalogDataset.publicRows !== match.manifest.publicRows
    )) {
      throw new OpenCupUnavailableError("Manifest OpenCUP non promosso nel catalogo integrato.");
    }
    const loaded = await loadOpenCupRows(match, signal);
    if (match.matchedRows > 0 && loaded.rows.length === 0) {
      throw new OpenCupUnavailableError("Budget OpenCUP insufficiente per produrre una riga.");
    }
    const next = start + loaded.rows.length;
    const nextCursor = next < match.matchedRows
      ? Buffer.from(canonicalJson({
          datasetId: OPENCUP_PROJECT_DATASET,
          filterSha256,
          next,
          releaseId: match.releaseId,
          v: 1,
        }), "utf8").toString("base64url")
      : null;
    const metadata = publicMetadata(catalogDataset);
    return {
      dataset: {
        ...metadata,
        title: "Progetti OpenCUP",
        licenseStatus: fixtureMode
          ? metadata.licenseStatus
          : "verified-open-cc-by-4.0" as const,
        reuseNote: fixtureMode
          ? metadata.reuseNote
          : "Riuso verificato: CC BY 4.0.",
        publication: "rows" as const,
        evidenceLabel: match.manifest.evidenceLabel,
        sourceRows: match.manifest.sourceRows,
        publicRows: match.manifest.publicRows,
        headers: match.manifest.headers,
        sourceMetadata: {
          holder: "Dipartimento per la programmazione e il coordinamento della politica economica",
          referencePeriod: match.manifest.referenceDate,
          publicationDate: match.manifest.publicationDate,
          acquisitionDate: match.manifest.acquiredAt?.slice(0, 10) ?? null,
          checkedAt: match.manifest.observedAt?.slice(0, 10)
            ?? metadata.sourceMetadata.checkedAt,
          updateFrequency: "mensile (cadenza dichiarata dalla fonte)",
          canonicalUrls: [...new Set(
            [match.manifest.landingUrl, match.manifest.sourceUrl]
              .filter((url): url is string => url !== null),
          )],
        },
        queryable: true,
        publicationNote: fixtureMode
          ? "Contratto locale su fixture sintetica; non prova copertura nazionale."
          : "Le registrazioni OpenCUP sono interrogabili per CUP esatto.",
      },
      releaseId: match.releaseId,
      filters: { cup },
      rows: loaded.rows,
      matchedRows: match.matchedRows,
      pagination: {
        limit,
        returned: loaded.rows.length,
        start,
        nextCursor,
        exhausted: nextCursor === null,
        loadedChunks: loaded.loadedChunks,
      },
    };
  } catch (error) {
    if (error instanceof OpenCupUnavailableError) throw error;
    throw new OpenCupUnavailableError("Rilascio OpenCUP non verificabile.", { cause: error });
  }
}

export type OpenCupProjectSelection = Awaited<ReturnType<typeof selectOpenCupProjects>>;

/** Indexed PNRR view, sharing the validated corpus rows with the generic data API. */
export async function selectPnrrProjects(input: PnrrProjectSelectorInput) {
  const { PNRR_PROJECT_DATASET, pnrrProjectMetadata, pnrrPaymentsMetadata, pnrrFilterNames, pnrrFilterPatterns, pnrrMatchingRows, loadPnrrPayments, centsToDecimal } = await import("@/lib/pnrr-projects-index");
  const filters: import("@/lib/pnrr-projects-index").PnrrFilters = {};
  for (const field of pnrrFilterNames) {
    const value = singleString(input[field], field)?.trim().toUpperCase();
    if (value) {
      if (value.length > 32 || !pnrrFilterPatterns[field].test(value)) throw new IntegratedQueryError(`Il filtro ${field} richiede un codice esatto valido.`);
      filters[field] = value;
    }
  }
  const limit = boundedInteger(input.limit, "limit", 25, 100, 1);
  const bundle = await loadIntegratedSourceBundle();
  const dataset = bundle.datasetsById.get(PNRR_PROJECT_DATASET);
  if (!dataset || dataset.receiptSha256 !== pnrrProjectMetadata.receiptSha256 || dataset.publicRows !== pnrrProjectMetadata.coverage.projectRows) {
    throw new Error("Indice PNRR non coerente con il corpus pubblicato.");
  }
  const queryHash = sha256Hex(canonicalJson(filters));
  const token = singleString(input.cursor, "cursor");
  let position = 0;
  if (token !== undefined) {
    if (token.length > 512 || !/^[A-Za-z0-9_-]+$/.test(token)) throw new IntegratedQueryError("Cursor PNRR non valido.");
    try {
      const bytes = Buffer.from(token, "base64url");
      if (bytes.toString("base64url") !== token) throw new Error();
      const cursor = JSON.parse(bytes.toString("utf8")) as Record<string, unknown>;
      if (canonicalJson(Object.keys(cursor).sort()) !== canonicalJson(["next", "query", "release", "v"]) || cursor.v !== 1 || cursor.query !== queryHash || cursor.release !== bundle.release.releaseSetSha256 || !Number.isSafeInteger(cursor.next) || (cursor.next as number) <= 0) throw new Error();
      position = cursor.next as number;
    } catch { throw new IntegratedQueryError("Cursor PNRR non valido o riferito a filtri/rilascio diversi."); }
  }
  const refs = await pnrrMatchingRows(filters);
  const matchedRows = refs?.length ?? dataset.publicRows;
  if (position > 0 && position >= matchedRows) throw new IntegratedQueryError("Cursor PNRR oltre i risultati disponibili.");
  const start = position;
  const rows: IntegratedPublicRow[] = [];
  let chunks = 0;
  let rawBytes = 0;
  let loaded: Awaited<ReturnType<typeof loadIntegratedDatasetChunk>> | undefined;
  while (position < matchedRows && rows.length < limit) {
    const sourceRow = refs?.[position] ?? position + 1;
    const ordinal = Math.floor((sourceRow - 1) / INTEGRATED_ROW_CHUNK_ROWS);
    if (!loaded || loaded.ordinal !== ordinal) {
      if (chunks >= INTEGRATED_MAX_SEARCH_CHUNKS) break;
      loaded = await loadIntegratedDatasetChunk(bundle, dataset, ordinal, input.signal);
      chunks += 1;
      rawBytes += loaded.uncompressedBytes;
      if (rawBytes > INTEGRATED_MAX_SEARCH_RAW_BYTES) throw new Error("Budget PNRR superato.");
    }
    const row = loaded.rows[(sourceRow - 1) % INTEGRATED_ROW_CHUNK_ROWS];
    if (!row || row.sourceRow !== sourceRow) throw new Error("Riferimento indice PNRR divergente.");
    rows.push(row);
    position += 1;
  }
  const nextCursor = position < matchedRows ? Buffer.from(canonicalJson({ v: 1, next: position, query: queryHash, release: bundle.release.releaseSetSha256 })).toString("base64url") : null;
  // Payments are a separate Italia Domani file joined on the same CUP/CLP/submisura key.
  // A registration without a payment row stays null: missing is not zero.
  const entries = await loadPnrrPayments();
  const payments = rows.map((row) => {
    const entry = entries.entry(row.sourceRow);
    return { sourceRow: row.sourceRow, paymentPnrr: centsToDecimal(entry[2]), paymentTotal: centsToDecimal(entry[3]) };
  });
  // Territorial filters match registrations with at least one location there: summing their
  // whole amounts would attribute multi-territory projects to one place, so no total is given.
  const territorial = Boolean(filters.region || filters.province || filters.territory);
  let paymentSummary: { registrations: number; withPaymentRow: number; fundingPnrr: string | null; paymentPnrr: string | null; paymentTotal: string | null } | null = null;
  if (!territorial) {
    let withPaymentRow = 0;
    let fundingPnrr = 0;
    let paymentPnrr = 0;
    let paymentTotal = 0;
    for (let index = 0; index < matchedRows; index += 1) {
      const entry = entries.entry(refs?.[index] ?? index + 1);
      fundingPnrr += entry[0] ?? 0;
      if (entry[2] !== null) { withPaymentRow += 1; paymentPnrr += entry[2]; paymentTotal += entry[3] ?? 0; }
    }
    if (!Number.isSafeInteger(fundingPnrr) || !Number.isSafeInteger(paymentTotal)) throw new Error("Somma pagamenti PNRR fuori intervallo.");
    // No matched registration in the payments file: the paid total is unknown, not zero.
    const paid = withPaymentRow > 0;
    paymentSummary = { registrations: matchedRows, withPaymentRow, fundingPnrr: centsToDecimal(fundingPnrr), paymentPnrr: paid ? centsToDecimal(paymentPnrr) : null, paymentTotal: paid ? centsToDecimal(paymentTotal) : null };
  }
  return {
    dataset: publicMetadata(dataset), referenceDate: pnrrProjectMetadata.referenceDate, filters,
    coverage: pnrrProjectMetadata.coverage, matchedRows, rows,
    payments,
    paymentSource: {
      datasetId: pnrrPaymentsMetadata.datasetId, referenceDate: pnrrPaymentsMetadata.referenceDate,
      acquisitionDate: pnrrPaymentsMetadata.acquisitionDate, catalogUrl: pnrrPaymentsMetadata.catalogUrl,
      csvUrl: pnrrPaymentsMetadata.csvUrl, coverage: pnrrPaymentsMetadata.coverage,
    },
    paymentSummary,
    pagination: { limit, returned: rows.length, start, nextCursor, exhausted: nextCursor === null, loadedChunks: chunks },
  };
}
