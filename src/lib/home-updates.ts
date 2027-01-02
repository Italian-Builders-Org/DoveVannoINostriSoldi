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
    id: "comuni-anagrafe",
    date: "2027-01-02",
    href: "/comuni/anagrafe",
    kind: "Dati",
    title: "Quanto spende il tuo Comune per l'anagrafe",
    summary: "Stipendi e spesa per abitante per anagrafe, stato civile ed elezioni dal 2021 al 2025, tra Comuni di dimensione simile.",
  },
  {
    id: "debito-enti-territoriali",
    date: "2027-01-01",
    href: "/debito/enti-territoriali",
    kind: "Dati",
    title: "Quanto paga per il debito la tua Regione",
    summary: "Interessi pagati e prestiti rimborsati da ogni Regione, Provincia e Città metropolitana, ente per ente, dal 2024.",
  },
  {
    id: "deficit-e-prestiti",
    date: "2027-01-01",
    href: "/studi/deficit-e-prestiti",
    kind: "Studio",
    title: "Il deficit e i prestiti delle banche",
    summary: "Il deficit dell'Italia accanto ai prestiti arrivati a famiglie e imprese, tolti i rimborsi, anno per anno dal 2004 al 2025.",
  },
];
