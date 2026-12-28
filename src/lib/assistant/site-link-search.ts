import "server-only";

import type { AiSiteLink } from "@/lib/assistant/byok-contracts";
import { cleanSiteLink, sitePageKey, sitePathname } from "@/lib/assistant/site-link-map";
import { normalizeSearchText, searchSiteDocuments, siteDocumentNamesWord, type SearchMatchReason, type SearchResult } from "@/lib/global-search";

/** Upper bound on full index scans per answer: one per probe. */
export const MAX_SEARCH_PROBES = 5;

// Acceptance follows the search engine's match reason rather than its numeric
// score, so retuning the ranking scale cannot silently change what we link to.
const TITLE: ReadonlySet<SearchMatchReason> = new Set(["title-exact", "title-prefix", "title-tokens"]);
const TITLE_OR_ALIAS: ReadonlySet<SearchMatchReason> = new Set([...TITLE, "alias"]);
const ANY_FIELD: ReadonlySet<SearchMatchReason> = new Set([...TITLE_OR_ALIAS, "description"]);

const EXCLUDED_PATHS = new Set(["/", "/cerca", "/privacy", "/termini", "/supporto"]);
const EXCLUDED_PREFIXES = ["/mcp", "/api/", "/assistente", "/enti/"];
// Studies cover one topic in depth: suggest one only when its title matches.
const TITLE_ONLY_PREFIXES = ["/studi/", "/paper/"];

/** Question words and terms too broad to identify a page on their own. */
export const STOPWORDS: ReadonlySet<string> = new Set([
  "cosa", "come", "dove", "quando", "quale", "quali", "quanto", "quanta", "quanti", "quante",
  "perche", "chi", "che", "cui", "sono", "siete", "sei", "puoi", "posso", "potete", "vuoi",
  "hanno", "avete", "abbiamo", "fanno", "fare", "fatto", "stato", "stati", "stata", "state",
  "sito", "pagina", "pagine", "sezione", "sezioni", "dati", "dato", "pubblici", "pubblico",
  "pubblica", "pubbliche", "italia", "italiana", "italiano", "italiani", "italiane", "anno",
  "anni", "mese", "mesi", "euro", "milioni", "miliardi", "totale", "totali", "speso", "spesa",
  "spese", "soldi", "approfondire", "trovare", "trovo", "vedere", "vedo", "cercare", "cerco",
  "leggere", "capire", "sapere", "spiegami", "spiega", "dimmi", "mostra", "mostrami", "parlami",
  "del", "della", "dello", "dei", "degli", "delle", "nel", "nella", "nello", "nei", "negli",
  "nelle", "sul", "sulla", "sullo", "sui", "sugli", "sulle", "con", "per", "tra", "fra", "senza",
  "sopra", "sotto", "dopo", "prima", "piu", "meno", "molto", "poco", "tutto", "tutti", "tutte",
  "questo", "questa", "questi", "queste", "quello", "quella", "quelli", "quelle", "anche", "solo",
  "soltanto", "oppure", "ciao", "salve", "buongiorno", "buonasera", "grazie", "aiuto", "oggi",
  "ieri", "domani", "stai", "progetto", "dvns", "vostri", "nostri", "vostro", "nostro", "funziona",
  "usate", "usare", "usano", "avere", "essere", "cambiati", "cambiato", "confronto", "confronta",
  "rispetto", "secondo", "sta", "gli", "uno", "una", "dal", "dallo", "dalla", "dai", "dagli", "dalle",
  "alla", "allo", "agli", "alle", "non", "cos", "qual", "costa", "costano", "costato", "spende",
  "spendono", "spendiamo", "spendere", "paga", "pagano", "pagato", "regione", "regioni", "comune", "comuni", "provincia", "province",
]);

type Probe = Readonly<{
  query: string;
  accept: ReadonlySet<SearchMatchReason>;
  single: boolean;
  // Content words the question places next to the probe word, per occurrence.
  neighbors: ReadonlySet<string>;
}>;

