import "server-only";

import { createHash } from "node:crypto";
import { closeSync, fstatSync, readSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { ArtifactCache } from "@/lib/data/artifact-cache";
import sourceSpec from "../../../scripts/etl/specs/anac-procurement-cpv.source.json";
import { selectAnacEntityProcurementCigs, type AnacEntityProcurementPageView } from "@/lib/data/anac-entity-procurement-page";
import {
  NS_PER_MS_BI,
  RACY_STAT_WINDOW_NS,
  captureStatSnapshot,
  getFrozenProfileMetaJsonSha,
  isImmutableProcurementProfile,
  isSnapshotNonRacy,
  isValidCigFast,
  isValidIpaCodeFast,
  markImmutableProcurementProfile,
  matchesFileStatEntry,
  matchesStatSnapshot,
  readFileStatEntry,
  sameFileStat,
  sha256FirstByte,
  singleFileFingerprintKey,
  statFingerprintKey,
  type FileStatEntry,
} from "@/lib/data/anac-procurement-runtime";
import { openRegularFileSync } from "@/lib/safe-fs";

const ROOT = "src/data/generated/anac-procurement-cpv";
const SPEC = "scripts/etl/specs/anac-procurement-cpv.source.json";
const MAX_SHARD_BYTES = 8 * 1024 * 1024;
const MAX_RAW_BYTES = 32 * 1024 * 1024;
const CPV_OFFSET_STRIDE = 33_554_432; // 2^25 === MAX_RAW_BYTES (32 MiB)
const SOURCE_SPEC_JSON = JSON.stringify(sourceSpec);
const EMPTY_CIG_SET: ReadonlySet<string> = new Set();

const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const counts = z.object({ entities: count, procedures: count, classified: count, unclassified: count }).strict();
const rowSchema = z.object({ cig: z.string().regex(/^[A-Z0-9]{10}$/), rawCode: z.string().max(100), description: z.string().max(2000) }).strict();
const recordSchema = z.object({ codiceIpa: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/), procedures: z.array(rowSchema).max(100_000) }).strict();
const metadataSchema = z.object({
  schemaVersion: z.literal(1), dataset: z.literal("anac-procurement-cpv"), sourceSpecSha256: z.string().regex(/^[a-f0-9]{64}$/),
  sourceCounts: z.object({ rawRows: count, primaryRows: count, nonPrimaryRows: count, classified: count, unclassified: count }).strict(),
  counts,
  shards: z.array(z.object({ id: z.string().regex(/^[a-f0-9]{2}$/), bytes: count.positive().max(MAX_SHARD_BYTES), rawBytes: count.positive().max(MAX_RAW_BYTES), sha256: z.string().regex(/^[a-f0-9]{64}$/), entities: count }).strict()).length(256),
}).strict();

export type AnacCpvProcedure = z.infer<typeof rowSchema>;
export type AnacCpvRecord = z.infer<typeof recordSchema>;
export type AnacCpvOption = Readonly<{ code: string; descriptions: readonly string[]; procedures: number }>;
export const anacCpvSource = sourceSpec;

/** The source may omit the check digit; no code is inferred from its label. */
export function normalizeAnacCpv(raw: string): string | null {
  let end = raw.length;
  if (end > 0 && (raw.charCodeAt(0) <= 32 || raw.charCodeAt(end - 1) <= 32 || raw.charCodeAt(0) >= 127 || raw.charCodeAt(end - 1) >= 127)) {
    raw = raw.trim();
    end = raw.length;
  }
  if (end !== 8 && end !== 10) return null;
  if (end === 10) {
    if (raw.charCodeAt(8) !== 45) return null;
    const c9 = raw.charCodeAt(9);
    if (c9 < 48 || c9 > 57) return null;
  }
  let hasNonZero = false;
  for (let i = 0; i < 8; i += 1) {
    const c = raw.charCodeAt(i);
    if (c < 48 || c > 57) return null;
    if (c > 48) hasNonZero = true;
  }
  if (!hasNonZero) return null;
  return end === 8 ? raw : raw.slice(0, 8);
}

