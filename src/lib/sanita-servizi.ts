import type { Serie } from "./sanita";

/** Cases and rate adjusted for how ill the patients were. Null: too few cases for the source to compute it. 0: not in the source. */
export type Esito = readonly [casi: number, valore: number] | null | 0;
export type Ospedale = Readonly<{ id: string; nome: string; comune: string | null; regione: string; v: readonly Esito[] }>;
export type IndicatoreCura = Readonly<{
  id: string; codice: number; nome: string; ufficiale: string; unita: string; verso: "alto" | "basso"; casi: number;
  italia: Serie; regioni?: Readonly<Record<string, Serie>>;
}>;
export type SanitaServizi = Readonly<{
  aggiornato: string;
  fonti: readonly Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string }>[];
  anni: Serie;
  indicatori: readonly IndicatoreCura[];
  ospedali: readonly Ospedale[];
  dipendenze: Readonly<{ totale: Serie; nuovi: Serie; servizi: Serie; sostanze: Readonly<Record<string, Serie>>; regioni: Readonly<Record<string, Serie>> }>;
}>;

const tasso = (v: number) => Number.isFinite(v) && v >= 0 && v <= 100;

/** Refuses a snapshot with missing territories, impossible rates or totals that do not add up. */
export function parseSanitaServizi(value: unknown): SanitaServizi {
  const d = value as SanitaServizi;
  const esigi = (ok: boolean, che: string) => { if (!ok) throw new Error(`Servizi sanitari: ${che}`); };
  esigi(Array.isArray(d?.anni) && d.anni.length === 6 && d.anni.every((y, i) => y === d.anni[0] + i), "anni incompleti");
  for (const i of d.indicatori) {
    esigi(i.italia.length === d.anni.length && i.italia.every(tasso), `${i.id}: serie nazionale`);
    if (i.regioni) esigi(Object.keys(i.regioni).length === 21 && Object.values(i.regioni).every((s) => s.length === d.anni.length && s.every(tasso)), `${i.id}: Regioni incomplete`);
  }
  esigi(new Set(d.ospedali.map((o) => o.id)).size === d.ospedali.length, "ospedali ripetuti");
  for (const o of d.ospedali) esigi(o.v.length === d.indicatori.length && o.v.every((v) => !v || (v[0] > 0 && tasso(v[1]))), `ospedale ${o.id}`);
  const { totale, regioni, sostanze } = d.dipendenze;
  esigi(Object.keys(regioni).length === 21, "dipendenze: Regioni incomplete");
  totale.forEach((n, i) => {
    for (const voci of [regioni, sostanze]) esigi(Object.values(voci).reduce((t, s) => t + s[i], 0) === n, `dipendenze ${d.anni[i]}: le voci non sommano al totale`);
  });
  return d;
}

const ACCENTI: Readonly<Record<string, string>> = { a: "à", e: "é", i: "ì", o: "ò", u: "ù" };
/** The source writes every word with a capital and accents as apostrophes: only the spelling changes. */
export const nomeOspedale = (nome: string) => nome
  .replace(/(?<=\p{L}{2})([aeiou])'(?=\s|$)/gu, (_, v: string) => ACCENTI[v])
  .replace(/Cirié/u, "Ciriè")
  .replace(/(?<=\S\s)(Di|Del|Dei|Degli|Della|Delle|Dello|Da|E|Sul|Nel|Per|Of|De)(?=\s)/gu, (p) => p.toLowerCase())
  .replace(/(?<=\S\s)(Dell|D|L)'\s?(?=\p{L})/gu, (p) => p.toLowerCase().trimEnd())
  .replace(/(')(\p{Ll})/gu, (_, a: string, l: string) => a + l.toUpperCase())
  .replace(/Sant' (?=\p{L})/gu, "Sant'")
  .replace(/(?<=\s)\p{Ll}(?=\.)/gu, (p) => p.toUpperCase())
  .replace(/\b(Irccs|Cto|Inrca|Xxiii)\b/gu, (p) => p.toUpperCase())
  .replace(/\b(Spa|Srl)\b/gu, (p) => (p === "Spa" ? "SpA" : "Srl"));
