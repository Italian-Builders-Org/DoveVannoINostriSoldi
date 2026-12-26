import "server-only";

import { createHash } from "node:crypto";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import type { AnacOperatorIndexMeta, AnacOperatorRankBy, AnacOperatorSearchHit } from "@/lib/data/anac-operator-awards-index";
import { gunzipFast, isSha256Hex, IT_COLLATOR } from "@/lib/data/search-index-core";

export const OPERATOR_BROWSE_DIR = "src/data/generated/anac-operator-browse";
export const OPERATOR_BROWSE_BLOCK_SIZE = 1000;
export const OPERATOR_BROWSE_ORDERS = ["awardCount", "attributedValue"] as const;
const MAX_BLOCK_BYTES = 512 * 1024;
const MAX_BLOCK_OUTPUT = 2 * 1024 * 1024;
const MAX_CACHED_BLOCKS = 8;

type BlockEntry = Readonly<{
  offset: number;
  bytes: number;
  rows: number;
  sha256: string;
}>;
type OrderEntry = Readonly<{
  bytes: number;
  blocks: readonly BlockEntry[];
}>;
type Manifest = Readonly<{
  schemaVersion: 1;
  sourceSearchSha256: string;
  sourceSpecSha256: string;
  total: number;
  blockSize: typeof OPERATOR_BROWSE_BLOCK_SIZE;
  orders: Readonly<{ awardCount: OrderEntry; attributedValue: OrderEntry }>;
}>;

let cachedManifest: Manifest | null = null;
const blockCache = new Map<string, readonly AnacOperatorSearchHit[]>();

function isSafeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function assertStrictKeys(obj: Record<string, unknown>, allowed: readonly string[], label: string): void {
  const keys = Object.keys(obj);
  if (keys.length !== allowed.length) throw new Error(`${label} chiavi non valide`);
  for (let i = 0; i < keys.length; i += 1) {
    if (!allowed.includes(keys[i])) throw new Error(`${label} chiave inattesa`);
  }
}

function parseBlockEntry(value: unknown): BlockEntry {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Blocco paginazione non valido");
  const row = value as Record<string, unknown>;
  assertStrictKeys(row, ["offset", "bytes", "rows", "sha256"], "Blocco paginazione");
  if (!isSafeInt(row.offset) || row.offset < 0) throw new Error("offset blocco non valido");
  if (!isSafeInt(row.bytes) || row.bytes < 1 || row.bytes > MAX_BLOCK_BYTES) throw new Error("bytes blocco non valido");
  if (!isSafeInt(row.rows) || row.rows < 1 || row.rows > OPERATOR_BROWSE_BLOCK_SIZE) throw new Error("rows blocco non valido");
  if (typeof row.sha256 !== "string" || !isSha256Hex(row.sha256)) throw new Error("sha256 blocco non valido");
  return { offset: row.offset, bytes: row.bytes, rows: row.rows, sha256: row.sha256 };
}

function parseOrderEntry(value: unknown): OrderEntry {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Ordine paginazione non valido");
  const row = value as Record<string, unknown>;
  assertStrictKeys(row, ["bytes", "blocks"], "Ordine paginazione");
  if (!isSafeInt(row.bytes) || row.bytes < 1) throw new Error("bytes ordine non valido");
  if (!Array.isArray(row.blocks) || row.blocks.length < 1 || row.blocks.length > 1000) {
    throw new Error("blocks ordine non validi");
  }
  const blocks = new Array<BlockEntry>(row.blocks.length);
  for (let i = 0; i < row.blocks.length; i += 1) {
    blocks[i] = parseBlockEntry(row.blocks[i]);
  }
  return { bytes: row.bytes, blocks };
}

function parseManifest(value: unknown): Manifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Manifest paginazione non valido");
  const row = value as Record<string, unknown>;
  assertStrictKeys(row, ["schemaVersion", "sourceSearchSha256", "sourceSpecSha256", "total", "blockSize", "orders"], "Manifest paginazione");
  if (row.schemaVersion !== 1) throw new Error("schemaVersion manifest non valido");
  if (typeof row.sourceSearchSha256 !== "string" || !isSha256Hex(row.sourceSearchSha256)) throw new Error("sourceSearchSha256 manifest non valido");
  if (typeof row.sourceSpecSha256 !== "string" || !isSha256Hex(row.sourceSpecSha256)) throw new Error("sourceSpecSha256 manifest non valido");
  if (!isSafeInt(row.total) || row.total < 1 || row.total > 1_000_000) throw new Error("total manifest non valido");
  if (row.blockSize !== OPERATOR_BROWSE_BLOCK_SIZE) throw new Error("blockSize manifest non valido");
  if (!row.orders || typeof row.orders !== "object" || Array.isArray(row.orders)) throw new Error("orders manifest non validi");
  const ordersRow = row.orders as Record<string, unknown>;
  assertStrictKeys(ordersRow, ["awardCount", "attributedValue"], "orders manifest");
  return {
    schemaVersion: 1,
    sourceSearchSha256: row.sourceSearchSha256,
    sourceSpecSha256: row.sourceSpecSha256,
    total: row.total,
    blockSize: OPERATOR_BROWSE_BLOCK_SIZE,
    orders: {
      awardCount: parseOrderEntry(ordersRow.awardCount),
      attributedValue: parseOrderEntry(ordersRow.attributedValue),
    },
  };
}

