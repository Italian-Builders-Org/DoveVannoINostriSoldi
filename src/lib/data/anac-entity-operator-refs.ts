import "server-only";

import { createHash } from "node:crypto";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";

import { ArtifactCache } from "@/lib/data/artifact-cache";
import {
  NS_PER_MS_BI,
  RACY_STAT_WINDOW_NS,
  captureStatSnapshot,
  isSnapshotNonRacy,
  isValidIpaCodeFast,
  isValidLocalOperatorRefFast,
  isValidNationalOperatorRefFast,
  isValidSha256HexFast,
  matchesFileStatEntry,
  matchesStatSnapshot,
  readFileStatEntry,
  sameFileStat,
  sha256FirstByte,
  statFingerprintKey,
  type FileStatEntry,
} from "@/lib/data/anac-procurement-runtime";

// Crosswalk from entity-local operator refs (op-NNNNNN, numbered inside one
// entity profile) to national operator refs (op-NNNNNNNN, the operator pages).
// Built and verified by scripts/etl/anac_entity_operator_refs.py.
//
// The crosswalk is only valid for the exact profile artifact and national
// index it was built from: a regenerated profile renumbers its operators. The
// loader therefore checks both pinned hashes and returns no refs on any doubt.
// A missing link is acceptable; a link to another company is not.

const ARTIFACT = "src/data/generated/anac-entity-operator-refs";
const MAX_META_BYTES = 256 * 1024;
const MAX_SHARD_BYTES = 4 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
const EMPTY: ReadonlyMap<string, string> = new Map();

type ShardEntry = Readonly<{ id: string; path: string; bytes: number; sha256: string; entities: number }>;
type Meta = Readonly<{
  base: string;
  shards: readonly ShardEntry[];
  snapshot: readonly FileStatEntry[];
  nonRacy: boolean;
  fileHashes: readonly string[];
}>;
type CachedShard = Readonly<{
  entities: ReadonlyMap<string, ReadonlyMap<string, string>>;
  sha256: string;
  stat: FileStatEntry;
}>;

const metaCache = new ArtifactCache<Meta>(2, 2 * MAX_META_BYTES);
const shardCache = new ArtifactCache<CachedShard>(16, 8 * 1024 * 1024);
let lastMeta: Meta | undefined;

function statFromBigInt(path: string, stat: { dev: bigint; ino: bigint; size: bigint; mtimeNs: bigint; ctimeNs: bigint }): FileStatEntry {
  const nowNs = BigInt(Date.now()) * NS_PER_MS_BI;
  return {
    path,
    dev: stat.dev,
    ino: stat.ino,
    size: stat.size,
    mtimeNs: stat.mtimeNs,
    ctimeNs: stat.ctimeNs,
    nonRacy: nowNs - stat.ctimeNs >= RACY_STAT_WINDOW_NS && nowNs - stat.mtimeNs >= RACY_STAT_WINDOW_NS,
  };
}

function readBoundedWithStat(path: string, maxBytes: number): Readonly<{ bytes: Buffer; stat: FileStatEntry }> {
  const fd = openSync(path, "r");
  try {
    const before = fstatSync(fd, { bigint: true });
    if (!before.isFile() || before.size > BigInt(maxBytes)) throw new Error("operator refs: file oltre il limite");
    const sizeNum = Number(before.size);
    const bytes = Buffer.alloc(sizeNum);
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!count) throw new Error("operator refs: file cambiato durante la lettura");
      offset += count;
    }
    const after = fstatSync(fd, { bigint: true });
    if (
      before.dev !== after.dev ||
      before.ino !== after.ino ||
      before.size !== after.size ||
      before.mtimeNs !== after.mtimeNs ||
      before.ctimeNs !== after.ctimeNs
    ) {
      throw new Error("operator refs: file cambiato durante la lettura");
    }
    return { bytes, stat: statFromBigInt(path, after) };
  } finally {
    closeSync(fd);
  }
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateMetaShards(value: unknown, profilesSha: string, indexSha: string): readonly ShardEntry[] {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.dataset !== "anac-entity-operator-refs") {
    throw new Error("operator refs: meta inattesa");
  }
  const inputs = value.inputs;
  if (!isRecord(inputs) || inputs.profilesMetaSha256 !== profilesSha || inputs.operatorIndexMetaSha256 !== indexSha) {
    throw new Error("operator refs: crosswalk non allineato ai profili o all'indice nazionale");
  }
  const shards = value.shards;
  if (!Array.isArray(shards) || shards.length !== 256) throw new Error("operator refs: shard mancanti");
  for (let index = 0; index < 256; index += 1) {
    const entry = shards[index];
    const id = index.toString(16).padStart(2, "0");
    if (
      !isRecord(entry) ||
      entry.id !== id ||
      entry.path !== `${ARTIFACT}/entities/${id}.jsonl.gz` ||
      !isValidSha256HexFast(entry.sha256) ||
      !Number.isSafeInteger(entry.bytes) ||
      !Number.isSafeInteger(entry.entities) ||
      (entry.entities as number) < 0
    ) {
      throw new Error("operator refs: descrittore shard non valido");
    }
  }
  return shards as ShardEntry[];
}

