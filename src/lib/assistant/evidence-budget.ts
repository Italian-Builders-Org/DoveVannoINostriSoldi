import { AI_MAX_EVIDENCE_CHARS } from "@/lib/assistant/byok-contracts";
import type { AiEvidence } from "@/lib/assistant/byok-contracts";
import type { DatasetQuery } from "@/lib/mcp/catalog";

export type ChatEvidenceResult = { query: DatasetQuery; data: unknown; source: AiEvidence;
  /** Per-person values computed by the application on the national population. */
  euroPerAbitante?: Record<string, number>;
  /** Rows left out of each shortened list, by path: the model must not read a cut list as complete. */
  righeOmesse?: Record<string, number> };

export function isUsableChatEvidence(data: unknown): boolean {
  return Boolean(data) && typeof data === "object" && !Array.isArray(data);
}

export function chatEvidenceJson(results: readonly ChatEvidenceResult[]): string {
  return JSON.stringify(results);
}

function serializedLength(results: readonly ChatEvidenceResult[]): number {
  return chatEvidenceJson(results).length;
}

const LONGEST_LIST = 200;
/** Rows kept in the lists inside each row, tried before touching the outer ones: a table of contracts with
 * twenty years each must lose old years, not the contract the reader asked about. */
const INNER_CAPS = [200, 25, 12, 6, 3];
const SHORTEST_LIST = 3;

const periodOf = (entry: unknown): string => {
  const { year, anno, Anno, period } = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
  return String(year ?? anno ?? Anno ?? period ?? "").match(/^(?:19|20)\d{2}\S*$/u)?.[0] ?? "";
};

/** Lists start with what matters most, except series over time: there the latest periods do. */
function firstRows(rows: readonly unknown[], cap: number): readonly unknown[] {
  const [first, last] = [periodOf(rows[0]), periodOf(rows.at(-1))];
  return first && last > first ? rows.slice(-cap) : rows.slice(0, cap);
}

function shortenLists(value: unknown, [cap, inner]: readonly [number, number], path: string, omitted: Record<string, number>): unknown {
  if (Array.isArray(value)) {
    if (value.length > cap) omitted[path || "righe"] = Math.max(omitted[path || "righe"] ?? 0, value.length - cap);
    return firstRows(value, cap).map((entry) => shortenLists(entry, [inner, inner], path, omitted));
  }
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, shortenLists(entry, [cap, inner], path ? `${path}.${key}` : key, omitted)]));
}

/** File hashes and retrieval details: the sources shown under the answer already come with the result. */
function withoutProvenance(result: ChatEvidenceResult): ChatEvidenceResult {
  const { provenance: _provenance, ...data } = result.data as Record<string, unknown>;
  void _provenance;
  return { ...result, data };
}

/** Shorten the lists of one source as little as needed; null when they are not what makes it large. */
function shortenResult(result: ChatEvidenceResult, maxChars: number): ChatEvidenceResult | null {
  const light = withoutProvenance(result);
  if (serializedLength([light]) <= maxChars) return light;
  const cut = (outer: number, inner: number) => {
    const righeOmesse: Record<string, number> = {};
    const next = { ...light, data: shortenLists(light.data, [outer, inner], "", righeOmesse), righeOmesse };
    return serializedLength([next]) <= maxChars ? next : null;
  };
  for (const inner of INNER_CAPS) {
    const next = cut(LONGEST_LIST, inner);
    if (next) return next;
  }
  // The longest outer list that fits: a fixed ladder dropped nine regions out of 21 to save 300 characters.
  let best: ChatEvidenceResult | null = null;
  for (let low = SHORTEST_LIST, high = LONGEST_LIST; low <= high;) {
    const middle = Math.floor((low + high) / 2);
    const next = cut(middle, SHORTEST_LIST);
    if (next) { best = next; low = middle + 1; } else high = middle - 1;
  }
  return best;
}

/** Shorten the lists of the largest source until the payload fits; drop a source only when its lists are not
 * what makes it large, and refuse when nothing remains. */
export function fitChatEvidenceResults(
  results: readonly ChatEvidenceResult[],
  maxChars: number = AI_MAX_EVIDENCE_CHARS,
): { results: ChatEvidenceResult[]; refused: boolean } {
  if (!results.length) return { results: [], refused: false };

  let items = results.map((entry) => ({ ...entry }));
  const cut = new Set<AiEvidence>();
  while (serializedLength(items) > maxChars && items.length > 1) {
    let worstIndex = 0;
    let worstSize = -1;
    for (let index = 0; index < items.length; index += 1) {
      const size = JSON.stringify(items[index]).length;
      if (size > worstSize) {
        worstSize = size;
        worstIndex = index;
      }
    }
    // Two rich sources: a comparison needs both, even with fewer rows each.
    const others = serializedLength(items.filter((_, index) => index !== worstIndex));
    const shortened = cut.has(items[worstIndex].source) ? null : shortenResult(items[worstIndex], Math.max(maxChars - others - 1, Math.floor(maxChars / items.length)));
    if (shortened) cut.add(shortened.source);
    items = shortened ? items.map((item, index) => index === worstIndex ? shortened : item) : items.filter((_, index) => index !== worstIndex);
  }

  if (items.length === 1 && serializedLength(items) > maxChars) {
    const shortened = shortenResult(items[0], maxChars);
    if (shortened) items = [shortened];
  }

  if (serializedLength(items) > maxChars || !items.length) {
    return { results: [], refused: true };
  }
  return { results: items, refused: false };
}
