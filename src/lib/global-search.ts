import "server-only";

import { papers } from "@/lib/papers";
import integratedCatalog from "@/data/generated/integrated/catalog.json";
import {
  EDITORIAL_TOPICS,
  type EditorialTopic,
} from "@/lib/integrated-editorial";
import { integratedDomainLabel } from "@/lib/integrated-domains";
import { datasetCatalog } from "@/lib/mcp/catalog";
import { monthlyReports } from "@/lib/monthly-reports";
import {
  searchIpaEntitiesByPrefix,
  type IpaEntity,
} from "@/lib/ipa";
import { municipalityName } from "@/lib/municipality-name";
import { getMunicipalitySearchEntities } from "@/lib/siope-municipality-detail";
import {
  PRIMARY_NAV,
  SITE_MAP_GROUPS,
} from "@/lib/site-navigation";
import {
  GLOBAL_SEARCH_DEFAULT_LIMIT,
  GLOBAL_SEARCH_MAX_LIMIT,
  GLOBAL_SEARCH_MAX_QUERY_LENGTH,
  GLOBAL_SEARCH_MIN_QUERY_LENGTH,
} from "@/lib/global-search-contract";
import type {
  GlobalSearchResponse,
  SearchKind,
  SearchMatchReason,
  SearchGroup,
  SearchResult,
} from "@/lib/global-search-contract";
import {
  VocabInvertedIndex,
  editDistanceAtMostOne,
  isWordFormVariant,
  type TokenScoreSlot,
} from "@/lib/local-search-vocab";

export {
  GLOBAL_SEARCH_DEFAULT_LIMIT,
  GLOBAL_SEARCH_MAX_LIMIT,
  GLOBAL_SEARCH_MAX_QUERY_LENGTH,
  GLOBAL_SEARCH_MIN_QUERY_LENGTH,
} from "@/lib/global-search-contract";
export type {
  GlobalSearchResponse,
  SearchGroup,
  SearchKind,
  SearchMatchReason,
  SearchResult,
} from "@/lib/global-search-contract";
export type SearchIndexDocument = Readonly<{
  id: string;
  href: string;
  title: string;
  context: string;
  type: Exclude<SearchKind, "ente">;
  aliases: readonly string[];
  description: string | null;
}>;

type FieldMatch = Readonly<{
  quality: number;
  // "inflected": every near miss only changes the final vowel (sanitario/sanitaria).
  reason: "exact" | "prefix" | "tokens" | "fuzzy" | "inflected";
}>;

// `identifier`: a slug such as "parti-atti" or "siope_comuni", whose words are not inflected Italian.
type SearchField = Readonly<{ normalized: string; tokens: readonly string[]; identifier?: boolean }>;
type IndexedField = Readonly<{ normalized: string; tokenIds: Int32Array; identifier: boolean }>;
type PreparedDocument = Readonly<{
  document: SearchIndexDocument;
  title: SearchField;
  aliases: readonly SearchField[];
  description: SearchField | null;
}>;
type IndexedDocumentEntry = Readonly<{
  document: SearchIndexDocument;
  title: IndexedField;
  aliases: readonly IndexedField[];
  description: IndexedField | null;
}>;

type IntegratedSearchEntry = Readonly<{
  id: string;
  title: string;
  domain: string;
  authority: string;
  caveats: readonly string[];
}>;

const SEARCH_KIND_LABELS: Readonly<Record<SearchKind, string>> = {
  pagina: "Pagine",
  sezione: "Sezioni",
  dataset: "Dataset",
  strumento: "Strumenti",
  ente: "Enti",
};

const SEARCH_KIND_ORDER: readonly SearchKind[] = [
  "pagina",
  "sezione",
  "dataset",
  "strumento",
  "ente",
];

const SEARCH_KIND_RANK: Readonly<Record<SearchKind, number>> = {
  pagina: 0,
  sezione: 1,
  dataset: 2,
  strumento: 3,
  ente: 4,
};

const SEARCH_MATCH_LABELS: Readonly<Record<SearchMatchReason, string>> = {
  "title-exact": "Titolo esatto",
  "title-prefix": "Prefisso nel titolo",
  "title-tokens": "Parole nel titolo",
  "title-fuzzy": "Corrispondenza simile nel titolo",
  alias: "Alias o sinonimo",
  "alias-fuzzy": "Corrispondenza simile in un alias",
  description: "Descrizione",
  entity: "Nome dell'ente",
};

const SEARCH_MATCH_OBJECTS: Readonly<Record<SearchMatchReason, SearchResult["match"]>> = {
  "title-exact": Object.freeze({ reason: "title-exact", label: SEARCH_MATCH_LABELS["title-exact"] }),
  "title-prefix": Object.freeze({ reason: "title-prefix", label: SEARCH_MATCH_LABELS["title-prefix"] }),
  "title-tokens": Object.freeze({ reason: "title-tokens", label: SEARCH_MATCH_LABELS["title-tokens"] }),
  "title-fuzzy": Object.freeze({ reason: "title-fuzzy", label: SEARCH_MATCH_LABELS["title-fuzzy"] }),
  alias: Object.freeze({ reason: "alias", label: SEARCH_MATCH_LABELS.alias }),
  "alias-fuzzy": Object.freeze({ reason: "alias-fuzzy", label: SEARCH_MATCH_LABELS["alias-fuzzy"] }),
  description: Object.freeze({ reason: "description", label: SEARCH_MATCH_LABELS.description }),
  entity: Object.freeze({ reason: "entity", label: SEARCH_MATCH_LABELS.entity }),
};

