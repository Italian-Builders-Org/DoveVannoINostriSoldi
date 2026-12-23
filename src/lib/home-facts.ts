import "server-only";

import { procurementComparisons } from "@/lib/audit-data";
import {
  eurostatCofogData,
  eurostatCofogMetadata,
  queryEurostatCofog,
  queryEurostatCofogGf01Detail,
} from "@/lib/eurostat-cofog-snapshot";
import type { ShareFactCardInput, ShareFactVisual } from "@/lib/share-fact-card";

/** Una card «Lo sapevi che…» della home: gli stessi campi e lo stesso disegno finiscono nell'immagine da condividere. */
export type HomeFact = Readonly<Required<ShareFactCardInput> & { id: string; sourceHref: string }>;

const billions = (value: number, digits = 1) =>
  `${value.toLocaleString("it-IT", { maximumFractionDigits: digits, useGrouping: true })} mld €`;

const percent = (value: number) => `${value.toLocaleString("it-IT", { maximumFractionDigits: 1 })}%`;

/** Due importi a confronto: la barra più lunga vale 100, l'altra è in proporzione. */
function bars(first: [string, string, number], second: [string, string, number]): ShareFactVisual {
  const longest = Math.max(first[2], second[2]);
  const bar = ([label, amount, value]: [string, string, number]) =>
    ({ label, amount, width: Math.max(1, Math.round((value / longest) * 100)) });
  return { kind: "bars", bars: [bar(first), bar(second)] };
}

/**
 * Numeri fissi, presi da studi con una data di riferimento chiusa: la home non
 * carica gli snapshot degli studi. tests/home-facts.test.mjs li ricalcola dai
 * dati e fallisce se uno studio viene aggiornato senza aggiornare la card.
 */
export const STUDY_FACTS = {
  capodanno: {
    id: "capodanno-olbia",
    title: "Olbia ha speso più di Napoli per il Capodanno in piazza",
    value: "1,23 mln €",
    detail: "Eppure Napoli ha quasi 15 volte gli abitanti di Olbia.",
    source: "ANAC, contratti 2025, IVA esclusa",
    sourceHref: "https://dati.anticorruzione.it/opendata/dataset/cig-2025",
    path: "/spese/capodanno-piazza",
    color: "violet",
    visual: bars(["Olbia", "1,23 mln €", 1226201], ["Napoli", "1,08 mln €", 1077329.55]),
  },
  luminarie: {
    id: "luminarie-salerno",
    title: "Per le luci di Natale Salerno ha speso 9 volte Roma",
    value: "1,59 mln €",
    detail: "Roma ha 2,7 milioni di abitanti, Salerno 126 mila.",
    source: "ANAC, contratti 2025, IVA esclusa",
    sourceHref: "https://dati.anticorruzione.it/opendata/dataset/cig-2025",
    path: "/spese/luminarie-natale",
    color: "teal",
    visual: bars(["Salerno", "1,59 mln €", 1591068.9], ["Roma", "169 mila €", 169356.59]),
  },
  studentati: {
    id: "studentati-pnrr",
    title: "Alloggi per studenti: solo 1 posto letto su 18 è già aperto",
    value: "3.561 su 63.192",
    detail: "Sono i posti finanziati con i soldi del PNRR.",
    source: "Ministero dell’Università, ottobre 2026",
    sourceHref: "https://housinguniversitario.mur.gov.it/",
    path: "/pnrr/studentati",
    color: "orange",
    visual: { kind: "dots", on: 1, of: 18 },
  },
  dissesti: {
    id: "comuni-dissesto",
    title: "Comuni con i conti in crisi: quasi 8 su 10 sono al Sud",
    value: "383 su 484",
    detail: "Sono i Comuni in dissesto o con un piano per evitarlo.",
    source: "Corte dei conti, dicembre 2025",
    sourceHref: "https://www.corteconti.it/Download?id=b6816222-6364-44a2-9d96-6eca62390f27",
    path: "/comuni/dissesto",
    color: "blue",
    visual: { kind: "dots", on: 8, of: 10 },
  },
  ottoPerMille: {
    id: "otto-per-mille",
    title: "8 per mille: solo 4 persone su 10 scelgono a chi darlo",
    value: "16,9 su 42 milioni",
    detail: "Si divide anche la quota di chi non sceglie: alla Chiesa va il 68% del totale.",
    source: "Ministero dell’Economia, 8 per mille 2026",
    sourceHref: "https://www1.finanze.gov.it/finanze/pagina_dichiarazioni/public/ottoxmille.php",
    path: "/studi/otto-e-due-per-mille",
    color: "blue",
    visual: { kind: "dots", on: 4, of: 10 },
  },
  camera: {
    id: "camera-voti",
    title: "Quasi 1 deputato su 4 ha votato meno della metà delle volte",
    value: "91 su 397",
    detail: "76 di loro risultano comunque presenti: chi è in missione conta come presente.",
    source: "Camera dei deputati, febbraio 2026",
    sourceHref: "https://www.camera.it/deputati/statistiche_voto",
    path: "/studi/presenze-camera",
    color: "ochre",
    visual: { kind: "dots", on: 1, of: 4 },
  },
  natale: {
    id: "film-natale",
    title: "I film di Natale hanno avuto 50,7 milioni di aiuti pubblici",
    value: "50,7 mln €",
    detail: "Sono sconti sulle tasse per 34 titoli, dal 2014 al 2024.",
    source: "Ministero della Cultura, 2014-2024",
    sourceHref: "https://cinema.cultura.gov.it/amministrazione-trasparente/sovvenzioni-contributi-sussidi-vantaggi-economici/atti-di-concessione-elenco-dei-beneficiari/",
    path: "/studi/tax-credit-film-natale",
    color: "violet",
    visual: bars(["Film per il cinema", "41 mln €", 40965034.99], ["Film per web e TV", "9,7 mln €", 9721287.04]),
  },
  nidi: {
    id: "asili-nido",
    title: "Asili nido del PNRR: era finito solo 1 progetto su 10",
    value: "294 su 2.980",
    detail: "Altri 4 su 10 erano al collaudo, cioè ai controlli finali.",
    source: "Italia Domani, giugno 2026",
    sourceHref: "https://www.italiadomani.gov.it/content/sogei-ng/it/it/catalogo-open-data/Progetti_del_PNRR.html",
    path: "/studi/dai-fondi-ai-posti",
    color: "teal",
    visual: { kind: "dots", on: 1, of: 10 },
  },
  consulenze: {
    id: "consulenze-partecipate",
    title: "Società pubbliche: più di 8 consulenze su 10 senza gara",
    value: "9.378 su 11.022",
    detail: "Sono affidamenti diretti: valgono 328 milioni di euro in sette anni.",
    source: "ANAC, contratti 2019-2025",
    sourceHref: "https://dati.anticorruzione.it/opendata",
    path: "/studi/societa-partecipate",
    color: "orange",
    visual: { kind: "dots", on: 8, of: 10 },
  },
} as const satisfies Record<string, HomeFact>;

