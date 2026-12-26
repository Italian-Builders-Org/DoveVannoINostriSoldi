import "server-only";
import postgres from "postgres";
import type { Comment, Desk, Discussion, Notice, Profile, Sort, Target, Topic, Viewer } from "@/lib/os/model";

/** This role can only run the functions of the `dvns_os` schema: it cannot read its tables. */
const WEB_ROLE = "dvns_os_web";
/** The project already used by the site; DVNS OS lives in its own schema. */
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
  non_admin: "Questa parte è riservata a chi gestisce DVNS OS.",
  non_trovato: "Questo testo non c'è più.",
  non_valido: "Qualcosa non torna. Ricarica la pagina e riprova.",
  voto_proprio: "Non puoi votare quello che scrivi tu.",
  gia_deciso: "Su questa richiesta c'è già una decisione.",
  limite_discussioni: "Hai proposto cinque discussioni oggi. Riprova domani.",
  limite_commenti: "Hai scritto venti commenti in un'ora. Fai una pausa e riprova.",
  limite_immagini: "Hai caricato venti immagini oggi. Riprova domani.",
  limite_segnalazioni: "Hai mandato troppe segnalazioni oggi. Riprova domani.",
  limite_feedback: "Sono arrivati troppi messaggi in poco tempo. Riprova tra un'ora.",
  admin_resta: "L'account di chi gestisce DVNS OS non si può cancellare da qui.",
  github_gia_usato: "Questo account GitHub è già collegato a un'altra persona.",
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
  if (!url) throw new Error("DVNS OS non è collegato al database");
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
    // The driver's error can quote what the person wrote: only its code goes further.
    const code = error instanceof Error && "code" in error ? String(error.code) : "sconosciuto";
    throw new Error(`Database DVNS OS: ${name} (${code})`);
  }
}

async function call<T>(name: string, ...args: readonly (readonly [Value, string])[]): Promise<T> {
  return (await rows<{ esito: T }>(name, args))[0]!.esito;
}

const text = (value: string | null) => [value, "text"] as const;
const int = (value: number | null) => [value, "integer"] as const;
const bool = (value: boolean) => [value, "boolean"] as const;
const uuid = (value: string) => [value, "uuid"] as const;
const big = (value: number) => [value, "bigint"] as const;
const time = (value: string | null) => [value, "timestamptz"] as const;

export type NewPicture = Readonly<{ bytes: Buffer; width: number; height: number; note: string }>;
const picture = (value: NewPicture | null) => [
  [value?.bytes ?? null, "bytea"], int(value?.width ?? null), int(value?.height ?? null), text(value?.note ?? null),
] as const;

/** `session` is always the fingerprint of the cookie, never the cookie. */
type Session = string | null;