/** Terms users reasonably use for the canonical routes already in the site map. */
const ROUTE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "/": ["inizio", "dove vanno i nostri soldi"],
  "/istruzione/universita-ricerca": ["universita", "ricerca e innovazione", "stanziamenti universita", "formazione post-universitaria"],
  "/spese": ["spesa", "pagamenti", "pagamenti comuni", "uscite", "soldi", "comuni"],
  "/inflazione": ["inflazione", "ipca", "hicp", "prezzi", "costo della vita", "coicop", "paniere"],
  "/economia": ["economia", "prezzi e lavoro", "contesto economico", "pil"],
  "/pil": ["pil", "prodotto interno lordo", "conti nazionali", "crescita", "gdp", "eurostat"],
  "/disuguaglianza": ["disuguaglianza", "distribuzione dei redditi", "gini", "s80 s20", "quintili"],
  "/cuneo-fiscale": [
    "cuneo fiscale",
    "tax wedge",
    "taxing wages",
    "contributi datore",
    "costo del lavoro",
    "oecd",
  ],
  "/busta-paga": [
    "busta paga",
    "contatore busta paga",
    "stipendio lordo",
    "stipendio mensile",
    "netto mensile",
    "trattenute",
    "addizionale regionale",
    "tfr",
    "inail",
    "inps datore",
    "costo azienda",
    "stipendio netto",
    "calcolo stipendio",
    "quanto pago di tasse",
    "irpef sullo stipendio",
  ],
  "/personale-pa/conto-annuale": ["dipendenti pubblici", "dipendenti", "statali", "personale pubblico", "stipendi pubblici", "conto annuale", "insegnanti", "forze armate"],
  "/spese/sanita": ["salute", "ssn", "servizio sanitario", "ospedali", "asl", "liste d'attesa", "ticket", "posti letto", "medici e infermieri", "farmaci", "disavanzi sanitari", "liste di attesa", "medicinali", "spesa sanitaria"],
  "/spese/sanita/dispositivi": ["dispositivi medici", "repertorio", "bdrdm", "cnd", "spesa dispositivi"],
  "/spese/sanita/storico": ["trend sanita", "serie storica sanita", "anni sanita"],
  "/spese/servizi-generali": ["servizi generali", "cofog gf01", "operazioni sul debito", "affari generali", "ricerca di base"],
  "/spese/cultura": ["cultura", "tempo libero", "spettacolo", "attivita ricreative", "culto", "gf08", "cofog cultura"],
  "/spese/sport": [
    "sport",
    "giovani e sport",
    "sport e salute",
    "simico",
    "credito sportivo",
    "olimpiadi invernali",
    "giochi del mediterraneo",
  ],
  "/spese/ambiente": ["ambiente", "clima", "epea", "istat", "rifiuti", "cepa"],
  "/spese/difesa": ["difesa", "spesa difesa", "cofog gf02", "difesa e sicurezza del territorio", "carabinieri", "esercito", "armi"],
  "/spese/sicurezza": ["ordine pubblico", "sicurezza", "cofog gf03", "spesa sicurezza"],
  "/spese/invalidita": ["invalidita", "inps", "prestazioni"],
  "/spese/pensioni": [
    "pensioni",
    "pensionati",
    "casellario dei pensionati",
    "prestazioni pensionistiche",
    "spesa pensionistica",
    "osservatorio pensioni",
    "anno di decorrenza",
    "inps",
    "istat",
  ],
  "/spese/consulenze": ["consulenze", "incarichi", "collaborazioni"],
  "/spese/territoriale": ["territorio", "regioni", "spesa statale"],
  "/spese/operative": ["costi operativi", "funzionamento"],
  "/stato": ["amministrazioni centrali", "ministeri", "stato"],
  "/unione-europea": ["unione europea", "bilancio europeo", "bilancio ue", "contributo italia ue", "quanto versiamo all'europa", "quanto riceviamo dall'europa", "saldo netto", "contributore netto", "fondi europei", "next generation eu", "risorse proprie", "tassa sulla plastica"],
  "/debito": ["debito", "debito pubblico", "maastricht", "interessi"],
  "/debito/enti-territoriali": ["debito regioni", "debito province", "debito città metropolitane", "debito enti territoriali", "interessi sui mutui", "rimborso prestiti", "derivati degli enti", "mutui delle regioni"],
  "/stato/legislature": ["elezioni", "governi", "confronto legislatura"],
  "/territori": ["territorio", "regioni", "comuni", "geografia"],
  "/territori/irpef": ["redditi", "imposta", "tasse", "dichiarazioni"],
  "/territori/fisco": ["entrate", "saldo", "cpt", "conti pubblici territoriali"],
  "/territori/confronto": ["benchmark comuni", "comuni simili", "fabbisogni"],
  "/coesione": ["fondi", "progetti", "coesione", "pnrr", "fondi europei", "fondi strutturali"],
  "/pnrr": ["pnrr", "progetti pnrr", "italia domani", "regis", "missioni pnrr"],
  "/coesione/asili": ["asili", "prima infanzia", "nidi", "pnrr asili"],
  "/coesione/logistica-mercati": [
    "logistica mercati",
    "mercati agroalimentari",
    "masaf",
    "pnrr logistica",
    "invitalia mercati",
  ],
  "/confronti": ["confronti", "benchmark", "comparazioni"],
  "/esplora/serie": ["confronta serie ufficiali", "serie storiche", "Eurostat", "IPCA", "inflazione", "COFOG"],
  "/pnrr/incarichi": ["incarichi pnrr", "indire"],
  "/istituzioni": ["istituzioni", "enti istituzionali"],
  "/parlamento": ["camera", "senato", "assemblee"],
  "/parlamento/indennita": ["indennita parlamentari", "stipendi parlamentari", "trattamento economico"],
  "/parlamentari": ["redditi parlamentari", "dichiarazioni patrimoniali", "dichiarazioni dei redditi", "anagrafe patrimoniale", "deputati", "senatori"],
  "/corte-dei-conti": ["corte dei conti", "prse", "prsp", "prss", "bilanci locali", "delibere", "pareri equilibrio", "disavanzo", "ente locale"],
  "/studi/corte-dei-conti-bilanci-locali": ["corte dei conti studio", "bilanci comuni", "controlli enti locali", "pnrr comuni", "dissesto"],
  "/documenti": ["declassificati", "desecretati", "segreto di stato", "caso moro", "archivio storico"],
  "/politici": ["politici", "deputati", "senatori", "ministri", "governo", "gruppi parlamentari", "mappa della politica", "camera", "senato", "xix legislatura"],
  "/politici/europa": ["eurodeputati", "parlamento europeo", "meps", "europarlamento", "rappresentanza europea"],
  "/palazzo-chigi": ["presidenza del consiglio", "pcm", "governo", "protezione civile", "affitti di palazzo chigi", "incarichi e consulenze"],
  "/programmi": [
    "programmi elettorali",
    "promesse",
    "campagne 2027",
    "elezioni 2027",
    "confronto programmi",
    "claim elettorali",
  ],
  "/ministeri": ["ministeri", "amministrazioni"],
  "/regioni": ["regioni", "province autonome"],
  "/tribunali": ["tribunali", "tribunale", "corte d'appello", "corti d'appello", "giustizia", "durata dei processi", "processi", "cause civili", "arretrato civile", "disposition time"],
  "/enti": ["enti", "comune", "comuni", "amministrazioni", "registro"],
  "/partecipazioni": ["societa partecipate", "quote", "partecipate"],
  "/partecipazioni/societa": ["partecipata", "municipalizzata", "societa pubblica", "consulenze societa", "bilancio societa"],
  "/studi/spesa-informatica": ["spesa informatica", "informatica pubblica", "software pubblica amministrazione", "cloud", "ict", "digitale", "subappalti", "subappalto", "polo strategico nazionale", "partita iva importo"],
  "/studi/sisma-2016-centro-italia": [
    "sisma 2016",
    "terremoto centro italia",
    "ricostruzione",
    "marche umbria lazio abruzzo",
    "amatrice",
    "camerino",
    "norcia",
    "commissario sisma",
    "invitalia ricostruzione",
    "contributi privati",
    "opere pubbliche",
    "cig cup",
  ],
  "/studi/leggi-di-bilancio": ["leggi di bilancio", "manovre precedenti", "commi", "maxiemendamento", "finanziaria", "legge di stabilita", "proroghe", "normattiva"],
  "/studi/manovra-2027-2029": ["manovra sanità", "manovra pensioni", "manovra scuola", "manovra difesa"],
  "/manovra/2027": ["manovra 2027", "legge di bilancio 2027", "finanziaria"],
  "/manovra/2027/spesa": ["spesa pubblica 2027", "missioni bilancio 2027"],
  "/manovra/2027/cosa-cambia": ["tagli manovra", "tagli 2027", "aumenti spesa 2027"],
  "/manovra/2027/entrate": ["tasse 2027", "gettito 2027", "entrate manovra"],
  "/manovra/2027/previsioni": ["deficit 2027", "debito 2027", "crescita pil 2027"],
  "/manovra/2027/bonus": ["bonus manovra", "bonus 2027"],
  "/manovra/2027/finanziamenti": ["fondo dei deputati", "finanziamenti manovra"],
  "/manovra/2027/voci-insolite": ["sprechi manovra", "spese assurde manovra"],
  "/manovra/2027/testo-governo": ["disegno di legge di bilancio 2027", "manovra governo"],
  "/manovra/2027/contributi": ["legge mancia", "ordini del giorno manovra", "contributi ai comuni manovra", "feste e sagre manovra", "contributi parrocchie", "mappa manovra"],
  "/studi/societa-partecipate": ["consulenze societa pubbliche", "perdite partecipate", "contenzioso partecipate"],
  "/mappe/ritardi-treni": ["ritardi ferroviari", "puntualita ferrovie", "stazioni ferroviarie", "fermate soppresse", "ferrovie", "rfi", "trenitalia"],
  "/patrimonio": ["immobili pubblici", "fabbricati fermi", "patrimonio immobiliare"],
  "/appalti": [
    "appalti",
    "appalto",
    "contratti",
    "gare",
    "acquisti",
    "appalti pubblici",
    "contratti pubblici",
    "gare d'appalto",
    "gare pubbliche",
    "acquisti pubblici",
    "aggiudicazioni",
    "anac",
    "bdncp",
    "banca dati nazionale dei contratti pubblici",
    "cig",
    "codice cig",
    "stazioni appaltanti",
    "chi vince gli appalti",
    "cerca appalti",
  ],
  "/appalti/affidamenti-ripetuti": ["affidamenti ripetuti", "affidamenti diretti alla stessa impresa", "frazionamento degli appalti", "frazionamento artificioso", "appalti sotto soglia"],
  "/appalti/concentrazione": ["concentrazione appalti", "concentrazione del mercato", "indice di herfindahl", "herfindahl", "hhi", "primi tre fornitori"],
  "/appalti/offerta-unica": ["offerta unica", "offerta singola", "una sola offerta", "un solo offerente", "gare con un solo partecipante"],
  "/appalti/importi-anomali": ["importi anomali", "anomalie appalti", "errori negli importi", "importi errati", "errori nei dati anac"],
  "/appalti/metodo": ["metodo dvns appalti", "metodologia appalti", "fonti dvns appalti", "valore aggiudicato"],
  "/appalti/procedure": ["procedure di gara", "procedure appalti", "soglie affidamento diretto", "soglie appalti", "relazione anac", "procedura aperta"],
  "/appalti/dettaglio": ["appalti dettagli", "fornitori"],
  "/imprese/aiuti-di-stato": ["aiuti di stato", "registro nazionale aiuti", "rna", "sovvenzioni imprese", "de minimis", "garanzie statali", "biometano"],
  "/comuni/consumo-suolo": ["consumo di suolo", "cementificazione", "suolo consumato", "permessi di costruire", "oneri di urbanizzazione"],
  "/appalti/senza-gara": ["appalti senza gara", "affidamento diretto", "affidamenti diretti", "procedura negoziata", "senza bando"],
  "/appalti/operatori": [
    "imprese aggiudicatarie",
    "aggiudicatari",
    "operatori appalti",
    "ricerca imprese appalti",
    "storico aggiudicazioni",
  ],
  "/appalti/ted": ["ted", "avvisi ted", "guue", "appalti europei"],
  "/incarichi": ["incarichi", "consulenze", "personale"],
  "/incarichi/territori": [
    "incarichi territorio",
    "consulenze regionali",
    "consulenti pubblici territorio",
  ],
  "/incarichi/dettaglio": ["incarichi dettagli", "consulenti", "collaborazioni"],
  "/dati": ["dataset", "catalogo dati", "dati integrati"],
  "/controlli": ["segnali", "verifiche", "controlli"],
  "/trasparenza": ["trasparenza", "documenti mancanti", "atti"],
  "/assistente": ["domande", "domande testuali", "ai dati"],
  "/mcp": ["model context protocol", "protocollo mcp", "api dati"],
  "/supporto": ["aiuto", "assistenza", "contatti", "scrivici", "segnala un problema"],
  "/fonti": ["fonti", "sorgenti", "origine dati"],
  "/fonti/calendario": [
    "calendario finanza pubblica",
    "documenti programmatici",
    "dfp",
    "def",
    "dpfp",
    "nadef",
    "ddl bilancio",
    "rapporto annuale",
  ],
  "/fonti/stato": ["stato fonti", "aggiornamento fonti", "salute fonti"],
  "/fonti/copertura": ["copertura", "fonti integrate", "completezza"],
  "/fonti/catalogo": ["catalogo fonti", "identita fonti"],
  "/dvns-index/metodo": ["metodo del DVNS Index"],
  "/metodologia": ["metodo", "metodologia", "come leggiamo i dati"],
  "/spese/famiglie": ["figli", "assegno unico", "natalita"],
  "/comuni/riscossione": ["tributi locali", "multe", "autovelox"],
  "/mappe/mobilita": ["autobus", "trasporto pubblico", "tram e metropolitane", "atac"],
  "/studi/otto-e-due-per-mille": ["otto per mille", "due per mille", "chiesa cattolica", "partiti"],
  "/studi/tax-credit-film-natale": ["cinema", "film"],
  "/studi/deficit-e-prestiti": ["deficit", "indebitamento netto", "prestiti bancari", "credito alle imprese", "mutui", "prestiti alle famiglie", "interessi sul debito"],
  "/studi/superbonus": ["bonus edilizi", "bonus casa"],
  "/studi/costo-magistratura": ["giudici", "magistrati"],
  "/studi/leggi-alla-prova": ["reddito di cittadinanza", "assegno di inclusione", "quota 100"],
  "/studi/patrimoniale": ["tassa sui patrimoni", "ricchi"],
  "/dvns-law": ["errori nelle leggi", "leggi italiane"],
  "/governi/domande": ["disoccupazione", "occupazione"],
  "/simulatori": ["simulatore", "calcolatore"],
};

