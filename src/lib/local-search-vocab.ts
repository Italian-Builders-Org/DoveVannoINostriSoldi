const FUZZY_MIN_TOKEN_LENGTH = 4;
const ALPHABET_SIZE = 36;
const TRIGRAM_SPACE = ALPHABET_SIZE * ALPHABET_SIZE * ALPHABET_SIZE;

// Quality codes packed in the lower 3 bits of slot entries:
// 0 = none, 1 = fuzzy (0.5), 2 = inflected (0.5), 3 = substring (1), 4 = prefix (2), 5 = exact (3).
export const TOKEN_CODE_FUZZY = 1;
export const TOKEN_CODE_INFLECTED = 2;
export const TOKEN_CODE_SUBSTRING = 3;
export const TOKEN_CODE_PREFIX = 4;
export const TOKEN_CODE_EXACT = 5;

function hasSurrogate(value: string): boolean {
  for (let i = 0, len = value.length; i < len; i++) {
    if ((value.charCodeAt(i) & 0xf800) === 0xd800) return true;
  }
  return false;
}

function isItalianVowelCode(ch: number): boolean {
  return ch === 97 || ch === 101 || ch === 105 || ch === 111;
}

/** Italian inflects in the final vowel (sanitario/sanitaria, deputato/deputati); treno/trend is a typo. */
export function isWordFormVariant(left: string, right: string): boolean {
  const len = left.length;
  if (len < 5 || len !== right.length) return false;
  if (!isItalianVowelCode(left.charCodeAt(len - 1)) || !isItalianVowelCode(right.charCodeAt(len - 1))) {
    return false;
  }
  for (let i = 0; i < len - 1; i++) {
    if (left.charCodeAt(i) !== right.charCodeAt(i)) return false;
  }
  return true;
}

function editDistanceAtMostOneCodePoints(left: string, right: string): boolean {
  const leftCharacters = [...left];
  const rightCharacters = [...right];
  const m = leftCharacters.length;
  const n = rightCharacters.length;
  if (Math.abs(m - n) > 1) return false;

  let leftIndex = 0;
  let rightIndex = 0;
  let edits = 0;
  while (leftIndex < m && rightIndex < n) {
    if (leftCharacters[leftIndex] === rightCharacters[rightIndex]) {
      leftIndex += 1;
      rightIndex += 1;
      continue;
    }

    edits += 1;
    if (edits > 1) return false;
    if (m > n) leftIndex += 1;
    else if (n > m) rightIndex += 1;
    else {
      leftIndex += 1;
      rightIndex += 1;
    }
  }

  return edits + (m - leftIndex) + (n - rightIndex) <= 1;
}

/** Zero-allocation BMP edit-distance <= 1 check with exact astral code-point fallback. */
export function editDistanceAtMostOne(left: string, right: string): boolean {
  const m = left.length;
  const n = right.length;
  const diff = m - n;
  if (diff < -1 || diff > 1) {
    if (!hasSurrogate(left) && !hasSurrogate(right)) return false;
    return editDistanceAtMostOneCodePoints(left, right);
  }

  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < m && j < n) {
    const a = left.charCodeAt(i);
    const b = right.charCodeAt(j);
    if ((a & 0xf800) === 0xd800 || (b & 0xf800) === 0xd800) {
      return editDistanceAtMostOneCodePoints(left, right);
    }
    if (a === b) {
      i += 1;
      j += 1;
      continue;
    }

    edits += 1;
    if (edits > 1) return false;
    if (m > n) i += 1;
    else if (n > m) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }

  return edits + (m - i) + (n - j) <= 1;
}

function asciiAlnumCode(ch: number): number {
  if (ch >= 48 && ch <= 57) return ch - 48;
  if (ch >= 97 && ch <= 122) return ch - 87;
  return -1;
}

function isAsciiLowerAlnum(value: string): boolean {
  for (let i = 0, len = value.length; i < len; i++) {
    const ch = value.charCodeAt(i);
    if (!((ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57))) return false;
  }
  return true;
}

