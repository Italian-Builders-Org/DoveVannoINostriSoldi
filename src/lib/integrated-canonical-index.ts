/**
 * Pure, fail-closed canonical JSON verification, single-pass streaming chunk
 * validation, and general-purpose vocabulary-trigram inverted indexing for the
 * integrated corpus.
 */

const MAX_SCAN_DEPTH = 64;

const HEX_VAL = new Int8Array(128).fill(-1);
for (let c = 0x30; c <= 0x39; c += 1) HEX_VAL[c] = c - 0x30;
for (let c = 0x61; c <= 0x66; c += 1) HEX_VAL[c] = c - 0x61 + 10;

// 1 = safe literal ASCII JSON string char (0x20..0x7f except '"' 0x22, '\' 0x5c, ':' 0x3a).
// ':' is marked 2 so URL-scheme detection only triggers on ':' without an extra branch per char!
const STR_CHAR_CLASS = new Uint8Array(128);
for (let c = 0x20; c <= 0x7f; c += 1) STR_CHAR_CLASS[c] = 1;
STR_CHAR_CLASS[0x22] = 0; // "
STR_CHAR_CLASS[0x5c] = 0; // \
STR_CHAR_CLASS[0x3a] = 2; // :

function hexDigitValue(code: number): number {
  return code < 128 ? HEX_VAL[code]! : -1;
}

/** True iff `key` is an ECMAScript canonical array index ("0" .. "4294967294"). */
export function isArrayIndexSlice(s: string, start: number, end: number): boolean {
  const len = end - start;
  if (len === 0 || len > 10) return false;
  const first = s.charCodeAt(start);
  if (first === 0x30) return len === 1;
  if (first < 0x31 || first > 0x39) return false;
  let value = first - 0x30;
  for (let i = start + 1; i < end; i += 1) {
    const code = s.charCodeAt(i);
    if (code < 0x30 || code > 0x39) return false;
    value = value * 10 + (code - 0x30);
  }
  return value <= 0xfffffffe;
}

export function isArrayIndexKey(key: string): boolean {
  return isArrayIndexSlice(key, 0, key.length);
}

/**
 * Check whether `value` is already in canonical JSON key order (so `JSON.stringify(value)`
 * produces the exact same output as `JSON.stringify(canonicalize(value))`).
 */
function isAlreadyCanonicalValue(value: unknown, depth: number): boolean {
  if (depth > MAX_SCAN_DEPTH) return false;
  if (value === null || typeof value !== "object") return true;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      if (!isAlreadyCanonicalValue(value[i], depth + 1)) return false;
    }
    return true;
  }
  if (typeof (value as { toJSON?: unknown }).toJSON === "function") return false;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj);
  let prev = "";
  let hasPrev = false;
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i]!;
    if (isArrayIndexKey(key)) return false;
    if (hasPrev && prev >= key) return false;
    prev = key;
    hasPrev = true;
    const child = obj[key];
    if (child !== null && typeof child === "object" && !isAlreadyCanonicalValue(child, depth + 1)) {
      return false;
    }
  }
  return true;
}

function canonicalizeSlow(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeSlow);
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj);
    keys.sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
    const out: Record<string, unknown> = Object.create(null);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i]!;
      out[key] = canonicalizeSlow(obj[key]);
    }
    return out;
  }
  return value;
}

/** Exact byte-for-byte equivalent of `JSON.stringify(canonicalize(value))`, avoiding allocations when already sorted. */
export function canonicalJsonFast(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (isAlreadyCanonicalValue(value, 0)) return JSON.stringify(value);
  return JSON.stringify(canonicalizeSlow(value));
}

/**
 * Scan a canonical JSON string starting at opening `"` at `pos`.
 * Returns:
 *   >= 0: index right after closing `"` (canonical, no backslash escapes)
 *   -1: invalid / non-canonical string
 *   -2: valid canonical string that contained at least one backslash escape (position in `scanStatePos`)
 *   -3: needs fallback (e.g., lone surrogate escape)
 */
let scanStatePos = 0;
let scanStringHasColonSlashSlash = false;

function scanCanonicalString(s: string, pos: number, end: number, detectUrlScheme: boolean): number {
  if (pos >= end || s.charCodeAt(pos) !== 0x22) return -1;
  let i = pos + 1;
  let hasEscape = false;
  let hasScheme = false;
  while (i < end) {
    const c = s.charCodeAt(i);
    if (c < 128) {
      const cls = STR_CHAR_CLASS[c]!;
      if (cls === 1) {
        i += 1;
        continue;
      }
      if (cls === 2) {
        if (
          detectUrlScheme &&
          !hasScheme &&
          i + 2 < end &&
          s.charCodeAt(i + 1) === 0x2f &&
          s.charCodeAt(i + 2) === 0x2f
        ) {
          hasScheme = true;
        }
        i += 1;
        continue;
      }
      if (c === 0x22) {
        scanStatePos = i + 1;
        scanStringHasColonSlashSlash = hasScheme;
        return hasEscape ? -2 : i + 1;
      }
      if (c === 0x5c) {
        hasEscape = true;
        i += 1;
        if (i >= end) return -1;
        const esc = s.charCodeAt(i);
        if (
          esc === 0x22 ||
          esc === 0x5c ||
          esc === 0x62 ||
          esc === 0x66 ||
          esc === 0x6e ||
          esc === 0x72 ||
          esc === 0x74
        ) {
          i += 1;
          continue;
        }
        if (esc === 0x75) {
          if (i + 4 >= end) return -1;
          const h0 = hexDigitValue(s.charCodeAt(i + 1));
          const h1 = hexDigitValue(s.charCodeAt(i + 2));
          const h2 = hexDigitValue(s.charCodeAt(i + 3));
          const h3 = hexDigitValue(s.charCodeAt(i + 4));
          if (h0 < 0 || h1 < 0 || h2 < 0 || h3 < 0) return -1;
          const code = (h0 << 12) | (h1 << 8) | (h2 << 4) | h3;
          if (code < 0x20 && code !== 0x08 && code !== 0x09 && code !== 0x0a && code !== 0x0c && code !== 0x0d) {
            i += 5;
            continue;
          }
          if (code >= 0xd800 && code <= 0xdfff) return -3;
          return -1;
        }
        return -1;
      }
      return -1; // c < 0x20
    }
    if (c >= 0xd800 && c <= 0xdfff) {
      if (c <= 0xdbff && i + 1 < end) {
        const low = s.charCodeAt(i + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          i += 2;
          continue;
        }
      }
      return -1;
    }
    i += 1;
  }
  return -1;
}

