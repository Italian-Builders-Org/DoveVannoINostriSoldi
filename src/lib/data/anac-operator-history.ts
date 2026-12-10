import "server-only";
import { createHash } from "node:crypto";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { ArtifactCache } from "@/lib/data/artifact-cache";
import {
  historyManifestSchema,
  historyBlockSchema,
  historySummarySchema,
  type OperatorHistorySummary,
} from "@/lib/data/anac-operator-history-contract";
import {
  HISTORY_OFFSET_STRIDE,
  NS_PER_MS_BI,
  RACY_STAT_WINDOW_NS,
  ZERO_BI,
  captureStatSnapshot,
  decimalScale,
  isSignedDecimalSyntax,
  isSnapshotNonRacy,
  isUnsignedDecimalSyntax,
  isValidAuthorityRefFast,
  isValidNationalOperatorRefFast,
  isValidSha256HexFast,
  matchesFileStatEntry,
  matchesStatSnapshot,
  parseDecimalToBigInt,
  readFileStatEntry,
  sameFileStat,
  scanHistoryShardBuffer,
  sha256FirstByte,
  singleFileFingerprintKey,
  type FileStatEntry,
} from "@/lib/data/anac-procurement-runtime";
import { readSupabaseArchiveRange, usesSupabaseHeavyArchive } from "@/lib/data/supabase-archive-range";

const DIRECTORY = "src/data/generated/anac-operator-history";

type ManifestType = z.infer<typeof historyManifestSchema>;
type ManifestFile = ManifestType["shards"][number];
type CachedManifestState = Readonly<{
  cwd: string;
  manifest: ManifestType;
  shardsByByte: readonly ManifestFile[];
  packsByByte: readonly ManifestFile[];
  snapshot: readonly FileStatEntry[];
  nonRacy: boolean;
  fileHashes: readonly string[];
}>;

type CachedHistoryEntry = Readonly<{
  cwd: string;
  sha256: string;
  stat: FileStatEntry | null;
  summary: OperatorHistorySummary;
}>;

type HistoryShard = Readonly<{ raw: Buffer; index: ReadonlyMap<string, number> }>;

let cachedManifestState: CachedManifestState | undefined;
const cache = new ArtifactCache<CachedHistoryEntry>(2048, 16_777_216);
const shardCache = new ArtifactCache<HistoryShard>(4, 16_777_216);
const shardIndexes = new ArtifactCache<ReadonlyMap<string, number>>(256, 8_388_608);

