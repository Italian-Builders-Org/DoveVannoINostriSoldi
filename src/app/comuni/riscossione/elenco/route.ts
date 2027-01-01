import { righeElenco } from "@/lib/comuni-riscossione-contract";
import { ComuniRiscossioneUnavailableError, loadComuniRiscossione } from "@/lib/comuni-riscossione-store";

// One URL without parameters: the browser asks for it only when someone searches, filters or sorts the list.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const data = await loadComuniRiscossione();
    return Response.json({ version: data.version, year: data.latestYear, rows: righeElenco(data) }, {
      headers: { "cache-control": "public, max-age=0, s-maxage=86400, stale-while-revalidate=604800", "x-robots-tag": "noindex" },
    });
  } catch (error) {
    if (error instanceof ComuniRiscossioneUnavailableError) {
      return Response.json({ error: "Dati temporaneamente non disponibili." }, { status: 503, headers: { "cache-control": "no-store" } });
    }
    throw error;
  }
}
