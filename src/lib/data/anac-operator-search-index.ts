import type { AnacOperatorSearchHit } from "@/lib/data/anac-operator-awards-index";
import {
  ALNUM_MAP,
  asciiToBytes,
  growUint32,
  growUint8,
  IT_COLLATOR,
  TRIGRAM_SPACE,
} from "@/lib/data/search-index-core";

const MAX_CACHE_LIMIT = 50;
const MAX_QUERY_CACHE = 64;
const EMPTY_HITS: readonly AnacOperatorSearchHit[] = Object.freeze([]);
const UTF8_DECODER = new TextDecoder("utf-8");

function wordLE(s: string, off: number): number {
  return (
    s.charCodeAt(off) |
    (s.charCodeAt(off + 1) << 8) |
    (s.charCodeAt(off + 2) << 16) |
    (s.charCodeAt(off + 3) << 24)
  );
}

// Precomputed 4-byte little-endian words for exact canonical key/delimiter checks
// {"attributedAwardCount": (24 bytes)
const K0 = wordLE('{"at', 0);
const K1 = wordLE("trib", 0);
const K2 = wordLE("uted", 0);
const K3 = wordLE("Awar", 0);
const K4 = wordLE("dCou", 0);
const K5 = wordLE('nt":', 0);
// ,"attributedValue":" (20 bytes)
const V0 = wordLE(',"at', 0);
const V1 = wordLE("trib", 0);
const V2 = wordLE("uted", 0);
const V3 = wordLE("Valu", 0);
const V4 = wordLE('e":"', 0);
// ","awardCount": (15 bytes = 3 words + "t":)
const A0 = wordLE('","a', 0);
const A1 = wordLE("ward", 0);
const A2 = wordLE("Coun", 0);
// ,"name":" (9 bytes = 2 words + ")
const N0 = wordLE(',"na', 0);
const N1 = wordLE('me":', 0);
// ","ref":"op- (12 bytes)
const R0 = wordLE('","r', 0);
const R1 = wordLE('ef":', 0);
const R2 = wordLE('"op-', 0);
// ","schemaVersion":1,"searchKey":" (33 bytes = 8 words + ")
const S0 = wordLE('","s', 0);
const S1 = wordLE("chem", 0);
const S2 = wordLE("aVer", 0);
const S3 = wordLE("sion", 0);
const S4 = wordLE('":1,', 0);
const S5 = wordLE('"sea', 0);
const S6 = wordLE("rchK", 0);
const S7 = wordLE('ey":', 0);
// ","yearMax": (12 bytes)
const X0 = wordLE('","y', 0);
const X1 = wordLE("earM", 0);
const X2 = wordLE('ax":', 0);
// ,"yearMin": (11 bytes = 2 words + n":)
const M0 = wordLE(',"ye', 0);
const M1 = wordLE("arMi", 0);
// null (4 bytes)
const W_NULL = wordLE("null", 0);

type ParsedAnacColumns = {
  count: number;
  skBuf: Uint8Array;
  skOff: Uint32Array;
  recBuf: Uint8Array;
  recOff: Uint32Array;
  refOffset: number;
  refNums: Uint32Array | null;
  awardCount: Uint32Array;
  largeAwards: Map<number, number> | null;
  attrCount: Uint32Array;
  largeAttrAwards: Map<number, number> | null;
  yearMin: Uint8Array;
  yearMax: Uint8Array;
  maxAc: number;
  allAlnumSk: boolean;
};

export type AnacCompactSearchIndex = Readonly<{
  count: number;
  // skBuf & skOff are packed in canonical rankId order (0..count-1) for sequential L1/L2 access
  skBuf: Uint8Array;
  skOff: Uint32Array;
  recBuf: Uint8Array;
  recOff: Uint32Array;
  refOffset: number;
  refNums: Uint32Array | null;
  awardCount: Uint32Array;
  largeAwards: Map<number, number> | null;
  attrCount: Uint32Array;
  largeAttrAwards: Map<number, number> | null;
  yearMin: Uint8Array;
  yearMax: Uint8Array;
  rankToOrig: Uint32Array;
  counts: Uint32Array;
  csrByteOff: Uint32Array;
  postings: Uint8Array; // delta-varint encoded (r + 1)
  pOff: Uint32Array;
  pPostings: Uint32Array; // rankIds
  queryCache: Map<string, Readonly<{ matched: number; hits: readonly AnacOperatorSearchHit[] }>>;
}>;

function decodeAsciiOrUtf8(buf: Uint8Array, start: number, end: number): string {
  const len = end - start;
  if (len === 0) return "";
  if (len <= 64) {
    let ascii = true;
    for (let i = start; i < end; i += 1) {
      if (buf[i] >= 128) {
        ascii = false;
        break;
      }
    }
    if (ascii) {
      let s = "";
      for (let i = start; i < end; i += 1) s += String.fromCharCode(buf[i]);
      return s;
    }
  }
  return UTF8_DECODER.decode(buf.subarray(start, end));
}

/**
 * Step 1: Parse gunzipped search.jsonl into compact columnar buffers using
 * DataView 32-bit canonical key checks with exact JSON.parse fallback.
 */