export function parseAnacCpvFilter(value: unknown): string {
  if (value === undefined || value === "") return "";
  if (typeof value === "string") {
    if (value === "unclassified") return "unclassified";
    if (value.length === 8) {
      let hasNonZero = false;
      let valid = true;
      for (let i = 0; i < 8; i += 1) {
        const c = value.charCodeAt(i);
        if (c < 48 || c > 57) {
          valid = false;
          break;
        }
        if (c > 48) hasNonZero = true;
      }
      if (valid && hasNonZero) return value;
    }
  }
  throw new Error("Filtro CPV non valido.");
}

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

function readBoundedSync(path: string, maximum: number): Readonly<{ bytes: Buffer; stat: FileStatEntry }> {
  const fd = openRegularFileSync(path);
  try {
    const before = fstatSync(fd, { bigint: true });
    if (!before.isFile() || before.size > BigInt(maximum)) throw new Error("Indice CPV oltre il limite.");
    const sizeNum = Number(before.size);
    const bytes = Buffer.alloc(sizeNum + 1);
    let position = 0;
    while (position < bytes.length) {
      const bytesRead = readSync(fd, bytes, position, bytes.length - position, position);
      if (bytesRead === 0) break;
      position += bytesRead;
    }
    const after = fstatSync(fd, { bigint: true });
    if (
      position !== sizeNum ||
      before.dev !== after.dev ||
      before.ino !== after.ino ||
      before.size !== after.size ||
      before.mtimeNs !== after.mtimeNs ||
      before.ctimeNs !== after.ctimeNs
    ) {
      throw new Error("Indice CPV modificato durante la lettura.");
    }
    return { bytes: bytes.subarray(0, position), stat: statFromBigInt(path, after) };
  } finally {
    closeSync(fd);
  }
}

function isStrictCpvRecord(value: unknown): value is AnacCpvRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  let keyCount = 0;
  for (const k in rec) {
    if (Object.hasOwn(rec, k)) keyCount += 1;
  }
  if (
    keyCount !== 2 ||
    !Object.prototype.propertyIsEnumerable.call(rec, "codiceIpa") ||
    !Object.prototype.propertyIsEnumerable.call(rec, "procedures")
  ) {
    return false;
  }
  if (!isValidIpaCodeFast(rec.codiceIpa)) return false;
  const procedures = rec.procedures;
  if (!Array.isArray(procedures) || procedures.length > 100_000) return false;
  for (let i = 0; i < procedures.length; i += 1) {
    const rawRow = procedures[i];
    if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) return false;
    const row = rawRow as Record<string, unknown>;
    let rowKeyCount = 0;
    for (const k in row) {
      if (Object.hasOwn(row, k)) rowKeyCount += 1;
    }
    if (
      rowKeyCount !== 3 ||
      !Object.prototype.propertyIsEnumerable.call(row, "cig") ||
      !Object.prototype.propertyIsEnumerable.call(row, "rawCode") ||
      !Object.prototype.propertyIsEnumerable.call(row, "description")
    ) {
      return false;
    }
    if (!isValidCigFast(row.cig)) return false;
    if (typeof row.rawCode !== "string" || row.rawCode.length > 100) return false;
    if (typeof row.description !== "string" || row.description.length > 2000) return false;
  }
  return true;
}

function assertCpvRecordStrict(value: unknown): AnacCpvRecord {
  if (isStrictCpvRecord(value)) return value;
  return recordSchema.parse(value);
}

const trustedCpvRecords = new WeakSet<AnacCpvRecord>();
const reconciledPairs = new WeakMap<AnacCpvRecord, WeakSet<AnacEntityProcurementPageView>>();

