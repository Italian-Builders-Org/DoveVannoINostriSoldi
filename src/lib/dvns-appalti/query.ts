import type { Edizione } from "@/lib/dvns-appalti/anni";
import { PER_PAGINA, testoUtile, type Filtri } from "@/lib/dvns-appalti/ricerca";
import { ANOMALIE, GRANDE_AFFIDAMENTO, REGIONE_ASSENTE, TIPI_ENTE } from "@/lib/dvns-appalti/voci";

/**
 * Testo SQL di ogni lettura. I valori arrivano sempre come parametri $n; nel testo entrano
 * solo lo schema (validato in anni.ts) e frammenti costanti. Ogni lettura ha un LIMIT.
 *
 * La tabella dei contratti non sta tutta in memoria: leggere a freddo qualche migliaio di
 * righe sparse costa secondi. Per questo le ricerche scorrono un numero massimo di righe.
 */
export type Param = string | number | boolean;
export type Query = { nome: string; text: string; params: Param[] };

// Misurato a freddo: circa un millisecondo per riga letta fuori sequenza.
export const FINESTRA_FILTRI = 1200;
export const CAMPIONE = 400;
export const FINESTRA_ENTE = 1000;
export const MIX_MAX = 150;
export const ENTI_MIN_CONTRATTI = 50;

class P {
  params: Param[] = [];
  add(v: Param): string {
    this.params.push(v);
    return `$${this.params.length}`;
  }
  list(vs: readonly Param[]): string {
    return vs.map((v) => this.add(v)).join(", ");
  }
}
const q = (nome: string, text: string, params: Param[] = []): Query => ({ nome, text, params });

const COLONNE = `c.cig, c.published_at::text as published_at, c.pub_month, c.object_text, c.cpv_code, c.cpv_division, c.sector,
  c.procedure_raw, c.procedure_class, c.realization_raw, c.is_accordo_quadro, c.is_derived_from_aq, c.is_pnrr, c.state,
  c.authority_id, c.codice_ipa, c.region, c.lot_amount_raw, c.lot_amount_clean, c.has_award, c.award_id,
  c.awarded_at::text as awarded_at, c.award_count, c.award_amount_raw, c.award_amount_clean, c.attribution, c.winner_count,
  c.is_rti_or_group, c.primary_supplier_ref, c.is_amount_clean, c.amount_anomaly_flag, c.amount_anomaly_reason,
  a.name as authority_name, a.comune, s.name as supplier_name, k.cpv_label`;
const GIUNTI = (s: string) => `left join ${s}.authorities a on a.authority_id = c.authority_id
  left join ${s}.suppliers s on s.supplier_ref = c.primary_supplier_ref
  left join ${s}.cpv_catalog k on k.cpv_code = c.cpv_code`;
/** I nomi si aggiungono solo alle righe della pagina. */
const conNomi = (s: string, da: string, ordine: string) =>
  `select ${COLONNE} from (${da}) p join ${s}.contracts c on c.cig = p.cig ${GIUNTI(s)} order by ${ordine}`;

const ENTE_COL = `a.authority_id, a.codice_ipa, a.cf_ente, a.name, a.entity_type, a.category_code, a.comune, a.provincia, a.region,
  a.cigs_count, a.awarded_cigs_count, a.total_award_raw, a.total_award_clean, a.direct_awards_count, a.direct_awards_clean,
  a.distinct_suppliers_count, a.top1_supplier_ref, a.top1_share, a.top3_share, a.hhi, a.anomaly_count, s.name as top1_name`;
const ENTI = (s: string) => `${s}.authorities a left join ${s}.suppliers s on s.supplier_ref = a.top1_supplier_ref`;
const IMPRESA_COL = `supplier_ref, name, name_variants, awards_count, cigs_count, single_op_awards_count, shared_awards_count,
  total_award_raw, total_attributed_clean, distinct_authorities_count, top_cpv_division, top_sector, direct_awards_count,
  direct_awards_clean, anomaly_count`;