export function parseAnacSearchColumns(
  raw: Buffer,
  expectedCount: number,
  maxRecords: number,
  validateRow: (value: unknown) => AnacOperatorSearchHit,
): ParsedAnacColumns {
  const u8 = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const rawLen = u8.length;
  const initCap = Math.min(Math.max(expectedCount, 64), maxRecords);

  let skBuf = new Uint8Array(Math.max(4096, Math.ceil(rawLen * 0.11)));
  let recBuf = new Uint8Array(Math.max(4096, Math.ceil(rawLen * 0.185)));
  let skOff = new Uint32Array(initCap + 1);
  let recOff = new Uint32Array(initCap + 1);
  let awardCount = new Uint32Array(initCap);
  let attrCount = new Uint32Array(initCap);
  let yearMin = new Uint8Array(initCap);
  let yearMax = new Uint8Array(initCap);
  let refNums: Uint32Array | null = null;
  let refOffset = -1;
  let largeAwards: Map<number, number> | null = null;
  let largeAttrAwards: Map<number, number> | null = null;

  let skPos = 0;
  let recPos = 0;
  let doc = 0;
  let pos = 0;
  let maxAc = 0;
  let capacity = initCap;
  let allAlnumSk = true;

  while (pos < rawLen) {
    if (u8[pos] === 10) {
      pos += 1;
      continue;
    }
    if (doc >= maxRecords) {
      throw new Error("troppe righe nell'indice");
    }
    if (doc >= capacity) {
      let nextCap = Math.max(capacity * 2, doc + 1);
      if (nextCap > maxRecords) nextCap = maxRecords;
      skOff = growUint32(skOff, nextCap + 1);
      recOff = growUint32(recOff, nextCap + 1);
      awardCount = growUint32(awardCount, nextCap);
      attrCount = growUint32(attrCount, nextCap);
      yearMin = growUint8(yearMin, nextCap);
      yearMax = growUint8(yearMax, nextCap);
      if (refNums) refNums = growUint32(refNums, nextCap);
      capacity = nextCap;
    }

    let fastOk = false;

    if (
      pos + 135 <= rawLen &&
      dv.getInt32(pos, true) === K0 &&
      dv.getInt32(pos + 4, true) === K1 &&
      dv.getInt32(pos + 8, true) === K2 &&
      dv.getInt32(pos + 12, true) === K3 &&
      dv.getInt32(pos + 16, true) === K4 &&
      dv.getInt32(pos + 20, true) === K5
    ) {
      let p = pos + 24;
      let aac = -1;
      let c = u8[p];
      if (c === 48) {
        p += 1;
        if (p < rawLen && (u8[p] < 48 || u8[p] > 57)) aac = 0;
      } else if (c >= 49 && c <= 57) {
        aac = c - 48;
        p += 1;
        while (p < rawLen) {
          c = u8[p];
          if (c < 48 || c > 57) break;
          aac = aac * 10 + (c - 48);
          if (aac > 0xffffffff) {
            aac = -1;
            break;
          }
          p += 1;
        }
      }

      if (
        aac >= 0 &&
        p + 20 <= rawLen &&
        dv.getInt32(p, true) === V0 &&
        dv.getInt32(p + 4, true) === V1 &&
        dv.getInt32(p + 8, true) === V2 &&
        dv.getInt32(p + 12, true) === V3 &&
        dv.getInt32(p + 16, true) === V4
      ) {
        p += 20;
        const vs = p;
        let decOk = false;
        if (p < rawLen) {
          c = u8[p];
          if (c === 48) {
            p += 1;
            decOk = true;
          } else if (c >= 49 && c <= 57) {
            p += 1;
            while (p < rawLen && u8[p] >= 48 && u8[p] <= 57) p += 1;
            decOk = true;
          }
          if (decOk && p < rawLen && u8[p] === 46) {
            p += 1;
            if (p < rawLen && u8[p] >= 48 && u8[p] <= 57) {
              p += 1;
              while (p < rawLen && u8[p] >= 48 && u8[p] <= 57) p += 1;
            } else {
              decOk = false;
            }
          }
        }
        const ve = p;

        if (
          decOk &&
          p + 15 <= rawLen &&
          dv.getInt32(p, true) === A0 &&
          dv.getInt32(p + 4, true) === A1 &&
          dv.getInt32(p + 8, true) === A2 &&
          u8[p + 12] === 116 &&
          u8[p + 13] === 34 &&
          u8[p + 14] === 58
        ) {
          p += 15;
          let ac = -1;
          if (p < rawLen) {
            c = u8[p];
            if (c === 48) {
              p += 1;
              if (p < rawLen && (u8[p] < 48 || u8[p] > 57)) ac = 0;
            } else if (c >= 49 && c <= 57) {
              ac = c - 48;
              p += 1;
              while (p < rawLen) {
                c = u8[p];
                if (c < 48 || c > 57) break;
                ac = ac * 10 + (c - 48);
                if (ac > 0xffffffff) {
                  ac = -1;
                  break;
                }
                p += 1;
              }
            }
          }

          if (
            ac >= 0 &&
            p + 9 <= rawLen &&
            dv.getInt32(p, true) === N0 &&
            dv.getInt32(p + 4, true) === N1 &&
            u8[p + 8] === 34
          ) {
            p += 9;
            const ns = p;
            while (p < rawLen) {
              c = u8[p];
              if (c === 34 || c === 92 || c < 32) break;
              p += 1;
            }
            const ne = p;
            const nLen = ne - ns;

            if (
              p + 53 <= rawLen &&
              u8[p] === 34 &&
              nLen > 0 &&
              nLen <= 500 &&
              dv.getInt32(p, true) === R0 &&
              dv.getInt32(p + 4, true) === R1 &&
              dv.getInt32(p + 8, true) === R2
            ) {
              p += 12;
              const r0 = u8[p] - 48;
              const r1 = u8[p + 1] - 48;
              const r2 = u8[p + 2] - 48;
              const r3 = u8[p + 3] - 48;
              const r4 = u8[p + 4] - 48;
              const r5 = u8[p + 5] - 48;
              const r6 = u8[p + 6] - 48;
              const r7 = u8[p + 7] - 48;
              const refOk =
                (r0 | r1 | r2 | r3 | r4 | r5 | r6 | r7) >= 0 &&
                r0 <= 9 &&
                r1 <= 9 &&
                r2 <= 9 &&
                r3 <= 9 &&
                r4 <= 9 &&
                r5 <= 9 &&
                r6 <= 9 &&
                r7 <= 9;
              p += 8;

              if (
                refOk &&
                dv.getInt32(p, true) === S0 &&
                dv.getInt32(p + 4, true) === S1 &&
                dv.getInt32(p + 8, true) === S2 &&
                dv.getInt32(p + 12, true) === S3 &&
                dv.getInt32(p + 16, true) === S4 &&
                dv.getInt32(p + 20, true) === S5 &&
                dv.getInt32(p + 24, true) === S6 &&
                dv.getInt32(p + 28, true) === S7 &&
                u8[p + 32] === 34
              ) {
                p += 33;
                const sks = p;
                while (p < rawLen) {
                  c = u8[p];
                  if (c === 34 || c === 92 || c < 32) break;
                  if (ALNUM_MAP[c] >= 36) allAlnumSk = false;
                  p += 1;
                }
                const ske = p;
                const skLen = ske - sks;

                if (
                  p + 32 <= rawLen &&
                  u8[p] === 34 &&
                  skLen <= 500 &&
                  dv.getInt32(p, true) === X0 &&
                  dv.getInt32(p + 4, true) === X1 &&
                  dv.getInt32(p + 8, true) === X2
                ) {
                  p += 12;
                  let yMaxCode = -1;
                  if (dv.getInt32(p, true) === W_NULL) {
                    yMaxCode = 0;
                    p += 4;
                  } else {
                    const d0 = u8[p] - 48;
                    const d1 = u8[p + 1] - 48;
                    const d2 = u8[p + 2] - 48;
                    const d3 = u8[p + 3] - 48;
                    if ((d0 | d1 | d2 | d3) >= 0 && d0 <= 9 && d1 <= 9 && d2 <= 9 && d3 <= 9) {
                      const y = d0 * 1000 + d1 * 100 + d2 * 10 + d3;
                      if (y >= 1990 && y <= 2100) {
                        yMaxCode = y - 1989;
                        p += 4;
                      }
                    }
                  }

                  if (
                    yMaxCode >= 0 &&
                    p + 16 <= rawLen &&
                    dv.getInt32(p, true) === M0 &&
                    dv.getInt32(p + 4, true) === M1 &&
                    u8[p + 8] === 110 &&
                    u8[p + 9] === 34 &&
                    u8[p + 10] === 58
                  ) {
                    p += 11;
                    let yMinCode = -1;
                    if (dv.getInt32(p, true) === W_NULL) {
                      yMinCode = 0;
                      p += 4;
                    } else {
                      const d0 = u8[p] - 48;
                      const d1 = u8[p + 1] - 48;
                      const d2 = u8[p + 2] - 48;
                      const d3 = u8[p + 3] - 48;
                      if ((d0 | d1 | d2 | d3) >= 0 && d0 <= 9 && d1 <= 9 && d2 <= 9 && d3 <= 9) {
                        const y = d0 * 1000 + d1 * 100 + d2 * 10 + d3;
                        if (y >= 1990 && y <= 2100) {
                          yMinCode = y - 1989;
                          p += 4;
                        }
                      }
                    }

                    if (
                      yMinCode >= 0 &&
                      p < rawLen &&
                      u8[p] === 125 &&
                      (p + 1 === rawLen || u8[p + 1] === 10)
                    ) {
                      fastOk = true;
                      const vLen = ve - vs;
                      const recNeed = recPos + 4 + nLen + vLen;
                      if (recNeed > recBuf.length) recBuf = growUint8(recBuf, recNeed);
                      recOff[doc] = recPos;
                      recBuf[recPos++] = nLen & 0xff;
                      recBuf[recPos++] = nLen >>> 8;
                      for (let i = ns; i < ne; i += 1) recBuf[recPos++] = u8[i];
                      recBuf[recPos++] = vLen & 0xff;
                      recBuf[recPos++] = vLen >>> 8;
                      for (let i = vs; i < ve; i += 1) recBuf[recPos++] = u8[i];

                      const skNeed = skPos + skLen;
                      if (skNeed > skBuf.length) skBuf = growUint8(skBuf, skNeed);
                      skOff[doc] = skPos;
                      for (let i = sks; i < ske; i += 1) skBuf[skPos++] = u8[i];

                      attrCount[doc] = aac;
                      awardCount[doc] = ac;
                      if (ac > maxAc) maxAc = ac;
                      yearMax[doc] = yMaxCode;
                      yearMin[doc] = yMinCode;

                      const rn =
                        r0 * 10000000 +
                        r1 * 1000000 +
                        r2 * 100000 +
                        r3 * 10000 +
                        r4 * 1000 +
                        r5 * 100 +
                        r6 * 10 +
                        r7;
                      if (refOffset === -1) {
                        refOffset = rn;
                      } else if (refNums === null) {
                        if (rn !== refOffset + doc) {
                          refNums = new Uint32Array(capacity);
                          for (let i = 0; i < doc; i += 1) refNums[i] = refOffset + i;
                          refNums[doc] = rn;
                        }
                      } else {
                        refNums[doc] = rn;
                      }

                      doc += 1;
                      pos = p + 1 < rawLen ? p + 2 : rawLen;
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    if (!fastOk) {
      let nl = raw.indexOf(10, pos);
      if (nl < 0) nl = rawLen;
      const hit = validateRow(JSON.parse(raw.toString("utf8", pos, nl)));

      const nameBytes = Buffer.from(hit.name, "utf8");
      const valBytes = Buffer.from(hit.attributedValue, "utf8");
      const skBytes = Buffer.from(hit.searchKey, "utf8");
      const recNeed = recPos + 4 + nameBytes.length + valBytes.length;
      if (recNeed > recBuf.length) recBuf = growUint8(recBuf, recNeed);
      recOff[doc] = recPos;
      recBuf[recPos++] = nameBytes.length & 0xff;
      recBuf[recPos++] = nameBytes.length >>> 8;
      recBuf.set(nameBytes, recPos);
      recPos += nameBytes.length;
      recBuf[recPos++] = valBytes.length & 0xff;
      recBuf[recPos++] = valBytes.length >>> 8;
      recBuf.set(valBytes, recPos);
      recPos += valBytes.length;

      const skNeed = skPos + skBytes.length;
      if (skNeed > skBuf.length) skBuf = growUint8(skBuf, skNeed);
      skOff[doc] = skPos;
      for (let i = 0; i < skBytes.length; i += 1) {
        const b = skBytes[i];
        if (ALNUM_MAP[b] >= 36) allAlnumSk = false;
        skBuf[skPos++] = b;
      }

      if (hit.awardCount <= 0xffffffff) {
        awardCount[doc] = hit.awardCount;
        if (hit.awardCount > maxAc) maxAc = hit.awardCount;
      } else {
        awardCount[doc] = 0xffffffff;
        if (!largeAwards) largeAwards = new Map();
        largeAwards.set(doc, hit.awardCount);
      }

      if (hit.attributedAwardCount <= 0xffffffff) {
        attrCount[doc] = hit.attributedAwardCount;
      } else {
        attrCount[doc] = 0xffffffff;
        if (!largeAttrAwards) largeAttrAwards = new Map();
        largeAttrAwards.set(doc, hit.attributedAwardCount);
      }

      yearMin[doc] = hit.yearMin === null ? 0 : hit.yearMin - 1989;
      yearMax[doc] = hit.yearMax === null ? 0 : hit.yearMax - 1989;
      const rn = Number.parseInt(hit.ref.slice(3), 10);
      if (refOffset === -1) {
        refOffset = rn;
      } else if (refNums === null) {
        if (rn !== refOffset + doc) {
          refNums = new Uint32Array(capacity);
          for (let i = 0; i < doc; i += 1) refNums[i] = refOffset + i;
          refNums[doc] = rn;
        }
      } else {
        refNums[doc] = rn;
      }

      doc += 1;
      pos = nl < rawLen ? nl + 1 : rawLen;
    }
  }

  if (doc !== expectedCount) {
    throw new Error("conteggio search operatori non allineato");
  }

  skOff[doc] = skPos;
  recOff[doc] = recPos;

  if (skBuf.length > skPos * 1.1) skBuf = skBuf.slice(0, skPos);
  if (recBuf.length > recPos * 1.1) recBuf = recBuf.slice(0, recPos);
  if (capacity > doc) {
    skOff = skOff.slice(0, doc + 1);
    recOff = recOff.slice(0, doc + 1);
    awardCount = awardCount.slice(0, doc);
    attrCount = attrCount.slice(0, doc);
    yearMin = yearMin.slice(0, doc);
    yearMax = yearMax.slice(0, doc);
    if (refNums) refNums = refNums.slice(0, doc);
  }

  return {
    count: doc,
    skBuf,
    skOff,
    recBuf,
    recOff,
    refOffset: refOffset === -1 ? 0 : refOffset,
    refNums,
    awardCount,
    largeAwards,
    attrCount,
    largeAttrAwards,
    yearMin,
    yearMax,
    maxAc,
    allAlnumSk,
  };
}

function reorderSkByRank(
  doc: number,
  rankToOrig: Uint32Array,
  oldSkBuf: Uint8Array,
  oldSkOff: Uint32Array,
): { skBuf: Uint8Array; skOff: Uint32Array } {
  const totalBytes = oldSkOff[doc];
  const skBuf = new Uint8Array(totalBytes);
  const skOff = new Uint32Array(doc + 1);
  let wp = 0;
  for (let r = 0; r < doc; r += 1) {
    const orig = rankToOrig[r];
    skOff[r] = wp;
    const s = oldSkOff[orig];
    const e = oldSkOff[orig + 1];
    for (let i = s; i < e; i += 1) skBuf[wp++] = oldSkBuf[i];
  }
  skOff[doc] = wp;
  return { skBuf, skOff };
}

function csrPass1Alnum(
  doc: number,
  skBuf: Uint8Array,
  skOff: Uint32Array,
  counts: Uint32Array,
  pCounts: Uint32Array,
  byteLens: Uint32Array,
  lastRank: Uint32Array,
): number {
  let totalBytes = 0;
  for (let r = 0; r < doc; r += 1) {
    const s = skOff[r];
    const e = skOff[r + 1];
    if (e - s < 3) continue;
    const r1 = r + 1;
    let c0 = ALNUM_MAP[skBuf[s]];
    let c1 = ALNUM_MAP[skBuf[s + 1]];
    let c2 = ALNUM_MAP[skBuf[s + 2]];
    let tri = (c0 * 36 + c1) * 36 + c2;
    pCounts[tri] += 1;
    let d = r1 - lastRank[tri];
    lastRank[tri] = r1;
    let bl = d < 128 ? 1 : d < 16384 ? 2 : 3;
    counts[tri] += 1;
    byteLens[tri] += bl;
    totalBytes += bl;
    for (let i = s + 3; i < e; i += 1) {
      c0 = c1;
      c1 = c2;
      c2 = ALNUM_MAP[skBuf[i]];
      tri = (c0 * 36 + c1) * 36 + c2;
      const prev = lastRank[tri];
      if (prev !== r1) {
        d = r1 - prev;
        lastRank[tri] = r1;
        bl = d < 128 ? 1 : d < 16384 ? 2 : 3;
        counts[tri] += 1;
        byteLens[tri] += bl;
        totalBytes += bl;
      }
    }
  }
  return totalBytes;
}

function csrPass1General(
  doc: number,
  skBuf: Uint8Array,
  skOff: Uint32Array,
  counts: Uint32Array,
  pCounts: Uint32Array,
  byteLens: Uint32Array,
  lastRank: Uint32Array,
): number {
  let totalBytes = 0;
  for (let r = 0; r < doc; r += 1) {
    const s = skOff[r];
    const e = skOff[r + 1];
    if (e - s < 3) continue;
    const r1 = r + 1;
    let c0 = ALNUM_MAP[skBuf[s]];
    let c1 = ALNUM_MAP[skBuf[s + 1]];
    let c2 = ALNUM_MAP[skBuf[s + 2]];
    if (c0 < 36 && c1 < 36 && c2 < 36) {
      const tri0 = (c0 * 36 + c1) * 36 + c2;
      pCounts[tri0] += 1;
      const d = r1 - lastRank[tri0];
      lastRank[tri0] = r1;
      const bl = d < 128 ? 1 : d < 16384 ? 2 : 3;
      counts[tri0] += 1;
      byteLens[tri0] += bl;
      totalBytes += bl;
    }
    for (let i = s + 3; i < e; i += 1) {
      c0 = c1;
      c1 = c2;
      c2 = ALNUM_MAP[skBuf[i]];
      if (c0 < 36 && c1 < 36 && c2 < 36) {
        const tri = (c0 * 36 + c1) * 36 + c2;
        const prev = lastRank[tri];
        if (prev !== r1) {
          const d = r1 - prev;
          lastRank[tri] = r1;
          const bl = d < 128 ? 1 : d < 16384 ? 2 : 3;
          counts[tri] += 1;
          byteLens[tri] += bl;
          totalBytes += bl;
        }
      }
    }
  }
  return totalBytes;
}

function csrPass2Alnum(
  doc: number,
  skBuf: Uint8Array,
  skOff: Uint32Array,
  cursor: Uint32Array,
  pCursor: Uint32Array,
  lastRank: Uint32Array,
  postings: Uint8Array,
  pPostings: Uint32Array,
): void {
  for (let r = 0; r < doc; r += 1) {
    const s = skOff[r];
    const e = skOff[r + 1];
    if (e - s < 3) continue;
    const r1 = r + 1;
    let c0 = ALNUM_MAP[skBuf[s]];
    let c1 = ALNUM_MAP[skBuf[s + 1]];
    let c2 = ALNUM_MAP[skBuf[s + 2]];
    let tri = (c0 * 36 + c1) * 36 + c2;
    pPostings[pCursor[tri]++] = r;
    let d = r1 - lastRank[tri];
    lastRank[tri] = r1;
    let co = cursor[tri];
    if (d < 128) {
      postings[co++] = d;
    } else if (d < 16384) {
      postings[co++] = (d & 127) | 128;
      postings[co++] = d >>> 7;
    } else {
      postings[co++] = (d & 127) | 128;
      postings[co++] = ((d >>> 7) & 127) | 128;
      postings[co++] = d >>> 14;
    }
    cursor[tri] = co;
    for (let i = s + 3; i < e; i += 1) {
      c0 = c1;
      c1 = c2;
      c2 = ALNUM_MAP[skBuf[i]];
      tri = (c0 * 36 + c1) * 36 + c2;
      const prev = lastRank[tri];
      if (prev !== r1) {
        d = r1 - prev;
        lastRank[tri] = r1;
        co = cursor[tri];
        if (d < 128) {
          postings[co++] = d;
        } else if (d < 16384) {
          postings[co++] = (d & 127) | 128;
          postings[co++] = d >>> 7;
        } else {
          postings[co++] = (d & 127) | 128;
          postings[co++] = ((d >>> 7) & 127) | 128;
          postings[co++] = d >>> 14;
        }
        cursor[tri] = co;
      }
    }
  }
}

function csrPass2General(
  doc: number,
  skBuf: Uint8Array,
  skOff: Uint32Array,
  cursor: Uint32Array,
  pCursor: Uint32Array,
  lastRank: Uint32Array,
  postings: Uint8Array,
  pPostings: Uint32Array,
): void {
  for (let r = 0; r < doc; r += 1) {
    const s = skOff[r];
    const e = skOff[r + 1];
    if (e - s < 3) continue;
    const r1 = r + 1;
    let c0 = ALNUM_MAP[skBuf[s]];
    let c1 = ALNUM_MAP[skBuf[s + 1]];
    let c2 = ALNUM_MAP[skBuf[s + 2]];
    if (c0 < 36 && c1 < 36 && c2 < 36) {
      const tri0 = (c0 * 36 + c1) * 36 + c2;
      pPostings[pCursor[tri0]++] = r;
      const d = r1 - lastRank[tri0];
      lastRank[tri0] = r1;
      let co = cursor[tri0];
      if (d < 128) {
        postings[co++] = d;
      } else if (d < 16384) {
        postings[co++] = (d & 127) | 128;
        postings[co++] = d >>> 7;
      } else {
        postings[co++] = (d & 127) | 128;
        postings[co++] = ((d >>> 7) & 127) | 128;
        postings[co++] = d >>> 14;
      }
      cursor[tri0] = co;
    }
    for (let i = s + 3; i < e; i += 1) {
      c0 = c1;
      c1 = c2;
      c2 = ALNUM_MAP[skBuf[i]];
      if (c0 < 36 && c1 < 36 && c2 < 36) {
        const tri = (c0 * 36 + c1) * 36 + c2;
        const prev = lastRank[tri];
        if (prev !== r1) {
          const d = r1 - prev;
          lastRank[tri] = r1;
          let co = cursor[tri];
          if (d < 128) {
            postings[co++] = d;
          } else if (d < 16384) {
            postings[co++] = (d & 127) | 128;
            postings[co++] = d >>> 7;
          } else {
            postings[co++] = (d & 127) | 128;
            postings[co++] = ((d >>> 7) & 127) | 128;
            postings[co++] = d >>> 14;
          }
          cursor[tri] = co;
        }
      }
    }
  }
}

export function buildAnacCompactSearchIndex(cols: ParsedAnacColumns): AnacCompactSearchIndex {
  const {
    count: doc,
    skBuf: oldSkBuf,
    skOff: oldSkOff,
    recBuf,
    recOff,
    refOffset,
    refNums,
    awardCount,
    largeAwards,
    attrCount,
    largeAttrAwards,
    yearMin,
    yearMax,
    maxAc,
    allAlnumSk,
  } = cols;

  // Canonical stable ordering: awardCount DESC, origIdx ASC
  const rankToOrig = new Uint32Array(doc);
  if (largeAwards === null && maxAc <= 262_144) {
    const bucket = new Uint32Array(maxAc + 2);
    for (let i = 0; i < doc; i += 1) bucket[awardCount[i]] += 1;
    let acc = 0;
    for (let v = maxAc; v >= 0; v -= 1) {
      const c = bucket[v];
      bucket[v] = acc;
      acc += c;
    }
    for (let i = 0; i < doc; i += 1) {
      rankToOrig[bucket[awardCount[i]]++] = i;
    }
  } else {
    for (let i = 0; i < doc; i += 1) rankToOrig[i] = i;
    rankToOrig.sort((a, b) => {
      const acA = largeAwards?.get(a) ?? awardCount[a];
      const acB = largeAwards?.get(b) ?? awardCount[b];
      if (acB !== acA) return acB - acA;
      return a - b;
    });
  }

  // Reorder skBuf into rankId order so Pass 1, Pass 2, and query scans are 100% sequential
  const { skBuf, skOff } = reorderSkByRank(doc, rankToOrig, oldSkBuf, oldSkOff);

  const counts = new Uint32Array(TRIGRAM_SPACE);
  const pCounts = new Uint32Array(TRIGRAM_SPACE);
  const byteLens = new Uint32Array(TRIGRAM_SPACE);
  const lastRank = new Uint32Array(TRIGRAM_SPACE);

  const totalBytes = allAlnumSk
    ? csrPass1Alnum(doc, skBuf, skOff, counts, pCounts, byteLens, lastRank)
    : csrPass1General(doc, skBuf, skOff, counts, pCounts, byteLens, lastRank);

  const csrByteOff = new Uint32Array(TRIGRAM_SPACE + 1);
  const pOff = new Uint32Array(TRIGRAM_SPACE + 1);
  for (let i = 0; i < TRIGRAM_SPACE; i += 1) {
    csrByteOff[i + 1] = csrByteOff[i] + byteLens[i];
    pOff[i + 1] = pOff[i] + pCounts[i];
  }

  const postings = new Uint8Array(totalBytes);
  const pPostings = new Uint32Array(pOff[TRIGRAM_SPACE]);
  const cursor = csrByteOff.slice(0, TRIGRAM_SPACE);
  const pCursor = pOff.slice(0, TRIGRAM_SPACE);
  lastRank.fill(0);

  if (allAlnumSk) {
    csrPass2Alnum(doc, skBuf, skOff, cursor, pCursor, lastRank, postings, pPostings);
  } else {
    csrPass2General(doc, skBuf, skOff, cursor, pCursor, lastRank, postings, pPostings);
  }

  return {
    count: doc,
    skBuf,
    skOff,
    recBuf,
    recOff,
    refOffset,
    refNums,
    awardCount,
    largeAwards,
    attrCount,
    largeAttrAwards,
    yearMin,
    yearMax,
    rankToOrig,
    counts,
    csrByteOff,
    postings,
    pOff,
    pPostings,
    queryCache: new Map(),
  };
}

function decodeName(index: AnacCompactSearchIndex, orig: number): string {
  const off = index.recOff[orig];
  const nLen = index.recBuf[off] | (index.recBuf[off + 1] << 8);
  return decodeAsciiOrUtf8(index.recBuf, off + 2, off + 2 + nLen);
}

function getAwardCount(index: AnacCompactSearchIndex, orig: number): number {
  const v = index.awardCount[orig];
  if (v === 0xffffffff && index.largeAwards) return index.largeAwards.get(orig) ?? v;
  return v;
}

function materializeHit(index: AnacCompactSearchIndex, rank: number): AnacOperatorSearchHit {
  const orig = index.rankToOrig[rank];
  const off = index.recOff[orig];
  const recBuf = index.recBuf;
  const nLen = recBuf[off] | (recBuf[off + 1] << 8);
  const nameStart = off + 2;
  const nameEnd = nameStart + nLen;
  const vLen = recBuf[nameEnd] | (recBuf[nameEnd + 1] << 8);
  const valStart = nameEnd + 2;
  const valEnd = valStart + vLen;

  const name = decodeAsciiOrUtf8(recBuf, nameStart, nameEnd);
  const attributedValue = decodeAsciiOrUtf8(recBuf, valStart, valEnd);
  const searchKey = decodeAsciiOrUtf8(index.skBuf, index.skOff[rank], index.skOff[rank + 1]);
  const rn = index.refNums ? index.refNums[orig] : index.refOffset + orig;
  const ref = `op-${String(rn).padStart(8, "0")}`;
  const ac = getAwardCount(index, orig);
  const aacRaw = index.attrCount[orig];
  const attributedAwardCount =
    aacRaw === 0xffffffff && index.largeAttrAwards
      ? index.largeAttrAwards.get(orig) ?? aacRaw
      : aacRaw;
  const yMin = index.yearMin[orig];
  const yMax = index.yearMax[orig];

  return {
    schemaVersion: 1,
    ref,
    name,
    searchKey,
    awardCount: ac,
    attributedAwardCount,
    attributedValue,
    yearMin: yMin === 0 ? null : yMin + 1989,
    yearMax: yMax === 0 ? null : yMax + 1989,
  };
}

function pushRankedCandidate(
  index: AnacCompactSearchIndex,
  topRank: number[],
  topAc: number[],
  topName: (string | null)[],
  cap: number,
  rank: number,
  orig: number,
  ac: number,
): boolean {
  const len = topRank.length;
  if (len === 0 || ac < topAc[len - 1]) {
    if (len < cap) {
      topRank.push(rank);
      topAc.push(ac);
      topName.push(null);
      return true;
    }
    return false;
  }

  const candName = decodeName(index, orig);
  if (len === cap) {
    let tailName = topName[cap - 1];
    if (tailName === null) {
      tailName = decodeName(index, index.rankToOrig[topRank[cap - 1]]);
      topName[cap - 1] = tailName;
    }
    if (IT_COLLATOR.compare(candName, tailName) >= 0) {
      return true;
    }
  }

  let tieStart = len - 1;
  while (tieStart > 0 && topAc[tieStart - 1] === ac) tieStart -= 1;

  let lo = tieStart;
  let hi = len;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    let midName = topName[mid];
    if (midName === null) {
      midName = decodeName(index, index.rankToOrig[topRank[mid]]);
      topName[mid] = midName;
    }
    if (IT_COLLATOR.compare(candName, midName) < 0) hi = mid;
    else lo = mid + 1;
  }

  topRank.splice(lo, 0, rank);
  topAc.splice(lo, 0, ac);
  topName.splice(lo, 0, candName);
  if (topRank.length > cap) {
    topRank.pop();
    topAc.pop();
    topName.pop();
  }
  return true;
}

function computeExactTrigram(
  index: AnacCompactSearchIndex,
  qBytes: Uint8Array,
): Readonly<{ matched: number; hits: readonly AnacOperatorSearchHit[] }> {
  const { counts, csrByteOff, postings, pOff, pPostings, rankToOrig, skBuf, skOff, awardCount, largeAwards } = index;
  const q0 = qBytes[0];
  const q1 = qBytes[1];
  const q2 = qBytes[2];
  const tri = (ALNUM_MAP[q0] * 36 + ALNUM_MAP[q1]) * 36 + ALNUM_MAP[q2];
  const matched = counts[tri];
  if (matched === 0) return { matched: 0, hits: EMPTY_HITS };

  const prefixRank: number[] = [];
  const prefixAc: number[] = [];
  const prefixName: (string | null)[] = [];

  const ps = pOff[tri];
  const pe = pOff[tri + 1];
  for (let i = ps; i < pe; i += 1) {
    const rank = pPostings[i];
    const orig = rankToOrig[rank];
    const ac = largeAwards === null ? awardCount[orig] : getAwardCount(index, orig);
    if (!pushRankedCandidate(index, prefixRank, prefixAc, prefixName, MAX_CACHE_LIMIT, rank, orig, ac)) {
      break;
    }
  }

  const need = MAX_CACHE_LIMIT - prefixRank.length;
  const nonPrefixRank: number[] = [];
  if (need > 0) {
    const nonPrefixAc: number[] = [];
    const nonPrefixName: (string | null)[] = [];
    let co = csrByteOff[tri];
    const cEnd = csrByteOff[tri + 1];
    let prev = 0;
    while (co < cEnd) {
      let d = postings[co++];
      if (d >= 128) {
        const b1 = postings[co++];
        d = (d & 127) | ((b1 & 127) << 7);
        if (b1 >= 128) d |= postings[co++] << 14;
      }
      prev += d;
      const rank = prev - 1;
      const sks = skOff[rank];
      if (skBuf[sks] === q0 && skBuf[sks + 1] === q1 && skBuf[sks + 2] === q2) continue;
      const orig = rankToOrig[rank];
      const ac = largeAwards === null ? awardCount[orig] : getAwardCount(index, orig);
      if (!pushRankedCandidate(index, nonPrefixRank, nonPrefixAc, nonPrefixName, need, rank, orig, ac)) {
        break;
      }
    }
  }

  const totalOut = prefixRank.length + nonPrefixRank.length;
  const hits = new Array<AnacOperatorSearchHit>(totalOut);
  for (let i = 0; i < prefixRank.length; i += 1) hits[i] = materializeHit(index, prefixRank[i]);
  for (let i = 0; i < nonPrefixRank.length; i += 1) {
    hits[prefixRank.length + i] = materializeHit(index, nonPrefixRank[i]);
  }
  return { matched, hits };
}

function computeLongQuery(
  index: AnacCompactSearchIndex,
  qBytes: Uint8Array,
): Readonly<{ matched: number; hits: readonly AnacOperatorSearchHit[] }> {
  const qLen = qBytes.length;
  const { counts, csrByteOff, postings, rankToOrig, skBuf, skOff, awardCount, largeAwards } = index;

  let c0 = ALNUM_MAP[qBytes[0]];
  let c1 = ALNUM_MAP[qBytes[1]];
  let c2 = ALNUM_MAP[qBytes[2]];
  let minTri = (c0 * 36 + c1) * 36 + c2;
  let minCount = counts[minTri];
  if (minCount === 0) return { matched: 0, hits: EMPTY_HITS };

  for (let i = 3; i < qLen; i += 1) {
    c0 = c1;
    c1 = c2;
    c2 = ALNUM_MAP[qBytes[i]];
    const tri = (c0 * 36 + c1) * 36 + c2;
    const cnt = counts[tri];
    if (cnt === 0) return { matched: 0, hits: EMPTY_HITS };
    if (cnt < minCount) {
      minCount = cnt;
      minTri = tri;
    }
  }

  const prefixRank: number[] = [];
  const prefixAc: number[] = [];
  const prefixName: (string | null)[] = [];
  const nonPrefixRank: number[] = [];
  const nonPrefixAc: number[] = [];
  const nonPrefixName: (string | null)[] = [];
  let matched = 0;
  let topDone = false;
  let prefixTailAc = -1;

  const q0 = qBytes[0];
  const lastIdx = qLen - 1;
  const qLast = qBytes[lastIdx];

  let co = csrByteOff[minTri];
  const cEnd = csrByteOff[minTri + 1];
  let prev = 0;

  while (co < cEnd) {
    let d = postings[co++];
    if (d >= 128) {
      const b1 = postings[co++];
      d = (d & 127) | ((b1 & 127) << 7);
      if (b1 >= 128) d |= postings[co++] << 14;
    }
    prev += d;
    const rank = prev - 1;
    const s = skOff[rank];
    const e = skOff[rank + 1];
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
      if (ok) matchKind = 0;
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
            matchKind = 1;
            break;
          }
        }
      }
    }
    if (matchKind < 0) continue;

    matched += 1;
    if (topDone) continue;

    const orig = rankToOrig[rank];
    const ac = largeAwards === null ? awardCount[orig] : getAwardCount(index, orig);
    if (prefixTailAc >= 0 && ac < prefixTailAc) {
      topDone = true;
      continue;
    }

    if (matchKind === 0) {
      pushRankedCandidate(index, prefixRank, prefixAc, prefixName, MAX_CACHE_LIMIT, rank, orig, ac);
      if (prefixRank.length === MAX_CACHE_LIMIT) {
        prefixTailAc = prefixAc[MAX_CACHE_LIMIT - 1];
        nonPrefixRank.length = 0;
        nonPrefixAc.length = 0;
        nonPrefixName.length = 0;
      } else {
        const need = MAX_CACHE_LIMIT - prefixRank.length;
        if (nonPrefixRank.length > need) {
          nonPrefixRank.length = need;
          nonPrefixAc.length = need;
          nonPrefixName.length = need;
        }
      }
    } else if (prefixRank.length < MAX_CACHE_LIMIT) {
      const need = MAX_CACHE_LIMIT - prefixRank.length;
      pushRankedCandidate(index, nonPrefixRank, nonPrefixAc, nonPrefixName, need, rank, orig, ac);
    }
  }

  const takeNonPrefix = Math.min(nonPrefixRank.length, Math.max(0, MAX_CACHE_LIMIT - prefixRank.length));
  const totalOut = prefixRank.length + takeNonPrefix;
  const hits = new Array<AnacOperatorSearchHit>(totalOut);
  for (let i = 0; i < prefixRank.length; i += 1) hits[i] = materializeHit(index, prefixRank[i]);
  for (let i = 0; i < takeNonPrefix; i += 1) {
    hits[prefixRank.length + i] = materializeHit(index, nonPrefixRank[i]);
  }
  return { matched, hits };
}

export function queryAnacCompactIndex(
  index: AnacCompactSearchIndex,
  normalizedQuery: string,
  capacity: number,
): Readonly<{ matched: number; hits: readonly AnacOperatorSearchHit[] }> {
  let summary = index.queryCache.get(normalizedQuery);
  if (summary) {
    index.queryCache.delete(normalizedQuery);
    index.queryCache.set(normalizedQuery, summary);
  } else {
    const qBytes = asciiToBytes(normalizedQuery);
    summary = qBytes.length === 3 ? computeExactTrigram(index, qBytes) : computeLongQuery(index, qBytes);
    if (index.queryCache.size >= MAX_QUERY_CACHE) {
      index.queryCache.delete(index.queryCache.keys().next().value!);
    }
    index.queryCache.set(normalizedQuery, summary);
  }

  if (capacity >= summary.hits.length) {
    return { matched: summary.matched, hits: summary.hits.slice() };
  }
  return { matched: summary.matched, hits: summary.hits.slice(0, capacity) };
}
