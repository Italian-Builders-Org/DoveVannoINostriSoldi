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
    id: "comuni-consumo-suolo",
    date: "2026-12-25",
    href: "/comuni/consumo-suolo",
    kind: "Studio",
    title: "Meno abitanti, più suolo consumato",
    summary: "Succede in due Comuni su tre. Il confronto con la popolazione e i permessi di costruire.",
  },
  {
    id: "appalti-senza-gara",
    date: "2026-12-25",
    href: "/appalti/senza-gara",
    kind: "Studio",
    title: "Appalti senza gara: dove sono e chi li affida",
    summary: "Nel 2025 sono 72 su 100 sopra i 40.000 euro. Il confronto tra Regioni, province ed enti.",
  },
  {
    id: "radar-anomalie",
    date: "2026-12-24",
    href: "/controlli/radar-anomalie",
    kind: "Dati",
    title: "Da quasi zero a milioni, e poi di nuovo quasi zero",
    summary: "714 imprese con molti contratti pubblici in uno o due anni e quasi niente prima e dopo.",
  },
];
