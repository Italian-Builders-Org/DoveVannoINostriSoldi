import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Relation = {
  id: string;
  relation_type: string;
  subject_type: "person" | "organization" | "public_entity" | "contract";
  subject_key: string;
  object_type: string;
  object_key: string;
  source_dataset: string;
  source_record_id: string;
  period: string;
  acquisition_date: string;
  confidence_note: string;
  role?: string | null;
  amount?: number | null;
  ipa?: string | null;
  source_url?: string | null;
  note_source?: string | null;
  suspect_duplicate?: boolean;
};

export type InvestigativeMeta = {
  schemaVersion?: number;
  scope?: string;
  generatedAt?: string;
  relationCount: number;
  duplicatesRemoved?: number;
  suspectDuplicates?: number;
  acquisitionDate?: string;
  license?: string;
  caveat?: string;
  mergePolicy?: string;
  source?: Record<string, unknown>;
  topPersons?: { key: string; count: number }[];
  topEntities?: { key: string; count: number }[];
  edgesByRole?: Record<string, number>;
};

export type InvestigativeExplorerArtifact = {
  schemaVersion: number;
  transformVersion: number;
  scope: string;
  generatedAt: string;
  relationCount: number;
  duplicatesRemoved: number;
  suspectDuplicates?: number;
  license: string;
  source: Record<string, unknown>;
  methodology: Record<string, unknown>;
  relations: Relation[];
};

const ARTIFACT_PATH = join(
  process.cwd(),
  "src/data/generated/investigative-explorer-incarichi.json",
);
const META_PATH = join(
  process.cwd(),
  "src/data/generated/investigative-explorer-incarichi.meta.json",
);
const RELATIONS_PATH = join(
  process.cwd(),
  "src/data/generated/investigative-explorer-incarichi.relations.json",
);
const SEARCH_INDEX_PATH = join(
  process.cwd(),
  "src/data/generated/investigative-explorer-incarichi.search-index.json",
);

const RUNTIME_CONSTANTS = {
  relation_type: "person_has_appointment",
  subject_type: "person",
  object_type: "public_entity",
  source_dataset: "incarichi-nominativi-shard",
  confidence_note:
    "Incarico da fonte estesa (AT/enti). Non sommare righe o importi con altri dataset di incarichi senza riconciliazione.",
} as const;

type CompactRelationRow = readonly [
  string,
  string,
  string,
  string,
  string,
  string | null,
  number | null,
  string | null,
  string | null,
  string | null,
];

type CompactRelationsArtifact = {
  schemaVersion: number;
  transformVersion: number;
  scope: string;
  generatedAt: string;
  acquisitionDate: string;
  relationCount: number;
  constants: typeof RUNTIME_CONSTANTS;
  relations: CompactRelationRow[];
};

type SerializedSearchIndex = {
  schemaVersion: number;
  transformVersion: number;
  scope: string;
  relationCount: number;
  tokenCount: number;
  postings: Record<string, number[]>;
};

let cache: InvestigativeExplorerArtifact | null = null;
let metaCache: InvestigativeMeta | null = null;
let runtimeIndexCache: SearchIndex | null = null;

export function loadInvestigativeExplorer(): InvestigativeExplorerArtifact {
  if (cache) return cache;
  const data = JSON.parse(readFileSync(ARTIFACT_PATH, "utf8")) as InvestigativeExplorerArtifact;
  if (data.schemaVersion !== 1) throw new Error("schema artifact non supportato");
  cache = data;
  return data;
}

const EMPTY_META: InvestigativeMeta = { relationCount: 0, caveat: "" };

export function loadInvestigativeMeta(): InvestigativeMeta {
  if (metaCache) return metaCache;
  if (!existsSync(META_PATH)) return EMPTY_META;
  try {
    const parsed = JSON.parse(readFileSync(META_PATH, "utf8")) as InvestigativeMeta;
    metaCache = parsed;
    return parsed;
  } catch {
    return EMPTY_META;
  }
}

export type SearchIndex = {
  relations: Relation[];
  tokenToIds: Map<string, number[]>;
};

