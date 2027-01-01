import type { RigaElenco } from "@/lib/comuni-consumo-suolo-contract";

/** Search, filters and order of the public list of Comuni. Pure: shared by the browser and the tests. */

export type Colonna = "nome" | "abitanti" | "variazione" | "suolo" | "ettari" | "permessi";
export type Ordine = { colonna: Colonna; crescente: boolean };
export type Filtri = { cerca: string; regione: string; gruppo: string };
export const FILTRI_VUOTI: Filtri = { cerca: "", regione: "", gruppo: "" };

const INDEX: Record<Colonna, 1 | 3 | 4 | 5 | 6 | 7> = { nome: 1, abitanti: 3, variazione: 4, suolo: 5, ettari: 6, permessi: 7 };
export const valore = (row: RigaElenco, colonna: Colonna): string | number | null => row[INDEX[colonna]];

const normalizza = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").toLowerCase().trim();

export function filtraElenco(rows: readonly RigaElenco[], filtri: Filtri): RigaElenco[] {
  const cerca = normalizza(filtri.cerca);
  return rows.filter((row) => (!filtri.regione || row[2] === filtri.regione) && (!filtri.gruppo || row[8] === filtri.gruppo)
    && (!cerca || normalizza(row[1]).includes(cerca)));
}

/** Missing values stay at the end in both directions. */
export function ordinaElenco(rows: readonly RigaElenco[], { colonna, crescente }: Ordine): RigaElenco[] {
  const sign = crescente ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = valore(a, colonna);
    const y = valore(b, colonna);
    if (x === null || y === null) return x === y ? b[3] - a[3] : x === null ? 1 : -1;
    return (typeof x === "string" ? x.localeCompare(String(y), "it") : x - Number(y)) * sign || b[3] - a[3];
  });
}