const PER_VALORE = "c.award_amount_clean desc nulls last";

// ── Quadro nazionale ────────────────────────────────────────────────

export function queryQuadro(e: Edizione): Query[] {
  const s = e.schema;
  return [
    q("kpi", `select kpi_key, payload from ${s}.agg_national_kpis limit 20`),
    q("voci", `select * from ${s}.agg_breakdowns limit 500`),
    q("anomalie", `select flag, is_hard_exclusion, contracts_count, raw_award_sum from ${s}.agg_anomalies_summary limit 50`),
    q("ricevuta", `select payload - 'nationalKpis' - 'topAnomalyExamples' - 'anomaliesSummary' - 'reconciliation' as payload from ${s}.metadata where key = 'receipt' limit 1`),
  ];
}

export const queryGrandi = (e: Edizione) => {
  const p = new P();
  const base = `(select c.cig from ${e.schema}.contracts c where c.amount_anomaly_flag = ${p.add(GRANDE_AFFIDAMENTO)} limit 50)`;
  const extra = e.casiDaVerificare.length ? ` union (select c.cig from ${e.schema}.contracts c where c.cig in (${p.list(e.casiDaVerificare)}))` : "";
  return q("grandi", conNomi(e.schema, base + extra, PER_VALORE), p.params);
};
export const queryPrimeImprese = (e: Edizione, n: number) =>
  q("primeImprese", `select ${IMPRESA_COL} from ${e.schema}.suppliers order by total_attributed_clean desc limit $1`, [n]);
export const queryPrimiEnti = (e: Edizione, n: number) =>
  q("primiEnti", `select ${ENTE_COL} from ${ENTI(e.schema)} order by a.total_award_clean desc limit $1`, [n]);

const BASE_CONC = `a.awarded_cigs_count >= ${ENTI_MIN_CONTRATTI} and a.top3_share is not null`;
export const queryConcentrazione = (e: Edizione) => q("concentrazione", `select count(*)::int as enti, avg(a.top3_share)::float8 as media,
  percentile_cont(0.5) within group (order by a.top3_share) as mediana,
  (count(*) filter (where a.top3_share >= 0.7))::int as oltre70, (count(*) filter (where a.hhi > 0.25))::int as hhi_alto,
  ${[0, 1, 2, 3, 4].map((i) => `(count(*) filter (where least(floor(a.top3_share * 5), 4) = ${i}))::int as f${i + 1}`).join(", ")}
  from ${e.schema}.authorities a where ${BASE_CONC} limit 1`);

const TIPO_SQL = `case ${Object.entries(TIPI_ENTE).map(([k, t]) => `when a.category_code in (${t.codici.map((c) => `'${c}'`).join(",")}) then '${k}'`).join(" ")} else 'fuori' end`;
export const queryGruppi = (e: Edizione, per: "tipo" | "regione") => q(`gruppi-${per}`, `select ${per === "tipo" ? TIPO_SQL : "a.region"} as chiave,
  count(*)::int as enti, avg(a.top3_share)::float8 as media, percentile_cont(0.5) within group (order by a.top3_share) as mediana,
  percentile_cont(0.5) within group (order by a.hhi) as hhi, (count(*) filter (where a.top3_share >= 0.7))::int as oltre70
  from ${e.schema}.authorities a where ${BASE_CONC} group by 1 order by 3 desc limit 40`);
export const queryEntiConcentrati = (e: Edizione, n: number) => q("concentrati",
  `select ${ENTE_COL} from ${ENTI(e.schema)} where a.awarded_cigs_count >= ${ENTI_MIN_CONTRATTI} and a.hhi is not null order by a.hhi desc nulls last limit $1`, [n]);