export const store = {
  requestCode: (id: string, hash: string, email: string, signUp: Readonly<{ nome: string; motivo: string; notice: string }> | null) =>
    call<"codice" | "sconosciuta" | "nome_occupato" | "limite">("richiedi_codice", uuid(id), text(hash), text(email),
      text(signUp?.nome ?? null), text(signUp?.motivo ?? null), text(signUp?.notice ?? null)),
  confirmCode: (id: string, hash: string, session: string, adminEmail: string) =>
    call<{ esito: "entrato" | "codice_errato" | "scaduto" | "nome_occupato"; stato?: Viewer["stato"]; avvisa?: boolean }>(
      "conferma_codice", uuid(id), text(hash), text(session), text(adminEmail)),
  viewer: (session: string) => call<Viewer | null>("sessione", text(session)),
  signOut: (session: string) => call<unknown>("esci", text(session)),
  deleteAccount: (session: Session) => call<unknown>("elimina_account", text(session)),
  updateProfile: (session: Session, bio: string, avatar: readonly number[]) =>
    call<unknown>("aggiorna_profilo", text(session), text(bio), [`{${avatar.join(",")}}`, "smallint[]"]),

  list: (session: Session, filter: Readonly<{ sort: Sort; topic?: Topic | null; search?: string | null; author?: string | null; only?: "salvate" | "votate" | null; limit: number; offset?: number }>) =>
    call<Discussion[]>("elenco", text(session), text(filter.sort), text(filter.topic ?? null), text(filter.search ?? null),
      text(filter.author ?? null), text(filter.only ?? null), int(filter.limit), int(filter.offset ?? 0)),
  discussion: (session: Session, id: number) => call<(Discussion & { elenco: Comment[] }) | null>("discussione", text(session), int(id)),
  commentsBy: (session: Session, author: string | null, only: "votate" | null) => call<Comment[]>("commenti_di", text(session), text(author), text(only)),
  profile: (name: string) => call<Profile | null>("profilo", text(name)),
  picture: async (session: Session, id: string) =>
    (await rows<{ contenuto: Buffer; pubblica: boolean }>("immagine", [text(session), uuid(id)], true))[0] ?? null,

  propose: (session: Session, entry: Readonly<{ titolo: string; testo: string; argomento: Topic }>, image: NewPicture | null) =>
    call<{ id: number; avvisa: boolean }>("proponi", text(session), text(entry.titolo), text(entry.testo), text(entry.argomento), ...picture(image)),
  comment: (session: Session, entry: Readonly<{ discussione: number; padre: number | null; testo: string }>, image: NewPicture | null) =>
    call<number>("commenta", text(session), int(entry.discussione), int(entry.padre), text(entry.testo), ...picture(image)),
  vote: (session: Session, kind: Target, id: number, value: number) => call<number>("vota", text(session), text(kind), int(id), int(value)),
  save: (session: Session, id: number, keep: boolean) => call<unknown>("salva", text(session), int(id), bool(keep)),
  report: (session: Session, kind: Target, id: number, why: string) => call<boolean>("segnala", text(session), text(kind), int(id), text(why)),
  remove: (session: Session, kind: Target, id: number) => call<unknown>("elimina", text(session), text(kind), int(id)),
  notices: (session: Session) => call<Notice[]>("notifiche_di", text(session)),
  markRead: (session: Session) => call<unknown>("segna_lette", text(session)),
  feedback: (session: Session, entry: Readonly<{ tipo: string; testo: string; email: string | null }>) =>
    call<string | null>("manda_feedback", text(session), text(entry.tipo), text(entry.testo), text(entry.email)),

  desk: (session: Session) => call<Desk>("da_decidere", text(session)),
  /** Returns the email of the person: only to write to them, never to show it. */
  decideMember: (session: Session, id: string, accept: boolean, why: string) =>
    call<string>("decidi_iscrizione", text(session), uuid(id), bool(accept), text(why)),
  decideDiscussion: (session: Session, id: number, approve: boolean, why: string) =>
    call<unknown>("decidi_discussione", text(session), int(id), bool(approve), text(why)),
  takeDown: (session: Session, kind: Target, id: number, why: string) => call<unknown>("rimuovi", text(session), text(kind), int(id), text(why)),
  closeReport: (session: Session, id: number, why: string) => call<unknown>("chiudi_segnalazione", text(session), int(id), text(why)),
  suspend: (session: Session, name: string, suspend: boolean, why: string) =>
    call<unknown>("sospendi", text(session), text(name), bool(suspend), text(why)),

  linkGitHub: (session: Session, account: Readonly<{ id: number; login: string; token: string; refresh: string | null; expires: string | null }>) =>
    call<unknown>("gh_collega", text(session), big(account.id), text(account.login), text(account.token), text(account.refresh), time(account.expires)),
  unlinkGitHub: (session: Session) => call<unknown>("gh_scollega", text(session)),
  gitHubToken: (member: string) => call<{ token: string; rinnovo: string | null; scade: string | null } | null>("gh_token", uuid(member)),
  updateGitHubToken: (member: string, token: string, refresh: string | null, expires: string | null) =>
    call<unknown>("gh_token_aggiorna", uuid(member), text(token), text(refresh), time(expires)),
  issueArrived: (issue: Readonly<{ numero: number; titolo: string; testo: string; argomento: Topic; autore: string; autoreId: number; aperta: boolean; creata: string; nostra: number | null }>) =>
    call<number>("gh_issue", int(issue.numero), text(issue.titolo), text(issue.testo), text(issue.argomento), text(issue.autore),
      big(issue.autoreId), bool(issue.aperta), time(issue.creata), int(issue.nostra)),
  commentArrived: (entry: Readonly<{ numero: number; id: number; testo: string; autore: string; autoreId: number; creato: string; nostro: number | null }>) =>
    call<boolean>("gh_commento", int(entry.numero), big(entry.id), text(entry.testo), text(entry.autore), big(entry.autoreId), time(entry.creato), int(entry.nostro)),
  deletedOnGitHub: (kind: Target, id: number) => call<unknown>("gh_cancellato", text(kind), big(id)),
  nextJob: () => call<GitHubJob | null>("gh_prossimo"),
  jobDone: (job: GitHubJob, id: number) => call<unknown>("gh_fatto", text(job.tipo), int(job.id), big(id)),
  jobFailed: (job: GitHubJob, why: string) => call<unknown>("gh_errore", text(job.tipo), int(job.id), text(why)),
  retryJobs: (session: Session) => call<unknown>("gh_riprova", text(session)),
} as const;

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
  autoreId: string | null;
  decisoDa?: string | null;
  padre?: Readonly<{ autore: string; testo: string }> | null;
  immagine: Readonly<{ id: string; descrizione: string }> | null;
}>;
