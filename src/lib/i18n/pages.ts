/**
 * Pages with an English version: the main ones and every study. On the others the menu,
 * the header and the footer are in English and the content stays in Italian, with a notice.
 */
export const ENGLISH_PAGES: readonly string[] = [
  "/",
  "/analisi/immobili-italia-2026",
  "/appalti/senza-gara",
  "/cerca",
  "/comuni/anagrafe",
  "/comuni/consumo-suolo",
  "/comuni/dissesto",
  "/comuni/mappa",
  "/comuni/riscossione",
  "/debito",
  "/dvns-law",
  "/dvns-law/errori",
  "/dvns-law/normativa",
  "/manovra",
  "/manovra/2027",
  "/manovra/2027/bonus",
  "/manovra/2027/contributi",
  "/manovra/2027/cosa-cambia",
  "/manovra/2027/entrate",
  "/manovra/2027/finanziamenti",
  "/manovra/2027/previsioni",
  "/manovra/2027/spesa",
  "/manovra/2027/testo-governo",
  "/manovra/2027/voci-insolite",
  "/mappe/ex-ilva",
  "/mappe/ritardi-treni",
  "/metodologia",
  "/palazzo-chigi",
  "/pnrr",
  "/pnrr/studentati",
  "/spese",
  "/spese/capodanno-piazza",
  "/spese/famiglie",
  "/spese/luminarie-natale",
  "/spese/panoramica",
  "/spese/pensioni",
  "/spese/sanita",
  "/spese/sanita/storico",
  "/studi",
  "/studi/2026-08",
  "/studi/bilancio-stato-2025",
  "/studi/corte-dei-conti-bilanci-locali",
  "/studi/costo-magistratura",
  "/studi/dai-fondi-ai-posti",
  "/studi/deficit-e-prestiti",
  "/studi/ex-ilva",
  "/studi/exit-tax",
  "/studi/leggi-alla-prova",
  "/studi/leggi-di-bilancio",
  "/studi/manovra-2027-2029",
  "/studi/otto-e-due-per-mille",
  "/studi/patrimoniale",
  "/studi/presenze-camera",
  "/studi/redditi-parlamentari",
  "/studi/rendite-inefficienze",
  "/studi/societa-partecipate",
  "/studi/spesa-informatica",
  "/studi/sisma-2016-centro-italia",
  "/studi/superbonus",
  "/studi/tax-credit-film-natale",
  "/studi/tre-interventi-sprechi",
  "/tribunali",
  "/unione-europea",
];

const pages = new Set(ENGLISH_PAGES);

const DETAIL_OF = /^(\/comuni\/anagrafe)\/[^/]+$/;

export function englishPage(pathname: string): string | null {
  const path = pathname.replace(/(.)\/$/, "$1");
  const page = DETAIL_OF.exec(path)?.[1] ?? path;
  return pages.has(page) ? page : null;
}

export function hasEnglish(pathname: string): boolean {
  return englishPage(pathname) !== null;
}
