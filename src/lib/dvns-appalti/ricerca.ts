import { ANNO_PREDEFINITO, ENTE, IMPRESA, leggiAnno, normalizzaCig } from "@/lib/dvns-appalti/anni";
import { ORDINI_RIPETUTI, type FiltriRipetuti } from "@/lib/dvns-appalti/query";
import { percorso } from "@/lib/dvns-appalti/anni";
import { CATEGORIE, isAnomalia, isProcedura, isSettore, REGIONE_ASSENTE } from "@/lib/dvns-appalti/voci";

/** Stato della ricerca: vive tutto nell'indirizzo, così ogni risultato si può condividere. */
export const PER_PAGINA = 20;
/** Oltre 400 risultati conviene restringere i filtri: scorrere più in là costa letture inutili. */
export const PAGINE_MAX = 20;
export const Q_MAX = 80;
export const Q_MIN = 3;

export const TIPI = ["contratti", "imprese", "enti"] as const;
export type Tipo = (typeof TIPI)[number];

export type Filtri = {
  anno: number; tipo: Tipo; q: string; cig: string | null;
  regione: string | null; settore: string | null; procedura: string | null; cpv: string | null;
  min: number | null; max: number | null; anomalia: string | null; ente: string | null; impresa: string | null;
  pagina: number;
};
export type Parametri = Record<string, string | string[] | undefined>;

const uno = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");

/** Accetta 40000, 40.000 e 40000,50. */
export function leggiImporto(v: string): number | null {
  const s = v.replace(/[\s€]/g, "");
  if (!s) return null;
  const norm = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s.replace(",", ".");
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(norm)) return null;
  return Number(norm);
}

export function leggiPagina(v: string | string[] | undefined, max = PAGINE_MAX): number {
  const s = uno(v);
  return /^\d{1,6}$/.test(s) ? Math.min(max, Math.max(1, Number(s))) : 1;
}

export function leggiRegione(v: string | string[] | undefined): string | null {
  const s = uno(v);
  if (s === "nessuna" || s === REGIONE_ASSENTE) return REGIONE_ASSENTE;
  return /^[\p{L}' -]{3,40}$/u.test(s) ? s : null;
}

export function leggiFiltri(p: Parametri): Filtri {
  const q = uno(p.q).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, Q_MAX).trim();
  const tipo = (TIPI as readonly string[]).includes(uno(p.tipo)) ? (uno(p.tipo) as Tipo) : "contratti";
  // Dieci lettere possono essere una parola: un CIG contiene almeno una cifra.
  const cig = /\d/.test(q) ? normalizzaCig(q) : null;
  let min = leggiImporto(uno(p.min)), max = leggiImporto(uno(p.max));
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  const settore = uno(p.settore), proc = uno(p.procedura), cpv = uno(p.cpv), an = uno(p.anomalia), ente = uno(p.ente), impresa = uno(p.impresa);
  return {
    anno: leggiAnno(p.anno), tipo, q, cig,
    regione: leggiRegione(p.regione),
    settore: isSettore(settore) ? settore : null,
    procedura: isProcedura(proc) ? proc : null,
    cpv: Object.hasOwn(CATEGORIE, cpv) ? cpv : null,
    min, max,
    anomalia: an === "esclusi" || an === "avvisi" || isAnomalia(an) ? an : null,
    ente: ENTE.test(ente) ? ente : null,
    impresa: IMPRESA.test(impresa) ? impresa : null,
    pagina: leggiPagina(p.pagina),
  };
}

export const FILTRI_ATTIVI = ["regione", "settore", "procedura", "cpv", "min", "max", "anomalia", "ente", "impresa"] as const;
export type NomeFiltro = (typeof FILTRI_ATTIVI)[number];

/** Ogni elenco applica solo i filtri che hanno senso per lui. */
export const FILTRI_PER_TIPO: Readonly<Record<Tipo, readonly NomeFiltro[]>> = {
  contratti: FILTRI_ATTIVI,
  imprese: ["settore", "cpv", "min", "max"],
  enti: ["regione", "min", "max"],
};

export const filtriAttivi = (f: Filtri): NomeFiltro[] => FILTRI_PER_TIPO[f.tipo].filter((k) => f[k] !== null);

export function parametri(f: Partial<Filtri>): Record<string, string> {
  const out: Record<string, string> = {};
  if (f.q) out.q = f.q;
  if (f.tipo && f.tipo !== "contratti") out.tipo = f.tipo;
  for (const k of FILTRI_ATTIVI) {
    const v = f[k];
    if (v !== null && v !== undefined) out[k] = k === "regione" && v === REGIONE_ASSENTE ? "nessuna" : String(v);
  }
  if (f.anno && f.anno !== ANNO_PREDEFINITO) out.anno = String(f.anno);
  if (f.pagina && f.pagina > 1) out.pagina = String(f.pagina);
  return out;
}

export function hrefRicerca(f: Partial<Filtri>): `/${string}` {
  const s = new URLSearchParams(parametri(f)).toString();
  return s ? `/appalti/cerca?${s}` : "/appalti/cerca";
}

/** Le query chiedono una riga in più per sapere se c'è un seguito senza contare tutto. */
export function pagina<T>(righe: readonly T[], n: number, per = PER_PAGINA, max = PAGINE_MAX) {
  return { righe: righe.slice(0, per), altre: righe.length > per && n < max, limite: righe.length > per && n >= max };
}

export const testoUtile = (f: Filtri) => (f.cig || f.q.length < Q_MIN ? "" : f.q);

// ── Affidamenti ripetuti ──
export const PAGINE_RIPETUTI = 250;

/** Solo i filtri davvero scelti: senza filtri la chiave è `{}` e usa la cache nazionale. */
export function leggiRipetuti(p: Parametri): FiltriRipetuti {
  const f = leggiFiltri(p), out: FiltriRipetuti = {};
  if (f.regione) out.regione = f.regione;
  if (f.settore) out.settore = f.settore;
  if (f.cpv) out.cpv = f.cpv;
  if (f.ente) out.ente = f.ente;
  if (f.impresa) out.impresa = f.impresa;
  const ordine = uno(p.ordine);
  if (ordine !== "vicini" && Object.hasOwn(ORDINI_RIPETUTI, ordine)) out.ordine = ordine as FiltriRipetuti["ordine"];
  const n = leggiPagina(p.pagina, PAGINE_RIPETUTI);
  if (n > 1) out.pagina = n;
  return out;
}

export function hrefRipetuti(anno: number, f: FiltriRipetuti): `/${string}` {
  const p: Record<string, string> = parametri({ regione: f.regione, settore: f.settore, cpv: f.cpv, ente: f.ente, impresa: f.impresa });
  if (f.ordine && f.ordine !== "vicini") p.ordine = f.ordine;
  if (f.pagina && f.pagina > 1) p.pagina = String(f.pagina);
  const q = new URLSearchParams(p).toString();
  return `${percorso(anno, "affidamenti-ripetuti")}${q ? `?${q}` : ""}`;
}
