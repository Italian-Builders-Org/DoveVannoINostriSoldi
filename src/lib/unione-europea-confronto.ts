import type { SeriePaese } from "./unione-europea-contract";

/** How the map and the ranking read the balance of a State. Pure: the browser and the tests use the same rules. */
export type Misura = "milioni" | "abitante" | "reddito";
export type Scelta = Readonly<{ indice: number; misura: Misura; ngeu: boolean }>;

/** Belgium and Luxembourg host the offices of the Union: their salaries and rents count as money received. */
export const SEDI = ["BE", "LU"] as const;
export const ospitaUffici = (id: string) => (SEDI as readonly string[]).includes(id);

/** Balance in millions: received minus paid, with or without the Next Generation EU grants. */
export function saldo(p: SeriePaese, { indice, ngeu }: Pick<Scelta, "indice" | "ngeu">): number | null {
  const [v, r] = [p.versato[indice], p.ricevuto[indice]];
  return v === null || r === null ? null : r - v + (ngeu ? p.ngeu[indice] ?? 0 : 0);
}

export function valore(p: SeriePaese, scelta: Scelta): number | null {
  const n = saldo(p, scelta);
  if (n === null || scelta.misura === "milioni") return n;
  const base = scelta.misura === "abitante" ? p.abitanti[scelta.indice]! / 1e6 : p.reddito[scelta.indice]! / 100;
  return n / base;
}

/** Same steps on both sides of zero, so that a colour means the same distance from balance. */
export const SOGLIE: Readonly<Record<Misura, readonly [number, number]>> = { milioni: [1000, 5000], abitante: [100, 300], reddito: [0.25, 1] };

/** -3 pays much more than it receives, 3 receives much more, null out of the Union. */
export function classe(n: number | null, misura: Misura): number | null {
  if (n === null) return null;
  const grado = 1 + SOGLIE[misura].filter((soglia) => Math.abs(n) >= soglia).length;
  return n < 0 ? -grado : grado;
}

export type RigaPaese = Readonly<{ p: SeriePaese; valore: number }>;
/** From the State that pays most to the one that receives most. */
export function classifica(serie: readonly SeriePaese[], scelta: Scelta): readonly RigaPaese[] {
  return serie.flatMap((p) => { const n = valore(p, scelta); return n === null ? [] : [{ p, valore: n }]; }).sort((a, b) => a.valore - b.valore || a.p.nome.localeCompare(b.p.nome, "it"));
}

/** The scale follows the States without offices: the others can go beyond it and their bar is cut. */
export function massimo(righe: readonly RigaPaese[]): number {
  return Math.max(...righe.filter((r) => !ospitaUffici(r.p.id)).map((r) => Math.abs(r.valore)), 0) || 1;
}
