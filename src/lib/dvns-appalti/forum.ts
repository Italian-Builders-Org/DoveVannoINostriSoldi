import { PUBLIC_SITE_URL } from "@/lib/site";

/**
 * Collegamento al forum della comunità. Resta spento finché DVNS_FORUM_ENABLED non vale "1".
 * I parametri `title` e `body` sono quelli che i forum più diffusi usano per precompilare
 * una nuova discussione; `rif` identifica la pagina di partenza.
 */
export const FORUM_URL = "https://forum.dovevannoinostrisoldi.com";

export type RiferimentoForum = { tipo: "contratto" | "impresa" | "ente" | "analisi"; id: string; titolo: string; percorso: string };

export const forumAttivo = (env: Record<string, string | undefined> = process.env) => env.DVNS_FORUM_ENABLED === "1";

export function linkForum(r: RiferimentoForum, env: Record<string, string | undefined> = process.env): string | null {
  if (!forumAttivo(env)) return null;
  const url = new URL("/new-topic", FORUM_URL);
  url.searchParams.set("category", "appalti");
  url.searchParams.set("rif", `${r.tipo}:${r.id}`);
  url.searchParams.set("title", r.titolo.slice(0, 120));
  url.searchParams.set("body", `Riferimento: ${PUBLIC_SITE_URL}${r.percorso}\n\n`);
  return url.href;
}