function parseShard(bytes: Buffer, entry: ShardEntry, expectedByte: number): ReadonlyMap<string, ReadonlyMap<string, string>> {
  if (bytes.byteLength !== entry.bytes || sha256(bytes) !== entry.sha256) throw new Error("operator refs: shard divergente");
  const raw = gunzipSync(bytes, { maxOutputLength: MAX_UNCOMPRESSED_BYTES });
  const len = raw.byteLength;
  if (len === 0) {
    if (entry.entities !== 0) throw new Error("operator refs: righe shard divergenti");
    return new Map();
  }
  if (raw[len - 1] !== 0x0a) throw new Error("operator refs: righe shard divergenti");
  const entities = new Map<string, ReadonlyMap<string, string>>();
  let pos = 0;
  let lineCount = 0;
  while (pos < len) {
    const nl = raw.indexOf(0x0a, pos);
    if (nl === -1) break;
    lineCount += 1;
    const record: unknown = JSON.parse(raw.toString("utf8", pos, nl));
    if (!isRecord(record)) throw new Error("operator refs: record non valido");
    let keyCount = 0;
    for (const k in record) {
      if (Object.hasOwn(record, k)) keyCount += 1;
    }
    if (
      keyCount !== 2 ||
      !Object.prototype.propertyIsEnumerable.call(record, "codiceIpa") ||
      !Object.prototype.propertyIsEnumerable.call(record, "nationalRefs")
    ) {
      throw new Error("operator refs: record non valido");
    }
    const codiceIpa = record.codiceIpa;
    const nationalRefs = record.nationalRefs;
    if (!isValidIpaCodeFast(codiceIpa) || entities.has(codiceIpa)) throw new Error("operator refs: Codice IPA non valido");
    if (sha256FirstByte(codiceIpa) !== expectedByte) throw new Error("operator refs: shard errato");
    if (!isRecord(nationalRefs)) throw new Error("operator refs: mappa non valida");
    const refs = new Map<string, string>();
    const seen = new Set<string>();
    for (const local in nationalRefs) {
      if (!Object.hasOwn(nationalRefs, local)) continue;
      const national = nationalRefs[local];
      if (!isValidLocalOperatorRefFast(local) || !isValidNationalOperatorRefFast(national) || seen.has(national)) {
        throw new Error("operator refs: ref non valido");
      }
      seen.add(national);
      refs.set(local, national);
    }
    if (refs.size === 0) throw new Error("operator refs: mappa vuota");
    entities.set(codiceIpa, refs);
    pos = nl + 1;
  }
  if (lineCount !== entry.entities) throw new Error("operator refs: righe shard divergenti");
  return entities;
}

function verifyMetaHashes(meta: Meta): boolean {
  try {
    const r = readBoundedWithStat(meta.snapshot[0]!.path, MAX_META_BYTES);
    const p = readBoundedWithStat(meta.snapshot[1]!.path, 4 * 1024 * 1024);
    const i = readBoundedWithStat(meta.snapshot[2]!.path, 4 * 1024 * 1024);
    return (
      sha256(r.bytes) === meta.fileHashes[0] &&
      sha256(p.bytes) === meta.fileHashes[1] &&
      sha256(i.bytes) === meta.fileHashes[2]
    );
  } catch {
    return false;
  }
}

/**
 * National operator refs for one entity, keyed by the entity-local ref.
 * Returns an empty map when the entity has no crosswalk or the artifact is
 * missing, stale or invalid: callers then render names without links.
 */
