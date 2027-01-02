import type { Contratto, Ente, Impresa, Indicatore, Quadro } from "@/lib/dvns-appalti/modello";
import type { Dimensione } from "@/lib/dvns-appalti/modello";
import { filtriAttivi, type Filtri, type NomeFiltro } from "@/lib/dvns-appalti/ricerca";
import { nomeCategoria } from "@/lib/dvns-appalti/voci";

/** Percentuale, oppure null quando il totale manca. */
export const quota = (parte: number, totale: number): number | null => (totale > 0 ? (100 * parte) / totale : null);

export function sintesi(q: Quadro) {
  const k = q.kpi;
  const parte = (contratti: number, valore: number) => ({ contratti, valore, quotaContratti: quota(contratti, k.contratti), quotaValore: quota(valore, k.valore) });
  return {
    diretti: parte(k.diretti, k.valoreDiretti),
    adesioni: parte(k.adesioni, k.valoreAdesioni),
    quadri: parte(k.accordiQuadro, k.valoreQuadri),
    anomali: { contratti: k.anomali, valore: k.valoreAnomali, quotaContratti: quota(k.anomali, k.contratti), quotaValore: quota(k.valoreAnomali, k.dichiarato) },
    senzaDettagli: q.voci.procedure_class.find((v) => v.chiave === "non_disponibile")?.contratti ?? null,
  };
}

type Misurabile = { chiave: string; nome?: string; valore: number; contratti: number };
export type Fetta = { chiave: string; nome: string; misura: number; quota: number; resto: boolean };

/** Le prime `n` voci e una sola voce con tutte le altre. */
export function composizione(voci: readonly Misurabile[], misura: "valore" | "contratti", n: number): Fetta[] {
  const piene = voci.filter((v) => v[misura] > 0).sort((a, b) => b[misura] - a[misura]);
  const totale = piene.reduce((s, v) => s + v[misura], 0);
  if (!totale) return [];
  const taglio = piene.length === n + 1 ? n + 1 : n;
  const fette = piene.slice(0, taglio).map((v) => ({ chiave: v.chiave, nome: v.nome ?? v.chiave, misura: v[misura], quota: (100 * v[misura]) / totale, resto: false }));
  const altre = piene.slice(taglio);
  if (altre.length) {
    const m = altre.reduce((s, v) => s + v[misura], 0);
    fette.push({ chiave: "altre", nome: `Altre ${altre.length} voci`, misura: m, quota: (100 * m) / totale, resto: true });
  }
  return fette;
}

function separa<T>(righe: readonly T[], fuori: (r: T) => boolean, n: number) {
  const dentro = righe.filter((r) => !fuori(r)).slice(0, n);
  const ultima = dentro.length ? righe.indexOf(dentro[dentro.length - 1]) : righe.length;
  return { righe: dentro, escluse: righe.slice(0, ultima).filter(fuori) };
}
/** Le classifiche editoriali lasciano fuori chi deve il proprio posto a un grande affidamento in house o a un caso da verificare. */
export function classificaImprese<T extends Pick<Impresa, "ref">>(righe: readonly T[], grandi: readonly Contratto[], n: number) {
  const fuori = new Set(grandi.map((c) => c.impresa?.ref));
  return separa(righe, (r) => fuori.has(r.ref), n);
}
export function classificaEnti<T extends Pick<Ente, "id">>(righe: readonly T[], grandi: readonly Contratto[], n: number) {
  const fuori = new Set(grandi.map((c) => c.ente.id));
  return separa(righe, (r) => fuori.has(r.id), n);
}
/** Categorie in testa, senza il peso dei casi da verificare. */
export function primeCategorie(voci: readonly Misurabile[], grandi: readonly Contratto[], casi: readonly string[]) {
  const tolti = grandi.filter((c) => casi.includes(c.cig));
  return voci.filter((v) => /^\d{2}$/.test(v.chiave) && v.chiave !== "99").map((v) => {
    const suoi = tolti.filter((c) => c.categoria === v.chiave);
    return { chiave: v.chiave, nome: nomeCategoria(v.chiave, v.nome), valore: v.valore - suoi.reduce((s, c) => s + (c.importo ?? 0), 0), contratti: v.contratti - suoi.length };
  }).filter((v) => v.valore > 0).sort((a, b) => b.valore - a.valore);
}

/** Quanto pesa un singolo contratto in una ripartizione. */
export function peso(c: Contratto, voci: readonly Misurabile[], chiave: string | null) {
  const v = voci.find((x) => x.chiave === chiave);
  return v && c.importo ? quota(c.importo, v.valore) : null;
}

export const FASCE_ENTE = [
  { da: 10, a: 50, nome: "da 10 a 49" }, { da: 50, a: 150, nome: "da 50 a 149" }, { da: 150, a: 500, nome: "da 150 a 499" },
  { da: 500, a: 1500, nome: "da 500 a 1.499" }, { da: 1500, a: null, nome: "1.500 o più" },
] as const;
export const fasciaEnte = (n: number) => FASCE_ENTE.find((f) => n >= f.da && (f.a === null || n < f.a)) ?? null;

