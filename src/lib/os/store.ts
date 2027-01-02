import "server-only";
import postgres from "postgres";
import type { Agent, Comment, Desk, Discussion, Draft, Notice, Profile, Sort, Target, Topic, TopicEntry, Viewer } from "@/lib/os/model";

/** This role can only run the functions of the `dvns_os` schema: it cannot read its tables. */
const WEB_ROLE = "dvns_os_web";
/** The project already used by the site; DVNS Forum lives in its own schema. */
const PROJECT = "zvqhikeylxynsljwgosc";
const POOLER_HOST = "aws-0-eu-west-1.pooler.supabase.com";

export function osDatabaseUrl(value = process.env.DVNS_OS_DATABASE_URL): string | null {
  try {
    const url = new URL(value ?? "");
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.password) return null;
    // Local verification against a disposable database, never on Vercel.
    if (!process.env.VERCEL && url.hostname === "127.0.0.1" && url.username === WEB_ROLE) return url.href;
    if (url.username !== `${WEB_ROLE}.${PROJECT}` || url.hostname !== POOLER_HOST || url.pathname !== "/postgres" ||
      url.searchParams.getAll("sslmode").length !== 1 ||
      !["require", "verify-full"].includes(url.searchParams.get("sslmode") ?? "") ||
      (url.port && url.port !== "5432" && url.port !== "6543")) return null;
    url.port = "6543";
    return url.href;
  } catch {
    return null;
  }
}

/** Until the database is connected the whole section answers 404. */
export const osEnabled = () => osDatabaseUrl() !== null;

/** Refusals raised on purpose by the database, with the sentence people read. */
const REFUSALS: Record<string, string> = {
  non_entrato: "Per farlo devi entrare con il tuo account.",
  non_attivo: "La tua iscrizione non è ancora stata accettata.",
  non_admin: "Questa parte è riservata a chi gestisce DVNS Forum.",
  non_trovato: "Questo testo non c'è più.",
  non_valido: "Si è verificato un errore. Ricarica la pagina e riprova.",
  voto_proprio: "Non puoi votare quello che scrivi tu.",
  gia_deciso: "Su questa richiesta c'è già una decisione.",
  limite_discussioni: "Hai proposto cinque discussioni oggi. Riprova domani.",
  limite_commenti: "Hai scritto venti commenti in un'ora. Riprova più tardi.",
  limite_immagini: "Hai caricato venti immagini oggi. Riprova domani.",
  limite_segnalazioni: "Hai mandato troppe segnalazioni oggi. Riprova domani.",
  limite_feedback: "Sono arrivati troppi messaggi in poco tempo. Riprova tra un'ora.",
  admin_resta: "L'account di chi gestisce DVNS Forum non si può cancellare da qui.",
  issue_gia_chiesta: "Per questa discussione la issue è già stata chiesta.",
  issue_decisa_da_poco: "Questa richiesta è stata rifiutata da poco. Riprova tra una settimana.",
  issue_non_possibile: "Puoi chiedere una issue solo per le discussioni pubbliche create nel forum.",
  argomento_esiste: "C'è già un argomento con questo nome.",
  argomento_usato: "Questo argomento ha già delle discussioni o delle bozze: non si può eliminare.",
  argomento_sparito: "Questo argomento non c'è più. Scegline un altro.",
  limite_argomenti: "Ci sono già sessanta tra categorie e argomenti. Prima eliminane uno.",
  limite_agenti: "Hai già dieci assistenti collegati. Scollegane uno e riprova.",
  limite_bozze: "Ci sono già venti bozze da controllare. Prima pubblicane o eliminane qualcuna.",
  limite_issue: "Hai già tre richieste in attesa. Aspetta una risposta.",
};

export class OsRefusal extends Error {
  readonly code: string;
  constructor(code: string) {
    super(REFUSALS[code] ?? REFUSALS.non_valido);
    this.code = code;
  }
}

let pool: ReturnType<typeof postgres> | undefined;
function database() {
  const url = osDatabaseUrl();
  if (!url) throw new Error("DVNS Forum non è collegato al database");
  pool ??= postgres(url, {
    max: 4, max_pipeline: 1, prepare: false, fetch_types: false,
    idle_timeout: 20, connect_timeout: 5, queue_timeout: 5,
    connection: { application_name: "dvns-os" },
    onnotice: () => {},
  });
  return pool;
}

type Value = string | number | boolean | Buffer | null;