export const queryOffertaUnica = (e: Edizione, soloSintesi = false) => q(soloSintesi ? "offertaSintesi" : "offerta",
  `select indicatore, dimensione, categoria, sottocategoria, valore from ${e.schema}.${e.tabellaOffertaUnica}
   where periodo = $1 and indicatore in ('lotti_con_una_sola_offerta', 'quota_offerta_singola', 'ribasso_mediano')
   and ${soloSintesi ? "dimensione in ('totale', 'natura')" : "dimensione <> 'provincia'"} limit 400`, [String(e.anno)]);

// ── Affidamenti ripetuti ────────────────────────────────────────────

/** Le fasce 120-140 e 135-150 mila si sovrappongono: conta solo quella del tipo di contratto. */
const VICINI = "(r.band_35k_40k + case when r.sector = 'LAVORI' then r.band_135k_150k else r.band_120k_140k end)";
export const ORDINI_RIPETUTI = { vicini: `${VICINI} desc, r.total_clean desc`, numero: "r.contracts_count desc, r.total_clean desc", valore: "r.total_clean desc" } as const;
export type FiltriRipetuti = {
  regione?: string | null; settore?: string | null; cpv?: string | null; ordine?: keyof typeof ORDINI_RIPETUTI;
  ente?: string | null; impresa?: string | null; pagina?: number; per?: number;
};
function doveRipetuti(f: FiltriRipetuti, p: P) {
  const w: string[] = [];
  if (f.regione) w.push(f.regione === REGIONE_ASSENTE ? "r.region is null" : `r.region = ${p.add(f.regione)}`);
  if (f.settore) w.push(`r.sector = ${p.add(f.settore)}`);
  if (f.cpv) w.push(`r.cpv_division = ${p.add(f.cpv)}`);
  if (f.ente) w.push(`r.authority_id = ${p.add(f.ente)}`);
  if (f.impresa) w.push(`r.supplier_ref = ${p.add(f.impresa)}`);
  return w.length ? `where ${w.join(" and ")}` : "";
}
export function queryRipetuti(e: Edizione, f: FiltriRipetuti): Query {
  const p = new P(), w = doveRipetuti(f, p), per = f.per ?? PER_PAGINA;
  return q("ripetuti", `select r.* from ${e.schema}.agg_repeated_direct_awards r ${w}
    order by ${ORDINI_RIPETUTI[f.ordine ?? "vicini"]}, r.authority_id, r.supplier_ref, r.cpv_division
    limit ${p.add(per + 1)} offset ${p.add(((f.pagina ?? 1) - 1) * per)}`, p.params);
}
export function queryRiepilogoRipetuti(e: Edizione, f: FiltriRipetuti): Query {
  const p = new P(), w = doveRipetuti(f, p);
  return q("riepilogoRipetuti", `select count(*)::int as coppie, sum(r.total_clean) as totale,
    (count(*) filter (where r.exceeds_single_threshold))::int as oltre, (count(*) filter (where ${VICINI} > 0))::int as con_vicini,
    coalesce(sum(${VICINI}), 0)::int as vicini, (count(*) filter (where r.max_single > r.threshold_eur))::int as sopra
    from ${e.schema}.agg_repeated_direct_awards r ${w} limit 1`, p.params);
}

// ── Ricerca ─────────────────────────────────────────────────────────

const FTS = "to_tsvector('italian', coalesce(c.object_text, ''))";
const like = (t: string) => `%${t.replace(/[\\%_]/g, "\\$&")}%`;
const parole = (t: string) => t.split(" ").filter((w) => w.length >= 2).slice(0, 5);

/**
 * Tre strade, scelte in base ai filtri:
 * 1. diretta: CIG, oppure nessun filtro oltre all'importo. Si scorre l'indice per importo.
 * 2. di un ente o di un'impresa: si scorrono i loro contratti, fino a FINESTRA_ENTE.
 * 3. per testo: fino a CAMPIONE contratti trovati dall'indice full-text, ordinati per importo.
 * 4. per filtri, in due tempi: prima i contratti più grandi; se non bastano a riempire la
 *    pagina, un campione preso dall'indice del filtro più selettivo.
 * `parziale` avvisa quando il risultato non copre tutti i contratti.
 */
