import { casiCsv } from "@/lib/appalti-senza-gara-contract";
import { loadAppaltiSenzaGara } from "@/lib/appalti-senza-gara-store";
import { DocumentUnavailableError } from "@/lib/receipt-document-store";

// One URL without parameters: every direct award above threshold, so anyone can check the count.
export const dynamic = "force-dynamic";

const headers = { "cache-control": "public, max-age=0, s-maxage=86400, stale-while-revalidate=604800", "x-robots-tag": "noindex" };

export async function GET(): Promise<Response> {
  try {
    const data = await loadAppaltiSenzaGara();
    return new Response(casiCsv(data), {
      headers: {
        ...headers,
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="affidamenti-diretti-sopra-soglia-2019-2025.csv"',
      },
    });
  } catch (error) {
    if (!(error instanceof DocumentUnavailableError)) throw error;
    return Response.json({ error: "Dati temporaneamente non disponibili." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