function digest(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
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

function readBytesWithStat(
  path: string,
  max: number,
  range?: { offset: number; bytes: number; fileBytes: number },
): Readonly<{ bytes: Buffer; stat: FileStatEntry }> {
  const fd = openSync(path, "r");
  try {
    const before = fstatSync(fd, { bigint: true });
    const sizeNum = Number(before.size);
    const bytes = range?.bytes ?? sizeNum;
    const offset = range?.offset ?? 0;
    if (
      !before.isFile() ||
      bytes > max ||
      !Number.isSafeInteger(bytes) ||
      bytes < 0 ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      BigInt(offset) + BigInt(bytes) > before.size ||
      (range && BigInt(range.fileBytes) !== before.size)
    ) {
      throw new Error("Dimensioni storico operatori non valide");
    }
    const result = Buffer.alloc(bytes);
    let read = 0;
    while (read < bytes) {
      const received = readSync(fd, result, read, bytes - read, offset + read);
      if (!received) throw new Error("Lettura storico operatori incompleta");
      read += received;
    }
    const after = fstatSync(fd, { bigint: true });
    if (
      before.dev !== after.dev ||
      before.ino !== after.ino ||
      before.size !== after.size ||
      before.mtimeNs !== after.mtimeNs ||
      before.ctimeNs !== after.ctimeNs
    ) {
      throw new Error("Storico operatori cambiato durante la lettura");
    }
    return { bytes: result, stat: statFromBigInt(path, after) };
  } finally {
    closeSync(fd);
  }
}

function readBytes(
  path: string,
  max: number,
  range?: { offset: number; bytes: number; fileBytes: number },
): Buffer {
  return readBytesWithStat(path, max, range).bytes;
}

function verifyManifestHashes(state: CachedManifestState): boolean {
  try {
    const m = readBytes(state.snapshot[0]!.path, 512_000);
    const s = readBytes(state.snapshot[1]!.path, 2_000_000);
    const c = readBytes(state.snapshot[2]!.path, 1_000_000);
    return (
      digest(m) === state.fileHashes[0] &&
      digest(s) === state.fileHashes[1] &&
      digest(c) === state.fileHashes[2]
    );
  } catch {
    return false;
  }
}

function manifest(): CachedManifestState {
  const cwd = process.cwd();
  if (cachedManifestState && cachedManifestState.cwd === cwd && matchesStatSnapshot(cachedManifestState.snapshot)) {
    if (cachedManifestState.nonRacy || verifyManifestHashes(cachedManifestState)) {
      return cachedManifestState;
    }
  }
  const paths = [
    join(cwd, DIRECTORY, "manifest.json"),
    join(cwd, "src/data/generated/anac-operator-awards-index/meta.json"),
    join(cwd, "scripts/etl/specs/anac-cig-2007-2025.source.json"),
  ];
  const snapshot = captureStatSnapshot(paths);
  const manifestBytes = readBytes(paths[0]!, 512_000);
  const parsed = historyManifestSchema.parse(JSON.parse(manifestBytes.toString("utf8")));
  const source = readBytes(paths[1]!, 2_000_000);
  const cigSpec = readBytes(paths[2]!, 1_000_000);
  const sourceHash = digest(source);
  const cigSpecHash = digest(cigSpec);
  if (sourceHash !== parsed.sourceIndexSha256 || cigSpecHash !== parsed.sourceCigSpecSha256) {
    throw new Error("Storico operatori non allineato alle fonti");
  }
  const shardsByByte = new Array<ManifestFile>(256);
  const packsByByte = new Array<ManifestFile>(256);
  const seenShards = new Uint8Array(256);
  const seenPacks = new Uint8Array(256);
  for (let i = 0; i < parsed.shards.length; i += 1) {
    const f = parsed.shards[i]!;
    const idx = Number.parseInt(f.id, 16);
    if (seenShards[idx]) throw new Error("Partizioni dello storico duplicate");
    seenShards[idx] = 1;
    shardsByByte[idx] = f;
  }
  for (let i = 0; i < parsed.packs.length; i += 1) {
    const f = parsed.packs[i]!;
    const idx = Number.parseInt(f.id, 16);
    if (seenPacks[idx]) throw new Error("Partizioni dello storico duplicate");
    seenPacks[idx] = 1;
    packsByByte[idx] = f;
  }
  if (!matchesStatSnapshot(snapshot)) {
    throw new Error("Fonti dello storico modificate durante la lettura");
  }
  const state: CachedManifestState = {
    cwd,
    manifest: parsed,
    shardsByByte,
    packsByByte,
    snapshot,
    nonRacy: isSnapshotNonRacy(snapshot),
    fileHashes: [digest(manifestBytes), sourceHash, cigSpecHash],
  };
  cachedManifestState = state;
  return state;
}

function isSafeNonNegInt(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

function isSafePosInt(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
}

function isNullableYear(v: unknown): v is number | null {
  return v === null || (typeof v === "number" && Number.isSafeInteger(v) && v >= 1900 && v <= 9999);
}

function isNullableText500(v: unknown): v is string | null {
  return v === null || (typeof v === "string" && v.length <= 500);
}

function isNullableMoney(v: unknown): v is string | null {
  return v === null || (typeof v === "string" && v.length <= 100 && isSignedDecimalSyntax(v));
}

function hasExactKeyCount(obj: Record<string, unknown>, expected: number): boolean {
  let c = 0;
  for (const k in obj) {
    if (Object.hasOwn(obj, k)) c += 1;
  }
  return c === expected;
}

/**
 * Hand-written 100% strict validator matching `historySummarySchema` (including every `.strict()` and `.superRefine` check),
 * emitting the exact Zod object property order. Falls back to `historySummarySchema.parse` on any violation for exact ZodError parity.
 */
function parseHistorySummaryFast(candidate: unknown): OperatorHistorySummary {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return historySummarySchema.parse(candidate);
  }
  const r = candidate as Record<string, unknown>;
  if (!hasExactKeyCount(r, 15)) return historySummarySchema.parse(candidate);

  const ref = r.ref;
  const name = r.name;
  const nameVariants = r.nameVariants;
  const awardCount = r.awardCount;
  const yearMin = r.yearMin;
  const yearMax = r.yearMax;
  const attributedAwardCount = r.attributedAwardCount;
  const attributedValue = r.attributedValue;
  const rawYearly = r.yearly;
  const distinctContractingAuthorityCount = r.distinctContractingAuthorityCount;
  const awardsWithoutAuthority = r.awardsWithoutAuthority;
  const awardsWithoutCigMatch = r.awardsWithoutCigMatch;
  const rawAuthorities = r.authorities;
  const rawScreening = r.screening2025;
  const rawDetail = r.detail;

  if (
    !isValidNationalOperatorRefFast(ref) ||
    typeof name !== "string" || name.length < 1 || name.length > 1000 ||
    !isSafePosInt(nameVariants) ||
    !isSafePosInt(awardCount) ||
    !isNullableYear(yearMin) ||
    !isNullableYear(yearMax) ||
    !isSafeNonNegInt(attributedAwardCount) ||
    typeof attributedValue !== "string" || attributedValue.length > 100 || !isUnsignedDecimalSyntax(attributedValue) ||
    !Array.isArray(rawYearly) || rawYearly.length < 1 || rawYearly.length > 200 ||
    !isSafeNonNegInt(distinctContractingAuthorityCount) ||
    !isSafeNonNegInt(awardsWithoutAuthority) ||
    !isSafeNonNegInt(awardsWithoutCigMatch) ||
    awardsWithoutCigMatch > awardsWithoutAuthority ||
    !Array.isArray(rawAuthorities) || rawAuthorities.length !== distinctContractingAuthorityCount ||
    !rawScreening || typeof rawScreening !== "object" || Array.isArray(rawScreening) ||
    !rawDetail || typeof rawDetail !== "object" || Array.isArray(rawDetail)
  ) {
    return historySummarySchema.parse(candidate);
  }

  // Validate yearly & reconcile counts and exact BigInt decimal sum.
  const yearlyLen = rawYearly.length;
  const yearly = new Array<OperatorHistorySummary["yearly"][number]>(yearlyLen);
  const seenYears = new Set<number | null>();
  let yearlyAwardSum = 0;
  let yearlyAttrCountSum = 0;
  let maxScale = decimalScale(attributedValue);
  for (let i = 0; i < yearlyLen; i += 1) {
    const rawRow = rawYearly[i];
    if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) {
      return historySummarySchema.parse(candidate);
    }
    const row = rawRow as Record<string, unknown>;
    if (!hasExactKeyCount(row, 4)) return historySummarySchema.parse(candidate);
    const y = row.year;
    const ac = row.awardCount;
    const aac = row.attributedAwardCount;
    const av = row.attributedValue;
    if (
      !isNullableYear(y) ||
      seenYears.has(y) ||
      !isSafePosInt(ac) ||
      !isSafeNonNegInt(aac) ||
      aac > ac ||
      (aac === 0) !== (av === null)
    ) {
      return historySummarySchema.parse(candidate);
    }
    if (av !== null) {
      if (typeof av !== "string" || av.length > 100 || !isUnsignedDecimalSyntax(av)) {
        return historySummarySchema.parse(candidate);
      }
      const s = decimalScale(av);
      if (s > maxScale) maxScale = s;
    }
    seenYears.add(y);
    yearlyAwardSum += ac;
    yearlyAttrCountSum += aac;
    yearly[i] = { year: y, awardCount: ac, attributedAwardCount: aac, attributedValue: av };
  }
  if (yearlyAwardSum !== awardCount || yearlyAttrCountSum !== attributedAwardCount) {
    return historySummarySchema.parse(candidate);
  }
  let yearlyValSum = ZERO_BI;
  for (let i = 0; i < yearlyLen; i += 1) {
    const av = yearly[i]!.attributedValue;
    if (av !== null) yearlyValSum += parseDecimalToBigInt(av, maxScale);
  }
  if (yearlyValSum !== parseDecimalToBigInt(attributedValue, maxScale)) {
    return historySummarySchema.parse(candidate);
  }

  // Validate authorities.
  const authLen = rawAuthorities.length;
  const authorities = new Array<OperatorHistorySummary["authorities"][number]>(authLen);
  const seenAuth = authLen > 1 ? new Set<string>() : null;
  let authAwardSum = 0;
  for (let i = 0; i < authLen; i += 1) {
    const rawAuth = rawAuthorities[i];
    if (!rawAuth || typeof rawAuth !== "object" || Array.isArray(rawAuth)) {
      return historySummarySchema.parse(candidate);
    }
    const auth = rawAuth as Record<string, unknown>;
    if (!hasExactKeyCount(auth, 3)) return historySummarySchema.parse(candidate);
    const aRef = auth.ref;
    const aLabel = auth.label;
    const aCount = auth.awardCount;
    if (!isValidAuthorityRefFast(aRef) || !isNullableText500(aLabel) || !isSafePosInt(aCount)) {
      return historySummarySchema.parse(candidate);
    }
    if (seenAuth) {
      if (seenAuth.has(aRef)) return historySummarySchema.parse(candidate);
      seenAuth.add(aRef);
    }
    authAwardSum += aCount;
    authorities[i] = { ref: aRef, label: aLabel, awardCount: aCount };
  }
  if (authAwardSum + awardsWithoutAuthority !== awardCount) {
    return historySummarySchema.parse(candidate);
  }

  // Validate screening2025.
  const sc = rawScreening as Record<string, unknown>;
  if (!hasExactKeyCount(sc, 7)) return historySummarySchema.parse(candidate);
  const matchedCigs = sc.matchedCigs;
  const classifiableCigs = sc.classifiableCigs;
  const below140000 = sc.below140000;
  const band135000To140000 = sc.band135000To140000;
  const directBelow140000 = sc.directBelow140000;
  const missingProcedureBelow140000 = sc.missingProcedureBelow140000;
  const excludedCigs = sc.excludedCigs;
  if (
    !isSafeNonNegInt(matchedCigs) ||
    !isSafeNonNegInt(classifiableCigs) ||
    !isSafeNonNegInt(below140000) ||
    !isSafeNonNegInt(band135000To140000) ||
    !isSafeNonNegInt(directBelow140000) ||
    !isSafeNonNegInt(missingProcedureBelow140000) ||
    !isSafeNonNegInt(excludedCigs) ||
    classifiableCigs + excludedCigs !== matchedCigs ||
    matchedCigs > awardCount ||
    below140000 > classifiableCigs ||
    band135000To140000 > below140000 ||
    directBelow140000 + missingProcedureBelow140000 > below140000
  ) {
    return historySummarySchema.parse(candidate);
  }

  // Validate detail.
  const dt = rawDetail as Record<string, unknown>;
  if (!hasExactKeyCount(dt, 3)) return historySummarySchema.parse(candidate);
  if (dt.blockSize !== 100 || !Array.isArray(dt.blocks) || !Array.isArray(dt.filterRows)) {
    return historySummarySchema.parse(candidate);
  }
  const rawBlocks = dt.blocks;
  const rawFilterRows = dt.filterRows;
  if (rawFilterRows.length !== awardCount) return historySummarySchema.parse(candidate);

  const blocksLen = rawBlocks.length;
  const blocks = new Array<OperatorHistorySummary["detail"]["blocks"][number]>(blocksLen);
  let blockRowsSum = 0;
  for (let i = 0; i < blocksLen; i += 1) {
    const rawBlock = rawBlocks[i];
    if (!rawBlock || typeof rawBlock !== "object" || Array.isArray(rawBlock)) {
      return historySummarySchema.parse(candidate);
    }
    const blk = rawBlock as Record<string, unknown>;
    if (!hasExactKeyCount(blk, 4)) return historySummarySchema.parse(candidate);
    const offset = blk.offset;
    const bytes = blk.bytes;
    const rows = blk.rows;
    const sha = blk.sha256;
    if (
      !isSafeNonNegInt(offset) ||
      !isSafePosInt(bytes) || bytes > 1_048_576 ||
      !isSafePosInt(rows) || rows > 100 ||
      !isValidSha256HexFast(sha) ||
      (i < blocksLen - 1 && rows !== 100)
    ) {
      return historySummarySchema.parse(candidate);
    }
    if (i > 0) {
      const prev = blocks[i - 1]!;
      if (offset !== prev.offset + prev.bytes) return historySummarySchema.parse(candidate);
    }
    blockRowsSum += rows;
    blocks[i] = { offset, bytes, rows, sha256: sha };
  }
  if (blockRowsSum !== awardCount) return historySummarySchema.parse(candidate);

  const filterRows = new Array<OperatorHistorySummary["detail"]["filterRows"][number]>(awardCount);
  for (let i = 0; i < awardCount; i += 1) {
    const row = rawFilterRows[i];
    if (!Array.isArray(row) || row.length !== 4) return historySummarySchema.parse(candidate);
    const fYear = row[0];
    const fAuth = row[1];
    const fProc = row[2];
    const fMoney = row[3];
    if (
      !isNullableYear(fYear) ||
      (fAuth !== null && !isValidAuthorityRefFast(fAuth)) ||
      !isNullableText500(fProc) ||
      !isNullableMoney(fMoney)
    ) {
      return historySummarySchema.parse(candidate);
    }
    filterRows[i] = [fYear, fAuth, fProc, fMoney];
  }

  return {
    ref,
    name,
    nameVariants,
    awardCount,
    yearMin,
    yearMax,
    attributedAwardCount,
    attributedValue,
    yearly,
    distinctContractingAuthorityCount,
    awardsWithoutAuthority,
    awardsWithoutCigMatch,
    authorities,
    screening2025: {
      matchedCigs,
      classifiableCigs,
      below140000,
      band135000To140000,
      directBelow140000,
      missingProcedureBelow140000,
      excludedCigs,
    },
    detail: {
      blockSize: 100,
      blocks,
      filterRows,
    },
  };
}

