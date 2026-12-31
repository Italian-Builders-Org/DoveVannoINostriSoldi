import integratedCatalog from "@/data/generated/integrated/catalog.json";
import type { CatalogRow } from "@/lib/site-data/catalog";
import { querySiteData, siteDataIndex, suggestCodes } from "@/lib/site-data/query";
import { SiteDataNotFoundError } from "@/lib/site-data/query-types";
import { respondSiteData } from "@/lib/site-data/respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const CORPUS: readonly CatalogRow[] = integratedCatalog.datasets.map(({ id, title }) => ({ codice: id, titolo: title }));

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  return respondSiteData(request, async (query) => {
    if (code === "indice") return siteDataIndex(CORPUS, query);
    try {
      return await querySiteData({ ...query, code });
    } catch (error) {
      if (error instanceof SiteDataNotFoundError) throw new SiteDataNotFoundError(error.message, suggestCodes(code, CORPUS));
      throw error;
    }
  });
}