export async function loadAnacEntityNationalRefs(
  codiceIpa: string,
  options: Readonly<{ rootDirectory?: string }> = {},
): Promise<ReadonlyMap<string, string>> {
  const code = codiceIpa.trim();
  if (!isValidIpaCodeFast(code)) return EMPTY;
  // Literal path segments let the bundler trace exactly these files; a
  // computed root (resolve(x) then join(root, constant)) traces the repository.
  const base = options.rootDirectory ?? process.cwd();
  const refsRoot = resolve(base, "src/data/generated/anac-entity-operator-refs");
  try {
    let meta: Meta | undefined;
    if (lastMeta && lastMeta.base === base && matchesStatSnapshot(lastMeta.snapshot)) {
      if (lastMeta.nonRacy || verifyMetaHashes(lastMeta)) {
        meta = lastMeta;
      }
    }
    if (!meta) {
      const metaPaths = [
        resolve(base, "src/data/generated/anac-entity-operator-refs/meta.json"),
        resolve(base, "src/data/generated/anac-entity-procurement-page/meta.json"),
        resolve(base, "src/data/generated/anac-operator-awards-index/meta.json"),
      ];
      const snapshot = captureStatSnapshot(metaPaths);
      const metaKey = statFingerprintKey(snapshot);
      const nonRacy = isSnapshotNonRacy(snapshot);
      const cached = metaCache.get(metaKey);
      if (cached && cached.base === base && ((nonRacy && cached.nonRacy) || verifyMetaHashes(cached))) {
        meta = cached;
        lastMeta = cached;
      } else {
        const refsRead = readBoundedWithStat(metaPaths[0]!, MAX_META_BYTES);
        const profilesRead = readBoundedWithStat(metaPaths[1]!, 4 * 1024 * 1024);
        const indexRead = readBoundedWithStat(metaPaths[2]!, 4 * 1024 * 1024);
        const refsSha = sha256(refsRead.bytes);
        const profilesSha = sha256(profilesRead.bytes);
        const indexSha = sha256(indexRead.bytes);
        const shards = validateMetaShards(JSON.parse(refsRead.bytes.toString("utf8")), profilesSha, indexSha);
        if (!matchesStatSnapshot(snapshot)) return EMPTY;
        meta = {
          base,
          shards,
          snapshot,
          nonRacy,
          fileHashes: [refsSha, profilesSha, indexSha],
        };
        metaCache.set(metaKey, meta, refsRead.bytes.byteLength);
        lastMeta = meta;
      }
    }
    const prefixByte = sha256FirstByte(code);
    const entry = meta.shards[prefixByte]!;
    if (!entry.entities) return EMPTY;
    const shardPath = join(refsRoot, "entities", `${entry.id}.jsonl.gz`);
    const shardLookupKey = `${base}\u001f${entry.id}`;
    const cachedShard = shardCache.get(shardLookupKey);
    if (cachedShard && cachedShard.sha256 === entry.sha256 && cachedShard.stat.path === shardPath) {
      if (cachedShard.stat.nonRacy) {
        if (matchesFileStatEntry(cachedShard.stat)) {
          return cachedShard.entities.get(code) ?? EMPTY;
        }
      } else {
        const currentStat = readFileStatEntry(shardPath);
        if (sameFileStat(cachedShard.stat, currentStat)) {
          const { bytes, stat: readStat } = readBoundedWithStat(shardPath, MAX_SHARD_BYTES);
          if (bytes.byteLength !== entry.bytes || sha256(bytes) !== entry.sha256 || !sameFileStat(currentStat, readStat)) {
            return EMPTY;
          }
          return cachedShard.entities.get(code) ?? EMPTY;
        }
      }
    }
    const currentStat = readFileStatEntry(shardPath);
    const { bytes, stat: readStat } = readBoundedWithStat(shardPath, MAX_SHARD_BYTES);
    if (!sameFileStat(currentStat, readStat)) return EMPTY;
    const entities = parseShard(bytes, entry, prefixByte);
    let mappingCount = 0;
    for (const refs of entities.values()) mappingCount += refs.size;
    const shardRecord: CachedShard = { entities, sha256: entry.sha256, stat: readStat };
    shardCache.set(shardLookupKey, shardRecord, Math.max(bytes.byteLength * 4, entities.size * 96 + mappingCount * 64 + 256));
    return entities.get(code) ?? EMPTY;
  } catch {
    return EMPTY;
  }
}