function scanCanonicalNumber(s: string, pos: number, end: number): number {
  const numStart = pos;
  let i = pos;
  const hasMinus = i < end && s.charCodeAt(i) === 0x2d;
  if (hasMinus) i += 1;
  if (i >= end) return -1;
  const d0 = s.charCodeAt(i);
  const digitStart = i;
  if (d0 === 0x30) {
    i += 1;
    if (i < end) {
      const next = s.charCodeAt(i);
      if (next >= 0x30 && next <= 0x39) return -1;
    }
  } else if (d0 >= 0x31 && d0 <= 0x39) {
    i += 1;
    while (i < end) {
      const ch = s.charCodeAt(i);
      if (ch >= 0x30 && ch <= 0x39) i += 1;
      else break;
    }
  } else {
    return -1;
  }
  let hasFracOrExp = false;
  if (i < end && s.charCodeAt(i) === 0x2e) {
    hasFracOrExp = true;
    i += 1;
    const fracStart = i;
    while (i < end) {
      const ch = s.charCodeAt(i);
      if (ch >= 0x30 && ch <= 0x39) i += 1;
      else break;
    }
    if (i === fracStart) return -1;
  }
  if (i < end && (s.charCodeAt(i) === 0x65 || s.charCodeAt(i) === 0x45)) {
    hasFracOrExp = true;
    i += 1;
    if (i < end && (s.charCodeAt(i) === 0x2b || s.charCodeAt(i) === 0x2d)) i += 1;
    const expStart = i;
    while (i < end) {
      const ch = s.charCodeAt(i);
      if (ch >= 0x30 && ch <= 0x39) i += 1;
      else break;
    }
    if (i === expStart) return -1;
  }
  if (!hasFracOrExp) {
    if (d0 === 0x30) {
      // "-0" is not canonical ("0" is).
      if (hasMinus) return -1;
      return i;
    }
    const digits = i - digitStart;
    if (digits <= 15) return i;
  }
  const raw = s.slice(numStart, i);
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || String(parsed) !== raw) return -1;
  return i;
}

/**
 * Scan one canonical JSON value in `s[pos..end)`.
 * Returns:
 *   >= 0: next index after value
 *   -1: invalid / non-canonical
 *   -3: fallback needed (escaped object key, array-index key, lone surrogate, or deep nesting)
 */
function scanCanonicalValue(s: string, pos: number, end: number, depth: number): number {
  if (pos >= end) return -1;
  if (depth > MAX_SCAN_DEPTH) return -3;
  const c = s.charCodeAt(pos);
  if (c === 0x22) {
    const res = scanCanonicalString(s, pos, end, false);
    if (res >= 0) return res;
    if (res === -2) return scanStatePos;
    return res;
  }
  if (c === 0x7b) {
    // Object
    let i = pos + 1;
    if (i >= end) return -1;
    if (s.charCodeAt(i) === 0x7d) return i + 1;
    let prevStart = -1;
    let prevEnd = -1;
    for (;;) {
      const keyStart = i + 1;
      const keyRes = scanCanonicalString(s, i, end, false);
      if (keyRes === -1) return -1;
      if (keyRes === -2 || keyRes === -3) return -3;
      const keyEnd = keyRes - 1;
      if (keyStart < keyEnd) {
        const first = s.charCodeAt(keyStart);
        if (first >= 0x30 && first <= 0x39 && isArrayIndexSlice(s, keyStart, keyEnd)) {
          return -3;
        }
      }
      if (prevStart >= 0) {
        let a = prevStart;
        let b = keyStart;
        let ordered = false;
        while (a < prevEnd && b < keyEnd) {
          const ca = s.charCodeAt(a);
          const cb = s.charCodeAt(b);
          if (ca !== cb) {
            if (ca > cb) return -1;
            ordered = true;
            break;
          }
          a += 1;
          b += 1;
        }
        if (!ordered) {
          // Equal or prev is longer prefix -> duplicate or out-of-order.
          if (a === prevEnd && b === keyEnd) return -1;
          if (b === keyEnd) return -1;
        }
      }
      prevStart = keyStart;
      prevEnd = keyEnd;
      i = keyRes;
      if (i >= end || s.charCodeAt(i) !== 0x3a) return -1;
      i = scanCanonicalValue(s, i + 1, end, depth + 1);
      if (i < 0) return i;
      if (i >= end) return -1;
      const sep = s.charCodeAt(i);
      if (sep === 0x2c) {
        i += 1;
        continue;
      }
      if (sep === 0x7d) return i + 1;
      return -1;
    }
  }
  if (c === 0x5b) {
    // Array
    let i = pos + 1;
    if (i >= end) return -1;
    if (s.charCodeAt(i) === 0x5d) return i + 1;
    for (;;) {
      i = scanCanonicalValue(s, i, end, depth + 1);
      if (i < 0) return i;
      if (i >= end) return -1;
      const sep = s.charCodeAt(i);
      if (sep === 0x2c) {
        i += 1;
        continue;
      }
      if (sep === 0x5d) return i + 1;
      return -1;
    }
  }
  if (c === 0x74) {
    return pos + 4 <= end &&
      s.charCodeAt(pos + 1) === 0x72 &&
      s.charCodeAt(pos + 2) === 0x75 &&
      s.charCodeAt(pos + 3) === 0x65
      ? pos + 4
      : -1;
  }
  if (c === 0x66) {
    return pos + 5 <= end &&
      s.charCodeAt(pos + 1) === 0x61 &&
      s.charCodeAt(pos + 2) === 0x6c &&
      s.charCodeAt(pos + 3) === 0x73 &&
      s.charCodeAt(pos + 4) === 0x65
      ? pos + 5
      : -1;
  }
  if (c === 0x6e) {
    return pos + 4 <= end &&
      s.charCodeAt(pos + 1) === 0x75 &&
      s.charCodeAt(pos + 2) === 0x6c &&
      s.charCodeAt(pos + 3) === 0x6c
      ? pos + 4
      : -1;
  }
  if (c === 0x2d || (c >= 0x30 && c <= 0x39)) {
    return scanCanonicalNumber(s, pos, end);
  }
  return -1;
}

/**
 * Zero-reserialization canonical JSON check over `s[start..end)`.
 * Returns:
 *   1 = strictly canonical JSON
 *   0 = invalid or non-canonical JSON
 *  -1 = rare edge case, caller should fall back to exact `canonicalJson(value)` comparison
 */
export function isCanonicalJsonSlice(s: string, start: number, end: number): 1 | 0 | -1 {
  const res = scanCanonicalValue(s, start, end, 0);
  if (res === end) return 1;
  if (res === -3) return -1;
  return 0;
}

// ---------------------------------------------------------------------------
// Single-pass fail-closed streaming dataset chunk scanner
// ---------------------------------------------------------------------------

export type DatasetChunkSchemaTemplate = {
  readonly sortedHeaders: readonly string[];
  /** Exact canonical key prefixes: `{"<h0>":`, `,"<h1>":`, ... */
  readonly encodedHeaderPrefixes: readonly string[];
  /** `},"evidenceLabel":"<label>","id":"row-` */
  readonly middlePrefix: string;
  readonly canFastScan: boolean;
  /** Lazily compiled sticky Irregexp validators (no sort capture, or per sortColIndex). */
  fastLineRe: RegExp | null;
  readonly fastLineReBySortCol: Map<number, RegExp>;
};