/**
 * The overview of DVNS Appalti is «Panoramica» in the menu. In search it keeps its full name
 * and stays among the pages, which are shown before the sections: otherwise «appalti» would
 * offer its sub-pages first. The plain names of the topic count as the exact title, as
 * «appalti» did before: a sub-page or a dataset that merely starts with them comes after.
 */
const FEATURED_OVERVIEWS: Readonly<Record<string, Readonly<{ title: string; context: string; exact: ReadonlySet<string> }>>> = {
  "/appalti": {
    title: "DVNS Appalti",
    context: "Contratti pubblici",
    exact: new Set(["appalti", "appalto", "appalti pubblici", "contratti pubblici", "gare", "gare pubbliche", "gare d appalto", "anac"]),
  },
};

const PUBLIC_DATASET_TITLES: Readonly<Record<string, string>> = {
  vincitori: "Fornitori per settore e importo",
  "gruppi-vincitori": "Gruppi societari dei fornitori",
  "vincitori-cig": "Collegamenti fornitore-CIG",
};

const integratedEntries = (integratedCatalog.datasets as readonly IntegratedSearchEntry[]).map(
  (dataset) => ({
    ...dataset,
    title: PUBLIC_DATASET_TITLES[dataset.id] ?? dataset.title,
  }),
);

function unique(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value.trim().length > 0))];
}

function addDocument(
  documents: Map<string, SearchIndexDocument>,
  document: SearchIndexDocument,
): void {
  const existing = documents.get(document.href);
  if (!existing) {
    documents.set(document.href, document);
    return;
  }

  documents.set(document.href, {
    ...existing,
    aliases: unique([...existing.aliases, ...document.aliases]),
    description: existing.description ?? document.description,
  });
}

function topicSectionLabel(topic: EditorialTopic): string {
  const parent = PRIMARY_NAV.find((section) =>
    section.children?.some((child) => child.href === `/${topic.section}`),
  );
  return parent?.label ?? topic.section;
}

function buildSearchDocuments(): readonly SearchIndexDocument[] {
  const documents = new Map<string, SearchIndexDocument>();

  for (const group of SITE_MAP_GROUPS) {
    for (const link of group.links) {
      const primary = PRIMARY_NAV.find((section) => section.href === link.href);
      const featured = FEATURED_OVERVIEWS[link.href];
      const type: SearchIndexDocument["type"] =
        group.title === "Strumenti"
          ? "strumento"
          : primary && !featured
            ? "sezione"
            : "pagina";
      const sectionLabel = primary?.label ?? group.title;
      const aliases = [
        group.title,
        ...(primary?.aliases ?? []),
        ...(ROUTE_ALIASES[link.href] ?? []),
      ];
      addDocument(documents, {
        id: `site:${link.href}`,
        href: link.href,
        title: featured?.title ?? link.label,
        context: featured?.context ?? sectionLabel,
        type,
        aliases: unique(aliases),
        description: null,
      });
    }
  }

  for (const paper of papers.listPublished()) {
    addDocument(documents, {
      id: `paper:${paper.slug}`,
      href: paper.webPath ?? `/studi#${paper.slug}`,
      title: paper.title,
      context: "Paper di ricerca",
      type: "pagina",
      aliases: [...paper.authors, "working paper", "ricerca"],
      description: paper.abstract,
    });
  }

  for (const topic of EDITORIAL_TOPICS) {
    const href = `/${topic.section}/${topic.slug}`;
    addDocument(documents, {
      id: `topic:${href}`,
      href,
      title: topic.title,
      context: topicSectionLabel(topic),
      type: "pagina",
      aliases: unique([
        topic.slug,
        topic.section,
        topicSectionLabel(topic),
        ...topic.datasets.map((dataset) => dataset.label),
        ...topic.datasets.map((dataset) => dataset.id),
      ]),
      description: `${topic.description} ${topic.introduction}`,
    });
  }

  for (const report of monthlyReports.listPublished()) {
    addDocument(documents, {
      id: `report:${report.issueMonth}`,
      href: report.href,
      title: report.title,
      context: "Report mensili",
      type: "pagina",
      aliases: unique([report.issueLabel, ...report.keywords]),
      description: `${report.dek} ${report.teaser}`,
    });
  }

  for (const dataset of datasetCatalog) {
    const href = `/mcp#dataset-${encodeURIComponent(dataset.id)}`;
    addDocument(documents, {
      id: `dataset:${dataset.id}`,
      href,
      title: dataset.title,
      context: dataset.sources[0]?.name ?? "Catalogo MCP",
      type: "dataset",
      aliases: unique([
        dataset.id,
        ...dataset.sources.flatMap((source) => [source.name, source.owner]),
      ]),
      description: [dataset.summary, dataset.caveat].filter(Boolean).join(" ") || null,
    });
  }

  for (const dataset of integratedEntries) {
    const href = `/dati/${encodeURIComponent(dataset.id)}`;
    addDocument(documents, {
      id: `dataset:integrated:${dataset.id}`,
      href,
      title: dataset.title,
      context: integratedDomainLabel(dataset.domain),
      type: "dataset",
      aliases: unique([
        dataset.id,
        integratedDomainLabel(dataset.domain),
        dataset.authority,
      ]),
      description: dataset.caveats.join(" ") || null,
    });
  }

  return [...documents.values()];
}

const SEARCH_DOCUMENTS = buildSearchDocuments();
const SEARCH_DOCUMENT_BY_HREF: ReadonlyMap<string, SearchIndexDocument> = new Map(
  [...new Map(SEARCH_DOCUMENTS.map((doc) => [doc.href, doc])).values()].map((doc) => [doc.href, doc]),
);

/**
 * Italian io/i plurals (stipendi/stipendio, redditi/reddito) never share the
 * final-vowel inflection `isWordFormVariant` sees, so check the pair explicitly.
 */
function isInflectionToken(token: string, word: string): boolean {
  return (token !== word && isWordFormVariant(word, token))
    || (token.length === word.length + 1 && word.endsWith("i") && token.startsWith(word) && token.endsWith("io"))
    || (token.length === word.length - 1 && word.endsWith("io") && token === word.slice(0, -1));
}

/**
 * A single word names a page only when the title is or starts with the word,
 * or one alias is the word itself or one of its Italian forms. A word merely
 * shared with a longer title or alias ("tempo" inside "Cultura e tempo libero",
 * "asl" inside a dataset id) mentions the page without identifying it; the
 * assistant link search uses this to reject those borrowed matches.
 */
