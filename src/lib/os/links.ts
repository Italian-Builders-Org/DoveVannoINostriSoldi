/** How the pages of the forum lead to each other and to the site. Pure functions: no reads here. */
import { PUBLIC_OS_URL } from "@/lib/site";

/** The path of a page of the forum, or null for any other address. */
export function insidePath(href: string): string | null {
  if (!URL.canParse(href)) return null;
  const url = new URL(href);
  if (url.origin !== PUBLIC_OS_URL || url.username || url.password) return null;
  if (url.pathname === "/") return "/forum";
  return /^\/forum(?:\/|$)/u.test(url.pathname) ? `${url.pathname}${url.search}${url.hash}` : null;
}

const escaped = (value: string) => value.replace(/[\\^$.*+?()[\]{}|/]/gu, "\\$&");
/**
 * "@name" for the people of one discussion, the longest name first. Anyone else
 * stays plain text: the link would lead to a page that does not exist.
 */
export function mentionPattern(people: readonly string[]): string | null {
  const names = [...new Set(people)].toSorted((a, b) => b.length - a.length).map(escaped);
  return names.length > 0 ? `(?<![\\p{L}\\p{N}_./])@(?<persona>${names.join("|")})(?![\\p{L}\\p{N}_])` : null;
}

/** Words that say nothing about what a title is about. */
const COMMON = new Set(`abbiamo alla alle allo anche ancora avere bisogna cambiare come cosa così dagli dalla dalle dallo degli della delle dello deve devono dopo dove
  essere fanno fare hanno italia italiana italiani italiane italiano loro meglio meno migliorare molto negli nella nelle nello nostra nostre nostri nostro ogni
  perché poco possono prima proposta proposte pubblica pubbliche pubblici pubblico quale quali quando quanti quanto quella quelle quelli quello questa queste
  questi questo sarebbe senza servizi servizio sono sulla sulle sullo tanto troppo tutta tutte tutti tutto vorrei`.split(/\s+/u));
/** What to look for while someone writes a title: at most three words, without the last vowel so that singular and plural both match. */
export function searchWords(title: string): string[] {
  const words = title.normalize("NFC").toLowerCase().slice(0, 300).match(/\p{L}{5,}/gu) ?? [];
  return [...new Set(words.filter((word) => !COMMON.has(word)))]
    .toSorted((a, b) => b.length - a.length).slice(0, 3)
    .map((word) => word.replace(/[aeiouàèéìòù]$/u, "").slice(0, 40));
}
/** One list for each word: first what appears in more of them, then what has more votes. */
export function rankSimilar<T extends Readonly<{ id: number; voti: number }>>(lists: readonly (readonly T[])[], max: number): T[] {
  const found = new Map<number, { item: T; times: number }>();
  for (const list of lists) for (const item of list) found.set(item.id, { item, times: (found.get(item.id)?.times ?? 0) + 1 });
  return [...found.values()].toSorted((a, b) => b.times - a.times || b.item.voti - a.item.voti || b.item.id - a.item.id).slice(0, max).map(({ item }) => item);
}

type SitePage = readonly [href: string, label: string];
/** Data of the site on the seven topics everyone starts with. */
export const SITE_PAGES: Readonly<Record<string, readonly SitePage[]>> = {
  servizi: [["/enti", "Registro enti"], ["/personale-pa/conto-annuale", "Personale pubblico"], ["/trasparenza", "Trasparenza"]],
  salute: [["/spese/sanita", "Spesa sanitaria"], ["/spese/sanita/dispositivi", "Dispositivi medici"], ["/spese/invalidita", "Invalidità INPS"]],
  trasporti: [["/mobilita", "Mobilità"], ["/mappe/mobilita", "Mappa della mobilità"], ["/opere", "Opere pubbliche"]],
  soldi: [["/spese/panoramica", "Spesa pubblica"], ["/manovra/2027", "Manovra 2027"], ["/appalti", "Appalti"]],
  scuola: [["/istruzione", "Atlante della scuola"], ["/istruzione/universita-ricerca", "Università e ricerca"], ["/pnrr/studentati", "Studentati"]],
  ai: [["/assistente", "Assistente del sito"], ["/mcp", "Collega la tua AI ai dati"]],
  sito: [["/dati", "Catalogo dati"], ["/fonti", "Fonti"], ["/metodologia", "Metodo"]],
};

/** The other way round: from a page of the site to the topic where people discuss it. The most precise path comes first. */
const PLACES: readonly (readonly [path: string, id: string, name: string])[] = [
  ["/spese/sanita", "salute", "Salute"], ["/spese/invalidita", "salute", "Salute"],
  ["/pnrr/studentati", "scuola", "Scuola"], ["/coesione/asili", "scuola", "Scuola"], ["/istruzione", "scuola", "Scuola"],
  ["/mobilita", "trasporti", "Trasporti"], ["/opere", "trasporti", "Trasporti"],
  ["/enti", "servizi", "Uffici e servizi"], ["/personale-pa", "servizi", "Uffici e servizi"], ["/trasparenza", "servizi", "Uffici e servizi"],
  ["/dati", "sito", "Sito e dati"], ["/fonti", "sito", "Sito e dati"], ["/metodologia", "sito", "Sito e dati"], ["/mcp", "ai", "Intelligenza artificiale"],
  ...["/spese", "/entrate", "/debito", "/manovra", "/appalti", "/stato", "/pnrr", "/coesione"].map((path) => [path, "soldi", "Soldi pubblici"] as const),
];
export function topicOfPage(pathname: string): Readonly<{ id: string; name: string }> | null {
  const place = PLACES.find(([path]) => pathname === path || pathname.startsWith(`${path}/`));
  return place ? { id: place[1], name: place[2] } : null;
}
