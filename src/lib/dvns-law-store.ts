import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  buildView,
  DvnsLawContractError,
  parseFindings,
  parseSummary,
  type DvnsLawSummary,
  type DvnsLawView,
  type Finding,
} from "@/lib/dvns-law";
import { database, databaseConnectionUrl, lawDatabase, lawDatabaseConnectionUrl } from "@/lib/snapshot-database";

/**
 * DVNS Law reads the published findings, the study summary and the public
 * source list from read-only views in the database. Nothing about the study is
 * versioned in the repository: if the database cannot be read, the page says
 * so instead of showing stale or partial numbers.
 *
 * Read budget: three bounded selects per instance every CACHE_TTL_MS, about
 * 1.7k rows in total; filters and pages are computed in memory.
 */
export class DvnsLawUnavailableError extends Error {
  constructor() {
    super("Dati di DVNS Law non disponibili in questo ambiente.");
    this.name = "DvnsLawUnavailableError";
  }
}

export type DvnsLawData = { findings: Finding[]; view: DvnsLawView; summary: DvnsLawSummary };

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

type RawData = { rows: unknown; summary: Record<string, unknown>; sources: unknown };

function valid(check: () => string): boolean {
  try {
    check();
    return true;
  } catch {
    return false;
  }
}

/**
 * Which connection DVNS Law reads through. Production uses only the dedicated
 * read-only role (DVNS_LAW_DATABASE_URL): never the shared URL, which may carry
 * the owner role or the preview role with its own connection limit. Previews and
 * local runs fall back to the shared URL until they get the dedicated one.
 */
export function dvnsLawConnection(): "law" | "shared" | null {
  if (valid(() => lawDatabaseConnectionUrl())) return "law";
  if (process.env.VERCEL_ENV === "production") return null;
  return valid(() => databaseConnectionUrl()) ? "shared" : null;
}

async function readDatabase(connection: "law" | "shared"): Promise<RawData> {
  const sql = connection === "law" ? lawDatabase() : database();
  return sql.begin("read only", async (tx) => {
    await tx`set local statement_timeout = '10s'`;
    await tx`set local lock_timeout = '2s'`;
    const rows = await tx`select * from dvns_leggi.errori_pubblici order by id limit 5000`;
    const summary = await tx<{ chiave: string; valore: unknown }[]>`select chiave, valore from dvns_leggi.studio_riepilogo_pubblico limit 50`;
    const sources = await tx`select * from dvns_leggi.fonti_pubbliche order by id limit 200`;
    return { rows: [...rows], summary: Object.fromEntries(summary.map((r) => [r.chiave, r.valore])), sources: [...sources] };
  });
}

/**
 * Local preview only: the same three result sets exported as JSON into a
 * directory outside the repository. Never used on Vercel.
 */
async function readFixture(dir: string): Promise<RawData> {
  const read = async (name: string) => JSON.parse(await readFile(join(dir, name), "utf8")) as unknown;
  return {
    rows: await read("errori_pubblici.json"),
    summary: (await read("studio_riepilogo.json")) as Record<string, unknown>,
    sources: await read("fonti_pubbliche.json"),
  };
}

async function resolve(): Promise<DvnsLawData> {
  const fixture = process.env.VERCEL ? undefined : process.env.DVNS_LAW_FIXTURE_DIR;
  let raw: RawData;
  try {
    const connection = dvnsLawConnection();
    if (connection) raw = await readDatabase(connection);
    else if (fixture) raw = await readFixture(fixture);
    else {
      if (process.env.VERCEL_ENV === "production") console.error("dvns-law: connessione dedicata in sola lettura non configurata");
      throw new DvnsLawUnavailableError();
    }
  } catch (error) {
    if (!(error instanceof DvnsLawUnavailableError)) console.error("dvns-law: lettura non riuscita", error instanceof Error ? error.message : error);
    throw new DvnsLawUnavailableError();
  }
  try {
    const findings = parseFindings(raw.rows);
    return { findings, view: buildView(findings), summary: parseSummary(raw.summary, raw.sources) };
  } catch (error) {
    // A broken contract is never shown: log the reason, show the unavailable state.
    console.error("dvns-law: dati rifiutati", error instanceof DvnsLawContractError ? error.message : error);
    throw new DvnsLawUnavailableError();
  }
}

let cached: { data: DvnsLawData; at: number } | undefined;
let inflight: Promise<DvnsLawData> | undefined;

/**
 * One read per instance every few hours. A failure is not cached: an expired
 * but valid copy keeps being served and the next request tries again.
 */
export function loadDvnsLaw(now = Date.now()): Promise<DvnsLawData> {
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
