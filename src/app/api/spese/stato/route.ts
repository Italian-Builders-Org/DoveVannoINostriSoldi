import { NextRequest, NextResponse } from "next/server";
import { logSafeErrorMessage } from "@/lib/data/openbdap-response";
import { StatePaymentPeriodUnavailableError } from "@/lib/bdap-payments";
import { resolveStateSpendingSnapshot } from "@/lib/data/resolve-state-spending";
import { parseReferencePeriod } from "@/lib/data/reference-period";
import { ConcurrencyLimiter } from "@/lib/report/rate-limit";
import { runWithRequestBudget } from "@/lib/search/request-budget";

const OPENBDAP_UNAVAILABLE_MESSAGE =
  "OpenBDAP non risponde in questo momento (manutenzione o interruzione temporanea della fonte). Riprova più tardi.";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const STATE_SPENDING_REQUEST_TIMEOUT_MS = 10_000;
const stateSpendingConcurrency = new ConcurrencyLimiter(3);

function unavailable(message: string, status: number, retryAfter: string): Response {
  return NextResponse.json(
    { ok: false, source: "RGS / OpenBDAP", error: message },
    {
      status,
      headers: { "Cache-Control": "private, no-store", "Retry-After": retryAfter },
    },
  );
}

export async function GET(request: NextRequest) {
  const requestedPeriod = parseReferencePeriod(request.nextUrl.searchParams);
  if (!requestedPeriod.ok) {
    return NextResponse.json(
      { ok: false, error: requestedPeriod.error },
      { status: 400 },
    );
  }

  const release = stateSpendingConcurrency.tryAcquire();
  if (!release) {
    return unavailable("Spesa statale temporaneamente occupata.", 503, "5");
  }

  try {
    const outcome = await runWithRequestBudget(
      request.signal,
      STATE_SPENDING_REQUEST_TIMEOUT_MS,
      async (signal) => {
        if (requestedPeriod.value.month !== undefined) {
          const { getStateSpendingSnapshot } = await import("@/lib/bdap-payments");
          return {
            snapshot: await getStateSpendingSnapshot({ ...requestedPeriod.value, signal }),
            verifiedCopyAsOf: null as string | null,
          };
        }
        const resolved = await resolveStateSpendingSnapshot(
          requestedPeriod.value.year === undefined ? {} : { year: requestedPeriod.value.year },
          { signal },
        );
        if (!resolved) throw new Error("OpenBDAP non risponde");
        return {
          snapshot: resolved.snapshot,
          verifiedCopyAsOf: resolved.verifiedCopyAsOf,
        };
      },
    );
    if (outcome.timedOut) {
      return unavailable("La fonte OpenBDAP ha superato il tempo massimo.", 504, "10");
    }
    const { snapshot, verifiedCopyAsOf } = outcome.value;

    return NextResponse.json(
      {
        ok: true,
        source: {
          owner: "Ragioneria Generale dello Stato",
          platform: "OpenBDAP",
          cadence: "rilasci mensili e consuntivi annuali",
          normalization: "DoveVannoINostriSoldi",
        },
        ...snapshot,
        ...(verifiedCopyAsOf ? { verifiedCopyAsOf } : {}),
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=21600",
        },
      },
    );
  } catch (error) {
    if (request.signal.aborted) throw error;
    const unavailable = error instanceof StatePaymentPeriodUnavailableError;
    // Only the period error is written for readers; any other failure (HTML
    // maintenance page, parse or network error) stays in the server log.
    if (!unavailable) console.warn("api/spese/stato:", logSafeErrorMessage(error));
    return NextResponse.json(
      {
        ok: false,
        source: "RGS / OpenBDAP",
        observedAt: new Date().toISOString(),
        error: unavailable ? error.message : OPENBDAP_UNAVAILABLE_MESSAGE,
      },
      { status: unavailable ? 404 : 503 },
    );
  } finally {
    release();
  }
}
