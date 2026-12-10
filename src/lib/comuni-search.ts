import "server-only";

import { getMunicipalitySearchEntities } from "@/lib/siope-municipality-detail";

export type ComuniSearchHit = Readonly<{
  codiceIpa: string;
  name: string;
  province: string | null;
  region: string | null;
  taxCode: string;
}>;

const LOWERCASE_PARTICLES = /^(di|de|del|della|dei|delle|dello|da|e|ed|in|sul|sulla)$/i;
const ELIDED_WORD = /^[A-Z]'/i;
const COMUNE_PREFIX = /^comune di\s+/i;

const ALPHABET_SIZE = 37;
const BIGRAM_SPACE = ALPHABET_SIZE * ALPHABET_SIZE;
const TRIGRAM_SPACE = ALPHABET_SIZE * ALPHABET_SIZE * ALPHABET_SIZE;

function charToCode(ch: number): number {
  if (ch === 32) return 0;
  if (ch <= 57) return ch - 47;
  return ch - 86;
}

function normalizeSearch(value: string): string {
  const len = value.length;
  if (len === 0) return "";
  let alreadyClean = true;
  let prevSpace = true;
  for (let i = 0; i < len; i++) {
    const ch = value.charCodeAt(i);
    if (ch >= 128) {
      return value
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLocaleLowerCase("it-IT")
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
    }
    if ((ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57)) {
      prevSpace = false;
    } else if (ch === 32 && !prevSpace) {
      prevSpace = true;
    } else {
      alreadyClean = false;
    }
  }
  if (alreadyClean && !prevSpace) return value;

  const codes: number[] = [];
  let inSpace = true;
  for (let i = 0; i < len; i++) {
    let ch = value.charCodeAt(i);
    if (ch >= 65 && ch <= 90) ch += 32;
    if ((ch >= 97 && ch <= 122) || (ch >= 48 && ch <= 57)) {
      if (inSpace && codes.length > 0) codes.push(32);
      codes.push(ch);
      inSpace = false;
    } else {
      inSpace = true;
    }
  }
  return codes.length === 0 ? "" : String.fromCharCode(...codes);
}

export function displayMunicipalityName(name: string): string {
  const trimmed = name.trim().replace(COMUNE_PREFIX, "");
  return trimmed
    .split(/\s+/)
    .map((word) => {
      if (LOWERCASE_PARTICLES.test(word)) {
        return word.toLocaleLowerCase("it-IT");
      }
      if (ELIDED_WORD.test(word) && word.length > 2) {
        return word.charAt(0).toLocaleUpperCase("it-IT")
          + word.charAt(1)
          + word.slice(2).toLocaleLowerCase("it-IT");
      }
      return word.charAt(0).toLocaleUpperCase("it-IT") + word.slice(1).toLocaleLowerCase("it-IT");
    })
    .join(" ");
}

type CsrIndex = Readonly<{
  offsets: Int32Array;
  ids: Int32Array;
}>;

type ComuniSearchIndex = {
  hits: readonly ComuniSearchHit[];
  normalizedNames: readonly string[];
  normalizedDisplayNames: readonly string[];
  normalizedCodes: readonly string[];
  allDisplayInName: boolean;
  exactDisplay: Map<string, number[]>;
  wordPrefix: Map<string, number[]>;
  prefix3: CsrIndex;
  trigrams: CsrIndex;
  prefix2: CsrIndex | null;
  bigrams: CsrIndex | null;
};

