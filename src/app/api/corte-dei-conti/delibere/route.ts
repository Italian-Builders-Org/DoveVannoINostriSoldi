import { searchCorteDeiContiDelibere, CorteDeiContiUnavailableError } from "@/lib/corte-dei-conti-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function intParam(value: string | null): number | undefined {
  if (!value || !/^-?\d+$/u.test(value)) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : undefined;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const result = await searchCorteDeiContiDelibere({
      q: (params.get("q") ?? "").trim() || undefined,
      enteKey: (params.get("ente") ?? "").trim() || undefined,
      codiceIstat: (params.get("istat") ?? "").trim() || undefined,
      anno: intParam(params.get("anno")),
      tipo: (params.get("tipo") ?? "").trim() || undefined,
      sezione: (params.get("sezione") ?? "").trim() || undefined,
      enteTipo: (params.get("enteTipo") ?? "").trim() || undefined,
      gravita: intParam(params.get("gravita")),
      esito: (params.get("esito") ?? "").trim() || undefined,
      criticita: (params.get("criticita") ?? "").trim() || undefined,
      soloPrimarie: params.get("primarie") !== "0",
      offset: intParam(params.get("offset")),
    });
    return Response.json(
      { ok: true, ...result },
      { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } },
    );
  } catch (error) {
    if (error instanceof CorteDeiContiUnavailableError) {
      return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
    }
    throw error;
  }
}