import { AI_MAX_OUTPUT_TOKENS } from "@/lib/assistant/byok-contracts";
import { FREE_MODEL } from "@/lib/assistant/free-contracts";
import { DEFAULT_FREE_RESERVE_MODEL, readAssistantModelEnv } from "@/lib/assistant/model-env";

/** Reasoning effort sent to Regolo; "default" omits `reasoning_effort` and keeps the provider default. */
export type RegoloReasoningEffort = "none" | "low" | "high" | "default";

export type RegoloModelProfile = {
  /** Whether the model accepts inline JPEG images in messages. */
  vision: boolean;
  /** Effort for the planning tool call. */
  plan: RegoloReasoningEffort;
  /** Effort for the streamed answer call. */
  answer: (needsReasoning: boolean) => RegoloReasoningEffort;
  /**
   * Provider output-token cap. Reasoning models burn reasoning tokens inside this
   * budget (Regolo counts them against max_tokens), so only they get a raised cap;
   * the 8_000-character answer limit (AI_MAX_TEXT_CHARS) still applies downstream.
   */
  maxOutputTokens: number;
};

/** Reserve model for the free tier: entered on slowness, errors and interrupted streams. */
export const FREE_RESERVE_MODEL = readAssistantModelEnv("ASSISTANT_FREE_FALLBACK_MODEL", DEFAULT_FREE_RESERVE_MODEL);

// Profiles from the Regolo measurements of 16 dic 2026, real planning prompt (~9,500 input tokens):
// - deepseek-v4.1-flash: plan default 3,8-4,1 s with correct plans (with "none" it sometimes sends
//   limit: 20, which the application refuses and costs a corrected attempt); answer "none" streams
//   its first token in 0,7 s and holds punctuation-safe text; answer default covers
//   money/period/provenance boundaries flagged by needsReasoning (first token 3,3 s). Reads images:
//   a turn with images needs no other model.
// - glm5.3: plan with effort low 4,5-4,7 s with correct plans; answer first token 1,4 s. Never send
//   "none" (17-30 s and once finish_reason "length": reasoning still consumes the token budget,
//   hence the raised max_tokens); no vision, so it cannot back up a turn containing images.
// - glm5.2: legacy BYOK profile, unchanged (effort none keeps the chat budget out of private reasoning).
export const REGOLO_MODEL_PROFILES: Record<string, RegoloModelProfile> = {
  [FREE_MODEL]: {
    vision: true,
    plan: "default",
    answer: (needsReasoning) => (needsReasoning ? "default" : "none"),
    maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
  },
  [FREE_RESERVE_MODEL]: {
    vision: false,
    plan: "low",
    answer: () => "low",
    maxOutputTokens: 4096,
  },
  "glm5.2": {
    vision: false,
    plan: "none",
    answer: () => "none",
    maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
  },
};

export function regoloProfile(model: string): RegoloModelProfile | undefined {
  return Object.hasOwn(REGOLO_MODEL_PROFILES, model) ? REGOLO_MODEL_PROFILES[model] : undefined;
}

/** Effort for a Regolo call; undefined keeps the request free of reasoning parameters. */
export function regoloReasoningEffort(model: string, phase: "plan" | "answer", needsReasoning: boolean): RegoloReasoningEffort | undefined {
  const profile = regoloProfile(model);
  if (!profile) return undefined;
  return phase === "plan" ? profile.plan : profile.answer(needsReasoning);
}

/** Provider output-token cap for a Regolo model; unknown models keep the shared cap. */
export function regoloMaxOutputTokens(model: string): number {
  return regoloProfile(model)?.maxOutputTokens ?? AI_MAX_OUTPUT_TOKENS;
}
