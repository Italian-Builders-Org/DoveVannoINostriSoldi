/**
 * Gli studi mostrati nella striscia «Gli studi» della home, dal più recente.
 *
 * Ogni voce punta a uno studio dell'archivio /studi (tests/home-studies.test.mjs lo
 * controlla) e ha un'anteprima statica in public/home/studi/<id>.webp, catturata
 * dalla pagina dello studio con scripts/home/capture-study-previews.mjs: la home non
 * carica codice né dati degli studi. `preview` dice solo dove e cosa catturare.
 */
export type HomeStudy = Readonly<{
  id: string;
  href: string;
  kind: string;
  topic: string;
  title: string;
  preview: Readonly<{
    /** «live»: sito pubblico; «local»: server locale, per uno studio non ancora online. */
    source: "live" | "local";
    target: Readonly<{ kind: "element"; selector: string } | { kind: "key-figures"; count: number }>;
  }>;
}>;

export const HOME_STUDIES: readonly HomeStudy[] = [
  {
    id: "deficit-e-prestiti",
    href: "/studi/deficit-e-prestiti",
    kind: "Studio",
    topic: "Bilancio",
    title: "Il deficit e i prestiti delle banche",
    preview: { source: "live", target: { kind: "element", selector: "main figure" } },
  },
  {
    id: "spesa-informatica",
    href: "/studi/spesa-informatica",
    kind: "Studio",
    topic: "Digitale",
    title: "Quanto spende la PA in informatica",
    preview: { source: "live", target: { kind: "element", selector: "main figure" } },
  },
  {
    id: "leggi-di-bilancio",
    href: "/studi/leggi-di-bilancio",
    kind: "Studio",
    topic: "Bilancio",
    title: "Dieci leggi di bilancio a confronto",
    preview: { source: "live", target: { kind: "element", selector: "main figure" } },
  },
  {
    id: "comuni-consumo-suolo",
    href: "/comuni/consumo-suolo",
    kind: "Studio",
    topic: "Suolo",
    title: "Meno abitanti, più suolo consumato",
    preview: { source: "live", target: { kind: "element", selector: "main figure[class*='mapFigure'] svg" } },
  },
  {
    id: "appalti-senza-gara",
    href: "/appalti/senza-gara",
    kind: "Studio",
    topic: "Appalti",
    title: "Appalti senza gara: dove sono e chi li affida",
    preview: { source: "live", target: { kind: "element", selector: "main figure[class*='mapFigure'] svg" } },
  },
  {
    id: "manovra-2027-2029",
    href: "/studi/manovra-2027-2029",
    kind: "Studio",
    topic: "Legge di bilancio",
    title: "La manovra 2027-2029, tema per tema",
    preview: { source: "local", target: { kind: "element", selector: "main #debito [role='img']" } },
  },
  {
    id: "comuni-riscossione",
    href: "/comuni/riscossione",
    kind: "Studio",
    topic: "Entrate dei Comuni",
    title: "IMU, TARI e multe: quanto incassano i Comuni",
    preview: { source: "live", target: { kind: "element", selector: "main figure[class*='mapFigure'] svg" } },
  },
  {
    id: "societa-partecipate",
    href: "/studi/societa-partecipate",
    kind: "Studio",
    topic: "Società pubbliche",
    title: "Società pubbliche: chi compra consulenze, chi perde e chi ha più cause",
    preview: { source: "live", target: { kind: "element", selector: "main figure" } },
  },
  {
    id: "corte-dei-conti-bilanci-locali",
    href: "/studi/corte-dei-conti-bilanci-locali",
    kind: "Studio",
    topic: "Controlli sui bilanci",
    title: "Corte dei conti: quante volte ha chiesto correzioni ai bilanci locali",
    preview: { source: "live", target: { kind: "element", selector: "#serie figure" } },
  },
  {
    id: "comuni-dissesto",
    href: "/comuni/dissesto",
    kind: "Studio",
    topic: "Finanza dei Comuni",
    title: "484 Comuni in dissesto o riequilibrio: dove sono e cosa dicono i conti di cassa",
    preview: { source: "local", target: { kind: "element", selector: "main figure[class*='mapFigure'] svg" } },
  },
  {
    id: "capodanno-piazza",
    href: "/spese/capodanno-piazza",
    kind: "Classifica",
    topic: "Spesa dei Comuni",
    title: "Capodanno in piazza: quanto spendono i Comuni per abitante",
    preview: { source: "local", target: { kind: "element", selector: "main figure[class*='chart']" } },
  },
  {
    id: "luminarie-natale",
    href: "/spese/luminarie-natale",
    kind: "Classifica",
    topic: "Spesa dei Comuni",
    title: "Luminarie di Natale 2025: quali Comuni spendono di più",
    preview: { source: "live", target: { kind: "element", selector: "main figure" } },
  },
  {
    id: "presenze-camera",
    href: "/studi/presenze-camera",
    kind: "Paper",
    topic: "Parlamento",
    title: "Presenze al voto alla Camera, deputato per deputato",
    preview: { source: "live", target: { kind: "element", selector: "main figure:has(svg.recharts-surface)" } },
  },
  {
    id: "mese-2026-08",
    href: "/studi/2026-08",
    kind: "Edizione mensile",
    topic: "Il mese dei soldi pubblici",
    title: "Agosto 2026: imprese e territori, cosa sta cambiando",
    preview: { source: "live", target: { kind: "element", selector: "main figure:has(svg.recharts-surface)" } },
  },
  {
    id: "exit-tax",
    href: "/studi/exit-tax",
    kind: "Studio",
    topic: "Fisco e residenza",
    title: "Exit tax: quanto vale tassare chi porta la residenza all'estero",
    preview: { source: "live", target: { kind: "key-figures", count: 2 } },
  },
  {
    id: "patrimoniale",
    href: "/studi/patrimoniale",
    kind: "Studio",
    topic: "Fisco e ricchezza",
    title: "Patrimoniale: quanto potrebbe rendere e chi la pagherebbe",
    preview: { source: "live", target: { kind: "key-figures", count: 2 } },
  },
  {
    id: "otto-e-due-per-mille",
    href: "/studi/otto-e-due-per-mille",
    kind: "Studio",
    topic: "Fisco e destinazioni IRPEF",
    title: "8 e 2 per mille: dove vanno le scelte sulla dichiarazione",
    preview: { source: "live", target: { kind: "key-figures", count: 2 } },
  },
  {
    id: "ex-ilva",
    href: "/studi/ex-ilva",
    kind: "Studio",
    topic: "Imprese e partecipazioni pubbliche",
    title: "Quanti soldi pubblici sono andati all'ex Ilva di Taranto",
    preview: { source: "live", target: { kind: "key-figures", count: 2 } },
  },
  {
    id: "costo-magistratura",
    href: "/studi/costo-magistratura",
    kind: "Studio",
    topic: "Giustizia",
    title: "Quanto costa la magistratura: magistrati, stipendi e spesa",
    preview: { source: "live", target: { kind: "key-figures", count: 2 } },
  },
  {
    id: "leggi-alla-prova",
    href: "/studi/leggi-alla-prova",
    kind: "Studio",
    topic: "Leggi e conti pubblici",
    title: "Le leggi alla prova dei numeri",
    preview: { source: "live", target: { kind: "key-figures", count: 2 } },
  },
  {
    id: "dvns-law",
    href: "/dvns-law",
    kind: "Studio",
    topic: "Esperimento",
    title: "DVNS Law: errori e storia delle leggi italiane",
    preview: { source: "live", target: { kind: "element", selector: "main figure" } },
  },
  {
    id: "studentati-pnrr",
    href: "/pnrr/studentati",
    kind: "Studio",
    topic: "PNRR e università",
    title: "Studentati PNRR: 63 mila posti, ma dove e per chi?",
    preview: { source: "live", target: { kind: "key-figures", count: 2 } },
  },
  {
    id: "dai-fondi-ai-posti",
    href: "/studi/dai-fondi-ai-posti",
    kind: "Paper",
    topic: "Asili nido e PNRR",
    title: "Dai fondi ai posti: gli asili nido del PNRR",
    preview: { source: "live", target: { kind: "element", selector: "main figure" } },
  },
  {
    id: "bilancio-stato-2025",
    href: "/studi/bilancio-stato-2025",
    kind: "Analisi",
    topic: "Bilancio dello Stato",
    title: "Dove si inceppano i soldi pubblici",
    preview: { source: "live", target: { kind: "element", selector: "main figure:has(svg[aria-label^='Entrate tributarie'])" } },
  },
  {
    id: "famiglie",
    href: "/spese/famiglie",
    kind: "Pagina",
    topic: "Protezione sociale",
    title: "Famiglie e figli: quanto spende l'Italia",
    preview: { source: "live", target: { kind: "element", selector: "main figure" } },
  },
];
