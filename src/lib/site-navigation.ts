/**
 * Primary navigation and home directory. One source keeps all section links aligned.
 *
 * The immersive map also lives on politici.dovevannoinostrisoldi.com and the
 * municipal footprint on comuni.dovevannoinostrisoldi.com (see PUBLIC_POLITICI_URL /
 * PUBLIC_COMUNI_URL; root rewrite in src/proxy.ts). Nav keeps the same-origin
 * /politici and /comuni paths so in-app menus and browser tests stay on this host.
 */

export type NavLink = Readonly<{
  href: string;
  label: string;
  children?: readonly NavLink[];
  /** Heading shown above a run of sibling links (the studies menu groups them by theme). */
  group?: string;
}>;

export type NavIcon = "home" | "news" | "business" | "education" | "society" | "money" | "economy" | "map" | "projects" | "institutions" | "entities" | "checks" | "assistant" | "sources" | "research" | "simulators" | "receipt";

export type NavSection = Readonly<{
  href: string;
  label: string;
  icon: NavIcon;
  aliases?: readonly string[];
  children?: readonly NavLink[];
}>;

export const PRIMARY_NAV: readonly NavSection[] = [
  { href: "/", label: "Home", icon: "home" },
  {
    href: "/spese",
    label: "Soldi",
    icon: "money",
    aliases: ["/stato", "/entrate", "/manovra", "/debito", "/unione-europea"],
    // Subgroups answer one question each: how much overall, in the Comuni, by
    // sector, for welfare, to run the PA, in the central State.
    children: [
      { href: "/spese/panoramica", label: "Spesa pubblica", group: "Il quadro" },
      { href: "/debito", label: "Debito pubblico", group: "Il quadro" },
      { href: "/debito/enti-territoriali", label: "Debito di Regioni e Province", group: "Il quadro" },
      { href: "/unione-europea", label: "Italia e Unione europea", group: "Il quadro" },
      { href: "/spese", label: "Pagamenti comunali", group: "Comuni" },
      { href: "/entrate", label: "Incassi comunali", group: "Comuni" },
      {
        href: "/spese/sanita",
        label: "Sanità",
        group: "Per settore",
        children: [
          { href: "/spese/sanita/storico", label: "Serie storica" },
          { href: "/spese/sanita/dispositivi", label: "Dispositivi medici" },
        ],
      },
      { href: "/spese/servizi-generali", label: "Servizi generali PA", group: "Per settore" },
      { href: "/spese/cultura", label: "Cultura e tempo libero", group: "Per settore" },
      { href: "/spese/sport", label: "Sport", group: "Per settore" },
      { href: "/spese/difesa", label: "Difesa", group: "Per settore" },
      { href: "/spese/ambiente", label: "Protezione dell’ambiente", group: "Per settore" },
      { href: "/spese/sicurezza", label: "Ordine pubblico e sicurezza", group: "Per settore" },
      { href: "/spese/luminarie-natale", label: "Luminarie di Natale 2025", group: "Per settore" },
      { href: "/spese/capodanno-piazza", label: "Capodanno in piazza 2025/26", group: "Per settore" },
      { href: "/spese/invalidita", label: "Invalidità INPS", group: "Welfare" },
      { href: "/spese/pensioni", label: "Pensioni e pensionati", group: "Welfare" },
      { href: "/spese/famiglie", label: "Famiglie e figli", group: "Welfare" },
      {
        href: "/spese/operative",
        label: "Spese operative",
        group: "Costi della PA",
        children: [
          { href: "/spese/affitti", label: "Affitti e immobili" },
          { href: "/spese/auto-welfare", label: "Auto e welfare" },
          { href: "/spese/eventi", label: "Eventi e convegni" },
          { href: "/spese/campagne", label: "Campagne e pubblicità" },
          { href: "/spese/missioni", label: "Missioni e trasferte" },
          { href: "/spese/rimborsi", label: "Rimborsi spese" },
          { href: "/spese/capitoli-progetti", label: "Capitoli contabili e progetti" },
          { href: "/spese/sisma-2016-cratere", label: "Sisma 2016 nel cratere" },
        ],
      },
      { href: "/spese/consulenze", label: "Consulenze ministeriali", group: "Costi della PA" },
      {
        href: "/stato",
        label: "Amministrazioni centrali",
        group: "Stato e manovra",
        children: [
          { href: "/stato/legislature", label: "Spesa per legislatura" },
          { href: "/spese/territoriale", label: "Spesa statale per territorio" },
        ],
      },
      {
        href: "/manovra/2027",
        label: "Manovra 2027",
        group: "Stato e manovra",
        children: [
          { href: "/manovra/2027/spesa", label: "Come si divide la spesa" },
          { href: "/manovra/2027/cosa-cambia", label: "Dove di più, dove di meno" },
          { href: "/manovra/2027/entrate", label: "Da dove arrivano i soldi" },
          { href: "/manovra/2027/previsioni", label: "Previsioni fino al 2029" },
          { href: "/manovra/2027/bonus", label: "Bonus e aiuti" },
          { href: "/manovra/2027/finanziamenti", label: "Soldi assegnati per nome" },
          { href: "/manovra/2027/contributi", label: "Mappa dei contributi" },
          { href: "/manovra/2027/voci-insolite", label: "Voci insolite" },
          { href: "/manovra/2027/testo-governo", label: "Testo del Governo" },
        ],
      },
      { href: "/manovra", label: "Manovra a confronto", group: "Stato e manovra" },
      { href: "/spese/legge-di-bilancio", label: "Legge di Bilancio", group: "Stato e manovra" },
    ],
  },
  {
    href: "/economia",
    label: "Economia e società",
    icon: "economy",
    // Imprese, Istruzione and Povertà were one- or two-page sections of their own.
    aliases: ["/inflazione", "/cuneo-fiscale", "/busta-paga", "/pil", "/disuguaglianza", "/edilizia", "/analisi/immobili-italia-2026", "/imprese", "/istruzione", "/poverta"],
    children: [
      { href: "/economia", label: "Panoramica", group: "Economia" },
      { href: "/pil", label: "PIL e conti nazionali", group: "Economia" },
      { href: "/inflazione", label: "Inflazione e prezzi", group: "Economia" },
      { href: "/analisi/immobili-italia-2026", label: "Immobili in Italia 2026 (AdE)", group: "Economia" },
      { href: "/edilizia", label: "Permessi di costruire", group: "Economia" },
      { href: "/cuneo-fiscale", label: "Cuneo fiscale", group: "Lavoro e fisco" },
      { href: "/busta-paga", label: "Contatore busta paga", group: "Lavoro e fisco" },
      {
        href: "/imprese",
        label: "Atlante delle imprese",
        group: "Imprese",
        children: [
          { href: "/imprese?metric=active_enterprises", label: "Imprese attive" },
          { href: "/imprese?metric=employees", label: "Addetti" },
          { href: "/imprese?metric=active_local_units", label: "Localizzazioni attive" },
          { href: "/imprese?metric=production_value_band_count", label: "Valore della produzione" },
          { href: "/imprese?metric=turnover", label: "Fatturato aggregato (ISTAT)" },
        ],
      },
      { href: "/imprese/aiuti-di-stato", label: "Aiuti di Stato", group: "Imprese" },
      { href: "/poverta", label: "Povertà assoluta e relativa", group: "Società" },
      { href: "/disuguaglianza", label: "Disuguaglianza dei redditi", group: "Società" },
      { href: "/istruzione", label: "Atlante della scuola", group: "Istruzione" },
      { href: "/istruzione/universita-ricerca", label: "Università e Ricerca", group: "Istruzione" },
    ],
  },
  {
    href: "/territori",
    label: "Territori",
    icon: "map",
    aliases: ["/comuni", "/mobilita", "/mappe/mobilita"],
    children: [
      { href: "/territori", label: "Panoramica", group: "Confronti" },
      { href: "/territori/irpef", label: "Redditi IRPEF", group: "Confronti" },
      { href: "/territori/fisco", label: "Entrate e spese", group: "Confronti" },
      { href: "/territori/confronto", label: "Confronto Comuni", group: "Confronti" },
      { href: "/territori/griglia", label: "Dove abitano gli italiani", group: "Confronti" },
      { href: "/comuni/mappa", label: "Mappa dei Comuni", group: "Comuni" },
      { href: "/comuni", label: "Cerca il tuo Comune", group: "Comuni" },
      { href: "/comuni/dissesto", label: "Comuni in dissesto o riequilibrio", group: "Comuni" },
      { href: "/comuni/riscossione", label: "Riscossione IMU, TARI e multe", group: "Comuni" },
      { href: "/comuni/consumo-suolo", label: "Consumo di suolo", group: "Comuni" },
      {
        href: "/mobilita",
        label: "Mobilità",
        group: "Mobilità",
        children: [
          { href: "/mappe/mobilita", label: "Mappa della mobilità" },
          { href: "/mappe/ritardi-treni", label: "Mappa dei ritardi dei treni" },
          { href: "/mobilita/rapporti/roma-2025", label: "Rapporto Mobilità Roma 2025" },
        ],
      },
    ],
  },
  {
    href: "/coesione",
    label: "Fondi e progetti",
    icon: "projects",
    aliases: ["/confronti", "/pnrr", "/progetti", "/opere", "/coesione/logistica-mercati"],
    children: [
      {
        href: "/coesione",
        label: "Coesione e PNRR",
        children: [
          { href: "/pnrr", label: "Tutti i progetti PNRR" },
          { href: "/coesione/asili", label: "Asili e prima infanzia" },
          { href: "/pnrr/studentati", label: "Studentati universitari" },
          { href: "/coesione/logistica-mercati", label: "Logistica mercati agroalimentari" },
          { href: "/pnrr/incarichi", label: "Incarichi PNRR INDIRE" },
        ],
      },
      { href: "/opere", label: "Opere pubbliche" },
      {
        href: "/confronti",
        label: "Confronti verificati",
        children: [{ href: "/confronti/catalogo", label: "Confronti fra enti" }],
      },
    ],
  },
  {
    href: "/istituzioni",
    label: "Istituzioni",
    icon: "institutions",
    // Enti e società was a section of its own: registries of the same public bodies.
    aliases: [
      "/parlamento",
      "/parlamentari",
      "/documenti",
      "/politici",
      "/palazzo-chigi",
      "/governi",
      "/programmi",
      "/ministeri",
      "/regioni",
      "/tribunali",
      "/enti",
      "/partecipazioni",
      "/patrimonio",
    ],
    children: [
      { href: "/istituzioni", label: "Panoramica", group: "Parlamento e governo" },
      { href: "/parlamento", label: "Parlamento", group: "Parlamento e governo" },
      { href: "/parlamentari", label: "Redditi dichiarati", group: "Parlamento e governo" },
      { href: "/parlamento/indennita", label: "Indennità e salari", group: "Parlamento e governo" },
      { href: "/parlamento/emendamenti", label: "Emendamenti alla manovra 2027", group: "Parlamento e governo" },
      { href: "/governi", label: "Pagella dei governi", group: "Parlamento e governo" },
      { href: "/governi/confronta", label: "Confronta due governi", group: "Parlamento e governo" },
      { href: "/governi/domande", label: "Domande sui governi", group: "Parlamento e governo" },
      { href: "/programmi", label: "Programmi elettorali 2027", group: "Parlamento e governo" },
      { href: "/politici", label: "Mappa della politica", group: "Politica" },
      { href: "/politici/europa", label: "Eurodeputati eletti in Italia", group: "Politica" },
      { href: "/documenti", label: "Documenti declassificati", group: "Politica" },
      { href: "/palazzo-chigi", label: "Palazzo Chigi", group: "Amministrazioni" },
      { href: "/ministeri", label: "Ministeri", group: "Amministrazioni" },
      { href: "/regioni", label: "Regioni", group: "Amministrazioni" },
      { href: "/tribunali", label: "Tempi dei tribunali", group: "Amministrazioni" },
      { href: "/enti", label: "Registro enti", group: "Enti e società" },
      { href: "/partecipazioni", label: "Partecipazioni", group: "Enti e società" },
      { href: "/partecipazioni/societa", label: "Cerca una società partecipata", group: "Enti e società" },
      { href: "/patrimonio", label: "Patrimonio pubblico", group: "Enti e società" },
    ],
  },
  {
    href: "/controlli",
    label: "Cosa controllare",
    icon: "checks",
    aliases: ["/incarichi", "/dati", "/trasparenza", "/controlli/sintesi", "/esplora"],
    children: [
      { href: "/controlli", label: "Panoramica", group: "Da dove partire" },
      { href: "/controlli/radar-anomalie", label: "Radar anomalie", group: "Da dove partire" },
      { href: "/controlli/sintesi", label: "Sintesi", group: "Da dove partire" },
      { href: "/controlli/segnalazioni", label: "Segnalazioni da spiegare", group: "Da dove partire" },
      { href: "/controlli/working-set", label: "Casi da verificare", group: "Da dove partire" },
      { href: "/corte-dei-conti", label: "Delibere Corte dei conti", group: "Da dove partire" },
      { href: "/controlli/corte-dei-conti", label: "Atti con importi citati", group: "Da dove partire" },
      { href: "/studi/corte-dei-conti-bilanci-locali", label: "Studio sui bilanci locali", group: "Da dove partire" },
      {
        href: "/incarichi",
        label: "Incarichi",
        group: "Incarichi e personale",
        children: [
          { href: "/incarichi/territori", label: "Per territorio" },
          { href: "/incarichi/dettaglio", label: "Dettaglio" },
          { href: "/incarichi/nominativi", label: "Nominativi e curriculum" },
          { href: "/incarichi/consulenze-legali", label: "Consulenze legali" },
          { href: "/incarichi/pnrr", label: "Consulenze e incarichi PNRR" },
          { href: "/incarichi/personale-organi", label: "Personale, staff e organi" },
          { href: "/personale-pa/conto-annuale", label: "Personale PA 2010-2024" },
        ],
      },
      {
        href: "/trasparenza",
        label: "Trasparenza e verifiche",
        group: "Trasparenza",
        children: [
          { href: "/trasparenza/documenti-mancanti", label: "Documenti non reperibili" },
          { href: "/trasparenza/perimetro-enti", label: "Enti nel perimetro" },
        ],
      },
      { href: "/dati", label: "Catalogo dati", group: "Esplora i dati" },
      { href: "/esplora", label: "Esplora relazioni", group: "Esplora i dati" },
      { href: "/esplora/serie", label: "Confronta serie ufficiali", group: "Esplora i dati" },
    ],
  },
  {
    href: "/appalti",
    label: "DVNS Appalti",
    icon: "receipt",
    // Every page under /appalti, including those that sat in "Cosa controllare".
    // Search and contract pages stay out of the menu: they are dynamic and noindex.
    children: [
      { href: "/appalti", label: "Panoramica", group: "I contratti" },
      { href: "/appalti/operatori", label: "Imprese aggiudicatarie", group: "I contratti" },
      { href: "/appalti/procedure", label: "Tutte le procedure", group: "I contratti" },
      { href: "/appalti/bandi-aperti", label: "Bandi aperti", group: "I contratti" },
      { href: "/appalti/affidamenti-ripetuti", label: "Affidamenti diretti ripetuti", group: "Analisi e metodo" },
      { href: "/appalti/concentrazione", label: "Concentrazione dei fornitori", group: "Analisi e metodo" },
      { href: "/appalti/offerta-unica", label: "Gare con una sola offerta", group: "Analisi e metodo" },
      { href: "/appalti/importi-anomali", label: "Importi anomali negli appalti", group: "Analisi e metodo" },
      { href: "/appalti/senza-gara", label: "Appalti senza gara", group: "Analisi e metodo" },
      { href: "/appalti/concorrenza", label: "Concorrenza nelle gare", group: "Analisi e metodo" },
      { href: "/appalti/metodo", label: "Metodo e fonti di DVNS Appalti", group: "Analisi e metodo" },
      { href: "/appalti/mepa", label: "MePA e bandi Consip", group: "Approfondimenti" },
      { href: "/appalti/ted", label: "Avvisi TED", group: "Approfondimenti" },
      { href: "/appalti/licenze-software", label: "Licenze software della PA", group: "Approfondimenti" },
      {
        href: "/appalti/dettaglio",
        label: "Dettaglio e fornitori",
        group: "Approfondimenti",
        children: [
          { href: "/appalti/fornitori", label: "Fornitori e aggiudicatari" },
          { href: "/appalti/affidamenti-diretti", label: "Affidamenti diretti e CIG" },
          { href: "/appalti/rinnovi-proroghe", label: "Rinnovi e proroghe" },
          { href: "/appalti/consip-da-confrontare", label: "Acquisti da rendere confrontabili" },
        ],
      },
    ],
  },
  { href: "/assistente", label: "Assistente", icon: "assistant" },
  // Its own product with its own trail (standaloneCrumb): sub-pages link back to it.
  { href: "/dvns-index", label: "DVNS Index", icon: "map" },
  {
    href: "/fonti",
    label: "Fonti",
    icon: "sources",
    aliases: ["/metodologia"],
    children: [
      { href: "/fonti", label: "Elenco fonti" },
      { href: "/fonti/calendario", label: "Calendario documenti" },
      { href: "/fonti/stato", label: "Stato delle fonti" },
      { href: "/fonti/copertura", label: "Copertura integrata" },
      { href: "/fonti/catalogo", label: "Catalogo delle fonti" },
      { href: "/metodologia", label: "Metodo" },
    ],
  },
  {
    href: "/simulatori",
    label: "Simulatori",
    icon: "simulators",
    // Each simulator is a page of the section; for now only the superbollo.
    children: [
      { href: "/simulatori", label: "Tutti i simulatori" },
      { href: "/simulatori/superbollo", label: "Superbollo auto" },
      { href: "/simulatori/come-si-potevano-spendere", label: "Come si potevano spendere" },
    ],
  },
  // Articles, interviews and podcasts that cite the site, newest first.
  { href: "/parlano-di-noi", label: "Parlano di noi", icon: "news" },
  {
    href: "/studi",
    label: "Studi",
    icon: "research",
    aliases: ["/paper", "/report"],
    // Every published study is a page of the section: the trail names it and the
    // page ends with the other studies ("Altro in Studi").
    children: [
      { href: "/studi", label: "Archivio degli studi" },
      // Same groups and order as the archive page; monthly reports close the list.
      { href: "/studi/exit-tax", label: "Exit tax", group: "Fisco e tasse" },
      { href: "/studi/patrimoniale", label: "Patrimoniale", group: "Fisco e tasse" },
      { href: "/studi/otto-e-due-per-mille", label: "8 e 2 per mille", group: "Fisco e tasse" },
      { href: "/studi/dai-fondi-ai-posti", label: "Dai fondi ai posti", group: "Welfare, scuola e territori" },
      { href: "/studi/bilancio-stato-2025", label: "Costi evitabili, anomalie ed errori", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/studi/tre-interventi-sprechi", label: "Tre interventi per ridurre gli sprechi", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/studi/ex-ilva", label: "Soldi pubblici per l’ex Ilva", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/mappe/ex-ilva", label: "L'ex Ilva nel tempo", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/studi/tax-credit-film-natale", label: "Tax credit ai film di Natale", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/studi/manovra-2027-2029", label: "La manovra 2027-2029, tema per tema", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/studi/superbonus", label: "Superbonus regione per regione", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/studi/societa-partecipate", label: "Consulenze e perdite delle società pubbliche", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/studi/deficit-e-prestiti", label: "Deficit e prestiti delle banche", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/studi/spesa-informatica", label: "Informatica pubblica: spesa e subappalti", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/studi/sisma-2016-centro-italia", label: "Sisma 2016 Centro Italia: fondi e ricostruzione", group: "Conti dello Stato, imprese e sprechi" },
      { href: "/studi/leggi-di-bilancio", label: "Dieci leggi di bilancio a confronto", group: "Leggi e istituzioni" },
      { href: "/studi/leggi-alla-prova", label: "Le leggi alla prova dei numeri", group: "Leggi e istituzioni" },
      { href: "/dvns-law", label: "DVNS Law", group: "Leggi e istituzioni" },
      { href: "/studi/presenze-camera", label: "Presenze al voto alla Camera", group: "Leggi e istituzioni" },
      { href: "/studi/redditi-parlamentari", label: "Redditi dei parlamentari", group: "Leggi e istituzioni" },
      { href: "/studi/costo-magistratura", label: "Costo della magistratura", group: "Leggi e istituzioni" },
      { href: "/studi/rendite-inefficienze", label: "Rendite e inefficienze", group: "Altri paper" },
      { href: "/studi/2026-08", label: "Agosto 2026: Imprese e territori", group: "Il mese dei soldi pubblici" },
    ],
  },
] as const;

/**
 * Public pages reached from the site map and the menu's tools, not from a section:
 * service and legal pages. Every other indexable page must sit in PRIMARY_NAV.
 */
export const NAV_SERVICE_PATHS = ["/mcp", "/supporto", "/privacy", "/termini"] as const;

/**
 * Public pages opened only from another page, which must link to them: the payments
 * are a second view of the map of the Comuni and are not offered anywhere else.
 */
export const NAV_INNER_PAGES = [
  { path: "/comuni/pagamenti", from: "/comuni/mappa", linkedIn: "src/app/comuni/mappa/comuni-map.tsx" },
  { path: "/dvns-law/errori", from: "/dvns-law", linkedIn: "src/app/dvns-law/shared.tsx" },
  { path: "/dvns-law/normativa", from: "/dvns-law", linkedIn: "src/app/dvns-law/shared.tsx" },
] as const;

/** A site-map entry: `parent` names the menu page a nested link sits under. */
export type SiteMapLink = Readonly<{ href: string; label: string; parent?: string }>;
export type SiteMapGroup = Readonly<{ title: string; links: readonly SiteMapLink[] }>;

/** Shown label of a flat list entry: a nested page names its parent so it stays readable. */
export function siteMapLinkLabel(link: SiteMapLink): string {
  return link.parent ? `${link.parent} · ${link.label}` : link.label;
}

/**
 * Section pages in reading order. The parent stays a separate field: folding it into
 * the label would make every child of "Coesione e PNRR" match "PNRR" in search.
 */
function siteMapLinks(links: readonly NavLink[], parent?: string): SiteMapLink[] {
  return links.flatMap((link) => [
    parent ? { href: link.href, label: link.label, parent } : { href: link.href, label: link.label },
    ...siteMapLinks(link.children ?? [], link.label),
  ]);
}

function siteMapSection(href: string): SiteMapGroup {
  const section = PRIMARY_NAV.find((item) => item.href === href);
  if (!section?.children?.length) throw new Error(`site map: sezione senza pagine ${href}`);
  return { title: section.label, links: siteMapLinks(section.children) };
}

export const DVNS_INDEX_METHOD = { href: "/dvns-index/metodo", label: "Metodo", parent: "DVNS Index" } as const;
export const PROJECT_SUPPORT_LINKS = [
  { href: "/supporto", label: "Supporto" },
] as const;

/** Built from PRIMARY_NAV: a page added to a section reaches footer and search without a second list. */
export const SITE_MAP_GROUPS: readonly SiteMapGroup[] = [
  { title: "Home", links: [{ href: "/", label: "Home" }] },
  siteMapSection("/studi"),
  ...PRIMARY_NAV.filter((item) => item.children?.length && item.href !== "/studi" && item.href !== "/fonti")
    .map((item) => siteMapSection(item.href)),
  {
    title: "Strumenti",
    links: [
      { href: "/assistente", label: "Assistente" },
      { href: "/mcp", label: "Istruzioni MCP" },
    ],
  },
  { ...siteMapSection("/fonti"), title: "Fonti e metodo" },
  {
    title: "DVNS Index",
    links: [
      { href: "/dvns-index", label: "DVNS Index dei Comuni" },
      DVNS_INDEX_METHOD,
    ],
  },
  {
    title: "Il progetto",
    links: [
      { href: "/parlano-di-noi", label: "Parlano di noi" },
      ...PROJECT_SUPPORT_LINKS,
    ],
  },
  {
    title: "Legale",
    links: [
      { href: "/privacy", label: "Privacy" },
      { href: "/termini", label: "Termini" },
    ],
  },
];

/** Footer map: main sections only, in reading order; CSS balances them into columns. */
export const FOOTER_SITEMAP_GROUPS: readonly SiteMapGroup[] =
  SITE_MAP_GROUPS.filter((group) => group.title !== "Home" && group.title !== "Legale");

export const FOOTER_SITEMAP_COLUMNS = 4;

type NavigationLocation = Readonly<{
  pathname: string;
  searchParams: URLSearchParams;
}>;

function parseNavigationLocation(value: string, search = ""): NavigationLocation {
  const [pathname = "/", inlineSearch = ""] = value.split("?", 2);
  return {
    pathname: pathname || "/",
    searchParams: new URLSearchParams(search || inlineSearch),
  };
}

function pathMatches(pathname: string, target: string): boolean {
  return pathname === target || pathname.startsWith(`${target}/`);
}

function hrefMatchesLocation(
  location: NavigationLocation,
  href: string,
): boolean {
  const target = parseNavigationLocation(href);
  if (!pathMatches(location.pathname, target.pathname)) return false;

  for (const [key, value] of target.searchParams) {
    if (location.searchParams.get(key) !== value) return false;
  }
  return true;
}

function isMoreSpecificHref(candidateHref: string, currentHref: string): boolean {
  const candidate = parseNavigationLocation(candidateHref);
  const current = parseNavigationLocation(currentHref);
  if (candidate.pathname.length !== current.pathname.length) {
    return candidate.pathname.length > current.pathname.length;
  }
  return candidate.searchParams.size > current.searchParams.size;
}

function navLinkMatchesLocation(location: NavigationLocation, link: NavLink): boolean {
  if (hrefMatchesLocation(location, link.href)) return true;
  return link.children?.some((child) => navLinkMatchesLocation(location, child)) ?? false;
}

/** Flat list of links for section footers and tests, parents before their nested pages. */
export function flattenNavLinks(links: readonly NavLink[], inheritedGroup?: string): NavLink[] {
  const out: NavLink[] = [];
  for (const link of links) {
    // A nested page stays under its parent's heading, so a flat list keeps contiguous groups.
    const group = link.group ?? inheritedGroup;
    out.push(group ? { href: link.href, label: link.label, group } : { href: link.href, label: link.label });
    if (link.children?.length) {
      out.push(...flattenNavLinks(link.children, group));
    }
  }
  return out;
}

export function isNavSectionActive(pathname: string, item: NavSection): boolean {
  const location = parseNavigationLocation(pathname);
  if (item.href === "/") return location.pathname === "/";
  if (pathMatches(location.pathname, item.href)) return true;
  if (item.aliases?.some((alias) => pathMatches(location.pathname, alias))) return true;
  return item.children?.some((child) => navLinkMatchesLocation(location, child)) ?? false;
}

export function activeNavSection(pathname: string): NavSection | null {
  if (parseNavigationLocation(pathname).pathname === "/") return null;
  return (
    PRIMARY_NAV.filter((item) => item.children && item.children.length > 0)
      .filter((item) => isNavSectionActive(pathname, item))
      .sort((left, right) => right.href.length - left.href.length)[0] ?? null
  );
}

export function isNavChildActive(
  pathname: string,
  childHref: string,
  siblings: readonly NavLink[],
  search = "",
): boolean {
  const location = parseNavigationLocation(pathname, search);
  const queryKeys = new Set(
    siblings.flatMap((child) => [...parseNavigationLocation(child.href).searchParams.keys()]),
  );
  const matches = siblings.filter((child) => {
    if (!hrefMatchesLocation(location, child.href)) return false;

    // A queryless overview is the fallback only when the URL is not choosing a
    // query-backed sibling. This prevents "Panoramica" from being announced
    // as current while, for example, ?metric=employees is selected.
    const target = parseNavigationLocation(child.href);
    return (
      target.searchParams.size > 0 ||
      ![...queryKeys].some((key) => location.searchParams.has(key))
    );
  });
  if (matches.length === 0) return false;
  const best = matches.reduce((current, candidate) =>
    isMoreSpecificHref(candidate.href, current.href) ? candidate : current,
  );
  return best.href === childHref;
}

/** The section page that is the current location: a query-backed sibling wins only when its query is selected. */
export function currentNavHref(pathname: string, search: string, pages: readonly NavLink[]): string | null {
  return (
    pages.find((page) => isNavChildActive(pathname, page.href, pages, search))?.href
    ?? pages.find((page) => {
      const pathOnly = page.href.split("?")[0] ?? page.href;
      return pathname === pathOnly || pathname.startsWith(`${pathOnly}/`);
    })?.href
    ?? null
  );
}

// Surfaces that are their own product (own chrome or a full-screen tool) and
// pages outside every section end without the section block.
const NO_CONTINUATION = ["/politici", "/comuni", "/mappe/mobilita", "/mappe/ritardi-treni", "/mappe/ex-ilva", "/assistente", "/cerca"];

export type SectionContinuation = Readonly<{ section: NavSection | null; links: NavLink[]; sections: NavSection[] }>;

/** "Where next" at the end of a page: the other pages of its section, then the other sections. */
export function sectionContinuation(pathname: string, search = ""): SectionContinuation | null {
  const path = parseNavigationLocation(pathname).pathname;
  if (NO_CONTINUATION.some((root) => path === root || path.startsWith(`${root}/`))) return null;
  const section = activeNavSection(pathname);
  const sectionsWithPages = PRIMARY_NAV.filter((item) => item.href !== "/" && (item.children?.length ?? 0) > 0);
  // Outside every section (studies, MCP, legal pages) the page still ends with the map of sections.
  if (!section) return path === "/" ? null : { section: null, links: [], sections: sectionsWithPages };
  const pages = flattenNavLinks(section.children ?? []);
  const current = currentNavHref(path, search, pages);
  const seen = new Set<string>();
  const links = pages.filter((page) => {
    if (page.href === current || seen.has(page.href)) return false;
    seen.add(page.href);
    return true;
  });
  return { section, links, sections: sectionsWithPages.filter((item) => item.href !== section.href) };
}

/** True when this link or any nested child matches the current location. */
export function isNavBranchActive(pathname: string, link: NavLink, search = ""): boolean {
  return navLinkMatchesLocation(parseNavigationLocation(pathname, search), link);
}

export type StandaloneCrumb = Readonly<{ label: string; href: string | null }>;

// Pages outside every nav section that still deserve their own breadcrumb
// label instead of the generic "Esplora i dati" fallback. `href: null` marks
// the current page (plain text); a nested page links back to its root.
const STANDALONE_PAGES: readonly Readonly<{ path: string; label: string }>[] = [
  { path: "/cerca", label: "Cerca" },
  { path: "/dvns-index", label: "DVNS Index" },
  { path: "/mcp", label: "MCP" },
  { path: "/supporto", label: "Supporto" },
  { path: "/privacy", label: "Privacy" },
  { path: "/termini", label: "Termini" },
  // Menu entries without sub-pages (Studi, …) name their own trail.
  ...PRIMARY_NAV.filter((item) => item.href !== "/" && !item.children?.length).map((item) => ({ path: item.href, label: item.label })),
];

export function standaloneCrumb(pathname: string): StandaloneCrumb {
  const path = parseNavigationLocation(pathname).pathname;
  for (const page of STANDALONE_PAGES) {
    if (path === page.path) return { label: page.label, href: null };
    if (path.startsWith(`${page.path}/`)) return { label: page.label, href: page.path };
  }
  return { label: "Esplora i dati", href: "/#esplora" };
}
