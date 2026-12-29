import { NextRequest, NextResponse } from "next/server";
import { logSafeErrorMessage } from "@/lib/data/openbdap-response";
import {
  StateAdministrationNotFoundError,
  StatePaymentPeriodUnavailableError,
} from "@/lib/bdap-payments";
import { resolveStateAdministrationSpending } from "@/lib/data/resolve-state-spending";
import { parseReferencePeriod } from "@/lib/data/reference-period";
import { ConcurrencyLimiter } from "@/lib/report/rate-limit";
import { runWithRequestBudget } from "@/lib/search/request-budget";

const OPENBDAP_UNAVAILABLE_MESSAGE =
  "OpenBDAP non risponde in questo momento (manutenzione o interruzione temporanea della fonte). Riprova più tardi.";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const ADMIN_SPENDING_REQUEST_TIMEOUT_MS = 10_000;
// Shorter than the request budget, so a slow source still leaves time for the stored data.
const ADMIN_SPENDING_SOURCE_BUDGET_MS = 8_000;
const administrationSpendingConcurrency = new ConcurrencyLimiter(3);

function unavailable(message: string, status: number, retryAfter: string): Response {
  return NextResponse.json(
    { ok: false, source: "RGS / OpenBDAP", error: message },
    {
      status,
      headers: { "Cache-Control": "private, no-store", "Retry-After": retryAfter },
    },
  );
}

type RouteContext = { params: Promise<{ codice: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const requestedPeriod = parseReferencePeriod(request.nextUrl.searchParams);
  if (!requestedPeriod.ok) {
    return NextResponse.json(
      { ok: false, error: requestedPeriod.error },
      { status: 400 },
    );
  }

  const { codice } = await context.params;

  const release = administrationSpendingConcurrency.tryAcquire();
  if (!release) {
    return unavailable("Dettaglio amministrazione temporaneamente occupato.", 503, "5");
  }

  try {
    const outcome = await runWithRequestBudget(
      request.signal,
      ADMIN_SPENDING_REQUEST_TIMEOUT_MS,
      (signal) => resolveStateAdministrationSpending(
        decodeURIComponent(codice),
        requestedPeriod.value,
        { signal, budgetMs: ADMIN_SPENDING_SOURCE_BUDGET_MS },
      ),
    );
    if (outcome.timedOut) {
      return unavailable("La fonte OpenBDAP ha superato il tempo massimo.", 504, "10");
    }
    const { data: spending, serveMode, verifiedCopyAsOf } = outcome.value;

    return NextResponse.json(
      {
        ok: true,
        source: {
          owner: "Ragioneria Generale dello Stato",
          platform: "OpenBDAP",
          cadence: "rilasci mensili e consuntivi annuali",
          normalization: "DoveVannoINostriSoldi",
        },
        scope:
          spending.period.releaseKind === "consuntivo"
            ? "Pagamenti del consuntivo annuale dell'esercizio indicato."
            : "Pagamenti cumulati dall'inizio dell'anno al mese indicato.",
        ...spending,
        ...(verifiedCopyAsOf ? { verifiedCopyAsOf } : {}),
      },
      {
        headers: {
          // An answer served during an outage must not outlive it on the CDN.
          "Cache-Control": serveMode === "live"
            ? "public, s-maxage=3600, stale-while-revalidate=21600"
            : "public, s-maxage=300",
        },
      },
    );
  } catch (error) {
    if (request.signal.aborted) throw error;
    const notFound =
      error instanceof StateAdministrationNotFoundError ||
      error instanceof StatePaymentPeriodUnavailableError;
    // Only not-found errors are written for readers; any other failure stays
    // in the server log instead of leaking parse or network details.
    if (!notFound) console.warn("api/spese/stato/amministrazioni:", logSafeErrorMessage(error));

    return NextResponse.json(
      {
        ok: false,
        source: "RGS / OpenBDAP",
        observedAt: new Date().toISOString(),
        error: notFound ? error.message : OPENBDAP_UNAVAILABLE_MESSAGE,
      },
      { status: notFound ? 404 : 503 },
    );
  } finally {
    release();
  }
}