export function queryContratti(e: Edizione, f: Filtri): Query {
  const s = e.schema, p = new P();
  const testo = testoUtile(f);
  const esclusi = f.anomalia === "esclusi" || (f.anomalia !== null && ANOMALIE[f.anomalia]?.esclusa === true);
  const col = esclusi ? "c.award_amount_raw" : "c.award_amount_clean";
  const ordine = `${col} desc nulls last`;
  const salta = (f.pagina - 1) * PER_PAGINA, servono = salta + PER_PAGINA + 1;
  const taglio = `limit ${PER_PAGINA + 1} offset ${salta}`;
  const diretta = (w: string[]) => q("contratti", conNomi(s, `select c.cig from ${s}.contracts c where ${w.join(" and ")} order by ${ordine} ${taglio}`, ordine), p.params);

  if (f.cig) return diretta([`c.cig = ${p.add(f.cig)}`]);

  const importo: string[] = [];
  if (f.min !== null) importo.push(`${col} >= ${p.add(f.min)}`);
  if (f.max !== null) importo.push(`${col} <= ${p.add(f.max)}`);
  const luogo: string[] = [];
  if (f.regione) luogo.push(f.regione === REGIONE_ASSENTE ? "c.region is null" : `c.region = ${p.add(f.regione)}`);
  const cat = f.cpv ? `c.cpv_division = ${p.add(f.cpv)}` : null;
  const altri: string[] = [];
  if (f.settore) altri.push(`c.sector = ${p.add(f.settore)}`);
  if (f.procedura) altri.push(`c.procedure_class = ${p.add(f.procedura)}`);
  const an: string[] = [];
  if (f.anomalia) {
    const flags = f.anomalia === "esclusi" || f.anomalia === "avvisi"
      ? Object.keys(ANOMALIE).filter((k) => ANOMALIE[k].esclusa === (f.anomalia === "esclusi")) : [f.anomalia];
    an.push(`c.amount_anomaly_flag is not null and c.amount_anomaly_flag in (${p.list(flags)})`);
  }
  const fts = testo ? `${FTS} @@ websearch_to_tsquery('italian', ${p.add(testo)})` : null;
  const filtri = [...luogo, ...(cat ? [cat] : []), ...altri, ...an, ...(fts ? [fts] : [])];
  const e_ = (w: string[]) => (w.length ? w.join(" and ") : "true");

  // Una sola riga di servizio anche senza risultati, per sapere se la lettura è parziale.
  const chiudi = (cte: string, scelti: string, parziale: string) => q("contratti", `with ${cte},
    scelti as (select cig, v from (${scelti}) u order by v desc nulls last, cig ${taglio})
    select ${COLONNE}, z.parziale from (select ${parziale} as parziale) z
    left join scelti p on true left join ${s}.contracts c on c.cig = p.cig ${GIUNTI(s)}
    order by p.v desc nulls last, p.cig`, p.params);

  // La finestra non è materializzata: la lettura si ferma appena la pagina è piena.
  const scorri = (dove: string[], prova: string[], n: number) => `finestra as not materialized (select c.cig, ${col} as v, coalesce(${e_(prova)}, false) as ok
      from ${s}.contracts c where ${e_(dove)} order by ${PER_VALORE} limit ${n}),
    trovati as materialized (select cig, v from finestra where ok limit ${servono}),
    stato as materialized (select (select count(*) from trovati) < ${servono}
      and exists (select 1 from finestra offset ${n - 1}) as manca)`;

  if (f.ente || f.impresa) {
    const di = f.ente ? `c.authority_id = ${p.add(f.ente)}` : `c.primary_supplier_ref = ${p.add(f.impresa!)} and c.primary_supplier_ref is not null`;
    const resto = [...filtri, ...importo, ...(f.ente && f.impresa ? [`c.primary_supplier_ref = ${p.add(f.impresa)}`] : [])];
    if (!resto.length && !esclusi) return diretta([di]);
    if (!esclusi) return chiudi(scorri([di], resto, FINESTRA_ENTE), "select cig, v from trovati", "(select manca from stato)");
    return chiudi(`finestra as materialized (select c.cig, ${col} as v from ${s}.contracts c where ${e_([di, ...resto])} limit ${CAMPIONE})`,
      "select cig, v from finestra", `(select count(*) from finestra) >= ${CAMPIONE}`);
  }

  if (an.length) {
    // Gli importi segnalati sono poche migliaia e hanno un indice proprio.
    return chiudi(`finestra as materialized (select c.cig, ${col} as v, coalesce(${e_([...luogo, ...(cat ? [cat] : []), ...altri, ...(fts ? [fts] : []), ...importo])}, false) as ok
      from ${s}.contracts c where ${an[0]} limit ${esclusi ? 4000 : FINESTRA_FILTRI})`,
      "select cig, v from finestra where ok", `(select count(*) from finestra) >= ${esclusi ? 4000 : FINESTRA_FILTRI}`);
  }

  const indicizzati = ["c.award_amount_clean is not null", ...importo, ...(luogo.length && cat ? [...luogo, cat] : [])];
  const resto = luogo.length && cat ? [...altri, ...(fts ? [fts] : [])] : filtri;
  if (!resto.length) return diretta(indicizzati);

  if (fts) {
    // `+ 0` impedisce al pianificatore di scorrere l'indice per importo invece di quello full-text.
    const fuori = (w: string) => w.replaceAll(col, `(${col} + 0)`);
    return chiudi(`campione as materialized (select c.cig, ${col} as v from ${s}.contracts c
      where ${e_([fts, ...indicizzati.map(fuori), ...resto.filter((x) => x !== fts)])} limit ${CAMPIONE})`,
      "select cig, v from campione", `(select count(*) from campione) >= ${CAMPIONE}`);
  }

  const cte = scorri(indicizzati, resto, FINESTRA_FILTRI);
  const accesso = cat ?? luogo[0] ?? null;
  if (!accesso) {
    // Tipo e procedura da soli non hanno un indice: resta la finestra dei più grandi.
    return chiudi(cte, "select cig, v from trovati", "(select manca from stato)");
  }
  return chiudi(`${cte},
    campione as materialized (select c.cig, ${col} as v from ${s}.contracts c
      where (select manca from stato) and ${e_([accesso, ...(luogo.length && cat ? indicizzati : indicizzati.map((w) => w.replaceAll(col, `(${col} + 0)`))), ...resto.filter((x) => x !== accesso)])} limit ${CAMPIONE})`,
    "select cig, v from trovati union select cig, v from campione",
    `(select count(*) from campione) >= ${CAMPIONE}`);
}