export function siteDocumentNamesWord(href: string, word: string): boolean {
  const normalizedWord = normalizeSearchText(word);
  if (!normalizedWord) return false;
  const document = SEARCH_DOCUMENT_BY_HREF.get(href);
  if (!document) return false;
  const title = normalizeSearchText(document.title);
  if (title === normalizedWord || title.startsWith(normalizedWord)) return true;
  return document.aliases.some((alias) => {
    const normalizedAlias = normalizeSearchText(alias);
    if (normalizedAlias === normalizedWord) return true;
    // Inside a longer alias only an inflected form counts: the plain word would
    // just repeat the borrowed match ("tempo" is already a token of "tempo libero").
    if (!normalizedAlias.includes(" ")) return isInflectionToken(normalizedAlias, normalizedWord);
    return normalizedAlias.split(" ").some((token) => isInflectionToken(token, normalizedWord));
  });
}

const italianCollator = new Intl.Collator("it", { sensitivity: "base" });

function normalizeSearchTextUnicode(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("it-IT")
    .replace(/[’'`]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Lookup table for Latin-1 (0..255): 32 = separator, ASCII [a-z0-9] = mapped code, 255 = full Unicode fallback.
const LATIN1_NORMALIZE = (() => {
  const table = new Uint8Array(256);
  for (let c = 0; c < 256; c++) {
    const mapped = normalizeSearchTextUnicode(String.fromCharCode(c));
    if (mapped.length === 0) {
      table[c] = 32;
    } else if (mapped.length === 1) {
      const code = mapped.charCodeAt(0);
      table[c] =
        (code >= 97 && code <= 122) || (code >= 48 && code <= 57) ? code : 255;
    } else {
      table[c] = 255;
    }
  }
  return table;
})();

/**
 * Fold accents and punctuation while keeping a stable, human-readable token
 * boundary. Fuzzy matches are deliberately narrow (one edit on a token of at
 * least four characters) so every hit remains explainable and useful.
 */
export function normalizeSearchText(value: string): string {
  const len = value.length;
  if (len === 0) return "";
  let alreadyClean = true;
  let prevSpace = true;
  for (let i = 0; i < len; i++) {
    const ch = value.charCodeAt(i);
    if (ch >= 256) return normalizeSearchTextUnicode(value);
    const mapped = LATIN1_NORMALIZE[ch];
    if (mapped === 255) return normalizeSearchTextUnicode(value);
    if (mapped === 32) {
      if (ch !== 32 || prevSpace) alreadyClean = false;
      prevSpace = true;
    } else {
      if (mapped !== ch) alreadyClean = false;
      prevSpace = false;
    }
  }
  if (alreadyClean && !prevSpace) return value;

  const codes: number[] = [];
  let inSpace = true;
  for (let i = 0; i < len; i++) {
    const mapped = LATIN1_NORMALIZE[value.charCodeAt(i)];
    if (mapped !== 32) {
      if (inSpace && codes.length > 0) codes.push(32);
      codes.push(mapped);
      inSpace = false;
    } else {
      inSpace = true;
    }
  }
  return codes.length === 0 ? "" : String.fromCharCode(...codes);
}

const IDENTIFIER_PATTERN = /^[\p{L}\p{N}]+(?:[-_][\p{L}\p{N}]+)+$/u;

const MATCH_EXACT: FieldMatch = Object.freeze({ quality: 3, reason: "exact" });
const MATCH_PREFIX: FieldMatch = Object.freeze({ quality: 2, reason: "prefix" });
const MATCH_TOKENS_EXACT: FieldMatch = Object.freeze({ quality: 1.8, reason: "tokens" });
const MATCH_TOKENS_PREFIX: FieldMatch = Object.freeze({ quality: 1.6, reason: "tokens" });
const MATCH_TOKENS_SUB: FieldMatch = Object.freeze({ quality: 1.4, reason: "tokens" });
const MATCH_INFLECTED: FieldMatch = Object.freeze({ quality: 1.2, reason: "inflected" });
const MATCH_FUZZY: FieldMatch = Object.freeze({ quality: 1.2, reason: "fuzzy" });

function tokens(normalized: string): readonly string[] {
  return normalized ? normalized.split(" ") : [];
}

function prepareField(value: string): SearchField {
  const normalized = normalizeSearchText(value);
  return { normalized, tokens: tokens(normalized), ...(IDENTIFIER_PATTERN.test(value.trim()) ? { identifier: true } : {}) };
}

function prepareQueryField(normalized: string): SearchField {
  return { normalized, tokens: tokens(normalized) };
}

function prepareDocument(document: SearchIndexDocument): PreparedDocument {
  return {
    document,
    title: prepareField(document.title),
    aliases: document.aliases.map(prepareField),
    description: document.description ? prepareField(document.description) : null,
  };
}

const FUZZY_MIN_TOKEN_LENGTH = 4;

function tokenQuality(queryToken: string, candidateToken: string): number {
  if (candidateToken === queryToken) return 3;
  if (candidateToken.startsWith(queryToken)) return 2;
  if (queryToken.length >= FUZZY_MIN_TOKEN_LENGTH) {
    if (candidateToken.includes(queryToken)) return 1;
    if (candidateToken.length >= FUZZY_MIN_TOKEN_LENGTH && editDistanceAtMostOne(queryToken, candidateToken)) {
      return 0.5;
    }
  }
  return 0;
}

function matchField(field: SearchField, query: SearchField): FieldMatch | null {
  const normalized = field.normalized;
  if (!normalized || !query.normalized) return null;
  if (normalized === query.normalized) return MATCH_EXACT;
  if (normalized.startsWith(query.normalized)) return MATCH_PREFIX;

  const candidateTokens = field.tokens;
  const candidateCount = candidateTokens.length;
  const queryTokens = query.tokens;
  const isIdentifier = Boolean(field.identifier);
  let weakest = 3;
  let onlyInflections = true;
  for (let qi = 0; qi < queryTokens.length; qi++) {
    const queryToken = queryTokens[qi];
    let best = 0;
    let inflected = false;
    for (let ci = 0; ci < candidateCount; ci++) {
      const candidateToken = candidateTokens[ci];
      const quality = tokenQuality(queryToken, candidateToken);
      if (quality === 0.5 && !isIdentifier && isWordFormVariant(queryToken, candidateToken)) inflected = true;
      if (quality > best) {
        best = quality;
        if (best === 3) break;
      }
    }
    if (best === 0) return null;
    if (best === 0.5 && !inflected) onlyInflections = false;
    if (best < weakest) weakest = best;
  }
  if (weakest === 0.5) return onlyInflections ? MATCH_INFLECTED : MATCH_FUZZY;
  if (weakest === 3) return MATCH_TOKENS_EXACT;
  if (weakest >= 2) return MATCH_TOKENS_PREFIX;
  return MATCH_TOKENS_SUB;
}

function matchFieldIndexed(
  field: IndexedField,
  queryNormalized: string,
  slots: readonly TokenScoreSlot[],
): FieldMatch | null {
  const normalized = field.normalized;
  if (!normalized || !queryNormalized) return null;
  if (normalized === queryNormalized) return MATCH_EXACT;
  if (normalized.startsWith(queryNormalized)) return MATCH_PREFIX;

  const tokenIds = field.tokenIds;
  const tokenCount = tokenIds.length;
  const isIdentifier = field.identifier;
  const slotCount = slots.length;
  let weakest = 5;

  for (let si = 0; si < slotCount; si++) {
    const slot = slots[si];
    const scores = slot.scores;
    const stamp = slot.stamp;
    let best = 0;
    for (let ci = 0; ci < tokenCount; ci++) {
      const packed = scores[tokenIds[ci]];
      if ((packed >>> 3) !== stamp) continue;
      const code = packed & 7;
      if (code > best) {
        best = code;
        if (best === 5) break;
      }
    }
    if (best === 0) return null;
    if (best === 2 && isIdentifier) best = 1;
    if (best < weakest) weakest = best;
  }

  if (weakest === 5) return MATCH_TOKENS_EXACT;
  if (weakest === 4) return MATCH_TOKENS_PREFIX;
  if (weakest === 3) return MATCH_TOKENS_SUB;
  if (weakest === 2) return MATCH_INFLECTED;
  return MATCH_FUZZY;
}

function resultForIndexedDocument(
  entry: IndexedDocumentEntry,
  queryNormalized: string,
  slots: readonly TokenScoreSlot[],
): SearchResult | null {
  const document = entry.document;
  const titleMatch = FEATURED_OVERVIEWS[document.href]?.exact.has(queryNormalized)
    ? MATCH_EXACT
    : matchFieldIndexed(entry.title, queryNormalized, slots);
  let aliasMatch: FieldMatch | null = null;
  if (!titleMatch) {
    const aliases = entry.aliases;
    for (let i = 0; i < aliases.length; i++) {
      const match = matchFieldIndexed(aliases[i], queryNormalized, slots);
      if (
        match &&
        (!aliasMatch ||
          match.quality > aliasMatch.quality ||
          (match.quality === aliasMatch.quality && match.reason === "inflected" && aliasMatch.reason === "fuzzy"))
      ) {
        aliasMatch = match;
      }
    }
  }
  const descriptionMatch = !titleMatch && !aliasMatch && entry.description
    ? matchFieldIndexed(entry.description, queryNormalized, slots)
    : null;

  let reason: SearchMatchReason;
  let score: number;
  if (titleMatch) {
    reason =
      titleMatch.reason === "exact"
        ? "title-exact"
        : titleMatch.reason === "prefix"
          ? "title-prefix"
          : titleMatch.reason === "fuzzy" || titleMatch.reason === "inflected"
            ? "title-fuzzy"
            : "title-tokens";
    score = 6_000 + titleMatch.quality * 100;
  } else if (aliasMatch) {
    reason = aliasMatch.reason === "fuzzy" ? "alias-fuzzy" : "alias";
    // The name of a section leads to its overview before the pages inside it.
    score = 4_000 + aliasMatch.quality * 100 + (document.type === "sezione" && aliasMatch.reason === "exact" ? 10 : 0);
  } else if (descriptionMatch) {
    reason = "description";
    score = 2_600 + descriptionMatch.quality * 100;
  } else {
    return null;
  }

  return {
    id: document.id,
    href: document.href,
    title: document.title,
    context: document.context,
    type: document.type,
    description: document.description,
    match: SEARCH_MATCH_OBJECTS[reason],
    score,
  };
}

function resultForDocument(entry: PreparedDocument, query: SearchField): SearchResult | null {
  const document = entry.document;
  const titleMatch = FEATURED_OVERVIEWS[document.href]?.exact.has(query.normalized)
    ? MATCH_EXACT
    : matchField(entry.title, query);
  let aliasMatch: FieldMatch | null = null;
  if (!titleMatch) {
    const aliases = entry.aliases;
    for (let i = 0; i < aliases.length; i++) {
      const match = matchField(aliases[i], query);
      if (
        match &&
        (!aliasMatch ||
          match.quality > aliasMatch.quality ||
          (match.quality === aliasMatch.quality && match.reason === "inflected" && aliasMatch.reason === "fuzzy"))
      ) {
        aliasMatch = match;
      }
    }
  }
  const descriptionMatch = !titleMatch && !aliasMatch && entry.description
    ? matchField(entry.description, query)
    : null;

  let reason: SearchMatchReason;
  let score: number;
  if (titleMatch) {
    reason =
      titleMatch.reason === "exact"
        ? "title-exact"
        : titleMatch.reason === "prefix"
          ? "title-prefix"
          : titleMatch.reason === "fuzzy" || titleMatch.reason === "inflected"
            ? "title-fuzzy"
            : "title-tokens";
    score = 6_000 + titleMatch.quality * 100;
  } else if (aliasMatch) {
    // Titles hold proper names (Jesolo/Jesola is a typo); aliases are curated common words.
    reason = aliasMatch.reason === "fuzzy" ? "alias-fuzzy" : "alias";
    // The name of a section leads to its overview before the pages inside it.
    score = 4_000 + aliasMatch.quality * 100 + (document.type === "sezione" && aliasMatch.reason === "exact" ? 10 : 0);
  } else if (descriptionMatch) {
    reason = "description";
    score = 2_600 + descriptionMatch.quality * 100;
  } else {
    return null;
  }

  return {
    id: document.id,
    href: document.href,
    title: document.title,
    context: document.context,
    type: document.type,
    description: document.description,
    match: SEARCH_MATCH_OBJECTS[reason],
    score,
  };
}

type EntityPlaceKind = "municipality" | "metropolitan_city" | "other";

const ENTITY_CONTEXT: Readonly<Record<EntityPlaceKind, string>> = {
  municipality: "Comune",
  metropolitan_city: "Città metropolitana",
  other: "Ente pubblico",
};

type EntityPlace = Readonly<{
  kind: EntityPlaceKind;
  placeName: string;
}>;

type PreparedEntity = Readonly<{
  entity: IpaEntity;
  place: EntityPlace;
  placeField: SearchField;
  fields: readonly SearchField[];
  id: string;
  href: string;
  title: string;
  context: string;
  description: string | null;
}>;

type EntityQuery = Readonly<{ field: SearchField; place: SearchField }>;

const MUNICIPALITY_PREFIX =
  /^(?:comune di|comune della|comune del|comune dello|comune dei|comune degli|comune delle)\s+/u;
const METROPOLITAN_PREFIX =
  /^(?:citta metropolitana di|citta metropolitana della|citta metropolitana del|citta metropolitana dello)\s+/u;

/** Dropped when matching the bare place name so "città di Milano" still hits the Comune. */
const PLACE_QUERY_STOPWORDS = new Set([
  "citta",
  "comune",
  "metropolitana",
  "di",
  "del",
  "della",
  "dello",
  "dei",
  "degli",
  "delle",
]);

/**
 * Prefer the municipality when the user types a city name ("Milano", "Bologna").
 * IPA returns many agencies that contain the same token; without a place-name
 * boost those crowd out COMUNE DI … and CITTÀ METROPOLITANA DI ….
 */
export function classifyEntityPlace(entity: Pick<IpaEntity, "denominazione" | "tipologia">): EntityPlace {
  const normalizedName = normalizeSearchText(entity.denominazione);
  const tipologia = normalizeSearchText(entity.tipologia ?? "");

  if (normalizedName === "roma capitale" || normalizedName.startsWith("roma capitale ")) {
    return { kind: "municipality", placeName: "roma" };
  }

  if (METROPOLITAN_PREFIX.test(normalizedName)) {
    return {
      kind: "metropolitan_city",
      placeName: normalizedName.replace(METROPOLITAN_PREFIX, "").trim() || normalizedName,
    };
  }

  if (MUNICIPALITY_PREFIX.test(normalizedName) || tipologia === "comune") {
    return {
      kind: "municipality",
      placeName: normalizedName.replace(MUNICIPALITY_PREFIX, "").trim() || normalizedName,
    };
  }

  return { kind: "other", placeName: normalizedName };
}

function placeQueryFromTokens(queryTokens: readonly string[]): SearchField {
  const placeTokens: string[] = [];
  for (let i = 0; i < queryTokens.length; i++) {
    const token = queryTokens[i];
    if (!PLACE_QUERY_STOPWORDS.has(token)) placeTokens.push(token);
  }
  return { normalized: placeTokens.join(" "), tokens: placeTokens };
}

function prepareEntity(entity: IpaEntity): PreparedEntity {
  const place = classifyEntityPlace(entity);
  const isMunicipality = place.kind === "municipality";
  const fields: SearchField[] = [];
  if (entity.denominazione) fields.push(prepareField(entity.denominazione));
  if (entity.acronimo) fields.push(prepareField(entity.acronimo));
  if (entity.codiceIpa) fields.push(prepareField(entity.codiceIpa));
  if (entity.tipologia) fields.push(prepareField(entity.tipologia));
  return {
    entity,
    place,
    placeField: prepareField(place.placeName),
    fields,
    id: `entity:${entity.codiceIpa}`,
    href: `/enti/${encodeURIComponent(entity.codiceIpa)}`,
    title: isMunicipality ? municipalityName(entity.denominazione) : entity.denominazione,
    context: ENTITY_CONTEXT[place.kind],
    description: isMunicipality || !entity.tipologia ? null : entity.tipologia,
  };
}

function prepareEntityQueryFromNormalized(normalized: string): EntityQuery {
  const field = prepareQueryField(normalized);
  return { field, place: placeQueryFromTokens(field.tokens) };
}

function prepareEntityQuery(rawQuery: string): EntityQuery {
  const normalized = normalizeSearchText(rawQuery.slice(0, GLOBAL_SEARCH_MAX_QUERY_LENGTH));
  return prepareEntityQueryFromNormalized(normalized);
}

function entityScore(place: EntityPlace, placeMatch: FieldMatch | null, match: FieldMatch): number {
  const base = 1_600 + match.quality * 100;

  if (placeMatch?.reason === "exact") {
    if (place.kind === "municipality") return 9_200 + placeMatch.quality * 10;
    if (place.kind === "metropolitan_city") return 8_600 + placeMatch.quality * 10;
  }
  if (placeMatch?.reason === "prefix") {
    // Keep incomplete municipal prefixes below an exact metropolitan-city hit
    // so "bologna" prefers Città Metropolitana di Bologna over COMUNE DI BOLOGNANO.
    if (place.kind === "municipality") return 8_400 + placeMatch.quality * 10;
    if (place.kind === "metropolitan_city") return 8_000 + placeMatch.quality * 10;
  }
  // A typo or a piece of a word («sanità» in Canosa Sannita) comes after the pages that hold the word itself.
  if (placeMatch && place.kind === "municipality" && placeMatch.quality <= MATCH_TOKENS_SUB.quality) return 3_500 + placeMatch.quality * 100;
  if (placeMatch && place.kind === "municipality") return 7_000 + placeMatch.quality * 100;
  if (placeMatch && place.kind === "metropolitan_city") return 6_400 + placeMatch.quality * 100;

  if (place.kind === "municipality") return base + 200;
  if (place.kind === "metropolitan_city") return base + 100;
  return base;
}

function resultForEntity(entry: PreparedEntity, query: EntityQuery): SearchResult | null {
  const { place } = entry;
  const hasPlace = query.place.normalized.length > 0;
  const placeDiffers = hasPlace && query.place.normalized !== query.field.normalized;
  // «Città di Castello» is also the whole name of a town: there its first words are not dropped.
  const wholeName = entry.placeField.normalized === query.field.normalized;
  const placeMatch = hasPlace ? matchField(entry.placeField, wholeName ? query.field : query.place) : null;

  let fieldMatch: FieldMatch | null = null;
  const fields = entry.fields;
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    const first = matchField(field, query.field);
    if (first && (!fieldMatch || first.quality > fieldMatch.quality)) fieldMatch = first;
    if (placeDiffers) {
      const second = matchField(field, query.place);
      if (second && (!fieldMatch || second.quality > fieldMatch.quality)) fieldMatch = second;
    }
  }

  // "città di Milano" does not token-match "COMUNE DI MILANO"; the bare place name does.
  const match =
    fieldMatch ??
    (place.kind !== "other" && placeMatch ? placeMatch : null);
  if (!match) return null;

  const scoredPlaceMatch = hasPlace
    ? placeMatch
    : matchField(entry.placeField, query.field);
  // Citizens read the kind of body, not the registry it comes from: the IPA
  // code stays in the href and on the entity page, never in the result copy.
  return {
    id: entry.id,
    href: entry.href,
    title: entry.title,
    context: entry.context,
    type: "ente",
    description: entry.description,
    match: SEARCH_MATCH_OBJECTS.entity,
    score: entityScore(place, scoredPlaceMatch, match),
  };
}

export function rankEntitySearchResults(
  entities: readonly IpaEntity[],
  rawQuery: string,
): readonly SearchResult[] {
  const query = prepareEntityQuery(rawQuery);
  if (query.field.tokens.length === 0) return [];
  return rankPreparedEntities(entities.map(prepareEntity), query);
}

function rankPreparedEntities(entries: readonly PreparedEntity[], query: EntityQuery): readonly SearchResult[] {
  const byHref = new Map<string, SearchResult>();
  for (const entry of entries) {
    const result = resultForEntity(entry, query);
    if (!result) continue;
    const existing = byHref.get(result.href);
    if (!existing || compareResults(result, existing) < 0) byHref.set(result.href, result);
  }
  return [...byHref.values()].sort(compareResults);
}

type IndexedEntityEntry = Readonly<{
  place: EntityPlace;
  placeField: IndexedField;
  fields: readonly IndexedField[];
  id: string;
  href: string;
  title: string;
  context: string;
  description: string | null;
}>;

type IndexedEntities = Readonly<{
  entries: readonly IndexedEntityEntry[];
  vocab: VocabInvertedIndex;
  uniqueHrefs: boolean;
}>;

type IndexedDocuments = Readonly<{
  entries: readonly IndexedDocumentEntry[];
  vocab: VocabInvertedIndex;
  uniqueHrefs: boolean;
  hasEntityHref: boolean;
}>;

function toIndexedField(field: SearchField, vocab: VocabInvertedIndex): IndexedField {
  return {
    normalized: field.normalized,
    tokenIds: vocab.encodeFieldTokens(field.tokens),
    identifier: Boolean(field.identifier),
  };
}

function scoreIndexedEntity(
  entry: IndexedEntityEntry,
  fieldNormalized: string,
  fieldSlots: readonly TokenScoreSlot[] | null,
  placeNormalized: string,
  placeSlots: readonly TokenScoreSlot[] | null,
  placeDiffers: boolean,
): number {
  const { place } = entry;
  const wholeName = fieldSlots !== null && entry.placeField.normalized === fieldNormalized;
  const placeMatch = placeSlots
    ? matchFieldIndexed(entry.placeField, wholeName ? fieldNormalized : placeNormalized, wholeName ? fieldSlots : placeSlots)
    : null;

  let fieldMatch: FieldMatch | null = null;
  const fields = entry.fields;
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    if (fieldSlots) {
      const first = matchFieldIndexed(field, fieldNormalized, fieldSlots);
      if (first && (!fieldMatch || first.quality > fieldMatch.quality)) fieldMatch = first;
    }
    if (placeDiffers && placeSlots) {
      const second = matchFieldIndexed(field, placeNormalized, placeSlots);
      if (second && (!fieldMatch || second.quality > fieldMatch.quality)) fieldMatch = second;
    }
  }

  const match =
    fieldMatch ??
    (place.kind !== "other" && placeMatch ? placeMatch : null);
  if (!match) return -1;

  const scoredPlaceMatch = placeSlots
    ? placeMatch
    : fieldSlots
      ? matchFieldIndexed(entry.placeField, fieldNormalized, fieldSlots)
      : null;
  return entityScore(place, scoredPlaceMatch, match);
}

function buildEntityResult(entry: IndexedEntityEntry, score: number): SearchResult {
  return {
    id: entry.id,
    href: entry.href,
    title: entry.title,
    context: entry.context,
    type: "ente",
    description: entry.description,
    match: SEARCH_MATCH_OBJECTS.entity,
    score,
  };
}

function compareTieBreak(
  left: Readonly<{ type: SearchKind; title: string; href: string; id: string }>,
  right: Readonly<{ type: SearchKind; title: string; href: string; id: string }>,
): number {
  return (
    SEARCH_KIND_RANK[left.type] - SEARCH_KIND_RANK[right.type] ||
    italianCollator.compare(left.title, right.title) ||
    italianCollator.compare(left.href, right.href) ||
    left.id.localeCompare(right.id)
  );
}

function buildMunicipalitySearchIndex(): IndexedEntities {
  const prepared = getMunicipalitySearchEntities().map(prepareEntity);
  prepared.sort((left, right) =>
    italianCollator.compare(left.title, right.title) ||
    italianCollator.compare(left.href, right.href) ||
    left.id.localeCompare(right.id),
  );
  const hrefs = new Set<string>();
  let uniqueHrefs = true;
  const itemTokens = new Array<string[]>(prepared.length);
  for (let i = 0; i < prepared.length; i++) {
    const entry = prepared[i];
    if (uniqueHrefs) {
      if (hrefs.has(entry.href)) uniqueHrefs = false;
      else hrefs.add(entry.href);
    }
    const toks: string[] = [];
    const pToks = entry.placeField.tokens;
    for (let j = 0; j < pToks.length; j++) toks.push(pToks[j]);
    for (let f = 0; f < entry.fields.length; f++) {
      const fToks = entry.fields[f].tokens;
      for (let j = 0; j < fToks.length; j++) toks.push(fToks[j]);
    }
    itemTokens[i] = toks;
  }
  const vocab = new VocabInvertedIndex(prepared.length, itemTokens);
  const entries = new Array<IndexedEntityEntry>(prepared.length);
  for (let i = 0; i < prepared.length; i++) {
    const p = prepared[i];
    entries[i] = {
      place: p.place,
      placeField: toIndexedField(p.placeField, vocab),
      fields: p.fields.map((f) => toIndexedField(f, vocab)),
      id: p.id,
      href: p.href,
      title: p.title,
      context: p.context,
      description: p.description,
    };
  }
  return { entries, vocab, uniqueHrefs };
}

function buildSiteSearchIndex(): IndexedDocuments {
  const prepared = SEARCH_DOCUMENTS.map(prepareDocument);
  prepared.sort((left, right) => compareTieBreak(left.document, right.document));
  const hrefs = new Set<string>();
  let uniqueHrefs = true;
  let hasEntityHref = false;
  const itemTokens = new Array<string[]>(prepared.length);
  for (let i = 0; i < prepared.length; i++) {
    const entry = prepared[i];
    const href = entry.document.href;
    if (href.startsWith("/enti/")) hasEntityHref = true;
    if (uniqueHrefs) {
      if (hrefs.has(href)) uniqueHrefs = false;
      else hrefs.add(href);
    }
    const toks: string[] = [];
    const tToks = entry.title.tokens;
    for (let j = 0; j < tToks.length; j++) toks.push(tToks[j]);
    for (let a = 0; a < entry.aliases.length; a++) {
      const aToks = entry.aliases[a].tokens;
      for (let j = 0; j < aToks.length; j++) toks.push(aToks[j]);
    }
    if (entry.description) {
      const dToks = entry.description.tokens;
      for (let j = 0; j < dToks.length; j++) toks.push(dToks[j]);
    }
    itemTokens[i] = toks;
  }
  const vocab = new VocabInvertedIndex(prepared.length, itemTokens);
  const entries = new Array<IndexedDocumentEntry>(prepared.length);
  for (let i = 0; i < prepared.length; i++) {
    const p = prepared[i];
    entries[i] = {
      document: p.document,
      title: toIndexedField(p.title, vocab),
      aliases: p.aliases.map((a) => toIndexedField(a, vocab)),
      description: p.description ? toIndexedField(p.description, vocab) : null,
    };
  }
  return { entries, vocab, uniqueHrefs, hasEntityHref };
}

// Only deployment-owned data is indexed across queries; live IPA records stay fresh.
let municipalitySearchIndex: IndexedEntities | undefined;
let siteSearchIndex: IndexedDocuments | undefined;

type RankedCandidate = { result: SearchResult; rank: number };

function compareRankedCandidates(left: RankedCandidate, right: RankedCandidate): number {
  return right.result.score - left.result.score || left.rank - right.rank;
}

function searchLocalMunicipalitiesPrepared(query: EntityQuery, maxResults?: number): readonly SearchResult[] {
  if (query.field.tokens.length === 0) return [];
  const index = (municipalitySearchIndex ??= buildMunicipalitySearchIndex());
  const hasPlace = query.place.tokens.length > 0;
  const placeDiffers = hasPlace && query.place.normalized !== query.field.normalized;
  const lookupTokens = hasPlace ? query.place.tokens : query.field.tokens;

  const plan = index.vocab.collectCandidatesWithScores(lookupTokens);
  const candidates = plan.candidates;
  if (candidates.length === 0) return [];

  let placeSlots: readonly TokenScoreSlot[] | null = null;
  let fieldSlots: readonly TokenScoreSlot[] | null = null;

  if (hasPlace) {
    placeSlots = plan.slots;
    if (!placeDiffers) {
      fieldSlots = placeSlots;
    } else {
      // Build fieldSlots by reusing placeSlots for non-stopwords and scoring extra stopwords.
      const placeUnique: string[] = [];
      for (let i = 0; i < query.place.tokens.length; i++) {
        const tok = query.place.tokens[i];
        if (!placeUnique.includes(tok)) placeUnique.push(tok);
      }
      const nextSlots: TokenScoreSlot[] = [...placeSlots];
      let nextSlotIndex = placeSlots.length;
      const seenExtra: string[] = [];
      let fieldPossible = true;
      for (let i = 0; i < query.field.tokens.length; i++) {
        const tok = query.field.tokens[i];
        if (placeUnique.includes(tok) || seenExtra.includes(tok)) continue;
        seenExtra.push(tok);
        const extra = index.vocab.scoreQueryToken(tok, nextSlotIndex++);
        if (extra.estDocs === 0) {
          fieldPossible = false;
          break;
        }
        nextSlots.push(extra.slot);
      }
      fieldSlots = fieldPossible ? nextSlots : null;
    }
  } else {
    fieldSlots = plan.slots;
  }

  const entries = index.entries;
  const fieldNorm = query.field.normalized;
  const placeNorm = query.place.normalized;

  if (!index.uniqueHrefs || entries.length > 65535) {
    const byHref = new Map<string, RankedCandidate>();
    for (let i = 0; i < candidates.length; i++) {
      const rank = candidates[i];
      const entry = entries[rank];
      const score = scoreIndexedEntity(entry, fieldNorm, fieldSlots, placeNorm, placeSlots, placeDiffers);
      if (score < 0) continue;
      const result = buildEntityResult(entry, score);
      const existing = byHref.get(result.href);
      const item = { result, rank };
      if (!existing || compareRankedCandidates(item, existing) < 0) byHref.set(result.href, item);
    }
    const ranked = [...byHref.values()].sort(compareRankedCandidates);
    const outLen = maxResults !== undefined ? Math.min(ranked.length, maxResults) : ranked.length;
    const out = new Array<SearchResult>(outLen);
    for (let i = 0; i < outLen; i++) out[i] = ranked[i].result;
    return out;
  }

  // Pack (score << 16) | (65535 - rank) into a single SMI so zero SearchResult objects
  // are allocated for non-top-K candidates.
  const keys: number[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const rank = candidates[i];
    const score = scoreIndexedEntity(entries[rank], fieldNorm, fieldSlots, placeNorm, placeSlots, placeDiffers);
    if (score >= 0) {
      keys.push((score << 16) | (65535 - rank));
    }
  }
  const totalMatched = keys.length;
  if (totalMatched === 0) return [];
  if (totalMatched === 1) {
    const key = keys[0];
    return [buildEntityResult(entries[65535 - (key & 65535)], key >>> 16)];
  }

  const outLen = maxResults !== undefined ? Math.min(totalMatched, maxResults) : totalMatched;
  keys.sort((left, right) => right - left);
  const out = new Array<SearchResult>(outLen);
  for (let i = 0; i < outLen; i++) {
    const key = keys[i];
    out[i] = buildEntityResult(entries[65535 - (key & 65535)], key >>> 16);
  }
  return out;
}

function compareResults(left: SearchResult, right: SearchResult): number {
  return (
    right.score - left.score ||
    SEARCH_KIND_RANK[left.type] - SEARCH_KIND_RANK[right.type] ||
    italianCollator.compare(left.title, right.title) ||
    italianCollator.compare(left.href, right.href) ||
    left.id.localeCompare(right.id)
  );
}

function searchSiteDocumentsPrepared(query: SearchField): readonly SearchResult[] {
  if (query.tokens.length === 0) return [];
  const index = (siteSearchIndex ??= buildSiteSearchIndex());
  const { candidates, slots } = index.vocab.collectCandidatesWithScores(query.tokens);
  if (candidates.length === 0) return [];

  const entries = index.entries;
  const queryNorm = query.normalized;
  if (!index.uniqueHrefs) {
    const byHref = new Map<string, RankedCandidate>();
    for (let i = 0; i < candidates.length; i++) {
      const rank = candidates[i];
      const result = resultForIndexedDocument(entries[rank], queryNorm, slots);
      if (!result) continue;
      const existing = byHref.get(result.href);
      const item = { result, rank };
      if (!existing || compareRankedCandidates(item, existing) < 0) byHref.set(result.href, item);
    }
    return [...byHref.values()].sort(compareRankedCandidates).map((item) => item.result);
  }

  const matched: RankedCandidate[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const rank = candidates[i];
    const result = resultForIndexedDocument(entries[rank], queryNorm, slots);
    if (result) matched.push({ result, rank });
  }
  if (matched.length === 0) return [];
  if (matched.length === 1) return [matched[0].result];
  matched.sort(compareRankedCandidates);
  const out = new Array<SearchResult>(matched.length);
  for (let i = 0; i < matched.length; i++) out[i] = matched[i].result;
  return out;
}

export function searchSiteDocuments(rawQuery: string): readonly SearchResult[] {
  const normalized = normalizeSearchText(rawQuery.slice(0, GLOBAL_SEARCH_MAX_QUERY_LENGTH));
  if (!normalized) return [];
  return searchSiteDocumentsPrepared(prepareQueryField(normalized));
}

export function rankSearchDocuments(
  documents: readonly SearchIndexDocument[],
  rawQuery: string,
): readonly SearchResult[] {
  const query = prepareQueryField(normalizeSearchText(rawQuery.slice(0, GLOBAL_SEARCH_MAX_QUERY_LENGTH)));
  if (query.tokens.length === 0) return [];
  return rankPreparedDocuments(documents.map(prepareDocument), query);
}

function rankPreparedDocuments(entries: readonly PreparedDocument[], query: SearchField): readonly SearchResult[] {
  const byHref = new Map<string, SearchResult>();
  for (const entry of entries) {
    const result = resultForDocument(entry, query);
    if (!result) continue;
    const existing = byHref.get(result.href);
    if (!existing || compareResults(result, existing) < 0) byHref.set(result.href, result);
  }
  return [...byHref.values()].sort(compareResults);
}

function groupResults(results: readonly SearchResult[]): readonly SearchGroup[] {
  if (results.length === 0) return [];
  const buckets: (SearchResult[] | undefined)[] = [undefined, undefined, undefined, undefined, undefined];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const idx = SEARCH_KIND_RANK[result.type];
    const bucket = buckets[idx];
    if (bucket) bucket.push(result);
    else buckets[idx] = [result];
  }
  const groups: SearchGroup[] = [];
  for (let i = 0; i < SEARCH_KIND_ORDER.length; i++) {
    const grouped = buckets[i];
    if (grouped) {
      const type = SEARCH_KIND_ORDER[i];
      groups.push({ type, label: SEARCH_KIND_LABELS[type], results: grouped });
    }
  }
  return groups;
}

