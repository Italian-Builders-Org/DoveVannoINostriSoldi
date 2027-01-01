import "server-only";

import {
  eurostatCofogData,
  queryEurostatCofog,
} from "@/lib/eurostat-cofog-snapshot";
import type { ShareFactCardInput, ShareFactVisual } from "@/lib/share-fact-card";

/** Una card «Lo sapevi che…» della home: gli stessi campi e lo stesso disegno finiscono nell'immagine da condividere. */
export type HomeFact = Readonly<
  Required<Omit<ShareFactCardInput, "detail" | "source">> & {
    id: string;
    sourceHref: string;
    source: string;
    detail?: string;
  }
>;

const billions = (value: number, digits = 1) =>
  `${value.toLocaleString("it-IT", { maximumFractionDigits: digits, useGrouping: true })} mld €`;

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
  unioneUe: {
    id: "italia-unione-europea",
    title: "L'Italia e l'Unione europea",
    value: "362,4 mld €",
    detail: "Senza i fondi di Next Generation EU.",
    source: "Commissione europea, 2000-2025",
    sourceHref: "https://commission.europa.eu/strategy-and-policy/eu-budget/long-term-eu-budget/2021-2027/spending-and-revenue_en",
    path: "/unione-europea",
    color: "blue",
    visual: bars(["Versato", "362,4 mld €", 362_428], ["Ricevuto", "292,5 mld €", 292_500]),
  },
  sismaOpere: {
    id: "sisma-2016-opere-pubbliche",
    title: "Sisma del 2016: opere pubbliche",
    value: "684 su 3.667",
    source: "Commissario straordinario, aprile 2026",
    sourceHref: "https://sisma2016.gov.it/wp-content/uploads/2026/06/INVITALIA_IMPAGINATO_290626.pdf",
    path: "/studi/sisma-2016-centro-italia",
    color: "red",
    visual: bars(["Concluse", "684", 684], ["Programmate", "3.667", 3_667]),
  },
  contributiAci: {
    id: "contributi-stato-aci",
    title: "Contributi dello Stato all'ACI",
    value: "30 mln €",
    source: "Gazzetta Ufficiale, legge 242/2026",
    sourceHref: "https://www.gazzettaufficiale.it/eli/id/2026/12/30/26G00262/sg",
    path: "/manovra/2027/voci-insolite",
    color: "violet",
    visual: bars(["Dal 2029, ogni anno", "30 mln €", 30], ["2027 e 2028, ogni anno", "10 mln €", 10]),
  },
  bolloSanita: {
    id: "bollo-auto-sanita-2027",
    title: "Bollo auto e sanità nel 2027",
    value: "2,29 mld €",
    source: "Gazzetta Ufficiale, legge 242/2026",
    sourceHref: "https://www.gazzettaufficiale.it/eli/id/2026/12/30/26G00262/sg",
    path: "/manovra/2027/entrate",
    color: "teal",
    visual: bars(["Più fondi alla sanità", "2,87 mld €", 2_865], ["Bollo auto alle Regioni", "2,29 mld €", 2_293.5]),
  },
  suolo: {
    id: "comuni-consumo-suolo",
    title: "Due Comuni su tre perdono abitanti ma consumano altro suolo",
    value: "5.248 su 7.887",
    detail: "Dal 2015 al 2023 hanno coperto altri 32.846 ettari di terreno.",
    source: "ISPRA e ISTAT, 2015-2023",
    sourceHref: "https://www.istat.it/statistica-sperimentale/aggiornamento-degli-indicatori-del-sistema-informativo-a-misura-di-comune/",
    path: "/comuni/consumo-suolo",
    color: "red",
    visual: { kind: "dots", on: 2, of: 3 },
  },
  appalti: {
    id: "appalti-senza-gara",
    title: "Sopra i 40.000 euro, 72 appalti su 100 sono senza un bando",
    value: "72,0%",
    detail: "Sono contratti più piccoli: valgono il 21,4% dei soldi, senza contare quelli da 100 milioni in su.",
    source: "ANAC, appalti 2025",
    sourceHref: "https://dati.anticorruzione.it/opendata/dataset/cig-2025",
    path: "/appalti/senza-gara",
    color: "red",
    // Two shares of the same whole: the bars are the percentages, not scaled to the longest.
    visual: {
      kind: "bars",
      bars: [
        { label: "Sul numero di appalti", amount: "72,0%", width: 72 },
        { label: "Sul totale dei soldi", amount: "21,4%", width: 21 },
      ],
    },
  },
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
  const health = spending("GF07");

  return [
    STUDY_FACTS.unioneUe,
    STUDY_FACTS.sismaOpere,
    STUDY_FACTS.contributiAci,
    STUDY_FACTS.bolloSanita,
    STUDY_FACTS.suolo,
    STUDY_FACTS.capodanno,
    STUDY_FACTS.ottoPerMille,
    STUDY_FACTS.luminarie,
    STUDY_FACTS.studentati,
    STUDY_FACTS.camera,
    STUDY_FACTS.appalti,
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