function buildTrigramCsr(
  normalizedNames: readonly string[],
  normalizedCodes: readonly string[],
): CsrIndex {
  const count = normalizedNames.length;
  const counts = new Int32Array(TRIGRAM_SPACE);
  const seen = new Int32Array(TRIGRAM_SPACE).fill(-1);
  let total = 0;

  for (let id = 0; id < count; id++) {
    const name = normalizedNames[id];
    for (let i = 0, end = name.length - 2; i < end; i++) {
      const code =
        (charToCode(name.charCodeAt(i)) * ALPHABET_SIZE + charToCode(name.charCodeAt(i + 1))) * ALPHABET_SIZE +
        charToCode(name.charCodeAt(i + 2));
      if (seen[code] !== id) {
        seen[code] = id;
        counts[code]++;
        total++;
      }
    }
    const ipa = normalizedCodes[id];
    for (let i = 0, end = ipa.length - 2; i < end; i++) {
      const code =
        (charToCode(ipa.charCodeAt(i)) * ALPHABET_SIZE + charToCode(ipa.charCodeAt(i + 1))) * ALPHABET_SIZE +
        charToCode(ipa.charCodeAt(i + 2));
      if (seen[code] !== id) {
        seen[code] = id;
        counts[code]++;
        total++;
      }
    }
  }

  const offsets = new Int32Array(TRIGRAM_SPACE + 1);
  for (let i = 0; i < TRIGRAM_SPACE; i++) {
    offsets[i + 1] = offsets[i] + counts[i];
  }

  const ids = new Int32Array(total);
  const cursor = offsets.subarray(0, TRIGRAM_SPACE).slice();
  seen.fill(-1);

  for (let id = 0; id < count; id++) {
    const name = normalizedNames[id];
    for (let i = 0, end = name.length - 2; i < end; i++) {
      const code =
        (charToCode(name.charCodeAt(i)) * ALPHABET_SIZE + charToCode(name.charCodeAt(i + 1))) * ALPHABET_SIZE +
        charToCode(name.charCodeAt(i + 2));
      if (seen[code] !== id) {
        seen[code] = id;
        ids[cursor[code]++] = id;
      }
    }
    const ipa = normalizedCodes[id];
    for (let i = 0, end = ipa.length - 2; i < end; i++) {
      const code =
        (charToCode(ipa.charCodeAt(i)) * ALPHABET_SIZE + charToCode(ipa.charCodeAt(i + 1))) * ALPHABET_SIZE +
        charToCode(ipa.charCodeAt(i + 2));
      if (seen[code] !== id) {
        seen[code] = id;
        ids[cursor[code]++] = id;
      }
    }
  }

  return { offsets, ids };
}

function buildPrefix3Csr(normalizedDisplayNames: readonly string[]): CsrIndex {
  const count = normalizedDisplayNames.length;
  const counts = new Int32Array(TRIGRAM_SPACE);
  let total = 0;

  for (let id = 0; id < count; id++) {
    const name = normalizedDisplayNames[id];
    if (name.length >= 3) {
      const code =
        (charToCode(name.charCodeAt(0)) * ALPHABET_SIZE + charToCode(name.charCodeAt(1))) * ALPHABET_SIZE +
        charToCode(name.charCodeAt(2));
      counts[code]++;
      total++;
    }
  }

  const offsets = new Int32Array(TRIGRAM_SPACE + 1);
  for (let i = 0; i < TRIGRAM_SPACE; i++) {
    offsets[i + 1] = offsets[i] + counts[i];
  }

  const ids = new Int32Array(total);
  const cursor = offsets.subarray(0, TRIGRAM_SPACE).slice();

  for (let id = 0; id < count; id++) {
    const name = normalizedDisplayNames[id];
    if (name.length >= 3) {
      const code =
        (charToCode(name.charCodeAt(0)) * ALPHABET_SIZE + charToCode(name.charCodeAt(1))) * ALPHABET_SIZE +
        charToCode(name.charCodeAt(2));
      ids[cursor[code]++] = id;
    }
  }

  return { offsets, ids };
}

