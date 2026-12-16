import type { AiFailure, AiResponse } from "@/lib/assistant/byok-contracts";

// Optional fields the server adds to an AiFailure on the wire; the shared type catches up
// separately, so the client reads them by shape and never assumes they are present.

/** True when the free question behind this failure was returned instead of counted. */
export function failureQuotaRefunded(value: AiResponse): boolean {
  return value.ok === false && (value as { quotaRefunded?: unknown }).quotaRefunded === true;
}

/** A bounded retry delay for `free_busy`: the structured field first, then the HTTP `Retry-After` header. */
export function failureRetryAfterMs(value: AiResponse, retryAfterHeader: string | null): number | null {
  if (value.ok) return null;
  const field = (value as { retryAfterMs?: unknown }).retryAfterMs;
  if (typeof field === "number" && Number.isInteger(field) && field >= 0 && field <= 15_000) return field;
  if (retryAfterHeader && retryAfterHeader.trim()) {
    const seconds = Number(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 15) return Math.round(seconds * 1000);
  }
  return null;
}
