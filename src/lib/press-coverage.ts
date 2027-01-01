/**
 * Articles, interviews and podcasts that cite the site, shown on /parlano-di-noi.
 *
 * Every entry was opened on the publisher's page and checked to name this
 * project (the domain, the name DoveVannoINostriSoldi, or its founders with
 * the project). Titles, dates and authors are copied from the page metadata;
 * a missing value stays null instead of being guessed. Keep newest first.
 */

export type PressKind = "articolo" | "intervista" | "podcast" | "comunicato" | "evento";

export type PressItem = Readonly<{
  outlet: string;
  title: string;
  url: string;
  /** Publication day as shown by the publisher (YYYY-MM-DD). */
  date: string;
  author: string | null;
  kind: PressKind;
  /** One neutral sentence on how the piece uses the site. */
  summary: string;
  /**
   * The publisher's own share image (og:image), saved locally as a 640x360 WebP
   * crop so the page makes no request to third-party servers.
   */
  image: string;
}>;

/** Day the list was last checked against the publishers' pages. */
export const PRESS_VERIFIED_AT = "2026-12-30";

export const PRESS_COVERAGE: readonly PressItem[] = [
  {
    outlet: "Il Fatto Quotidiano",
    title: "Se l’IA scrivesse la Manovra: più soldi a sanità e scuola, meno a difesa e pensioni anticipate. Ma sulle tasse i modelli si dividono",
    url: "https://www.ilfattoquotidiano.it/2026/12/30/intelligenza-artificiale-legge-bilancio-manovra-notizie/8616003/",
    image: "/parlano-di-noi/ilfattoquotidiano.webp",
    date: "2026-12-30",
    author: "Franz Baraggino",
    kind: "articolo",
    summary: "Racconta l’esperimento di DVNS: 14 modelli di IA scrivono la manovra con 30 miliardi da spendere, a confronto con quella approvata.",
  },
  {
    outlet: "Il Mattino",
    title: "Luminarie a caro prezzo in Regione, spesi sei milioni di euro in Campania: è il triplo rispetto alla Lombardia",
    url: "https://www.ilmattino.it/napoli/cronaca/luminarie_a_caro_prezzo_in_regione_spesi_sei_milioni_di_euro_in_campania_e_il_triplo_rispetto_alla_lombardia-9955752.html",
    image: "/parlano-di-noi/mattino.webp",
    date: "2026-12-16",
    author: "Adolfo Pappalardo",
    kind: "articolo",
    summary: "Usa i dati del sito sulle luminarie per confrontare la spesa della Campania con quella delle altre regioni.",
  },
  {
    outlet: "Digitalvoice",
    title: "Dove vanno i nostri soldi: l’intelligenza artificiale al servizio della trasparenza pubblica",
    url: "https://www.digitalvoice.it/dove-vanno-i-nostri-soldi-lintelligenza-artificiale-al-servizio-della-trasparenza-pubblica/",
    image: "/parlano-di-noi/digitalvoice.webp",
    date: "2026-12-15",
    author: null,
    kind: "articolo",
    summary: "Racconta come nasce la piattaforma, quali tecnologie usa e quali sono i prossimi obiettivi.",
  },
  {
    outlet: "StatoQuotidiano",
    title: "Natale in Puglia, 13 milioni tra luminarie ed eventi. Ad Altamura 234mila euro per gli addobbi",
    url: "https://www.statoquotidiano.it/14/12/2026/natale-in-puglia-13-milioni-tra-luminarie-ed-eventi-ad-altamura-234mila-euro-per-gli-addobbi/",
    image: "/parlano-di-noi/statoquotidiano.webp",
    date: "2026-12-14",
    author: null,
    kind: "articolo",
    summary: "Cita la rilevazione del sito sui Comuni pugliesi per collocare la Puglia nella classifica della spesa per luminarie.",
  },
  {
    outlet: "Don Chisciotte (podcast)",
    title: "Dove vanno i nostri soldi: l’AI al servizio della trasparenza e della consapevolezza dei cittadini",
    url: "https://podcasts.apple.com/us/podcast/dove-vanno-i-nostri-soldi-lai-al-servizio-della-trasparenza/id1546749645?i=1000806996675",
    image: "/parlano-di-noi/donchisciotte.webp",
    date: "2026-12-11",
    author: null,
    kind: "podcast",
    summary: "Puntata con Domenico Gagliardi ospite, dedicata al progetto e all’uso dell’intelligenza artificiale sui dati pubblici.",
  },
  {
    outlet: "Today",
    title: "Oltre 1,6 milioni di euro per le luminarie di Natale: la top 10 dei comuni che spendono di più",
    url: "https://www.today.it/attualita/luminarie-natale-2026-comuni-spendono-di-piu-top-10-italia.html",
    image: "/parlano-di-noi/today.webp",
    date: "2026-12-09",
    author: null,
    kind: "articolo",
    summary: "Confronta la propria classifica 2026 con i dati del sito sulla spesa dei Comuni per le luminarie del 2025.",
  },
  {
    outlet: "Fattore Famiglia",
    title: "Dove vanno i nostri soldi? Il sito che mostra la spesa pubblica, spiegato semplice",
    url: "https://www.fattorefamiglia.it/blog/civisfamily/dove-vanno-i-nostri-soldi-il-sito-che-mostra-la-spesa-pubblica-spiegato-semplice",
    image: "/parlano-di-noi/fattorefamiglia.webp",
    date: "2026-12-04",
    author: "Mariano Aliberti",
    kind: "articolo",
    summary: "Guida divulgativa che spiega come leggere sul sito spesa pubblica, Comuni e controlli.",
  },
  {
    outlet: "Roma e dintorni notizie",
    title: "Dove vanno i nostri soldi: una piattaforma per comprendere la spesa pubblica italiana",
    url: "https://www.romaedintorninotizie.it/notizie-dalla-rete/dove-vanno-i-nostri-soldi-una-piattaforma-per-comprendere-la-spesa-pubblica-italiana/",
    image: "/parlano-di-noi/romaedintorni.webp",
    date: "2026-12-04",
    author: null,
    kind: "articolo",
    summary: "Presenta il progetto gratuito e open source e l’assistente basato sull’intelligenza artificiale.",
  },
  {
    outlet: "Rivista AI",
    title: "Dove vanno i nostri soldi, il progetto nato nella community italiana degli AI builders che usa l’intelligenza artificiale per rendere trasparente la spesa pubblica",
    url: "https://www.rivista.ai/2026/12/01/dove-vanno-i-nostri-soldi-il-progetto-nato-nella-community-italiana-degli-ai-builders-che-usa-lintelligenza-artificiale-per-rendere-trasparente-la-spesa-pubblica/",
    image: "/parlano-di-noi/rivistaai.webp",
    date: "2026-12-01",
    author: "Letizia Mei",
    kind: "articolo",
    summary: "Racconta la nascita del progetto nella community Italian Builders, le fonti usate e i limiti dichiarati.",
  },
  {
    outlet: "ANPAI",
    title: "Build in public: Domenico Gagliardi e il senso civico di chi sviluppa AI",
    url: "https://www.anpai.it/blog/costruire-in-aperto-domenico-gagliardi-e-il-senso-civico-di-chi-sviluppa-ai",
    image: "/parlano-di-noi/anpai.webp",
    date: "2026-11-22",
    author: null,
    kind: "evento",
    summary: "Presenta un incontro online con Domenico Gagliardi e cita il sito tra i suoi progetti civici.",
  },
  {
    outlet: "Mela Morsicata",
    title: "Intervista a Domenico Gagliardi: civic-tech, IA e soldi pubblici",
    url: "https://www.melamorsicata.it/2026/10/16/intervista-domenico-gagliardi/",
    image: "/parlano-di-noi/melamorsicata.webp",
    date: "2026-10-16",
    author: null,
    kind: "intervista",
    summary: "Intervista sul sito e sull’uso corretto di fonti diverse come SIOPE, OpenBDAP e OpenCoesione.",
  },
  {
    outlet: "Agenparl",
    title: "Giovani oltre Meloni, Pacifico: scuole in lotta e dati aperti con l’AI",
    url: "https://agenparl.eu/2026/10/06/giovani-oltre-meloni-pacifico-scuole-in-lotta-e-dati-aperti-con-lai/",
    image: "/parlano-di-noi/agenparl.webp",
    date: "2026-10-06",
    author: null,
    kind: "comunicato",
    summary: "Dichiarazione della senatrice Marinella Pacifico che cita il sito come esempio di dati pubblici resi leggibili.",
  },
  {
    outlet: "Il Blog di Beppe Grillo",
    title: "Dove vanno i nostri soldi? Ora possiamo seguirli",
    url: "https://beppegrillo.it/dove-vanno-i-nostri-soldi-ora-possiamo-seguirli/",
    image: "/parlano-di-noi/beppegrillo.webp",
    date: "2026-10-05",
    author: null,
    kind: "articolo",
    summary: "Presenta il sito, le fonti integrate e i dati sui pagamenti dei Comuni.",
  },
  {
    outlet: "Antìgene",
    title: "Dove vanno i soldi spesi dal tuo Comune?",
    url: "https://antigene.info/dove-vanno-i-soldi-spesi-dal-tuo-comune/",
    image: "/parlano-di-noi/antigene.webp",
    date: "2026-09-02",
    author: null,
    kind: "articolo",
    summary: "Usa i dati del sito sui pagamenti dei Comuni per confrontare città simili.",
  },
  {
    outlet: "L’Attacco",
    title: "Il Comune di Foggia investe solo l’11,9% (la media italiana è 23%), spendendo 946 euro per abitante",
    url: "https://lattacco.it/it/poteri/74-foggia/53671-il-comune-di-foggia-investe-solo-l11-9-la-media-italiana-e-23-spendendo-946-euro-per-abitante",
    image: "/parlano-di-noi/lattacco.webp",
    date: "2026-08-28",
    author: "Lucia Piemontese",
    kind: "articolo",
    summary: "Usa i dati del sito per confrontare la quota di investimenti di Foggia con la media nazionale.",
  },
  {
    outlet: "Pasquale Pillitteri",
    title: "Arriva DoveVannoINostriSoldi, la spesa pubblica italiana in un’unica piattaforma open source",
    url: "https://pasqualepillitteri.it/news/12880/dovevannoinostrisoldi-spesa-pubblica-open-source",
    image: "/parlano-di-noi/pillitteri.webp",
    date: "2026-08-26",
    author: "Pasquale Pillitteri",
    kind: "articolo",
    summary: "Presenta la piattaforma open source, le fonti integrate e il server MCP pubblico.",
  },
  {
    outlet: "The Epoch Times Italia",
    title: "Spesi 72,9 miliardi dai comuni italiani nei primi otto mesi del 2026",
    url: "https://www.epochtimes.it/spesi-729-miliardi-dai-comuni-italiani-nei-primi-otto-mesi-del-2026-238450.html",
    image: "/parlano-di-noi/epochtimes.webp",
    date: "2026-08-21",
    author: "Lorenzo Tassi",
    kind: "articolo",
    summary: "Riprende dal sito i dati sui pagamenti dei Comuni tra gennaio e agosto 2026.",
  },
];

/** Readable label for a kind, shown on the card. */
export const PRESS_KIND_LABEL: Record<PressKind, string> = {
  articolo: "Articolo",
  intervista: "Intervista",
  podcast: "Podcast",
  comunicato: "Comunicato",
  evento: "Evento",
};
