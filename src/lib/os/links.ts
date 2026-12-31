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
/** Data of the site on the categories and topics everyone starts with. */
export const SITE_PAGES: Readonly<Record<string, readonly SitePage[]>> = {
  servizi: [["/enti", "Registro enti"], ["/trasparenza", "Trasparenza"], ["/dvns-index", "DVNS Index"]],
  salute: [["/spese/sanita", "Spesa sanitaria"], ["/spese/sanita/dispositivi", "Dispositivi medici"], ["/spese/sanita/storico", "Spesa sanitaria negli anni"]],
  trasporti: [["/mobilita", "Mobilità"], ["/mappe/ritardi-treni", "Ritardi dei treni"], ["/mappe/mobilita", "Mappa della mobilità"]],
  soldi: [["/spese/panoramica", "Spesa pubblica"], ["/manovra/2027", "Manovra 2027"], ["/debito", "Debito pubblico"]],
  appalti: [["/appalti", "Appalti"], ["/appalti/senza-gara", "Appalti senza gara"], ["/appalti/affidamenti-diretti", "Affidamenti diretti"]],
  consulenze: [["/incarichi", "Incarichi"], ["/spese/consulenze", "Consulenze ministeriali"], ["/incarichi/consulenze-legali", "Consulenze legali"]],
  scuola: [["/istruzione", "Atlante della scuola"], ["/istruzione/universita-ricerca", "Università e ricerca"], ["/pnrr/studentati", "Studentati"]],
  ai: [["/studi/spesa-informatica", "Spesa informatica"], ["/appalti/licenze-software", "Licenze software"], ["/mcp", "Collega la tua AI ai dati"]],
  sito: [["/dati", "Catalogo dati"], ["/fonti", "Fonti"], ["/metodologia", "Metodo"]],
  segnalazioni: [["/controlli/segnalazioni", "Casi da spiegare"], ["/controlli/radar-anomalie", "Radar anomalie"], ["/trasparenza/documenti-mancanti", "Documenti mancanti"]],
  inchieste: [["/esplora", "Esplora relazioni"], ["/corte-dei-conti", "Delibere Corte dei conti"], ["/appalti/fornitori", "Fornitori"]],
  "analisi-dati": [["/dati", "Catalogo dati"], ["/esplora/serie", "Confronta serie"], ["/assistente", "Assistente"]],
  studi: [["/studi", "Studi di DVNS"], ["/fonti", "Fonti"]],
  riforme: [["/manovra/2027/cosa-cambia", "Cosa cambia con la manovra"], ["/governi", "Pagella dei governi"], ["/simulatori", "Simulatori"]],
  domande: [["/assistente", "Assistente del sito"], ["/metodologia", "Metodo"], ["/fonti", "Fonti"]],
  proposte: [["/studi/tre-interventi-sprechi", "Tre interventi contro gli sprechi"], ["/simulatori/come-si-potevano-spendere", "Come si potevano spendere"]],
  "dati-mancanti": [["/trasparenza/documenti-mancanti", "Documenti non reperibili"], ["/fonti/stato", "Stato delle fonti"], ["/trasparenza", "Trasparenza"]],
  notizie: [["/parlamento/emendamenti", "Emendamenti alla manovra"], ["/corte-dei-conti", "Delibere Corte dei conti"], ["/parlano-di-noi", "Parlano di noi"]],
  "buoni-esempi": [["/dvns-index", "DVNS Index"], ["/confronti", "Confronti verificati"], ["/territori/confronto", "Confronto Comuni"]],
  tasse: [["/territori/fisco", "Entrate e spese"], ["/territori/irpef", "Redditi IRPEF"], ["/cuneo-fiscale", "Cuneo fiscale"]],
  pensioni: [["/spese/pensioni", "Pensioni"], ["/spese/famiglie", "Famiglie e figli"], ["/spese/invalidita", "Invalidità INPS"]],
  ambiente: [["/spese/ambiente", "Spesa per l'ambiente"], ["/comuni/consumo-suolo", "Consumo di suolo"], ["/studi/ex-ilva", "Ex Ilva"]],
  opere: [["/opere", "Opere pubbliche"], ["/pnrr", "Progetti PNRR"]],
  pnrr: [["/coesione", "Coesione e PNRR"], ["/pnrr", "Progetti PNRR"], ["/coesione/asili", "Asili"]],
  "enti-locali": [["/comuni", "Cerca il tuo Comune"], ["/regioni", "Regioni"], ["/comuni/dissesto", "Comuni in dissesto"]],
  partecipate: [["/partecipazioni", "Partecipazioni"], ["/partecipazioni/societa", "Cerca una società"], ["/studi/societa-partecipate", "Consulenze e perdite"]],
  politica: [["/parlamento", "Parlamento"], ["/parlamento/indennita", "Indennità e salari"], ["/politici", "Mappa della politica"]],
  personale: [["/personale-pa/conto-annuale", "Personale pubblico"], ["/incarichi/personale-organi", "Personale e staff"]],
  casa: [["/edilizia", "Permessi di costruire"], ["/patrimonio", "Patrimonio pubblico"], ["/studi/superbonus", "Superbonus"]],
  giustizia: [["/spese/sicurezza", "Spesa per la sicurezza"], ["/studi/costo-magistratura", "Costo della magistratura"]],
  difesa: [["/spese/difesa", "Spesa per la difesa"]],
  cultura: [["/spese/cultura", "Spesa per la cultura"], ["/spese/sport", "Sport"], ["/studi/tax-credit-film-natale", "Tax credit ai film"]],
  imprese: [["/imprese", "Imprese"], ["/imprese/aiuti-di-stato", "Aiuti di Stato"]],
  agricoltura: [["/coesione/logistica-mercati", "Mercati agroalimentari"]],
};
/** For a discussion in more than one topic: the first page of each, then the second, without repeating any. */
export function sitePages(topics: readonly string[], max = 4): SitePage[] {
  const lists = topics.map((id) => SITE_PAGES[id] ?? []);
  const found = new Map<string, SitePage>();
  for (let place = 0; place < 3; place += 1) for (const list of lists) if (list[place]) found.set(list[place][0], list[place]);
  return [...found.values()].slice(0, max);
}

