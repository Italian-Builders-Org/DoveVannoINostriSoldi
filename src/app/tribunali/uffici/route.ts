import { DocumentUnavailableError } from "@/lib/receipt-document-store";
import { schede } from "@/lib/tribunali-contract";
import { loadTribunali } from "@/lib/tribunali-store";

// One URL without parameters: the browser asks for it once, when someone opens an office.
export const dynamic = "force-dynamic";

const headers = { "cache-control": "public, max-age=0, s-maxage=86400, stale-while-revalidate=604800", "x-robots-tag": "noindex" };

export async function GET(): Promise<Response> {
  try {
    return Response.json(schede(await loadTribunali()), { headers });
  } catch (error) {
    if (!(error instanceof DocumentUnavailableError)) throw error;
    return Response.json({ error: "Dati temporaneamente non disponibili." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
