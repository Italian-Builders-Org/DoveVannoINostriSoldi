import { parseWaitlistRequest, WAITLIST_NOTICE_VERSION, type WaitlistEntry } from "@/lib/dvns-law-waitlist";
import { jsonResponse, readBoundedBody, rejectPublicPost } from "@/lib/http/public-post-guard";
import { clientAddress, SlidingWindowLimiter } from "@/lib/report/rate-limit";
import { lawDatabase } from "@/lib/snapshot-database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

const GUARD = { maxRequestBytes: 4_096 } as const;
const TEN_MINUTES = 10 * 60 * 1_000;
// Per warm instance; the database function also caps sign-ups per hour across instances.
const perAddress = new SlidingWindowLimiter({ windowMs: TEN_MINUTES, max: 5 });
const perInstance = new SlidingWindowLimiter({ windowMs: TEN_MINUTES, max: 100 });

const failure = (status: number, message: string) => jsonResponse({ ok: false, message }, status);

async function subscribe({ email, profile, interest }: WaitlistEntry): Promise<boolean> {
  // The DVNS Law role defaults to read-only transactions and can only execute this function:
  // it cannot read, change or delete the list.
  const rows = await lawDatabase().begin("read write", (tx) =>
    tx<{ accolta: boolean }[]>`select dvns_lista_attesa.iscrivi(${email}, ${profile}, ${WAITLIST_NOTICE_VERSION}, ${interest}) as accolta`);
  return rows[0]?.accolta === true;
}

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

  const parsed = parseWaitlistRequest(payload);
  if (!parsed.ok) return failure(400, parsed.message);
  if (parsed.bot) return jsonResponse({ ok: true }, 200);

  const address = clientAddress(request);
  if ((address && !perAddress.consume(address)) || !perInstance.consume("instance")) {
    return failure(429, "Troppe richieste in poco tempo. Riprova tra dieci minuti.");
  }

  try {
    if (!(await subscribe(parsed.entry))) return failure(429, "Troppe richieste in poco tempo. Riprova più tardi.");
  } catch (error) {
    // Only the error class: the address and the message must never reach the logs.
    console.error("[dvns-law] lista d'attesa non disponibile", error instanceof Error ? error.name : "");
    return failure(503, "Non siamo riusciti a salvare il tuo contatto. Riprova tra qualche minuto.");
  }
  return jsonResponse({ ok: true }, 200);
}
