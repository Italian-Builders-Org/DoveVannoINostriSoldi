import "server-only";

import * as z from "zod/v4";

import { readOwnApi } from "@/lib/mcp/own-api";
import type { DatasetQuery } from "@/lib/mcp/catalog";
import { PUBLIC_SITE_URL } from "@/lib/site";

const VIEWS = { search: "ricerca", aggregate: "aggregati", device: "dispositivo", facts: "righe", filters: "filtri" } as const;

/**
 * The index weighs 138 MB: on Vercel it stays with the page and its API, which
 * answer with the same library this dataset uses elsewhere.
 */
export async function queryMedicalDevicesApi(query: DatasetQuery, signal?: AbortSignal): Promise<unknown> {
  const url = new URL("/api/spese/sanita/dispositivi", PUBLIC_SITE_URL);
  const parameters = {
    vista: VIEWS[query.view ?? "search"], q: query.query, tipo: query.deviceType, numero: query.deviceNumber, anno: query.year,
    regione: query.region, azienda: query.code, dimensione: query.dimension, valore: query.value, ruolo: query.role,
    limit: query.limit, cursor: query.cursor,
  };
  for (const [name, value] of Object.entries(parameters)) if (value !== undefined) url.searchParams.set(name, String(value));
  const { status, ok, payload } = await readOwnApi(url, { maxBytes: 340_000, signal, unavailable: "Dati sui dispositivi medici non disponibili" });
  if (ok) return payload;
  const failure = z.object({ error: z.string().max(500) }).safeParse(payload);
  throw new Error(failure.success ? failure.data.error : `Dati sui dispositivi medici non disponibili (HTTP ${status}).`);
}
