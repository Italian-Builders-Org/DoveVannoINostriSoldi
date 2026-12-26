import { randomInt, randomUUID } from "node:crypto";
import { APPLICATION_LIMITS, applicationTimingRejection, parseApplication } from "@/lib/community/application";
import { readCommunityMailConfig, sendConfirmationCode } from "@/lib/community/confirmation-email";
import { communityDatabaseUrl, submitApplication } from "@/lib/community/store";
import { jsonResponse, readBoundedBody, rejectPublicPost } from "@/lib/http/public-post-guard";
import { clientAddress, SlidingWindowLimiter } from "@/lib/report/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const GUARD = { maxRequestBytes: APPLICATION_LIMITS.requestBytesMax } as const;
const TEN_MINUTES = 10 * 60 * 1_000;
// Per warm instance; the database function also caps submissions per hour across instances.
const perAddress = new SlidingWindowLimiter({ windowMs: TEN_MINUTES, max: 5 });
const perInstance = new SlidingWindowLimiter({ windowMs: TEN_MINUTES, max: 60 });

const failure = (status: number, message: string) => jsonResponse({ ok: false, message }, status);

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

  const parsed = parseApplication(payload);
  if (!parsed.ok) return failure(400, parsed.message);
  const entry = parsed.value;
  const id = randomUUID();
  // Same answer as a real submission, so a form filler learns nothing.
  if (entry.website !== "") return jsonResponse({ ok: true, applicationId: id }, 202);
  const timing = applicationTimingRejection(entry.openedAt);
  if (timing) return failure(400, timing);

  const address = clientAddress(request);
  if ((address && !perAddress.consume(address)) || !perInstance.consume("instance")) {
    return failure(429, "Troppe richieste in poco tempo. Riprova tra dieci minuti.");
  }

  let step = "configurazione";
  try {
    // Both are needed: without email the application could never be confirmed.
    communityDatabaseUrl();
    const mail = readCommunityMailConfig();
    if (!mail) throw new Error("Email non configurata");
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    step = "database";
    if (await submitApplication(id, code, entry) === "limite") {
      return failure(429, "Troppe richieste in poco tempo. Riprova tra un'ora.");
    }
    step = "email";
    await sendConfirmationCode(mail, entry.email, code, id);
  } catch {
    // Only the step: database and mail errors can quote what the person wrote.
    console.error(`[collabora] candidatura non salvata: ${step}`);
    return failure(503, "Non siamo riusciti a inviarti il codice di conferma. Riprova tra qualche minuto.");
  }
  return jsonResponse({ ok: true, applicationId: id }, 202);
}
