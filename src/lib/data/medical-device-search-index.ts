import { setImmediate } from "node:timers/promises";
import { ArtifactCache } from "@/lib/data/artifact-cache";
import {
  asciiToBytes,
  growUint32,
  growUint8,
  isDigitsStr,
  isMoneyBytes,
  matchLiteral,
} from "@/lib/data/search-index-core";

const DIGIT_TRIGRAM_SPACE = 1000; // 000..999
const MAX_MATCH_CACHE_ENTRIES = 16;
const MAX_MATCH_CACHE_BYTES = 4 * 1024 * 1024;
const PARSE_YIELD_ROWS = 4096;
const CSR_YIELD_ROWS = 16_384;
const EMPTY_U32 = new Uint32Array(0);
const EMPTY_U8 = new Uint8Array(0);
const UTF8_DECODER = new TextDecoder("utf-8");
const HEX_CHARS = "0123456789abcdef";

function wordLE(s: string, off: number): number {
  return (
    s.charCodeAt(off) |
    (s.charCodeAt(off + 1) << 8) |
    (s.charCodeAt(off + 2) << 16) |
    (s.charCodeAt(off + 3) << 24)
  );
}

// Canonical search.jsonl line literals:
// {"number":"...","ref":"dm-...","schemaVersion":1,"scopes":[...],"searchKey":"...","type":"1","years":{...}}
const M_NUM0 = wordLE('{"nu', 0);
const M_NUM1 = wordLE("mber", 0);
const M_REF0 = wordLE('","r', 0);
const M_REF1 = wordLE('ef":', 0);
const M_REF2 = wordLE('"dm-', 0);
const M_SC0 = wordLE('","s', 0);
const M_SC1 = wordLE("chem", 0);
const M_SC2 = wordLE("aVer", 0);
const M_SC3 = wordLE("sion", 0);
const M_SC4 = wordLE('":1,', 0);
const M_SC5 = wordLE('"sco', 0);
const M_SC6 = wordLE('pes"', 0);
const M_SK0 = wordLE('],"s', 0);
const M_SK1 = wordLE("earc", 0);
const M_SK2 = wordLE("hKey", 0);
const M_TY0 = wordLE('","t', 0);
const M_TY1 = wordLE('ype"', 0);
const M_YR0 = wordLE('","y', 0);
const M_YR1 = wordLE("ears", 0);
const M_RO0 = wordLE('":{"', 0);
const M_RO1 = wordLE("rows", 0);
const M_SP0 = wordLE(',"sp', 0);
const M_SP1 = wordLE("endi", 0);
const M_SP2 = wordLE('ng":', 0);

const HEX_VAL = new Uint8Array(256);
HEX_VAL.fill(255);
for (let i = 0; i < 10; i += 1) HEX_VAL[48 + i] = i;
for (let i = 0; i < 6; i += 1) HEX_VAL[97 + i] = 10 + i;

export type MdsFallbackCandidate = Readonly<{
  schemaVersion: 1;
  ref: string;
  type: "1" | "2";
  number: string;
  searchKey: string;
  scopes: readonly number[];
  years: Readonly<Record<string, Readonly<{ rows: number; spending: string }>>>;
}>;

export type MdsParsedColumns = {
  count: number;
  skBuf: Buffer; // 0x00-separated searchKeys in original order for C++ SIMD Buffer.indexOf
  skOff: Uint32Array; // skOff[doc]..skOff[doc+1]-1 (excl trailing 0x00)
  typeArr: Uint8Array; // 1 or 2
  yearMask: Uint32Array;
  yearList: string[];
  refBytes: Uint8Array; // 10 bytes per doc
  numBuf: Uint8Array;
  numOff: Uint32Array;
  numVal: Float64Array;
  totalCents: Float64Array;
  largeTotalCents: Map<number, bigint> | null;
  scopeData: Uint16Array;
  scopeOff: Uint32Array;
  yearEntryOff: Uint32Array;
  yearEntryYearIdx: Uint16Array;
  yearEntryRows: Uint32Array;
  yearEntryCents: Float64Array;
  yearEntryLargeSpending: Map<number, string> | null;
  scopesSorted: boolean;
};

export type MdsCompactSearchIndex = Readonly<{
  count: number;
  skBuf: Buffer;
  skOff: Uint32Array;
  pageTable: Uint32Array;
  typeArr: Uint8Array;
  yearMask: Uint32Array;
  yearList: readonly string[];
  yearToIdx: ReadonlyMap<number, number>;
  refBytes: Uint8Array;
  numBuf: Uint8Array;
  numOff: Uint32Array;
  numVal: Float64Array;
  totalCents: Float64Array;
  largeTotalCents: Map<number, bigint> | null;
  scopeData: Uint16Array;
  scopeOff: Uint32Array;
  yearEntryOff: Uint32Array;
  yearEntryYearIdx: Uint16Array;
  yearEntryRows: Uint32Array;
  yearEntryCents: Float64Array;
  yearEntryLargeSpending: Map<number, string> | null;
  scopesSorted: boolean;
  digitCounts: Uint32Array;
  digitByteOff: Uint32Array;
  digitPostings: Uint8Array;
  // Byte-bounded cache of unfiltered match sets per folded query
  unfilteredCache: ArtifactCache<Readonly<{ docs: Uint32Array; flags: Uint8Array }>>;
}>;

function growBuffer(buf: Buffer, minCap: number): Buffer<ArrayBuffer> {
  let cap = buf.length || 4096;
  while (cap < minCap) cap = Math.ceil(cap * 1.5);
  const next = Buffer.allocUnsafe(cap);
  buf.copy(next, 0, 0, buf.length);
  return next;
}

function growUint16(buf: Uint16Array, minCap: number): Uint16Array<ArrayBuffer> {
  let cap = buf.length || 1024;
  while (cap < minCap) cap = Math.ceil(cap * 1.5);
  const next = new Uint16Array(cap);
  next.set(buf);
  return next;
}

function growFloat64(buf: Float64Array, minCap: number): Float64Array<ArrayBuffer> {
  let cap = buf.length || 1024;
  while (cap < minCap) cap = Math.ceil(cap * 1.5);
  const next = new Float64Array(cap);
  next.set(buf);
  return next;
}

function parseMoneyCentsFast(u8: Uint8Array, start: number, end: number): number {
  let p = start;
  let neg = false;
  if (u8[p] === 45) {
    neg = true;
    p += 1;
  }
  const intEnd = end - 3;
  let whole = 0;
  for (let i = p; i < intEnd; i += 1) {
    whole = whole * 10 + (u8[i] - 48);
  }
  const cents = whole * 100 + (u8[end - 2] - 48) * 10 + (u8[end - 1] - 48);
  return neg ? -cents : cents;
}

const BIGINT_ZERO = BigInt(0);
const BIGINT_HUNDRED = BigInt(100);
const BIGINT_MIN_SAFE = BigInt(-9_007_199_254_740_991);
const BIGINT_MAX_SAFE = BigInt(9_007_199_254_740_991);

function moneyCentsBigInt(value: string): bigint {
  const dot = value.indexOf(".");
  const whole = value.slice(0, dot);
  const frac = value.slice(dot + 1);
  return BigInt(whole) * BIGINT_HUNDRED + BigInt(whole.charCodeAt(0) === 45 ? `-${frac}` : frac);
}

