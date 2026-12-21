import { AI_MAX_EVIDENCE_CHARS } from "@/lib/assistant/byok-contracts";
import type { AiEvidence } from "@/lib/assistant/byok-contracts";
import type { DatasetQuery } from "@/lib/mcp/catalog";

export type ChatEvidenceResult = { query: DatasetQuery; data: unknown; source: AiEvidence };

export function isUsableChatEvidence(data: unknown): boolean {
  return Boolean(data) && typeof data === "object" && !Array.isArray(data);
}

export function chatEvidenceJson(results: readonly ChatEvidenceResult[]): string {
  return JSON.stringify(results);
}

function serializedLength(results: readonly ChatEvidenceResult[]): number {
  return chatEvidenceJson(results).length;
}

/** Drop the largest sources first until the payload fits, or refuse when nothing remains. */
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
    items = items.filter((_, index) => index !== worstIndex);
  }

  if (serializedLength(items) > maxChars || !items.length) {
    return { results: [], refused: true };
  }
  return { results: items, refused: false };
}