function mergeDisjointTopResults(
  staticResults: readonly SearchResult[],
  entityResults: readonly SearchResult[],
  limit: number,
): SearchResult[] {
  const sLen = staticResults.length;
  const eLen = entityResults.length;
  if (eLen === 0) return staticResults.slice(0, limit);
  if (sLen === 0) return entityResults.slice(0, limit);
  const outLen = Math.min(limit, sLen + eLen);
  const out = new Array<SearchResult>(outLen);
  let si = 0;
  let ei = 0;
  for (let k = 0; k < outLen; k++) {
    if (si < sLen && (ei >= eLen || compareResults(staticResults[si], entityResults[ei]) <= 0)) {
      out[k] = staticResults[si++];
    } else {
      out[k] = entityResults[ei++];
    }
  }
  return out;
}

const STOPWORDS = new Set((
  "a ad ai al alla alle allo agli e ed o di da del dal dei dai della dalla delle dalle dello degli dagli il lo la i gli le l un uno una "
  + "in nel nella nelle nei negli su sul sulla sui sulle per con tra fra che chi cosa come dove quando quanto quanta quanti quante quale quali "
  + "è e' sono si mi ci mio mia nostro nostra nostri nostre costa costano spende spendono spendiamo vanno va c'è"
).split(" ").map(normalizeSearchText));
const QUESTION_WORDS = 6;

