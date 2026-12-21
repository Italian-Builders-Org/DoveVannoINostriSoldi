import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  buildFasciaImportoPacchetto,
  hasFasciaImportoIndicatori,
  sintesiFasciaImporto,
  type AppaltiConcorrenzaData,
  type AppaltiConcorrenzaDomanda,
  type AppaltiConcorrenzaFonte,
  type AppaltiConcorrenzaIndicatore,
  type FasciaImportoSezione,
} from "@/lib/appalti-concorrenza";
import { database, databaseConnectionUrl } from "@/lib/integrated-supabase-reader";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
/**
 * Righe lette al massimo. Se nel database ce ne sono di più la pagina mostra "dati non disponibili"
 * invece di numeri parziali: una lettura troncata non deve passare per completa.
 */
export const MAX_INDICATORI = 10_000;

export class AppaltiConcorrenzaUnavailableError extends Error {
  constructor(message = "Dati sulla concorrenza negli appalti non disponibili in questo ambiente.") {
    super(message);
    this.name = "AppaltiConcorrenzaUnavailableError";
  }
}

export type RawBundle = {
  fonti: unknown;
  indicatori: unknown;
  domande: unknown;
};

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

/**
 * Il driver PostgreSQL restituisce le colonne DATE come oggetti Date a mezzanotte UTC,
 * mentre le fixture JSON le hanno come stringhe: accetta entrambe le forme.
 */
function asIsoDate(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  return asString(value);
}

function parseFonte(row: unknown): AppaltiConcorrenzaFonte | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = asString(r.id);
  const nome = asString(r.nome);
  const ente = asString(r.ente);
  const url = asString(r.url);
  const licenza = asString(r.licenza);
  const periodo = asString(r.periodo);
  const copertura = asString(r.copertura);
  const lacune = asString(r.lacune);
  const consultataIl = asIsoDate(r.consultata_il);
  if (!id || !nome || !ente || !url || !licenza || !periodo || !copertura || !lacune || !consultataIl) return null;
  return {
    id,
    nome,
    ente,
    url,
    urlDocumento: asString(r.url_documento),
    licenza,
    licenzaUrl: asString(r.licenza_url),
    periodo,
    copertura,
    lacune,
    consultataIl,
    caricata: r.caricata === true,
  };
}

function parseIndicatore(row: unknown): AppaltiConcorrenzaIndicatore | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const fonteId = asString(r.fonte_id);
  const indicatore = asString(r.indicatore);
  const periodo = asString(r.periodo);
  const dimensione = asString(r.dimensione);
  const categoria = asString(r.categoria);
  const unita = asString(r.unita);
  if (!fonteId || !indicatore || !periodo || !dimensione || !categoria || !unita) return null;
  const valoreRaw = r.valore;
  const valore =
    valoreRaw === null || valoreRaw === undefined
      ? null
      : typeof valoreRaw === "number"
        ? valoreRaw
        : Number(valoreRaw);
  if (valore !== null && !Number.isFinite(valore)) return null;
  const nBaseRaw = r.n_base;
  const nBase =
    nBaseRaw === null || nBaseRaw === undefined
      ? null
      : typeof nBaseRaw === "number"
        ? nBaseRaw
        : Number(nBaseRaw);
  if (nBase !== null && (!Number.isFinite(nBase) || !Number.isInteger(nBase))) return null;
  return {
    fonteId,
    indicatore,
    periodo,
    dimensione,
    categoria,
    sottocategoria: asString(r.sottocategoria) ?? "",
    valore,
    unita,
    nBase,
    nota: asString(r.nota),
  };
}

function parseDomanda(row: unknown): AppaltiConcorrenzaDomanda | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = asString(r.id);
  const tema = asString(r.tema);
  const domanda = asString(r.domanda);
  const datiDisponibili = asString(r.dati_disponibili);
  const lacune = asString(r.lacune);
  const metodoProposto = asString(r.metodo_proposto);
  const ordine = typeof r.ordine === "number" ? r.ordine : Number(r.ordine);
  if (!id || !tema || !domanda || !datiDisponibili || !lacune || !metodoProposto || !Number.isInteger(ordine)) {
    return null;
  }
  return { id, ordine, tema, domanda, datiDisponibili, lacune, metodoProposto };
}

