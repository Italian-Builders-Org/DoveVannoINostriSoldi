/**
 * «Ultime novità» in home: le ultime tre pagine o analisi pubblicate, dalla più recente.
 *
 * Chi pubblica una pagina nuova aggiunge qui la sua voce in cima e toglie l'ultima.
 * tests/home-updates.test.mjs controlla numero, ordine e indirizzi.
 */
export type HomeUpdate = Readonly<{
  /** Giorno di pubblicazione, AAAA-MM-GG. */
  date: string;
  href: string;
  kind: "Studio" | "Mappa" | "Simulatore" | "Classifica" | "Dati";
  title: string;
  summary: string;
}>;

export const HOME_UPDATES_MAX = 3;

export const HOME_UPDATES: readonly HomeUpdate[] = [
  {
    date: "2026-12-23",
    href: "/manovra/2027",
    kind: "Dati",
    title: "Manovra 2027: dove vanno i soldi",
    summary: "Spesa, entrate, bonus, tagli e voci insolite della legge di bilancio, in una pagina sola.",
  },
  {
    date: "2026-12-23",
    href: "/manovra/2027/contributi",
    kind: "Mappa",
    title: "Feste, chiese e strade: la mappa dei contributi",
    summary: "I 798 contributi indicati dai deputati nella manovra 2027, Comune per Comune.",
  },
  {
    date: "2026-12-23",
    href: "/studi/manovra-2027-2029",
    kind: "Studio",
    title: "La manovra 2027-2029, tema per tema",
    summary: "Sanità, pensioni, scuola, difesa e Comuni: quanto vale ogni tema fino al 2029.",
  },
];