async function rows<T>(name: string, args: readonly (readonly [Value, string])[], many = false): Promise<T[]> {
  const list = args.map(([, type], index) => `$${index + 1}::${type}`).join(", ");
  const query = many ? `select * from dvns_os.${name}(${list})` : `select dvns_os.${name}(${list}) as esito`;
  try {
    return await database().unsafe(query, args.map(([value]) => value)) as unknown as T[];
  } catch (error) {
    if (error instanceof postgres.PostgresError && error.code === "P0001") throw new OsRefusal(error.message);
    if (error instanceof postgres.PostgresError && /_argomento_fkey$/u.test(error.constraint_name ?? "")) throw new OsRefusal("argomento_sparito");
    // The driver's error can quote what the person wrote: only its code goes further.
    const code = error instanceof Error && "code" in error ? String(error.code) : "sconosciuto";
    throw new Error(`Database DVNS Forum: ${name} (${code})`);
  }
}

async function call<T>(name: string, ...args: readonly (readonly [Value, string])[]): Promise<T> {
  return (await rows<{ esito: T }>(name, args))[0]!.esito;
}

const text = (value: string | null) => [value, "text"] as const;
const face = (value: readonly number[] | null) => [value && `{${value.join(",")}}`, "smallint[]"] as const;
/** Ids of topics: letters, numbers and hyphens, checked before they get here. */
const ids = (value: readonly Topic[] | null) => [value && `{${value.map((id) => `"${id}"`).join(",")}}`, "text[]"] as const;
const int = (value: number | null) => [value, "integer"] as const;
const bool = (value: boolean) => [value, "boolean"] as const;
const uuid = (value: string) => [value, "uuid"] as const;
const big = (value: number) => [value, "bigint"] as const;
const time = (value: string | null) => [value, "timestamptz"] as const;

export type NewPicture = Readonly<{ bytes: Buffer; width: number; height: number; note: string }>;
const picture = (value: NewPicture | null) => [
  [value?.bytes ?? null, "bytea"], int(value?.width ?? null), int(value?.height ?? null), text(value?.note ?? null),
] as const;

/** Where a browser receives notices, and the public keys that hide them from whoever delivers them. */
export type Phone = Readonly<{ indirizzo: string; p256dh: string; auth: string }>;

/** `session` is always the fingerprint of the cookie, never the cookie. */
type Session = string | null;