function probesFor(question: string, hasDatasetLinks: boolean): Probe[] {
  const words = normalizeSearchText(question).split(" ")
    .filter((word) => word.length >= 3 && !/^\d+$/u.test(word) && !STOPWORDS.has(word));
  const unique = [...new Set(words)];
  if (!unique.length) return [];
  // Short acronyms (PNRR, INPS, SSN) name a topic as precisely as a long word. A question
  // written all in capitals has no acronyms to tell apart, and \b ignores accented letters.
  const acronyms = new Set(/\p{Ll}/u.test(question)
    ? normalizeSearchText((question.match(/(?<![\p{L}\p{N}])\p{Lu}{3,5}(?![\p{L}\p{N}])/gu) ?? []).join(" ")).split(" ")
    : []);
  // Adjacent content words prove a single word belongs to a longer typed phrase
  // ("cuneo fiscale"): stopword removal alone no longer shows that adjacency.
  const neighbors = new Map<string, Set<string>>();
  const join = (word: string, neighbor: string) => {
    const set = neighbors.get(word) ?? new Set<string>();
    set.add(neighbor);
    neighbors.set(word, set);
  };
  for (let index = 1; index < words.length; index += 1) {
    if (words[index - 1] !== words[index]) {
      join(words[index - 1], words[index]);
      join(words[index], words[index - 1]);
    }
  }
  const NO_NEIGHBORS: ReadonlySet<string> = new Set();
  const probes: Probe[] = [];
  const add = (query: string, accept: ReadonlySet<SearchMatchReason>) => {
    const [word] = query.split(" ");
    if (probes.length < MAX_SEARCH_PROBES && !probes.some((probe) => probe.query === query)) {
      probes.push({ query, accept, single: !query.includes(" "), neighbors: neighbors.get(word) ?? NO_NEIGHBORS });
    }
  };
  // The index requires every query word to match one field, so a whole-question
  // probe only helps for short questions; longer ones are split into pairs and words.
  if (unique.length >= 2 && unique.length <= 4) add(unique.join(" "), ANY_FIELD);
  for (let index = 0; index + 1 < unique.length && probes.length < 3; index += 1) {
    add(`${unique[index]} ${unique[index + 1]}`, TITLE_OR_ALIAS);
  }
  // A one-word question is its own topic, however short (a bare "pnrr" or "INPS").
  const distinctive = unique.filter((word) => unique.length === 1 || word.length >= 5 || acronyms.has(word))
    .sort((a, b) => Number(acronyms.has(b)) - Number(acronyms.has(a)) || b.length - a.length);
  for (const word of distinctive) add(word, hasDatasetLinks ? TITLE : TITLE_OR_ALIAS);
  return probes;
}

function eligible(hit: SearchResult, probe: Probe): boolean {
  if (hit.type !== "pagina" && hit.type !== "sezione") return false;
  if (!probe.accept.has(hit.match.reason)) return false;
  const pathname = sitePathname(hit.href);
  if (EXCLUDED_PATHS.has(pathname) || EXCLUDED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return false;
  if (TITLE_ONLY_PREFIXES.some((prefix) => pathname.startsWith(prefix)) && !TITLE.has(hit.match.reason)) return false;
  if (!probe.single) return true;
  // A one-word probe vouches for a page only when the word names it on its own
  // or the question places it next to another word of the same title ("cuneo
  // fiscale"). One word merely shared with a longer title or alias ("tempo" in
  // "Cultura e tempo libero") is a coincidence, not a match; pairs of words keep
  // matching whole topic phrases.
  if (siteDocumentNamesWord(hit.href, probe.query)) return true;
  const title = normalizeSearchText(hit.title);
  return title.includes(probe.query) && [...probe.neighbors].some((neighbor) => title.includes(neighbor));
}

/** Sections share labels such as «Panoramica»: prefix the area so the card says where it leads. */
function titleOf(hit: SearchResult): string {
  return hit.type === "sezione" && hit.context && !hit.title.includes(hit.context) ? `${hit.context} · ${hit.title}` : hit.title;
}

/**
 * Site pages and sections matching the question, best first. Earlier probes are
 * more specific, so they rank first; a page found by several probes moves up.
 */
export function searchSiteLinks(
  question: string,
  { hasDatasetLinks, search = searchSiteDocuments }: { hasDatasetLinks: boolean; search?: (query: string) => readonly SearchResult[] },
): AiSiteLink[] {
  const found = new Map<string, { hit: SearchResult; probe: number; hits: number }>();
  probesFor(question, hasDatasetLinks).forEach((probe, index) => {
    let aliasTaken = false;
    for (const hit of search(probe.query)) {
      if (!eligible(hit, probe)) continue;
      // One word is a weak signal through aliases ("salute" also tags the source
      // status page): keep only its best alias hit. Results arrive best first.
      if (probe.single && hit.match.reason === "alias") {
        if (aliasTaken) continue;
        aliasTaken = true;
      }
      const key = sitePageKey(hit.href);
      const current = found.get(key);
      found.set(key, current
        ? { hit: hit.score > current.hit.score ? hit : current.hit, probe: current.probe, hits: current.hits + 1 }
        : { hit, probe: index, hits: 1 });
    }
  });
  return [...found.values()]
    .sort((left, right) => left.probe - right.probe || right.hits - left.hits || right.hit.score - left.hit.score || left.hit.href.localeCompare(right.hit.href))
    .map(({ hit }) => cleanSiteLink({ href: hit.href, title: titleOf(hit), ...(hit.description ? { description: hit.description } : {}) }))
    .filter((link): link is AiSiteLink => link !== null);
}
