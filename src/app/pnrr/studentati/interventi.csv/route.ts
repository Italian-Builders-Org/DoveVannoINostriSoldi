import { createHash } from "node:crypto";

import { interventionsCsv } from "@/lib/studentati-pnrr";
import { loadStudentatiPnrr, StudentatiUnavailableError } from "@/lib/studentati-pnrr-store";

// One URL, one verified snapshot per instance: no query parameters, no per-request aggregation.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const data = await loadStudentatiPnrr();
    const body = interventionsCsv(data.interventions);
    return new Response(body, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="studentati-pnrr-interventi-${data.version}.csv"`,
        "cache-control": "public, max-age=0, s-maxage=86400, stale-while-revalidate=604800",
        "x-content-sha256": createHash("sha256").update(body).digest("hex"),
      },
    });
  } catch (error) {
    if (error instanceof StudentatiUnavailableError) {
      return new Response("Dati temporaneamente non disponibili.\n", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    }
    throw error;
  }
}