export function formatEuroCents(cents: number): string {
  const neg = cents < 0 || Object.is(cents, -0);
  const mag = neg ? -cents : cents;
  const whole = Math.floor(mag / 100);
  const frac = mag - whole * 100;
  const fracStr = frac < 10 ? `0${frac}` : String(frac);
  return neg ? `-${whole}.${fracStr}` : `${whole}.${fracStr}`;
}

export function decodeRefHex(refBytes: Uint8Array, doc: number): string {
  const base = doc * 10;
  let out = "dm-";
  for (let i = 0; i < 10; i += 1) {
    const b = refBytes[base + i];
    out += HEX_CHARS[b >>> 4] + HEX_CHARS[b & 15];
  }
  return out;
}

export function decodeRefPrefix(refBytes: Uint8Array, doc: number): string {
  const b = refBytes[doc * 10];
  return HEX_CHARS[b >>> 4] + HEX_CHARS[b & 15];
}

export function decodeAsciiSlice(buf: Uint8Array, start: number, end: number): string {
  let s = "";
  for (let i = start; i < end; i += 1) s += String.fromCharCode(buf[i]);
  return s;
}

/**
 * Step 1: Parse gunzipped medical-device search.jsonl directly into 0x00-separated
 * SIMD skBuf and compact TypedArrays, yielding every 4,096 records so cold start
 * never blocks the event loop.
 */