function lowerBound(sorted: readonly string[], needle: string): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < needle) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export type TokenScoreSlot = Readonly<{
  scores: Uint32Array;
  stamp: number;
}>;

export type QueryCandidatePlan = Readonly<{
  candidates: readonly number[] | Int32Array;
  slots: readonly TokenScoreSlot[];
}>;

export class VocabInvertedIndex {
  readonly itemCount: number;
  readonly vocabSize: number;
  private readonly vocab: readonly string[];
  private readonly tokenToId: Map<string, number>;
  private readonly tokOffsets: Int32Array;
  private readonly tokItems: Int32Array;
  private readonly triOffsets: Int32Array;
  private readonly triToks: Int32Array;
  private readonly nonAsciiSubTokens: readonly number[];
  private readonly leftByLen: (Map<string, number[]> | undefined)[];
  private readonly rightByLen: (Map<string, number[]> | undefined)[];
  private readonly maxTokenLen: number;
  private readonly astralTokens: readonly number[];
  private readonly scoreSlots: Uint32Array[] = [];
  private readonly slotStamps: number[] = [];
  private readonly itemMark: Uint32Array;
  private itemStamp = 0;

  constructor(itemCount: number, itemTokens: readonly (readonly string[])[]) {
    this.itemCount = itemCount;

    const tokenSet = new Set<string>();
    for (let id = 0; id < itemCount; id++) {
      const toks = itemTokens[id];
      for (let i = 0; i < toks.length; i++) {
        tokenSet.add(toks[i]);
      }
    }

    const vocab = [...tokenSet].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const vocabSize = vocab.length;
    this.vocab = vocab;
    this.vocabSize = vocabSize;

    const tokenToId = new Map<string, number>();
    for (let i = 0; i < vocabSize; i++) {
      tokenToId.set(vocab[i], i);
    }
    this.tokenToId = tokenToId;

    // Build token -> sorted deduplicated item IDs CSR.
    const tokCounts = new Int32Array(vocabSize);
    const seenTok = new Int32Array(vocabSize).fill(-1);
    let totalPostings = 0;
    for (let id = 0; id < itemCount; id++) {
      const toks = itemTokens[id];
      for (let i = 0; i < toks.length; i++) {
        const tid = tokenToId.get(toks[i])!;
        if (seenTok[tid] !== id) {
          seenTok[tid] = id;
          tokCounts[tid] += 1;
          totalPostings += 1;
        }
      }
    }

    const tokOffsets = new Int32Array(vocabSize + 1);
    for (let i = 0; i < vocabSize; i++) {
      tokOffsets[i + 1] = tokOffsets[i] + tokCounts[i];
    }
    const tokItems = new Int32Array(totalPostings);
    const tokCursor = tokOffsets.subarray(0, vocabSize).slice();
    seenTok.fill(-1);

    for (let id = 0; id < itemCount; id++) {
      const toks = itemTokens[id];
      for (let i = 0; i < toks.length; i++) {
        const tid = tokenToId.get(toks[i])!;
        if (seenTok[tid] !== id) {
          seenTok[tid] = id;
          tokItems[tokCursor[tid]++] = id;
        }
      }
    }

    this.tokOffsets = tokOffsets;
    this.tokItems = tokItems;

    // Build vocabulary trigram CSR (for substring matches on len >= 4) and
    // pigeonhole half-split maps (for edit-distance <= 1 on len >= 4).
    const triCounts = new Int32Array(TRIGRAM_SPACE);
    const seenTri = new Int32Array(TRIGRAM_SPACE).fill(-1);
    let totalTris = 0;
    const nonAsciiSubTokens: number[] = [];
    const astralTokens: number[] = [];
    const leftByLen: (Map<string, number[]> | undefined)[] = [];
    const rightByLen: (Map<string, number[]> | undefined)[] = [];
    let maxTokenLen = 0;

    for (let tid = 0; tid < vocabSize; tid++) {
      const tok = vocab[tid];
      const len = tok.length;
      if (len < FUZZY_MIN_TOKEN_LENGTH) continue;
      if (len > maxTokenLen) maxTokenLen = len;

      if (isAsciiLowerAlnum(tok)) {
        for (let i = 0, end = len - 2; i < end; i++) {
          const code =
            (asciiAlnumCode(tok.charCodeAt(i)) * ALPHABET_SIZE +
              asciiAlnumCode(tok.charCodeAt(i + 1))) *
              ALPHABET_SIZE +
            asciiAlnumCode(tok.charCodeAt(i + 2));
          if (seenTri[code] !== tid) {
            seenTri[code] = tid;
            triCounts[code] += 1;
            totalTris += 1;
          }
        }
      } else {
        nonAsciiSubTokens.push(tid);
      }

      if (hasSurrogate(tok)) {
        astralTokens.push(tid);
      } else {
        let lMap = leftByLen[len];
        let rMap = rightByLen[len];
        if (!lMap) {
          lMap = new Map<string, number[]>();
          rMap = new Map<string, number[]>();
          leftByLen[len] = lMap;
          rightByLen[len] = rMap;
        }
        const mid = len >> 1;
        const leftHalf = tok.slice(0, mid);
        const rightHalf = tok.slice(mid);
        const lList = lMap.get(leftHalf);
        if (lList) lList.push(tid);
        else lMap.set(leftHalf, [tid]);
        const rList = rMap!.get(rightHalf);
        if (rList) rList.push(tid);
        else rMap!.set(rightHalf, [tid]);
      }
    }

    const triOffsets = new Int32Array(TRIGRAM_SPACE + 1);
    for (let i = 0; i < TRIGRAM_SPACE; i++) {
      triOffsets[i + 1] = triOffsets[i] + triCounts[i];
    }
    const triToks = new Int32Array(totalTris);
    const triCursor = triOffsets.subarray(0, TRIGRAM_SPACE).slice();
    seenTri.fill(-1);

    for (let tid = 0; tid < vocabSize; tid++) {
      const tok = vocab[tid];
      const len = tok.length;
      if (len < FUZZY_MIN_TOKEN_LENGTH || !isAsciiLowerAlnum(tok)) continue;
      for (let i = 0, end = len - 2; i < end; i++) {
        const code =
          (asciiAlnumCode(tok.charCodeAt(i)) * ALPHABET_SIZE +
            asciiAlnumCode(tok.charCodeAt(i + 1))) *
            ALPHABET_SIZE +
          asciiAlnumCode(tok.charCodeAt(i + 2));
        if (seenTri[code] !== tid) {
          seenTri[code] = tid;
          triToks[triCursor[code]++] = tid;
        }
      }
    }

    this.triOffsets = triOffsets;
    this.triToks = triToks;
    this.nonAsciiSubTokens = nonAsciiSubTokens;
    this.leftByLen = leftByLen;
    this.rightByLen = rightByLen;
    this.maxTokenLen = maxTokenLen;
    this.astralTokens = astralTokens;
    this.itemMark = new Uint32Array(itemCount);
  }