function canonicalizeTrustedCpvRecord(raw: AnacCpvRecord): AnacCpvRecord {
  const srcProcs = raw.procedures;
  const len = srcProcs.length;
  const procedures = new Array<AnacCpvProcedure>(len);
  for (let i = 0; i < len; i += 1) {
    const row = srcProcs[i]!;
    // Preserve exact Zod rowSchema field order (cig, rawCode, description).
    procedures[i] = Object.freeze({ cig: row.cig, rawCode: row.rawCode, description: row.description });
  }
  Object.freeze(procedures);
  const record: AnacCpvRecord = Object.freeze({ codiceIpa: raw.codiceIpa, procedures });
  trustedCpvRecords.add(record);
  return record;
}

function markReconciledPair(record: AnacCpvRecord, profile: AnacEntityProcurementPageView): void {
  if (!trustedCpvRecords.has(record) || !isImmutableProcurementProfile(profile)) return;
  let set = reconciledPairs.get(record);
  if (!set) {
    set = new WeakSet<AnacEntityProcurementPageView>();
    reconciledPairs.set(record, set);
  }
  set.add(profile);
}

export function validateAnacCpvRecord(value: unknown, profile: Pick<AnacEntityProcurementPageView, "codiceIpa" | "procedures">): AnacCpvRecord {
  if (value && typeof value === "object" && trustedCpvRecords.has(value as AnacCpvRecord)) {
    const trusted = value as AnacCpvRecord;
    if (isImmutableProcurementProfile(profile) && reconciledPairs.get(trusted)?.has(profile as AnacEntityProcurementPageView)) {
      return trusted;
    }
    if (
      trusted.codiceIpa !== profile.codiceIpa ||
      trusted.procedures.length !== profile.procedures.length
    ) {
      throw new Error("Indice CPV non riconciliato con il profilo ANAC.");
    }
    for (let i = 0; i < trusted.procedures.length; i += 1) {
      if (trusted.procedures[i]!.cig !== profile.procedures[i]!.cig) {
        throw new Error("Indice CPV non riconciliato con il profilo ANAC.");
      }
    }
    if (isImmutableProcurementProfile(profile)) {
      markReconciledPair(trusted, profile as AnacEntityProcurementPageView);
    }
    return trusted;
  }
  const record = assertCpvRecordStrict(value);
  if (
    record.codiceIpa !== profile.codiceIpa ||
    record.procedures.length !== profile.procedures.length
  ) {
    throw new Error("Indice CPV non riconciliato con il profilo ANAC.");
  }
  for (let i = 0; i < record.procedures.length; i += 1) {
    if (record.procedures[i]!.cig !== profile.procedures[i]!.cig) {
      throw new Error("Indice CPV non riconciliato con il profilo ANAC.");
    }
  }
  return record;
}

type CpvMetadata = Readonly<{
  root: string;
  metadata: z.infer<typeof metadataSchema>;
  parentJson: string;
  parentJsonSha: string;
  snapshot: readonly FileStatEntry[];
  nonRacy: boolean;
  fileHashes: readonly string[];
}>;
type CpvShardIndex = ReadonlyMap<string, number>;
type CpvShard = Readonly<{ raw: Buffer; index: CpvShardIndex; stat: FileStatEntry }>;
type CachedCpvRecord = Readonly<{ record: AnacCpvRecord; sha256: string; stat: FileStatEntry }>;

const metadataCache = new ArtifactCache<CpvMetadata>(4, 4_000_000);
// Reuse only a completed semantic validation of the exact compressed bytes.
// Combined shard + validated-index budget stays within the original 8 MiB ceiling.
const VALIDATED_INDEX_BUDGET = 2 * 1024 * 1024;
const validatedIndexes = new ArtifactCache<CpvShardIndex>(256, VALIDATED_INDEX_BUDGET);
const shardCache = new ArtifactCache<CpvShard>(8, 8 * 1024 * 1024 - VALIDATED_INDEX_BUDGET);
const recordCache = new ArtifactCache<CachedCpvRecord>(1024, 8 * 1024 * 1024);
let lastMeta: CpvMetadata | undefined;