export async function parseMdsSearchColumns(
  raw: Buffer,
  expectedRecords: number,
  scopeCount: number,
  validateFallback: (value: unknown) => MdsFallbackCandidate,
): Promise<MdsParsedColumns> {
  const u8 = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const rawLen = u8.length;
  const initCap = Math.max(expectedRecords, 64);

  let skBuf = Buffer.allocUnsafe(Math.max(4096, Math.ceil(rawLen * 0.295) + initCap));
  let skOff = new Uint32Array(initCap + 1);
  let typeArr = new Uint8Array(initCap);
  let yearMask = new Uint32Array(initCap);
  let refBytes = new Uint8Array(initCap * 10);
  let numBuf = new Uint8Array(Math.max(1024, initCap * 8));
  let numOff = new Uint32Array(initCap + 1);
  let numVal = new Float64Array(initCap);
  let totalCents = new Float64Array(initCap);
  let largeTotalCents: Map<number, bigint> | null = null;

  let scopeData = new Uint16Array(Math.max(1024, initCap * 14));
  let scopeOff = new Uint32Array(initCap + 1);
  let yearEntryOff = new Uint32Array(initCap + 1);
  let yearEntryYearIdx = new Uint16Array(Math.max(1024, initCap * 3));
  let yearEntryRows = new Uint32Array(Math.max(1024, initCap * 3));
  let yearEntryCents = new Float64Array(Math.max(1024, initCap * 3));
  let yearEntryLargeSpending: Map<number, string> | null = null;

  const yearList: string[] = [];
  const yearStrToIdx = new Map<string, number>();
  const yearNumToIdx = new Int16Array(100);
  yearNumToIdx.fill(-1);

  const getYearIdx = (yrStr: string, yrMod100: number): number => {
    if (yrMod100 >= 0 && yrMod100 < 100) {
      const existing = yearNumToIdx[yrMod100];
      if (existing >= 0) return existing;
      const idx = yearList.length;
      yearList.push(yrStr);
      yearStrToIdx.set(yrStr, idx);
      yearNumToIdx[yrMod100] = idx;
      return idx;
    }
    let idx = yearStrToIdx.get(yrStr);
    if (idx === undefined) {
      idx = yearList.length;
      yearList.push(yrStr);
      yearStrToIdx.set(yrStr, idx);
    }
    return idx;
  };

  let skPos = 0;
  let numPos = 0;
  let scopePos = 0;
  let yEntryPos = 0;
  let doc = 0;
  let pos = 0;
  let capacity = initCap;
  let scopesSorted = true;

  let tmpScopes = new Uint16Array(1024);
  const tmpYearIdx = new Uint16Array(64);
  const tmpYearRows = new Uint32Array(64);
  const tmpYearCents = new Float64Array(64);

  while (pos < rawLen) {
    if (doc > 0 && (doc & (PARSE_YIELD_ROWS - 1)) === 0) {
      await setImmediate();
    }
    if (doc >= capacity) {
      const nextCap = capacity * 2;
      skOff = growUint32(skOff, nextCap + 1);
      typeArr = growUint8(typeArr, nextCap);
      yearMask = growUint32(yearMask, nextCap);
      refBytes = growUint8(refBytes, nextCap * 10);
      numOff = growUint32(numOff, nextCap + 1);
      numVal = growFloat64(numVal, nextCap);
      totalCents = growFloat64(totalCents, nextCap);
      scopeOff = growUint32(scopeOff, nextCap + 1);
      yearEntryOff = growUint32(yearEntryOff, nextCap + 1);
      capacity = nextCap;
    }

    let fastOk = false;

    if (
      pos + 115 <= rawLen &&
      dv.getInt32(pos, true) === M_NUM0 &&
      dv.getInt32(pos + 4, true) === M_NUM1 &&
      u8[pos + 8] === 34 &&
      u8[pos + 9] === 58 &&
      u8[pos + 10] === 34
    ) {
      let p = pos + 11;
      const ns = p;
      let nVal = 0;
      let nDigits = 0;
      while (p < rawLen) {
        const c = u8[p];
        if (c < 48 || c > 57) break;
        nVal = nVal * 10 + (c - 48);
        nDigits += 1;
        p += 1;
      }
      const ne = p;
      if (
        nDigits > 0 &&
        nDigits <= 15 &&
        p + 62 <= rawLen &&
        dv.getInt32(p, true) === M_REF0 &&
        dv.getInt32(p + 4, true) === M_REF1 &&
        dv.getInt32(p + 8, true) === M_REF2
      ) {
        p += 12;
        const refStart = p;
        let refOk = true;
        for (let k = 0; k < 20; k += 1) {
          if (HEX_VAL[u8[p + k]] === 255) {
            refOk = false;
            break;
          }
        }
        p += 20;
        if (
          refOk &&
          dv.getInt32(p, true) === M_SC0 &&
          dv.getInt32(p + 4, true) === M_SC1 &&
          dv.getInt32(p + 8, true) === M_SC2 &&
          dv.getInt32(p + 12, true) === M_SC3 &&
          dv.getInt32(p + 16, true) === M_SC4 &&
          dv.getInt32(p + 20, true) === M_SC5 &&
          dv.getInt32(p + 24, true) === M_SC6 &&
          u8[p + 28] === 58 &&
          u8[p + 29] === 91
        ) {
          p += 30;
          let scLen = 0;
          let scopesOk = true;
          if (p < rawLen && u8[p] !== 93) {
            while (true) {
              if (p >= rawLen) {
                scopesOk = false;
                break;
              }
              let sid = -1;
              const c0 = u8[p];
              if (c0 === 48) {
                p += 1;
                if (p < rawLen && (u8[p] < 48 || u8[p] > 57)) sid = 0;
              } else if (c0 >= 49 && c0 <= 57) {
                sid = c0 - 48;
                p += 1;
                while (p < rawLen && u8[p] >= 48 && u8[p] <= 57) {
                  sid = sid * 10 + (u8[p] - 48);
                  p += 1;
                }
              }
              if (sid < 0 || sid > 65535) {
                scopesOk = false;
                break;
              }
              if (sid >= scopeCount) {
                throw new Error("Scope ricerca fuori indice");
              }
              if (scLen > 0 && sid < tmpScopes[scLen - 1]) scopesSorted = false;
              if (scLen >= tmpScopes.length) tmpScopes = growUint16(tmpScopes, scLen * 2);
              tmpScopes[scLen++] = sid;
              if (p < rawLen && u8[p] === 44) {
                p += 1;
                continue;
              }
              break;
            }
          }
          if (
            scopesOk &&
            p + 15 <= rawLen &&
            dv.getInt32(p, true) === M_SK0 &&
            dv.getInt32(p + 4, true) === M_SK1 &&
            dv.getInt32(p + 8, true) === M_SK2 &&
            u8[p + 12] === 34 &&
            u8[p + 13] === 58 &&
            u8[p + 14] === 34
          ) {
            p += 15;
            const sks = p;
            while (p < rawLen) {
              const c = u8[p];
              if (c === 34 || c === 92 || c < 32) break;
              p += 1;
            }
            const ske = p;
            const skLen = ske - sks;
            if (
              p + 25 <= rawLen &&
              u8[p] === 34 &&
              skLen <= 7000 &&
              dv.getInt32(p, true) === M_TY0 &&
              dv.getInt32(p + 4, true) === M_TY1 &&
              u8[p + 8] === 58 &&
              u8[p + 9] === 34 &&
              (u8[p + 10] === 49 || u8[p + 10] === 50)
            ) {
              const typeCode = u8[p + 10] - 48;
              p += 11;
              if (
                p + 12 <= rawLen &&
                dv.getInt32(p, true) === M_YR0 &&
                dv.getInt32(p + 4, true) === M_YR1 &&
                u8[p + 8] === 34 &&
                u8[p + 9] === 58 &&
                u8[p + 10] === 123
              ) {
                p += 11;
                let yCount = 0;
                let yMask = 0;
                let sumCents = 0;
                let yearsOk = true;
                if (p < rawLen && u8[p] !== 125) {
                  while (true) {
                    if (
                      p + 31 > rawLen ||
                      u8[p] !== 34 ||
                      u8[p + 1] !== 50 ||
                      u8[p + 2] !== 48 ||
                      u8[p + 3] < 48 ||
                      u8[p + 3] > 57 ||
                      u8[p + 4] < 48 ||
                      u8[p + 4] > 57 ||
                      dv.getInt32(p + 5, true) !== M_RO0 ||
                      dv.getInt32(p + 9, true) !== M_RO1 ||
                      u8[p + 13] !== 34 ||
                      u8[p + 14] !== 58
                    ) {
                      yearsOk = false;
                      break;
                    }
                    const yMod = (u8[p + 3] - 48) * 10 + (u8[p + 4] - 48);
                    p += 15;
                    let yRows = -1;
                    const rc0 = u8[p];
                    if (rc0 === 48) {
                      p += 1;
                      if (p < rawLen && (u8[p] < 48 || u8[p] > 57)) yRows = 0;
                    } else if (rc0 >= 49 && rc0 <= 57) {
                      yRows = rc0 - 48;
                      p += 1;
                      while (p < rawLen && u8[p] >= 48 && u8[p] <= 57) {
                        yRows = yRows * 10 + (u8[p] - 48);
                        if (yRows > 0xffffffff) {
                          yRows = -1;
                          break;
                        }
                        p += 1;
                      }
                    }
                    if (
                      yRows < 0 ||
                      p + 14 > rawLen ||
                      dv.getInt32(p, true) !== M_SP0 ||
                      dv.getInt32(p + 4, true) !== M_SP1 ||
                      dv.getInt32(p + 8, true) !== M_SP2 ||
                      u8[p + 12] !== 34
                    ) {
                      yearsOk = false;
                      break;
                    }
                    p += 13;
                    const spS = p;
                    while (p < rawLen && u8[p] !== 34 && u8[p] !== 92 && u8[p] >= 32) p += 1;
                    const spE = p;
                    if (
                      p + 2 > rawLen ||
                      u8[p] !== 34 ||
                      u8[p + 1] !== 125 ||
                      spE - spS > 16 ||
                      !isMoneyBytes(u8, spS, spE)
                    ) {
                      yearsOk = false;
                      break;
                    }
                    const cents = parseMoneyCentsFast(u8, spS, spE);
                    if (Math.abs(cents) > 4_000_000_000_000_000 || yCount >= 32) {
                      yearsOk = false;
                      break;
                    }
                    let yIdx = yearNumToIdx[yMod];
                    if (yIdx < 0) yIdx = getYearIdx(`20${yMod < 10 ? "0" : ""}${yMod}`, yMod);
                    if (yIdx >= 31) {
                      yearsOk = false;
                      break;
                    }
                    tmpYearIdx[yCount] = yIdx;
                    tmpYearRows[yCount] = yRows;
                    tmpYearCents[yCount] = cents;
                    yMask |= 1 << yIdx;
                    sumCents += cents;
                    yCount += 1;
                    p += 2;
                    if (p < rawLen && u8[p] === 44) {
                      p += 1;
                      continue;
                    }
                    break;
                  }
                }

                if (yearsOk && p + 2 < rawLen && u8[p] === 125 && u8[p + 1] === 125 && u8[p + 2] === 10) {
                  fastOk = true;
                  const numNeed = numPos + nDigits;
                  if (numNeed > numBuf.length) numBuf = growUint8(numBuf, numNeed);
                  numOff[doc] = numPos;
                  for (let i = ns; i < ne; i += 1) numBuf[numPos++] = u8[i];
                  numVal[doc] = nVal;

                  const rb = doc * 10;
                  for (let k = 0; k < 10; k += 1) {
                    refBytes[rb + k] = (HEX_VAL[u8[refStart + k * 2]] << 4) | HEX_VAL[u8[refStart + k * 2 + 1]];
                  }

                  const skNeed = skPos + skLen + 1;
                  if (skNeed > skBuf.length) skBuf = growBuffer(skBuf, skNeed);
                  skOff[doc] = skPos;
                  for (let i = sks; i < ske; i += 1) skBuf[skPos++] = u8[i];
                  skBuf[skPos++] = 0;

                  typeArr[doc] = typeCode;
                  yearMask[doc] = yMask;
                  totalCents[doc] = sumCents;

                  const scNeed = scopePos + scLen;
                  if (scNeed > scopeData.length) scopeData = growUint16(scopeData, scNeed);
                  scopeOff[doc] = scopePos;
                  for (let i = 0; i < scLen; i += 1) scopeData[scopePos++] = tmpScopes[i];

                  const yeNeed = yEntryPos + yCount;
                  if (yeNeed > yearEntryYearIdx.length) {
                    yearEntryYearIdx = growUint16(yearEntryYearIdx, yeNeed);
                    yearEntryRows = growUint32(yearEntryRows, yeNeed);
                    yearEntryCents = growFloat64(yearEntryCents, yeNeed);
                  }
                  yearEntryOff[doc] = yEntryPos;
                  for (let i = 0; i < yCount; i += 1) {
                    yearEntryYearIdx[yEntryPos] = tmpYearIdx[i];
                    yearEntryRows[yEntryPos] = tmpYearRows[i];
                    yearEntryCents[yEntryPos] = tmpYearCents[i];
                    yEntryPos += 1;
                  }

                  doc += 1;
                  pos = p + 3;
                }
              }
            }
          }
        }
      }
    }

    if (!fastOk) {
      const nl = raw.indexOf(10, pos);
      if (nl < 0) throw new Error("Indice ricerca senza terminatore finale");
      const hit = validateFallback(JSON.parse(raw.toString("utf8", pos, nl)));
      for (let i = 0; i < hit.scopes.length; i += 1) {
        if (hit.scopes[i] >= scopeCount) throw new Error("Scope ricerca fuori indice");
      }

      const nb = Buffer.from(hit.number, "utf8");
      if (numPos + nb.length > numBuf.length) numBuf = growUint8(numBuf, numPos + nb.length);
      numOff[doc] = numPos;
      numBuf.set(nb, numPos);
      numPos += nb.length;
      numVal[doc] = Number(hit.number);

      const rb = doc * 10;
      for (let k = 0; k < 10; k += 1) {
        refBytes[rb + k] = (HEX_VAL[hit.ref.charCodeAt(3 + k * 2)] << 4) | HEX_VAL[hit.ref.charCodeAt(4 + k * 2)];
      }

      const skb = Buffer.from(hit.searchKey, "utf8");
      if (skPos + skb.length + 1 > skBuf.length) skBuf = growBuffer(skBuf, skPos + skb.length + 1);
      skOff[doc] = skPos;
      skb.copy(skBuf, skPos);
      skPos += skb.length;
      skBuf[skPos++] = 0;

      typeArr[doc] = hit.type === "1" ? 1 : 2;

      const scNeed = scopePos + hit.scopes.length;
      if (scNeed > scopeData.length) scopeData = growUint16(scopeData, scNeed);
      scopeOff[doc] = scopePos;
      for (let i = 0; i < hit.scopes.length; i += 1) {
        if (i > 0 && hit.scopes[i] < hit.scopes[i - 1]) scopesSorted = false;
        scopeData[scopePos++] = hit.scopes[i];
      }

      const yEntries = Object.entries(hit.years);
      const yeNeed = yEntryPos + yEntries.length;
      if (yeNeed > yearEntryYearIdx.length) {
        yearEntryYearIdx = growUint16(yearEntryYearIdx, yeNeed);
        yearEntryRows = growUint32(yearEntryRows, yeNeed);
        yearEntryCents = growFloat64(yearEntryCents, yeNeed);
      }
      yearEntryOff[doc] = yEntryPos;
      let yMask = 0;
      let sumBig = BIGINT_ZERO;
      for (const [yr, summary] of yEntries) {
        const yrNum = Number(yr);
        const yIdx = getYearIdx(yr, yrNum >= 2000 && yrNum < 2100 ? yrNum - 2000 : -1);
        if (yIdx >= 65_535) throw new Error("Troppi anni distinti nell'indice dispositivi.");
        // Keep fast 31-bit bitmask for the first 31 distinct years; years >= 31 are checked via yearEntryYearIdx.
        if (yIdx < 31) yMask |= 1 << yIdx;
        const cBig = moneyCentsBigInt(summary.spending);
        sumBig += cBig;
        yearEntryYearIdx[yEntryPos] = yIdx;
        yearEntryRows[yEntryPos] = summary.rows;
        if (cBig >= BIGINT_MIN_SAFE && cBig <= BIGINT_MAX_SAFE) {
          yearEntryCents[yEntryPos] =
            cBig === BIGINT_ZERO && summary.spending.startsWith("-") ? -0 : Number(cBig);
        } else {
          yearEntryCents[yEntryPos] = Number.NaN;
          if (!yearEntryLargeSpending) yearEntryLargeSpending = new Map();
          yearEntryLargeSpending.set(yEntryPos, summary.spending);
        }
        yEntryPos += 1;
      }
      yearMask[doc] = yMask;
      if (sumBig >= BIGINT_MIN_SAFE && sumBig <= BIGINT_MAX_SAFE) {
        totalCents[doc] = Number(sumBig);
      } else {
        totalCents[doc] = Number(sumBig);
        if (!largeTotalCents) largeTotalCents = new Map();
        largeTotalCents.set(doc, sumBig);
      }

      doc += 1;
      pos = nl + 1;
    }
  }

  if (doc !== expectedRecords) {
    throw new Error("Conteggio ricerca divergente");
  }

  skOff[doc] = skPos;
  numOff[doc] = numPos;
  scopeOff[doc] = scopePos;
  yearEntryOff[doc] = yEntryPos;

  return {
    count: doc,
    skBuf: skBuf.subarray(0, skPos),
    skOff,
    typeArr,
    yearMask,
    yearList,
    refBytes,
    numBuf,
    numOff,
    numVal,
    totalCents,
    largeTotalCents,
    scopeData,
    scopeOff,
    yearEntryOff,
    yearEntryYearIdx,
    yearEntryRows,
    yearEntryCents,
    yearEntryLargeSpending,
    scopesSorted,
  };
}