const REASON_CODE_REGEX = /^[a-z0-9]+(?:[_-][a-z0-9]+)*$/;
const REGEX_META_CHARS = /[.*+?^${}()|[\]\\]/g;
const CANONICAL_STR_RE_SRC =
  '"[^"\\\\\\x00-\\x1f\\ud800-\\udfff]*(?:\\\\["\\\\bfnrt][^"\\\\\\x00-\\x1f\\ud800-\\udfff]*)*"';
const CANONICAL_VAL_RE_SRC = `(?:null|${CANONICAL_STR_RE_SRC})`;

function escapeRegexLiteral(literal: string): string {
  return literal.replace(REGEX_META_CHARS, "\\$&");
}

function getFastLineRegex(template: DatasetChunkSchemaTemplate, sortColIndex: number): RegExp {
  if (sortColIndex < 0) {
    if (template.fastLineRe) return template.fastLineRe;
    const cellsSrc = template.encodedHeaderPrefixes
      .map((prefix) => `${escapeRegexLiteral(prefix)}${CANONICAL_VAL_RE_SRC}`)
      .join("");
    const midSrc = escapeRegexLiteral(template.middlePrefix);
    const re = new RegExp(
      `${cellsSrc}${midSrc}([0-9a-f]{24})","redactions":\\[\\],"sourceRow":([1-9][0-9]*),"sourceRowSha256":"[0-9a-f]{64}","sourceUrls":\\[(?:"([^"\\\\\\x00-\\x1f\\ud800-\\udfff]+)")?\\]\\}\\n`,
      "y",
    );
    template.fastLineRe = re;
    return re;
  }
  let cached = template.fastLineReBySortCol.get(sortColIndex);
  if (cached) return cached;
  const cellsSrc = template.encodedHeaderPrefixes
    .map((prefix, idx) =>
      idx === sortColIndex
        ? `${escapeRegexLiteral(prefix)}"([^"\\\\\\x00-\\x1f\\ud800-\\udfff]*)"`
        : `${escapeRegexLiteral(prefix)}${CANONICAL_VAL_RE_SRC}`,
    )
    .join("");
  const midSrc = escapeRegexLiteral(template.middlePrefix);
  cached = new RegExp(
    `${cellsSrc}${midSrc}([0-9a-f]{24})","redactions":\\[\\],"sourceRow":([1-9][0-9]*),"sourceRowSha256":"[0-9a-f]{64}","sourceUrls":\\[(?:"([^"\\\\\\x00-\\x1f\\ud800-\\udfff]+)")?\\]\\}\\n`,
    "y",
  );
  template.fastLineReBySortCol.set(sortColIndex, cached);
  return cached;
}

export function compileDatasetChunkTemplate(
  headers: readonly string[],
  evidenceLabel: string,
): DatasetChunkSchemaTemplate {
  const sortedHeaders = [...headers].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  let canFastScan = sortedHeaders.length > 0;
  for (let i = 0; i < sortedHeaders.length; i += 1) {
    const header = sortedHeaders[i]!;
    if (isArrayIndexKey(header)) {
      canFastScan = false;
      break;
    }
    if (i > 0 && sortedHeaders[i - 1]! >= header) {
      canFastScan = false;
      break;
    }
  }
  const encodedHeaderPrefixes = sortedHeaders.map((header, index) =>
    `${index === 0 ? '{"cells":{' : ","}${JSON.stringify(header)}:`,
  );
  const middlePrefix = `},"evidenceLabel":${JSON.stringify(evidenceLabel)},"id":"row-`;
  return {
    sortedHeaders,
    encodedHeaderPrefixes,
    middlePrefix,
    canFastScan,
    fastLineRe: null,
    fastLineReBySortCol: new Map(),
  };
}

function unescapeCanonicalString(s: string, start: number, end: number, hasEscape: boolean): string {
  if (!hasEscape) return s.slice(start, end);
  return JSON.parse(s.slice(start - 1, end + 1)) as string;
}

export type StreamValidatedChunkResult =
  | {
      status: "ok";
      lineCount: number;
      /** Packed [start0, end0, start1, end1, ...] line char offsets in `text`. */
      lineOffsets: Int32Array;
      /** Present when `sortColumn` was requested and verified non-decreasing: key -> (start << 11) | count. */
      keyRanges?: Map<string, number>;
      /** Present when `sortColumn` was requested: exact first & last key. */
      firstKey?: string;
      lastKey?: string;
      /** Exact matching line indices when `sortKey` was requested. */
      matchedLineIndices?: number[];
      /** Present when `sortColumn` had a non-string cell or order violation. */
      sortError?: string;
    }
  | { status: "fallback" };

const SPECIAL_CHUNK_CHARS_GLOBAL = /[\\\x00-\x09\x0b-\x1f\ud800-\udfff]/g;
const HEX_24_REGEX = /^[0-9a-f]{24}$/;

function isHexSpan(s: string, pos: number, len: number): boolean {
  const end = pos + len;
  for (let i = pos; i < end; i += 1) {
    const c = s.charCodeAt(i);
    if (c >= 128 || HEX_VAL[c]! < 0) return false;
  }
  return true;
}

/**
 * Single-pass fail-closed validator for a decompressed UTF-8 dataset chunk string.
 * Validates EVERY byte of EVERY line for exact canonical JSON formatting, exact schema,
 * unique 24-hex row IDs, contiguous sourceRow, exact evidenceLabel, valid redactions,
 * valid 64-hex sourceRowSha256, unique sorted safe HTTP(S) sourceUrls, zero unsafe
 * public URLs in any cell, and optional sorted-column non-null monotonic ordering.
 *
 * Returns `{ status: "fallback" }` on ANY structural deviation or anomaly so the caller
 * runs the standard parser/validator and emits the exact canonical error message.
 */
