import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  buildSecondAnalysisView,
  buildView,
  DvnsLawContractError,
  parseDueAnalisi,
  parseEsempi,
  parseFindings,
  parseSummary,
  parseV2Conteggi,
  parseV2Segnalazioni,
  type DueAnalisi,
  type DvnsLawSummary,
  type DvnsLawView,
  type Esempio,
  type Finding,
  type SecondAnalysisView,
  type V2Segnalazione,
} from "@/lib/dvns-law";
import { database, databaseConnectionUrl, lawDatabase, lawDatabaseConnectionUrl } from "@/lib/snapshot-database";

/**
 * DVNS Law reads the published findings, the study summary and the public
 * source list from read-only views in the database. Nothing about the study is
 * versioned in the repository: if the database cannot be read, the page says
 * so instead of showing stale or partial numbers.
 *
 * Read budget: five bounded selects per instance every CACHE_TTL_MS, about
 * 1.7k findings plus a small v2 summary and example rows; filters stay in memory.
 */
export class DvnsLawUnavailableError extends Error {
  constructor() {
    super("Dati di DVNS Law non disponibili in questo ambiente.");
    this.name = "DvnsLawUnavailableError";
  }
}

export type DvnsLawData = {
  findings: Finding[];
  view: DvnsLawView;
  summary: DvnsLawSummary;
  dueAnalisi: DueAnalisi;
  esempi: Esempio[];
  secondAnalysis: SecondAnalysisView;
  v2Segnalazioni: V2Segnalazione[];
};

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

type RawData = {
  rows: unknown;
  summary: Record<string, unknown>;
  sources: unknown;
  v2Conteggi: unknown;
  v2Esempi: unknown;
};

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
    const summaryRows = await tx<{ chiave: string; valore: unknown }[]>`select chiave, valore from dvns_leggi.studio_riepilogo_pubblico limit 50`;
    const summary = Object.fromEntries(summaryRows.map((r) => [r.chiave, r.valore]));
    const rows = await tx`select * from dvns_leggi.errori_pubblici order by id limit 5000`;
    const sources = await tx`select * from dvns_leggi.fonti_pubbliche order by id limit 200`;
    const v2Conteggi = await tx`select categoria, esito, n from dvns_leggi.segnalazioni_v2_conteggi limit 100`;
    const v2Esempi =
      await tx`select * from dvns_leggi.segnalazioni_v2_pubbliche where esito = 'confermato' order by id limit 5000`;
    return { rows: [...rows], summary, sources: [...sources], v2Conteggi: [...v2Conteggi], v2Esempi: [...v2Esempi] };
  });
}

/**
 * Local preview only: the same result sets exported as JSON into a
 * directory outside the repository. Never used on Vercel.
 */
async function readFixture(dir: string): Promise<RawData> {
  const read = async (name: string) => JSON.parse(await readFile(join(dir, name), "utf8")) as unknown;
  const readOptional = async (name: string) => {
    try {
      return await read(name);
    } catch {
      return undefined;
    }
  };
  const summary = (await read("studio_riepilogo.json")) as Record<string, unknown>;
  return {
    rows: await read("errori_pubblici.json"),
    summary,
    sources: await read("fonti_pubbliche.json"),
    v2Conteggi: (await readOptional("segnalazioni_v2_conteggi.json")) ?? [],
    v2Esempi: (await readOptional("segnalazioni_v2_esempi.json")) ?? [],
  };
}

function assemble(raw: RawData): DvnsLawData {
  const findings = parseFindings(raw.rows);
  const view = buildView(findings);
  const v2Conteggi = parseV2Conteggi(raw.v2Conteggi);
  const secondAnalysis = buildSecondAnalysisView(v2Conteggi);
  const summary = parseSummary(raw.summary, raw.sources);
  const dueAnalisi = parseDueAnalisi(raw.summary.due_analisi, view, secondAnalysis);
  const v2Segnalazioni = parseV2Segnalazioni(raw.v2Esempi);
  if (v2Segnalazioni.length !== secondAnalysis.byEsito.confermato) {
    throw new DvnsLawContractError("Segnalazioni v2 confermate non coincidono con i conteggi");
  }
  const esempi = parseEsempi(raw.summary.esempi, findings, v2Segnalazioni);
  return { findings, view, summary, dueAnalisi, esempi, secondAnalysis, v2Segnalazioni };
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
    return assemble(raw);
  } catch (error) {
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