async function buildDigitCsr(
  count: number,
  skBuf: Buffer,
  skOff: Uint32Array,
): Promise<{ digitCounts: Uint32Array; digitByteOff: Uint32Array; digitPostings: Uint8Array }> {
  const u8 = new Uint8Array(skBuf.buffer, skBuf.byteOffset, skBuf.byteLength);
  const digitCounts = new Uint32Array(DIGIT_TRIGRAM_SPACE);
  const byteLens = new Uint32Array(DIGIT_TRIGRAM_SPACE);
  const lastDoc = new Uint32Array(DIGIT_TRIGRAM_SPACE);
  let totalBytes = 0;

  for (let d = 0; d < count; d += 1) {
    if (d > 0 && (d & (CSR_YIELD_ROWS - 1)) === 0) await setImmediate();
    const s = skOff[d];
    const e = skOff[d + 1] - 1;
    const d1 = d + 1;
    let run = 0;
    let a = 0;
    let b = 0;
    for (let i = s; i < e; i += 1) {
      const ch = u8[i];
      if (ch < 48 || ch > 57) {
        run = 0;
        continue;
      }
      const c = ch - 48;
      if (run < 2) {
        a = b;
        b = c;
        run += 1;
      } else {
        const tri = a * 100 + b * 10 + c;
        a = b;
        b = c;
        const prev = lastDoc[tri];
        if (prev !== d1) {
          const delta = d1 - prev;
          lastDoc[tri] = d1;
          const bl = delta < 128 ? 1 : delta < 16384 ? 2 : 3;
          digitCounts[tri] += 1;
          byteLens[tri] += bl;
          totalBytes += bl;
        }
      }
    }
  }

  const digitByteOff = new Uint32Array(DIGIT_TRIGRAM_SPACE + 1);
  for (let i = 0; i < DIGIT_TRIGRAM_SPACE; i += 1) {
    digitByteOff[i + 1] = digitByteOff[i] + byteLens[i];
  }
  const digitPostings = new Uint8Array(totalBytes);
  const cursor = digitByteOff.slice(0, DIGIT_TRIGRAM_SPACE);
  lastDoc.fill(0);

  for (let d = 0; d < count; d += 1) {
    if (d > 0 && (d & (CSR_YIELD_ROWS - 1)) === 0) await setImmediate();
    const s = skOff[d];
    const e = skOff[d + 1] - 1;
    const d1 = d + 1;
    let run = 0;
    let a = 0;
    let b = 0;
    for (let i = s; i < e; i += 1) {
      const ch = u8[i];
      if (ch < 48 || ch > 57) {
        run = 0;
        continue;
      }
      const c = ch - 48;
      if (run < 2) {
        a = b;
        b = c;
        run += 1;
      } else {
        const tri = a * 100 + b * 10 + c;
        a = b;
        b = c;
        const prev = lastDoc[tri];
        if (prev !== d1) {
          const delta = d1 - prev;
          lastDoc[tri] = d1;
          let co = cursor[tri];
          if (delta < 128) digitPostings[co++] = delta;
          else if (delta < 16384) {
            digitPostings[co++] = (delta & 127) | 128;
            digitPostings[co++] = delta >>> 7;
          } else {
            digitPostings[co++] = (delta & 127) | 128;
            digitPostings[co++] = ((delta >>> 7) & 127) | 128;
            digitPostings[co++] = delta >>> 14;
          }
          cursor[tri] = co;
        }
      }
    }
  }

  return { digitCounts, digitByteOff, digitPostings };
}

