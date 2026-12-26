import { righeElenco } from "@/lib/comuni-consumo-suolo-contract";
import { loadConsumoSuolo } from "@/lib/comuni-consumo-suolo-store";
import { DocumentUnavailableError } from "@/lib/receipt-document-store";

// One URL without parameters: the browser asks for it only when someone searches, filters or sorts the list.
export const dynamic = "force-dynamic";

const headers = { "cache-control": "public, max-age=0, s-maxage=86400, stale-while-revalidate=604800", "x-robots-tag": "noindex" };

export async function GET(): Promise<Response> {
  try {
    const data = await loadConsumoSuolo();
    return Response.json({ version: data.version, rows: righeElenco(data) }, { headers });
  } catch (error) {
    if (!(error instanceof DocumentUnavailableError)) throw error;
    return Response.json({ error: "Dati temporaneamente non disponibili." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
