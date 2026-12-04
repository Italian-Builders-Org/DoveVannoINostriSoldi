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
}>;

export type NavIcon = "home" | "news" | "business" | "education" | "society" | "money" | "economy" | "map" | "projects" | "institutions" | "entities" | "checks" | "assistant" | "sources" | "research" | "boards";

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
    aliases: ["/stato", "/entrate", "/manovra"],
    children: [
      { href: "/spese/panoramica", label: "Spesa pubblica" },
      { href: "/spese", label: "Pagamenti comunali" },
      { href: "/entrate", label: "Incassi comunali" },
      { href: "/spese/servizi-generali", label: "Servizi generali PA" },
      {
        href: "/spese/sanita",
        label: "Sanità",
        children: [
          { href: "/spese/sanita/storico", label: "Serie storica" },
          { href: "/spese/sanita/dispositivi", label: "Dispositivi medici" },
        ],
      },
      { href: "/spese/cultura", label: "Cultura e tempo libero" },
      { href: "/spese/sport", label: "Sport" },
      { href: "/spese/difesa", label: "Difesa" },
      { href: "/spese/invalidita", label: "Invalidità INPS" },
      { href: "/spese/pensioni", label: "Pensioni e pensionati" },
      { href: "/spese/ambiente", label: "Protezione dell’ambiente" },
      { href: "/spese/sicurezza", label: "Ordine pubblico e sicurezza" },
      { href: "/spese/consulenze", label: "Consulenze ministeriali" },
      { href: "/incarichi/territori", label: "Incarichi esterni per territorio" },
      { href: "/spese/territoriale", label: "Spesa statale per territorio" },
      { href: "/spese/operative", label: "Spese operative" },
      {
        href: "/stato",
        label: "Amministrazioni centrali",
        children: [
          { href: "/manovra/2027", label: "Manovra 2027 in numeri" },
          { href: "/manovra", label: "Manovra a confronto" },
          { href: "/spese/legge-di-bilancio", label: "Legge di Bilancio" },
          { href: "/stato/legislature", label: "Spesa per legislatura" },
        ],
      },
      { href: "/debito", label: "Debito pubblico" },
    ],
  },
  {
    href: "/imprese",
    label: "Imprese",
    icon: "business",
    children: [
      { href: "/imprese", label: "Panoramica" },
      { href: "/imprese?metric=active_enterprises", label: "Imprese attive" },
      { href: "/imprese?metric=employees", label: "Addetti" },
      { href: "/imprese?metric=active_local_units", label: "Localizzazioni attive" },
      { href: "/imprese?metric=production_value_band_count", label: "Valore della produzione" },
      { href: "/imprese?metric=turnover", label: "Fatturato aggregato (ISTAT)" },
    ],
  },
  {
    href: "/istruzione",
    label: "Istruzione",
    icon: "education",
    children: [
      { href: "/istruzione", label: "Atlante della scuola" },
      { href: "/istruzione/universita-ricerca", label: "Università e Ricerca" },
    ],
  },
  {
    href: "/poverta",
    label: "Povertà",
    icon: "society",
    children: [{ href: "/poverta", label: "Assoluta e relativa" }],
  },
  {
    href: "/economia",
    label: "Economia",
    icon: "economy",
    aliases: ["/inflazione", "/cuneo-fiscale", "/busta-paga", "/pil", "/disuguaglianza", "/edilizia", "/analisi/immobili-italia-2026"],
    children: [
      { href: "/economia", label: "Panoramica" },
      { href: "/analisi/immobili-italia-2026", label: "Immobili in Italia 2026 (AdE)" },
      { href: "/inflazione", label: "Inflazione IPCA (prezzi)" },
      { href: "/cuneo-fiscale", label: "Cuneo fiscale (OECD)" },
      { href: "/busta-paga", label: "Contatore busta paga" },
      { href: "/pil", label: "PIL e conti nazionali" },
      { href: "/disuguaglianza", label: "Disuguaglianza dei redditi" },
      { href: "/edilizia", label: "Permessi di costruire" },
    ],
  },
  {
    href: "/territori",
    label: "Territori",
    icon: "map",
    children: [
      { href: "/territori", label: "Panoramica" },
      { href: "/territori/irpef", label: "Redditi IRPEF" },
      { href: "/territori/fisco", label: "Entrate e spese" },
      { href: "/territori/confronto", label: "Confronto Comuni" },
      { href: "/territori/griglia", label: "Griglia ISTAT 1 km" },
      { href: "/mobilita", label: "Mobilità" },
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
          { href: "/coesione/logistica-mercati", label: "Logistica mercati agroalimentari" },
          { href: "/pnrr/incarichi", label: "Incarichi PNRR INDIRE" },
        ],
      },
      { href: "/opere", label: "Opere pubbliche" },
      { href: "/confronti", label: "Confronti verificati" },
    ],
  },
  {
    href: "/istituzioni",
    label: "Istituzioni",
    icon: "institutions",
    aliases: ["/parlamento", "/documenti", "/politici", "/palazzo-chigi", "/governi", "/programmi", "/ministeri", "/regioni"],
    children: [
      { href: "/istituzioni", label: "Panoramica" },
      { href: "/parlamento", label: "Parlamento" },
      { href: "/parlamento/indennita", label: "Indennità e salari" },
      { href: "/parlamento/emendamenti", label: "Emendamenti alla manovra 2027" },
      { href: "/documenti", label: "Documenti declassificati" },
      { href: "/politici", label: "Mappa della politica" },
      { href: "/palazzo-chigi", label: "Palazzo Chigi" },
      { href: "/governi", label: "Pagella dei governi" },
      { href: "/governi/domande", label: "Domande sui governi" },
      { href: "/programmi", label: "Programmi elettorali 2027" },
      { href: "/ministeri", label: "Ministeri" },
      { href: "/regioni", label: "Regioni" },
    ],
  },
  {
    href: "/enti",
    label: "Enti e società",
    icon: "entities",
    aliases: ["/partecipazioni", "/patrimonio", "/comuni"],
    children: [
      { href: "/enti", label: "Registro enti" },
      { href: "/comuni", label: "Mappa dei Comuni" },
      { href: "/partecipazioni", label: "Partecipazioni" },
      { href: "/patrimonio", label: "Patrimonio pubblico" },
    ],
  },
  {
    href: "/controlli",
    label: "Cosa controllare",
    icon: "checks",
    aliases: ["/appalti", "/incarichi", "/dati", "/trasparenza", "/controlli/sintesi"],
    children: [
      {
        href: "/appalti",
        label: "Appalti",
        children: [
          { href: "/appalti/operatori", label: "Imprese aggiudicatarie" },
          { href: "/appalti/ted", label: "Avvisi TED" },
          { href: "/appalti/dettaglio", label: "Dettaglio e fornitori" },
          { href: "/appalti/licenze-software", label: "Licenze software della PA" },
        ],
      },
      {
        href: "/incarichi",
        label: "Incarichi",
        children: [
          { href: "/incarichi/territori", label: "Per territorio" },
          { href: "/incarichi/dettaglio", label: "Dettaglio" },
          { href: "/personale-pa/conto-annuale", label: "Personale PA 2010-2024" },
        ],
      },
      { href: "/dati", label: "Catalogo dati" },
      { href: "/controlli", label: "Segnali" },
      { href: "/controlli/sintesi", label: "Sintesi" },
      { href: "/esplora", label: "Esplora relazioni" },
      { href: "/esplora/serie", label: "Confronta serie ufficiali" },
    ],
  },
  { href: "/assistente", label: "Assistente", icon: "assistant" },
  { href: "/accedi", label: "Boards", icon: "boards", aliases: ["/dashboard"] },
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
    href: "/studi",
    label: "Studi",
    icon: "research",
    aliases: ["/paper", "/report"],
    // Every published study is a page of the section: the trail names it and the
    // page ends with the other studies ("Altro in Studi").
    children: [
      { href: "/studi", label: "Archivio degli studi" },
      { href: "/studi/presenze-camera", label: "Presenze al voto alla Camera" },
      { href: "/studi/bilancio-stato-2025", label: "Costi evitabili, anomalie ed errori" },
      { href: "/studi/tre-interventi-sprechi", label: "Tre interventi per ridurre gli sprechi" },
      { href: "/studi/dai-fondi-ai-posti", label: "Dai fondi ai posti" },
      { href: "/studi/rendite-inefficienze", label: "Rendite e inefficienze" },
      { href: "/studi/exit-tax", label: "Exit tax" },
      { href: "/studi/patrimoniale", label: "Patrimoniale" },
      { href: "/studi/costo-magistratura", label: "Costo della magistratura" },
      { href: "/studi/ex-ilva", label: "Soldi pubblici per l’ex Ilva" },
    ],
  },
] as const;