export function queryImprese(e: Edizione, f: Filtri, per = PER_PAGINA): Query {
  const p = new P(), w: string[] = [];
  const testo = testoUtile(f);
  if (testo) w.push(`name ilike ${p.add(like(testo))}`);
  if (f.cpv) w.push(`top_cpv_division = ${p.add(f.cpv)}`);
  if (f.settore) w.push(`top_sector = ${p.add(f.settore)}`);
  if (f.min !== null) w.push(`total_attributed_clean >= ${p.add(f.min)}`);
  if (f.max !== null) w.push(`total_attributed_clean <= ${p.add(f.max)}`);
  return q("imprese", `select ${IMPRESA_COL} from ${e.schema}.suppliers ${w.length ? `where ${w.join(" and ")}` : ""}
    order by total_attributed_clean desc limit ${per + 1} offset ${(f.pagina - 1) * per}`, p.params);
}

export function queryEnti(e: Edizione, f: Filtri, per = PER_PAGINA): Query {
  const p = new P(), w: string[] = [];
  const testo = testoUtile(f);
  // «comune milano» deve trovare «Comune di Milano».
  for (const parola of parole(testo)) w.push(`a.name ilike ${p.add(like(parola))}`);
  if (f.regione) w.push(f.regione === REGIONE_ASSENTE ? "a.region is null" : `a.region = ${p.add(f.regione)}`);
  if (f.min !== null) w.push(`a.total_award_clean >= ${p.add(f.min)}`);
  if (f.max !== null) w.push(`a.total_award_clean <= ${p.add(f.max)}`);
  return q("enti", `select ${ENTE_COL} from ${ENTI(e.schema)} ${w.length ? `where ${w.join(" and ")}` : ""}
    order by a.total_award_clean desc limit ${per + 1} offset ${(f.pagina - 1) * per}`, p.params);
}

