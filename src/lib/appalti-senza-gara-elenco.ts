import type { Stazione } from "@/lib/appalti-senza-gara-contract";

/** Search, filters and order of the public list of contracting stations. Pure: shared by the browser and the tests. */

export type Colonna = "nome" | "senzaBando" | "diretti" | "quotaDiretti" | "procedure" | "euro" | "sopraSoglia";
export type Ordine = { colonna: Colonna; crescente: boolean };
export type Filtri = { cerca: string; provincia: string; tipo: string };
export const FILTRI_VUOTI: Filtri = { cerca: "", provincia: "", tipo: "" };

export function normalizza(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").toLowerCase().trim();
}

/** Null under the minimum number of procedures: a share on a handful of contracts says nothing. */
export function quotaStazione(row: Stazione, minimo: number, tipo: "diretti" | "senzaBando"): number | null {
  const [, , , diretti, negoziate, procedure] = row;
  return procedure < minimo ? null : ((tipo === "diretti" ? diretti : diretti + negoziate) / procedure) * 100;
}

export function valore(row: Stazione, colonna: Colonna, minimo: number): string | number | null {
  switch (colonna) {
    case "nome": return row[0];
    case "senzaBando": return quotaStazione(row, minimo, "senzaBando");
    case "quotaDiretti": return quotaStazione(row, minimo, "diretti");
    case "diretti": return row[3];
    case "procedure": return row[5];
    case "euro": return row[6];
    case "sopraSoglia": return row[7];
  }
}

export function filtraStazioni(rows: readonly Stazione[], filtri: Filtri): Stazione[] {
  const words = normalizza(filtri.cerca).split(" ").filter(Boolean);
  return rows.filter((row) => {
    if (filtri.provincia && String(row[2]) !== filtri.provincia) return false;
    if (filtri.tipo && row[1] !== filtri.tipo) return false;
    if (words.length === 0) return true;
    const name = normalizza(row[0]);
    return words.every((word) => name.includes(word));
  });
}

/** Missing shares stay at the end in both directions. */
export function ordinaStazioni(rows: readonly Stazione[], { colonna, crescente }: Ordine, minimo: number): Stazione[] {
  const sign = crescente ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = valore(a, colonna, minimo);
    const y = valore(b, colonna, minimo);
    if (x === null || y === null) return x === y ? b[5] - a[5] : x === null ? 1 : -1;
    return (typeof x === "string" ? x.localeCompare(String(y), "it") : x - Number(y)) * sign || b[5] - a[5];
  });
}