/**
 * Step 2: Build 256-byte SIMD page table and lightweight 3-digit CSR (~3.6 MB)
 * with periodic event-loop yields so cold index construction stays responsive.
 */
export async function buildMdsCompactSearchIndex(cols: MdsParsedColumns): Promise<MdsCompactSearchIndex> {
  const { count, skBuf, skOff, yearList } = cols;
  const skLen = skBuf.length;

  const pageTable = new Uint32Array((skLen >>> 8) + 2);
  let curDoc = 0;
  for (let pg = 0; pg < pageTable.length; pg += 1) {
    const bytePos = pg << 8;
    while (curDoc + 1 < count && skOff[curDoc + 1] <= bytePos) curDoc += 1;
    pageTable[pg] = curDoc;
  }

  const yearToIdx = new Map<number, number>();
  for (let i = 0; i < yearList.length; i += 1) {
    yearToIdx.set(Number(yearList[i]), i);
  }

  const { digitCounts, digitByteOff, digitPostings } = await buildDigitCsr(count, skBuf, skOff);

  return {
    ...cols,
    pageTable,
    yearToIdx,
    digitCounts,
    digitByteOff,
    digitPostings,
    unfilteredCache: new ArtifactCache(MAX_MATCH_CACHE_ENTRIES, MAX_MATCH_CACHE_BYTES),
  };
}

function numEqualsBytes(index: MdsCompactSearchIndex, doc: number, qBytes: Uint8Array): boolean {
  const s = index.numOff[doc];
  const e = index.numOff[doc + 1];
  if (e - s !== qBytes.length) return false;
  const numBuf = index.numBuf;
  for (let i = 0; i < qBytes.length; i += 1) {
    if (numBuf[s + i] !== qBytes[i]) return false;
  }
  return true;
}

/** Compare two docs by (score ASC, totalCents DESC, type ASC, number numeric ASC, ref ASC). */
function compareDocsWithScore(
  index: MdsCompactSearchIndex,
  docA: number,
  scoreA: number,
  docB: number,
  scoreB: number,
): number {
  if (scoreA !== scoreB) return scoreA - scoreB;
  const large = index.largeTotalCents;
  if (large !== null) {
    const sa = large.get(docA) ?? BigInt(index.totalCents[docA]);
    const sb = large.get(docB) ?? BigInt(index.totalCents[docB]);
    if (sa !== sb) return sa > sb ? -1 : 1;
  } else {
    const sa = index.totalCents[docA];
    const sb = index.totalCents[docB];
    if (sa !== sb) return sa > sb ? -1 : 1;
  }
  const ta = index.typeArr[docA];
  const tb = index.typeArr[docB];
  if (ta !== tb) return ta - tb;
  const na = index.numVal[docA];
  const nb = index.numVal[docB];
  if (na !== nb) return na - nb;
  const nLenA = index.numOff[docA + 1] - index.numOff[docA];
  const nLenB = index.numOff[docB + 1] - index.numOff[docB];
  if (nLenA !== nLenB || na > 9_007_199_254_740_991) {
    const sA = decodeAsciiSlice(index.numBuf, index.numOff[docA], index.numOff[docA + 1]);
    const sB = decodeAsciiSlice(index.numBuf, index.numOff[docB], index.numOff[docB + 1]);
    const cmp = sA.localeCompare(sB, "en", { numeric: true });
    if (cmp !== 0) return cmp;
  }
  const ra = docA * 10;
  const rb = docB * 10;
  const refBytes = index.refBytes;
  for (let k = 0; k < 10; k += 1) {
    const diff = refBytes[ra + k] - refBytes[rb + k];
    if (diff !== 0) return diff;
  }
  return 0;
}

