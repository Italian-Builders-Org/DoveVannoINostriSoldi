/** The analysis pages of the 2027 budget law, in the order of the overview `/manovra/2027`. */
export type PaginaManovra = Readonly<{ href: string; titolo: string; breve: string; sommario: string }>;

export const MANOVRA_2027_PATH = "/manovra/2027";
export const MANOVRA_2027_PAGINE: readonly PaginaManovra[] = [
  { href: "/manovra/2027/spesa", breve: "Spesa", titolo: "Come si divide la spesa", sommario: "Su 100 euro, a chi vanno, e le 34 missioni voce per voce" },
  { href: "/manovra/2027/cosa-cambia", breve: "Cosa cambia", titolo: "Dove si mette di più, dove di meno", sommario: "Il 2027 a confronto con il 2026 e con il testo del Governo" },
  { href: "/manovra/2027/entrate", breve: "Entrate", titolo: "Da dove arrivano i soldi", sommario: "Imposta per imposta, con chi paga di più e chi di meno" },
  { href: "/manovra/2027/previsioni", breve: "Previsioni", titolo: "Che cosa si prevede fino al 2029", sommario: "Crescita, deficit, debito, pensioni, sanità e interessi" },
  { href: "/manovra/2027/bonus", breve: "Bonus", titolo: "Bonus e aiuti", sommario: "Chi li può avere, quanto valgono e quanto costano" },
  { href: "/manovra/2027/finanziamenti", breve: "Finanziamenti", titolo: "I soldi assegnati per nome", sommario: "Enti, città ed eventi scritti nella legge, e il fondo dei deputati" },
  { href: "/manovra/2027/contributi", breve: "Mappa dei contributi", titolo: "La mappa dei contributi", sommario: "798 contributi, Comune per Comune: feste, chiese, sport, strade" },
  { href: "/manovra/2027/editoria", breve: "Editoria", titolo: "Editoria, TV e Rai", sommario: "Giornali, emittenti locali e Rai, dal 2022 al 2027" },
  { href: "/manovra/2027/voci-insolite", breve: "Voci insolite", titolo: "Le voci più insolite", sommario: "Le spese che sorprendono, con il comma per controllare" },
  { href: "/studi/manovra-2027-2029", breve: "Studio per tema", titolo: "Tema per tema: lo studio", sommario: "Sanità, pensioni, scuola, difesa, investimenti, debito, territori" },
  { href: "/parlamento/emendamenti", breve: "Emendamenti", titolo: "Gli emendamenti", sommario: "Chi ha chiesto di cambiare la manovra in Commissione, e che cosa" },
  { href: "/manovra/2027/testo-governo", breve: "Testo del Governo", titolo: "Il testo del Governo di ottobre", sommario: "Il disegno di legge prima delle modifiche della Camera" },
];
