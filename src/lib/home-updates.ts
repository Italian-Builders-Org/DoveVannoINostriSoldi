/**
 * «Ultime novità» in home: gli ultimi tre studi o mappe pubblicati, dal più recente.
 *
 * Chi pubblica una pagina nuova aggiunge qui la sua voce in cima e toglie l'ultima.
 * I simulatori non entrano mai in questo elenco.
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
    id: "comuni-riscossione",
    date: "2026-12-24",
    href: "/comuni/riscossione",
    kind: "Studio",
    title: "IMU, TARI e multe: quanto incassano i Comuni",
    summary: "La quota incassata entro l'anno, Regione per Regione e Comune per Comune.",
  },
  {
    id: "mappa-pagamenti",
    date: "2026-12-22",
    href: "/comuni/pagamenti",
    kind: "Mappa",
    title: "Da chi arrivano e a chi vanno i soldi dei Comuni",
    summary: "Stato, Regioni, Unione europea e fornitori, mese per mese dal 2024.",
  },
  {
    id: "societa-partecipate",
    date: "2026-12-22",
    href: "/studi/societa-partecipate",
    kind: "Studio",
    title: "Società pubbliche: consulenze, perdite e cause",
    summary: "Chi compra consulenze, chi perde da anni e chi ha più cause e crediti incerti.",
  },
];