export function streamValidateDatasetChunkText(
  text: string,
  template: DatasetChunkSchemaTemplate,
  datasetId: string,
  firstSourceRow: number,
  expectedRows: number,
  isSafeUrl: (url: string) => boolean,
  hasUnsafeUrl: (value: string) => boolean,
  sortColumn?: string,
  sortKey?: string,
): StreamValidatedChunkResult {
  if (!template.canFastScan) return { status: "fallback" };
  const textLen = text.length;
  if (textLen === 0 || text.charCodeAt(textLen - 1) !== 0x0a) return { status: "fallback" };

  let sortColIndex = -1;
  if (sortColumn !== undefined) {
    sortColIndex = template.sortedHeaders.indexOf(sortColumn);
    if (sortColIndex < 0) return { status: "fallback" };
  }

  const fastRe = getFastLineRegex(template, sortColIndex);
  const headerPrefixes = template.encodedHeaderPrefixes;
  const headerCount = headerPrefixes.length;
  const middlePrefix = template.middlePrefix;
  const middleLen = middlePrefix.length;
  // Fixed tail length after closing `}` of "cells" (excluding rowStr.length and optional `"url"`):
  // middlePrefix + 24(id) + 16(`","redactions":[`) + 1(`]`) + 13(`,"sourceRow":`) + 20(`,"sourceRowSha256":"`) + 64(sha) + 16(`","sourceUrls":[`) + 2(`]}`).
  const fixedTailAfterCells = middleLen + 24 + 16 + 1 + 13 + 20 + 64 + 16 + 2;

  let nextSchemePos = text.indexOf("://", 0);
  let nextSpecialPos = -1;

  const lineOffsets = new Int32Array(expectedRows * 2);
  const seenIds = new Set<string>();
  const verifiedSafeCells = new Set<string>();
  const verifiedSafeUrls = new Set<string>();
  let lastSafeCell = "";
  let lastSafeUrl: string | null = null;

  const keyRanges = sortColIndex >= 0 ? new Map<string, number>() : undefined;
  const matchedLineIndices = sortKey !== undefined ? ([] as number[]) : undefined;
  let firstKey: string | undefined;
  let prevSortKey: string | null = null;
  let runStart = 0;
  let runCount = 0;
  let sortError: string | undefined;

  let lineStart = 0;
  let rowIndex = 0;

  // Group indices inside fastRe:
  // without sortColIndex: 1=idHex, 2=sourceRow, 3=sourceUrl
  // with sortColIndex:    1=sortKey, 2=idHex, 3=sourceRow, 4=sourceUrl
  const hasSortGroup = sortColIndex >= 0;
  const idGroup = hasSortGroup ? 2 : 1;
  const rowGroup = hasSortGroup ? 3 : 2;
  const urlGroup = hasSortGroup ? 4 : 3;

  const recordSortKey = (keyVal: string): void => {
    if (rowIndex === 0) {
      firstKey = keyVal;
      prevSortKey = keyVal;
      runStart = 0;
      runCount = 1;
    } else if (prevSortKey === keyVal) {
      runCount += 1;
    } else {
      if (prevSortKey !== null) {
        if (prevSortKey > keyVal && sortError === undefined) {
          sortError = `Dataset ${datasetId} non ordinato per ${sortColumn}.`;
        } else if (sortError === undefined) {
          keyRanges!.set(prevSortKey, (runStart << 11) | runCount);
        }
      }
      prevSortKey = keyVal;
      runStart = rowIndex;
      runCount = 1;
    }
    if (sortKey !== undefined && keyVal === sortKey) {
      matchedLineIndices!.push(rowIndex);
    }
  };

  while (lineStart < textLen) {
    if (rowIndex >= expectedRows) return { status: "fallback" };
    const expectedSourceRow = firstSourceRow + rowIndex;

    fastRe.lastIndex = lineStart;
    const match = fastRe.exec(text);
    if (match !== null) {
      const lineEnd = fastRe.lastIndex - 1;
      const rowStr = match[rowGroup]!;
      if (rowStr.length > 15 || Number(rowStr) !== expectedSourceRow) {
        return { status: "fallback" };
      }
      const idHex = match[idGroup]!;
      if (seenIds.has(idHex)) return { status: "fallback" };

      const urlStr = match[urlGroup];
      if (urlStr !== undefined) {
        if (urlStr !== lastSafeUrl) {
          if (!verifiedSafeUrls.has(urlStr)) {
            if (!isSafeUrl(urlStr)) return { status: "fallback" };
            verifiedSafeUrls.add(urlStr);
          }
          lastSafeUrl = urlStr;
        }
      }

      // Check for any "://" inside the "cells" portion of this line.
      // Exact index of closing `}` of "cells" (so sourceUrls is excluded and already validated above).
      const cellsUpperBound =
        lineEnd - fixedTailAfterCells - rowStr.length - (urlStr !== undefined ? urlStr.length + 2 : 0);
      if (nextSchemePos >= 0 && nextSchemePos < lineStart) {
        nextSchemePos = text.indexOf("://", lineStart);
      }
      let needSlowCellUrlCheck = false;
      while (nextSchemePos >= 0 && nextSchemePos < cellsUpperBound) {
        // Locate enclosing unescaped JSON string literal around nextSchemePos.
        let cellStart = nextSchemePos - 1;
        while (cellStart > lineStart) {
          const c = text.charCodeAt(cellStart);
          if (c === 0x22) {
            if (text.charCodeAt(cellStart - 1) === 0x5c) {
              needSlowCellUrlCheck = true;
            }
            break;
          }
          if (c === 0x5c) {
            needSlowCellUrlCheck = true;
            break;
          }
          cellStart -= 1;
        }
        if (needSlowCellUrlCheck) break;
        cellStart += 1;
        let cellEnd = nextSchemePos + 3;
        while (cellEnd < cellsUpperBound) {
          const c = text.charCodeAt(cellEnd);
          if (c === 0x22) break;
          if (c === 0x5c) {
            needSlowCellUrlCheck = true;
            break;
          }
          cellEnd += 1;
        }
        if (needSlowCellUrlCheck || cellEnd >= cellsUpperBound) {
          needSlowCellUrlCheck = true;
          break;
        }
        const cellLen = cellEnd - cellStart;
        if (
          (lastSafeUrl !== null && cellLen === lastSafeUrl.length && text.startsWith(lastSafeUrl, cellStart)) ||
          (lastSafeCell.length > 0 && cellLen === lastSafeCell.length && text.startsWith(lastSafeCell, cellStart))
        ) {
          // Exact match to an already-verified safe URL or cell value.
        } else {
          const cellVal = text.slice(cellStart, cellEnd);
          if (!verifiedSafeCells.has(cellVal)) {
            if (hasUnsafeUrl(cellVal)) return { status: "fallback" };
            verifiedSafeCells.add(cellVal);
          }
          lastSafeCell = cellVal;
        }
        nextSchemePos = text.indexOf("://", cellEnd + 1);
      }

      if (!needSlowCellUrlCheck) {
        seenIds.add(idHex);
        lineOffsets[rowIndex * 2] = lineStart;
        lineOffsets[rowIndex * 2 + 1] = lineEnd;
        if (hasSortGroup) {
          recordSortKey(match[1]!);
        }
        rowIndex += 1;
        lineStart = lineEnd + 1;
        continue;
      }
    }

    // Per-line exact char-by-char fallback (handles \uXXXX, surrogates, redactions,
    // multi-URL sourceUrls, null sort keys, or cells with both backslash escapes and "://").
    const lineEnd = text.indexOf("\n", lineStart);
    if (lineEnd < 0) return { status: "fallback" };

    if (nextSpecialPos < 0 || lineStart > nextSpecialPos) {
      SPECIAL_CHUNK_CHARS_GLOBAL.lastIndex = lineStart;
      nextSpecialPos = SPECIAL_CHUNK_CHARS_GLOBAL.exec(text)?.index ?? textLen;
    }

    lineOffsets[rowIndex * 2] = lineStart;
    lineOffsets[rowIndex * 2 + 1] = lineEnd;

    let pos = lineStart;
    let lineSortKey: string | null = null;
    for (let h = 0; h < headerCount; h += 1) {
      const prefix = headerPrefixes[h]!;
      if (!text.startsWith(prefix, pos)) return { status: "fallback" };
      pos += prefix.length;
      if (pos >= lineEnd) return { status: "fallback" };
      const ch = text.charCodeAt(pos);
      if (ch === 0x6e) {
        if (!text.startsWith("null", pos) || pos + 4 > lineEnd) {
          return { status: "fallback" };
        }
        if (h === sortColIndex && sortError === undefined) {
          sortError = `Chiave assente in ${datasetId}, riga ${expectedSourceRow}.`;
        }
        pos += 4;
      } else if (ch === 0x22) {
        const valStart = pos + 1;
        let valEnd: number;
        let nextPos: number;
        let hasEscape = false;
        let valHasScheme = false;
        if (valStart > nextSpecialPos) {
          SPECIAL_CHUNK_CHARS_GLOBAL.lastIndex = valStart;
          nextSpecialPos = SPECIAL_CHUNK_CHARS_GLOBAL.exec(text)?.index ?? textLen;
        }
        const fastClose = text.indexOf('"', valStart);
        if (fastClose >= 0 && fastClose < nextSpecialPos && fastClose < lineEnd) {
          valEnd = fastClose;
          nextPos = fastClose + 1;
          if (nextSchemePos >= 0 && nextSchemePos < valStart) {
            nextSchemePos = text.indexOf("://", valStart);
          }
          if (nextSchemePos >= valStart && nextSchemePos < valEnd) {
            valHasScheme = true;
          }
        } else {
          const strRes = scanCanonicalString(text, pos, lineEnd, true);
          if (strRes === -1 || strRes === -3) return { status: "fallback" };
          hasEscape = strRes === -2;
          nextPos = hasEscape ? scanStatePos : strRes;
          valEnd = nextPos - 1;
          valHasScheme = scanStringHasColonSlashSlash;
        }
        if (valHasScheme) {
          const valLen = valEnd - valStart;
          if (hasEscape || lastSafeCell.length === 0 || valLen !== lastSafeCell.length || !text.startsWith(lastSafeCell, valStart)) {
            const decoded = unescapeCanonicalString(text, valStart, valEnd, hasEscape);
            if (!verifiedSafeCells.has(decoded)) {
              if (hasUnsafeUrl(decoded)) return { status: "fallback" };
              verifiedSafeCells.add(decoded);
            }
            if (!hasEscape) lastSafeCell = decoded;
          }
        }
        if (h === sortColIndex) {
          if (!hasEscape && prevSortKey !== null && (valEnd - valStart) === prevSortKey.length && text.startsWith(prevSortKey, valStart)) {
            lineSortKey = prevSortKey;
          } else {
            lineSortKey = unescapeCanonicalString(text, valStart, valEnd, hasEscape);
          }
        }
        pos = nextPos;
      } else {
        return { status: "fallback" };
      }
    }

    if (!text.startsWith(middlePrefix, pos)) return { status: "fallback" };
    pos += middleLen;

    if (pos + 24 > lineEnd) return { status: "fallback" };
    const idHex = text.slice(pos, pos + 24);
    if (!HEX_24_REGEX.test(idHex) || seenIds.has(idHex)) return { status: "fallback" };
    pos += 24;

    if (!text.startsWith('","redactions":[', pos)) return { status: "fallback" };
    pos += 16;
    if (pos >= lineEnd) return { status: "fallback" };
    if (text.charCodeAt(pos) === 0x5d) {
      pos += 1;
    } else {
      for (;;) {
        if (!text.startsWith('{"field":', pos)) return { status: "fallback" };
        pos += 9;
        let fNext: number;
        if (pos + 1 > nextSpecialPos) {
          SPECIAL_CHUNK_CHARS_GLOBAL.lastIndex = pos + 1;
          nextSpecialPos = SPECIAL_CHUNK_CHARS_GLOBAL.exec(text)?.index ?? textLen;
        }
        const fFastClose = text.charCodeAt(pos) === 0x22 ? text.indexOf('"', pos + 1) : -1;
        if (fFastClose >= 0 && fFastClose < nextSpecialPos && fFastClose < lineEnd) {
          fNext = fFastClose + 1;
        } else {
          const fRes = scanCanonicalString(text, pos, lineEnd, false);
          if (fRes === -1 || fRes === -3) return { status: "fallback" };
          fNext = fRes === -2 ? scanStatePos : fRes;
        }
        if (fNext - pos <= 2) return { status: "fallback" };
        pos = fNext;
        if (!text.startsWith(',"reason":', pos)) return { status: "fallback" };
        pos += 10;
        const rStart = pos + 1;
        let rNext: number;
        let rHasEsc = false;
        if (rStart > nextSpecialPos) {
          SPECIAL_CHUNK_CHARS_GLOBAL.lastIndex = rStart;
          nextSpecialPos = SPECIAL_CHUNK_CHARS_GLOBAL.exec(text)?.index ?? textLen;
        }
        const rFastClose = text.charCodeAt(pos) === 0x22 ? text.indexOf('"', rStart) : -1;
        if (rFastClose >= 0 && rFastClose < nextSpecialPos && rFastClose < lineEnd) {
          rNext = rFastClose + 1;
        } else {
          const rRes = scanCanonicalString(text, pos, lineEnd, false);
          if (rRes === -1 || rRes === -3) return { status: "fallback" };
          rHasEsc = rRes === -2;
          rNext = rHasEsc ? scanStatePos : rRes;
        }
        const rEnd = rNext - 1;
        if (rEnd <= rStart) return { status: "fallback" };
        const reasonText = unescapeCanonicalString(text, rStart, rEnd, rHasEsc);
        if (!REASON_CODE_REGEX.test(reasonText)) return { status: "fallback" };
        pos = rNext;
        if (pos >= lineEnd || text.charCodeAt(pos) !== 0x7d) return { status: "fallback" };
        pos += 1;
        if (pos >= lineEnd) return { status: "fallback" };
        const sep = text.charCodeAt(pos);
        if (sep === 0x2c) {
          pos += 1;
          continue;
        }
        if (sep === 0x5d) {
          pos += 1;
          break;
        }
        return { status: "fallback" };
      }
    }

    if (!text.startsWith(',"sourceRow":', pos)) return { status: "fallback" };
    pos += 13;
    const expectedSourceRowText = String(expectedSourceRow);
    if (!text.startsWith(expectedSourceRowText, pos)) return { status: "fallback" };
    pos += expectedSourceRowText.length;

    if (!text.startsWith(',"sourceRowSha256":"', pos)) return { status: "fallback" };
    pos += 20;
    if (pos + 64 > lineEnd || !isHexSpan(text, pos, 64)) return { status: "fallback" };
    pos += 64;

    if (!text.startsWith('","sourceUrls":[', pos)) return { status: "fallback" };
    pos += 16;
    if (pos >= lineEnd) return { status: "fallback" };
    if (text.charCodeAt(pos) === 0x5d) {
      pos += 1;
    } else {
      let prevUrl: string | null = null;
      for (;;) {
        const uStart = pos + 1;
        let uNext: number;
        let uHasEsc = false;
        if (uStart > nextSpecialPos) {
          SPECIAL_CHUNK_CHARS_GLOBAL.lastIndex = uStart;
          nextSpecialPos = SPECIAL_CHUNK_CHARS_GLOBAL.exec(text)?.index ?? textLen;
        }
        const uFastClose = text.charCodeAt(pos) === 0x22 ? text.indexOf('"', uStart) : -1;
        if (uFastClose >= 0 && uFastClose < nextSpecialPos && uFastClose < lineEnd) {
          uNext = uFastClose + 1;
        } else {
          const uRes = scanCanonicalString(text, pos, lineEnd, false);
          if (uRes === -1 || uRes === -3) return { status: "fallback" };
          uHasEsc = uRes === -2;
          uNext = uHasEsc ? scanStatePos : uRes;
        }
        const uEnd = uNext - 1;
        const uLen = uEnd - uStart;
        if (
          prevUrl === null &&
          !uHasEsc &&
          lastSafeUrl !== null &&
          uLen === lastSafeUrl.length &&
          text.startsWith(lastSafeUrl, uStart)
        ) {
          prevUrl = lastSafeUrl;
        } else {
          const urlStr = unescapeCanonicalString(text, uStart, uEnd, uHasEsc);
          if (prevUrl !== null && prevUrl >= urlStr) return { status: "fallback" };
          prevUrl = urlStr;
          if (!verifiedSafeUrls.has(urlStr)) {
            if (!isSafeUrl(urlStr)) return { status: "fallback" };
            verifiedSafeUrls.add(urlStr);
          }
          if (!uHasEsc) lastSafeUrl = urlStr;
        }
        pos = uNext;
        if (pos >= lineEnd) return { status: "fallback" };
        const sep = text.charCodeAt(pos);
        if (sep === 0x2c) {
          pos += 1;
          continue;
        }
        if (sep === 0x5d) {
          pos += 1;
          break;
        }
        return { status: "fallback" };
      }
    }

    if (pos + 1 !== lineEnd || text.charCodeAt(pos) !== 0x7d) return { status: "fallback" };

    seenIds.add(idHex);
    if (hasSortGroup && lineSortKey !== null) {
      recordSortKey(lineSortKey);
    }
    rowIndex += 1;
    lineStart = lineEnd + 1;
  }

  if (rowIndex !== expectedRows) return { status: "fallback" };

  if (hasSortGroup && prevSortKey !== null && sortError === undefined) {
    keyRanges!.set(prevSortKey, (runStart << 11) | runCount);
  }

  return {
    status: "ok",
    lineCount: rowIndex,
    lineOffsets,
    keyRanges: sortError === undefined ? keyRanges : undefined,
    firstKey,
    lastKey: prevSortKey ?? undefined,
    matchedLineIndices,
    sortError,
  };
}

