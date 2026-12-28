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

const ROW_CAPS = [200, 100, 50, 25, 12, 6, 3];

function shortenLists(value: unknown, cap: number, path: string, omitted: Record<string, number>): unknown {
  if (Array.isArray(value)) {
    if (value.length > cap) omitted[path || "righe"] = Math.max(omitted[path || "righe"] ?? 0, value.length - cap);
    return value.slice(0, cap).map((entry) => shortenLists(entry, cap, path, omitted));
  }
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, shortenLists(entry, cap, path ? `${path}.${key}` : key, omitted)]));
}

/** Shorten the lists of one source as little as needed; null when they are not what makes it large. */
function shortenResult(result: ChatEvidenceResult, maxChars: number): ChatEvidenceResult | null {
  for (const cap of ROW_CAPS) {
    const righeOmesse: Record<string, number> = {};
    const next = { ...result, data: shortenLists(result.data, cap, "", righeOmesse), righeOmesse };
    if (serializedLength([next]) <= maxChars) return next;
  }
  return null;
}

/** Shorten the lists of the largest source until the payload fits; drop a source only when its lists are not
 * what makes it large, and refuse when nothing remains. */
export function fitChatEvidenceResults(
  results: readonly ChatEvidenceResult[],
  maxChars: number = AI_MAX_EVIDENCE_CHARS,
): { results: ChatEvidenceResult[]; refused: boolean } {
  if (!results.length) return { results: [], refused: false };

  let items = results.map((entry) => ({ ...entry }));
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
    const shortened = items[worstIndex].righeOmesse ? null : shortenResult(items[worstIndex], Math.max(maxChars - others - 1, Math.floor(maxChars / items.length)));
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