// Exact Latin-1 lookup table matching:
// ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
// Values: 48..57 ('0'..'9'), 65..90 ('A'..'Z'), 0 = separator, 255 = NFKD fallback.
const LATIN1_FOLD = new Uint8Array(256);
for (let c = 0; c < 256; c += 1) {
  const folded = String.fromCharCode(c)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  if (folded.length === 1) {
    const fc = folded.charCodeAt(0);
    if ((fc >= 48 && fc <= 57) || (fc >= 65 && fc <= 90)) {
      LATIN1_FOLD[c] = fc;
      continue;
    }
  }
  LATIN1_FOLD[c] = /[A-Z0-9]/.test(folded) ? 255 : 0;
}

function isUnicodePunctSep(c: number): boolean {
  return (
    c === 0x2013 ||
    c === 0x2014 ||
    c === 0x2018 ||
    c === 0x2019 ||
    c === 0x201c ||
    c === 0x201d ||
    c === 0x2026 ||
    c === 0x20ac
  );
}

let scratchU8 = new Uint8Array(512);
let scratchBuf = Buffer.from(scratchU8.buffer);

function ensureScratch(minLen: number): void {
  if (minLen <= scratchU8.length) return;
  let cap = scratchU8.length * 2;
  while (cap < minLen) cap *= 2;
  const next = new Uint8Array(cap);
  next.set(scratchU8);
  scratchU8 = next;
  scratchBuf = Buffer.from(next.buffer);
}

function tokenizeFallback(value: string): string[] {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((t) => t.length >= 2);
}

function pushDocToArrays(arrs: number[][], d: number): void {
  for (let i = 0; i < arrs.length; i += 1) {
    const arr = arrs[i];
    if (arr[arr.length - 1] !== d) arr.push(d);
  }
}

function addTokenFallback(
  tokenToIds: Map<string, number[]>,
  value: string,
  d: number,
  collectOut: number[][] | null,
): void {
  const toks = tokenizeFallback(value);
  for (let i = 0; i < toks.length; i += 1) {
    const t = toks[i];
    let arr = tokenToIds.get(t);
    if (arr === undefined) {
      arr = [d];
      tokenToIds.set(t, arr);
    } else if (arr[arr.length - 1] !== d) {
      arr.push(d);
    }
    if (collectOut !== null) collectOut.push(arr);
  }
}

const TOKEN_CACHE_MASK = 16_383;
const TOKEN_CACHE_SIZE = TOKEN_CACHE_MASK + 1;
const SEG_CACHE_MASK = 8_191;
const SEG_CACHE_SIZE = SEG_CACHE_MASK + 1;
const MAX_QUERY_CACHE = 64;

type ExplorerQueryCache = {
  relLen: number;
  tokSize: number;
  entries: Map<string, readonly Relation[]>;
};

const explorerQueryCaches = new WeakMap<SearchIndex, ExplorerQueryCache>();