function findUnfilteredMatches(
  index: MdsCompactSearchIndex,
  folded: string,
): Readonly<{ docs: Uint32Array; flags: Uint8Array }> {
  const cached = index.unfilteredCache.get(folded);
  if (cached) return cached;

  const { skBuf, skOff, pageTable, digitCounts, digitByteOff, digitPostings } = index;
  const qBytes = asciiToBytes(folded);
  const qLen = qBytes.length;
  const isDigitsFolded = isDigitsStr(folded);

  let bestDigitTri = -1;
  let bestDigitCnt = 0x7fffffff;
  let zeroDigit = false;
  for (let i = 0; i + 2 < qLen; i += 1) {
    const a = qBytes[i] - 48;
    const b = qBytes[i + 1] - 48;
    const c = qBytes[i + 2] - 48;
    if ((a | b | c) >= 0 && a <= 9 && b <= 9 && c <= 9) {
      const tri = a * 100 + b * 10 + c;
      const cnt = digitCounts[tri];
      if (cnt === 0) {
        zeroDigit = true;
        break;
      }
      if (cnt < bestDigitCnt) {
        bestDigitCnt = cnt;
        bestDigitTri = tri;
      }
    }
  }

  if (zeroDigit) {
    const res = { docs: EMPTY_U32, flags: EMPTY_U8 };
    index.unfilteredCache.set(folded, res, folded.length * 2 + 64);
    return res;
  }

  const outDocs: number[] = [];
  const outFlags: number[] = []; // score: 0 = exact num, 1 = prefix, 2 = substring

  if (bestDigitTri >= 0 && bestDigitCnt < 25_000) {
    const q0 = qBytes[0];
    const lastIdx = qLen - 1;
    const qLast = qBytes[lastIdx];
    let co = digitByteOff[bestDigitTri];
    const cEnd = digitByteOff[bestDigitTri + 1];
    let prev = 0;
    while (co < cEnd) {
      let delta = digitPostings[co++];
      if (delta >= 128) {
        const b1 = digitPostings[co++];
        delta = (delta & 127) | ((b1 & 127) << 7);
        if (b1 >= 128) delta |= digitPostings[co++] << 14;
      }
      prev += delta;
      const d = prev - 1;
      const s = skOff[d];
      const e = skOff[d + 1] - 1;
      if (e - s < qLen) continue;

      let matchKind = -1;
      if (skBuf[s] === q0 && skBuf[s + lastIdx] === qLast) {
        let ok = true;
        for (let j = 1; j < lastIdx; j += 1) {
          if (skBuf[s + j] !== qBytes[j]) {
            ok = false;
            break;
          }
        }
        if (ok) matchKind = 1;
      }
      if (matchKind < 0) {
        const lim = e - qLen;
        for (let i = s + 1; i <= lim; i += 1) {
          if (skBuf[i] === q0 && skBuf[i + lastIdx] === qLast) {
            let ok = true;
            for (let j = 1; j < lastIdx; j += 1) {
              if (skBuf[i + j] !== qBytes[j]) {
                ok = false;
                break;
              }
            }
            if (ok) {
              matchKind = 2;
              break;
            }
          }
        }
      }
      if (matchKind < 0) continue;
      if (isDigitsFolded && numEqualsBytes(index, d, qBytes)) matchKind = 0;
      outDocs.push(d);
      outFlags.push(matchKind);
    }
  } else {
    const qBuf = Buffer.from(qBytes.buffer, qBytes.byteOffset, qBytes.byteLength);
    let p = 0;
    const totalLen = skBuf.length;
    while (p < totalLen) {
      const idx = skBuf.indexOf(qBuf, p);
      if (idx < 0) break;
      let d = pageTable[idx >>> 8];
      while (skOff[d + 1] <= idx) d += 1;
      let score = idx === skOff[d] ? 1 : 2;
      if (isDigitsFolded && numEqualsBytes(index, d, qBytes)) score = 0;
      outDocs.push(d);
      outFlags.push(score);
      p = skOff[d + 1];
    }
  }

  const res = { docs: Uint32Array.from(outDocs), flags: Uint8Array.from(outFlags) };
  index.unfilteredCache.set(
    folded,
    res,
    res.docs.byteLength + res.flags.byteLength + folded.length * 2 + 128,
  );
  return res;
}

function hasYearEntry(
  yearEntryYearIdx: Uint16Array,
  yearEntryOff: Uint32Array,
  doc: number,
  targetYearIdx: number,
): boolean {
  const start = yearEntryOff[doc];
  const end = yearEntryOff[doc + 1];
  for (let i = start; i < end; i += 1) {
    if (yearEntryYearIdx[i] === targetYearIdx) return true;
  }
  return false;
}

