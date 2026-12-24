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
    date: "2026-12-24",
    href: "/comuni/riscossione",
    kind: "Studio",
    title: "IMU, TARI e multe: quanto incassano i Comuni",
    summary: "La quota incassata entro l'anno, Regione per Regione e Comune per Comune.",
  },
  {
    date: "2026-12-24",
    href: "/simulatori/come-si-potevano-spendere",
    kind: "Simulatore",
    title: "Come si potevano spendere",
    summary: "Scrivi una cifra e guarda a quante scuole, autobus o stipendi pubblici corrisponde.",
  },
  {
    date: "2026-12-23",
    href: "/simulatori/superbollo",
    kind: "Simulatore",
    title: "Superbollo auto",
    summary: "Quanto paga la tua auto e quanto costerebbe abolirlo.",
  },
];