function indexRangeCached(
  tokenToIds: Map<string, number[]>,
  cacheHash: Int32Array,
  cacheKey: (string | undefined)[],
  cacheArr: (number[] | undefined)[],
  value: string,
  startPos: number,
  endPos: number,
  d: number,
  collectOut: number[][] | null,
): void {
  if (endPos - startPos < 2) return;

  let tokStart = -1;
  let tokLen = 0;
  let same = true;
  let h = 2166136261 | 0;

  for (let i = startPos; i < endPos; i += 1) {
    const c = value.charCodeAt(i);
    let m: number;
    if (c < 256) {
      m = LATIN1_FOLD[c];
      if (m === 255) {
        addTokenFallback(tokenToIds, value.slice(startPos, endPos), d, collectOut);
        return;
      }
    } else if (isUnicodePunctSep(c)) {
      m = 0;
    } else {
      addTokenFallback(tokenToIds, value.slice(startPos, endPos), d, collectOut);
      return;
    }

    if (m !== 0) {
      if (tokStart < 0) {
        tokStart = i;
        tokLen = 0;
        same = true;
        h = 2166136261 | 0;
      }
      if (m !== c) same = false;
      if (tokLen >= scratchU8.length) ensureScratch(tokLen + 1);
      scratchU8[tokLen++] = m;
      h = Math.imul(h ^ m, 16777619);
    } else if (tokStart >= 0) {
      if (tokLen >= 2) {
        const slot = h & TOKEN_CACHE_MASK;
        const ck = cacheKey[slot];
        if (
          ck !== undefined &&
          cacheHash[slot] === h &&
          ck.length === tokLen &&
          ck.charCodeAt(0) === scratchU8[0] &&
          ck.charCodeAt(tokLen - 1) === scratchU8[tokLen - 1]
        ) {
          let eq = true;
          for (let k = 1; k < tokLen - 1; k += 1) {
            if (ck.charCodeAt(k) !== scratchU8[k]) {
              eq = false;
              break;
            }
          }
          if (eq) {
            const arr = cacheArr[slot]!;
            if (arr[arr.length - 1] !== d) arr.push(d);
            if (collectOut !== null) collectOut.push(arr);
            tokStart = -1;
            continue;
          }
        }
        const tok = same ? value.slice(tokStart, i) : scratchBuf.toString("latin1", 0, tokLen);
        let arr = tokenToIds.get(tok);
        if (arr === undefined) {
          arr = [d];
          tokenToIds.set(tok, arr);
        } else if (arr[arr.length - 1] !== d) {
          arr.push(d);
        }
        if (collectOut !== null) collectOut.push(arr);
        cacheHash[slot] = h;
        cacheKey[slot] = tok;
        cacheArr[slot] = arr;
      }
      tokStart = -1;
    }
  }

  if (tokStart >= 0 && tokLen >= 2) {
    const slot = h & TOKEN_CACHE_MASK;
    const ck = cacheKey[slot];
    if (
      ck !== undefined &&
      cacheHash[slot] === h &&
      ck.length === tokLen &&
      ck.charCodeAt(0) === scratchU8[0] &&
      ck.charCodeAt(tokLen - 1) === scratchU8[tokLen - 1]
    ) {
      let eq = true;
      for (let k = 1; k < tokLen - 1; k += 1) {
        if (ck.charCodeAt(k) !== scratchU8[k]) {
          eq = false;
          break;
        }
      }
      if (eq) {
        const arr = cacheArr[slot]!;
        if (arr[arr.length - 1] !== d) arr.push(d);
        if (collectOut !== null) collectOut.push(arr);
        return;
      }
    }
    const tok = same
      ? tokStart === 0 && endPos === value.length
        ? value
        : value.slice(tokStart, endPos)
      : scratchBuf.toString("latin1", 0, tokLen);
    let arr = tokenToIds.get(tok);
    if (arr === undefined) {
      arr = [d];
      tokenToIds.set(tok, arr);
    } else if (arr[arr.length - 1] !== d) {
      arr.push(d);
    }
    if (collectOut !== null) collectOut.push(arr);
    cacheHash[slot] = h;
    cacheKey[slot] = tok;
    cacheArr[slot] = arr;
  }
}

/**
 * Index semicolon-delimited note_source using a zero-Map-growth direct-mapped segment
 * cache so repeated clauses (anno=..., pab-i igrid..., ART. 7 COMMA 6..., etc.)
 * skip character scanning and directly push docId into their cached posting arrays.
 */
