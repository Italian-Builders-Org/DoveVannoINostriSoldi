import { buildTrainstatsBundle, type TrainstatsBundleQuery } from "@/lib/trainstats/aggregate-bundle";
import { loadTrainstatsManifest, TrainstatsFetchError } from "@/lib/trainstats/fetch";

const CACHE_CONTROL = "public, s-maxage=3600, stale-while-revalidate=86400";

function parseQuery(url: URL): TrainstatsBundleQuery | { error: string } {
  const manifestYears = ["2019", "2020", "2021", "2022", "2023", "2024", "2025", "2026"];
  const year = url.searchParams.get("year") ?? "2025";
  if (!/^\d{4}$/u.test(year) || !manifestYears.includes(year)) {
    return { error: "Anno non valido." };
  }
  const categoria = (url.searchParams.get("categoria") ?? "").trim();
  const monthFrom = Number(url.searchParams.get("monthFrom") ?? "1");
  const monthTo = Number(url.searchParams.get("monthTo") ?? "12");
  if (
    !Number.isInteger(monthFrom) ||
    !Number.isInteger(monthTo) ||
    monthFrom < 1 ||
    monthTo > 12 ||
    monthFrom > monthTo
  ) {
    return { error: "Intervallo di mesi non valido." };
  }
  return { year, categoria, monthFrom, monthTo };
}

export async function GET(request: Request) {
  const parsed = parseQuery(new URL(request.url));
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }
  try {
    const [bundle, manifest] = await Promise.all([buildTrainstatsBundle(parsed), loadTrainstatsManifest()]);
    return Response.json(
      {
        query: parsed,
        years: manifest.years,
        bundle,
      },
      { headers: { "Cache-Control": CACHE_CONTROL } },
    );
  } catch (error) {
    if (error instanceof TrainstatsFetchError) {
      return Response.json({ error: error.message }, { status: 502 });
    }
    throw error;
  }
}