import type { AiResponse } from "@/lib/assistant/byok-contracts";

// `isAiResponse` already validated these optional fields (quotaRefunded only true, retryAfterMs 0..15 s).

/** True when the free question behind this failure was returned instead of counted. */
export function failureQuotaRefunded(value: AiResponse): boolean {
  return value.ok === false && value.quotaRefunded === true;
}

/** A bounded retry delay for `free_busy`: the structured field first, then the HTTP `Retry-After` header. */
export function failureRetryAfterMs(value: AiResponse, retryAfterHeader: string | null): number | null {
  if (value.ok) return null;
  const field = value.retryAfterMs;
  if (field !== undefined && Number.isInteger(field) && field >= 0 && field <= 15_000) return field;
  if (retryAfterHeader && retryAfterHeader.trim()) {
    const seconds = Number(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 15) return Math.round(seconds * 1000);
  }
  return null;
}
