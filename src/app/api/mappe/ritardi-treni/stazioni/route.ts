import { parseTrainstatsCsv } from "@/lib/trainstats/csv";
import { fetchTrainstatsText, loadTrainstatsManifest, TrainstatsFetchError } from "@/lib/trainstats/fetch";

const CACHE_CONTROL = "public, s-maxage=86400, stale-while-revalidate=604800";

export type TrainstatsStationSearchItem = {
  cod: string;
  nome: string;
};

export async function GET() {
  try {
    const manifest = await loadTrainstatsManifest();
    const text = await fetchTrainstatsText(manifest.station_names_file ?? "station_names.csv");
    const items: TrainstatsStationSearchItem[] = [];
    for (const row of parseTrainstatsCsv(text)) {
      const cod = String(row.cod_stazione ?? "").trim();
      if (!cod) continue;
      items.push({ cod, nome: String(row.nome_stazione ?? cod).trim() });
    }
    return Response.json({ items }, { headers: { "Cache-Control": CACHE_CONTROL } });
  } catch (error) {
    if (error instanceof TrainstatsFetchError) {
      return Response.json({ error: error.message }, { status: 502 });
    }
    throw error;
  }
}