function indexNoteWithSegments(
  tokenToIds: Map<string, number[]>,
  cacheHash: Int32Array,
  cacheKey: (string | undefined)[],
  cacheArr: (number[] | undefined)[],
  segHash: Int32Array,
  segSrc: (string | undefined)[],
  segStartArr: Int32Array,
  segLenArr: Int32Array,
  segPosts: (number[][] | undefined)[],
  note: string,
  d: number,
): void {
  const len = note.length;
  let pos = 0;
  while (pos < len) {
    let semi = note.indexOf(";", pos);
    if (semi < 0) semi = len;
    let s = pos;
    let e = semi;
    while (s < e && note.charCodeAt(s) === 32) s += 1;
    while (e > s && note.charCodeAt(e - 1) === 32) e -= 1;
    const segLen = e - s;
    if (segLen >= 2) {
      // Hash segment directly without slicing
      let h = 2166136261 | 0;
      for (let i = s; i < e; i += 1) h = Math.imul(h ^ note.charCodeAt(i), 16777619);
      const slot = h & SEG_CACHE_MASK;
      const prevSrc = segSrc[slot];
      if (prevSrc !== undefined && segHash[slot] === h && segLenArr[slot] === segLen) {
        const ps = segStartArr[slot];
        if (
          prevSrc.charCodeAt(ps) === note.charCodeAt(s) &&
          prevSrc.charCodeAt(ps + segLen - 1) === note.charCodeAt(e - 1)
        ) {
          let eq = true;
          for (let k = 1; k < segLen - 1; k += 1) {
            if (prevSrc.charCodeAt(ps + k) !== note.charCodeAt(s + k)) {
              eq = false;
              break;
            }
          }
          if (eq) {
            pushDocToArrays(segPosts[slot]!, d);
            pos = semi + 1;
            continue;
          }
        }
      }
      const arrs: number[][] = [];
      indexRangeCached(tokenToIds, cacheHash, cacheKey, cacheArr, note, s, e, d, arrs);
      segHash[slot] = h;
      segSrc[slot] = note;
      segStartArr[slot] = s;
      segLenArr[slot] = segLen;
      segPosts[slot] = arrs;
    }
    pos = semi + 1;
  }
}

function indexSingleAlnumOrFallback(
  tokenToIds: Map<string, number[]>,
  cacheHash: Int32Array,
  cacheKey: (string | undefined)[],
  cacheArr: (number[] | undefined)[],
  value: string,
  d: number,
): void {
  const len = value.length;
  if (len < 2) return;
  let pure = true;
  let allUpper = true;
  for (let i = 0; i < len; i += 1) {
    const c = value.charCodeAt(i);
    if ((c >= 48 && c <= 57) || (c >= 65 && c <= 90)) continue;
    if (c >= 97 && c <= 122) {
      allUpper = false;
      continue;
    }
    pure = false;
    break;
  }
  if (pure) {
    const tok = allUpper ? value : value.toUpperCase();
    const arr = tokenToIds.get(tok);
    if (arr === undefined) tokenToIds.set(tok, [d]);
    else if (arr[arr.length - 1] !== d) arr.push(d);
    return;
  }
  indexRangeCached(tokenToIds, cacheHash, cacheKey, cacheArr, value, 0, len, d, null);
}

function tokenizeQuery(value: string): string[] {
  const len = value.length;
  if (len < 2) return [];
  // Fast pure-ASCII path (99%+ of queries): zero Buffer calls, zero NFKD
  let ascii = true;
  for (let i = 0; i < len; i += 1) {
    if (value.charCodeAt(i) >= 128) {
      ascii = false;
      break;
    }
  }
  if (ascii) {
    const upper = value.toUpperCase();
    const out: string[] = [];
    let start = -1;
    for (let i = 0; i < len; i += 1) {
      const c = upper.charCodeAt(i);
      if ((c >= 65 && c <= 90) || (c >= 48 && c <= 57)) {
        if (start < 0) start = i;
      } else if (start >= 0) {
        if (i - start >= 2) out.push(upper.slice(start, i));
        start = -1;
      }
    }
    if (start >= 0 && len - start >= 2) {
      out.push(start === 0 ? upper : upper.slice(start));
    }
    return out;
  }
  return tokenizeFallback(value);
}

function hydrateCompactRelation(row: CompactRelationRow, acquisitionDate: string): Relation {
  // Field order matches the committed artifact so JSON responses stay byte-stable.
  return {
    relation_type: RUNTIME_CONSTANTS.relation_type,
    subject_type: RUNTIME_CONSTANTS.subject_type,
    subject_key: row[1],
    object_type: RUNTIME_CONSTANTS.object_type,
    object_key: row[2],
    source_dataset: RUNTIME_CONSTANTS.source_dataset,
    source_record_id: row[3],
    period: row[4],
    acquisition_date: acquisitionDate,
    confidence_note: RUNTIME_CONSTANTS.confidence_note,
    role: row[5],
    amount: row[6],
    ipa: row[7],
    source_url: row[8],
    note_source: row[9],
    id: row[0],
  };
}

