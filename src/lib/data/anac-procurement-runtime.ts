import { createHash } from "node:crypto";
import { lstatSync } from "node:fs";

export const IT_COLLATOR = new Intl.Collator("it");
export const DEFAULT_COLLATOR = new Intl.Collator();

const HEX_BYTES: readonly string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));

const SHA256_K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const SHA256_W = new Int32Array(64);

function compressSingleBlockFirstByte(): number {
  const W = SHA256_W;
  const K = SHA256_K;
  for (let i = 16; i < 64; i += 1) {
    const x = W[i - 15]!;
    const y = W[i - 2]!;
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    W[i] = (W[i - 16]! + s0 + W[i - 7]! + s1) | 0;
  }
  let a = 0x6a09e667;
  let b = 0xbb67ae85;
  let c = 0x3c6ef372;
  let d = 0xa54ff53a;
  let e = 0x510e527f;
  let f = 0x9b05688c;
  let g = 0x1f83d9ab;
  let h = 0x5be0cd19;
  for (let i = 0; i < 64; i += 1) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + S1 + ch + K[i]! + W[i]!) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) | 0;
  }
  return ((0x6a09e667 + a) >>> 24) & 0xff;
}

/** First byte (0..255) of SHA-256(utf8(value)), using single-block JS fast path for short ASCII IDs. */
export function sha256FirstByte(value: string): number {
  const len = value.length;
  if (len >= 56) {
    return createHash("sha256").update(value).digest()[0]!;
  }
  const W = SHA256_W;
  for (let i = 0; i < 16; i += 1) W[i] = 0;
  for (let i = 0; i < len; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 128) {
      return createHash("sha256").update(value).digest()[0]!;
    }
    W[i >> 2] |= code << (24 - ((i & 3) << 3));
  }
  W[len >> 2] |= 0x80 << (24 - ((len & 3) << 3));
  W[15] = len << 3;
  return compressSingleBlockFirstByte();
}

/** First two lowercase hex chars of SHA-256(utf8(value)). */
export function sha256PrefixHex(value: string): string {
  return HEX_BYTES[sha256FirstByte(value)]!;
}

/** First byte (0..255) of SHA-256(buf.subarray(start, end)). */
export function sha256FirstByteBuffer(buf: Buffer, start: number, end: number): number {
  const len = end - start;
  if (len >= 56) {
    return createHash("sha256").update(buf.subarray(start, end)).digest()[0]!;
  }
  const W = SHA256_W;
  for (let i = 0; i < 16; i += 1) W[i] = 0;
  for (let i = 0; i < len; i += 1) {
    W[i >> 2] |= buf[start + i]! << (24 - ((i & 3) << 3));
  }
  W[len >> 2] |= 0x80 << (24 - ((len & 3) << 3));
  W[15] = len << 3;
  return compressSingleBlockFirstByte();
}

export const ZERO_BI = BigInt(0);
export const ONE_BI = BigInt(1);
export const TEN_BI = BigInt(10);
export const NS_PER_MS_BI = BigInt(1_000_000);
export const RACY_STAT_WINDOW_NS = BigInt(100_000_000);

export type FileStatEntry = Readonly<{
  path: string;
  dev: bigint;
  ino: bigint;
  size: bigint;
  mtimeNs: bigint;
  ctimeNs: bigint;
  nonRacy: boolean;
}>;

