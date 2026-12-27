import type { NextRequest } from "next/server";
import { queryRnaAiutiStato } from "@/lib/rna-aiuti-stato-snapshot";

const CACHE_CONTROL = "public, max-age=3600, stale-while-revalidate=86400";
const PARAMS = ["tabella", "anno", "voce", "forma"];

const invalid = (error: string) =>
  Response.json({ error }, { status: 400, headers: { "Cache-Control": "no-store" } });

export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  for (const name of params.keys()) {
    if (!PARAMS.includes(name) || params.getAll(name).length !== 1) {
      return invalid(`Parametro sconosciuto o ripetuto: usare una sola volta ${PARAMS.join(", ")}.`);
    }
  }

  const year = params.get("anno");
  if (year !== null && !/^\d{4}$/.test(year)) {
    return invalid("Il parametro anno deve essere un anno a quattro cifre.");
  }
  const table = params.get("tabella") ?? "total";
  const key = params.get("voce") ?? undefined;
  if (key !== undefined && table === "total") {
    return invalid("Il parametro voce richiede una tabella diversa da total, per esempio tabella=region.");
  }

  // No filter is mandatory: one table is served at a time and a test keeps each one under 200 KB.
  try {
    return Response.json(
      queryRnaAiutiStato({
        table,
        year: year === null ? undefined : Number(year),
        key,
        form: params.get("forma") ?? undefined,
      }),
      { headers: { "Cache-Control": CACHE_CONTROL } },
    );
  } catch (error) {
    return invalid(error instanceof Error ? error.message : "Richiesta non valida.");
  }
}