export function deserializePrebuiltSearchIndex(
  relations: Relation[],
  postings: Record<string, number[]>,
): SearchIndex {
  const tokenToIds = new Map<string, number[]>();
  for (const token of Object.keys(postings)) {
    tokenToIds.set(token, postings[token]!);
  }
  const result: SearchIndex = { relations, tokenToIds };
  explorerQueryCaches.set(result, {
    relLen: relations.length,
    tokSize: tokenToIds.size,
    entries: new Map(),
  });
  return result;
}

/**
 * Runtime bundle for /api/esplora: compact relations + ETL-prebuilt postings (no buildSearchIndex).
 */
export function loadExplorerSearchIndex(): SearchIndex {
  if (runtimeIndexCache) return runtimeIndexCache;
  const compact = JSON.parse(readFileSync(RELATIONS_PATH, "utf8")) as CompactRelationsArtifact;
  if (compact.schemaVersion !== 1 || compact.scope !== "investigative-explorer-incarichi") {
    throw new Error("artifact relations compatto non supportato");
  }
  const serialized = JSON.parse(readFileSync(SEARCH_INDEX_PATH, "utf8")) as SerializedSearchIndex;
  if (
    serialized.schemaVersion !== 1 ||
    serialized.scope !== "investigative-explorer-incarichi" ||
    serialized.relationCount !== compact.relationCount
  ) {
    throw new Error("search index precalcolato non allineato alle relations");
  }
  const relations = compact.relations.map((row) => hydrateCompactRelation(row, compact.acquisitionDate));
  runtimeIndexCache = deserializePrebuiltSearchIndex(relations, serialized.postings);
  return runtimeIndexCache;
}

