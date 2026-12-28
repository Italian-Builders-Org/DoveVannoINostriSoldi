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
    id: "ritardi-treni",
    date: "2026-12-28",
    href: "/mappe/ritardi-treni",
    kind: "Mappa",
    title: "I ritardi dei treni, stazione per stazione",
    summary: "Arrivi in ritardo, minuti persi e fermate soppresse in 2.250 stazioni, mese per mese dal 2020 a luglio 2026.",
  },
  {
    id: "spesa-informatica",
    date: "2026-12-28",
    href: "/studi/spesa-informatica",
    kind: "Studio",
    title: "Quanto spende la PA in informatica",
    summary: "Regioni, sanità, Comuni e università pagano il doppio del 2019. Da chi comprano e quanto si subappalta.",
  },
  {
    id: "leggi-di-bilancio",
    date: "2026-12-27",
    href: "/studi/leggi-di-bilancio",
    kind: "Studio",
    title: "Dieci leggi di bilancio a confronto",
    summary: "Quasi un comma su cinque richiama una manovra precedente. Quali commi cambiano, prorogano o rifinanziano.",
  },
];