  /** Encode deduplicated field tokens into vocabulary IDs for O(1) score lookups. */
  encodeFieldTokens(tokens: readonly string[]): Int32Array {
    const len = tokens.length;
    if (len === 0) return new Int32Array(0);
    if (len === 1) {
      return new Int32Array([this.tokenToId.get(tokens[0])!]);
    }
    const unique: number[] = [];
    for (let i = 0; i < len; i++) {
      const tid = this.tokenToId.get(tokens[i])!;
      if (!unique.includes(tid)) unique.push(tid);
    }
    return Int32Array.from(unique);
  }

  private getSlot(slotIndex: number): { scores: Uint32Array; stamp: number } {
    while (this.scoreSlots.length <= slotIndex) {
      this.scoreSlots.push(new Uint32Array(this.vocabSize));
      this.slotStamps.push(0);
    }
    let stamp = this.slotStamps[slotIndex];
    const scores = this.scoreSlots[slotIndex];
    if (stamp >= 0x1fffff00) {
      scores.fill(0);
      stamp = 0;
    }
    stamp += 1;
    this.slotStamps[slotIndex] = stamp;
    return { scores, stamp };
  }

  private reserveItemStamps(count: number): number {
    if (this.itemStamp + count >= 0xffffff00) {
      this.itemMark.fill(0);
      this.itemStamp = 0;
    }
    const base = this.itemStamp + 1;
    this.itemStamp += count;
    return base;
  }