function verifyMetaHashes(meta: CpvMetadata): boolean {
  try {
    const m = readBoundedSync(meta.snapshot[0]!.path, 1_000_000);
    const s = readBoundedSync(meta.snapshot[1]!.path, 100_000);
    const p = readBoundedSync(meta.snapshot[2]!.path, 1_000_000);
    const l = readBoundedSync(meta.snapshot[3]!.path, 100_000);
    return (
      sha256(m.bytes) === meta.fileHashes[0] &&
      sha256(s.bytes) === meta.fileHashes[1] &&
      sha256(p.bytes) === meta.fileHashes[2] &&
      sha256(l.bytes) === meta.fileHashes[3]
    );
  } catch {
    return false;
  }
}

function loadMetadata(root: string): CpvMetadata {
  if (lastMeta && lastMeta.root === root && matchesStatSnapshot(lastMeta.snapshot)) {
    if (lastMeta.nonRacy || verifyMetaHashes(lastMeta)) return lastMeta;
  }
  const paths = [
    join(root, ROOT, "meta.json"),
    join(root, SPEC),
    join(root, sourceSpec.profiles.path),
    join(root, sourceSpec.sourceLock.path),
  ];
  const snapshot = captureStatSnapshot(paths);
  const key = statFingerprintKey(snapshot);
  const nonRacy = isSnapshotNonRacy(snapshot);
  const cached = metadataCache.get(key);
  if (cached && cached.root === root) {
    if ((nonRacy && cached.nonRacy) || verifyMetaHashes(cached)) {
      lastMeta = cached;
      return cached;
    }
  }
  const metaRead = readBoundedSync(paths[0]!, 1_000_000);
  const specRead = readBoundedSync(paths[1]!, 100_000);
  const parentRead = readBoundedSync(paths[2]!, 1_000_000);
  const lockRead = readBoundedSync(paths[3]!, 100_000);
  const metaBytes = metaRead.bytes;
  const specBytes = specRead.bytes;
  const parentBytes = parentRead.bytes;
  const lockBytes = lockRead.bytes;

  const metadata = metadataSchema.parse(JSON.parse(metaBytes.toString("utf8")));
  const specHash = sha256(specBytes);
  const parentHash = sha256(parentBytes);
  const lockHash = sha256(lockBytes);
  if (
    specHash !== metadata.sourceSpecSha256 ||
    parentHash !== sourceSpec.profiles.sha256 ||
    lockHash !== sourceSpec.sourceLock.sha256 ||
    JSON.stringify(JSON.parse(specBytes.toString("utf8"))) !== SOURCE_SPEC_JSON
  ) {
    throw new Error("Provenienza indice CPV non riconciliata.");
  }
  const parent = JSON.parse(parentBytes.toString("utf8"));
  const { sourceCounts: s, counts: c } = metadata;
  if (
    s.rawRows !== s.primaryRows + s.nonPrimaryRows ||
    s.primaryRows !== s.classified + s.unclassified ||
    c.procedures !== c.classified + c.unclassified ||
    c.entities !== parent.totals.entities ||
    c.procedures !== parent.totals.procedures ||
    metadata.shards.some((shard, i) => shard.id !== i.toString(16).padStart(2, "0") || shard.entities !== parent.shards[i].entities)
  ) {
    throw new Error("Copertura indice CPV non riconciliata.");
  }
  if (!matchesStatSnapshot(snapshot)) throw new Error("Provenienza CPV modificata durante la lettura.");

  const parentJson = JSON.stringify(parent);
  const parentJsonSha = sha256(parentJson);
  const result: CpvMetadata = {
    root,
    metadata,
    parentJson,
    parentJsonSha,
    snapshot,
    nonRacy,
    fileHashes: [sha256(metaBytes), specHash, parentHash, lockHash],
  };
  metadataCache.set(key, result, metaBytes.length + parentBytes.length);
  lastMeta = result;
  return result;
}

