import { gunzipSync } from "node:zlib";

export const TRIGRAM_SPACE = 36 * 36 * 36; // 46,656

/** Maps ASCII 0-9 -> 0..9, A-Z -> 10..35, everything else -> 255. */
export const ALNUM_MAP = new Uint8Array(256);
ALNUM_MAP.fill(255);
for (let i = 0; i < 10; i += 1) ALNUM_MAP[48 + i] = i;
for (let i = 0; i < 26; i += 1) ALNUM_MAP[65 + i] = 10 + i;

export const IT_COLLATOR = new Intl.Collator("it");

/**
 * Decompress a gzip buffer using the RFC 1952 ISIZE trailer as a single-chunk
 * allocation hint to avoid intermediate chunk lists and duplicate Buffer.concat copies.
 */
export function gunzipFast(compressed: Buffer, maxOutputLength: number): Buffer {
  let chunkSize = 262_144;
  if (compressed.length >= 18) {
    const isize = compressed.readUInt32LE(compressed.length - 4);
    const maxHint = Math.min(maxOutputLength, 128 * 1024 * 1024);
    if (isize >= 16_384 && isize <= maxHint) {
      chunkSize = Math.min(isize + 1024, maxHint);
    }
  }
  return gunzipSync(compressed, { chunkSize, maxOutputLength });
}

export function isSha256Hex(value: string): boolean {
  if (value.length !== 64) return false;
  for (let i = 0; i < 64; i += 1) {
    const c = value.charCodeAt(i);
    if (!((c >= 48 && c <= 57) || (c >= 97 && c <= 102))) return false;
  }
  return true;
}