function ensureBigramIndexes(index: ComuniSearchIndex): { prefix2: CsrIndex; bigrams: CsrIndex } {
  if (index.prefix2 && index.bigrams) {
    return { prefix2: index.prefix2, bigrams: index.bigrams };
  }
  const count = index.normalizedNames.length;
  const pCounts = new Int32Array(BIGRAM_SPACE);
  const bCounts = new Int32Array(BIGRAM_SPACE);
  const seen = new Int32Array(BIGRAM_SPACE).fill(-1);
  let pTotal = 0;
  let bTotal = 0;

  for (let id = 0; id < count; id++) {
    const disp = index.normalizedDisplayNames[id];
    if (disp.length >= 2) {
      const pCode = charToCode(disp.charCodeAt(0)) * ALPHABET_SIZE + charToCode(disp.charCodeAt(1));
      pCounts[pCode]++;
      pTotal++;
    }
    const name = index.normalizedNames[id];
    for (let i = 0, end = name.length - 1; i < end; i++) {
      const code = charToCode(name.charCodeAt(i)) * ALPHABET_SIZE + charToCode(name.charCodeAt(i + 1));
      if (seen[code] !== id) {
        seen[code] = id;
        bCounts[code]++;
        bTotal++;
      }
    }
    const ipa = index.normalizedCodes[id];
    for (let i = 0, end = ipa.length - 1; i < end; i++) {
      const code = charToCode(ipa.charCodeAt(i)) * ALPHABET_SIZE + charToCode(ipa.charCodeAt(i + 1));
      if (seen[code] !== id) {
        seen[code] = id;
        bCounts[code]++;
        bTotal++;
      }
    }
  }

  const pOffsets = new Int32Array(BIGRAM_SPACE + 1);
  const bOffsets = new Int32Array(BIGRAM_SPACE + 1);
  for (let i = 0; i < BIGRAM_SPACE; i++) {
    pOffsets[i + 1] = pOffsets[i] + pCounts[i];
    bOffsets[i + 1] = bOffsets[i] + bCounts[i];
  }

  const pIds = new Int32Array(pTotal);
  const bIds = new Int32Array(bTotal);
  const pCursor = pOffsets.subarray(0, BIGRAM_SPACE).slice();
  const bCursor = bOffsets.subarray(0, BIGRAM_SPACE).slice();
  seen.fill(-1);

  for (let id = 0; id < count; id++) {
    const disp = index.normalizedDisplayNames[id];
    if (disp.length >= 2) {
      const pCode = charToCode(disp.charCodeAt(0)) * ALPHABET_SIZE + charToCode(disp.charCodeAt(1));
      pIds[pCursor[pCode]++] = id;
    }
    const name = index.normalizedNames[id];
    for (let i = 0, end = name.length - 1; i < end; i++) {
      const code = charToCode(name.charCodeAt(i)) * ALPHABET_SIZE + charToCode(name.charCodeAt(i + 1));
      if (seen[code] !== id) {
        seen[code] = id;
        bIds[bCursor[code]++] = id;
      }
    }
    const ipa = index.normalizedCodes[id];
    for (let i = 0, end = ipa.length - 1; i < end; i++) {
      const code = charToCode(ipa.charCodeAt(i)) * ALPHABET_SIZE + charToCode(ipa.charCodeAt(i + 1));
      if (seen[code] !== id) {
        seen[code] = id;
        bIds[bCursor[code]++] = id;
      }
    }
  }

  index.prefix2 = { offsets: pOffsets, ids: pIds };
  index.bigrams = { offsets: bOffsets, ids: bIds };
  return { prefix2: index.prefix2, bigrams: index.bigrams };
}

function buildSearchIndex(): ComuniSearchIndex {
  const entities = getMunicipalitySearchEntities();
  const collator = new Intl.Collator("it");
  const count = entities.length;
  const order = Array.from({ length: count }, (_, i) => i);
  order.sort((left, right) => collator.compare(entities[left].denominazione, entities[right].denominazione));

  const hits = new Array<ComuniSearchHit>(count);
  const normalizedNames = new Array<string>(count);
  const normalizedDisplayNames = new Array<string>(count);
  const normalizedCodes = new Array<string>(count);
  const exactDisplay = new Map<string, number[]>();
  const wordPrefix = new Map<string, number[]>();
  let allDisplayInName = true;

  for (let id = 0; id < count; id++) {
    const entity = entities[order[id]];
    const rawName = entity.denominazione;
    hits[id] = Object.freeze({
      codiceIpa: entity.codiceIpa,
      name: rawName,
      province: null,
      region: null,
      taxCode: entity.codiceFiscale ?? "",
    });

    const normName = normalizeSearch(rawName);
    let normDisplay: string;
    let ascii = true;
    for (let i = 0; i < rawName.length; i++) {
      if (rawName.charCodeAt(i) >= 128) {
        ascii = false;
        break;
      }
    }
    if (ascii) {
      const trimmed = rawName.trim();
      const stripped = trimmed.replace(COMUNE_PREFIX, "");
      normDisplay = stripped === trimmed ? normName : normalizeSearch(stripped);
    } else {
      normDisplay = normalizeSearch(displayMunicipalityName(rawName));
    }
    const normCode = normalizeSearch(entity.codiceIpa);

    normalizedNames[id] = normName;
    normalizedDisplayNames[id] = normDisplay;
    normalizedCodes[id] = normCode;
    if (allDisplayInName && !normName.includes(normDisplay)) {
      allDisplayInName = false;
    }

    const exactList = exactDisplay.get(normDisplay);
    if (exactList) exactList.push(id);
    else exactDisplay.set(normDisplay, [id]);

    let spaceIdx = normDisplay.indexOf(" ");
    while (spaceIdx !== -1) {
      const prefix = normDisplay.slice(0, spaceIdx);
      const list = wordPrefix.get(prefix);
      if (list) list.push(id);
      else wordPrefix.set(prefix, [id]);
      spaceIdx = normDisplay.indexOf(" ", spaceIdx + 1);
    }
  }

  return {
    hits,
    normalizedNames,
    normalizedDisplayNames,
    normalizedCodes,
    allDisplayInName,
    exactDisplay,
    wordPrefix,
    prefix3: buildPrefix3Csr(normalizedDisplayNames),
    trigrams: buildTrigramCsr(normalizedNames, normalizedCodes),
    prefix2: null,
    bigrams: null,
  };
}