export async function loadAnacCpvRecord(profile: AnacEntityProcurementPageView, root = process.cwd()): Promise<AnacCpvRecord> {
  const { metadata, parentJson, parentJsonSha } = loadMetadata(root);
  const frozenMetaSha = getFrozenProfileMetaJsonSha(profile.meta);
  if (frozenMetaSha !== undefined) {
    if (frozenMetaSha !== parentJsonSha) throw new Error("Indice CPV di un'altra versione del profilo.");
  } else if (JSON.stringify(profile.meta) !== parentJson) {
    throw new Error("Indice CPV di un'altra versione del profilo.");
  }

  const prefixByte = sha256FirstByte(profile.codiceIpa);
  const shard = metadata.shards[prefixByte]!;
  const path = join(root, ROOT, `${shard.id}.jsonl.gz`);
  const recordKey = `${root}\u001f${profile.codiceIpa}`;
  const cached = recordCache.get(recordKey);
  if (cached && cached.sha256 === shard.sha256 && cached.stat.path === path) {
    if (cached.stat.nonRacy) {
      if (matchesFileStatEntry(cached.stat)) {
        reconcileRecord(cached.record, profile);
        return cached.record;
      }
    } else {
      const currentStat = readFileStatEntry(path);
      if (sameFileStat(cached.stat, currentStat)) {
        const { bytes, stat: readStat } = readBoundedSync(path, MAX_SHARD_BYTES);
        if (bytes.length !== shard.bytes || sha256(bytes) !== shard.sha256) throw new Error("Hash indice CPV divergente.");
        if (!sameFileStat(currentStat, readStat)) throw new Error("Indice CPV modificato durante la lettura.");
        reconcileRecord(cached.record, profile);
        return cached.record;
      }
    }
  }

  const currentStat = readFileStatEntry(path);

  const shardKey = `${root}\u001f${shard.id}\u001f${shard.sha256}\u001f${singleFileFingerprintKey(currentStat)}`;
  let loadedShard = currentStat.nonRacy ? shardCache.get(shardKey) : undefined;
  let requestedRawCandidate: AnacCpvRecord | undefined;
  if (!loadedShard) {
    const { bytes, stat: readStat } = readBoundedSync(path, MAX_SHARD_BYTES);
    if (bytes.length !== shard.bytes || sha256(bytes) !== shard.sha256) throw new Error("Hash indice CPV divergente.");
    const raw = gunzipSync(bytes, { maxOutputLength: MAX_RAW_BYTES });
    if (raw.length !== shard.rawBytes || raw.length === 0 || raw[raw.length - 1] !== 0x0a) {
      throw new Error("Dimensione indice CPV divergente.");
    }
    const validationKey = `${shard.id}:${shard.sha256}:${shard.entities}:${shard.rawBytes}`;
    let index = validatedIndexes.get(validationKey);
    if (!index) {
      const totalLen = raw.length;
      let lineCount = 0;
      let scanPos = 0;
      while (scanPos < totalLen) {
        const nl = raw.indexOf(0x0a, scanPos);
        if (nl === -1) break;
        lineCount += 1;
        scanPos = nl + 1;
      }
      if (lineCount !== shard.entities) throw new Error("Cardinalità indice CPV divergente.");
      const offsets = new Map<string, number>();
      let pos = 0;
      for (let i = 0; i < lineCount; i += 1) {
        const nl = raw.indexOf(0x0a, pos);
        const byteLen = nl - pos;
        const candidate: unknown = JSON.parse(raw.toString("utf8", pos, nl));
        const record = assertCpvRecordStrict(candidate);
        if (offsets.has(record.codiceIpa) || sha256FirstByte(record.codiceIpa) !== prefixByte) {
          throw new Error("Identità indice CPV divergente.");
        }
        offsets.set(record.codiceIpa, pos * CPV_OFFSET_STRIDE + byteLen);
        if (record.codiceIpa === profile.codiceIpa) requestedRawCandidate = record;
        pos = nl + 1;
      }
      if (!sameFileStat(currentStat, readStat)) throw new Error("Indice CPV modificato durante la lettura.");
      index = offsets;
      validatedIndexes.set(validationKey, index, offsets.size * 48);
    } else if (!sameFileStat(currentStat, readStat)) {
      throw new Error("Indice CPV modificato durante la lettura.");
    }
    loadedShard = { raw, index, stat: readStat };
    shardCache.set(shardKey, loadedShard, raw.length);
  }

  const packed = loadedShard.index.get(profile.codiceIpa);
  if (packed === undefined) {
    throw new Error("Indice CPV non riconciliato con il profilo ANAC.");
  }
  const byteStart = Math.floor(packed / CPV_OFFSET_STRIDE);
  const byteLen = packed - byteStart * CPV_OFFSET_STRIDE;
  const rawRecord = requestedRawCandidate ?? (JSON.parse(loadedShard.raw.toString("utf8", byteStart, byteStart + byteLen)) as AnacCpvRecord);
  const record = canonicalizeTrustedCpvRecord(rawRecord);
  reconcileRecord(record, profile);
  recordCache.set(recordKey, { record, sha256: shard.sha256, stat: loadedShard.stat }, byteLen);
  return record;
}

