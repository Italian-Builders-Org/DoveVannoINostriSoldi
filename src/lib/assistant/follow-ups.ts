import { AI_MAX_FOLLOW_UP_CHARS, AI_MAX_FOLLOW_UPS } from "@/lib/assistant/byok-contracts";

/**
 * Follow-up questions written by the model after its answer, behind a marker line:
 * they cost no extra call and no delay on the first word. The reader never sees the
 * marker or the raw list: the splitter holds back anything that could still become it.
 */
export const FOLLOW_UP_MARKER = "[[seguito]]";

/** Where the held tail starts: the end of the text that could be the beginning of the marker. */
function heldFrom(text: string): number {
  const lower = text.toLowerCase();
  for (let size = Math.min(FOLLOW_UP_MARKER.length - 1, text.length); size >= 0; size -= 1) {
    if (lower.endsWith(FOLLOW_UP_MARKER.slice(0, size))) return text.length - size;
  }
  return text.length;
}

export function createFollowUpSplitter(onDelta: (text: string) => void) {
  let held = "";
  let closed = false;
  return {
    push(text: string) {
      if (closed) return;
      held += text;
      const marker = held.toLowerCase().indexOf(FOLLOW_UP_MARKER);
      closed = marker >= 0;
      const end = closed ? held.slice(0, marker).trimEnd().length : heldFrom(held);
      if (end > 0) onDelta(held.slice(0, end));
      held = held.slice(end);
    },
    /** The provider completed: what was held is ordinary text unless the marker arrived. */
    flush() {
      if (!closed && held) onDelta(held);
      held = "";
    },
  };
}

const comparable = (text: string) => text.toLocaleLowerCase("it-IT").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Short, distinct questions only: anything else the model wrote is dropped. */
export function cleanFollowUps(lines: readonly string[], prompt: string): string[] {
  const seen = new Set([comparable(prompt)]);
  const result: string[] = [];
  for (const line of lines) {
    const text = line.replace(/^\s*(?:[-–*•]\s*|\d+[.)]\s+)/u, "").replace(/\*\*|__|`/gu, "").trim();
    if (!text.endsWith("?") || text.length > AI_MAX_FOLLOW_UP_CHARS || /https?:|www\.|[<>[\]]/iu.test(text)) continue;
    const key = comparable(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(text);
    if (result.length === AI_MAX_FOLLOW_UPS) break;
  }
  return result;
}

export function splitFollowUps(answer: string, prompt: string): { text: string; followUps: string[] } {
  const marker = answer.toLowerCase().indexOf(FOLLOW_UP_MARKER);
  if (marker < 0) return { text: answer, followUps: [] };
  return { text: answer.slice(0, marker).trimEnd(), followUps: cleanFollowUps(answer.slice(marker + FOLLOW_UP_MARKER.length).split("\n"), prompt) };
}