/** The other way round: from a page of the site to the topic where people discuss it. The most precise path comes first. */
export const PLACES: readonly (readonly [path: string, id: string, name: string])[] = [
  ["/spese/sanita", "salute", "Salute"],
  ...["/spese/pensioni", "/spese/famiglie", "/spese/invalidita"].map((path) => [path, "pensioni", "Pensioni e famiglie"] as const),
  ["/spese/ambiente", "ambiente", "Ambiente e rifiuti"], ["/comuni/consumo-suolo", "ambiente", "Ambiente e rifiuti"],
  ["/spese/difesa", "difesa", "Difesa"], ["/spese/sicurezza", "giustizia", "Giustizia e sicurezza"],
  ["/spese/cultura", "cultura", "Cultura e sport"], ["/spese/sport", "cultura", "Cultura e sport"],
  ...["/pnrr/studentati", "/coesione/asili", "/istruzione"].map((path) => [path, "scuola", "Scuola e università"] as const),
  ["/coesione/logistica-mercati", "agricoltura", "Agricoltura"],
  ["/mobilita", "trasporti", "Trasporti"], ["/opere", "opere", "Opere pubbliche"],
  ["/appalti/licenze-software", "ai", "Digitale e AI"], ["/appalti", "appalti", "Appalti"],
  ["/incarichi", "consulenze", "Consulenze"], ["/spese/consulenze", "consulenze", "Consulenze"], ["/pnrr/incarichi", "consulenze", "Consulenze"],
  ["/pnrr", "pnrr", "PNRR e fondi europei"], ["/coesione", "pnrr", "PNRR e fondi europei"], ["/unione-europea", "pnrr", "PNRR e fondi europei"],
  ["/entrate", "enti-locali", "Comuni e Regioni"], ["/comuni", "enti-locali", "Comuni e Regioni"], ["/regioni", "enti-locali", "Comuni e Regioni"],
  ["/territori/fisco", "tasse", "Tasse"], ["/territori/irpef", "tasse", "Tasse"], ["/cuneo-fiscale", "tasse", "Tasse"],
  ["/partecipazioni", "partecipate", "Aziende pubbliche"], ["/imprese", "imprese", "Lavoro e imprese"],
  ["/edilizia", "casa", "Casa"], ["/patrimonio", "casa", "Casa"],
  ...["/parlamento", "/parlamentari", "/politici", "/governi", "/programmi", "/istituzioni", "/palazzo-chigi", "/ministeri"].map((path) => [path, "politica", "Politica e istituzioni"] as const),
  ["/controlli", "segnalazioni", "Segnalazioni"], ["/corte-dei-conti", "segnalazioni", "Segnalazioni"], ["/studi", "studi", "Studi"], ["/esplora", "analisi-dati", "Analisi dati"], ["/confronti", "analisi-dati", "Analisi dati"],
  ["/enti", "servizi", "Uffici e servizi"], ["/personale-pa", "personale", "Dipendenti pubblici"],
  ["/trasparenza/documenti-mancanti", "dati-mancanti", "Dati mancanti"], ["/trasparenza", "servizi", "Uffici e servizi"],
  ["/dati", "sito", "Sito e dati"], ["/fonti", "sito", "Sito e dati"], ["/metodologia", "sito", "Sito e dati"], ["/mcp", "ai", "Digitale e AI"],
  ...["/spese", "/debito", "/manovra", "/stato"].map((path) => [path, "soldi", "Soldi pubblici"] as const),
];
export function topicOfPage(pathname: string): Readonly<{ id: string; name: string }> | null {
  const place = PLACES.find(([path]) => pathname === path || pathname.startsWith(`${path}/`));
  return place ? { id: place[1], name: place[2] } : null;
}