// Build only for an actual search; the committed snapshot stays fixed per instance.
let searchIndex: ComuniSearchIndex | undefined;

function matchesEntry(index: ComuniSearchIndex, id: number, needle: string): boolean {
  return index.normalizedNames[id].includes(needle) || index.normalizedCodes[id].includes(needle);
}

/** Lightweight municipal name search for `/api/comuni/search` (no profile / corpus imports). */
export function searchComuni(query: string, limit = 12): readonly ComuniSearchHit[] {
  const needle = normalizeSearch(query);
  const needleLen = needle.length;
  if (needleLen < 2) return [];
  const truncatedLimit = Number.isFinite(limit) ? Math.trunc(limit) : limit;
  if (truncatedLimit === 0 || Number.isNaN(truncatedLimit)) return [];

  const index = (searchIndex ??= buildSearchIndex());
  const hits = index.hits;
  const effectiveLimit = truncatedLimit > 0 ? truncatedLimit : hits.length;
  const out: ComuniSearchHit[] = [];
  const checkInclude = !index.allDisplayInName;

  // Rank 0: exact normalized display name match (already sorted by Italian collation).
  const exactIds = index.exactDisplay.get(needle);
  if (exactIds) {
    for (let i = 0; i < exactIds.length; i++) {
      const id = exactIds[i];
      if (checkInclude && !matchesEntry(index, id, needle)) continue;
      out.push(hits[id]);
      if (out.length === effectiveLimit) return truncatedLimit > 0 ? out : out.slice(0, truncatedLimit);
    }
  }

  // Rank 1: word-boundary prefix match (`display.startsWith(needle + " ")`).
  const wordIds = index.wordPrefix.get(needle);
  if (wordIds) {
    for (let i = 0; i < wordIds.length; i++) {
      const id = wordIds[i];
      if (checkInclude && !matchesEntry(index, id, needle)) continue;
      out.push(hits[id]);
      if (out.length === effectiveLimit) return truncatedLimit > 0 ? out : out.slice(0, truncatedLimit);
    }
  }

  const displayNames = index.normalizedDisplayNames;

  if (needleLen >= 3) {
    // Select rarest (and second-rarest when helpful) trigram posting list across `needle`.
    const trigramOffsets = index.trigrams.offsets;
    const trigramIds = index.trigrams.ids;
    let bestStart = 0;
    let bestEnd = 0;
    let bestLen = 0x7fffffff;
    let secondStart = 0;
    let secondEnd = 0;
    let secondLen = 0x7fffffff;

    for (let i = 0, end = needleLen - 2; i < end; i++) {
      const code =
        (charToCode(needle.charCodeAt(i)) * ALPHABET_SIZE + charToCode(needle.charCodeAt(i + 1))) * ALPHABET_SIZE +
        charToCode(needle.charCodeAt(i + 2));
      const start = trigramOffsets[code];
      const stop = trigramOffsets[code + 1];
      const len = stop - start;
      if (len === 0) {
        return truncatedLimit > 0 ? out : out.slice(0, truncatedLimit);
      }
      if (len < bestLen) {
        secondStart = bestStart;
        secondEnd = bestEnd;
        secondLen = bestLen;
        bestStart = start;
        bestEnd = stop;
        bestLen = len;
      } else if (len < secondLen && start !== bestStart) {
        secondStart = start;
        secondEnd = stop;
        secondLen = len;
      }
    }

    // Rank 2: non-word-boundary prefix match (`display.startsWith(needle)`).
    const firstCode =
      (charToCode(needle.charCodeAt(0)) * ALPHABET_SIZE + charToCode(needle.charCodeAt(1))) * ALPHABET_SIZE +
      charToCode(needle.charCodeAt(2));
    const pStart = index.prefix3.offsets[firstCode];
    const pEnd = index.prefix3.offsets[firstCode + 1];
    const pLen = pEnd - pStart;
    if (pLen > 0) {
      const scanIds = pLen <= bestLen ? index.prefix3.ids : trigramIds;
      const scanStart = pLen <= bestLen ? pStart : bestStart;
      const scanEnd = pLen <= bestLen ? pEnd : bestEnd;
      for (let i = scanStart; i < scanEnd; i++) {
        const id = scanIds[i];
        const disp = displayNames[id];
        if (
          disp.length > needleLen &&
          disp.charCodeAt(needleLen) !== 32 &&
          disp.startsWith(needle) &&
          (!checkInclude || matchesEntry(index, id, needle))
        ) {
          out.push(hits[id]);
          if (out.length === effectiveLimit) return truncatedLimit > 0 ? out : out.slice(0, truncatedLimit);
        }
      }
    }

    // Rank 3: substring match in normalized name or code (excluding Ranks 0-2).
    if (secondLen < 0x7fffffff && bestLen > 48) {
      let a = bestStart;
      let b = secondStart;
      while (a < bestEnd && b < secondEnd) {
        const idA = trigramIds[a];
        const idB = trigramIds[b];
        if (idA === idB) {
          if (!displayNames[idA].startsWith(needle) && matchesEntry(index, idA, needle)) {
            out.push(hits[idA]);
            if (out.length === effectiveLimit) return truncatedLimit > 0 ? out : out.slice(0, truncatedLimit);
          }
          a++;
          b++;
        } else if (idA < idB) {
          a++;
        } else {
          b++;
        }
      }
    } else {
      for (let i = bestStart; i < bestEnd; i++) {
        const id = trigramIds[i];
        if (!displayNames[id].startsWith(needle) && matchesEntry(index, id, needle)) {
          out.push(hits[id]);
          if (out.length === effectiveLimit) return truncatedLimit > 0 ? out : out.slice(0, truncatedLimit);
        }
      }
    }
  } else {
    // 2-character query path using lazy bigram CSR.
    const { prefix2, bigrams } = ensureBigramIndexes(index);
    const code = charToCode(needle.charCodeAt(0)) * ALPHABET_SIZE + charToCode(needle.charCodeAt(1));
    const pStart = prefix2.offsets[code];
    const pEnd = prefix2.offsets[code + 1];
    const pIds = prefix2.ids;
    for (let i = pStart; i < pEnd; i++) {
      const id = pIds[i];
      const disp = displayNames[id];
      if (
        disp.length > 2 &&
        disp.charCodeAt(2) !== 32 &&
        (!checkInclude || matchesEntry(index, id, needle))
      ) {
        out.push(hits[id]);
        if (out.length === effectiveLimit) return truncatedLimit > 0 ? out : out.slice(0, truncatedLimit);
      }
    }

    const bStart = bigrams.offsets[code];
    const bEnd = bigrams.offsets[code + 1];
    const bIds = bigrams.ids;
    for (let i = bStart; i < bEnd; i++) {
      const id = bIds[i];
      if (!displayNames[id].startsWith(needle)) {
        out.push(hits[id]);
        if (out.length === effectiveLimit) return truncatedLimit > 0 ? out : out.slice(0, truncatedLimit);
      }
    }
  }

  return truncatedLimit > 0 ? out : out.slice(0, truncatedLimit);
}
