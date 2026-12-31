import { queryArchive } from "@/lib/site-data/archives";
import { SiteDataNotFoundError } from "@/lib/site-data/query-types";
import { respondSiteData } from "@/lib/site-data/respond";
import { isArchive } from "@/lib/site-data/sources";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  return respondSiteData(request, (query) => {
    if (!isArchive(code)) throw new SiteDataNotFoundError(`Nessun archivio con codice ${code}.`);
    return queryArchive({ ...query, code });
  });
}