// ── Schede ──────────────────────────────────────────────────────────

export const queryContratto = (e: Edizione, cig: string) =>
  q("contratto", `select ${COLONNE} from ${e.schema}.contracts c ${GIUNTI(e.schema)} where c.cig = $1 limit 1`, [cig]);
export const queryVincitori = (e: Edizione, cig: string) => q("vincitori",
  `select w.award_id, w.supplier_ref, w.is_shared, w.award_amount_raw, w.attributed_amount_clean, s.name
   from ${e.schema}.contract_winners w left join ${e.schema}.suppliers s on s.supplier_ref = w.supplier_ref
   where w.cig = $1 order by w.award_id, w.attributed_amount_clean desc nulls last, s.name limit 100`, [cig]);

export const queryImpresa = (e: Edizione, ref: string) =>
  q("impresa", `select ${IMPRESA_COL} from ${e.schema}.suppliers where supplier_ref = $1 limit 1`, [ref]);
export const queryEnte = (e: Edizione, id: string) =>
  q("ente", `select ${ENTE_COL} from ${ENTI(e.schema)} where a.authority_id = $1 limit 1`, [id]);

const DI = { ente: "c.authority_id = $1", impresa: "c.primary_supplier_ref = $1 and c.primary_supplier_ref is not null" } as const;
export type Soggetto = keyof typeof DI;
export const queryPrimiContratti = (e: Edizione, chi: Soggetto, id: string, n: number) =>
  q("primiContratti", conNomi(e.schema, `select c.cig from ${e.schema}.contracts c where ${DI[chi]} order by ${PER_VALORE} limit ${n}`, PER_VALORE), [id]);
/** Composizione calcolata sui contratti più grandi, che pesano quasi tutto il valore. */
export const queryMix = (e: Edizione, chi: Soggetto, id: string) => q("mix",
  `select coalesce(m.cpv_division, 'ND') as chiave, count(*)::int as contratti, coalesce(sum(m.award_amount_clean), 0) as valore
   from (select c.cpv_division, c.award_amount_clean from ${e.schema}.contracts c where ${DI[chi]} order by ${PER_VALORE} limit ${MIX_MAX}) m
   group by 1 order by 3 desc, 2 desc limit 60`, [id]);

export function querySimili(e: Edizione, id: string, codici: readonly string[], da: number, a: number | null): Query {
  const p = new P();
  const w = [`a.authority_id <> ${p.add(id)}`, `a.category_code in (${p.list(codici)})`, `a.awarded_cigs_count >= ${p.add(da)}`, "a.top3_share is not null"];
  if (a !== null) w.push(`a.awarded_cigs_count < ${p.add(a)}`);
  return q("simili", `select 'simili' as chiave, count(*)::int as enti, avg(a.top3_share)::float8 as media,
    percentile_cont(0.5) within group (order by a.top3_share) as mediana, percentile_cont(0.5) within group (order by a.hhi) as hhi,
    (count(*) filter (where a.top3_share >= 0.7))::int as oltre70 from ${e.schema}.authorities a where ${w.join(" and ")} limit 1`, p.params);
}
