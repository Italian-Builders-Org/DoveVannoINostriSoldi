import { createHmac, timingSafeEqual } from "node:crypto";
import { MAX_TOPICS, type Topic, type TopicEntry } from "@/lib/os/model";

/**
 * What DVNS Forum writes on GitHub and what it reads from there. Pure functions:
 * the network part is in `github.ts`.
 */

type Kind = "d" | "c";
const sign = (secret: string, kind: Kind, id: number) =>
  createHmac("sha256", secret).update(`dvns-os:${kind}${id}`).digest("hex").slice(0, 24);

/** Invisible mark at the end of what we write: it lets us recognise our own texts and avoid copies. */
export const marker = (secret: string, kind: Kind, id: number) => `<!-- dvns-os:${kind}${id}:${sign(secret, kind, id)} -->`;

/** The signature matters: anyone can write a comment that looks like our mark. */
export function readMarker(secret: string, kind: Kind, body: string): number | null {
  const found = /<!-- dvns-os:([dc])(\d{1,9}):([0-9a-f]{24}) -->\s*$/u.exec(body);
  if (!found || found[1] !== kind) return null;
  const id = Number(found[2]);
  return timingSafeEqual(Buffer.from(sign(secret, kind, id)), Buffer.from(found[3]!)) ? id : null;
}

/** People here do not know that "@name" sends a notification on GitHub, or that a comment can hide text. */
export function forGitHub(value: string): string {
  return value.replace(/@(?=[A-Za-z0-9])/gu, "@\u200b").replace(/<!--/gu, "&lt;!--");
}
const inline = (value: string) => forGitHub(value).replace(/[\\`*_[\]<>#|]/gu, "\\$&").replace(/\s+/gu, " ").trim();

type Links = Readonly<{ page: string; picture: string | null; pictureNote: string }>;
const picture = (links: Links) => links.picture ? [`![${inline(links.pictureNote) || "Immagine"}](${links.picture})`] : [];

export function issueBody(entry: Readonly<{ text: string; author: string | null; links: Links; mark: string }>): string {
  const from = `[DVNS Forum](${entry.links.page})`;
  return [
    forGitHub(entry.text), ...picture(entry.links), "---",
    `_Proposta da ${inline(entry.author ?? "una persona")} su ${from}_`,
    entry.mark,
  ].join("\n\n");
}

export function commentBody(entry: Readonly<{ text: string; author: string | null; links: Links; mark: string; parent: Readonly<{ autore: string; testo: string }> | null }>): string {
  const quote = entry.parent
    ? [`> **${inline(entry.parent.autore) || "Risposta"}:** ${inline(plainText(entry.parent.testo)).slice(0, 200)}`]
    : [];
  return [
    `**${inline(entry.author ?? "Una persona")}** su [DVNS Forum](${entry.links.page}):`,
    ...quote, forGitHub(entry.text), ...picture(entry.links), entry.mark,
  ].join("\n\n");
}

/** Text without Markdown signs, for previews and quotes. */
export function plainText(value: string): string {
  // Previews need the beginning only, and a short text keeps these searches quick.
  return value.slice(0, 4_000)
    .replace(/<!--[\s\S]*?(?:-->|$)/gu, "")
    .replace(/```[\s\S]*?(?:```|$)/gu, " ")
    .replace(/<[^>\n]{1,500}>/gu, " ")
    .replace(/!\[[^\]\n]*\]\((?:[^()\n]|\([^()\n]{0,200}\)){0,1000}\)/gu, " ")
    .replace(/\[([^\]\n]*)\]\((?:[^()\n]|\([^()\n]{0,200}\)){0,1000}\)/gu, "$1")
    .replace(/^[ \t]*(?:#{1,6}|>|[-*+]|\d+[.)])[ \t]+/gmu, "")
    .replace(/^[ \t]*\[[ xX]\][ \t]+/gmu, "")
    .replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gmu, "")
    .replace(/[*_`~]{1,3}(?=\S)|(?<=\S)[*_`~]{1,3}/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

const TOPIC_WORDS: readonly (readonly [Topic, RegExp])[] = [
  ["salute", /\b(?:sanit|salute|ospedal|farmac|ssn\b|dispositivi medici)/iu],
  ["trasporti", /\b(?:trasport|mobilit|ferrov|tren[oi]\b|autobus|strad|aeroport)/iu],
  ["scuola", /\b(?:scuol|universit|istruzion|student|studentat)/iu],
  ["pensioni", /\b(?:pension|inps\b|invalidit|famigli|assegno unico)/iu],
  ["ambiente", /\b(?:ambient|rifiut|clima|consumo di suolo)/iu],
  ["difesa", /\b(?:difesa|militar|forze armate)/iu],
  ["giustizia", /\b(?:tribunal|giustizia|magistrat|carcer|polizia)/iu],
  ["cultura", /\b(?:cultur|cinema|muse[oi]\b|teatr|sport)/iu],
  ["agricoltura", /\b(?:agricol|agricoltur|allevament)/iu],
  ["energia", /\b(?:energi|bollett|idric|acquedott)/iu],
  ["partecipate", /\b(?:partecipat[ae]\b|società pubblic)/iu],
  ["opere", /\b(?:opere pubbliche|infrastruttur|cantier|ponte\b)/iu],
  ["politica", /\b(?:parlament|senat|deputat|ministr|govern[oi]\b|partit[oi]\b|elezion|emendament)/iu],
  ["pnrr", /\b(?:pnrr|fondi europei|coesione)/iu],
  ["tasse", /\b(?:tass[ae]\b|impost[ae]\b|fisc|irpef|imu\b|iva\b|evasion)/iu],
  ["personale", /\b(?:dipendenti pubblici|stipend|concors[oi]\b|conto annuale)/iu],
  ["imprese", /\b(?:impres[ae]\b|aiuti di stato|occupazion)/iu],
  ["ai", /\b(?:intelligenza artificiale|assistente|ai\b|mcp\b|software|digital)/iu],
  ["appalti", /\b(?:appalt|gar[ae]\b|band[oi]\b|cig\b|consip|mepa\b|affidament)/iu],
  ["consulenze", /\b(?:consulen|incaric)/iu],
  ["servizi", /\b(?:sportell|foia\b|accesso civico|uffici|anagraf|scheda ente)/iu],
  ["sito", /\b(?:ui\b|ux\b|bug|sito|pagina|grafic|mobile|build|ci\b|api\b|github|issue|pr\b|vercel|supabase|performance)/iu],
  ["soldi", /\b(?:spes|bilanci|manovra|fondi|debito|contribut|cost)/iu],
  ["enti-locali", /\b(?:comun[ei]\b|region[ei]\b|provinc)/iu],
];
/** Issues have no topics: the labels with the name of one, or a guess from labels and title. */
export function topicsOf(title: string, labels: readonly string[], topics: readonly Pick<TopicEntry, "id" | "nome">[]): Topic[] {
  const names = new Set(labels.map((label) => label.trim().toLowerCase()));
  const named = topics.filter(({ nome }) => names.has(nome.toLowerCase())).map(({ id }) => id).slice(0, MAX_TOPICS);
  if (named.length > 0) return named;
  const text = `${title} ${labels.join(" ")}`;
  // A guess is worth less than a label: two at most.
  const guessed = TOPIC_WORDS.filter(([, words]) => words.test(text)).map(([id]) => id).slice(0, 2);
  return guessed.length > 0 ? guessed : ["sito"];
}

export function validSignature(secret: string, body: string, header: string | null): boolean {
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`);
  const received = Buffer.from(header ?? "");
  return expected.length === received.length && timingSafeEqual(expected, received);
}
