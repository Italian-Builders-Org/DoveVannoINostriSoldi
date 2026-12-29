import type { Materia, RigaUfficio } from "@/lib/tribunali-contract";

/** Choices, classes and order of the map and of the list. Pure: shared by the browser and the tests. */
export type Anno = "2025" | "2026-S1";
export type Lettura = "giorni" | "cambio";
export type Scelta = Readonly<{ tipo: "tribunale" | "appello"; materia: Materia; anno: Anno; lettura: Lettura }>;
export const SCELTA_INIZIALE: Scelta = { tipo: "tribunale", materia: "civile", anno: "2025", lettura: "giorni" };

const COLONNA: Record<Anno, 1 | 2> = { 2025: 1, "2026-S1": 2 };
export const giorni = (u: RigaUfficio, s: Scelta): number | null => u[s.materia].giorni[COLONNA[s.anno]];
export const aperti = (u: RigaUfficio, s: Scelta): number => u[s.materia].aperti[COLONNA[s.anno]];
/** Change on 2019 in percent; null when one of the two years has no days. */
export function cambio(u: RigaUfficio, s: Scelta): number | null {
  const [prima] = u[s.materia].giorni, ora = giorni(u, s);
  return prima && ora !== null ? 100 * (ora / prima - 1) : null;
}
export const valore = (u: RigaUfficio, s: Scelta) => (s.lettura === "giorni" ? giorni(u, s) : cambio(u, s));

/** Lower bounds of the classes. The days have one scale for every choice: colours can be compared when the choice changes. */
export const CLASSI_GIORNI = [0, 250, 350, 500, 750] as const;
export const CLASSI_CAMBIO = [-Infinity, -40, -10, 10, 40] as const;
export function classe(value: number | null, lettura: Lettura): 0 | 1 | 2 | 3 | 4 | 5 {
  if (value === null) return 0;
  const limits: readonly number[] = lettura === "giorni" ? CLASSI_GIORNI : CLASSI_CAMBIO;
  return (limits.findLastIndex((from) => value >= from) + 1) as 1 | 2 | 3 | 4 | 5;
}

export type Colonna = "nome" | "giorni" | "cambio" | "aperti";
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").toLowerCase().trim();
/** Every word at the start of a word of the office or of its district. A name that starts with the text comes first. */
export function cerca(rows: readonly RigaUfficio[], testo: string): RigaUfficio[] {
  const parole = plain(testo).split(" ").filter(Boolean);
  if (parole.length === 0) return [...rows];
  const inizia = (u: RigaUfficio) => Number(!plain(u.nome).startsWith(plain(testo)));
  return rows.filter((u) => parole.every((p) => ` ${plain(`${u.nome} ${u.distretto}`)}`.includes(` ${p}`))).sort((a, b) => inizia(a) - inizia(b));
}
/** Offices without a figure stay at the end in both directions. */
export function ordina(rows: readonly RigaUfficio[], s: Scelta, colonna: Colonna, crescente: boolean): RigaUfficio[] {
  const read = (u: RigaUfficio) => ({ nome: 0, giorni: giorni(u, s), cambio: cambio(u, s), aperti: aperti(u, s) })[colonna];
  const sign = crescente ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (colonna === "nome") return sign * a.nome.localeCompare(b.nome, "it");
    const [x, y] = [read(a), read(b)];
    if (x === null || y === null) return x === y ? a.nome.localeCompare(b.nome, "it") : x === null ? 1 : -1;
    return sign * (x - y) || a.nome.localeCompare(b.nome, "it");
  });
}
/** Position from the fewest days, and how many offices have a figure. */
export function posto(rows: readonly RigaUfficio[], u: RigaUfficio, s: Scelta): readonly [number, number] | null {
  const own = giorni(u, s), all = rows.filter((r) => r.tipo === u.tipo).map((r) => giorni(r, s)).filter((g): g is number => g !== null);
  return own === null ? null : [all.filter((g) => g < own).length + 1, all.length];
}