export const store = {
  requestCode: (id: string, hash: string, email: string, signUp: Readonly<{ nome: string; motivo: string; link: string; mostra: boolean; avatar: readonly number[]; notice: string }> | null) =>
    call<"codice" | "sconosciuta" | "nome_occupato" | "limite">("richiedi_codice", uuid(id), text(hash), text(email),
      text(signUp?.nome ?? null), text(signUp?.motivo ?? null), text(signUp?.notice ?? null), face(signUp?.avatar ?? null),
      text(signUp?.link ?? null), bool(signUp?.mostra ?? false)),
  confirmCode: (id: string, hash: string, session: string, adminEmail: string) =>
    call<{ esito: "entrato" | "codice_errato" | "scaduto" | "nome_occupato"; stato?: Viewer["stato"]; avvisa?: boolean }>(
      "conferma_codice", uuid(id), text(hash), text(session), text(adminEmail)),
  viewer: (session: string) => call<Viewer | null>("sessione", text(session)),
  signOut: (session: string) => call<unknown>("esci", text(session)),
  deleteAccount: (session: Session) => call<unknown>("elimina_account", text(session)),
  updateProfile: (session: Session, bio: string, avatar: readonly number[], link: string | null) =>
    call<unknown>("aggiorna_profilo", text(session), text(bio), face(avatar), text(link)),

  list: (session: Session, filter: Readonly<{ sort: Sort; topic?: Topic | null; search?: string | null; author?: string | null; only?: "salvate" | "votate" | null; limit: number; offset?: number }>) =>
    call<Discussion[]>("elenco", text(session), text(filter.sort), text(filter.topic ?? null), text(filter.search ?? null),
      text(filter.author ?? null), text(filter.only ?? null), int(filter.limit), int(filter.offset ?? 0)),
  discussion: (session: Session, id: number) => call<(Discussion & { elenco: Comment[] }) | null>("discussione", text(session), int(id)),
  commentsBy: (session: Session, author: string | null, only: "votate" | null) => call<Comment[]>("commenti_di", text(session), text(author), text(only)),
  profile: (name: string) => call<Profile | null>("profilo", text(name)),
  picture: async (session: Session, id: string) =>
    (await rows<{ contenuto: Buffer; pubblica: boolean }>("immagine", [text(session), uuid(id)], true))[0] ?? null,

  propose: (session: Session, entry: Readonly<{ titolo: string; testo: string; argomenti: readonly Topic[] }>, image: NewPicture | null) =>
    call<{ id: number; avvisa: boolean }>("proponi", text(session), text(entry.titolo), text(entry.testo), ids(entry.argomenti), ...picture(image)),
  comment: (session: Session, entry: Readonly<{ discussione: number; padre: number | null; testo: string }>, image: NewPicture | null) =>
    call<number>("commenta", text(session), int(entry.discussione), int(entry.padre), text(entry.testo), ...picture(image)),
  vote: (session: Session, kind: Target, id: number, value: number) => call<number>("vota", text(session), text(kind), int(id), int(value)),
  save: (session: Session, id: number, keep: boolean) => call<unknown>("salva", text(session), int(id), bool(keep)),
  report: (session: Session, kind: Target, id: number, why: string) => call<boolean>("segnala", text(session), text(kind), int(id), text(why)),
  remove: (session: Session, kind: Target, id: number) => call<unknown>("elimina", text(session), text(kind), int(id)),
  notices: (session: Session) => call<Notice[]>("notifiche_di", text(session)),
  markRead: (session: Session) => call<unknown>("segna_lette", text(session)),
  feedback: (session: Session, entry: Readonly<{ testo: string; email: string | null }>) =>
    call<string | null>("manda_feedback", text(session), text(entry.testo), text(entry.email)),

  topics: () => call<TopicEntry[]>("elenco_argomenti"),
  createTopic: (session: Session, topic: Omit<TopicEntry, "diBase">) =>
    call<unknown>("crea_argomento", text(session), text(topic.id), text(topic.nome), text(topic.icona), text(topic.colore), text(topic.gruppo), text(topic.descrizione)),
  deleteTopic: (session: Session, id: Topic) => call<unknown>("elimina_argomento", text(session), text(id)),

  desk: (session: Session) => call<Desk>("da_decidere", text(session)),
  /** Returns the email of the person: only to write to them, never to show it. */
  decideMember: (session: Session, id: string, accept: boolean, why: string | null) =>
    call<string>("decidi_iscrizione", text(session), uuid(id), bool(accept), text(why)),
  decideDiscussion: (session: Session, id: number, approve: boolean, why: string) =>
    call<unknown>("decidi_discussione", text(session), int(id), bool(approve), text(why)),
  takeDown: (session: Session, kind: Target, id: number, why: string) => call<unknown>("rimuovi", text(session), text(kind), int(id), text(why)),
  closeReport: (session: Session, id: number, why: string) => call<unknown>("chiudi_segnalazione", text(session), int(id), text(why)),
  suspend: (session: Session, name: string, suspend: boolean, why: string) =>
    call<unknown>("sospendi", text(session), text(name), bool(suspend), text(why)),

  askIssue: (session: Session, id: number, what: string) =>
    call<{ esito: "richiesta" | "approvata"; avvisa: boolean }>("richiedi_issue", text(session), int(id), text(what)),
  decideIssue: (session: Session, id: number, approve: boolean, why: string) =>
    call<unknown>("decidi_issue", text(session), int(id), bool(approve), text(why)),
  issueArrived: (issue: Readonly<{ numero: number; titolo: string; testo: string; argomenti: readonly Topic[]; autore: string; autoreId: number; aperta: boolean; creata: string; nostra: number | null; scelta: boolean }>) =>
    call<number | null>("gh_issue", int(issue.numero), text(issue.titolo), text(issue.testo), ids(issue.argomenti), text(issue.autore),
      big(issue.autoreId), bool(issue.aperta), time(issue.creata), int(issue.nostra), bool(issue.scelta)),
  commentArrived: (entry: Readonly<{ numero: number; id: number; testo: string; autore: string; autoreId: number; creato: string; nostro: number | null }>) =>
    call<boolean>("gh_commento", int(entry.numero), big(entry.id), text(entry.testo), text(entry.autore), big(entry.autoreId), time(entry.creato), int(entry.nostro)),
  deletedOnGitHub: (kind: Target, id: number) => call<unknown>("gh_cancellato", text(kind), big(id)),
  nextJob: () => call<GitHubJob | null>("gh_prossimo"),
  jobDone: (job: GitHubJob, id: number) => call<unknown>("gh_fatto", text(job.tipo), int(job.id), big(id)),
  jobFailed: (job: GitHubJob, why: string) => call<unknown>("gh_errore", text(job.tipo), int(job.id), text(why)),
  retryJobs: (session: Session) => call<unknown>("gh_riprova", text(session)),

  connectPhone: (session: Session, phone: Phone) =>
    call<unknown>("collega_telefono", text(session), text(phone.indirizzo), text(phone.p256dh), text(phone.auth)),
  disconnectPhone: (session: Session, address: string) => call<unknown>("scollega_telefono", text(session), text(address)),
  forgetPhone: (address: string) => call<unknown>("dimentica_telefono", text(address)),
  /** Taken once: the database marks them before answering. */
  noticesToPush: () => call<(Pick<Notice, "tipo" | "da" | "titolo" | "discussione" | "commento"> & { daLeggere: number; telefono: Phone })[]>("notifiche_da_spingere"),
  adminPhones: () => call<Phone[]>("telefoni_admin"),

  agents: (session: Session) => call<Agent[]>("agenti_di", text(session)),
  disconnectAgent: (session: Session, id: string) => call<unknown>("scollega_agente", text(session), uuid(id)),
  /** Codes and keys arrive here as fingerprints, like sessions. */
  authorizeAgent: (session: Session, entry: Readonly<{ name: string; client: string; code: string; challenge: string; redirect: string }>) =>
    call<unknown>("autorizza_agente", text(session), text(entry.name), text(entry.client), text(entry.code), text(entry.challenge), text(entry.redirect)),
  exchangeCode: (entry: Readonly<{ code: string; client: string; redirect: string; challenge: string; key: string; refresh: string }>) =>
    call<boolean>("scambia_codice", text(entry.code), text(entry.client), text(entry.redirect), text(entry.challenge), text(entry.key), text(entry.refresh)),
  refreshAgent: (entry: Readonly<{ refresh: string; client: string; key: string; next: string }>) =>
    call<boolean>("rinnova_agente", text(entry.refresh), text(entry.client), text(entry.key), text(entry.next)),
  /** The connection a key belongs to and when it expires, in seconds. Null if it opens nothing. */
  agentKey: (key: string) => call<{ id: string; scade: number } | null>("chiave_valida", text(key)),
  drafts: (session: Session) => call<Draft[]>("bozze_di", text(session)),
  discardDraft: (session: Session, id: number) => call<unknown>("scarta_bozza", text(session), int(id)),
  publishDraft: (session: Session, id: number, entry: Readonly<{ titolo?: string; argomenti?: readonly Topic[]; testo: string }>) =>
    call<{ discussione: number; commento: number | null; avvisa: boolean }>("pubblica_bozza", text(session), int(id),
      text(entry.titolo ?? null), ids(entry.argomenti ?? null), text(entry.testo)),
} as const;

