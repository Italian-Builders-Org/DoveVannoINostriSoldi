/** Shapes and choices shared by the server and the browser. No secrets here. */

/** Topics live in the database: whoever runs the forum adds them from the administration page. */
export type Topic = string;
export type TopicEntry = Readonly<{ id: Topic; nome: string; icona: string; colore: string; diBase: boolean; gruppo: TopicGroup; descrizione: string | null }>;
/** A category says what someone brings (an investigation, a study), a topic what it is about. A discussion has from one to `MAX_TOPICS`, of either kind. */
export const TOPIC_GROUPS = { categoria: "Categorie", argomento: "Argomenti" } as const;
export type TopicGroup = keyof typeof TOPIC_GROUPS;
export const MAX_TOPICS = 5;
/** The one that says most about where a discussion belongs: what it is about, before what it is. */
export const mainTopic = (ids: readonly Topic[], topics: readonly TopicEntry[]): TopicEntry | undefined => {
  const own = topics.filter(({ id }) => ids.includes(id));
  return own.find(({ gruppo }) => gruppo === "argomento") ?? own[0];
};

export const SORTS = { evidenza: "In evidenza", nuove: "Nuove", votate: "Popolari" } as const;
export type Sort = keyof typeof SORTS;
export const isSort = (value: unknown): value is Sort => typeof value === "string" && Object.hasOwn(SORTS, value);

/** The rules of the forum, in the order people read them. The footer and the sign-up form lead here. */
export const RULES = [
  ["Niente spam", "Un messaggio si scrive una volta sola. Niente link ripetuti, bot o testi in serie."],
  ["Niente pubblicità o vendite", "Prodotti, servizi, corsi, codici sconto, link di affiliazione."],
  ["Niente crypto, trading o investimenti", "Nemmeno sotto forma di consiglio o di raccolta di soldi."],
  ["Niente truffe", "Nessuno può chiederti soldi, password o documenti."],
  ["Niente propaganda", "Né per partiti, né per candidati."],
  ["Niente insulti", "Si criticano le idee, non le persone. Niente odio o minacce."],
  ["Niente dati personali", "Indirizzi, telefoni, documenti, referti: nemmeno i tuoi."],
  ["Resta in tema", "Si parla di spesa pubblica, di servizi pubblici e di come farli funzionare meglio."],
  ["Cita la fonte", "Se scrivi un dato, metti il link. Se segnali un caso, racconta i fatti e metti il link ai documenti pubblici. Niente accuse senza prove."],
  ["Un solo account a persona", "Votare i propri testi con un secondo account è barare."],
] as const;