export function buildSearchIndex(relations: Relation[]): SearchIndex {
  const tokenToIds = new Map<string, number[]>();
  const indexed: Relation[] = [];
  const cacheHash = new Int32Array(TOKEN_CACHE_SIZE);
  const cacheKey = new Array<string | undefined>(TOKEN_CACHE_SIZE);
  const cacheArr = new Array<number[] | undefined>(TOKEN_CACHE_SIZE);

  const segHash = new Int32Array(SEG_CACHE_SIZE);
  const segSrc = new Array<string | undefined>(SEG_CACHE_SIZE);
  const segStartArr = new Int32Array(SEG_CACHE_SIZE);
  const segLenArr = new Int32Array(SEG_CACHE_SIZE);
  const segPosts = new Array<number[][] | undefined>(SEG_CACHE_SIZE);

  const objCache = new Map<string, number[][]>();
  const roleCache = new Map<string, number[][]>();
  const ipaCache = new Map<string, number[][]>();

  let lastSub = "";
  let lastSubArrs: number[][] | null = null;
  let lastObj = "";
  let lastObjArrs: number[][] | null = null;
  let lastRole = "";
  let lastRoleArrs: number[][] | null = null;
  let lastIpa = "";
  let lastIpaArrs: number[][] | null = null;

  for (let idx = 0; idx < relations.length; idx += 1) {
    const rel = relations[idx];
    if (rel.suspect_duplicate) continue;
    const d = indexed.length;
    indexed.push(rel);

    const sub = rel.subject_key;
    if (sub) {
      if (sub === lastSub && lastSubArrs !== null) {
        pushDocToArrays(lastSubArrs, d);
      } else if (idx + 1 < relations.length && relations[idx + 1].subject_key === sub) {
        const arrs: number[][] = [];
        indexRangeCached(tokenToIds, cacheHash, cacheKey, cacheArr, sub, 0, sub.length, d, arrs);
        lastSub = sub;
        lastSubArrs = arrs;
      } else {
        indexRangeCached(tokenToIds, cacheHash, cacheKey, cacheArr, sub, 0, sub.length, d, null);
        lastSub = "";
        lastSubArrs = null;
      }
    }

    const obj = rel.object_key;
    if (obj) {
      if (obj === lastObj && lastObjArrs !== null) {
        pushDocToArrays(lastObjArrs, d);
      } else {
        let arrs = objCache.get(obj);
        if (arrs !== undefined) {
          pushDocToArrays(arrs, d);
        } else {
          arrs = [];
          indexRangeCached(tokenToIds, cacheHash, cacheKey, cacheArr, obj, 0, obj.length, d, arrs);
          objCache.set(obj, arrs);
        }
        lastObj = obj;
        lastObjArrs = arrs;
      }
    }

    const role = rel.role;
    if (role) {
      if (role === lastRole && lastRoleArrs !== null) {
        pushDocToArrays(lastRoleArrs, d);
      } else {
        let arrs = roleCache.get(role);
        if (arrs !== undefined) {
          pushDocToArrays(arrs, d);
        } else {
          arrs = [];
          indexRangeCached(tokenToIds, cacheHash, cacheKey, cacheArr, role, 0, role.length, d, arrs);
          roleCache.set(role, arrs);
        }
        lastRole = role;
        lastRoleArrs = arrs;
      }
    }

    const srid = rel.source_record_id;
    if (srid) {
      indexSingleAlnumOrFallback(tokenToIds, cacheHash, cacheKey, cacheArr, srid, d);
    }

    const note = rel.note_source;
    if (note) {
      indexNoteWithSegments(
        tokenToIds,
        cacheHash,
        cacheKey,
        cacheArr,
        segHash,
        segSrc,
        segStartArr,
        segLenArr,
        segPosts,
        note,
        d,
      );
    }

    const ipa = rel.ipa;
    if (ipa) {
      if (ipa === lastIpa && lastIpaArrs !== null) {
        pushDocToArrays(lastIpaArrs, d);
      } else {
        let arrs = ipaCache.get(ipa);
        if (arrs !== undefined) {
          pushDocToArrays(arrs, d);
        } else {
          arrs = [];
          indexRangeCached(tokenToIds, cacheHash, cacheKey, cacheArr, ipa, 0, ipa.length, d, arrs);
          ipaCache.set(ipa, arrs);
        }
        lastIpa = ipa;
        lastIpaArrs = arrs;
      }
    }
  }

  const result: SearchIndex = { relations: indexed, tokenToIds };
  explorerQueryCaches.set(result, {
    relLen: indexed.length,
    tokSize: tokenToIds.size,
    entries: new Map(),
  });
  return result;
}

