import type { AiAttachment } from "./attachment-contracts";

/** Shared UI contract: no credentials, model results or provider state are persisted. */
export const AI_PROVIDERS = {
  regolo: {
    // deepseek-v4.1-flash is the free model too: fastest planning measured on Regolo, and it reads images.
    label: "Regolo", defaultModel: "deepseek-v4.1-flash",
    models: ["deepseek-v4.1-flash", "glm5.3", "glm5.2"],
    keysUrl: "https://dashboard.regolo.ai", privacyUrl: "https://regolo.ai/privacy-policy/",
  },
  openrouter: {
    label: "OpenRouter", defaultModel: "openai/gpt-5.6-luna",
    models: ["openai/gpt-5.6-luna", "openai/gpt-4.1-mini", "openai/gpt-5-mini", "anthropic/claude-haiku-4.5"],
    keysUrl: "https://openrouter.ai/settings/keys", privacyUrl: "https://openrouter.ai/privacy",
  },
  openai: {
    label: "OpenAI", defaultModel: "gpt-4.1-mini",
    models: ["gpt-4.1-mini", "gpt-5-mini"],
    keysUrl: "https://platform.openai.com/api-keys", privacyUrl: "https://developers.openai.com/api/docs/guides/your-data",
  },
  anthropic: {
    label: "Anthropic", defaultModel: "claude-haiku-4-5-20251001",
    models: ["claude-haiku-4-5-20251001", "claude-sonnet-5"],
    keysUrl: "https://platform.claude.com/settings/keys", privacyUrl: "https://www.anthropic.com/legal/privacy",
  },
} as const;
export type AiProvider = keyof typeof AI_PROVIDERS;
export type AiReasoning = "auto" | "none" | "medium";
export type AiConnection = { provider: AiProvider; model: string; apiKey: string; reasoning?: AiReasoning };
export type AiMessage = { role: "user" | "assistant"; content: string; attachments?: AiAttachment[] };
export const AI_MAX_HISTORY_MESSAGES = 6;
export const AI_MAX_HISTORY_CHARS = 16_000;
export const AI_MAX_PROMPT_CHARS = 8_000;
export const AI_MAX_TEXT_CHARS = 8_000;
export const AI_MAX_OUTPUT_TOKENS = 2_048;
export const AI_MAX_FOLLOW_UPS = 3;
export const AI_MAX_FOLLOW_UP_CHARS = 120;
export const AI_MAX_PROVIDER_RESPONSE_BYTES = 262_144;
/** Total bytes of one provider stream. Each token travels in its own ~230-byte frame, private reasoning
 * included: 4,096 output tokens need about 1 MB. The text itself stays under AI_MAX_TEXT_CHARS. */
export const AI_MAX_PROVIDER_STREAM_BYTES = 2_097_152;
export const AI_MAX_EVIDENCE_CHARS = 24_000;
export const AI_MAX_QUERIES = 2;
// Total wall-clock cap for one chat turn. Phase deadlines (byok-engine) are stricter;
// the total stays below the 90-second quota lease so the release/refund RPCs still fit.
export const AI_REQUEST_TIMEOUT_MS = 80_000;
export const AI_REQUEST_MAX_BYTES = 4_000_000;
// Only for code "free_busy": how long the client should wait before retrying by itself.
export const AI_FREE_BUSY_RETRY_MS = 2_000;
export const AI_MODEL_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,119}$/u;
export const AI_KEY_PATTERN = /^[\x21-\x7E]{16,512}$/u;
/** `period` is what the data covers; `asOf` is the snapshot date of the source, never shown as a period. */
export type AiSource = { name: string; url: string; period?: string; asOf?: string };
/** `href` is the DVNS page built from this dataset, chosen by the server. */
export type AiEvidence = { dataset: string; title: string; href?: string; sources: AiSource[]; caveat?: string };
/** A same-origin DVNS page chosen by the server, never by the model. */
export type AiSiteLink = { href: string; title: string; description?: string };
export const AI_MAX_SITE_LINKS = 4;
export type AiAnswer = {
  ok: true; kind: "ai_answer"; provider: AiProvider; model: string; text: string; evidence: AiEvidence[];
  /** Optional on the wire so answers produced before this field still validate. */
  siteLinks?: AiSiteLink[];
  /** Questions the reader can ask next: plain text written by the model, bounded and never sent by themselves. */
  followUps?: string[];
};
export type AiFailure = {
  ok: false; kind: "ai_error"; code: string; message: string;
  /** Present only when a free question was returned: it consumed no daily quota. */
  quotaRefunded?: true;
  /** Present only with code "free_busy"; the client may retry by itself after this interval. */
  retryAfterMs?: number;
};
export type AiResponse = AiAnswer | AiFailure;
/** Root-relative path on this site: no scheme, host, protocol-relative prefix, backslash or control character. */
export function isInternalSiteHref(value: unknown): value is string {
  return typeof value === "string" && value.length <= 300 && /^\/(?![/\\])[^\s\\\p{Cc}]*$/u.test(value);
}
function isAiSiteLink(value: unknown): value is AiSiteLink {
  if (!value || typeof value !== "object") return false;
  const link = value as Record<string, unknown>;
  return isInternalSiteHref(link.href) && typeof link.title === "string" && link.title.length > 0 && link.title.length <= 120 &&
    (link.description === undefined || (typeof link.description === "string" && link.description.length <= 240));
}
function isAiProvider(value: unknown): value is AiProvider {
  return typeof value === "string" && Object.hasOwn(AI_PROVIDERS, value);
}
export function isAiResponse(value: unknown): value is AiResponse {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  if (item.ok === false && item.kind === "ai_error") {
    if (typeof item.code !== "string" || typeof item.message !== "string") return false;
    if (item.quotaRefunded !== undefined && item.quotaRefunded !== true) return false;
    const retry = item.retryAfterMs;
    if (retry !== undefined && !(typeof retry === "number" && Number.isInteger(retry) && retry >= 0 && retry <= 15_000)) return false;
    return true;
  }
  if (item.ok !== true || item.kind !== "ai_answer" || !isAiProvider(item.provider) || typeof item.model !== "string" || typeof item.text !== "string" || item.text.length > AI_MAX_TEXT_CHARS || !Array.isArray(item.evidence) || item.evidence.length > AI_MAX_QUERIES) return false;
  if (item.siteLinks !== undefined && (!Array.isArray(item.siteLinks) || item.siteLinks.length > AI_MAX_SITE_LINKS || !item.siteLinks.every(isAiSiteLink))) return false;
  if (item.followUps !== undefined && (!Array.isArray(item.followUps) || item.followUps.length > AI_MAX_FOLLOW_UPS || !item.followUps.every((text: unknown) => typeof text === "string" && text.length > 0 && text.length <= AI_MAX_FOLLOW_UP_CHARS))) return false;
  return item.evidence.every((entry: unknown) => {
    if (!entry || typeof entry !== "object") return false;
    const evidence = entry as Record<string, unknown>;
    return typeof evidence.dataset === "string" && typeof evidence.title === "string" && (evidence.href === undefined || isInternalSiteHref(evidence.href)) && (evidence.caveat === undefined || typeof evidence.caveat === "string") && Array.isArray(evidence.sources) && evidence.sources.length <= 8 && evidence.sources.every((source: unknown) => {
      if (!source || typeof source !== "object") return false;
      const s = source as Record<string, unknown>;
      if (typeof s.name !== "string" || typeof s.url !== "string" || (s.period !== undefined && typeof s.period !== "string") || (s.asOf !== undefined && typeof s.asOf !== "string")) return false;
      try { const url = new URL(s.url); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
    });
  });
}
