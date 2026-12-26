/** Shapes and choices shared by the server and the browser. No secrets here. */

export const TOPICS = {
  servizi: "Uffici e servizi",
  salute: "Salute",
  trasporti: "Trasporti",
  soldi: "Soldi pubblici",
  scuola: "Scuola",
  ai: "Intelligenza artificiale",
  sito: "Sito e dati",
} as const;
export type Topic = keyof typeof TOPICS;
export const TOPIC_IDS = Object.keys(TOPICS) as [Topic, ...Topic[]];
export const isTopic = (value: unknown): value is Topic => typeof value === "string" && Object.hasOwn(TOPICS, value);

export const SORTS = { evidenza: "In evidenza", nuove: "Nuove", votate: "Più votate" } as const;
export type Sort = keyof typeof SORTS;
export const isSort = (value: unknown): value is Sort => typeof value === "string" && Object.hasOwn(SORTS, value);

export const REPORT_REASONS = {
  truffa: "Truffa o pubblicità",
  insulti: "Insulti",
  propaganda: "Propaganda per un partito",
  dati_personali: "Dati personali di qualcuno",
  altro: "Altro",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export const FEEDBACK_KINDS = {
  sezione: "Una nuova sezione",
  suggerimento: "Un suggerimento",
  problema: "Qualcosa non funziona",
} as const;
export type FeedbackKind = keyof typeof FEEDBACK_KINDS;

export const PAGE_SIZE = 25;
/** Date of the privacy text shown next to the sign-up form. */
export const PRIVACY_NOTICE = "2026-12-26";

export type Target = "discussione" | "commento";
export type Author = Readonly<{ nome: string; avatar: readonly number[] | null; github: string | null }>;
export type Picture = Readonly<{ id: string; larghezza: number; altezza: number; descrizione: string }>;
export type VoteValue = -1 | 0 | 1;

export type Discussion = Readonly<{
  id: number;
  titolo: string;
  testo: string;
  argomento: Topic;
  stato: "in_attesa" | "pubblica" | "non_approvata" | "rimossa" | "eliminata";
  origine: "os" | "github";
  motivo: string | null;
  creata: string;
  voti: number;
  commenti: number;
  numero: number | null;
  aperta: boolean;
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
  github: string | null;
  notifiche: number;
  daDecidere: number;
}>;

export type Profile = Readonly<{
  nome: string;
  bio: string;
  avatar: readonly number[] | null;
  daQuando: string | null;
  github: string | null;
  punti: number | null;
}>;

export type Notice = Readonly<{
  id: number;
  tipo: "commento" | "risposta" | "approvata" | "non_approvata" | "rimossa";
  da: string | null;
  creata: string;
  letta: boolean;
  discussione: number;
  commento: number | null;
  titolo: string;
  motivo: string | null;
}>;

export type Desk = Readonly<{
  iscrizioni: readonly Readonly<{ id: string; nome: string; motivo: string; creato: string }>[];
  discussioni: readonly (Discussion & Readonly<{ collegato: boolean }>)[];
  segnalazioni: readonly Readonly<{
    id: number; tipo: Target; oggetto: number; motivi: readonly ReportReason[]; quante: number; creata: string;
    titolo: string | null; testo: string | null; discussione: number; autore: string | null;
  }>[];
  feedback: readonly Readonly<{ id: number; tipo: FeedbackKind; testo: string; creato: string; nome: string | null }>[];
  registro: readonly Readonly<{ id: number; azione: string; oggetto: string; motivo: string; quando: string; chi: string | null }>[];
  inCoda: number;
  errori: readonly string[];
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

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export const discussionPath = (id: number, comment?: number) => `/os/d/${id}${comment ? `#c${comment}` : ""}`;
export const profilePath = (name: string) => `/os/u/${encodeURIComponent(name)}`;
export const picturePath = (id: string) => `/api/os/immagini/${id}`;