  /**
   * Populate `slotIndex` with `(stamp << 3) | qualityCode` for every matching
   * vocabulary token of `queryToken`, returning matched token IDs and total postings.
   */
  scoreQueryToken(
    queryToken: string,
    slotIndex: number,
  ): { tokIds: number[]; estDocs: number; slot: TokenScoreSlot } {
    const vocab = this.vocab;
    const vocabSize = this.vocabSize;
    const tokOffsets = this.tokOffsets;
    const { scores, stamp } = this.getSlot(slotIndex);
    const shiftedStamp = stamp << 3;
    const tokIds: number[] = [];
    let estDocs = 0;

    // 1. Exact and prefix matches via contiguous range in sorted vocabulary.
    const startIdx = lowerBound(vocab, queryToken);
    for (let i = startIdx; i < vocabSize; i++) {
      const candidate = vocab[i];
      if (!candidate.startsWith(queryToken)) break;
      const code = candidate.length === queryToken.length ? TOKEN_CODE_EXACT : TOKEN_CODE_PREFIX;
      scores[i] = shiftedStamp | code;
      tokIds.push(i);
      estDocs += tokOffsets[i + 1] - tokOffsets[i];
    }

    const qLen = queryToken.length;
    if (qLen < FUZZY_MIN_TOKEN_LENGTH) {
      return { tokIds, estDocs, slot: { scores, stamp } };
    }

    // 2. Substring matches (`candidateToken.includes(queryToken)`).
    if (isAsciiLowerAlnum(queryToken)) {
      const triOffsets = this.triOffsets;
      const triToks = this.triToks;
      let bestStart = 0;
      let bestEnd = 0;
      let bestLen = 0x7fffffff;
      let secondStart = 0;
      let secondEnd = 0;
      let secondLen = 0x7fffffff;
      let possible = true;

      for (let i = 0, end = qLen - 2; i < end; i++) {
        const code =
          (asciiAlnumCode(queryToken.charCodeAt(i)) * ALPHABET_SIZE +
            asciiAlnumCode(queryToken.charCodeAt(i + 1))) *
            ALPHABET_SIZE +
          asciiAlnumCode(queryToken.charCodeAt(i + 2));
        const s = triOffsets[code];
        const e = triOffsets[code + 1];
        const len = e - s;
        if (len === 0) {
          possible = false;
          break;
        }
        if (len < bestLen) {
          secondStart = bestStart;
          secondEnd = bestEnd;
          secondLen = bestLen;
          bestStart = s;
          bestEnd = e;
          bestLen = len;
        } else if (len < secondLen && s !== bestStart) {
          secondStart = s;
          secondEnd = e;
          secondLen = len;
        }
      }

      if (possible) {
        if (secondLen < 0x7fffffff && bestLen > 24) {
          let a = bestStart;
          let b = secondStart;
          while (a < bestEnd && b < secondEnd) {
            const idA = triToks[a];
            const idB = triToks[b];
            if (idA === idB) {
              if ((scores[idA] >>> 3) !== stamp && vocab[idA].includes(queryToken)) {
                scores[idA] = shiftedStamp | TOKEN_CODE_SUBSTRING;
                tokIds.push(idA);
                estDocs += tokOffsets[idA + 1] - tokOffsets[idA];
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
          for (let i = bestStart; i < bestEnd; i++) {
            const tid = triToks[i];
            if ((scores[tid] >>> 3) !== stamp && vocab[tid].includes(queryToken)) {
              scores[tid] = shiftedStamp | TOKEN_CODE_SUBSTRING;
              tokIds.push(tid);
              estDocs += tokOffsets[tid + 1] - tokOffsets[tid];
            }
          }
        }
      }
    }

    const nonAscii = this.nonAsciiSubTokens;
    for (let i = 0; i < nonAscii.length; i++) {
      const tid = nonAscii[i];
      if ((scores[tid] >>> 3) !== stamp && vocab[tid].includes(queryToken)) {
        scores[tid] = shiftedStamp | TOKEN_CODE_SUBSTRING;
        tokIds.push(tid);
        estDocs += tokOffsets[tid + 1] - tokOffsets[tid];
      }
    }

    // 3. Edit distance <= 1 matches via pigeonhole half-split index.
    if (hasSurrogate(queryToken)) {
      for (let tid = 0; tid < vocabSize; tid++) {
        if (
          (scores[tid] >>> 3) !== stamp &&
          vocab[tid].length >= FUZZY_MIN_TOKEN_LENGTH &&
          editDistanceAtMostOne(queryToken, vocab[tid])
        ) {
          const code = isWordFormVariant(queryToken, vocab[tid])
            ? TOKEN_CODE_INFLECTED
            : TOKEN_CODE_FUZZY;
          scores[tid] = shiftedStamp | code;
          tokIds.push(tid);
          estDocs += tokOffsets[tid + 1] - tokOffsets[tid];
        }
      }
    } else {
      const minLen = Math.max(FUZZY_MIN_TOKEN_LENGTH, qLen - 1);
      const maxLen = Math.min(this.maxTokenLen, qLen + 1);
      for (let targetLen = minLen; targetLen <= maxLen; targetLen++) {
        const lMap = this.leftByLen[targetLen];
        if (!lMap) continue;
        const mid = targetLen >> 1;
        const rLen = targetLen - mid;

        const leftBucket = lMap.get(queryToken.slice(0, mid));
        if (leftBucket) {
          for (let i = 0; i < leftBucket.length; i++) {
            const tid = leftBucket[i];
            if ((scores[tid] >>> 3) !== stamp && editDistanceAtMostOne(queryToken, vocab[tid])) {
              const code = isWordFormVariant(queryToken, vocab[tid])
                ? TOKEN_CODE_INFLECTED
                : TOKEN_CODE_FUZZY;
              scores[tid] = shiftedStamp | code;
              tokIds.push(tid);
              estDocs += tokOffsets[tid + 1] - tokOffsets[tid];
            }
          }
        }

        const rightBucket = this.rightByLen[targetLen]!.get(queryToken.slice(qLen - rLen));
        if (rightBucket) {
          for (let i = 0; i < rightBucket.length; i++) {
            const tid = rightBucket[i];
            if ((scores[tid] >>> 3) !== stamp && editDistanceAtMostOne(queryToken, vocab[tid])) {
              const code = isWordFormVariant(queryToken, vocab[tid])
                ? TOKEN_CODE_INFLECTED
                : TOKEN_CODE_FUZZY;
              scores[tid] = shiftedStamp | code;
              tokIds.push(tid);
              estDocs += tokOffsets[tid + 1] - tokOffsets[tid];
            }
          }
        }
      }

      const astral = this.astralTokens;
      for (let i = 0; i < astral.length; i++) {
        const tid = astral[i];
        if ((scores[tid] >>> 3) !== stamp && editDistanceAtMostOne(queryToken, vocab[tid])) {
          const code = isWordFormVariant(queryToken, vocab[tid])
            ? TOKEN_CODE_INFLECTED
            : TOKEN_CODE_FUZZY;
          scores[tid] = shiftedStamp | code;
          tokIds.push(tid);
          estDocs += tokOffsets[tid + 1] - tokOffsets[tid];
        }
      }
    }

    return { tokIds, estDocs, slot: { scores, stamp } };
  }

  /**
   * Collect candidate item IDs AND return aligned per-query-token O(1) score
   * slots (one per unique query token) so exact field scoring performs zero
   * string comparisons.
   */
  collectCandidatesWithScores(queryTokens: readonly string[]): QueryCandidatePlan {
    const qCount = queryTokens.length;
    if (qCount === 0) return { candidates: [], slots: [] };

    if (qCount === 1) {
      const { tokIds, estDocs, slot } = this.scoreQueryToken(queryTokens[0], 0);
      if (estDocs === 0) return { candidates: [], slots: [] };
      const tokOffsets = this.tokOffsets;
      const tokItems = this.tokItems;
      if (tokIds.length === 1) {
        const tid = tokIds[0];
        return {
          candidates: tokItems.subarray(tokOffsets[tid], tokOffsets[tid + 1]),
          slots: [slot],
        };
      }
      const stamp = this.reserveItemStamps(1);
      const itemMark = this.itemMark;
      const candidates: number[] = [];
      for (let i = 0; i < tokIds.length; i++) {
        const tid = tokIds[i];
        for (let p = tokOffsets[tid], end = tokOffsets[tid + 1]; p < end; p++) {
          const itemId = tokItems[p];
          if (itemMark[itemId] !== stamp) {
            itemMark[itemId] = stamp;
            candidates.push(itemId);
          }
        }
      }
      return { candidates, slots: [slot] };
    }

    // Deduplicate query tokens while computing one score slot per unique token.
    const uniqueTokens: string[] = [];
    for (let i = 0; i < qCount; i++) {
      const tok = queryTokens[i];
      if (!uniqueTokens.includes(tok)) uniqueTokens.push(tok);
    }

    const plans: { tokIds: number[]; estDocs: number; slot: TokenScoreSlot }[] = [];
    const slots: TokenScoreSlot[] = new Array(uniqueTokens.length);
    for (let i = 0; i < uniqueTokens.length; i++) {
      const plan = this.scoreQueryToken(uniqueTokens[i], i);
      if (plan.estDocs === 0) return { candidates: [], slots: [] };
      plans.push(plan);
      slots[i] = plan.slot;
    }

    if (plans.length === 1) {
      const { tokIds } = plans[0];
      const tokOffsets = this.tokOffsets;
      const tokItems = this.tokItems;
      if (tokIds.length === 1) {
        const tid = tokIds[0];
        return {
          candidates: tokItems.subarray(tokOffsets[tid], tokOffsets[tid + 1]),
          slots,
        };
      }
      const stamp = this.reserveItemStamps(1);
      const itemMark = this.itemMark;
      const candidates: number[] = [];
      for (let i = 0; i < tokIds.length; i++) {
        const tid = tokIds[i];
        for (let p = tokOffsets[tid], end = tokOffsets[tid + 1]; p < end; p++) {
          const itemId = tokItems[p];
          if (itemMark[itemId] !== stamp) {
            itemMark[itemId] = stamp;
            candidates.push(itemId);
          }
        }
      }
      return { candidates, slots };
    }

    plans.sort((a, b) => a.estDocs - b.estDocs);

    const tokOffsets = this.tokOffsets;
    const tokItems = this.tokItems;
    const itemMark = this.itemMark;
    const baseStamp = this.reserveItemStamps(plans.length);

    let candidates: number[] = [];
    const firstToks = plans[0].tokIds;
    for (let i = 0; i < firstToks.length; i++) {
      const tid = firstToks[i];
      for (let p = tokOffsets[tid], end = tokOffsets[tid + 1]; p < end; p++) {
        const itemId = tokItems[p];
        if (itemMark[itemId] !== baseStamp) {
          itemMark[itemId] = baseStamp;
          candidates.push(itemId);
        }
      }
    }

    for (let step = 1; step < plans.length; step++) {
      if (candidates.length <= 24 && plans[step].estDocs > candidates.length * 4) {
        break;
      }
      const prevStamp = baseStamp + step - 1;
      const nextStamp = baseStamp + step;
      const nextCandidates: number[] = [];
      const stepToks = plans[step].tokIds;
      for (let i = 0; i < stepToks.length; i++) {
        const tid = stepToks[i];
        for (let p = tokOffsets[tid], end = tokOffsets[tid + 1]; p < end; p++) {
          const itemId = tokItems[p];
          if (itemMark[itemId] === prevStamp) {
            itemMark[itemId] = nextStamp;
            nextCandidates.push(itemId);
          }
        }
      }
      candidates = nextCandidates;
      if (candidates.length === 0) return { candidates: [], slots: [] };
    }

    return { candidates, slots };
  }
}
