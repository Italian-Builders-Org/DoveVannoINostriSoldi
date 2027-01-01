import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  buildSnapshot,
  ParlamentariRedditiContractError,
  type ParlamentariRedditiSnapshot,
} from "@/lib/parlamentari-redditi";
import { database, databaseConnectionUrl } from "@/lib/snapshot-database";

/**
 * Redditi dei parlamentari: letture bounded sulle tabelle pubbliche già
 * pubblicate nel database DVNS. Niente dato versionato nel repository: se la
 * connessione non c'è, la pagina spiega l'assenza invece di inventare cifre.
 *
 * Budget di lettura: due select per istanza ogni CACHE_TTL_MS, fino a ~700
 * parlamentari e ~2.500 dichiarazioni; filtri e aggregati restano in memoria.
 */
export class ParlamentariRedditiUnavailableError extends Error {
  constructor() {
    super("Dati sui redditi dei parlamentari non disponibili in questo ambiente.");
    this.name = "ParlamentariRedditiUnavailableError";
  }
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const PARLAMENTARI_LIMIT = 800;
const DICHIARAZIONI_LIMIT = 5000;

type RawPayload = {
  parlamentari: Record<string, unknown>[];
  dichiarazioni: Record<string, unknown>[];
};

function databaseConfigured(): boolean {
  try {
    databaseConnectionUrl();
    return true;
  } catch {
    return false;
  }
}

async function readDatabase(): Promise<RawPayload> {
  const sql = database();
  return sql.begin("read only", async (tx) => {
    await tx`set local statement_timeout = '15s'`;
    await tx`set local lock_timeout = '2s'`;
    const parlamentari = await tx<Record<string, unknown>[]>`
      select
        source_id, chamber, is_governo, governo_role, full_name, surname, first_name,
        gruppo, gruppo_abbr, coalizione, regione_circoscrizione, professione, cessato,
        photo_url, profile_url, governo_profile_url
      from public.parlamentari
      order by surname, first_name
      limit ${PARLAMENTARI_LIMIT}`;
    const dichiarazioni = await tx<Record<string, unknown>[]>`
      select
        source_id, declaration_year, tax_year, reddito_complessivo, reddito_imponibile,
        reddito_riferimento, imposta_lorda, modello, pdf_url, official_page_url, notes
      from public.parlamentari_dichiarazioni
      order by declaration_year desc, source_id
      limit ${DICHIARAZIONI_LIMIT}`;
    return {
      parlamentari: [...parlamentari],
      dichiarazioni: [...dichiarazioni],
    };
  });
}

async function readFixture(dir: string): Promise<RawPayload> {
  const read = async (name: string) => JSON.parse(await readFile(join(dir, name), "utf8")) as unknown;
  const parlamentari = await read("parlamentari.json");
  const dichiarazioni = await read("dichiarazioni.json");
  if (!Array.isArray(parlamentari) || !Array.isArray(dichiarazioni)) {
    throw new ParlamentariRedditiUnavailableError();
  }
  return {
    parlamentari: parlamentari as Record<string, unknown>[],
    dichiarazioni: dichiarazioni as Record<string, unknown>[],
  };
}

async function resolve(): Promise<ParlamentariRedditiSnapshot> {
  const fixture = process.env.VERCEL ? undefined : process.env.DVNS_PARLAMENTARI_REDDITI_FIXTURE_DIR;
  let raw: RawPayload;
  try {
    if (databaseConfigured()) raw = await readDatabase();
    else if (fixture) raw = await readFixture(fixture);
    else throw new ParlamentariRedditiUnavailableError();
  } catch (error) {
    if (!(error instanceof ParlamentariRedditiUnavailableError)) {
      console.error(
        "redditi-parlamentari: lettura non riuscita",
        error instanceof Error ? error.message : error,
      );
    }
    throw new ParlamentariRedditiUnavailableError();
  }
  try {
    return buildSnapshot(raw.parlamentari, raw.dichiarazioni);
  } catch (error) {
    console.error(
      "redditi-parlamentari: dati rifiutati",
      error instanceof ParlamentariRedditiContractError ? error.message : error,
    );
    throw new ParlamentariRedditiUnavailableError();
  }
}

let cached: { data: ParlamentariRedditiSnapshot; at: number } | undefined;
let inflight: Promise<ParlamentariRedditiSnapshot> | undefined;

export function loadParlamentariRedditi(now = Date.now()): Promise<ParlamentariRedditiSnapshot> {
  if (cached && now - cached.at < CACHE_TTL_MS) return Promise.resolve(cached.data);
  inflight ??= resolve()
    .then((data) => {
      cached = { data, at: Date.now() };
      return data;
    })
    .catch((error: unknown) => {
      if (cached) return cached.data;
      throw error;
    })
    .finally(() => {
      inflight = undefined;
    });
  return inflight;
}