function hasSingleScope(scopeData: Uint16Array, s: number, e: number, target: number, sorted: boolean): boolean {
  if (!sorted) {
    for (let i = s; i < e; i += 1) {
      if (scopeData[i] === target) return true;
    }
    return false;
  }
  let lo = s;
  let hi = e - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const v = scopeData[mid];
    if (v === target) return true;
    if (v < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

function hasAnyScopeBitset(scopeData: Uint16Array, s: number, e: number, bitset: Uint32Array): boolean {
  for (let i = s; i < e; i += 1) {
    const id = scopeData[i];
    if ((bitset[id >>> 5] & (1 << (id & 31))) !== 0) return true;
  }
  return false;
}

export type MdsPageOutcome = Readonly<{
  pageDocs: Uint32Array;
  matched: number;
  requiresType: boolean;
}>;

/**
 * Filter matching docs and select exact [start, start + size) slice using an O(M log K)
 * binary max-heap (only sorting the top K elements!) when K is small, or full sort otherwise.
 */
export function queryMdsCompactPage(
  index: MdsCompactSearchIndex,
  query: string,
  folded: string,
  typeCode: number,
  year: number | null,
  singleScopeId: number,
  scopeBitset: Uint32Array | null,
  start: number,
  size: number,
): MdsPageOutcome {
  const targetYearIdx = year === null ? -1 : index.yearToIdx.get(year) ?? -2;
  if (targetYearIdx === -2) {
    return { pageDocs: EMPTY_U32, matched: 0, requiresType: false };
  }
  const yearBit = targetYearIdx >= 0 && targetYearIdx < 31 ? 1 << targetYearIdx : 0;
  const checkYearScan = targetYearIdx >= 31;

  const { docs, flags } = findUnfilteredMatches(index, folded);
  const totalUnfiltered = docs.length;
  if (totalUnfiltered === 0) {
    return { pageDocs: EMPTY_U32, matched: 0, requiresType: false };
  }

  const checkExactQuery = typeCode === 0 && isDigitsStr(query);
  const queryBytes = checkExactQuery ? asciiToBytes(query) : null;
  const { typeArr, yearMask, yearEntryOff, yearEntryYearIdx, scopeData, scopeOff, scopesSorted } = index;
  const hasFilter = typeCode !== 0 || targetYearIdx >= 0 || singleScopeId >= 0 || scopeBitset !== null;

  const need = start + size;
  const useHeap = need > 0 && need <= 256;

  // Binary max-heap of worst-at-root for O(M log need) top-K selection
  const heapDoc = useHeap ? new Uint32Array(need) : EMPTY_U32;
  const heapScore = useHeap ? new Uint8Array(need) : EMPTY_U8;
  let heapLen = 0;

  const allDocs: number[] | null = useHeap ? null : [];
  const allScores: number[] | null = useHeap ? null : [];

  let matched = 0;
  let exactTypeMask = 0;

  for (let i = 0; i < totalUnfiltered; i += 1) {
    const d = docs[i];
    if (hasFilter) {
      if (typeCode !== 0 && typeArr[d] !== typeCode) continue;
      if (yearBit !== 0) {
        if ((yearMask[d] & yearBit) === 0) continue;
      } else if (checkYearScan) {
        if (!hasYearEntry(yearEntryYearIdx, yearEntryOff, d, targetYearIdx)) continue;
      }
      if (singleScopeId >= 0) {
        if (!hasSingleScope(scopeData, scopeOff[d], scopeOff[d + 1], singleScopeId, scopesSorted)) continue;
      } else if (scopeBitset !== null) {
        if (!hasAnyScopeBitset(scopeData, scopeOff[d], scopeOff[d + 1], scopeBitset)) continue;
      }
    }
    matched += 1;
    if (queryBytes !== null && numEqualsBytes(index, d, queryBytes)) {
      exactTypeMask |= typeArr[d];
    }
    const sc = flags[i];

    if (useHeap) {
      if (heapLen < need) {
        let cur = heapLen++;
        heapDoc[cur] = d;
        heapScore[cur] = sc;
        // Sift up (max-heap: parent >= child in compareDocsWithScore order)
        while (cur > 0) {
          const parent = (cur - 1) >>> 1;
          if (compareDocsWithScore(index, heapDoc[cur], heapScore[cur], heapDoc[parent], heapScore[parent]) > 0) {
            const td = heapDoc[parent];
            const ts = heapScore[parent];
            heapDoc[parent] = heapDoc[cur];
            heapScore[parent] = heapScore[cur];
            heapDoc[cur] = td;
            heapScore[cur] = ts;
            cur = parent;
          } else {
            break;
          }
        }
      } else if (compareDocsWithScore(index, d, sc, heapDoc[0], heapScore[0]) < 0) {
        // Better than worst element in heap -> replace root and sift down
        heapDoc[0] = d;
        heapScore[0] = sc;
        let cur = 0;
        while (true) {
          const left = (cur << 1) + 1;
          if (left >= heapLen) break;
          const right = left + 1;
          let worst = left;
          if (
            right < heapLen &&
            compareDocsWithScore(index, heapDoc[right], heapScore[right], heapDoc[left], heapScore[left]) > 0
          ) {
            worst = right;
          }
          if (compareDocsWithScore(index, heapDoc[worst], heapScore[worst], heapDoc[cur], heapScore[cur]) > 0) {
            const td = heapDoc[cur];
            const ts = heapScore[cur];
            heapDoc[cur] = heapDoc[worst];
            heapScore[cur] = heapScore[worst];
            heapDoc[worst] = td;
            heapScore[worst] = ts;
            cur = worst;
          } else {
            break;
          }
        }
      }
    } else {
      allDocs!.push(d);
      allScores!.push(sc);
    }
  }

  if (start >= matched) {
    return { pageDocs: EMPTY_U32, matched, requiresType: exactTypeMask === 3 };
  }

  if (useHeap) {
    // Extract heap in sorted ascending order by popping worst from root to end
    const sorted = new Uint32Array(heapLen);
    const sDoc = heapDoc;
    const sScore = heapScore;
    let rem = heapLen;
    while (rem > 0) {
      rem -= 1;
      sorted[rem] = sDoc[0];
      if (rem === 0) break;
      sDoc[0] = sDoc[rem];
      sScore[0] = sScore[rem];
      let cur = 0;
      while (true) {
        const left = (cur << 1) + 1;
        if (left >= rem) break;
        const right = left + 1;
        let worst = left;
        if (
          right < rem &&
          compareDocsWithScore(index, sDoc[right], sScore[right], sDoc[left], sScore[left]) > 0
        ) {
          worst = right;
        }
        if (compareDocsWithScore(index, sDoc[worst], sScore[worst], sDoc[cur], sScore[cur]) > 0) {
          const td = sDoc[cur];
          const ts = sScore[cur];
          sDoc[cur] = sDoc[worst];
          sScore[cur] = sScore[worst];
          sDoc[worst] = td;
          sScore[worst] = ts;
          cur = worst;
        } else {
          break;
        }
      }
    }
    return {
      pageDocs: sorted.subarray(start, Math.min(start + size, heapLen)),
      matched,
      requiresType: exactTypeMask === 3,
    };
  }

  // Deep cursor pagination (>256): sort all matched indices
  const idxArr = new Uint32Array(matched);
  for (let i = 0; i < matched; i += 1) idxArr[i] = i;
  const dArr = allDocs!;
  const scArr = allScores!;
  idxArr.sort((ia, ib) => compareDocsWithScore(index, dArr[ia], scArr[ia], dArr[ib], scArr[ib]));
  const pageLen = Math.min(size, matched - start);
  const pageDocs = new Uint32Array(pageLen);
  for (let i = 0; i < pageLen; i += 1) pageDocs[i] = dArr[idxArr[start + i]];
  return { pageDocs, matched, requiresType: exactTypeMask === 3 };
}

export function materializeMdsSearchCandidate(index: MdsCompactSearchIndex, doc: number) {
  const sk = UTF8_DECODER.decode(index.skBuf.subarray(index.skOff[doc], index.skOff[doc + 1] - 1));
  const scStart = index.scopeOff[doc];
  const scEnd = index.scopeOff[doc + 1];
  const scopes = new Array<number>(scEnd - scStart);
  for (let i = scStart; i < scEnd; i += 1) scopes[i - scStart] = index.scopeData[i];

  const years: Record<string, Readonly<{ rows: number; spending: string }>> = {};
  const ys = index.yearEntryOff[doc];
  const ye = index.yearEntryOff[doc + 1];
  for (let i = ys; i < ye; i += 1) {
    const yr = index.yearList[index.yearEntryYearIdx[i]];
    const large = index.yearEntryLargeSpending?.get(i);
    years[yr] = {
      rows: index.yearEntryRows[i],
      spending: large ?? formatEuroCents(index.yearEntryCents[i]),
    };
  }

  return {
    ref: decodeRefHex(index.refBytes, doc),
    searchKey: sk,
    scopes,
    years,
  };
}

const L_CATALOG = '{"catalog":';
const L_CLASS = ',"classification":';
const L_CLASS_LABEL = ',"classificationLabel":';
const L_FACTS = ',"facts":[';
const L_FACT_CO = '{"company":';
const L_FACT_CONAME = ',"companyName":';
const L_FACT_DS = ',"datasetId":';
const L_FACT_JS_MATCHED = ',"joinStatus":"matched"';
const L_FACT_JS_NOT_FOUND = ',"joinStatus":"not_found"';
const L_FACT_REG = ',"region":';
const L_FACT_SC = ',"sourceClassification":';
const L_FACT_SR = ',"sourceRow":';
const L_FACT_SP = ',"spending":"';
const L_FACT_YR = ',"year":';
const L_MFR = ',"manufacturer":';
const L_NAME = ',"name":';
const L_NUM = ',"number":"';
const L_REF = ',"ref":"dm-';
const L_REG_ID = ',"registryRecordId":';
const L_ROLE = ',"role":';
const L_ROLE_FAB = '"fabbricante"';
const L_ROLE_ASS = '"assemblatore"';
const L_SV_TYPE = ',"schemaVersion":1,"type":"';

function isHexByte(b: number): boolean {
  return (b >= 48 && b <= 57) || (b >= 65 && b <= 70) || (b >= 97 && b <= 102);
}

function scanJsonStringBytes(buf: Buffer, p: number, end: number, maxLen: number): number {
  if (p >= end || buf[p] !== 34) return -1;
  p += 1;
  const start = p;
  while (p < end) {
    const b = buf[p];
    if (b === 34) {
      return p - start <= maxLen ? p + 1 : -1;
    }
    if (b === 92) {
      p += 1;
      if (p >= end) return -1;
      const esc = buf[p];
      if (
        esc === 34 || esc === 92 || esc === 47 ||
        esc === 98 || esc === 102 || esc === 110 || esc === 114 || esc === 116
      ) {
        p += 1;
        continue;
      }
      if (
        esc === 117 &&
        p + 4 < end &&
        isHexByte(buf[p + 1]) &&
        isHexByte(buf[p + 2]) &&
        isHexByte(buf[p + 3]) &&
        isHexByte(buf[p + 4])
      ) {
        p += 5;
        continue;
      }
      return -1;
    }
    if (b < 0x20) return -1;
    p += 1;
  }
  return -1;
}

function scanNullableStringBytes(buf: Buffer, p: number, end: number, maxLen: number): number {
  if (p >= end) return -1;
  if (buf[p] === 110) {
    if (p + 4 <= end && buf[p + 1] === 117 && buf[p + 2] === 108 && buf[p + 3] === 108) {
      return p + 4;
    }
    return -1;
  }
  return scanJsonStringBytes(buf, p, end, maxLen);
}

function scanNonNegSafeIntBytes(buf: Buffer, p: number, end: number): number {
  if (p >= end) return -1;
  const first = buf[p];
  if (first === 48) {
    if (p + 1 < end && buf[p + 1] >= 48 && buf[p + 1] <= 57) return -1;
    return p + 1;
  }
  if (first < 49 || first > 57) return -1;
  const start = p;
  p += 1;
  while (p < end && buf[p] >= 48 && buf[p] <= 57) p += 1;
  // 15 digits is always <= 999_999_999_999_999 < Number.MAX_SAFE_INTEGER; longer falls back.
  if (p - start > 15) return -1;
  return p;
}

/**
 * Strip the heavy "facts":[...] arrays from a SHA-256-verified 3.2 MB detail block into
 * a ~320 KB header-only Buffer while strictly validating every header field, every fact
 * field/schema, exact record count, and exact total fact count.
 * Returns null if any line or fact deviates from canonical layout or schema (caller falls
 * back to full JSON.parse + validateDetailLineObject so fail-closed errors match 100%).
 */
export function stripDetailBlockHeaders(
  raw: Buffer,
  expectedRecords: number,
  expectedFacts: number,
): Buffer | null {
  const len = raw.length;
  let out = Buffer.allocUnsafe(Math.min(len, 384 * 1024));
  let outPos = 0;
  let pos = 0;
  let records = 0;
  let totalFacts = 0;

  while (pos < len) {
    let nl = raw.indexOf(10, pos);
    if (nl < 0) nl = len;
    if (nl === pos) {
      pos = nl + 1;
      continue;
    }

    let p = pos;
    if (!matchLiteral(raw, p, L_CATALOG)) return null;
    p = scanNullableStringBytes(raw, p + L_CATALOG.length, nl, 1000);
    if (p < 0 || !matchLiteral(raw, p, L_CLASS)) return null;
    p = scanNullableStringBytes(raw, p + L_CLASS.length, nl, 100);
    if (p < 0 || !matchLiteral(raw, p, L_CLASS_LABEL)) return null;
    p = scanNullableStringBytes(raw, p + L_CLASS_LABEL.length, nl, 2000);
    if (p < 0) return null;

    const fStart = p;
    if (!matchLiteral(raw, p, L_FACTS)) return null;
    p += L_FACTS.length;

    if (p < nl && raw[p] === 93) {
      p += 1;
    } else {
      while (true) {
        if (!matchLiteral(raw, p, L_FACT_CO)) return null;
        p = scanJsonStringBytes(raw, p + L_FACT_CO.length, nl, 40);
        if (p < 0 || !matchLiteral(raw, p, L_FACT_CONAME)) return null;
        p = scanJsonStringBytes(raw, p + L_FACT_CONAME.length, nl, 500);
        if (p < 0 || !matchLiteral(raw, p, L_FACT_DS)) return null;
        p = scanJsonStringBytes(raw, p + L_FACT_DS.length, nl, 100);
        if (p < 0) return null;
        if (matchLiteral(raw, p, L_FACT_JS_MATCHED)) {
          p += L_FACT_JS_MATCHED.length;
        } else if (matchLiteral(raw, p, L_FACT_JS_NOT_FOUND)) {
          p += L_FACT_JS_NOT_FOUND.length;
        } else {
          return null;
        }
        if (!matchLiteral(raw, p, L_FACT_REG)) return null;
        p = scanJsonStringBytes(raw, p + L_FACT_REG.length, nl, 20);
        if (p < 0 || !matchLiteral(raw, p, L_FACT_SC)) return null;
        p = scanJsonStringBytes(raw, p + L_FACT_SC.length, nl, 100);
        if (p < 0 || !matchLiteral(raw, p, L_FACT_SR)) return null;
        p = scanNonNegSafeIntBytes(raw, p + L_FACT_SR.length, nl);
        if (p < 0 || !matchLiteral(raw, p, L_FACT_SP)) return null;
        const spStart = p + L_FACT_SP.length;
        const spEnd = raw.indexOf(34, spStart);
        if (spEnd < 0 || spEnd >= nl || !isMoneyBytes(raw, spStart, spEnd)) return null;
        p = spEnd + 1;
        if (!matchLiteral(raw, p, L_FACT_YR)) return null;
        p = scanNonNegSafeIntBytes(raw, p + L_FACT_YR.length, nl);
        if (p < 0 || p >= nl || raw[p] !== 125) return null;
        p += 1;
        totalFacts += 1;
        if (p >= nl) return null;
        const sep = raw[p];
        if (sep === 44) {
          p += 1;
          continue;
        }
        if (sep === 93) {
          p += 1;
          break;
        }
        return null;
      }
    }

    const part2Start = p;
    if (!matchLiteral(raw, p, L_MFR)) return null;
    p = scanNullableStringBytes(raw, p + L_MFR.length, nl, 1000);
    if (p < 0 || !matchLiteral(raw, p, L_NAME)) return null;
    p = scanNullableStringBytes(raw, p + L_NAME.length, nl, 2000);
    if (p < 0 || !matchLiteral(raw, p, L_NUM)) return null;
    p += L_NUM.length;
    const numStart = p;
    while (p < nl && raw[p] >= 48 && raw[p] <= 57) p += 1;
    if (p === numStart || p >= nl || raw[p] !== 34) return null;
    p += 1;
    if (!matchLiteral(raw, p, L_REF)) return null;
    p += L_REF.length;
    if (p + 21 > nl) return null;
    for (let h = 0; h < 20; h += 1) {
      const c = raw[p + h];
      if (!((c >= 48 && c <= 57) || (c >= 97 && c <= 102))) return null;
    }
    if (raw[p + 20] !== 34) return null;
    p += 21;
    if (!matchLiteral(raw, p, L_REG_ID)) return null;
    p = scanNullableStringBytes(raw, p + L_REG_ID.length, nl, 64);
    if (p < 0 || !matchLiteral(raw, p, L_ROLE)) return null;
    p += L_ROLE.length;
    if (p + 4 <= nl && raw[p] === 110 && raw[p + 1] === 117 && raw[p + 2] === 108 && raw[p + 3] === 108) {
      p += 4;
    } else if (matchLiteral(raw, p, L_ROLE_FAB)) {
      p += L_ROLE_FAB.length;
    } else if (matchLiteral(raw, p, L_ROLE_ASS)) {
      p += L_ROLE_ASS.length;
    } else {
      return null;
    }
    if (!matchLiteral(raw, p, L_SV_TYPE)) return null;
    p += L_SV_TYPE.length;
    if (p + 3 !== nl || (raw[p] !== 49 && raw[p] !== 50) || raw[p + 1] !== 34 || raw[p + 2] !== 125) {
      return null;
    }

    const part1Len = fStart - pos;
    const part2Len = nl - part2Start;
    const need = outPos + part1Len + part2Len + 1;
    if (need > out.length) {
      const grown = Buffer.allocUnsafe(Math.max(need, out.length * 2));
      out.copy(grown, 0, 0, outPos);
      out = grown;
    }
    raw.copy(out, outPos, pos, fStart);
    outPos += part1Len;
    raw.copy(out, outPos, part2Start, nl);
    outPos += part2Len;
    out[outPos++] = 10;
    records += 1;
    pos = nl + 1;
  }

  if (records !== expectedRecords || totalFacts !== expectedFacts) return null;
  return out.subarray(0, outPos);
}