/**
 * A question («quanto costa la sanità», «sanità Lombardia») that no title or name holds whole:
 * first without its small words, then the pages that hold most of its words and the towns it names.
 */
function searchByWords(query: SearchField, whole: readonly SearchResult[]): readonly SearchResult[] {
  const words = unique(query.tokens.filter((token) => token.length > 1 && !STOPWORDS.has(token))).slice(0, QUESTION_WORDS);
  if (words.length === 0) return [];
  if (words.length < query.tokens.length) {
    const together = searchSiteDocumentsPrepared(prepareQueryField(words.join(" ")));
    // A long technical description can hold every word by chance.
    if (together.some(({ match }) => match.reason !== "description")) return together;
  }
  const found = new Map<string, { result: SearchResult; words: number }>();
  for (const word of words) {
    const field = prepareQueryField(word);
    const pages = searchSiteDocumentsPrepared(field).filter(({ match }) => match.reason !== "description" && !match.reason.endsWith("-fuzzy"));
    const towns = searchLocalMunicipalitiesPrepared({ field, place: placeQueryFromTokens(field.tokens) }, 1).filter(({ score }) => score >= 9_200);
    for (const result of [...pages, ...towns]) {
      const known = found.get(result.id);
      found.set(result.id, { result: known && known.result.score > result.score ? known.result : result, words: (known?.words ?? 0) + 1 });
    }
  }
  const pages = [...found.values()].sort((left, right) => right.words - left.words || compareResults(left.result, right.result)).map(({ result }) => result);
  return [...pages, ...whole.filter(({ id }) => !found.has(id))];
}

