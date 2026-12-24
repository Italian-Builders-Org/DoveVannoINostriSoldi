import { STATI, type RigaElenco } from "@/lib/comuni-riscossione-contract";
import { REGION_NAME_BY_ISTAT_CODE } from "@/lib/italy-regions";

/** Search, filters and order of the public list. Pure: shared by the page, the browser and the tests. */

export const FASCE = [
  { id: "0", label: "Meno di 1.000", min: 0 },
  { id: "1", label: "1.000-4.999", min: 1_000 },
  { id: "2", label: "5.000-19.999", min: 5_000 },
  { id: "3", label: "20.000-49.999", min: 20_000 },
  { id: "4", label: "50.000-99.999", min: 50_000 },
  { id: "5", label: "100.000 e oltre", min: 100_000 },
] as const;

export const COLONNE = { name: 1, population: 3, imu: 6, tari: 7, multe: 8, totale: 9, mancano: 10 } as const;
export type Colonna = keyof typeof COLONNE;
export type Ordine = { colonna: Colonna; crescente: boolean };
export type Filtri = { cerca: string; regione: string; fascia: string; stato: string };

export const FILTRI_VUOTI: Filtri = { cerca: "", regione: "", fascia: "", stato: "" };

export function nomeRegione(code: string): string {
  return (REGION_NAME_BY_ISTAT_CODE as Record<string, string>)[code]?.split("/")[0] ?? code;
}

export function normalizza(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’'`\-\s]+/gu, " ").toLowerCase().trim();
}

export function fasciaDi(population: number): string {
  return FASCE.findLast((fascia) => population >= fascia.min)?.id ?? "0";
}

export function filtraElenco(rows: RigaElenco[], filtri: Filtri): RigaElenco[] {
  const cerca = normalizza(filtri.cerca);
  return rows.filter((row) =>
    (!cerca || normalizza(row[1]).includes(cerca) || row[0].startsWith(cerca))
    && (!filtri.regione || row[2] === filtri.regione)
    && (!filtri.fascia || fasciaDi(row[3]) === filtri.fascia)
    && (!filtri.stato || STATI[row[4]] === filtri.stato));
}

/** Missing values stay at the end in both directions: they are not the lowest rate. */
export function ordinaElenco(rows: RigaElenco[], { colonna, crescente }: Ordine): RigaElenco[] {
  const index = COLONNE[colonna];
  const sign = crescente ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = a[index];
    const y = b[index];
    if (x === null || y === null) return x === y ? b[3] - a[3] : x === null ? 1 : -1;
    const order = typeof x === "string" ? x.localeCompare(String(y), "it") : x - Number(y);
    return order * sign || b[3] - a[3];
  });
}
