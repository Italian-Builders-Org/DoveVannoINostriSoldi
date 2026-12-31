import { numero, uno } from "@/components/dossier/formato";

/** Amounts of the page start as millions of euro. */
export function somma(milioni: number): string {
  const n = Math.abs(milioni), segno = milioni < 0 ? "−" : "";
  if (n < 999.5) return `${segno}${numero(n)} milioni`;
  const miliardi = uno(n / 1000).replace(/,0$/u, "");
  return `${segno}${miliardi} ${miliardi === "1" ? "miliardo" : "miliardi"}`;
}
export const inMiliardi = (milioni: number) => uno(milioni / 1000);
/** Balance with its sign always written. */
export const conSegno = (testo: string, n: number) => (n > 0 ? `+${testo}` : testo);
export const saldoScritto = (milioni: number) => conSegno(somma(milioni), milioni);
