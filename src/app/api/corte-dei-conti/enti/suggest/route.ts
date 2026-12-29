import { suggestCorteDeiContiEnti, CorteDeiContiUnavailableError } from "@/lib/corte-dei-conti-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
  try {
    const hits = await suggestCorteDeiContiEnti(query);
    return Response.json(
      { ok: true, query, hits },
      { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } },
    );
  } catch (error) {
    if (error instanceof CorteDeiContiUnavailableError) {
      return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
    }
    throw error;
  }
}