import "server-only";
import postgres from "postgres";

/**
 * Connection to the DVNS PostgreSQL project, shared by every reader. Kept
 * apart from the integrated corpus reader so that pages reading a single
 * snapshot (for example the DVNS Index badge on /comuni) do not pull the
 * corpus contract and the source ledger into their serverless bundle.
 */
let pool: ReturnType<typeof postgres> | undefined;
let lawPool: ReturnType<typeof postgres> | undefined;

const PROJECT = "zvqhikeylxynsljwgosc";
const POOLER_HOST = "aws-0-eu-west-1.pooler.supabase.com";
/**
 * Role used by DVNS Law only: login, no inheritance, read-only transactions,
 * SELECT on its three public views and on the base columns they expose (the
 * views are security_invoker), rows limited by RLS to published findings. It
 * has its own connection limit, so a traffic spike on DVNS Law does not take
 * the connections of the shared reader used by previews and other pages.
 */
export const LAW_READER_ROLE = "dvns_vercel_leggi";

/**
 * Production runtime and production build read with their own roles
 * (dvns_vercel_prod, dvns_vercel_build): same read grants as the shared
 * preview reader, which they inherit, but separate connection limits and
 * statement/idle timeouts, so previews and builds cannot take the
 * connections the live site needs. Each variable is optional: when it is
 * absent the shared DVNS_DATABASE_URL is used, as before.
 */
const BUILD_PHASE = "phase-production-build";

export function selectedDatabaseUrl(): string | undefined {
  if (process.env.VERCEL_ENV === "production") {
    const dedicated = process.env.NEXT_PHASE === BUILD_PHASE
      ? process.env.DVNS_BUILD_DATABASE_URL
      : process.env.DVNS_PROD_DATABASE_URL;
    if (dedicated) return dedicated;
  }
  return process.env.DVNS_DATABASE_URL;
}

export function databaseConnectionUrl(value = selectedDatabaseUrl()): string {
  try {
    const url = new URL(value ?? "");
    const project = PROJECT;
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.password ||
      url.pathname !== "/postgres" ||
      url.searchParams.getAll("sslmode").length !== 1 ||
      !["require", "verify-full"].includes(url.searchParams.get("sslmode") ?? "")) throw new Error();
    if (url.hostname === `db.${project}.supabase.co` && url.username === "postgres") return value!;
    if (url.hostname !== POOLER_HOST) throw new Error();
    if (url.username === `postgres.${project}`) return value!;
    const production = process.env.VERCEL_ENV === "production";
    const building = process.env.NEXT_PHASE === BUILD_PHASE;
    const allowed = [`dvns_vercel_preview.${project}`];
    if (process.env.VERCEL_ENV === "preview") allowed.push(`dvns_vercel_canary.${project}`);
    // A dedicated role outside its own phase is a configuration error.
    if (production && !building) allowed.push(`dvns_vercel_prod.${project}`);
    if (production && building) allowed.push(`dvns_vercel_build.${project}`);
    if (!allowed.includes(url.username)) throw new Error();
    if (url.port && url.port !== "5432" && url.port !== "6543") throw new Error();
    // Session pooling holds a PostgreSQL connection for each warm function.
    // Transaction pooling releases it after each bounded read, across instances.
    url.port = "6543";
    return url.href;
  } catch {
    throw new Error("Configurazione PostgreSQL DVNS mancante o non valida per il progetto selezionato.");
  }
}

export function lawDatabaseConnectionUrl(value = process.env.DVNS_LAW_DATABASE_URL): string {
  try {
    const url = new URL(value ?? "");
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.password ||
      url.hostname !== POOLER_HOST || url.username !== `${LAW_READER_ROLE}.${PROJECT}` ||
      url.pathname !== "/postgres" ||
      url.searchParams.getAll("sslmode").length !== 1 ||
      !["require", "verify-full"].includes(url.searchParams.get("sslmode") ?? "")) throw new Error();
    if (url.port && url.port !== "5432" && url.port !== "6543") throw new Error();
    // Transaction pooling: a backend connection is held only for each short read.
    url.port = "6543";
    return url.href;
  } catch {
    throw new Error("Configurazione PostgreSQL di DVNS Law mancante o non valida.");
  }
}

export function lawDatabase() {
  lawPool ??= postgres(lawDatabaseConnectionUrl(), {
    max: 2, max_pipeline: 1, prepare: false, fetch_types: false,
    idle_timeout: 20, connect_timeout: 10, queue_timeout: 10,
    connection: { application_name: "dvns-law-reader" },
    onnotice: () => {},
  });
  return lawPool;
}

export function database() {
  // One small pool per server module, not per request. No credentials in errors/debug.
  pool ??= postgres(databaseConnectionUrl(), {
    max: 2, max_pipeline: 1, prepare: false, fetch_types: false,
    idle_timeout: 20, connect_timeout: 10, queue_timeout: 10,
    connection: { application_name: "dvns-local-reader" },
    onnotice: () => {},
  });
  return pool;
}