type NewDraft =
  | Readonly<{ tipo: "discussione"; titolo: string; argomenti: readonly Topic[]; testo: string }>
  | Readonly<{ tipo: "commento"; discussione: number; commento: number | null; testo: string }>
  | Readonly<{ tipo: "issue"; discussione: number; testo: string }>;

/** Everything an agent can do. The database holds the same closed list, in `dvns_os.agente`. */
export function agentStore(key: string) {
  const ask = <T,>(what: string, input: Readonly<Record<string, unknown>> = {}) =>
    call<T>("agente", text(key), text(what), [JSON.stringify(input), "text::jsonb"]);
  return {
    list: (filter: Readonly<{ ordine: Sort; argomento?: Topic; cerca?: string; quali: "tutte" | "mie" | "salvate"; limite: number; salta: number }>) =>
      ask<Discussion[]>("elenco", filter),
    discussion: (id: number) => ask<(Discussion & { elenco: Comment[] }) | null>("discussione", { id }),
    notices: () => ask<Notice[]>("notifiche"),
    drafts: () => ask<Draft[]>("bozze"),
    prepare: (draft: NewDraft) => ask<number>("prepara", draft),
    discard: (id: number) => ask<unknown>("scarta", { id }),
  } as const;
}

export type GitHubJob = Readonly<{
  tipo: "apri" | "commenta" | "chiudi" | "togli";
  id: number;
  discussione: number;
  numero: number | null;
  commento?: number | null;
  titolo?: string;
  testo: string;
  tentativi: number;
  creato: string;
  autore: string | null;
  padre?: Readonly<{ autore: string; testo: string }> | null;
  immagine: Readonly<{ id: string; descrizione: string }> | null;
}>;
