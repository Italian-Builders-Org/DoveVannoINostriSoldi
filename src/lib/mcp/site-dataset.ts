import "server-only";

import * as z from "zod/v4";

import { PUBLIC_SITE_URL } from "@/lib/site";
import { INTERNAL_HEADER, internalKey } from "@/lib/site-data/internal-access";
import { isArchive } from "@/lib/site-data/sources";

type SiteQuery = { code?: string; table?: string; query?: string; limit?: number; offset?: number };
const MAX_RESPONSE_BYTES = 340_000;

export class SiteCodeNotFoundError extends Error {}
export class SiteDataUnavailableError extends Error {}

/** "Tax credit natale", "tax_credit_natale" and "tax-credit-natale" are the same code. */
export const siteCode = (value: string): string => value.trim().toLowerCase().replace(/[\s_]+/gu, "-");

function origin(): string {
  if (process.env.VERCEL === "1") return PUBLIC_SITE_URL;
  // `next start` and `next dev` publish their own port.
  return `http://127.0.0.1:${process.env.PORT ?? "3000"}`;
}

/**
 * The files stay in the functions that read them: the MCP function has no room
 * for all of them. The host is fixed and nothing of the caller is forwarded.
 */
export async function querySiteDataset(query: SiteQuery, signal?: AbortSignal): Promise<unknown> {
  const code = query.code ? siteCode(query.code) : "indice";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(code) || code.length > 100) throw new SiteCodeNotFoundError("Identificativo del dataset non valido.");
  const key = internalKey();
  if (!key) throw new SiteDataUnavailableError("Dati del sito non disponibili in questo ambiente.");
  const url = new URL(`/api/dati-sito/${isArchive(code) ? "archivi" : "documenti"}/${code}`, origin());
  const limit = query.limit ?? (code === "indice" ? 100 : undefined);
  for (const [name, value] of Object.entries({ table: query.table, query: query.query, limit, offset: query.offset })) {
    if (value !== undefined) url.searchParams.set(name, String(value));
  }
  const deadline = AbortSignal.timeout(11_000);
  const response = await fetch(url, {
    headers: { Accept: "application/json", [INTERNAL_HEADER]: key }, redirect: "error", cache: "no-store",
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
  });
  const text = await response.text();
  if (Buffer.byteLength(text) > MAX_RESPONSE_BYTES) throw new Error("Risposta troppo grande: usa table, query o un limit più basso.");
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error(`Dati del sito non disponibili (HTTP ${response.status}).`);
  }
  if (response.ok) return payload;
  const failure = z.object({ error: z.string().max(500), simili: z.array(z.string()).optional() }).safeParse(payload);
  if (!failure.success) throw new Error(`Dati del sito non disponibili (HTTP ${response.status}).`);
  if (response.status !== 404) throw new Error(failure.data.error);
  const similar = failure.data.simili ?? [];
  throw new SiteCodeNotFoundError(`${failure.data.error}${similar.length ? ` Codici simili: ${similar.join(", ")}.` : ""} L'elenco completo è in dati_sito senza code; query cerca nei titoli.`);
}