export function isOperatorRefStr(value: string): boolean {
  if (value.length !== 11) return false;
  if (value.charCodeAt(0) !== 111 || value.charCodeAt(1) !== 112 || value.charCodeAt(2) !== 45) return false;
  for (let i = 3; i < 11; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

export function isDeviceRefStr(value: string): boolean {
  if (value.length !== 23) return false;
  if (value.charCodeAt(0) !== 100 || value.charCodeAt(1) !== 109 || value.charCodeAt(2) !== 45) return false;
  for (let i = 3; i < 23; i += 1) {
    const c = value.charCodeAt(i);
    if (!((c >= 48 && c <= 57) || (c >= 97 && c <= 102))) return false;
  }
  return true;
}

export function isDigitsStr(value: string): boolean {
  const n = value.length;
  if (n === 0) return false;
  for (let i = 0; i < n; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

/** Exact byte check for /^(?:0|[1-9]\d*)(?:\.\d+)?$/. */
export function isUnsignedDecimalBytes(buf: Uint8Array, start: number, end: number): boolean {
  if (start >= end) return false;
  let p = start;
  const first = buf[p];
  if (first === 48) {
    p += 1;
    if (p === end) return true;
    if (buf[p] !== 46) return false;
  } else if (first >= 49 && first <= 57) {
    p += 1;
    while (p < end && buf[p] >= 48 && buf[p] <= 57) p += 1;
    if (p === end) return true;
    if (buf[p] !== 46) return false;
  } else {
    return false;
  }
  p += 1; // skip '.'
  if (p >= end) return false;
  while (p < end) {
    const c = buf[p];
    if (c < 48 || c > 57) return false;
    p += 1;
  }
  return true;
}

/** Exact string check for /^(?:0|[1-9]\d*)(?:\.\d+)?$/. */
export function isUnsignedDecimalStr(value: string): boolean {
  const n = value.length;
  if (n === 0) return false;
  let p = 0;
  const first = value.charCodeAt(0);
  if (first === 48) {
    p = 1;
    if (p === n) return true;
    if (value.charCodeAt(p) !== 46) return false;
  } else if (first >= 49 && first <= 57) {
    p = 1;
    while (p < n) {
      const c = value.charCodeAt(p);
      if (c < 48 || c > 57) break;
      p += 1;
    }
    if (p === n) return true;
    if (value.charCodeAt(p) !== 46) return false;
  } else {
    return false;
  }
  p += 1;
  if (p >= n) return false;
  while (p < n) {
    const c = value.charCodeAt(p);
    if (c < 48 || c > 57) return false;
    p += 1;
  }
  return true;
}

/** Exact string check for /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/. */
export function isSignedDecimalStr(value: string): boolean {
  if (value.length === 0) return false;
  if (value.charCodeAt(0) === 45) return isUnsignedDecimalStr(value.slice(1));
  return isUnsignedDecimalStr(value);
}

/** Exact byte check for /^-?(?:0|[1-9]\d*)\.\d{2}$/. */
export function isMoneyBytes(buf: Uint8Array, start: number, end: number): boolean {
  if (end - start < 4) return false;
  let p = start;
  if (buf[p] === 45) p += 1;
  if (p + 4 > end) return false;
  if (buf[end - 3] !== 46) return false;
  const d1 = buf[end - 2];
  const d2 = buf[end - 1];
  if (d1 < 48 || d1 > 57 || d2 < 48 || d2 > 57) return false;
  const intEnd = end - 3;
  const first = buf[p];
  if (first === 48) return p + 1 === intEnd;
  if (first < 49 || first > 57) return false;
  for (let i = p + 1; i < intEnd; i += 1) {
    const c = buf[i];
    if (c < 48 || c > 57) return false;
  }
  return true;
}

/** Exact string check for /^-?(?:0|[1-9]\d*)\.\d{2}$/. */
export function isMoneyStr(value: string): boolean {
  const n = value.length;
  if (n < 4) return false;
  let p = 0;
  if (value.charCodeAt(0) === 45) p = 1;
  if (p + 4 > n) return false;
  if (value.charCodeAt(n - 3) !== 46) return false;
  const d1 = value.charCodeAt(n - 2);
  const d2 = value.charCodeAt(n - 1);
  if (d1 < 48 || d1 > 57 || d2 < 48 || d2 > 57) return false;
  const intEnd = n - 3;
  const first = value.charCodeAt(p);
  if (first === 48) return p + 1 === intEnd;
  if (first < 49 || first > 57) return false;
  for (let i = p + 1; i < intEnd; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

/** Exact string check for /^[A-Z0-9]{10}$/. */
export function isCigStr(value: string): boolean {
  if (value.length !== 10) return false;
  for (let i = 0; i < 10; i += 1) {
    const c = value.charCodeAt(i);
    if (!((c >= 48 && c <= 57) || (c >= 65 && c <= 90))) return false;
  }
  return true;
}

/** Exact string check for /^\d{4}-\d{2}-\d{2}$/. */
export function isIsoDateStr(value: string): boolean {
  if (value.length !== 10) return false;
  if (value.charCodeAt(4) !== 45 || value.charCodeAt(7) !== 45) return false;
  for (let i = 0; i < 10; i += 1) {
    if (i === 4 || i === 7) continue;
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

/** Match an ASCII literal directly against a byte buffer at offset p. */
export function matchLiteral(buf: Uint8Array, p: number, lit: string): boolean {
  const n = lit.length;
  if (p + n > buf.length) return false;
  for (let i = 0; i < n; i += 1) {
    if (buf[p + i] !== lit.charCodeAt(i)) return false;
  }
  return true;
}

/**
 * Checks whether ASCII needle occurs in haystack[start..end).
 * Returns 0 if prefix match, 1 if non-prefix substring match, -1 if no match.
 */
export function matchAsciiSubstr(
  haystack: Uint8Array,
  start: number,
  end: number,
  needle: Uint8Array,
): number {
  const nLen = needle.length;
  const hLen = end - start;
  if (hLen < nLen) return -1;
  const n0 = needle[0];
  const last = nLen - 1;
  const nLast = needle[last];
  // Check prefix position first
  if (haystack[start] === n0 && haystack[start + last] === nLast) {
    let ok = true;
    for (let j = 1; j < last; j += 1) {
      if (haystack[start + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return 0;
  }
  const limit = end - nLen;
  for (let i = start + 1; i <= limit; i += 1) {
    if (haystack[i] === n0 && haystack[i + last] === nLast) {
      let ok = true;
      for (let j = 1; j < last; j += 1) {
        if (haystack[i + j] !== needle[j]) {
          ok = false;
          break;
        }
      }
      if (ok) return 1;
    }
  }
  return -1;
}

/** Encode an ASCII string into a Uint8Array. */
export function asciiToBytes(value: string): Uint8Array {
  const n = value.length;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) out[i] = value.charCodeAt(i);
  return out;
}

/**
 * Pick the rarest trigram (and a best non-overlapping / distant second trigram)
 * from an ASCII [0-9A-Z] query of length >= 3.
 */
export function selectQueryTrigrams(
  qBytes: Uint8Array,
  csrOff: Uint32Array,
): {
  zero: boolean;
  minTri: number;
  minCount: number;
  secondTri: number;
  secondCount: number;
} {
  const n = qBytes.length;
  let minTri = -1;
  let minCount = 0x7fffffff;
  let minPos = 0;

  let c0 = ALNUM_MAP[qBytes[0]];
  let c1 = ALNUM_MAP[qBytes[1]];
  let c2 = ALNUM_MAP[qBytes[2]];
  const tris = new Int32Array(n - 2);
  const counts = new Uint32Array(n - 2);

  for (let i = 0; i < n - 2; i += 1) {
    if (i > 0) {
      c0 = c1;
      c1 = c2;
      c2 = ALNUM_MAP[qBytes[i + 2]];
    }
    const tri = (c0 * 36 + c1) * 36 + c2;
    const cnt = csrOff[tri + 1] - csrOff[tri];
    tris[i] = tri;
    counts[i] = cnt;
    if (cnt === 0) {
      return { zero: true, minTri: tri, minCount: 0, secondTri: -1, secondCount: 0 };
    }
    if (cnt < minCount) {
      minCount = cnt;
      minTri = tri;
      minPos = i;
    }
  }

  let secondTri = -1;
  let secondCount = 0x7fffffff;
  // Prefer a non-overlapping trigram (distance >= 3) for maximum selectivity.
  for (let i = 0; i < n - 2; i += 1) {
    if (Math.abs(i - minPos) < 3) continue;
    const tri = tris[i];
    if (tri === minTri) continue;
    const cnt = counts[i];
    if (cnt < secondCount) {
      secondCount = cnt;
      secondTri = tri;
    }
  }
  if (secondTri === -1) {
    for (let i = 0; i < n - 2; i += 1) {
      if (i === minPos) continue;
      const tri = tris[i];
      if (tri === minTri) continue;
      const cnt = counts[i];
      if (cnt < secondCount) {
        secondCount = cnt;
        secondTri = tri;
      }
    }
  }

  return { zero: false, minTri, minCount, secondTri, secondCount };
}

/**
 * Intersect two strictly ascending 24-bit packed posting lists into a reusable
 * or fresh Uint32Array. Uses galloping binary search when list B is much larger than A.
 */
export function intersectPacked24(
  postings: Uint8Array,
  aStartIdx: number,
  aEndIdx: number,
  bStartIdx: number,
  bEndIdx: number,
): Uint32Array {
  const aLen = aEndIdx - aStartIdx;
  const bLen = bEndIdx - bStartIdx;
  if (aLen === 0 || bLen === 0) return new Uint32Array(0);
  // Ensure A is the shorter list
  if (aLen > bLen) {
    return intersectPacked24(postings, bStartIdx, bEndIdx, aStartIdx, aEndIdx);
  }
  const out = new Uint32Array(aLen);
  let outLen = 0;

  if (bLen > aLen * 6) {
    // Galloping search from A into B
    let bIdx = bStartIdx;
    for (let aIdx = aStartIdx; aIdx < aEndIdx && bIdx < bEndIdx; aIdx += 1) {
      const ao = aIdx * 3;
      const target = postings[ao] | (postings[ao + 1] << 8) | (postings[ao + 2] << 16);
      let bo = bIdx * 3;
      let bv = postings[bo] | (postings[bo + 1] << 8) | (postings[bo + 2] << 16);
      if (bv === target) {
        out[outLen++] = target;
        bIdx += 1;
        continue;
      }
      if (bv > target) continue;
      // Exponential gallop
      let step = 1;
      let hi = bIdx + step;
      while (hi < bEndIdx) {
        const ho = hi * 3;
        const hv = postings[ho] | (postings[ho + 1] << 8) | (postings[ho + 2] << 16);
        if (hv >= target) break;
        bIdx = hi;
        step <<= 1;
        hi = bIdx + step;
      }
      let lo = bIdx + 1;
      if (hi > bEndIdx) hi = bEndIdx;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        const mo = mid * 3;
        const mv = postings[mo] | (postings[mo + 1] << 8) | (postings[mo + 2] << 16);
        if (mv < target) lo = mid + 1;
        else hi = mid;
      }
      bIdx = lo;
      if (bIdx < bEndIdx) {
        bo = bIdx * 3;
        bv = postings[bo] | (postings[bo + 1] << 8) | (postings[bo + 2] << 16);
        if (bv === target) {
          out[outLen++] = target;
          bIdx += 1;
        }
      }
    }
    return out.subarray(0, outLen);
  }

  // Standard two-pointer merge
  let ao = aStartIdx * 3;
  const aEndO = aEndIdx * 3;
  let bo = bStartIdx * 3;
  const bEndO = bEndIdx * 3;
  let av = postings[ao] | (postings[ao + 1] << 8) | (postings[ao + 2] << 16);
  let bv = postings[bo] | (postings[bo + 1] << 8) | (postings[bo + 2] << 16);
  while (true) {
    if (av === bv) {
      out[outLen++] = av;
      ao += 3;
      bo += 3;
      if (ao >= aEndO || bo >= bEndO) break;
      av = postings[ao] | (postings[ao + 1] << 8) | (postings[ao + 2] << 16);
      bv = postings[bo] | (postings[bo + 1] << 8) | (postings[bo + 2] << 16);
    } else if (av < bv) {
      ao += 3;
      if (ao >= aEndO) break;
      av = postings[ao] | (postings[ao + 1] << 8) | (postings[ao + 2] << 16);
    } else {
      bo += 3;
      if (bo >= bEndO) break;
      bv = postings[bo] | (postings[bo + 1] << 8) | (postings[bo + 2] << 16);
    }
  }
  return out.subarray(0, outLen);
}

/** Grow a Uint8Array to at least minCap bytes. */
export function growUint8(buf: Uint8Array, minCap: number): Uint8Array<ArrayBuffer> {
  let cap = buf.length || 1024;
  while (cap < minCap) cap = Math.ceil(cap * 1.5);
  const next = new Uint8Array(cap);
  next.set(buf);
  return next;
}

/** Grow a Uint32Array to at least minCap elements. */
export function growUint32(buf: Uint32Array, minCap: number): Uint32Array<ArrayBuffer> {
  let cap = buf.length || 256;
  while (cap < minCap) cap = Math.ceil(cap * 1.5);
  const next = new Uint32Array(cap);
  next.set(buf);
  return next;
}