export async function getOperatorHistory(ref: string): Promise<OperatorHistorySummary | null> {
  if (!isValidNationalOperatorRefFast(ref)) return null;
  const bucketByte = sha256FirstByte(ref);
  const manifestState = manifest();
  const file = manifestState.shardsByByte[bucketByte]!;
  const bucket = file.id;
  const path = join(manifestState.cwd, DIRECTORY, `${bucket}.jsonl.gz`);
  const remote = usesSupabaseHeavyArchive();

  const cacheKey = remote ? `${ref}:${file.sha256}` : `${manifestState.cwd}\u001f${ref}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.sha256 === file.sha256 && cached.cwd === manifestState.cwd) {
    if (remote) return cached.summary;
    if (cached.stat && cached.stat.path === path) {
      if (cached.stat.nonRacy) {
        if (matchesFileStatEntry(cached.stat)) return cached.summary;
      } else {
        const currentStat = readFileStatEntry(path);
        if (sameFileStat(cached.stat, currentStat)) {
          if (file.bytes > 16_777_216) throw new Error("Dimensioni storico operatori non valide");
          const { bytes: compressed, stat: readStat } = readBytesWithStat(path, 16_777_216);
          if (compressed.length !== file.bytes || digest(compressed) !== file.sha256) {
            throw new Error("Hash dello storico operatori non valido");
          }
          if (!sameFileStat(currentStat, readStat)) {
            throw new Error("Storico operatori cambiato durante la lettura");
          }
          return cached.summary;
        }
      }
    }
  }

  const currentStat = remote ? null : readFileStatEntry(path);
  const fingerprint = remote ? file.sha256 : `${file.sha256}:${singleFileFingerprintKey(currentStat!)}`;
  let lines = remote || currentStat!.nonRacy ? shardCache.get(fingerprint) : undefined;
  let finalStat = currentStat;
  if (!lines) {
    if (file.bytes > 16_777_216) throw new Error("Dimensioni storico operatori non valide");
    let compressed: Buffer;
    if (remote) {
      compressed = await readSupabaseArchiveRange(file, 0, file.bytes);
    } else {
      const read = readBytesWithStat(path, 16_777_216);
      compressed = read.bytes;
      finalStat = read.stat;
    }
    if (compressed.length !== file.bytes || digest(compressed) !== file.sha256) {
      throw new Error("Hash dello storico operatori non valido");
    }
    const raw = gunzipSync(compressed, { maxOutputLength: 67_108_864 });
    let indexed = shardIndexes.get(`${bucket}:${file.sha256}`);
    if (!indexed) {
      indexed = scanHistoryShardBuffer(raw, bucketByte, "Identità dello storico operatori non valida");
      shardIndexes.set(`${bucket}:${file.sha256}`, indexed, indexed.size * 48);
    }
    if (!remote && !sameFileStat(currentStat!, finalStat!)) {
      throw new Error("Storico operatori cambiato durante la lettura");
    }
    lines = { raw, index: indexed };
    shardCache.set(fingerprint, lines, raw.byteLength);
  }

  const packed = lines.index.get(ref);
  if (packed === undefined) return null;
  const byteStart = Math.floor(packed / HISTORY_OFFSET_STRIDE);
  const byteLen = packed - byteStart * HISTORY_OFFSET_STRIDE;
  const candidate: unknown = JSON.parse(lines.raw.toString("utf8", byteStart, byteStart + byteLen));
  const result = parseHistorySummaryFast(candidate);
  if (byteLen <= 8_388_608) {
    cache.set(cacheKey, { cwd: manifestState.cwd, sha256: file.sha256, stat: finalStat, summary: result }, byteLen);
  }
  return result;
}

/** Invalidates in-process caches after fixture edits in tests. */
export function resetAnacOperatorHistoryCachesForTests(): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("resetAnacOperatorHistoryCachesForTests non disponibile in produzione");
  }
  cachedManifestState = undefined;
  cache.clear();
  shardCache.clear();
  shardIndexes.clear();
}

export async function readOperatorHistoryAwards(
  history: OperatorHistorySummary,
  positions: readonly number[],
) {
  if (
    positions.length > 25 ||
    new Set(positions).size !== positions.length ||
    positions.some(
      (position) =>
        !Number.isSafeInteger(position) ||
        position < 0 ||
        position >= history.awardCount,
    )
  ) {
    throw new Error("Pagina storico non valida");
  }
  const bucketByte = sha256FirstByte(history.ref);
  const manifestState = manifest();
  const pack = manifestState.packsByByte[bucketByte]!;
  const bucket = pack.id;
  const wanted = [
    ...new Set(
      positions.map((position) =>
        Math.floor(position / history.detail.blockSize),
      ),
    ),
  ];
  const blocks = new Map<number, z.infer<typeof historyBlockSchema>>();
  for (const index of wanted) {
    const block = history.detail.blocks[index]!;
    if (block.bytes > 1_048_576) throw new Error("Dimensioni blocco storico non valide");
    const bytes = usesSupabaseHeavyArchive()
      ? await readSupabaseArchiveRange(pack, block.offset, block.bytes)
      : readBytes(join(manifestState.cwd, DIRECTORY, `${bucket}.pack`), 1_048_576, { ...block, fileBytes: pack.bytes });
    if (digest(bytes) !== block.sha256) {
      throw new Error("Hash del blocco storico non valido");
    }
    const parsed = historyBlockSchema.parse(
      JSON.parse(
        gunzipSync(bytes, { maxOutputLength: 4_194_304 }).toString("utf8"),
      ),
    );
    if (
      parsed.ref !== history.ref ||
      parsed.start !== index * history.detail.blockSize ||
      parsed.awards.length !== block.rows
    ) {
      throw new Error("Blocco storico non allineato alla pagina");
    }
    blocks.set(index, parsed);
  }
  return positions.map(
    (position) =>
      blocks.get(Math.floor(position / history.detail.blockSize))!.awards[
        position % history.detail.blockSize
      ],
  );
}
