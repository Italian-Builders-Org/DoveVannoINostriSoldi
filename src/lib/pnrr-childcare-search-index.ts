import type { PnrrChildcareProject } from "@/lib/data/pnrr-childcare-contract";

// Exact lookup tables for Latin-1 code points (0..255) matching:
//   value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("it-IT")
// Byte encoding: 0..127 = single ASCII byte, 254 = empty string (stripped diacritic like ^ or `),
// 255 = multi-byte or non-ASCII output requiring Unicode fallback.
const LATIN1_LOWER_BYTE = new Uint8Array(256);
const LATIN1_UPPER: readonly string[] = Array.from({ length: 256 }, (_, code) =>
  String.fromCharCode(code)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleUpperCase("it-IT"),
);

for (let code = 0; code < 256; code += 1) {
  const mapped = String.fromCharCode(code)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("it-IT");
  if (mapped.length === 0) {
    LATIN1_LOWER_BYTE[code] = 254;
  } else if (mapped.length === 1 && mapped.charCodeAt(0) < 128) {
    LATIN1_LOWER_BYTE[code] = mapped.charCodeAt(0);
  } else {
    LATIN1_LOWER_BYTE[code] = 255;
  }
}

// 41-symbol trigram alphabet (41^3 = 68,921, ~275 KB offsets, L2-resident):
// covers a-z (0..25), 0-9 (26..35), and '-', '.', ',', '/', '_' (36..40).
// Characters outside this set route to the exact rareTriMap fallback.
const TRI_ALPHA = 41;
const TRI_TABLE_SIZE = TRI_ALPHA * TRI_ALPHA * TRI_ALPHA;
const ASCII_TRI_CODE = new Int8Array(128).fill(-1);
{
  let slot = 0;
  for (let c = 97; c <= 122; c += 1) ASCII_TRI_CODE[c] = slot++;
  for (let c = 48; c <= 57; c += 1) ASCII_TRI_CODE[c] = slot++;
  ASCII_TRI_CODE[45] = slot++; // '-'
  ASCII_TRI_CODE[46] = slot++; // '.'
  ASCII_TRI_CODE[44] = slot++; // ','
  ASCII_TRI_CODE[47] = slot++; // '/'
  ASCII_TRI_CODE[95] = slot++; // '_'
}

let normScratch = Buffer.allocUnsafe(16_384);

function ensureNormScratch(needed: number): Buffer {
  if (needed <= normScratch.length) return normScratch;
  let size = normScratch.length;
  while (size < needed) size <<= 1;
  normScratch = Buffer.allocUnsafe(size);
  return normScratch;
}

function isAsciiTrimWhitespace(code: number): boolean {
  return code === 32 || (code >= 9 && code <= 13);
}

function normalizedPnrrSearchUnicode(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("it-IT")
    .trim();
}

/**
 * Exact equivalent of:
 *   value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("it-IT").trim()
 * with zero-alloc fast path for already-normalized ASCII and reusable Buffer path for Latin-1.
 */
export function normalizedPnrrSearch(value: string): string {
  const len = value.length;
  if (len === 0) return "";
  let start = 0;
  while (start < len && isAsciiTrimWhitespace(value.charCodeAt(start))) start += 1;
  let end = len;
  while (end > start && isAsciiTrimWhitespace(value.charCodeAt(end - 1))) end -= 1;
  if (start === end) return "";

  let hasUpper = false;
  let hasSpecial = false;
  for (let i = start; i < end; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 128) {
      if (c >= 65 && c <= 90) hasUpper = true;
      else if (c === 94 || c === 96) hasSpecial = true;
    } else if (c < 256) {
      if (LATIN1_LOWER_BYTE[c] === 255) return normalizedPnrrSearchUnicode(value);
      hasSpecial = true;
    } else {
      return normalizedPnrrSearchUnicode(value);
    }
  }
  if (!hasSpecial) {
    const sliced = start === 0 && end === len ? value : value.slice(start, end);
    return hasUpper ? sliced.toLowerCase() : sliced;
  }
  const buf = ensureNormScratch(end - start);
  let pos = 0;
  for (let i = start; i < end; i += 1) {
    const mapped = LATIN1_LOWER_BYTE[value.charCodeAt(i)];
    if (mapped !== 254) buf[pos++] = mapped;
  }
  let outStart = 0;
  while (outStart < pos && isAsciiTrimWhitespace(buf[outStart])) outStart += 1;
  let outEnd = pos;
  while (outEnd > outStart && isAsciiTrimWhitespace(buf[outEnd - 1])) outEnd -= 1;
  return outStart === outEnd ? "" : buf.toString("latin1", outStart, outEnd);
}

