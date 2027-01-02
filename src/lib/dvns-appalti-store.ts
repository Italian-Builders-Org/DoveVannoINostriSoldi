import "server-only";

import { unstable_cache } from "next/cache.js";
import { connection } from "next/server";
import postgres from "postgres";

import { readPersistentOrDirect } from "@/lib/data/live-view-cache";
import { AppaltiNonDisponibili, createAppaltiStore, type Esegui } from "@/lib/dvns-appalti/lettore";
import { database, databaseConnectionUrl } from "@/lib/snapshot-database";

const ORE_6 = 21_600;

/** Solo sviluppo locale: un PostgreSQL sulla stessa macchina con lo schema di DVNS Appalti. */
function locale(): string | null {
  const url = process.env.DVNS_APPALTI_LOCAL_DATABASE_URL;
  if (!url || process.env.VERCEL) return null;
  try {
    return ["127.0.0.1", "localhost"].includes(new URL(url).hostname) ? url : null;
  } catch {
    return null;
  }
}

export function appaltiConfigurati(): boolean {
  if (locale()) return true;
  try {
    databaseConnectionUrl();
    return true;
  } catch {
    return false;
  }
}

let poolLocale: ReturnType<typeof postgres> | undefined;
function pool() {
  const url = locale();
  if (!url) return database();
  poolLocale ??= postgres(url, { max: 2, prepare: false, fetch_types: false, idle_timeout: 20, onnotice: () => {} });
  return poolLocale;
}

const esegui: Esegui = async (lavoro, limiteMs) => {
  if (!appaltiConfigurati()) throw new AppaltiNonDisponibili("database non configurato");
  return (await pool().begin("read only", async (tx) => {
    await tx`select set_config('statement_timeout', ${String(Math.trunc(limiteMs))}, true), set_config('lock_timeout', '2000', true)`;
    // Il testo SQL nasce solo in query.ts: i valori dell'utente viaggiano nei parametri.
    return lavoro(async (q) => [...(await tx.unsafe(q.text, q.params))]);
  })) as Awaited<ReturnType<typeof lavoro>>;
};

const g = globalThis as { __dvnsAppalti2?: ReturnType<typeof createAppaltiStore> };
export const appalti = (g.__dvnsAppalti2 ??= createAppaltiStore(esegui, {
  condivisa: locale() ? undefined : (chiave, carica) =>
    readPersistentOrDirect(unstable_cache(carica, ["dvns-appalti-v2", chiave], { revalidate: ORE_6, tags: ["dvns-appalti"] }), carica),
}));

/**
 * Lettura per le pagine in cache (ISR). Senza database configurato la pagina mostra lo stato
 * vuoto. Se il database c'è ma non risponde: durante la build la pagina diventa dinamica,
 * dopo si rilancia l'errore così resta in cache l'ultima versione buona.
 */
export async function perPaginaInCache<T>(carica: () => Promise<T>): Promise<T | null> {
  if (!appaltiConfigurati()) return null;
  try {
    return await carica();
  } catch (error) {
    if (process.env.NEXT_PHASE === "phase-production-build") {
      await connection();
      return null;
    }
    throw error;
  }
}

/** Lettura facoltativa dentro pagine che esistono anche senza questi dati. */
export async function facoltativo<T>(carica: () => Promise<T>): Promise<T | null> {
  if (!appaltiConfigurati()) return null;
  try {
    return await carica();
  } catch {
    return null;
  }
}

/**
 * Come `facoltativo`, per le schede che restano in cache fino al prossimo rilascio:
 * un guasto si distingue da un'assenza, così la pagina può offrire un'altra strada.
 */
export async function perScheda<T>(carica: () => Promise<T | null>): Promise<T | null | "guasto"> {
  if (!appaltiConfigurati()) return null;
  try {
    return await carica();
  } catch {
    return "guasto";
  }
}