function reconcileRecord(record: AnacCpvRecord | undefined, profile: AnacEntityProcurementPageView): asserts record is AnacCpvRecord {
  if (!record) throw new Error("Indice CPV non riconciliato con il profilo ANAC.");
  if (trustedCpvRecords.has(record) && isImmutableProcurementProfile(profile) && reconciledPairs.get(record)?.has(profile)) {
    return;
  }
  if (record.procedures.length !== profile.procedures.length) {
    throw new Error("Indice CPV non riconciliato con il profilo ANAC.");
  }
  for (let i = 0; i < record.procedures.length; i += 1) {
    if (record.procedures[i]!.cig !== profile.procedures[i]!.cig) {
      throw new Error("Indice CPV non riconciliato con il profilo ANAC.");
    }
  }
  markReconciledPair(record, profile);
}

type CpvRecordIndex = {
  options: readonly AnacCpvOption[] | null;
  unclassified: number;
  cigsByCode: Map<string, ReadonlySet<string>>;
  filteredByProfile: WeakMap<AnacEntityProcurementPageView, Map<string, AnacEntityProcurementPageView>>;
};

const MAX_FILTERED_CPV_PER_PROFILE = 64;
const cpvRecordIndexCache = new WeakMap<AnacCpvRecord, CpvRecordIndex>();

function buildCpvRecordIndex(record: AnacCpvRecord): CpvRecordIndex {
  const cigsByCode = new Map<string, Set<string>>();
  const unclassifiedCigs = new Set<string>();
  const procedures = record.procedures;
  for (let i = 0; i < procedures.length; i += 1) {
    const row = procedures[i]!;
    const code = normalizeAnacCpv(row.rawCode);
    if (code === null) {
      unclassifiedCigs.add(row.cig);
      continue;
    }
    let cigs = cigsByCode.get(code);
    if (!cigs) {
      cigs = new Set<string>();
      cigsByCode.set(code, cigs);
    }
    cigs.add(row.cig);
  }
  if (unclassifiedCigs.size > 0) cigsByCode.set("unclassified", unclassifiedCigs);
  const idx: CpvRecordIndex = {
    options: null,
    unclassified: unclassifiedCigs.size,
    cigsByCode,
    filteredByProfile: new WeakMap(),
  };
  cpvRecordIndexCache.set(record, idx);
  return idx;
}

function getCpvRecordIndex(record: AnacCpvRecord): CpvRecordIndex {
  return cpvRecordIndexCache.get(record) ?? buildCpvRecordIndex(record);
}

