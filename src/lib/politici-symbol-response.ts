import { partySymbol } from "@/lib/politici-symbols";

/**
 * Old symbol URLs point to the committed copy: no request to the party site, so a slow or
 * failing party server can no longer break the page or the build checks.
 */
export async function symbolResponse(id: string): Promise<Response> {
  const symbol = partySymbol(id);
  if (!symbol) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  return new Response(null, {
    status: 308,
    headers: { Location: symbol.localPath, "Cache-Control": "public, max-age=86400, s-maxage=604800", "X-Content-Type-Options": "nosniff" },
  });
}