/** Read regular-file stat metadata with nanosecond precision; fails closed on non-regular files. */
export function readFileStatEntry(path: string): FileStatEntry {
  const stat = lstatSync(path, { bigint: true });
  if (!stat.isFile()) throw new Error(`Artifact non regolare: ${path}`);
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

export function isSnapshotNonRacy(snapshot: readonly FileStatEntry[]): boolean {
  for (let i = 0; i < snapshot.length; i += 1) {
    if (!snapshot[i]!.nonRacy) return false;
  }
  return true;
}

export function captureStatSnapshot(paths: readonly string[]): readonly FileStatEntry[] {
  const result = new Array<FileStatEntry>(paths.length);
  for (let i = 0; i < paths.length; i += 1) {
    result[i] = readFileStatEntry(paths[i]!);
  }
  return result;
}

export function matchesStatSnapshot(snapshot: readonly FileStatEntry[]): boolean {
  try {
    for (let i = 0; i < snapshot.length; i += 1) {
      const entry = snapshot[i]!;
      const stat = lstatSync(entry.path, { bigint: true });
      if (
        !stat.isFile() ||
        stat.dev !== entry.dev ||
        stat.ino !== entry.ino ||
        stat.size !== entry.size ||
        stat.mtimeNs !== entry.mtimeNs ||
        stat.ctimeNs !== entry.ctimeNs
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function matchesFileStatEntry(entry: FileStatEntry): boolean {
  try {
    const stat = lstatSync(entry.path, { bigint: true });
    return (
      stat.isFile() &&
      stat.dev === entry.dev &&
      stat.ino === entry.ino &&
      stat.size === entry.size &&
      stat.mtimeNs === entry.mtimeNs &&
      stat.ctimeNs === entry.ctimeNs
    );
  } catch {
    return false;
  }
}

export function sameFileStat(left: FileStatEntry, right: FileStatEntry): boolean {
  return (
    left.dev === right.dev &&
    left.ino === right.ino &&
    left.size === right.size &&
    left.mtimeNs === right.mtimeNs &&
    left.ctimeNs === right.ctimeNs
  );
}

const frozenProfileMetaJsonSha = new WeakMap<object, string>();
const immutableProcurementProfiles = new WeakSet<object>();

export function registerFrozenProfileMetaJsonSha(meta: object, sha256Hex: string): void {
  frozenProfileMetaJsonSha.set(meta, sha256Hex);
}

export function getFrozenProfileMetaJsonSha(meta: unknown): string | undefined {
  return meta && typeof meta === "object" ? frozenProfileMetaJsonSha.get(meta) : undefined;
}

export function markImmutableProcurementProfile(profile: object): void {
  immutableProcurementProfiles.add(profile);
}

export function isImmutableProcurementProfile(profile: unknown): boolean {
  return Boolean(profile && typeof profile === "object" && immutableProcurementProfiles.has(profile));
}

export function isValidIpaCodeFast(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const len = value.length;
  if (len === 0 || len > 100) return false;
  const c0 = value.charCodeAt(0);
  if (!((c0 >= 48 && c0 <= 57) || (c0 >= 65 && c0 <= 90) || (c0 >= 97 && c0 <= 122))) return false;
  for (let i = 1; i < len; i += 1) {
    const c = value.charCodeAt(i);
    if (!((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 45)) {
      return false;
    }
  }
  return true;
}

export function isValidLocalOperatorRefFast(value: unknown): value is string {
  if (typeof value !== "string" || value.length !== 9) return false;
  if (value.charCodeAt(0) !== 111 || value.charCodeAt(1) !== 112 || value.charCodeAt(2) !== 45) return false;
  for (let i = 3; i < 9; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

export function isValidNationalOperatorRefFast(value: unknown): value is string {
  if (typeof value !== "string" || value.length !== 11) return false;
  if (value.charCodeAt(0) !== 111 || value.charCodeAt(1) !== 112 || value.charCodeAt(2) !== 45) return false;
  for (let i = 3; i < 11; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

export function isValidAuthorityRefFast(value: unknown): value is string {
  if (typeof value !== "string" || value.length !== 18) return false;
  if (
    value.charCodeAt(0) !== 97 || value.charCodeAt(1) !== 117 || value.charCodeAt(2) !== 116 ||
    value.charCodeAt(3) !== 104 || value.charCodeAt(4) !== 111 || value.charCodeAt(5) !== 114 ||
    value.charCodeAt(6) !== 105 || value.charCodeAt(7) !== 116 || value.charCodeAt(8) !== 121 ||
    value.charCodeAt(9) !== 45
  ) return false;
  for (let i = 10; i < 18; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

export function isValidSha256HexFast(value: unknown): value is string {
  if (typeof value !== "string" || value.length !== 64) return false;
  for (let i = 0; i < 64; i += 1) {
    const c = value.charCodeAt(i);
    if (!((c >= 48 && c <= 57) || (c >= 97 && c <= 102))) return false;
  }
  return true;
}

export function isValidPrefixHexFast(value: unknown): value is string {
  if (typeof value !== "string" || value.length !== 2) return false;
  const c0 = value.charCodeAt(0);
  const c1 = value.charCodeAt(1);
  return (
    ((c0 >= 48 && c0 <= 57) || (c0 >= 97 && c0 <= 102)) &&
    ((c1 >= 48 && c1 <= 57) || (c1 >= 97 && c1 <= 102))
  );
}

export function statFingerprintKey(snapshot: readonly FileStatEntry[]): string {
  let out = "";
  for (let i = 0; i < snapshot.length; i += 1) {
    const e = snapshot[i]!;
    if (i > 0) out += "\u001e";
    out += `${e.path}\u001f${e.dev}:${e.ino}:${e.size}:${e.mtimeNs}:${e.ctimeNs}`;
  }
  return out;
}

export function singleFileFingerprintKey(entry: FileStatEntry): string {
  return `${entry.dev}:${entry.ino}:${entry.size}:${entry.mtimeNs}:${entry.ctimeNs}`;
}

/** Strict ISO YYYY-MM-DD calendar check (including leap centuries and year 0000). */
export function isValidIsoDate(candidate: string): boolean {
  if (candidate.length !== 10) return false;
  if (candidate.charCodeAt(4) !== 45 || candidate.charCodeAt(7) !== 45) return false;
  const y0 = candidate.charCodeAt(0) - 48;
  const y1 = candidate.charCodeAt(1) - 48;
  const y2 = candidate.charCodeAt(2) - 48;
  const y3 = candidate.charCodeAt(3) - 48;
  const m0 = candidate.charCodeAt(5) - 48;
  const m1 = candidate.charCodeAt(6) - 48;
  const d0 = candidate.charCodeAt(8) - 48;
  const d1 = candidate.charCodeAt(9) - 48;
  if (
    (y0 | y1 | y2 | y3 | m0 | m1 | d0 | d1) < 0 ||
    y0 > 9 || y1 > 9 || y2 > 9 || y3 > 9 ||
    m0 > 9 || m1 > 9 || d0 > 9 || d1 > 9
  ) {
    return false;
  }
  const year = y0 * 1000 + y1 * 100 + y2 * 10 + y3;
  const month = m0 * 10 + m1;
  const day = d0 * 10 + d1;
  if (month < 1 || month > 12 || day < 1) return false;
  const days =
    month === 2
      ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28)
      : month === 4 || month === 6 || month === 9 || month === 11
        ? 30
        : 31;
  return day <= days;
}

/** Pure ASCII uppercase alphanumeric 10-char CIG (always equals NFKC().trim().toUpperCase()). */
export function isValidCigFast(value: unknown): value is string {
  if (typeof value !== "string" || value.length !== 10) return false;
  for (let i = 0; i < 10; i += 1) {
    const c = value.charCodeAt(i);
    if (!((c >= 48 && c <= 57) || (c >= 65 && c <= 90))) return false;
  }
  return true;
}

/** Pure ASCII digits with at least one non-zero digit (always equals NFKC().trim().toUpperCase()). */
export function isValidAwardIdFast(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0) return false;
  let hasNonZero = false;
  for (let i = 0; i < value.length; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
    if (c > 48) hasNonZero = true;
  }
  return hasNonZero;
}

/** Matches /^(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/ (exact canonical unsigned decimal). */
export function isCanonicalUnsignedDecimal(s: string): boolean {
  const len = s.length;
  if (len === 0) return false;
  const c0 = s.charCodeAt(0);
  if (c0 < 48 || c0 > 57) return false;
  let i = 1;
  if (c0 === 48) {
    if (len === 1) return true;
    if (s.charCodeAt(1) !== 46) return false;
  } else {
    while (i < len) {
      const c = s.charCodeAt(i);
      if (c === 46) break;
      if (c < 48 || c > 57) return false;
      i += 1;
    }
    if (i === len) return true;
  }
  // s[i] === '.'
  i += 1;
  if (i === len) return false;
  for (; i < len; i += 1) {
    const c = s.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return s.charCodeAt(len - 1) !== 48;
}

/** Matches canonical unsigned or strictly negative canonical decimal (rejects -0 and trailing zeros). */
export function isCanonicalSignedDecimal(s: string): boolean {
  if (s.length === 0) return false;
  if (s.charCodeAt(0) === 45) {
    if (s.length === 1 || (s.length === 2 && s.charCodeAt(1) === 48)) return false;
    return isCanonicalUnsignedDecimal(s.slice(1));
  }
  return isCanonicalUnsignedDecimal(s);
}

/** Matches /^(?:0|[1-9]\d*)(?:\.\d+)?$/ (valid non-negative decimal, canonical or non-canonical). */
export function isUnsignedDecimalSyntax(s: string): boolean {
  const len = s.length;
  if (len === 0) return false;
  const c0 = s.charCodeAt(0);
  if (c0 < 48 || c0 > 57) return false;
  let i = 1;
  if (c0 === 48) {
    if (len === 1) return true;
    if (s.charCodeAt(1) !== 46) return false;
  } else {
    while (i < len) {
      const c = s.charCodeAt(i);
      if (c === 46) break;
      if (c < 48 || c > 57) return false;
      i += 1;
    }
    if (i === len) return true;
  }
  i += 1;
  if (i === len) return false;
  for (; i < len; i += 1) {
    const c = s.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

export function isSignedDecimalSyntax(s: string): boolean {
  if (s.length === 0) return false;
  if (s.charCodeAt(0) === 45) return s.length > 1 && isUnsignedDecimalSyntax(s.slice(1));
  return isUnsignedDecimalSyntax(s);
}

const POW10_NUM = [1, 10, 100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000, 1_000_000_000] as const;
const POW10_BIG: bigint[] = [
  BigInt(1), BigInt(10), BigInt(100), BigInt(1_000), BigInt(10_000), BigInt(100_000), BigInt(1_000_000), BigInt(10_000_000),
  BigInt(100_000_000), BigInt(1_000_000_000), BigInt(10_000_000_000), BigInt(100_000_000_000), BigInt(1_000_000_000_000),
];

export function pow10BigInt(exp: number): bigint {
  if (exp < POW10_BIG.length) return POW10_BIG[exp]!;
  return TEN_BI ** BigInt(exp);
}

export function decimalScale(value: string): number {
  const dot = value.indexOf(".");
  return dot === -1 ? 0 : value.length - dot - 1;
}

/** Parse a canonical non-negative decimal string into BigInt scaled by 10^targetScale (targetScale >= value scale). */
export function parseDecimalToBigInt(value: string, targetScale: number): bigint {
  const len = value.length;
  const dot = value.indexOf(".");
  if (dot === -1) {
    if (len <= 15) {
      let acc = 0;
      for (let i = 0; i < len; i += 1) acc = acc * 10 + (value.charCodeAt(i) - 48);
      return targetScale === 0 ? BigInt(acc) : BigInt(acc) * pow10BigInt(targetScale);
    }
    return targetScale === 0 ? BigInt(value) : BigInt(value) * pow10BigInt(targetScale);
  }
  const fracLen = len - dot - 1;
  if (len - 1 <= 15) {
    let acc = 0;
    for (let i = 0; i < dot; i += 1) acc = acc * 10 + (value.charCodeAt(i) - 48);
    for (let i = dot + 1; i < len; i += 1) acc = acc * 10 + (value.charCodeAt(i) - 48);
    const diff = targetScale - fracLen;
    return diff === 0 ? BigInt(acc) : BigInt(acc) * pow10BigInt(diff);
  }
  const digits = value.slice(0, dot) + value.slice(dot + 1);
  const base = BigInt(digits);
  return targetScale === fracLen ? base : base * pow10BigInt(targetScale - fracLen);
}

/** Parse a canonical non-negative decimal string into exact safe integer scaled by 10^targetScale (caller ensures safe range). */
export function parseDecimalToSafeInt(value: string, targetScale: number): number {
  const dot = value.indexOf(".");
  let acc = 0;
  if (dot === -1) {
    for (let i = 0; i < value.length; i += 1) acc = acc * 10 + (value.charCodeAt(i) - 48);
    return targetScale === 0 ? acc : acc * POW10_NUM[targetScale]!;
  }
  for (let i = 0; i < dot; i += 1) acc = acc * 10 + (value.charCodeAt(i) - 48);
  const len = value.length;
  for (let i = dot + 1; i < len; i += 1) acc = acc * 10 + (value.charCodeAt(i) - 48);
  const diff = targetScale - (len - dot - 1);
  return diff === 0 ? acc : acc * POW10_NUM[diff]!;
}

/** Format a non-negative scaled BigInt into canonical decimal string (no trailing zeros). */
export function formatScaledBigInt(total: bigint, scale: number): string {
  if (total === ZERO_BI) return "0";
  if (scale === 0) return total.toString();
  const s = total.toString();
  let whole: string;
  let frac: string;
  if (s.length <= scale) {
    whole = "0";
    frac = "0".repeat(scale - s.length) + s;
  } else {
    const split = s.length - scale;
    whole = s.slice(0, split);
    frac = s.slice(split);
  }
  let end = frac.length;
  while (end > 0 && frac.charCodeAt(end - 1) === 48) end -= 1;
  return end === 0 ? whole : `${whole}.${frac.slice(0, end)}`;
}

/** Format a non-negative scaled safe integer into canonical decimal string (no trailing zeros). */
export function formatScaledSafeInt(total: number, scale: number): string {
  if (total === 0) return "0";
  if (scale === 0) return String(total);
  const s = String(total);
  let whole: string;
  let frac: string;
  if (s.length <= scale) {
    whole = "0";
    frac = "0".repeat(scale - s.length) + s;
  } else {
    const split = s.length - scale;
    whole = s.slice(0, split);
    frac = s.slice(split);
  }
  let end = frac.length;
  while (end > 0 && frac.charCodeAt(end - 1) === 48) end -= 1;
  return end === 0 ? whole : `${whole}.${frac.slice(0, end)}`;
}

/** Zero-allocation comparison of two canonical decimal strings (including negative). */
export function compareCanonicalDecimals(left: string, right: string): number {
  if (left === right) return 0;
  if (right === "0") return left.charCodeAt(0) === 45 ? -1 : 1;
  if (left === "0") return right.charCodeAt(0) === 45 ? 1 : -1;
  const leftNeg = left.charCodeAt(0) === 45;
  const rightNeg = right.charCodeAt(0) === 45;
  if (leftNeg !== rightNeg) return leftNeg ? -1 : 1;
  const lStart = leftNeg ? 1 : 0;
  const rStart = rightNeg ? 1 : 0;
  const lDot = left.indexOf(".", lStart);
  const rDot = right.indexOf(".", rStart);
  const lWholeEnd = lDot === -1 ? left.length : lDot;
  const rWholeEnd = rDot === -1 ? right.length : rDot;
  const lWholeLen = lWholeEnd - lStart;
  const rWholeLen = rWholeEnd - rStart;
  let result = 0;
  if (lWholeLen !== rWholeLen) {
    result = lWholeLen < rWholeLen ? -1 : 1;
  } else {
    for (let i = 0; i < lWholeLen; i += 1) {
      const lc = left.charCodeAt(lStart + i);
      const rc = right.charCodeAt(rStart + i);
      if (lc !== rc) {
        result = lc < rc ? -1 : 1;
        break;
      }
    }
    if (result === 0) {
      const lFracStart = lDot === -1 ? left.length : lDot + 1;
      const rFracStart = rDot === -1 ? right.length : rDot + 1;
      const lFracLen = left.length - lFracStart;
      const rFracLen = right.length - rFracStart;
      const maxFrac = lFracLen > rFracLen ? lFracLen : rFracLen;
      for (let i = 0; i < maxFrac; i += 1) {
        const lc = i < lFracLen ? left.charCodeAt(lFracStart + i) : 48;
        const rc = i < rFracLen ? right.charCodeAt(rFracStart + i) : 48;
        if (lc !== rc) {
          result = lc < rc ? -1 : 1;
          break;
        }
      }
    }
  }
  return result === 0 ? 0 : leftNeg ? -result : result;
}

/** Deep-freeze an object graph (used once on immutable validated metadata). */
export function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    if (!Object.isFrozen(value)) Object.freeze(value);
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) deepFreeze(value[i]);
    } else {
      for (const key in value) {
        if (Object.hasOwn(value, key)) deepFreeze((value as Record<string, unknown>)[key]);
      }
    }
  }
  return value;
}

// Strict RFC 8259 byte-level JSONL scanner for operator-history shards.
// Validates every sibling line's full JSON syntax (throwing SyntaxError on any invalid token),
// extracts top-level "ref" string, verifies SHA-256 bucket membership and uniqueness,
// and packs (byteStart, byteLen) into a single safe integer without allocating sibling JS objects.
export const HISTORY_OFFSET_STRIDE = 67_108_864; // 2^26 >= maxOutputLength (64 MiB)

const JSON_STR_SAFE = new Uint8Array(256);
for (let c = 0x20; c < 256; c += 1) {
  if (c !== 0x22 && c !== 0x5c) JSON_STR_SAFE[c] = 1;
}
const HEX_DIGIT = new Uint8Array(256);
for (let c = 0x30; c <= 0x39; c += 1) HEX_DIGIT[c] = 1;
for (let c = 0x41; c <= 0x46; c += 1) HEX_DIGIT[c] = 1;
for (let c = 0x61; c <= 0x66; c += 1) HEX_DIGIT[c] = 1;
const JSON_STACK = new Uint8Array(64);

function validateJsonStringBytes(buf: Buffer, i: number, lineEnd: number): number {
  // Assumes buf[i - 1] === '"'
  const safe = JSON_STR_SAFE;
  while (i < lineEnd && safe[buf[i]!]!) i += 1;
  if (i < lineEnd && buf[i] === 0x22) return i + 1;
  while (i < lineEnd) {
    const c = buf[i]!;
    if (c === 0x22) return i + 1;
    if (c === 0x5c) {
      i += 1;
      if (i >= lineEnd) throw new SyntaxError("Unterminated escape in JSON string");
      const e = buf[i]!;
      if (e === 0x75) {
        if (
          i + 4 >= lineEnd ||
          !HEX_DIGIT[buf[i + 1]!] ||
          !HEX_DIGIT[buf[i + 2]!] ||
          !HEX_DIGIT[buf[i + 3]!] ||
          !HEX_DIGIT[buf[i + 4]!]
        ) {
          throw new SyntaxError("Invalid unicode escape in JSON string");
        }
        i += 4;
      } else if (
        e !== 0x22 && e !== 0x5c && e !== 0x2f &&
        e !== 0x62 && e !== 0x66 && e !== 0x6e && e !== 0x72 && e !== 0x74
      ) {
        throw new SyntaxError("Invalid escape character in JSON string");
      }
    } else if (c < 0x20) {
      throw new SyntaxError("Unescaped control character in JSON string");
    }
    i += 1;
  }
  throw new SyntaxError("Unterminated JSON string");
}

/**
 * Scan every non-empty JSONL line in `buf`:
 * - Enforces full RFC 8259 JSON syntax (throws SyntaxError on any malformed sibling).
 * - Requires top-level JSON object with string `ref` whose SHA-256 first byte === `expectedBucketByte`.
 * - Rejects duplicate `ref` values with `identityErrorMessage`.
 * - Returns `Map<string, number>` mapping `ref -> byteStart * HISTORY_OFFSET_STRIDE + byteLen`.
 */
export function scanHistoryShardBuffer(
  buf: Buffer,
  expectedBucketByte: number,
  identityErrorMessage: string,
): Map<string, number> {
  const len = buf.length;
  const offsets = new Map<string, number>();
  let pos = 0;

  while (pos < len) {
    let lineEnd = buf.indexOf(0x0a, pos);
    if (lineEnd === -1) lineEnd = len;
    if (lineEnd > pos) {
      let i = pos;
      if (buf[i]! <= 0x20) {
        while (i < lineEnd && (buf[i] === 0x20 || buf[i] === 0x09 || buf[i] === 0x0d)) i += 1;
      }
      if (i >= lineEnd) {
        // Whitespace-only non-empty line is invalid JSON
        throw new SyntaxError("Unexpected end of JSON input");
      }

      let useFallback = false;
      let refStart = -1;
      let refEnd = -1;
      let refCount = 0;

      if (buf[i] !== 0x7b) {
        useFallback = true;
      } else {
        i += 1;
        let depth = 0;
        JSON_STACK[0] = 1;
        // 0: obj start (key or }), 1: value, 2: after value (, or close), 3: obj after comma (key only), 4: arr start (value or ])
        let expect = 0;

        while (true) {
          if (i >= lineEnd) throw new SyntaxError("Unexpected end of JSON input");
          let ch = buf[i]!;
          if (ch <= 0x20) {
            while (i < lineEnd && (buf[i] === 0x20 || buf[i] === 0x09 || buf[i] === 0x0d)) i += 1;
            if (i >= lineEnd) throw new SyntaxError("Unexpected end of JSON input");
            ch = buf[i]!;
          }

          if (expect === 2) {
            if (ch === 0x2c) {
              i += 1;
              expect = JSON_STACK[depth] === 1 ? 3 : 1;
              continue;
            }
            if (ch === (JSON_STACK[depth] === 1 ? 0x7d : 0x5d)) {
              i += 1;
              if (depth === 0) break;
              depth -= 1;
              expect = 2;
              continue;
            }
            throw new SyntaxError("Expected ',' or closing delimiter");
          }

          if (expect === 0 || expect === 3) {
            if (ch === 0x7d) {
              if (expect === 3) throw new SyntaxError("Trailing comma in JSON object");
              i += 1;
              if (depth === 0) break;
              depth -= 1;
              expect = 2;
              continue;
            }
            if (ch !== 0x22) throw new SyntaxError("Expected string property name");
            const keyStart = i + 1;
            let k = keyStart;
            while (k < lineEnd && JSON_STR_SAFE[buf[k]!]!) k += 1;
            let hasEsc = false;
            if (k < lineEnd && buf[k] === 0x22) {
              i = k + 1;
            } else {
              hasEsc = true;
              i = validateJsonStringBytes(buf, k, lineEnd);
            }
            const isTopRef =
              depth === 0 &&
              !hasEsc &&
              i - 1 - keyStart === 3 &&
              buf[keyStart] === 0x72 &&
              buf[keyStart + 1] === 0x65 &&
              buf[keyStart + 2] === 0x66;
            if (depth === 0 && hasEsc) {
              // Escaped top-level key could spell "ref"; validate cleanly via JSON.parse fallback.
              useFallback = true;
              break;
            }
            if (i < lineEnd && buf[i]! <= 0x20) {
              while (i < lineEnd && (buf[i] === 0x20 || buf[i] === 0x09 || buf[i] === 0x0d)) i += 1;
            }
            if (i >= lineEnd || buf[i] !== 0x3a) throw new SyntaxError("Expected ':' after property name");
            i += 1;
            if (isTopRef) {
              refCount += 1;
              if (refCount > 1) {
                useFallback = true;
                break;
              }
              if (i < lineEnd && buf[i]! <= 0x20) {
                while (i < lineEnd && (buf[i] === 0x20 || buf[i] === 0x09 || buf[i] === 0x0d)) i += 1;
              }
              if (i < lineEnd && buf[i] === 0x22) {
                const rs = i + 1;
                let r = rs;
                let asciiOnly = true;
                while (r < lineEnd) {
                  const rb = buf[r]!;
                  if (rb === 0x22) break;
                  if (!JSON_STR_SAFE[rb] || rb >= 0x80) {
                    asciiOnly = false;
                    break;
                  }
                  r += 1;
                }
                if (asciiOnly && r < lineEnd && buf[r] === 0x22) {
                  refStart = rs;
                  refEnd = r;
                  i = r + 1;
                  expect = 2;
                  continue;
                }
                useFallback = true;
                break;
              }
              // Non-string ref value: continue scanning syntax so SyntaxError still wins if malformed,
              // then identity check below rejects missing ref.
            }
            expect = 1;
            continue;
          }

          // expect === 1 or 4 (value)
          if (expect === 4 && ch === 0x5d) {
            i += 1;
            if (depth === 0) break;
            depth -= 1;
            expect = 2;
            continue;
          }
          if (ch === 0x22) {
            i += 1;
            while (i < lineEnd && JSON_STR_SAFE[buf[i]!]!) i += 1;
            if (i < lineEnd && buf[i] === 0x22) {
              i += 1;
            } else {
              i = validateJsonStringBytes(buf, i, lineEnd);
            }
            expect = 2;
          } else if ((ch >= 0x30 && ch <= 0x39) || ch === 0x2d) {
            if (ch === 0x2d) {
              i += 1;
              if (i >= lineEnd) throw new SyntaxError("Unexpected end of JSON number");
            }
            const d0 = buf[i]!;
            if (d0 === 0x30) {
              i += 1;
            } else if (d0 >= 0x31 && d0 <= 0x39) {
              i += 1;
              while (i < lineEnd && buf[i]! >= 0x30 && buf[i]! <= 0x39) i += 1;
            } else {
              throw new SyntaxError("Invalid JSON number");
            }
            if (i < lineEnd && buf[i] === 0x2e) {
              i += 1;
              if (i >= lineEnd || buf[i]! < 0x30 || buf[i]! > 0x39) throw new SyntaxError("Invalid JSON fraction");
              while (i < lineEnd && buf[i]! >= 0x30 && buf[i]! <= 0x39) i += 1;
            }
            if (i < lineEnd && (buf[i] === 0x65 || buf[i] === 0x45)) {
              i += 1;
              if (i < lineEnd && (buf[i] === 0x2b || buf[i] === 0x2d)) i += 1;
              if (i >= lineEnd || buf[i]! < 0x30 || buf[i]! > 0x39) throw new SyntaxError("Invalid JSON exponent");
              while (i < lineEnd && buf[i]! >= 0x30 && buf[i]! <= 0x39) i += 1;
            }
            expect = 2;
          } else if (ch === 0x5b) {
            i += 1;
            depth += 1;
            if (depth >= 64) {
              useFallback = true;
              break;
            }
            JSON_STACK[depth] = 2;
            expect = 4;
          } else if (ch === 0x7b) {
            i += 1;
            depth += 1;
            if (depth >= 64) {
              useFallback = true;
              break;
            }
            JSON_STACK[depth] = 1;
            expect = 0;
          } else if (ch === 0x6e) {
            if (i + 3 >= lineEnd || buf[i + 1] !== 0x75 || buf[i + 2] !== 0x6c || buf[i + 3] !== 0x6c) {
              throw new SyntaxError("Invalid JSON literal");
            }
            i += 4;
            expect = 2;
          } else if (ch === 0x74) {
            if (i + 3 >= lineEnd || buf[i + 1] !== 0x72 || buf[i + 2] !== 0x75 || buf[i + 3] !== 0x65) {
              throw new SyntaxError("Invalid JSON literal");
            }
            i += 4;
            expect = 2;
          } else if (ch === 0x66) {
            if (
              i + 4 >= lineEnd ||
              buf[i + 1] !== 0x61 ||
              buf[i + 2] !== 0x6c ||
              buf[i + 3] !== 0x73 ||
              buf[i + 4] !== 0x65
            ) {
              throw new SyntaxError("Invalid JSON literal");
            }
            i += 5;
            expect = 2;
          } else {
            throw new SyntaxError("Unexpected token in JSON");
          }
        }

        if (!useFallback) {
          if (i < lineEnd && buf[i]! <= 0x20) {
            while (i < lineEnd && (buf[i] === 0x20 || buf[i] === 0x09 || buf[i] === 0x0d)) i += 1;
          }
          if (i !== lineEnd) throw new SyntaxError("Unexpected trailing token in JSON");
        }
      }

      if (useFallback) {
        const candidate: unknown = JSON.parse(buf.toString("utf8", pos, lineEnd));
        const ref = candidate && typeof candidate === "object" && !Array.isArray(candidate)
          ? (candidate as Record<string, unknown>).ref
          : undefined;
        if (typeof ref !== "string" || sha256FirstByte(ref) !== expectedBucketByte || offsets.has(ref)) {
          throw new Error(identityErrorMessage);
        }
        offsets.set(ref, pos * HISTORY_OFFSET_STRIDE + (lineEnd - pos));
      } else {
        if (refStart < 0 || sha256FirstByteBuffer(buf, refStart, refEnd) !== expectedBucketByte) {
          throw new Error(identityErrorMessage);
        }
        const ref = buf.toString("utf8", refStart, refEnd);
        if (offsets.has(ref)) {
          throw new Error(identityErrorMessage);
        }
        offsets.set(ref, pos * HISTORY_OFFSET_STRIDE + (lineEnd - pos));
      }
    }
    pos = lineEnd + 1;
  }

  return offsets;
}
