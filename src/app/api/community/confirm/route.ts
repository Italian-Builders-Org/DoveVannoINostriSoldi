import { parseConfirmation } from "@/lib/community/application";
import { confirmApplication, type ConfirmationOutcome } from "@/lib/community/store";
import { jsonResponse, readBoundedBody, rejectPublicPost } from "@/lib/http/public-post-guard";
import { clientAddress, SlidingWindowLimiter } from "@/lib/report/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

const GUARD = { maxRequestBytes: 512 } as const;
// The database allows five attempts for each code; this only bounds bursts.
const perAddress = new SlidingWindowLimiter({ windowMs: 10 * 60 * 1_000, max: 20 });

const failure = (status: number, message: string) => jsonResponse({ ok: false, message }, status);

const REPLIES: Record<ConfirmationOutcome, () => Response> = {
  confermata: () => jsonResponse({ ok: true, alreadyPresent: false }),
  gia_presente: () => jsonResponse({ ok: true, alreadyPresent: true }),
  codice_errato: () => failure(400, "Il codice non è corretto. Controlla l'email e riprova."),
  scaduta: () => failure(410, "Il codice è scaduto o non è più valido. Invia di nuovo la candidatura."),
};

export async function POST(request: Request) {
  const rejected = rejectPublicPost(request, GUARD);
  if (rejected) return rejected;

  let payload: unknown;
  try {
    const body = await readBoundedBody(request, GUARD);
    if (body instanceof Response) return body;
    payload = JSON.parse(body);
  } catch {
    return failure(400, "Richiesta non valida.");
  }
  const parsed = parseConfirmation(payload);
  if (!parsed.ok) return failure(400, parsed.message);

  const address = clientAddress(request);
  if (address && !perAddress.consume(address)) {
    return failure(429, "Troppi tentativi in poco tempo. Riprova tra dieci minuti.");
  }
  try {
    return REPLIES[await confirmApplication(parsed.value.applicationId, parsed.value.code)]();
  } catch {
    console.error("[collabora] conferma non disponibile");
    return failure(503, "Non siamo riusciti a confermare la candidatura. Riprova tra qualche minuto.");
  }
}