// ---------------------------------------------------------------------------
// Single-pass fail-closed streaming parser for data/source-ledger/sources.jsonl
// ---------------------------------------------------------------------------

const SOURCE_CATALOG_LINE_RE =
  /\{"classification":"(commercial|local|news|official_index|official_primary|official_secondary|unknown|unresolved)","disposition":"(published|quarantined)","id":"(src_[a-z2-7]{26})","kind":"(url|text)","occurrences":([1-9][0-9]*),"publicValue":(null|"[^"\\\x00-\x1f\ud800-\udfff]+"),"reasonCodes":\[(?:"([a-z0-9]+(?:[_-][a-z0-9]+)*)")?\]\}\n/y;

const EMPTY_REASON_CODES: readonly string[] = Object.freeze([]);

export type ParsedPublicSourceEntry = {
  id: string;
  kind: "url" | "text";
  classification:
    | "commercial"
    | "local"
    | "news"
    | "official_index"
    | "official_primary"
    | "official_secondary"
    | "unknown"
    | "unresolved";
  disposition: "published" | "quarantined";
  occurrences: number;
  publicValue: string | null;
  reasonCodes: string[];
};

/**
 * Single-pass fail-closed streaming parser and validator for `sources.jsonl`.
 * Returns `null` on ANY deviation (2+ reason codes, backslash escapes, non-canonical
 * formatting, unsorted/duplicate IDs, unsafe URLs, or count mismatches) so the caller
 * runs the standard parser/validator and emits exact error messages.
 */
export function streamParsePublicSourceCatalog(
  text: string,
  expectedIdentities: number,
  expectedPublished: number,
  expectedQuarantined: number,
  isSafeUrl: (url: string) => boolean,
): ParsedPublicSourceEntry[] | null {
  const len = text.length;
  if (len === 0 || text.charCodeAt(len - 1) !== 0x0a) return null;

  const entries = new Array<ParsedPublicSourceEntry>(expectedIdentities);
  const reasonCache = new Map<string, string[]>();
  let pos = 0;
  let index = 0;
  let published = 0;
  let quarantined = 0;
  let prevId = "";

  while (pos < len) {
    if (index >= expectedIdentities) return null;
    SOURCE_CATALOG_LINE_RE.lastIndex = pos;
    const match = SOURCE_CATALOG_LINE_RE.exec(text);
    if (match === null) return null;
    pos = SOURCE_CATALOG_LINE_RE.lastIndex;

    const id = match[3]!;
    if (prevId !== "" && prevId >= id) return null;
    prevId = id;

    const occText = match[5]!;
    const occurrences = Number(occText);
    if (occText.length > 15 && (!Number.isSafeInteger(occurrences) || String(occurrences) !== occText)) {
      return null;
    }

    const disposition = match[2] as "published" | "quarantined";
    const rawPublicValue = match[6]!;
    let publicValue: string | null;
    if (disposition === "published") {
      if (rawPublicValue === "null") return null;
      publicValue = rawPublicValue.slice(1, -1);
      if (!isSafeUrl(publicValue)) return null;
      published += 1;
    } else {
      if (rawPublicValue !== "null") return null;
      publicValue = null;
      quarantined += 1;
    }

    const reason = match[7];
    let reasonCodes: string[];
    if (reason === undefined) {
      reasonCodes = EMPTY_REASON_CODES as string[];
    } else {
      let cached = reasonCache.get(reason);
      if (!cached) {
        cached = [reason];
        reasonCache.set(reason, cached);
      }
      reasonCodes = cached;
    }

    // Exact Zod schema property insertion order: id, kind, classification, disposition, occurrences, publicValue, reasonCodes.
    entries[index] = {
      id,
      kind: match[4] as "url" | "text",
      classification: match[1] as ParsedPublicSourceEntry["classification"],
      disposition,
      occurrences,
      publicValue,
      reasonCodes,
    };
    index += 1;
  }

  if (
    index !== expectedIdentities ||
    published !== expectedPublished ||
    quarantined !== expectedQuarantined
  ) {
    return null;
  }

  return entries;
}

// ---------------------------------------------------------------------------
// Fast row key-order normalization (matches Zod integratedPublicRowSchema)
// ---------------------------------------------------------------------------

export type CanonicalPublicRowShape = {
  id: string;
  cells: Record<string, string | null>;
  evidenceLabel: string;
  redactions: Array<{ field: string; reason: string }>;
  sourceRow: number;
  sourceRowSha256: string;
  sourceUrls: string[];
};

export function normalizePublicRowOrder<T extends CanonicalPublicRowShape>(raw: T): T {
  return {
    id: raw.id,
    cells: raw.cells,
    evidenceLabel: raw.evidenceLabel,
    redactions: raw.redactions,
    sourceRow: raw.sourceRow,
    sourceRowSha256: raw.sourceRowSha256,
    sourceUrls: raw.sourceUrls,
  } as T;
}

export function parseValidatedPublicRowSlice<T extends CanonicalPublicRowShape>(
  text: string,
  start: number,
  end: number,
): T {
  return normalizePublicRowOrder(JSON.parse(text.slice(start, end)) as T);
}

export function parseAllValidatedPublicRows<T extends CanonicalPublicRowShape>(text: string): T[] {
  const rawRows = JSON.parse(`[${text.slice(0, -1).replaceAll("\n", ",")}]`) as T[];
  for (let i = 0; i < rawRows.length; i += 1) {
    rawRows[i] = normalizePublicRowOrder(rawRows[i]!);
  }
  return rawRows;
}

/**
 * Given a validated chunk UTF-8 string and its `lineOffsets`, locate candidate row indices
 * matching an ASCII printable substring `foldedQuery` (case-insensitive) within `[startRow, endRow)`.
 * Caller MUST verify exact `row.cells` containment on each candidate row (since regex scans raw JSON).
 */
export function findAsciiCandidateRowsInChunkText(
  text: string,
  lineOffsets: Int32Array,
  lineCount: number,
  foldedQuery: string,
  startRow: number,
  endRow: number,
  maxCandidates?: number,
): number[] {
  if (startRow >= endRow || startRow >= lineCount) return [];
  const clampedEnd = Math.min(endRow, lineCount);
  const startByte = lineOffsets[startRow * 2]!;
  const endByte = lineOffsets[(clampedEnd - 1) * 2 + 1]!;
  const re = new RegExp(escapeRegexLiteral(foldedQuery), "gi");
  re.lastIndex = startByte;

  const hits: number[] = [];
  let row = startRow;
  for (;;) {
    const m = re.exec(text);
    if (m === null || m.index >= endByte) break;
    const hitPos = m.index;
    // Binary search lineOffsets[row..clampedEnd) for the line containing hitPos.
    let lo = row;
    let hi = clampedEnd - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (lineOffsets[mid * 2 + 1]! < hitPos) lo = mid + 1;
      else hi = mid;
    }
    hits.push(lo);
    if (maxCandidates !== undefined && hits.length >= maxCandidates) break;
    row = lo + 1;
    if (row >= clampedEnd) break;
    re.lastIndex = lineOffsets[row * 2]!;
  }
  return hits;
}

