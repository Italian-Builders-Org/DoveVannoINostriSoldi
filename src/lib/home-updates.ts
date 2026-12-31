/**
 * «Ultime novità» in home: gli ultimi tre studi o mappe pubblicati, dal più recente.
 *
 * Chi pubblica una pagina nuova aggiunge qui la sua voce in cima e toglie l'ultima.
 * I simulatori non entrano mai in questo elenco, e nemmeno le pagine che si aprono solo da
 * un'altra (NAV_INNER_PAGES), come la mappa dei pagamenti dei Comuni.
 * L'immagine, in public/home/novita/<id>.webp (1280×800), riprende un grafico della
 * pagina e non contiene testo. Uno studio sta qui o nella striscia HOME_STUDIES, mai in
 * entrambe: ci passa quando esce da questo elenco.
 * tests/home-updates.test.mjs controlla numero, ordine, indirizzi e immagini.
 */
export type HomeUpdate = Readonly<{
  id: string;
  /** Giorno di pubblicazione, AAAA-MM-GG. */
  date: string;
  href: string;
  kind: "Studio" | "Mappa" | "Classifica" | "Dati";
  title: string;
  summary: string;
}>;

export const HOME_UPDATES_MAX = 3;

export const HOME_UPDATES: readonly HomeUpdate[] = [
  {
    id: "sisma-2016-centro-italia",
    date: "2026-12-31",
    href: "/studi/sisma-2016-centro-italia",
    kind: "Studio",
    title: "Sisma 2016: fondi e ricostruzione nel Centro Italia",
    summary: "Contributi privati, opere pubbliche per fase, gare CIG e pagamenti in Marche, Umbria, Lazio e Abruzzo, con fonti Commissario e open data 2026.",
  },
  {
    id: "unione-europea",
    date: "2026-12-31",
    href: "/unione-europea",
    kind: "Dati",
    title: "Quanto diamo all'Europa e quanto riceviamo",
    summary: "Versamenti, fondi ricevuti e saldo dell'Italia dal 2000 al 2025, con il confronto fra tutti i Paesi dell'Unione.",
  },
  {
    id: "tribunali",
    date: "2026-12-29",
    href: "/tribunali",
    kind: "Dati",
    title: "Quanto tempo serve al tuo tribunale",
    summary: "Giorni per chiudere una causa, cause aperte e arretrato in 140 tribunali e 29 corti d'appello, dal 2019 a giugno 2026.",
  },
];