/**
 * Exact equivalent of:
 *   value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleUpperCase("it-IT")
 *     .replace(/['’`]/g, " ").replace(/\s+/g, " ").trim()
 */
export function normalizedPnrrTerritoryName(value: string): string {
  const len = value.length;
  if (len === 0) return "";
  for (let i = 0; i < len; i += 1) {
    if (value.charCodeAt(i) >= 256) {
      return value
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLocaleUpperCase("it-IT")
        .replace(/['’`]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }
  }
  let out = "";
  let inSpace = true;
  for (let i = 0; i < len; i += 1) {
    const c = value.charCodeAt(i);
    if (c === 39) {
      if (!inSpace) {
        out += " ";
        inSpace = true;
      }
      continue;
    }
    const mapped = LATIN1_UPPER[c];
    for (let j = 0; j < mapped.length; j += 1) {
      const mc = mapped.charCodeAt(j);
      if (mc === 32 || (mc >= 9 && mc <= 13) || mc === 160) {
        if (!inSpace) {
          out += " ";
          inSpace = true;
        }
      } else {
        out += mapped[j];
        inSpace = false;
      }
    }
  }
  return inSpace && out.length > 0 ? out.slice(0, -1) : out;
}

export function popcnt32(x: number): number {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export type BitsetPageResult = Readonly<{
  total: number;
  page: PnrrChildcareProject[];
}>;

export function sliceBitsetPage(
  bits: Uint32Array,
  projects: readonly PnrrChildcareProject[],
  offset: number,
  limit: number,
): BitsetPageResult {
  const wordCount = bits.length;
  const endOffset = offset + limit;
  let total = 0;
  const page: PnrrChildcareProject[] = [];
  for (let w = 0; w < wordCount; w += 1) {
    let word = bits[w];
    if (word === 0) continue;
    const count = popcnt32(word);
    const nextTotal = total + count;
    if (nextTotal > offset && total < endOffset) {
      const base = w << 5;
      let seen = total;
      while (word !== 0) {
        const lowBit = word & -word;
        word ^= lowBit;
        if (seen >= offset && seen < endOffset) {
          page.push(projects[base + (31 - Math.clz32(lowBit))]);
        }
        seen += 1;
      }
    }
    total = nextTotal;
  }
  return { total, page };
}

export function sliceIdsPage(
  ids: readonly number[] | Uint16Array | Int32Array,
  projects: readonly PnrrChildcareProject[],
  offset: number,
  limit: number,
): BitsetPageResult {
  const total = ids.length;
  if (offset >= total) return { total, page: [] };
  const end = Math.min(total, offset + limit);
  const page = new Array<PnrrChildcareProject>(end - offset);
  for (let i = offset; i < end; i += 1) {
    page[i - offset] = projects[ids[i]];
  }
  return { total, page };
}

export function sliceIdsFilteredByBitset(
  ids: readonly number[] | Uint16Array | Int32Array,
  filterBits: Uint32Array,
  projects: readonly PnrrChildcareProject[],
  offset: number,
  limit: number,
): BitsetPageResult {
  const len = ids.length;
  const endOffset = offset + limit;
  let total = 0;
  const page: PnrrChildcareProject[] = [];
  for (let i = 0; i < len; i += 1) {
    const id = ids[i];
    if ((filterBits[id >>> 5] >>> (id & 31)) & 1) {
      if (total >= offset && total < endOffset) {
        page.push(projects[id]);
      }
      total += 1;
    }
  }
  return { total, page };
}

export type TerritoryIndex = Readonly<{
  wordCount: number;
  regionIds: ReadonlyMap<string, Uint16Array>;
  regionBits: ReadonlyMap<string, Uint32Array>;
  provinceIds: ReadonlyMap<string, Uint16Array>;
  provinceBits: ReadonlyMap<string, Uint32Array>;
}>;

export function buildTerritoryIndex(projects: readonly PnrrChildcareProject[]): TerritoryIndex {
  const count = projects.length;
  const wordCount = (count + 31) >>> 5;
  const regionRaw = new Map<string, number[]>();
  const provinceRaw = new Map<string, number[]>();

  const add = (map: Map<string, number[]>, raw: string | null, docId: number) => {
    if (raw === null) return;
    const key = normalizedPnrrSearch(raw);
    const list = map.get(key);
    if (!list) {
      map.set(key, [docId]);
    } else if (list[list.length - 1] !== docId) {
      list.push(docId);
    }
  };

  for (let i = 0; i < count; i += 1) {
    const locations = projects[i].locations;
    for (let li = 0; li < locations.length; li += 1) {
      const loc = locations[li];
      add(regionRaw, loc.region, i);
      add(regionRaw, loc.regionCode, i);
      add(provinceRaw, loc.province, i);
      add(provinceRaw, loc.provinceCode, i);
    }
  }

  const finalize = (rawMap: Map<string, number[]>) => {
    const idsMap = new Map<string, Uint16Array>();
    const bitsMap = new Map<string, Uint32Array>();
    for (const [key, list] of rawMap) {
      const ids = new Uint16Array(list.length);
      const bits = new Uint32Array(wordCount);
      for (let i = 0; i < list.length; i += 1) {
        const id = list[i];
        ids[i] = id;
        bits[id >>> 5] |= 1 << (id & 31);
      }
      idsMap.set(key, ids);
      bitsMap.set(key, bits);
    }
    return { idsMap, bitsMap };
  };

  const regions = finalize(regionRaw);
  const provinces = finalize(provinceRaw);
  return {
    wordCount,
    regionIds: regions.idsMap,
    regionBits: regions.bitsMap,
    provinceIds: provinces.idsMap,
    provinceBits: provinces.bitsMap,
  };
}

function appendNormalizedField(value: string, pos: number, addSpace: boolean): number {
  const len = value.length;
  const buf = ensureNormScratch(pos + len + 1);
  if (addSpace) buf[pos++] = 32;
  for (let i = 0; i < len; i += 1) {
    const c = value.charCodeAt(i);
    if (c >= 256) return -1;
    const mapped = LATIN1_LOWER_BYTE[c];
    if (mapped === 255) return -1;
    if (mapped !== 254) buf[pos++] = mapped;
  }
  return pos;
}

function buildSearchableTextFallback(project: PnrrChildcareProject): string {
  let raw = project.cup;
  if (project.title) raw += ` ${project.title}`;
  if (project.summary) raw += ` ${project.summary}`;
  if (project.implementer.name) raw += ` ${project.implementer.name}`;
  const locations = project.locations;
  for (let i = 0; i < locations.length; i += 1) {
    const loc = locations[i];
    if (loc.region) raw += ` ${loc.region}`;
    if (loc.regionCode) raw += ` ${loc.regionCode}`;
    if (loc.province) raw += ` ${loc.province}`;
    if (loc.provinceCode) raw += ` ${loc.provinceCode}`;
    if (loc.municipality) raw += ` ${loc.municipality}`;
    if (loc.municipalityCode) raw += ` ${loc.municipalityCode}`;
  }
  return normalizedPnrrSearchUnicode(raw);
}

function buildSearchableText(project: PnrrChildcareProject): string {
  let pos = appendNormalizedField(project.cup, 0, false);
  if (pos < 0) return buildSearchableTextFallback(project);
  if (project.title) {
    pos = appendNormalizedField(project.title, pos, pos > 0);
    if (pos < 0) return buildSearchableTextFallback(project);
  }
  if (project.summary) {
    pos = appendNormalizedField(project.summary, pos, pos > 0);
    if (pos < 0) return buildSearchableTextFallback(project);
  }
  if (project.implementer.name) {
    pos = appendNormalizedField(project.implementer.name, pos, pos > 0);
    if (pos < 0) return buildSearchableTextFallback(project);
  }
  const locations = project.locations;
  for (let i = 0; i < locations.length; i += 1) {
    const loc = locations[i];
    if (loc.region) {
      pos = appendNormalizedField(loc.region, pos, pos > 0);
      if (pos < 0) return buildSearchableTextFallback(project);
    }
    if (loc.regionCode) {
      pos = appendNormalizedField(loc.regionCode, pos, pos > 0);
      if (pos < 0) return buildSearchableTextFallback(project);
    }
    if (loc.province) {
      pos = appendNormalizedField(loc.province, pos, pos > 0);
      if (pos < 0) return buildSearchableTextFallback(project);
    }
    if (loc.provinceCode) {
      pos = appendNormalizedField(loc.provinceCode, pos, pos > 0);
      if (pos < 0) return buildSearchableTextFallback(project);
    }
    if (loc.municipality) {
      pos = appendNormalizedField(loc.municipality, pos, pos > 0);
      if (pos < 0) return buildSearchableTextFallback(project);
    }
    if (loc.municipalityCode) {
      pos = appendNormalizedField(loc.municipalityCode, pos, pos > 0);
      if (pos < 0) return buildSearchableTextFallback(project);
    }
  }
  const buf = normScratch;
  let start = 0;
  while (start < pos && isAsciiTrimWhitespace(buf[start])) start += 1;
  let end = pos;
  while (end > start && isAsciiTrimWhitespace(buf[end - 1])) end -= 1;
  return start === end ? "" : buf.toString("latin1", start, end);
}

type VocabTrigramIndex = Readonly<{
  vocab: readonly string[];
  tokenToId: ReadonlyMap<string, number>;
  tokDocs: readonly (readonly number[])[];
  tokBitsets: (Uint32Array | undefined)[];
  triOffsets: Int32Array;
  triToks: Uint16Array | Int32Array;
  rareTriMap: ReadonlyMap<string, readonly number[]>;
}>;

function buildVocabTrigramIndex(texts: readonly string[]): VocabTrigramIndex {
  const count = texts.length;
  const vocab: string[] = [];
  const tokenToId = new Map<string, number>();
  const tokDocs: number[][] = [];

  // ReGiS titles frequently join segments with '*' without spaces; splitting on
  // both ' ' (32) and '*' (42) keeps vocabulary compact while preserving exact
  // single-segment matching for any query free of ' ' and '*'.
  for (let i = 0; i < count; i += 1) {
    const text = texts[i];
    const len = text.length;
    let start = 0;
    for (let p = 0; p <= len; p += 1) {
      if (p === len || text.charCodeAt(p) === 32 || text.charCodeAt(p) === 42) {
        if (p > start) {
          const tok = text.slice(start, p);
          let tid = tokenToId.get(tok);
          if (tid === undefined) {
            tid = vocab.length;
            vocab.push(tok);
            tokenToId.set(tok, tid);
            tokDocs.push([i]);
          } else {
            const list = tokDocs[tid];
            if (list[list.length - 1] !== i) list.push(i);
          }
        }
        start = p + 1;
      }
    }
  }

  const vocabLen = vocab.length;
  const counts = vocabLen < 65535 ? new Uint16Array(TRI_TABLE_SIZE) : new Int32Array(TRI_TABLE_SIZE);
  const lastTok = vocabLen < 65535 ? new Uint16Array(TRI_TABLE_SIZE) : new Int32Array(TRI_TABLE_SIZE);
  const rareTriMap = new Map<string, number[]>();

  let pairCap = 131_072;
  let pairKeys = new Int32Array(pairCap);
  let pairTids = new Int32Array(pairCap);
  let pairLen = 0;

  for (let tid = 0; tid < vocabLen; tid += 1) {
    const tok = vocab[tid];
    const tlen = tok.length;
    if (tlen < 3) continue;
    const mark = tid + 1;
    for (let p = 0, limit = tlen - 3; p <= limit; p += 1) {
      const ch0 = tok.charCodeAt(p);
      const ch1 = tok.charCodeAt(p + 1);
      const ch2 = tok.charCodeAt(p + 2);
      const a = ch0 < 128 ? ASCII_TRI_CODE[ch0] : -1;
      const b = ch1 < 128 ? ASCII_TRI_CODE[ch1] : -1;
      const c = ch2 < 128 ? ASCII_TRI_CODE[ch2] : -1;
      if ((a | b | c) >= 0) {
        const key = (a * TRI_ALPHA + b) * TRI_ALPHA + c;
        if (lastTok[key] !== mark) {
          lastTok[key] = mark;
          counts[key] += 1;
          if (pairLen === pairCap) {
            pairCap <<= 1;
            const nextKeys = new Int32Array(pairCap);
            nextKeys.set(pairKeys);
            pairKeys = nextKeys;
            const nextTids = new Int32Array(pairCap);
            nextTids.set(pairTids);
            pairTids = nextTids;
          }
          pairKeys[pairLen] = key;
          pairTids[pairLen] = tid;
          pairLen += 1;
        }
      } else {
        const gram = tok.slice(p, p + 3);
        const list = rareTriMap.get(gram);
        if (!list) {
          rareTriMap.set(gram, [tid]);
        } else if (list[list.length - 1] !== tid) {
          list.push(tid);
        }
      }
    }
  }

  const triOffsets = new Int32Array(TRI_TABLE_SIZE + 1);
  let running = 0;
  for (let k = 0; k < TRI_TABLE_SIZE; k += 1) {
    triOffsets[k] = running;
    running += counts[k];
  }
  triOffsets[TRI_TABLE_SIZE] = running;

  const triToks = vocabLen < 65535 ? new Uint16Array(running) : new Int32Array(running);
  const cursor = triOffsets.subarray(0, TRI_TABLE_SIZE).slice();
  for (let i = 0; i < pairLen; i += 1) {
    const k = pairKeys[i];
    triToks[cursor[k]++] = pairTids[i];
  }

  return {
    vocab,
    tokenToId,
    tokDocs,
    tokBitsets: new Array<Uint32Array | undefined>(vocabLen),
    triOffsets,
    triToks,
    rareTriMap,
  };
}

/**
 * Exact substring search index over validated PNRR childcare projects.
 *
 * Stage 1 (first text query): builds normalized searchable texts with a single
 * reusable Buffer and scans directly so single-query cold starts stay minimal.
 * Stage 2 (repeated text queries): builds a space-delimited vocabulary inverted
 * index + compact 40^3 CSR trigram index over unique tokens (~18.7k tokens),
 * plus lazy per-character ASCII bitsets for 1-2 character queries. Never retains
 * user queries.
 */
export class PnrrTextIndex {
  readonly projects: readonly PnrrChildcareProject[];
  readonly wordCount: number;
  readonly texts: readonly string[];
  private readonly scratchBits: Uint32Array;
  private readonly scratchBits2: Uint32Array;
  private vocabIndex: VocabTrigramIndex | null = null;
  private queryCount = 0;
  private readonly asciiCharBits: (Uint32Array | null | undefined)[] = new Array(128).fill(undefined);

  constructor(projects: readonly PnrrChildcareProject[]) {
    this.projects = projects;
    const count = projects.length;
    const wordCount = (count + 31) >>> 5;
    this.wordCount = wordCount;
    this.scratchBits = new Uint32Array(wordCount);
    this.scratchBits2 = new Uint32Array(wordCount);

    const texts = new Array<string>(count);
    for (let i = 0; i < count; i += 1) {
      texts[i] = buildSearchableText(projects[i]);
    }
    this.texts = texts;
  }

  private ensureVocabIndex(): VocabTrigramIndex {
    if (this.vocabIndex !== null) return this.vocabIndex;
    this.vocabIndex = buildVocabTrigramIndex(this.texts);
    return this.vocabIndex;
  }

  private getCharBitset(charCode: number): Uint32Array | null {
    if (charCode < 128) {
      const cached = this.asciiCharBits[charCode];
      if (cached !== undefined) return cached;
      const ch = String.fromCharCode(charCode);
      const texts = this.texts;
      const bits = new Uint32Array(this.wordCount);
      let any = 0;
      for (let i = 0; i < texts.length; i += 1) {
        if (texts[i].indexOf(ch) !== -1) {
          bits[i >>> 5] |= 1 << (i & 31);
          any = 1;
        }
      }
      const result = any === 1 ? bits : null;
      this.asciiCharBits[charCode] = result;
      return result;
    }
    const ch = String.fromCharCode(charCode);
    const texts = this.texts;
    const bits = new Uint32Array(this.wordCount);
    let any = 0;
    for (let i = 0; i < texts.length; i += 1) {
      if (texts[i].indexOf(ch) !== -1) {
        bits[i >>> 5] |= 1 << (i & 31);
        any = 1;
      }
    }
    return any === 1 ? bits : null;
  }

  private getTokenBitset(vi: VocabTrigramIndex, tid: number): Uint32Array {
    let bits = vi.tokBitsets[tid];
    if (bits !== undefined) return bits;
    bits = new Uint32Array(this.wordCount);
    const docs = vi.tokDocs[tid];
    for (let i = 0; i < docs.length; i += 1) {
      const id = docs[i];
      bits[id >>> 5] |= 1 << (id & 31);
    }
    vi.tokBitsets[tid] = bits;
    return bits;
  }

  /**
   * Returns all vocab token IDs matching `sub` according to `mode`:
   *   0 = includes, 1 = startsWith, 2 = endsWith
   * Requires `sub.length >= 3`.
   */
  private findMatchingTokens(vi: VocabTrigramIndex, sub: string, mode: 0 | 1 | 2): number[] {
    const len = sub.length;
    const triOffsets = vi.triOffsets;
    const triToks = vi.triToks;
    const rareTriMap = vi.rareTriMap;

    let bestStart = 0;
    let bestEnd = 0;
    let secondStart = 0;
    let secondEnd = 0;
    let secondLen = 0x7fffffff;
    let bestRare: readonly number[] | null = null;
    let bestLen = 0x7fffffff;

    for (let p = 0, limit = len - 3; p <= limit; p += 1) {
      const ch0 = sub.charCodeAt(p);
      const ch1 = sub.charCodeAt(p + 1);
      const ch2 = sub.charCodeAt(p + 2);
      const a = ch0 < 128 ? ASCII_TRI_CODE[ch0] : -1;
      const b = ch1 < 128 ? ASCII_TRI_CODE[ch1] : -1;
      const c = ch2 < 128 ? ASCII_TRI_CODE[ch2] : -1;
      if ((a | b | c) >= 0) {
        const key = (a * TRI_ALPHA + b) * TRI_ALPHA + c;
        const start = triOffsets[key];
        const end = triOffsets[key + 1];
        const count = end - start;
        if (count === 0) return [];
        if (count < bestLen) {
          if (bestRare === null && bestLen < secondLen) {
            secondStart = bestStart;
            secondEnd = bestEnd;
            secondLen = bestLen;
          }
          bestLen = count;
          bestStart = start;
          bestEnd = end;
          bestRare = null;
          if (count === 1) break;
        } else if (count < secondLen && start !== bestStart) {
          secondStart = start;
          secondEnd = end;
          secondLen = count;
        }
      } else {
        const list = rareTriMap.get(sub.slice(p, p + 3));
        if (!list || list.length === 0) return [];
        if (list.length < bestLen) {
          bestLen = list.length;
          bestRare = list;
          if (list.length === 1) break;
        }
      }
    }

    const vocab = vi.vocab;
    const out: number[] = [];
    const exactTrigram = len === 3 && mode === 0;
    if (bestRare !== null) {
      for (let i = 0; i < bestRare.length; i += 1) {
        const tid = bestRare[i];
        const tok = vocab[tid];
        if (
          exactTrigram ||
          (mode === 0 ? tok.includes(sub) : mode === 1 ? tok.startsWith(sub) : tok.endsWith(sub))
        ) {
          out.push(tid);
        }
      }
    } else if (secondLen < 0x7fffffff && bestLen > 24) {
      let a = bestStart;
      let b = secondStart;
      while (a < bestEnd && b < secondEnd) {
        const idA = triToks[a];
        const idB = triToks[b];
        if (idA === idB) {
          const tok = vocab[idA];
          if (mode === 0 ? tok.includes(sub) : mode === 1 ? tok.startsWith(sub) : tok.endsWith(sub)) {
            out.push(idA);
          }
          a += 1;
          b += 1;
        } else if (idA < idB) {
          a += 1;
        } else {
          b += 1;
        }
      }
    } else {
      for (let i = bestStart; i < bestEnd; i += 1) {
        const tid = triToks[i];
        const tok = vocab[tid];
        if (
          exactTrigram ||
          (mode === 0 ? tok.includes(sub) : mode === 1 ? tok.startsWith(sub) : tok.endsWith(sub))
        ) {
          out.push(tid);
        }
      }
    }
    return out;
  }

  private unionTokenDocsIntoBitset(vi: VocabTrigramIndex, tids: readonly number[], target: Uint32Array): void {
    target.fill(0);
    const wordCount = this.wordCount;
    const tokDocs = vi.tokDocs;
    for (let i = 0; i < tids.length; i += 1) {
      const tid = tids[i];
      const docs = tokDocs[tid];
      const dlen = docs.length;
      if (dlen >= 64) {
        const bits = this.getTokenBitset(vi, tid);
        for (let w = 0; w < wordCount; w += 1) {
          target[w] |= bits[w];
        }
      } else {
        for (let j = 0; j < dlen; j += 1) {
          const id = docs[j];
          target[id >>> 5] |= 1 << (id & 31);
        }
      }
    }
  }

  private linearScan(
    normalizedTerm: string,
    filterBits: Uint32Array | null,
    offset: number,
    limit: number,
  ): BitsetPageResult {
    const texts = this.texts;
    const projects = this.projects;
    const endOffset = offset + limit;
    let total = 0;
    const page: PnrrChildcareProject[] = [];
    if (filterBits === null) {
      for (let i = 0; i < texts.length; i += 1) {
        if (texts[i].includes(normalizedTerm)) {
          if (total >= offset && total < endOffset) page.push(projects[i]);
          total += 1;
        }
      }
      return { total, page };
    }
    return this.verifyBitsetCandidates(filterBits, normalizedTerm, offset, limit);
  }

  query(
    normalizedTerm: string,
    filterBits: Uint32Array | null,
    offset: number,
    limit: number,
  ): BitsetPageResult {
    // First text query: scan normalized texts directly (~1 ms) without paying full
    // vocab/trigram index construction on single-request cold starts.
    if (this.vocabIndex === null && this.queryCount === 0) {
      this.queryCount = 1;
      return this.linearScan(normalizedTerm, filterBits, offset, limit);
    }

    const len = normalizedTerm.length;
    const projects = this.projects;

    // 1-char query: exact per-character SIMD bitset lookup.
    if (len === 1) {
      const bits = this.getCharBitset(normalizedTerm.charCodeAt(0));
      if (bits === null) return { total: 0, page: [] };
      if (filterBits === null) {
        return sliceBitsetPage(bits, projects, offset, limit);
      }
      const scratch = this.scratchBits;
      for (let w = 0; w < this.wordCount; w += 1) {
        scratch[w] = bits[w] & filterBits[w];
      }
      return sliceBitsetPage(scratch, projects, offset, limit);
    }

    // 2-char trimmed query: intersect char bitsets + verify exact substring.
    if (len === 2) {
      const b0 = this.getCharBitset(normalizedTerm.charCodeAt(0));
      if (b0 === null) return { total: 0, page: [] };
      const b1 = this.getCharBitset(normalizedTerm.charCodeAt(1));
      if (b1 === null) return { total: 0, page: [] };
      const scratch = this.scratchBits;
      let any = 0;
      if (filterBits === null) {
        for (let w = 0; w < this.wordCount; w += 1) {
          const v = b0[w] & b1[w];
          scratch[w] = v;
          any |= v;
        }
      } else {
        for (let w = 0; w < this.wordCount; w += 1) {
          const v = b0[w] & b1[w] & filterBits[w];
          scratch[w] = v;
          any |= v;
        }
      }
      if (any === 0) return { total: 0, page: [] };
      return this.verifyBitsetCandidates(scratch, normalizedTerm, offset, limit);
    }

    const vi = this.ensureVocabIndex();

    // Single-segment substring query (no ASCII space or '*'): 100% exact via vocab trigram union.
    if (normalizedTerm.indexOf(" ") === -1 && normalizedTerm.indexOf("*") === -1) {
      const tids = this.findMatchingTokens(vi, normalizedTerm, 0);
      if (tids.length === 0) return { total: 0, page: [] };
      if (tids.length === 1) {
        const docs = vi.tokDocs[tids[0]];
        if (filterBits === null) {
          return sliceIdsPage(docs, projects, offset, limit);
        }
        return sliceIdsFilteredByBitset(docs, filterBits, projects, offset, limit);
      }
      const scratch = this.scratchBits;
      this.unionTokenDocsIntoBitset(vi, tids, scratch);
      if (filterBits !== null) {
        for (let w = 0; w < this.wordCount; w += 1) {
          scratch[w] &= filterBits[w];
        }
      }
      return sliceBitsetPage(scratch, projects, offset, limit);
    }

    // Multi-segment substring query (contains at least one ASCII space or '*'):
    // Interior parts must be exact vocab tokens; first part a token suffix; last part a token prefix.
    const parts = normalizedTerm.split(/[ *]/);
    const partCount = parts.length;
    const tokenToId = vi.tokenToId;
    const tokDocs = vi.tokDocs;

    let bestSingleDocs: readonly number[] | null = null;
    const interiorTids: number[] = [];

    for (let i = 1; i < partCount - 1; i += 1) {
      const part = parts[i];
      if (part.length === 0) continue;
      const tid = tokenToId.get(part);
      if (tid === undefined) return { total: 0, page: [] };
      interiorTids.push(tid);
      const docs = tokDocs[tid];
      if (bestSingleDocs === null || docs.length < bestSingleDocs.length) {
        bestSingleDocs = docs;
      }
    }

    const firstPart = parts[0];
    const lastPart = parts[partCount - 1];

    if (bestSingleDocs !== null && bestSingleDocs.length <= 16) {
      return this.verifyIdCandidates(bestSingleDocs, filterBits, normalizedTerm, offset, limit);
    }

    let lastTids: number[] | null = null;
    let lastDocSum = 0x7fffffff;
    if (lastPart.length >= 3) {
      lastTids = this.findMatchingTokens(vi, lastPart, 1);
      if (lastTids.length === 0) return { total: 0, page: [] };
      if (lastTids.length === 1) {
        const docs = tokDocs[lastTids[0]];
        if (bestSingleDocs === null || docs.length < bestSingleDocs.length) {
          bestSingleDocs = docs;
        }
        lastDocSum = docs.length;
      } else {
        let sum = 0;
        for (let i = 0; i < lastTids.length; i += 1) sum += tokDocs[lastTids[i]].length;
        lastDocSum = sum;
      }
    }

    if (bestSingleDocs !== null && bestSingleDocs.length <= 16) {
      return this.verifyIdCandidates(bestSingleDocs, filterBits, normalizedTerm, offset, limit);
    }

    let firstTids: number[] | null = null;
    let firstDocSum = 0x7fffffff;
    if (firstPart.length >= 3) {
      firstTids = this.findMatchingTokens(vi, firstPart, 2);
      if (firstTids.length === 0) return { total: 0, page: [] };
      if (firstTids.length === 1) {
        const docs = tokDocs[firstTids[0]];
        if (bestSingleDocs === null || docs.length < bestSingleDocs.length) {
          bestSingleDocs = docs;
        }
        firstDocSum = docs.length;
      } else {
        let sum = 0;
        for (let i = 0; i < firstTids.length; i += 1) sum += tokDocs[firstTids[i]].length;
        firstDocSum = sum;
      }
    }

    if (bestSingleDocs !== null && bestSingleDocs.length <= 32) {
      return this.verifyIdCandidates(bestSingleDocs, filterBits, normalizedTerm, offset, limit);
    }

    const acc = this.scratchBits;
    const tmp = this.scratchBits2;
    let initialized = false;
    const wordCount = this.wordCount;

    const intersectWith = (bits: Uint32Array): boolean => {
      if (!initialized) {
        acc.set(bits);
        initialized = true;
        return true;
      }
      let any = 0;
      for (let w = 0; w < wordCount; w += 1) {
        const v = acc[w] & bits[w];
        acc[w] = v;
        any |= v;
      }
      return any !== 0;
    };

    if (filterBits !== null) {
      intersectWith(filterBits);
    }
    for (let i = 0; i < interiorTids.length; i += 1) {
      const bits = this.getTokenBitset(vi, interiorTids[i]);
      if (!intersectWith(bits)) return { total: 0, page: [] };
    }
    if (lastTids !== null && lastDocSum < projects.length) {
      this.unionTokenDocsIntoBitset(vi, lastTids, tmp);
      if (!intersectWith(tmp)) return { total: 0, page: [] };
    }
    if (firstTids !== null && firstDocSum < projects.length) {
      this.unionTokenDocsIntoBitset(vi, firstTids, tmp);
      if (!intersectWith(tmp)) return { total: 0, page: [] };
    }

    if (!initialized) {
      for (let p = 0; p < len; p += 1) {
        const c = normalizedTerm.charCodeAt(p);
        if (c === 32) continue;
        const cBits = this.getCharBitset(c);
        if (cBits === null) return { total: 0, page: [] };
        if (!intersectWith(cBits)) return { total: 0, page: [] };
      }
    }

    return this.verifyBitsetCandidates(acc, normalizedTerm, offset, limit);
  }

  private verifyIdCandidates(
    ids: readonly number[],
    filterBits: Uint32Array | null,
    normalizedTerm: string,
    offset: number,
    limit: number,
  ): BitsetPageResult {
    const texts = this.texts;
    const projects = this.projects;
    const endOffset = offset + limit;
    let total = 0;
    const page: PnrrChildcareProject[] = [];
    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i];
      if (filterBits !== null && ((filterBits[id >>> 5] >>> (id & 31)) & 1) === 0) continue;
      if (texts[id].includes(normalizedTerm)) {
        if (total >= offset && total < endOffset) {
          page.push(projects[id]);
        }
        total += 1;
      }
    }
    return { total, page };
  }

  private verifyBitsetCandidates(
    bits: Uint32Array,
    normalizedTerm: string,
    offset: number,
    limit: number,
  ): BitsetPageResult {
    const texts = this.texts;
    const projects = this.projects;
    const wordCount = this.wordCount;
    const endOffset = offset + limit;
    let total = 0;
    const page: PnrrChildcareProject[] = [];
    for (let w = 0; w < wordCount; w += 1) {
      let word = bits[w];
      if (word === 0) continue;
      const base = w << 5;
      while (word !== 0) {
        const lowBit = word & -word;
        word ^= lowBit;
        const id = base + (31 - Math.clz32(lowBit));
        if (texts[id].includes(normalizedTerm)) {
          if (total >= offset && total < endOffset) {
            page.push(projects[id]);
          }
          total += 1;
        }
      }
    }
    return { total, page };
  }
}