/** True iff `foldedQuery` contains only printable ASCII excluding `"` and `\` (so canonical JSON represents it literally). */
export function isPrintableAsciiWithoutQuoteOrBackslash(s: string): boolean {
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || c > 0x7e || c === 0x22 || c === 0x5c) return false;
  }
  return s.length > 0;
}

// ---------------------------------------------------------------------------
// General-purpose Vocabulary-Trigram Inverted Index for exact substring search
// ---------------------------------------------------------------------------

/**
 * Maps an ASCII alphanumeric char code (`0-9`, `a-z`) to 0..35, or -1 otherwise.
 * Used to extract maximal `[a-z0-9]+` tokens and pack 3-grams into a 16-bit integer (0..46655).
 */
function alnumIndex(code: number): number {
  if (code >= 0x61 && code <= 0x7a) return code - 0x61 + 10; // a-z -> 10..35
  if (code >= 0x30 && code <= 0x39) return code - 0x30;      // 0-9 -> 0..9
  return -1;
}

const TRIGRAM_SPACE = 36 * 36 * 36; // 46,656

export type TextInvertedIndex = {
  readonly count: number;
  /** Lowercased haystacks with `\0` separating individual fields. */
  readonly haystacks: readonly string[];
  /** Distinct maximal `[a-z0-9]+` tokens (length >= 3). */
  readonly vocab: readonly string[];
  /** Token string -> vocab ID. */
  readonly tokenToVocabId: ReadonlyMap<string, number>;
  /** Posting lists of document IDs (sorted ascending) per vocab ID. */
  readonly vocabPostings: readonly Int32Array[];
  /** Lazily built 3-gram -> vocab IDs index over `vocab` (built on first substring query). */
  vocabTrigrams: Map<number, Int32Array> | null;
};