/** Nothing found, or several words met only by chance in some description. */
function needsWords(query: SearchField, visible: readonly SearchResult[]): boolean {
  return visible.length === 0 || (query.tokens.length > 1 && visible.every(({ match }) => match.reason === "description"));
}

const PAGE_SLOTS = 4;

/**
 * Many towns start with a word of the site («camera», «gare», «enti») and would fill the list:
 * the best pages that hold the word keep their place, unless the query is the name of a town.
 */
function keepPages(visible: SearchResult[], staticResults: readonly SearchResult[], limit: number): SearchResult[] {
  if ((visible[0]?.score ?? 0) >= 8_600) return visible;
  const pages = staticResults.filter(({ match }) => match.reason !== "description" && !match.reason.endsWith("-fuzzy")).slice(0, Math.min(PAGE_SLOTS, limit));
  const missing = pages.filter((page) => !visible.some((result) => result.id === page.id));
  if (missing.length === 0) return visible;
  return [...visible.slice(0, limit - missing.length), ...missing].sort(compareResults);
}

function emptyResponse(query: string, entitiesAvailable = true): GlobalSearchResponse {
  return {
    ok: true,
    query,
    groups: [],
    total: 0,
    hasMore: false,
    staticTotal: 0,
    entityTotal: 0,
    entitiesAvailable,
  };
}