/** Detrazioni maturate al 31 ottobre 2026, ultimo report dello studio sul Superbonus, in miliardi. */
const SUPERBONUS = 131.55822;

/** Gli altri confronti si calcolano dai dati che la home ha già. */
export function buildHomeFacts(): HomeFact[] {
  const year = eurostatCofogData.period.to;
  const spending = (code: string) =>
    queryEurostatCofog({ geo: "IT", year, function: code }).observations[0].amountCents / 1e11;
  const debt = queryEurostatCofogGf01Detail(year).observations
    .filter((row) => row.function === "GF0107")
    .reduce((sum, row) => sum + row.amountCents / 1e11, 0);
  const [health, school] = [spending("GF07"), spending("GF09")];
  const secondsInYear = (Date.UTC(year + 1, 0) - Date.UTC(year, 0)) / 1000;
  const perSecond = Math.round((debt * 1e9) / secondsInYear).toLocaleString("it-IT", { useGrouping: "always" });
  const contracts = procurementComparisons[2025];

  return [
    {
      id: "debito-al-secondo",
      title: `Il debito pubblico ci costa ${perSecond} euro al secondo`,
      value: billions(debt),
      detail: "In un anno, quasi quanto spendiamo per l’istruzione.",
      source: `Eurostat, ${year}`,
      sourceHref: eurostatCofogMetadata.source.landingUrl,
      path: "/spese/servizi-generali",
      color: "red",
      visual: bars(["Costo del debito", billions(debt), debt], ["Istruzione", billions(school), school]),
    },
    STUDY_FACTS.capodanno,
    STUDY_FACTS.ottoPerMille,
    STUDY_FACTS.luminarie,
    STUDY_FACTS.studentati,
    STUDY_FACTS.camera,
    {
      id: "appalti-senza-gara",
      title: "Più della metà degli appalti si assegna senza gara",
      value: percent(contracts.byNumber),
      detail: `Sono gli affidamenti diretti da 40 mila euro in su: tanti contratti, ma solo il ${percent(contracts.byValue)} dei soldi.`,
      source: "ANAC, appalti 2025",
      sourceHref: contracts.sourceUrl,
      path: "/appalti",
      color: "red",
      visual: {
        kind: "bars",
        bars: [
          { label: "Sul numero di appalti", amount: percent(contracts.byNumber), width: Math.round(contracts.byNumber) },
          { label: "Sul totale dei soldi", amount: percent(contracts.byValue), width: Math.round(contracts.byValue) },
        ],
      },
    },
    STUDY_FACTS.natale,
    {
      id: "superbonus-sanita",
      title: "Il Superbonus costa quasi quanto un anno di sanità pubblica",
      value: billions(SUPERBONUS, 0),
      detail: "È il conto totale per lo Stato, fino a ottobre 2026.",
      source: `ENEA, ottobre 2026; Eurostat, ${year}`,
      sourceHref: "https://www.efficienzaenergetica.enea.it/images/Report_31_10_2026.pdf",
      path: "/studi/superbonus",
      color: "ochre",
      visual: bars(["Superbonus", billions(SUPERBONUS, 0), SUPERBONUS], [`Sanità ${year}`, billions(health, 0), health]),
    },
    STUDY_FACTS.nidi,
    STUDY_FACTS.consulenze,
    STUDY_FACTS.dissesti,
  ];
}
