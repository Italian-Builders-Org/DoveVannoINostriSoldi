import "server-only";
import { createHash } from "node:crypto";
import postgres from "postgres";
import type { CommunityApplication } from "./application";

/** Role allowed to run the two public functions and nothing else: it cannot read applications. */
export const COMMUNITY_WEB_ROLE = "dvns_collabora_web";
/** The corpus project: personal data must never be written there. */
const CORPUS_PROJECT = "zvqhikeylxynsljwgosc";

export function communityDatabaseUrl(value = process.env.COLLABORA_DATABASE_URL): string {
  try {
    const url = new URL(value ?? "");
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.password) throw new Error();
    // Local verification against a disposable database, never on Vercel.
    if (!process.env.VERCEL && url.hostname === "127.0.0.1" && url.username === COMMUNITY_WEB_ROLE) return url.href;
    const [role, project, ...rest] = url.username.split(".");
    if (role !== COMMUNITY_WEB_ROLE || rest.length || !/^[a-z]{20}$/u.test(project ?? "") || project === CORPUS_PROJECT ||
      !/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/u.test(url.hostname) || url.pathname !== "/postgres" ||
      url.searchParams.getAll("sslmode").length !== 1 ||
      !["require", "verify-full"].includes(url.searchParams.get("sslmode") ?? "") ||
      (url.port && url.port !== "5432" && url.port !== "6543")) throw new Error();
    url.port = "6543";
    return url.href;
  } catch {
    throw new Error("Configurazione PostgreSQL di DVNS Collabora mancante o non valida.");
  }
}

let pool: ReturnType<typeof postgres> | undefined;
function communityDatabase() {
  pool ??= postgres(communityDatabaseUrl(), {
    max: 2, max_pipeline: 1, prepare: false, fetch_types: false,
    idle_timeout: 20, connect_timeout: 5, queue_timeout: 5,
    connection: { application_name: "dvns-collabora" },
    onnotice: () => {},
  });
  return pool;
}

export async function closeCommunityDatabase(): Promise<void> {
  await pool?.end({ timeout: 1 });
  pool = undefined;
}

const hashCode = (id: string, code: string) => createHash("sha256").update(`${id}:${code}`).digest("hex");
/** Values come from closed lists, so no element needs escaping. */
const textArray = (values: readonly string[]) => `{${values.join(",")}}`;

export async function submitApplication(id: string, code: string, entry: CommunityApplication): Promise<"accolta" | "limite"> {
  const rows = await communityDatabase()<{ esito: string }[]>`
    select dvns_collabora.submit_application(
      ${id}::uuid, ${hashCode(id, code)}, ${entry.displayName}, ${entry.email}, ${entry.contactUrl},
      ${textArray(entry.roles)}::text[], ${entry.weeklyAvailability}, ${entry.usesAiAgents}, ${entry.aiToolsNote},
      ${textArray(entry.topicsOfInterest)}::text[], ${entry.selectedTaskSlug}, ${entry.pitch}, ${entry.privacyNotice}
    ) as esito`;
  const outcome = rows[0]?.esito;
  if (outcome !== "accolta" && outcome !== "limite") throw new Error("Esito inatteso");
  return outcome;
}

const CONFIRMATIONS = ["confermata", "gia_presente", "codice_errato", "scaduta"] as const;
export type ConfirmationOutcome = (typeof CONFIRMATIONS)[number];

export async function confirmApplication(id: string, code: string): Promise<ConfirmationOutcome> {
  const rows = await communityDatabase()<{ esito: string }[]>`
    select dvns_collabora.confirm_application(${id}::uuid, ${hashCode(id, code)}) as esito`;
  const outcome = CONFIRMATIONS.find((value) => value === rows[0]?.esito);
  if (!outcome) throw new Error("Esito inatteso");
  return outcome;
}