/** Local-only search used when IPA must not be contacted again (overload/abort recovery). */
export function searchGlobalLocalFallback(input: {
  query: string;
  limit?: number;
}): GlobalSearchResponse {
  const query = input.query.trim().slice(0, GLOBAL_SEARCH_MAX_QUERY_LENGTH);
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.length < GLOBAL_SEARCH_MIN_QUERY_LENGTH) {
    return emptyResponse(query, false);
  }

  const limit = safeLimit(input.limit);
  const queryField = prepareQueryField(normalizedQuery);
  const staticResults = searchSiteDocumentsPrepared(queryField);
  const entityLimit = Math.min(50, Math.max(limit * 3, 12));
  const entityQuery: EntityQuery = {
    field: queryField,
    place: placeQueryFromTokens(queryField.tokens),
  };
  const municipalityResults = searchLocalMunicipalitiesPrepared(entityQuery, entityLimit);

  let visible: SearchResult[];
  if (!siteSearchIndex?.hasEntityHref) {
    visible = mergeDisjointTopResults(staticResults, municipalityResults, limit);
  } else {
    const byHref = new Map<string, SearchResult>();
    for (const result of [...staticResults, ...municipalityResults]) {
      const existing = byHref.get(result.href);
      if (!existing || compareResults(result, existing) < 0) byHref.set(result.href, result);
    }
    visible = [...byHref.values()].sort(compareResults).slice(0, limit);
  }
  visible = keepPages(visible, staticResults, limit);
  const byWords = needsWords(queryField, visible) ? searchByWords(queryField, visible) : [];
  if (byWords.length > 0) visible = byWords.slice(0, limit);
  const total = byWords.length || staticResults.length + municipalityResults.length;

  return {
    ok: true,
    query,
    groups: groupResults(visible),
    total,
    hasMore: total > visible.length,
    staticTotal: staticResults.length,
    entityTotal: municipalityResults.length,
    entitiesAvailable: false,
  };
}

function safeLimit(value: number | undefined): number {
  if (!Number.isFinite(value)) return GLOBAL_SEARCH_DEFAULT_LIMIT;
  return Math.min(Math.max(Math.trunc(value as number), 1), GLOBAL_SEARCH_MAX_LIMIT);
}

export async function searchGlobal(input: {
  query: string;
  limit?: number;
  signal?: AbortSignal;
}): Promise<GlobalSearchResponse> {
  const query = input.query.trim().slice(0, GLOBAL_SEARCH_MAX_QUERY_LENGTH);
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.length < GLOBAL_SEARCH_MIN_QUERY_LENGTH) return emptyResponse(query);

  const limit = safeLimit(input.limit);
  const queryField = prepareQueryField(normalizedQuery);
  const staticResults = searchSiteDocumentsPrepared(queryField);
  let entitiesAvailable = true;
  let entityTotal = 0;
  let entityResults: readonly SearchResult[] = [];

  const entityLimit = Math.min(50, Math.max(limit * 3, 12));
  // Always rank local municipal identities so "Milano" / "Bologna" surface the
  // Comune even when the IPA SQL window is alphabetical and agency-heavy.
  const entityQuery: EntityQuery = {
    field: queryField,
    place: placeQueryFromTokens(queryField.tokens),
  };
  const municipalityResults = searchLocalMunicipalitiesPrepared(entityQuery, entityLimit);

  try {
    const entitySearch = await searchIpaEntitiesByPrefix({
      query: normalizedQuery,
      limit: entityLimit,
      signal: input.signal,
    });
    const rankedIpa = rankEntitySearchResults(entitySearch.records, normalizedQuery);
    const byHref = new Map<string, SearchResult>();
    for (const result of municipalityResults) {
      const existing = byHref.get(result.href);
      if (!existing || compareResults(result, existing) < 0) byHref.set(result.href, result);
    }
    for (const result of rankedIpa) {
      const existing = byHref.get(result.href);
      if (!existing || compareResults(result, existing) < 0) byHref.set(result.href, result);
    }
    entityResults = [...byHref.values()].sort(compareResults);
    entityTotal = Math.max(entitySearch.total, entityResults.length);
  } catch (error) {
    if (input.signal?.aborted) throw input.signal.reason ?? error;
    entitiesAvailable = false;
    entityTotal = municipalityResults.length;
    entityResults = municipalityResults;
  }

  if (input.signal?.aborted) {
    throw input.signal.reason ?? new Error("Ricerca annullata");
  }

  let visible: SearchResult[];
  if (!siteSearchIndex?.hasEntityHref) {
    visible = mergeDisjointTopResults(staticResults, entityResults, limit);
  } else {
    const byHref = new Map<string, SearchResult>();
    for (const result of [...staticResults, ...entityResults]) {
      const existing = byHref.get(result.href);
      if (!existing || compareResults(result, existing) < 0) byHref.set(result.href, result);
    }
    visible = [...byHref.values()].sort(compareResults).slice(0, limit);
  }
  visible = keepPages(visible, staticResults, limit);
  const byWords = needsWords(queryField, visible) ? searchByWords(queryField, visible) : [];
  if (byWords.length > 0) visible = byWords.slice(0, limit);
  const total = byWords.length || staticResults.length + entityTotal;

  return {
    ok: true,
    query,
    groups: groupResults(visible),
    total,
    hasMore: total > visible.length,
    staticTotal: staticResults.length,
    entityTotal,
    entitiesAvailable,
  };
}