export function assembleAppaltiConcorrenza(raw: RawBundle): AppaltiConcorrenzaData {
  const fonti = (Array.isArray(raw.fonti) ? raw.fonti : [])
    .map(parseFonte)
    .filter((row): row is AppaltiConcorrenzaFonte => row !== null)
    .sort((a, b) => a.id.localeCompare(b.id, "it"));
  if (Array.isArray(raw.indicatori) && raw.indicatori.length > MAX_INDICATORI) {
    console.error(`appalti-concorrenza: più di ${MAX_INDICATORI} indicatori, lettura rifiutata`);
    throw new AppaltiConcorrenzaUnavailableError();
  }
  const indicatori = (Array.isArray(raw.indicatori) ? raw.indicatori : [])
    .map(parseIndicatore)
    .filter((row): row is AppaltiConcorrenzaIndicatore => row !== null);
  const domande = (Array.isArray(raw.domande) ? raw.domande : [])
    .map(parseDomanda)
    .filter((row): row is AppaltiConcorrenzaDomanda => row !== null)
    .sort((a, b) => a.ordine - b.ordine);
  if (fonti.length === 0 || indicatori.length === 0 || domande.length === 0) {
    // Senza questo log un rifiuto di tutte le righe resta invisibile: la pagina mostra solo "Dati non disponibili".
    console.error(
      `appalti-concorrenza: righe valide insufficienti (fonti ${fonti.length}, indicatori ${indicatori.length}, domande ${domande.length})`,
    );
    throw new AppaltiConcorrenzaUnavailableError();
  }
  return { fonti, indicatori, domande };
}

function databaseConfigured(): boolean {
  try {
    databaseConnectionUrl();
    return true;
  } catch {
    return false;
  }
}

async function readDatabase(): Promise<RawBundle> {
  const sql = database();
  return sql.begin("read only", async (tx) => {
    await tx`set local statement_timeout = '12s'`;
    await tx`set local lock_timeout = '2s'`;
    const fonti = await tx`select * from dvns_appalti_concorrenza.fonti order by id limit 50`;
    const indicatori =
      await tx`select fonte_id, indicatore, periodo, dimensione, categoria, sottocategoria, valore, unita, n_base, nota
        from dvns_appalti_concorrenza.indicatori order by id limit ${MAX_INDICATORI + 1}`;
    const domande = await tx`select * from dvns_appalti_concorrenza.domande_ricerca order by ordine limit 20`;
    return { fonti: [...fonti], indicatori: [...indicatori], domande: [...domande] };
  });
}

async function readFixture(dir: string): Promise<RawBundle> {
  const read = async (name: string) => JSON.parse(await readFile(join(dir, name), "utf8")) as unknown;
  return {
    fonti: await read("fonti.json"),
    indicatori: await read("indicatori.json"),
    domande: await read("domande_ricerca.json"),
  };
}

async function resolve(): Promise<AppaltiConcorrenzaData> {
  const fixture = process.env.VERCEL ? undefined : process.env.DVNS_APPALTI_CONCORRENZA_FIXTURE_DIR;
  let raw: RawBundle;
  try {
    if (databaseConfigured()) raw = await readDatabase();
    else if (fixture) raw = await readFixture(fixture);
    else throw new AppaltiConcorrenzaUnavailableError();
  } catch (error) {
    if (!(error instanceof AppaltiConcorrenzaUnavailableError)) {
      console.error(
        "appalti-concorrenza: lettura non riuscita",
        error instanceof Error ? error.message : error,
      );
    }
    throw new AppaltiConcorrenzaUnavailableError();
  }
  return assembleAppaltiConcorrenza(raw);
}

let cached: { data: AppaltiConcorrenzaData; at: number } | undefined;
let inflight: Promise<AppaltiConcorrenzaData> | undefined;

export function loadAppaltiConcorrenza(now = Date.now()): Promise<AppaltiConcorrenzaData> {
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

/** Safe loader for pages: never throws; returns null when data cannot be read. */
export async function tryLoadAppaltiConcorrenza(): Promise<AppaltiConcorrenzaData | null> {
  try {
    return await loadAppaltiConcorrenza();
  } catch {
    return null;
  }
}

export type FasciaImportoVista = {
  sezioni: FasciaImportoSezione[];
  sintesi2025: string | null;
  sintesi2026Q1: string | null;
};

/** Vista serializzabile per la sezione per fasce di importo; vuota se i nuovi indicatori non ci sono ancora. */
export function buildFasciaImportoVista(data: AppaltiConcorrenzaData): FasciaImportoVista | null {
  if (!hasFasciaImportoIndicatori(data.indicatori)) return null;
  const sezioni = buildFasciaImportoPacchetto(data.indicatori).filter((s) => s.haDati);
  if (sezioni.length === 0) return null;
  return {
    sezioni,
    sintesi2025: sintesiFasciaImporto(data.indicatori, "2025"),
    sintesi2026Q1: sintesiFasciaImporto(data.indicatori, "2026-Q1"),
  };
}