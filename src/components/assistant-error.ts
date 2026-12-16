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

// The client owns the wording users read: one specific sentence per code, never the provider's
// upstream text. Codes without an entry (authentication, credits, model, ...) keep the server's
// own already-specific message instead of a generic fallback.
const FAILURE_MESSAGES: Record<string, string> = {
  timeout: "La risposta ha impiegato troppo tempo. Riprova.",
  provider: "Il servizio AI non è raggiungibile in questo momento. Riprova tra poco.",
  interrupted: "La risposta si è interrotta.",
  free_busy: "C'è già una richiesta in corso. Attendi qualche secondo e riprova.",
  free_limit: "Hai esaurito le domande gratuite di oggi. Collega la tua chiave o riprova domani.",
  empty_prompt: "Scrivi una domanda prima di inviare.",
  // Network drop with no server response: the client itself produced this failure.
  data_unavailable: "Non riesco a raggiungere il servizio. Riprova tra poco.",
  busy: "L'assistente è momentaneamente occupato. Riprova tra poco.",
  rate_limit: "Troppe richieste. Riprova tra poco.",
};

export function failureMessage(failure: AiFailure): string {
  return FAILURE_MESSAGES[failure.code] ?? failure.message;
}
