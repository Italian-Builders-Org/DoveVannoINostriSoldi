const nf = (digits: number) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const [N0, N1, N2] = [nf(0), nf(1), nf(2)];

export const numero = (n: number) => N0.format(n);
export const uno = (n: number) => N1.format(n);
export const euro = (cents: number) => `${N2.format(cents / 100)} €`;
export const miliardi = (cents: number) => `${N1.format(cents / 1e11)} miliardi`;
export const pct = (part: number, total: number) => `${N1.format(total ? (100 * part) / total : 0)}%`;
/** Short amount with its unit in words. */
export function importo(cents: number): string {
  if (cents >= 1e11) return `${N1.format(cents / 1e11)} miliardi`;
  if (cents >= 1e10) return `${N0.format(cents / 1e8)} milioni`;
  if (cents >= 1e8) return `${N1.format(cents / 1e8)} milioni`;
  if (cents >= 1e5) return `${N0.format(cents / 1e5)} mila €`;
  return `${N0.format(cents / 100)} €`;
}
export const semplice = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