function ensureCpvOptions(record: AnacCpvRecord, idx: CpvRecordIndex): readonly AnacCpvOption[] {
  if (idx.options) return idx.options;
  const groups = new Map<string, { descriptions: Set<string>; procedures: number }>();
  const procedures = record.procedures;
  for (let i = 0; i < procedures.length; i += 1) {
    const row = procedures[i]!;
    const code = normalizeAnacCpv(row.rawCode);
    if (code === null) continue;
    let group = groups.get(code);
    if (!group) {
      group = { descriptions: new Set(), procedures: 0 };
      groups.set(code, group);
    }
    group.procedures += 1;
    if (row.description.trim()) group.descriptions.add(row.description);
  }
  const options: AnacCpvOption[] = [];
  for (const [code, group] of groups) {
    options.push(Object.freeze({
      code,
      procedures: group.procedures,
      descriptions: Object.freeze([...group.descriptions].sort()),
    }));
  }
  options.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  idx.options = options;
  return options;
}

export function anacCpvOptions(record: AnacCpvRecord): { options: AnacCpvOption[]; unclassified: number } {
  if (trustedCpvRecords.has(record)) {
    const idx = getCpvRecordIndex(record);
    return { options: ensureCpvOptions(record, idx).slice(), unclassified: idx.unclassified };
  }
  const groups = new Map<string, { descriptions: Set<string>; procedures: number }>();
  let unclassified = 0;
  for (let i = 0; i < record.procedures.length; i += 1) {
    const row = record.procedures[i]!;
    const code = normalizeAnacCpv(row.rawCode);
    if (code === null) { unclassified += 1; continue; }
    let group = groups.get(code);
    if (!group) { group = { descriptions: new Set(), procedures: 0 }; groups.set(code, group); }
    group.procedures += 1;
    if (row.description.trim()) group.descriptions.add(row.description);
  }
  const options: AnacCpvOption[] = [];
  for (const [code, group] of groups) {
    options.push({ code, procedures: group.procedures, descriptions: [...group.descriptions].sort() });
  }
  options.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  return { options, unclassified };
}

export function filterAnacProcurementByCpv(profile: AnacEntityProcurementPageView, record: AnacCpvRecord, filter: string): AnacEntityProcurementPageView {
  validateAnacCpvRecord(record, profile);
  const selected = parseAnacCpvFilter(filter);
  if (!selected) return profile;
  if (trustedCpvRecords.has(record) && isImmutableProcurementProfile(profile)) {
    const idx = getCpvRecordIndex(record);
    let byCode = idx.filteredByProfile.get(profile);
    const cached = byCode?.get(selected);
    if (cached) return cached;
    const cigs = idx.cigsByCode.get(selected) ?? EMPTY_CIG_SET;
    const result: AnacEntityProcurementPageView = Object.freeze({
      ...selectAnacEntityProcurementCigs(profile, cigs),
      cpvFilter: selected,
    });
    markImmutableProcurementProfile(result);
    if (!byCode) {
      byCode = new Map();
      idx.filteredByProfile.set(profile, byCode);
    }
    if (byCode.size < MAX_FILTERED_CPV_PER_PROFILE) {
      byCode.set(selected, result);
    }
    return result;
  }
  const cigs = new Set<string>();
  const procedures = record.procedures;
  if (selected === "unclassified") {
    for (let i = 0; i < procedures.length; i += 1) {
      const row = procedures[i]!;
      if (normalizeAnacCpv(row.rawCode) === null) cigs.add(row.cig);
    }
  } else {
    for (let i = 0; i < procedures.length; i += 1) {
      const row = procedures[i]!;
      if (normalizeAnacCpv(row.rawCode) === selected) cigs.add(row.cig);
    }
  }
  const result: AnacEntityProcurementPageView = Object.freeze({
    ...selectAnacEntityProcurementCigs(profile, cigs),
    cpvFilter: selected,
  });
  markImmutableProcurementProfile(result);
  return result;
}