/**
 * Build a fast token-vocabulary inverted index over pre-folded `\0`-delimited haystacks.
 * Exact substring search for any query containing an `[a-z0-9]{3,}` run is guaranteed
 * 100% recall (zero false negatives) because any occurrence of an `[a-z0-9]+` run must
 * be a substring of some maximal `[a-z0-9]+` token.
 */
export function buildTextInvertedIndex(haystacks: readonly string[]): TextInvertedIndex {
  const count = haystacks.length;
  const tokenToVocabId = new Map<string, number>();
  const vocab: string[] = [];
  const tempPostings: number[][] = [];

  for (let docId = 0; docId < count; docId += 1) {
    const text = haystacks[docId]!;
    const len = text.length;
    let i = 0;
    while (i < len) {
      if (alnumIndex(text.charCodeAt(i)) < 0) {
        i += 1;
        continue;
      }
      const start = i;
      i += 1;
      while (i < len && alnumIndex(text.charCodeAt(i)) >= 0) i += 1;
      if (i - start < 3) continue;
      const token = text.slice(start, i);
      let vid = tokenToVocabId.get(token);
      if (vid === undefined) {
        vid = vocab.length;
        tokenToVocabId.set(token, vid);
        vocab.push(token);
        tempPostings.push([docId]);
      } else {
        const list = tempPostings[vid]!;
        if (list[list.length - 1] !== docId) list.push(docId);
      }
    }
  }

  const vocabPostings = new Array<Int32Array>(vocab.length);
  for (let v = 0; v < vocab.length; v += 1) {
    vocabPostings[v] = Int32Array.from(tempPostings[v]!);
  }

  return {
    count,
    haystacks,
    vocab,
    tokenToVocabId,
    vocabPostings,
    vocabTrigrams: null,
  };
}