/** One reason for each rule people can break in a text. Keep in sync with dvns_os.segnalazioni. */
export const REPORT_REASONS = {
  spam: "Spam",
  pubblicita: "Pubblicità o vendita",
  crypto: "Crypto, trading o investimenti",
  truffa: "Truffa",
  propaganda: "Propaganda",
  insulti: "Insulti, odio o minacce",
  dati_personali: "Dati personali",
  fuori_tema: "Fuori tema",
  altro: "Altro",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export const PAGE_SIZE = 25;
/** Date of the privacy text shown next to the sign-up form. */
export const PRIVACY_NOTICE = "2026-12-29";

export type Target = "discussione" | "commento";
export type Author = Readonly<{ nome: string; avatar: readonly number[] | null; github: string | null }>;
export type Picture = Readonly<{ id: string; larghezza: number; altezza: number; descrizione: string }>;
export type VoteValue = -1 | 0 | 1;

export type Discussion = Readonly<{
  id: number;
  titolo: string;
  testo: string;
  /** Categories first. */
  argomenti: readonly Topic[];
  stato: "in_attesa" | "pubblica" | "non_approvata" | "rimossa" | "eliminata";
  origine: "os" | "github";
  motivo: string | null;
  creata: string;
  voti: number;
  commenti: number;
  numero: number | null;
  aperta: boolean;
  /** Opening an issue on GitHub is asked for by a member and approved by an administrator. */
  issue: "no" | "richiesta" | "approvata";
  autore: Author | null;
  mia: boolean;
  immagine: Picture | null;
  mioVoto: VoteValue;
  salvata: boolean;
}>;

export type Comment = Readonly<{
  id: number;
  padre: number | null;
  discussione: number;
  origine: "os" | "github";
  stato: "pubblico" | "rimosso" | "eliminato";
  creato: string;
  testo: string;
  voti: number;
  autore: Author | null;
  mio: boolean;
  immagine: Picture | null;
  mioVoto: VoteValue;
  titolo?: string;
}>;

export type Viewer = Readonly<{
  nome: string;
  stato: "in_attesa" | "attivo" | "rifiutato" | "sospeso";
  ruolo: "iscritto" | "admin";
  bio: string;
  avatar: readonly number[];
  notifiche: number;
  daDecidere: number;
}>;

export type Profile = Readonly<{
  nome: string;
  bio: string;
  avatar: readonly number[] | null;
  daQuando: string | null;
  github: string | null;
  /** Only if the person chose to show it. */
  link: string | null;
  punti: number | null;
}>;

export type Notice = Readonly<{
  id: number;
  tipo: "commento" | "risposta" | "approvata" | "non_approvata" | "rimossa" | "issue_approvata" | "issue_non_approvata";
  da: string | null;
  creata: string;
  letta: boolean;
  discussione: number;
  commento: number | null;
  titolo: string;
  motivo: string | null;
}>;

export type Desk = Readonly<{
  iscrizioni: readonly Readonly<{ id: string; nome: string; motivo: string; link: string | null; creato: string }>[];
  discussioni: readonly Discussion[];
  issue: readonly (Discussion & Readonly<{ cosa: string; chi: string | null }>)[];
  segnalazioni: readonly Readonly<{
    id: number; tipo: Target; oggetto: number; motivi: readonly ReportReason[]; quante: number; creata: string;
    titolo: string | null; testo: string | null; discussione: number; autore: string | null;
  }>[];
  feedback: readonly Readonly<{ id: number; testo: string; creato: string; nome: string | null }>[];
  registro: readonly Readonly<{ id: number; azione: string; oggetto: string; motivo: string | null; quando: string; chi: string | null }>[];
  inCoda: number;
  errori: readonly string[];
}>;

/** What people read of a link: the whole address, without what is always the same. */
export const linkText = (link: string) => link.replace(/^https?:\/\/(?:www\.)?/u, "").replace(/\/$/u, "");

/** A program a member connected to their account (`agent-server.ts`). */
export type Agent = Readonly<{ id: string; nome: string; creato: string; usato: string }>;
/** Written by an agent, published only by the member. */
export type Draft = Readonly<{
  id: number;
  tipo: "discussione" | "commento" | "issue";
  agente: string;
  creata: string;
  titolo: string | null;
  argomenti: readonly Topic[] | null;
  testo: string;
  discussione: number | null;
  commento: number | null;
  titoloDiscussione: string | null;
  rispondeA: string | null;
}>;

export type CommentNode = Comment & Readonly<{ risposte: readonly CommentNode[] }>;

/** Orders replies under their parent and drops removed comments nobody answered. */
export function commentTree(list: readonly Comment[], sort: "votati" | "nuovi"): CommentNode[] {
  const known = new Set(list.map((comment) => comment.id));
  const children = new Map<number | null, Comment[]>();
  for (const comment of list) {
    // Replies always follow the comment they answer, so a cycle cannot form.
    const parent = comment.padre !== null && comment.padre < comment.id && known.has(comment.padre) ? comment.padre : null;
    children.set(parent, [...(children.get(parent) ?? []), comment]);
  }
  const compare = sort === "votati"
    ? (a: Comment, b: Comment) => b.voti - a.voti || a.id - b.id
    : (a: Comment, b: Comment) => b.id - a.id;
  const build = (parent: number | null): CommentNode[] => (children.get(parent) ?? [])
    .toSorted(compare)
    .map((comment) => ({ ...comment, risposte: build(comment.id) }))
    .filter((comment) => comment.stato === "pubblico" || comment.risposte.length > 0);
  return build(null);
}

const DAY = 86_400_000;
export function timeAgo(iso: string, now: number): string {
  const elapsed = Math.max(0, now - Date.parse(iso));
  if (elapsed < 60_000) return "adesso";
  if (elapsed < 3_600_000) return plural(Math.floor(elapsed / 60_000), "minuto fa", "minuti fa");
  if (elapsed < DAY) return plural(Math.floor(elapsed / 3_600_000), "ora fa", "ore fa");
  if (elapsed < 30 * DAY) return plural(Math.floor(elapsed / DAY), "giorno fa", "giorni fa");
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "Europe/Rome" }).format(new Date(iso));
}

/** The day of a notice, as people in Italy see it. */
export function dayName(iso: string, now: number): string {
  const day = (value: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date(value));
  const then = day(Date.parse(iso));
  const today = day(now);
  if (then === today) return "Oggi";
  // Calendar days, so that the change of the hour does not move anyone to the day before.
  if (then === new Date(Date.parse(today) - DAY).toISOString().slice(0, 10)) return "Ieri";
  return new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "Europe/Rome" }).format(new Date(iso));
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export const discussionPath = (id: number, comment?: number) => `/forum/d/${id}${comment ? `#c${comment}` : ""}`;
export const profilePath = (name: string) => `/forum/u/${encodeURIComponent(name)}`;
export const picturePath = (id: string) => `/api/forum/immagini/${id}`;