/** Galloping advance: returns smallest index >= lo where arr[idx] >= target, or arr.length. */
function gallopLowerBound(arr: number[], lo: number, target: number): number {
  const n = arr.length;
  if (lo >= n || arr[lo] >= target) return lo;
  let step = 1;
  let hi = lo + step;
  while (hi < n && arr[hi] < target) {
    lo = hi;
    step <<= 1;
    hi = lo + step;
  }
  if (hi > n) hi = n;
  lo += 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function intersectTwoLimited(
  relations: Relation[],
  a: number[],
  b: number[],
  maxOut: number,
): Relation[] {
  if (a.length > b.length) {
    const tmp = a;
    a = b;
    b = tmp;
  }
  const aLen = a.length;
  const bLen = b.length;
  // Disjoint range fast exit
  if (a[aLen - 1] < b[0] || b[bLen - 1] < a[0]) return [];

  const out: Relation[] = [];
  let ai = 0;
  let bi = 0;

  // Jump both cursors past any non-overlapping prefix clusters in O(log N)
  if (a[0] < b[0]) ai = gallopLowerBound(a, 0, b[0]);
  else if (b[0] < a[0]) bi = gallopLowerBound(b, 0, a[0]);

  while (ai < aLen && bi < bLen) {
    const av = a[ai];
    const bv = b[bi];
    if (av === bv) {
      out.push(relations[av]);
      if (out.length === maxOut) return out;
      ai += 1;
      bi += 1;
    } else if (av < bv) {
      ai = gallopLowerBound(a, ai + 1, bv);
    } else {
      bi = gallopLowerBound(b, bi + 1, av);
    }
  }
  return out;
}

function executeExplorerSearch(index: SearchIndex, q: string, maxOut: number): Relation[] {
  const rawTokens = tokenizeQuery(q);
  if (rawTokens.length === 0) return [];

  const { relations, tokenToIds } = index;

  if (rawTokens.length === 1) {
    const post = tokenToIds.get(rawTokens[0]);
    if (!post || post.length === 0) return [];
    const take = Math.min(post.length, maxOut);
    const out = new Array<Relation>(take);
    for (let i = 0; i < take; i += 1) out[i] = relations[post[i]];
    return out;
  }

  if (rawTokens.length === 2) {
    const p0 = tokenToIds.get(rawTokens[0]);
    if (!p0 || p0.length === 0) return [];
    const p1 = tokenToIds.get(rawTokens[1]);
    if (!p1 || p1.length === 0) return [];
    if (p0 === p1) {
      const take = Math.min(p0.length, maxOut);
      const out = new Array<Relation>(take);
      for (let i = 0; i < take; i += 1) out[i] = relations[p0[i]];
      return out;
    }
    return intersectTwoLimited(relations, p0, p1, maxOut);
  }

  const posts: number[][] = [];
  for (let i = 0; i < rawTokens.length; i += 1) {
    const post = tokenToIds.get(rawTokens[i]);
    if (!post || post.length === 0) return [];
    let dup = false;
    for (let j = 0; j < posts.length; j += 1) {
      if (posts[j] === post) {
        dup = true;
        break;
      }
    }
    if (!dup) posts.push(post);
  }

  if (posts.length === 1) {
    const post = posts[0];
    const take = Math.min(post.length, maxOut);
    const out = new Array<Relation>(take);
    for (let i = 0; i < take; i += 1) out[i] = relations[post[i]];
    return out;
  }
  if (posts.length === 2) {
    return intersectTwoLimited(relations, posts[0], posts[1], maxOut);
  }

  posts.sort((left, right) => left.length - right.length);
  const k = posts.length;
  const cursors = new Int32Array(k);
  const first = posts[0];
  const firstLen = first.length;
  const out: Relation[] = [];

  let i0 = 0;
  while (i0 < firstLen) {
    const target = first[i0];
    let matchedAll = true;
    for (let j = 1; j < k; j += 1) {
      const list = posts[j];
      const nextIdx = gallopLowerBound(list, cursors[j], target);
      if (nextIdx >= list.length) return out;
      cursors[j] = nextIdx;
      const val = list[nextIdx];
      if (val !== target) {
        i0 = gallopLowerBound(first, i0 + 1, val);
        matchedAll = false;
        break;
      }
    }
    if (matchedAll) {
      out.push(relations[target]);
      if (out.length === maxOut) return out;
      i0 += 1;
    }
  }
  return out;
}

export function searchExplorer(index: SearchIndex, query: string, limit = 100): Relation[] {
  const q = query.trim();
  if (!q || Number.isNaN(limit)) return [];
  const maxOut = limit === Infinity ? Number.POSITIVE_INFINITY : Math.max(1, Math.trunc(limit));

  const qCache = explorerQueryCaches.get(index);
  if (qCache !== undefined) {
    if (qCache.relLen !== index.relations.length || qCache.tokSize !== index.tokenToIds.size) {
      qCache.entries.clear();
      qCache.relLen = index.relations.length;
      qCache.tokSize = index.tokenToIds.size;
    }
    const cacheKey = `${maxOut}\0${q}`;
    const cached = qCache.entries.get(cacheKey);
    if (cached !== undefined) {
      return cached.slice();
    }
    const res = executeExplorerSearch(index, q, maxOut);
    if (qCache.entries.size >= MAX_QUERY_CACHE) {
      qCache.entries.delete(qCache.entries.keys().next().value!);
    }
    qCache.entries.set(cacheKey, res);
    return res.slice();
  }

  return executeExplorerSearch(index, q, maxOut);
}