function ensureVocabTrigrams(index: TextInvertedIndex): Map<number, Int32Array> {
  if (index.vocabTrigrams) return index.vocabTrigrams;
  const buckets = new Map<number, number[]>();
  const vocab = index.vocab;
  for (let vid = 0; vid < vocab.length; vid += 1) {
    const token = vocab[vid]!;
    const limit = token.length - 2;
    for (let i = 0; i < limit; i += 1) {
      const c0 = alnumIndex(token.charCodeAt(i));
      const c1 = alnumIndex(token.charCodeAt(i + 1));
      const c2 = alnumIndex(token.charCodeAt(i + 2));
      const key = (c0 * 36 + c1) * 36 + c2;
      let list = buckets.get(key);
      if (!list) {
        list = [vid];
        buckets.set(key, list);
      } else if (list[list.length - 1] !== vid) {
        list.push(vid);
      }
    }
  }
  const compact = new Map<number, Int32Array>();
  for (const [key, list] of buckets) {
    compact.set(key, Int32Array.from(list));
  }
  index.vocabTrigrams = compact;
  return compact;
}

function intersectSorted(a: Int32Array, b: Int32Array): Int32Array {
  const out: number[] = [];
  let i = 0;
  let j = 0;
  const al = a.length;
  const bl = b.length;
  while (i < al && j < bl) {
    const va = a[i]!;
    const vb = b[j]!;
    if (va === vb) {
      out.push(va);
      i += 1;
      j += 1;
    } else if (va < vb) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return Int32Array.from(out);
}

/** Find all vocab IDs whose token contains the pure `[a-z0-9]{3,}` substring `run`. */
function matchingVocabIdsForRun(index: TextInvertedIndex, run: string): number[] {
  const trigrams = ensureVocabTrigrams(index);
  const limit = run.length - 2;
  let smallest: Int32Array | null = null;
  const lists: Int32Array[] = [];
  for (let i = 0; i < limit; i += 1) {
    const key =
      (alnumIndex(run.charCodeAt(i)) * 36 + alnumIndex(run.charCodeAt(i + 1))) * 36 +
      alnumIndex(run.charCodeAt(i + 2));
    if (key < 0 || key >= TRIGRAM_SPACE) return [];
    const list = trigrams.get(key);
    if (!list) return [];
    lists.push(list);
    if (smallest === null || list.length < smallest.length) smallest = list;
  }
  if (!smallest) return [];
  lists.sort((left, right) => left.length - right.length);
  let candidates = lists[0]!;
  for (let i = 1; i < lists.length; i += 1) {
    if (lists[i] === candidates) continue;
    candidates = intersectSorted(candidates, lists[i]!);
    if (candidates.length === 0) return [];
  }
  const vocab = index.vocab;
  const matched: number[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const vid = candidates[i]!;
    if (vocab[vid]!.includes(run)) matched.push(vid);
  }
  return matched;
}

/** Union multiple sorted posting lists using a bitset (O(total postings + count/32)). */
function unionDocPostingsBitset(
  index: TextInvertedIndex,
  vocabIds: readonly number[],
  docFilter?: Uint8Array,
): Int32Array {
  if (vocabIds.length === 0) return new Int32Array(0);
  if (vocabIds.length === 1) {
    const single = index.vocabPostings[vocabIds[0]!]!;
    if (!docFilter) return single;
    const filtered: number[] = [];
    for (let i = 0; i < single.length; i += 1) {
      const id = single[i]!;
      if (docFilter[id]) filtered.push(id);
    }
    return Int32Array.from(filtered);
  }
  const words = new Uint32Array((index.count + 31) >>> 5);
  let minWord = words.length;
  let maxWord = -1;
  let totalMarked = 0;
  for (let v = 0; v < vocabIds.length; v += 1) {
    const posting = index.vocabPostings[vocabIds[v]!]!;
    for (let i = 0; i < posting.length; i += 1) {
      const id = posting[i]!;
      if (docFilter && !docFilter[id]) continue;
      const w = id >>> 5;
      const bit = 1 << (id & 31);
      if ((words[w]! & bit) === 0) {
        words[w] = words[w]! | bit;
        totalMarked += 1;
        if (w < minWord) minWord = w;
        if (w > maxWord) maxWord = w;
      }
    }
  }
  const out = new Int32Array(totalMarked);
  let cursor = 0;
  for (let w = minWord; w <= maxWord; w += 1) {
    let bits = words[w]!;
    if (bits === 0) continue;
    const base = w << 5;
    while (bits !== 0) {
      const lsb = bits & -bits;
      const tz = 31 - Math.clz32(lsb);
      out[cursor++] = base + tz;
      bits ^= lsb;
    }
  }
  return out;
}

/**
 * Query exact substring matches across `index.haystacks` (in ascending document ID order).
 * `foldedQuery` must already be lowercased. If `foldedQuery` contains `\0`, caller should
 * run exact per-field verification instead.
 * Optional `docFilter` restricts matches to documents where `docFilter[docId] === 1`.
 */
export function queryTextInvertedIndex(
  index: TextInvertedIndex,
  foldedQuery: string,
  docFilter?: Uint8Array,
): Int32Array {
  // Extract maximal [a-z0-9]{3,} runs from foldedQuery.
  const runs: string[] = [];
  const qLen = foldedQuery.length;
  let i = 0;
  let isSinglePureAlnumRun = false;
  while (i < qLen) {
    if (alnumIndex(foldedQuery.charCodeAt(i)) < 0) {
      i += 1;
      continue;
    }
    const start = i;
    i += 1;
    while (i < qLen && alnumIndex(foldedQuery.charCodeAt(i)) >= 0) i += 1;
    if (i - start >= 3) {
      if (start === 0 && i === qLen) isSinglePureAlnumRun = true;
      runs.push(foldedQuery.slice(start, i));
    }
  }

  if (runs.length === 0) {
    // Query has no 3+ ASCII alphanumeric run (e.g. "it", "à", "//"): linear scan over pre-folded haystacks.
    const matched: number[] = [];
    const haystacks = index.haystacks;
    for (let docId = 0; docId < index.count; docId += 1) {
      if (docFilter && !docFilter[docId]) continue;
      if (haystacks[docId]!.includes(foldedQuery)) matched.push(docId);
    }
    return Int32Array.from(matched);
  }

  // Pick the most selective run (or intersect runs if multiple).
  let candidates: Int32Array | null = null;
  for (let r = 0; r < runs.length; r += 1) {
    const vids = matchingVocabIdsForRun(index, runs[r]!);
    if (vids.length === 0) return new Int32Array(0);
    const docs = unionDocPostingsBitset(index, vids, docFilter);
    if (docs.length === 0) return new Int32Array(0);
    candidates = candidates === null ? docs : intersectSorted(candidates, docs);
    if (candidates.length === 0) return new Int32Array(0);
  }

  if (isSinglePureAlnumRun) {
    // Mathematically exact: every candidate has a maximal [a-z0-9]+ token containing foldedQuery.
    return candidates!;
  }

  // Verify full foldedQuery substring (handles punctuation, spaces, non-ASCII, multi-token order).
  const haystacks = index.haystacks;
  const verified: number[] = [];
  for (let c = 0; c < candidates!.length; c += 1) {
    const docId = candidates![c]!;
    if (haystacks[docId]!.includes(foldedQuery)) verified.push(docId);
  }
  return Int32Array.from(verified);
}