// Preserve the existing ranking, including its Italian name tie-breaker.
export function compareAnacOperators(by: AnacOperatorRankBy, left: AnacOperatorSearchHit, right: AnacOperatorSearchHit): number {
  const count = right.awardCount - left.awardCount;
  const leftValue = Number(left.attributedValue);
  const rightValue = Number(right.attributedValue);
  const value = Number.isFinite(leftValue) && Number.isFinite(rightValue)
    ? rightValue - leftValue
    : right.attributedValue.localeCompare(left.attributedValue, "en");
  return (by === "attributedValue" ? value || count : count || value) || IT_COLLATOR.compare(left.name, right.name);
}

function loadManifest(meta: AnacOperatorIndexMeta): Manifest {
  if (cachedManifest) return cachedManifest;
  const path = join(process.cwd(), OPERATOR_BROWSE_DIR, "manifest.json");
  const fd = openSync(path, "r");
  let manifest: Manifest;
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > 512 * 1024) throw new Error("Manifest paginazione operatori troppo grande");
    // Bound the read to the checked descriptor without a dynamic readFileSync
    // argument, which makes Turbopack trace unrelated repository files.
    const bytes = Buffer.alloc(info.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!count) throw new Error("Manifest paginazione operatori incompleto");
      offset += count;
    }
    const after = fstatSync(fd);
    if (info.size !== after.size || info.mtimeMs !== after.mtimeMs || info.ino !== after.ino) {
      throw new Error("Manifest paginazione operatori cambiato durante la lettura");
    }
    manifest = parseManifest(JSON.parse(bytes.toString("utf8")));
  } finally {
    closeSync(fd);
  }
  if (manifest.sourceSearchSha256 !== meta.search.sha256 || manifest.sourceSpecSha256 !== meta.sourceSpecSha256 || manifest.total !== meta.totals.operators) {
    throw new Error("Paginazione operatori non allineata alla fonte");
  }
  for (const order of Object.values(manifest.orders)) {
    let offset = 0;
    let rows = 0;
    for (let index = 0; index < order.blocks.length; index += 1) {
      const block = order.blocks[index];
      if (block.offset !== offset || (index < order.blocks.length - 1 && block.rows !== manifest.blockSize)) {
        throw new Error("Blocchi paginazione operatori non contigui");
      }
      offset += block.bytes;
      rows += block.rows;
    }
    if (offset !== order.bytes || rows !== manifest.total) throw new Error("Totali paginazione operatori non allineati");
  }
  cachedManifest = manifest;
  return manifest;
}

export function readAnacOperatorPage(
  meta: AnacOperatorIndexMeta,
  by: AnacOperatorRankBy,
  start: number,
  count: number,
  validate: (value: unknown) => AnacOperatorSearchHit,
): readonly AnacOperatorSearchHit[] {
  const manifest = loadManifest(meta);
  const end = Math.min(start + count, manifest.total);
  const hits: AnacOperatorSearchHit[] = [];
  for (let index = Math.floor(start / manifest.blockSize); index < Math.ceil(end / manifest.blockSize); index++) {
    const key = `${by}:${index}`;
    let rows = blockCache.get(key);
    if (!rows) {
      const order = manifest.orders[by];
      const block = order.blocks[index];
      const fd = openSync(join(process.cwd(), OPERATOR_BROWSE_DIR, `${by}.jsonl.gz`), "r");
      const compressed = Buffer.allocUnsafe(block.bytes);
      try {
        const before = fstatSync(fd);
        if (!before.isFile() || before.size !== order.bytes) throw new Error("Indice paginazione operatori non allineato");
        let read = 0;
        while (read < block.bytes) {
          const size = readSync(fd, compressed, read, block.bytes - read, block.offset + read);
          if (!size) throw new Error("Blocco operatori incompleto");
          read += size;
        }
        const after = fstatSync(fd);
        if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ino !== after.ino) {
          throw new Error("Indice operatori cambiato durante la lettura");
        }
      } finally {
        closeSync(fd);
      }
      if (createHash("sha256").update(compressed).digest("hex") !== block.sha256) throw new Error("SHA-256 blocco operatori non allineato");
      const raw = gunzipFast(compressed, MAX_BLOCK_OUTPUT);
      const parsed: AnacOperatorSearchHit[] = [];
      let pos = 0;
      const rawLen = raw.length;
      while (pos < rawLen) {
        let nl = raw.indexOf(10, pos);
        if (nl < 0) nl = rawLen;
        if (nl > pos) {
          parsed.push(validate(JSON.parse(raw.toString("utf8", pos, nl))));
        }
        pos = nl + 1;
      }
      rows = parsed;
      if (rows.length !== block.rows) throw new Error("Righe blocco operatori non allineate");
      if (blockCache.size >= MAX_CACHED_BLOCKS) blockCache.delete(blockCache.keys().next().value!);
      blockCache.set(key, rows);
    }
    const offset = index * manifest.blockSize;
    const from = Math.max(0, start - offset);
    const to = Math.min(rows.length, end - offset);
    for (let i = from; i < to; i += 1) hits.push(rows[i]);
  }
  return hits;
}