export const SITE_MAP_GROUPS: readonly { title: string; links: readonly NavLink[] }[] = [
  { title: "Home", links: [{ href: "/", label: "Home" }] },
  {
    title: "Studi",
    links: [
      { href: "/studi", label: "Archivio degli studi" },
      { href: "/studi/presenze-camera", label: "Presenze al voto alla Camera" },
      { href: "/studi/bilancio-stato-2025", label: "Spesa pubblica: costi evitabili, anomalie ed errori" },
      { href: "/studi/2026-08", label: "Agosto 2026: Imprese e territori" },
      { href: "/studi/tre-interventi-sprechi", label: "Tre interventi per ridurre gli sprechi" },
      { href: "/studi/dai-fondi-ai-posti", label: "Dai fondi ai posti" },
      { href: "/studi/rendite-inefficienze", label: "Rendite e inefficienze" },
      { href: "/studi/exit-tax", label: "Exit tax" },
      { href: "/studi/patrimoniale", label: "Patrimoniale" },
      { href: "/studi/costo-magistratura", label: "Costo della magistratura" },
      { href: "/studi/ex-ilva", label: "Soldi pubblici per l’ex Ilva" },
    ],
  },
  {
    title: "Soldi",
    links: [
      { href: "/spese/panoramica", label: "Spesa pubblica" },
      { href: "/spese", label: "Pagamenti comunali" },
      { href: "/entrate", label: "Incassi comunali" },
      { href: "/spese/servizi-generali", label: "Servizi generali PA" },
      { href: "/spese/sanita", label: "Sanità" },
      { href: "/spese/sanita/storico", label: "Sanità · serie storica" },
      { href: "/spese/sanita/dispositivi", label: "Sanità · dispositivi medici" },
      { href: "/spese/cultura", label: "Cultura e tempo libero" },
      { href: "/spese/sport", label: "Sport" },
      { href: "/spese/difesa", label: "Difesa" },
      { href: "/spese/invalidita", label: "Invalidità INPS" },
      { href: "/spese/pensioni", label: "Pensioni e pensionati" },
      { href: "/spese/ambiente", label: "Protezione dell’ambiente" },
      { href: "/spese/sicurezza", label: "Ordine pubblico e sicurezza" },
      { href: "/spese/consulenze", label: "Consulenze ministeriali" },
      { href: "/incarichi/territori", label: "Incarichi esterni per territorio" },
      { href: "/spese/territoriale", label: "Spesa statale per territorio" },
      { href: "/spese/operative", label: "Spese operative" },
      { href: "/stato", label: "Amministrazioni centrali" },
      { href: "/debito", label: "Debito pubblico" },
      { href: "/manovra/2027", label: "Manovra 2027 in numeri" },
      { href: "/manovra", label: "Manovra a confronto" },
      { href: "/spese/legge-di-bilancio", label: "Legge di Bilancio" },
      { href: "/stato/legislature", label: "Spesa per legislatura" },
    ],
  },
  {
    title: "Imprese",
    links: [
      { href: "/imprese", label: "Panoramica" },
      { href: "/imprese?metric=active_enterprises", label: "Imprese attive" },
      { href: "/imprese?metric=employees", label: "Addetti" },
      { href: "/imprese?metric=active_local_units", label: "Localizzazioni attive" },
      { href: "/imprese?metric=production_value_band_count", label: "Valore della produzione" },
      { href: "/imprese?metric=turnover", label: "Fatturato aggregato (ISTAT)" },
    ],
  },
  {
    title: "Istruzione",
    links: [
      { href: "/istruzione", label: "Atlante Istruzione" },
      { href: "/istruzione/universita-ricerca", label: "Università e Ricerca" },
    ],
  },
  {
    title: "Povertà",
    links: [{ href: "/poverta", label: "Assoluta e relativa" }],
  },
  {
    title: "Economia",
    links: [
      { href: "/economia", label: "Panoramica" },
      { href: "/inflazione", label: "Inflazione IPCA (prezzi)" },
      { href: "/cuneo-fiscale", label: "Cuneo fiscale (OECD)" },
      { href: "/busta-paga", label: "Contatore busta paga" },
      { href: "/pil", label: "PIL e conti nazionali" },
      { href: "/disuguaglianza", label: "Disuguaglianza dei redditi" },
      { href: "/edilizia", label: "Permessi di costruire" },
    ],
  },
  {
    title: "Territori",
    links: [
      { href: "/territori", label: "Panoramica" },
      { href: "/territori/irpef", label: "Redditi IRPEF" },
      { href: "/territori/fisco", label: "Entrate e spese" },
      { href: "/territori/confronto", label: "Confronto Comuni" },
      { href: "/territori/griglia", label: "Griglia ISTAT 1 km" },
      { href: "/mobilita", label: "Mobilità" },
      { href: "/mobilita/rapporti/roma-2025", label: "Rapporto Mobilità Roma 2025" },
    ],
  },
  {
    title: "Fondi e progetti",
    links: [
      { href: "/coesione", label: "Coesione e PNRR" },
      { href: "/pnrr", label: "Tutti i progetti PNRR" },
      { href: "/coesione/asili", label: "Asili e prima infanzia" },
      { href: "/coesione/logistica-mercati", label: "Logistica mercati agroalimentari" },
      { href: "/opere", label: "Opere pubbliche" },
      { href: "/confronti", label: "Confronti verificati" },
      { href: "/pnrr/incarichi", label: "Incarichi PNRR INDIRE" },
    ],
  },
  {
    title: "Istituzioni",
    links: [
      { href: "/istituzioni", label: "Panoramica" },
      { href: "/politici", label: "Mappa della politica" },
      { href: "/parlamento", label: "Parlamento" },
      { href: "/documenti", label: "Documenti declassificati" },
      { href: "/palazzo-chigi", label: "Palazzo Chigi" },
      { href: "/governi", label: "Pagella dei governi" },
      { href: "/programmi", label: "Programmi elettorali 2027" },
      { href: "/ministeri", label: "Ministeri" },
      { href: "/regioni", label: "Regioni" },
    ],
  },
  {
    title: "Enti e società",
    links: [
      { href: "/enti", label: "Registro enti" },
      { href: "/comuni", label: "Mappa dei Comuni" },
      { href: "/partecipazioni", label: "Partecipazioni" },
      { href: "/patrimonio", label: "Patrimonio pubblico" },
    ],
  },
  {
    title: "Cosa controllare",
    links: [
      { href: "/appalti", label: "Appalti" },
      { href: "/appalti/dettaglio", label: "Appalti di dettaglio" },
      { href: "/appalti/operatori", label: "Imprese aggiudicatarie" },
      { href: "/appalti/ted", label: "Avvisi TED" },
      { href: "/appalti/licenze-software", label: "Licenze software della PA" },
      { href: "/incarichi", label: "Incarichi" },
      { href: "/incarichi/territori", label: "Incarichi per territorio" },
      { href: "/incarichi/dettaglio", label: "Incarichi di dettaglio" },
      { href: "/dati", label: "Catalogo dati" },
      { href: "/controlli", label: "Segnali" },
      { href: "/controlli/sintesi", label: "Sintesi" },
      { href: "/trasparenza", label: "Trasparenza e verifiche" },
    ],
  },
  {
    title: "Strumenti",
    links: [
      { href: "/assistente", label: "Assistente" },
      { href: "/accedi", label: "DVNS Boards" },
      { href: "/mcp", label: "Istruzioni MCP" },
      { href: "/supporto", label: "Supporto" },
      { href: "/supporter", label: "Chi ci sostiene" },
    ],
  },
  {
    title: "Fonti e metodo",
    links: [
      { href: "/fonti", label: "Elenco fonti" },
      { href: "/fonti/calendario", label: "Calendario documenti" },
      { href: "/fonti/stato", label: "Stato delle fonti" },
      { href: "/fonti/copertura", label: "Copertura integrata" },
      { href: "/fonti/catalogo", label: "Catalogo delle fonti" },
      { href: "/metodologia", label: "Metodo" },
    ],
  },
  {
    title: "Legale",
    links: [
      { href: "/privacy", label: "Privacy" },
      { href: "/termini", label: "Termini" },
    ],
  },
] as const;

/** Footer map: main sections only, in reading order; CSS balances them into columns. */
export const FOOTER_SITEMAP_GROUPS: readonly { title: string; links: readonly NavLink[] }[] =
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
export function flattenNavLinks(links: readonly NavLink[]): NavLink[] {
  const out: NavLink[] = [];
  for (const link of links) {
    out.push({ href: link.href, label: link.label });
    if (link.children?.length) {
      out.push(...flattenNavLinks(link.children));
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
const NO_CONTINUATION = ["/politici", "/comuni", "/mappe/mobilita", "/assistente", "/cerca"];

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
