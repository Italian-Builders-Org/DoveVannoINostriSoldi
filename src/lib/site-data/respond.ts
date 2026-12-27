import "server-only";

import { redactText } from "@/lib/site-data/document";
import { isInternalRequest } from "@/lib/site-data/internal-access";
import { SITE_DATA_MAX_LIMIT, SiteDataNotFoundError, SiteDataQueryError, type SiteDataQuery } from "@/lib/site-data/query-types";

const integer = (value: string | null, fallback: number, minimum: number, maximum: number, name: string): number => {
  if (value === null) return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < minimum || number > maximum) throw new SiteDataQueryError(`${name} deve essere tra ${minimum} e ${maximum}.`);
  return number;
};
// Never stored by a shared cache: the key would not be checked again.
const HEADERS = { "Cache-Control": "private, no-store", "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
const reply = (status: number, value: unknown) => new Response(redactText(JSON.stringify(value)), { status, headers: HEADERS });

export async function respondSiteData(request: Request, answer: (query: SiteDataQuery) => Promise<unknown>): Promise<Response> {
  if (!isInternalRequest(request)) return reply(404, { error: "Pagina non trovata." });
  try {
    const params = new URL(request.url).searchParams;
    const text = (name: string, max: number) => {
      const value = params.get(name)?.trim();
      if (value && value.length > max) throw new SiteDataQueryError(`${name} troppo lungo.`);
      return value || undefined;
    };
    return reply(200, await answer({
      table: text("table", 40), query: text("query", 200),
      limit: integer(params.get("limit"), 20, 1, SITE_DATA_MAX_LIMIT, "limit"), offset: integer(params.get("offset"), 0, 0, 100_000, "offset"),
    }));
  } catch (error) {
    if (error instanceof SiteDataNotFoundError) return reply(404, { error: error.message, simili: error.similar });
    if (error instanceof SiteDataQueryError) return reply(400, { error: error.message });
    console.error("dati-sito: lettura non riuscita", error instanceof Error ? error.message : error);
    return reply(503, { error: "Dati temporaneamente non disponibili: riprova tra poco." });
  }
}