export const SIMILI_MIN = 8;
export function confronto(valore: number | null, gruppo: { enti: number; mediana: number } | null) {
  if (valore === null || !gruppo || gruppo.enti < SIMILI_MIN) return null;
  const scarto = valore - gruppo.mediana;
  return { mediana: gruppo.mediana, enti: gruppo.enti, esito: scarto > 0.05 ? "sopra" : scarto < -0.05 ? "sotto" : "vicino" } as const;
}

export const viciniAllaSoglia = (c: { settore: string | null; fascia40: number; fascia140: number; fascia150: number }) =>
  c.fascia40 + (c.settore === "LAVORI" ? c.fascia150 : c.fascia140);

const FASCE: readonly (readonly [string, string])[] = [
  ["< 40 mila", "Sotto 40 mila €"], ["40-140 mila", "Da 40 a 140 mila €"], ["40-150 mila", "Da 40 a 150 mila €"],
  ["140-500 mila", "Da 140 a 500 mila €"], ["150 mila-1 mln", "Da 150 mila a 1 milione €"], ["500 mila-1 mln", "Da 500 mila a 1 milione €"],
  ["1-5 mln", "Da 1 a 5 milioni €"], ["5-25 mln", "Da 5 a 25 milioni €"], [">= 5 mln", "Da 5 milioni € in su"], [">= 25 mln", "Da 25 milioni € in su"],
  ["1", "Un'offerta"], ["2", "Due offerte"], ["3-4", "Tre o quattro offerte"], ["5 e oltre", "Cinque o più offerte"],
];
const ASSENTI = new Set(["n.d.", "Non classificata", ""]);
const NOMI: Readonly<Record<string, string>> = { "Nord Est": "Nord-est", "Nord Ovest": "Nord-ovest", Aperta: "Gara aperta", Ristretta: "Gara ristretta", "Minor prezzo": "Solo prezzo" };
export type Punto = { nome: string; valore: number };

export function offertaUnica(righe: readonly Indicatore[]) {
  const di = (ind: string, dim: string) => righe.filter((r) => r.indicatore === ind && r.dimensione === dim && !ASSENTI.has(r.categoria));
  const tot = (ind: string, dim = "totale") => di(ind, dim)[0]?.valore ?? null;
  const ordinate = (ind: string, dim: string): Punto[] => di(ind, dim).map((r) => ({ nome: NOMI[r.categoria] ?? r.categoria, valore: r.valore })).sort((a, b) => b.valore - a.valore);
  const inOrdine = (ind: string, dim: string): Punto[] => {
    const rs = di(ind, dim);
    return FASCE.flatMap(([k, nome]) => rs.filter((r) => r.categoria === k).map((r) => ({ nome, valore: r.valore })));
  };
  const T = "lotti_con_una_sola_offerta", A = "quota_offerta_singola";
  return {
    ted: { totale: tot(T), senzaQuadri: tot(T, "totale_senza_aq"), settori: ordinate(T, "natura"), aree: ordinate(T, "area"), criteri: ordinate(T, "criterio"), procedure: ordinate(T, "procedura"), fasce: inOrdine(T, "fascia_valore_lotto_unico"), forma: ordinate(T, "accordo_quadro"), committenti: ordinate(T, "tipo_committente") },
    anac: { totale: tot(A), settori: ordinate(A, "natura"), regioni: ordinate(A, "regione"), criteri: ordinate(A, "criterio"), fasce: inOrdine(A, "fascia_importo"),
      perSettore: ["Forniture", "Servizi", "Lavori"].map((nome) => ({ nome, punti: FASCE.flatMap(([k, n]) => di(A, "natura_fascia_importo").filter((r) => r.categoria === nome && r.sotto === k).map((r) => ({ nome: n, valore: r.valore }))) })).filter((g) => g.punti.length) },
    ribassi: inOrdine("ribasso_mediano", "numero_offerte"),
  };
}

const DIM_FILTRO: Partial<Record<NomeFiltro, Dimensione>> = { regione: "region", settore: "sector", procedura: "procedure_class", cpv: "cpv_division" };

/** Quanti risultati ci sono in tutto, solo se lo dice un riepilogo già calcolato: non si conta a ogni ricerca. */
export function totaleNoto(f: Filtri, q: Quadro): number | null {
  if (f.q) return null;
  const attivi = filtriAttivi(f);
  if (f.tipo !== "contratti") return attivi.length ? null : f.tipo === "imprese" ? q.kpi.imprese : q.kpi.enti;
  if (!attivi.length) return q.kpi.contratti;
  if (attivi.length > 1) return null;
  const [k] = attivi;
  if (k === "anomalia") {
    if (f.anomalia === "esclusi") return q.kpi.anomali;
    if (f.anomalia === "avvisi") return q.kpi.avvisi;
    return q.anomalie.find((a) => a.flag === f.anomalia)?.contratti ?? null;
  }
  const d = DIM_FILTRO[k];
  return d ? q.voci[d].find((v) => v.chiave === f[k])?.contratti ?? null : null;
}
