import { FONTI } from "@/lib/dvns-appalti/voci";

/**
 * Confine tra le righe del database e le pagine. I totali nazionali si rifiutano se non
 * tornano; nelle righe di dettaglio un valore assente resta null e non diventa zero.
 */
type Riga = Record<string, unknown>;
const riga = (v: unknown): Riga => (v && typeof v === "object" && !Array.isArray(v) ? (v as Riga) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s || null;
}
/** Il driver restituisce i numeric come stringhe. */
function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(v.trim())) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function data(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const m = typeof v === "string" ? /^(\d{4}-\d{2}-\d{2})/.exec(v) : null;
  return m ? m[1] : null;
}
const bool = (v: unknown) => v === true;

export class DatiNonValidi extends Error {
  constructor(motivo: string) {
    super(`DVNS Appalti: ${motivo}`);
    this.name = "DatiNonValidi";
  }
}
function obbligo(v: unknown, nome: string): number {
  const n = num(v);
  if (n === null || n < 0) throw new DatiNonValidi(`${nome} mancante o non valido`);
  return n;
}
function conteggio(v: unknown, nome: string): number {
  const n = obbligo(v, nome);
  if (!Number.isSafeInteger(n)) throw new DatiNonValidi(`${nome} non intero`);
  return n;
}
const vicino = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 1e-9);

const KPI = {
  contratti: "cigs_total", aggiudicati: "cigs_awarded", senzaAggiudicazione: "cigs_unawarded", aggiudicazioni: "awards_total",
  imprese: "suppliers_total", enti: "authorities_total", entiIpa: "authorities_ipa", contrattiFuoriIpa: "cigs_non_ipa",
  accordiQuadro: "aq_cigs_count", adesioni: "derived_aq_cigs_count", diretti: "direct_cigs_count", pnrr: "pnrr_cigs_count",
  condivisi: "rti_cigs_count", anomali: "hard_anomaly_count", avvisi: "soft_warning_count",
} as const;
const IMPORTI = {
  dichiarato: "award_raw_sum", valore: "award_clean_sum", valoreSenzaQuadri: "award_clean_no_aq_sum",
  valoreQuadri: "aq_award_clean_sum", valoreAdesioni: "derived_aq_award_clean_sum", valoreDiretti: "direct_award_clean_sum",
  valorePnrr: "pnrr_award_clean_sum", valoreAnomali: "hard_anomaly_raw_sum", baseGara: "lot_clean_sum",
} as const;
export type Kpi = { [K in keyof typeof KPI | keyof typeof IMPORTI]: number };

export const DIMENSIONI = ["sector", "cpv_division", "procedure_class", "region", "month"] as const;
export type Dimensione = (typeof DIMENSIONI)[number];
export type Voce = {
  chiave: string; nome: string; contratti: number; aggiudicati: number; dichiarato: number; valore: number;
  valoreSenzaQuadri: number; diretti: number; valoreDiretti: number; anomali: number;
};
export type TipoAnomalia = { flag: string; esclusa: boolean; contratti: number; dichiarato: number };
export type EsempioAnomalia = {
  cig: string; flag: string; dichiarato: number; base: number | null; procedura: string;
  ente: string | null; impresa: string | null; oggetto: string | null;
};

export type Quadro = {
  anno: number;
  soldi: { unita: "euro"; natura: "aggiudicazione dichiarata" };
  periodo: { anno: number; dal: string; al: string; riferimento: "anno di pubblicazione del CIG" };
  provenance: {
    titolare: string; fonti: { nome: string; url: string; licenza: string }[];
    cigAl: string | null; aggiudicazioniAl: string; vincitoriAl: string; offertaUnicaAl: string | null; entiAl: string | null;
    elaboratoIl: string; impronte: { file: string; righe: number; sha256: string }[];
  };
  kpi: Kpi;
  voci: Record<Dimensione, Voce[]>;
  anomalie: TipoAnomalia[];
  esempi: EsempioAnomalia[];
  copertura: { pubblicati: number; presenti: number; mancanti: number; quota: number } | null;
  coppieRipetute: number | null;
  coppieDisponibili: number | null;
};

function leggiVoce(r: Riga): Voce {
  const chiave = str(r.key);
  if (!chiave) throw new DatiNonValidi("voce senza chiave");
  return {
    chiave, nome: str(r.label) ?? chiave,
    contratti: conteggio(r.cigs_count, "cigs_count"), aggiudicati: conteggio(r.awarded_cigs_count, "awarded_cigs_count"),
    dichiarato: obbligo(r.award_raw, "award_raw"), valore: obbligo(r.award_clean, "award_clean"),
    valoreSenzaQuadri: obbligo(r.award_clean_no_aq, "award_clean_no_aq"),
    diretti: conteggio(r.direct_cigs_count, "direct_cigs_count"), valoreDiretti: obbligo(r.direct_award_clean, "direct_award_clean"),
    anomali: conteggio(r.anomaly_count, "anomaly_count"),
  };
}

/** Le chiavi della riconciliazione contengono l'anno (anac_2025_cigs_primary). */
const perAnno = (r: Riga, suffisso: string) => num(Object.entries(r).find(([k]) => k.endsWith(suffisso))?.[1]);

export function leggiQuadro(grezzo: { kpi: unknown; voci: unknown; anomalie: unknown; ricevuta: unknown }, anno: number): Quadro {
  const ric = riga(grezzo.ricevuta);
  if (ric.schemaVersion !== 1 || ric.dataset !== `dvns-appalti-${anno}`) throw new DatiNonValidi("ricevuta assente o di un altro anno");
  if (riga(ric.privacy).containsPersonalTaxIds !== false) throw new DatiNonValidi("dati personali non esclusi");
  const licenze = riga(ric.licences);
  if (licenze["ANAC BDNCP"] !== "CC BY-SA 4.0") throw new DatiNonValidi("licenza ANAC inattesa");
  for (const [fonte, licenza] of Object.entries(licenze)) {
    if (licenza !== "CC BY-SA 4.0" && licenza !== "CC BY 4.0") throw new DatiNonValidi(`licenza inattesa per ${fonte}`);
  }
  const tagli = riga(ric.cutoff);
  const aggiudicazioniAl = data(tagli.anac_aggiudicazioni), vincitoriAl = data(tagli.anac_aggiudicatari), elaboratoIl = data(ric.generatedAt);
  if (!aggiudicazioniAl || !vincitoriAl || !elaboratoIl) throw new DatiNonValidi("date di riferimento mancanti");
  const impronte = Object.entries(riga(ric.files)).map(([file, f]) => {
    const sha256 = str(riga(f).sha256);
    if (!sha256 || !/^[0-9a-f]{64}$/.test(sha256)) throw new DatiNonValidi(`impronta non valida per ${file}`);
    return { file, righe: conteggio(riga(f).rows, file), sha256 };
  });
  if (!impronte.length) throw new DatiNonValidi("impronte mancanti");

  const doc = new Map(lista(grezzo.kpi).map((k) => [str(riga(k).kpi_key), riga(k).payload]));
  const n = riga(doc.get("national_kpis"));
  const kpi = {} as Kpi;
  for (const [k, c] of Object.entries(KPI)) kpi[k as keyof Kpi] = conteggio(n[c], c);
  for (const [k, c] of Object.entries(IMPORTI)) kpi[k as keyof Kpi] = obbligo(n[c], c);
  if (kpi.contratti === 0 || kpi.aggiudicati + kpi.senzaAggiudicazione !== kpi.contratti) throw new DatiNonValidi("conteggi dei contratti incoerenti");
  if (kpi.valore > kpi.dichiarato + 1 || !vicino(kpi.valoreSenzaQuadri + kpi.valoreQuadri, kpi.valore)) throw new DatiNonValidi("totali incoerenti");
  const contrattiFile = impronte.find((f) => f.file.startsWith("contracts."));
  if (contrattiFile && contrattiFile.righe !== kpi.contratti) throw new DatiNonValidi("ricevuta e totali non coincidono");

  const voci = Object.fromEntries(DIMENSIONI.map((d) => [d, [] as Voce[]])) as Record<Dimensione, Voce[]>;
  const viste = new Set<string>();
  for (const grezza of lista(grezzo.voci)) {
    const r = riga(grezza), d = str(r.dimension) as Dimensione;
    if (!DIMENSIONI.includes(d)) continue;
    const v = leggiVoce(r);
    if (viste.has(`${d}|${v.chiave}`)) throw new DatiNonValidi(`voce ripetuta ${d} ${v.chiave}`);
    viste.add(`${d}|${v.chiave}`);
    voci[d].push(v);
  }
  for (const d of DIMENSIONI) {
    const somma = voci[d].reduce((s, v) => s + v.contratti, 0);
    const valore = voci[d].reduce((s, v) => s + v.valore, 0);
    // I mesi possono mancare per qualche contratto; le altre ripartizioni coprono tutto.
    if (d === "month" ? somma > kpi.contratti : somma !== kpi.contratti || !vicino(valore, kpi.valore)) {
      throw new DatiNonValidi(`la ripartizione ${d} non torna con il totale`);
    }
    voci[d].sort(d === "month" ? (a, b) => a.chiave.localeCompare(b.chiave) : (a, b) => b.valore - a.valore);
  }
  if (voci.month.some((v) => !v.chiave.startsWith(`${anno}-`))) throw new DatiNonValidi("mese fuori dall'anno");

  const anomalie = lista(grezzo.anomalie).flatMap((a): TipoAnomalia[] => {
    const r = riga(a), flag = str(r.flag), contratti = num(r.contracts_count), dichiarato = num(r.raw_award_sum);
    return flag && contratti !== null && dichiarato !== null ? [{ flag, esclusa: bool(r.is_hard_exclusion), contratti, dichiarato }] : [];
  }).sort((a, b) => b.dichiarato - a.dichiarato);

  const esempi = lista(doc.get("top_anomaly_examples")).flatMap((e): EsempioAnomalia[] => {
    const r = riga(e), cig = str(r.cig), flag = str(r.flag), dichiarato = num(r.award_amount_raw);
    return cig && flag && dichiarato !== null ? [{
      cig, flag, dichiarato, base: num(r.lot_amount_raw), procedura: str(r.procedure_class) ?? "non_disponibile",
      ente: str(r.authority_name), impresa: str(r.supplier_name), oggetto: str(r.object_text),
    }] : [];
  });

  const rc = riga(doc.get("reconciliation"));
  const pubblicati = perAnno(rc, "_cigs_primary"), presenti = num(rc[`dvns_pilot_${anno}_cigs`]);
  const copertura = pubblicati && presenti && presenti <= pubblicati
    ? { pubblicati, presenti, mancanti: pubblicati - presenti, quota: (100 * presenti) / pubblicati } : null;

  return {
    anno,
    soldi: { unita: "euro", natura: "aggiudicazione dichiarata" },
    periodo: { anno, dal: `${anno}-01-01`, al: `${anno}-12-31`, riferimento: "anno di pubblicazione del CIG" },
    provenance: {
      titolare: "ANAC", fonti: FONTI.map((f) => ({ nome: f.nome, url: f.url, licenza: f.licenza })),
      cigAl: data(tagli[`anac_cig_${anno}`]), aggiudicazioniAl, vincitoriAl,
      offertaUnicaAl: data(tagli.anac_concorrenza_offerta_unica), entiAl: data(tagli.ipa_amministrazioni), elaboratoIl, impronte,
    },
    kpi, voci, anomalie, esempi, copertura,
    coppieRipetute: num(ric.repeatedDirectSignalsTotalPairs),
    coppieDisponibili: impronte.find((f) => f.file.startsWith("agg_repeated_direct_awards."))?.righe ?? null,
  };
}

export type Contratto = {
  cig: string; pubblicato: string | null; aggiudicatoIl: string | null; mese: number | null;
  oggetto: string | null; cpv: string | null; categoria: string | null; cpvNome: string | null;
  settore: string | null; procedura: string; proceduraFonte: string | null; formaFonte: string | null; stato: string | null;
  accordoQuadro: boolean; daAccordoQuadro: boolean; pnrr: boolean;
  ente: { id: string; ipa: string | null; nome: string | null; comune: string | null };
  regione: string | null;
  baseDichiarata: number | null; base: number | null;
  aggiudicato: boolean; idAggiudicazione: string | null; aggiudicazioni: number;
  dichiarato: number | null; importo: number | null; attribuzione: string | null;
  vincitori: number; condiviso: boolean; impresa: { ref: string; nome: string | null } | null;
  escluso: boolean; anomalia: string | null; motivoFonte: string | null;
};

export function leggiContratto(v: unknown): Contratto | null {
  const r = riga(v), cig = str(r.cig), ente = str(r.authority_id);
  if (!cig || !ente) return null;
  const ref = str(r.primary_supplier_ref);
  return {
    cig, pubblicato: data(r.published_at), aggiudicatoIl: data(r.awarded_at), mese: num(r.pub_month),
    oggetto: str(r.object_text), cpv: str(r.cpv_code), categoria: str(r.cpv_division), cpvNome: str(r.cpv_label),
    settore: str(r.sector), procedura: str(r.procedure_class) ?? "non_disponibile", proceduraFonte: str(r.procedure_raw),
    formaFonte: str(r.realization_raw), stato: str(r.state),
    accordoQuadro: bool(r.is_accordo_quadro), daAccordoQuadro: bool(r.is_derived_from_aq), pnrr: bool(r.is_pnrr),
    ente: { id: ente, ipa: str(r.codice_ipa), nome: str(r.authority_name), comune: str(r.comune) },
    regione: str(r.region),
    baseDichiarata: num(r.lot_amount_raw), base: num(r.lot_amount_clean),
    aggiudicato: bool(r.has_award), idAggiudicazione: str(r.award_id), aggiudicazioni: num(r.award_count) ?? 0,
    dichiarato: num(r.award_amount_raw), importo: num(r.award_amount_clean), attribuzione: str(r.attribution),
    vincitori: num(r.winner_count) ?? 0, condiviso: bool(r.is_rti_or_group),
    impresa: ref ? { ref, nome: str(r.supplier_name) } : null,
    escluso: r.is_amount_clean === false, anomalia: str(r.amount_anomaly_flag), motivoFonte: str(r.amount_anomaly_reason),
  };
}

export type Vincitore = { ref: string; nome: string | null; aggiudicazione: string; condiviso: boolean; dichiarato: number | null; attribuito: number | null };
export function leggiVincitore(v: unknown): Vincitore | null {
  const r = riga(v), ref = str(r.supplier_ref);
  return ref ? { ref, nome: str(r.name), aggiudicazione: str(r.award_id) ?? "", condiviso: bool(r.is_shared), dichiarato: num(r.award_amount_raw), attribuito: num(r.attributed_amount_clean) } : null;
}

export type Impresa = {
  ref: string; nome: string; nomiAlternativi: number; contratti: number; aggiudicazioni: number; singole: number; condivise: number;
  dichiarato: number; valore: number; enti: number; categoria: string | null; settore: string | null;
  diretti: number; valoreDiretti: number; anomali: number;
};
export function leggiImpresa(v: unknown): Impresa | null {
  const r = riga(v), ref = str(r.supplier_ref), nome = str(r.name), valore = num(r.total_attributed_clean), contratti = num(r.cigs_count);
  if (!ref || !nome || valore === null || contratti === null) return null;
  return {
    ref, nome, nomiAlternativi: num(r.name_variants) ?? 1, contratti, aggiudicazioni: num(r.awards_count) ?? contratti,
    singole: num(r.single_op_awards_count) ?? 0, condivise: num(r.shared_awards_count) ?? 0,
    dichiarato: num(r.total_award_raw) ?? 0, valore, enti: num(r.distinct_authorities_count) ?? 0,
    categoria: str(r.top_cpv_division), settore: str(r.top_sector),
    diretti: num(r.direct_awards_count) ?? 0, valoreDiretti: num(r.direct_awards_clean) ?? 0, anomali: num(r.anomaly_count) ?? 0,
  };
}

export type Ente = {
  id: string; ipa: string | null; nome: string; tipo: string | null; codiceTipo: string | null; codiceFiscale: string | null;
  comune: string | null; provincia: string | null; regione: string | null;
  contratti: number; aggiudicati: number; dichiarato: number; valore: number; diretti: number; valoreDiretti: number;
  imprese: number; primaImpresa: { ref: string; nome: string | null } | null;
  quotaPrima: number | null; quotaTre: number | null; hhi: number | null; anomali: number;
};
export function leggiEnte(v: unknown): Ente | null {
  const r = riga(v), id = str(r.authority_id), nome = str(r.name), valore = num(r.total_award_clean), contratti = num(r.cigs_count);
  if (!id || !nome || valore === null || contratti === null) return null;
  const ref = str(r.top1_supplier_ref);
  return {
    id, ipa: str(r.codice_ipa), nome, tipo: str(r.entity_type), codiceTipo: str(r.category_code), codiceFiscale: str(r.cf_ente),
    comune: str(r.comune), provincia: str(r.provincia), regione: str(r.region),
    contratti, aggiudicati: num(r.awarded_cigs_count) ?? 0, dichiarato: num(r.total_award_raw) ?? 0, valore,
    diretti: num(r.direct_awards_count) ?? 0, valoreDiretti: num(r.direct_awards_clean) ?? 0,
    imprese: num(r.distinct_suppliers_count) ?? 0, primaImpresa: ref ? { ref, nome: str(r.top1_name) } : null,
    quotaPrima: num(r.top1_share), quotaTre: num(r.top3_share), hhi: num(r.hhi), anomali: num(r.anomaly_count) ?? 0,
  };
}

export type Coppia = {
  ente: { id: string; ipa: string | null; nome: string }; impresa: { ref: string; nome: string };
  regione: string | null; categoria: string; categoriaNome: string | null; settore: string | null;
  contratti: number; totale: number; media: number; massimo: number;
  fascia40: number; fascia140: number; fascia150: number; soglia: number; oltreSoglia: boolean;
};
export function leggiCoppia(v: unknown): Coppia | null {
  const r = riga(v), id = str(r.authority_id), ref = str(r.supplier_ref), totale = num(r.total_clean), contratti = num(r.contracts_count);
  const ente = str(r.authority_name), impresa = str(r.supplier_name), soglia = num(r.threshold_eur);
  if (!id || !ref || !ente || !impresa || totale === null || contratti === null || soglia === null) return null;
  return {
    ente: { id, ipa: str(r.codice_ipa), nome: ente }, impresa: { ref, nome: impresa }, regione: str(r.region),
    categoria: str(r.cpv_division) ?? "ND", categoriaNome: str(r.cpv_division_label), settore: str(r.sector),
    contratti, totale, media: num(r.avg_contract) ?? totale / contratti, massimo: num(r.max_single) ?? 0,
    fascia40: num(r.band_35k_40k) ?? 0, fascia140: num(r.band_120k_140k) ?? 0, fascia150: num(r.band_135k_150k) ?? 0,
    soglia, oltreSoglia: bool(r.exceeds_single_threshold),
  };
}

export type Indicatore = { indicatore: string; dimensione: string; categoria: string; sotto: string; valore: number };
export function leggiIndicatore(v: unknown): Indicatore | null {
  const r = riga(v), indicatore = str(r.indicatore), dimensione = str(r.dimensione), categoria = str(r.categoria), valore = num(r.valore);
  return indicatore && dimensione && categoria && valore !== null ? { indicatore, dimensione, categoria, sotto: str(r.sottocategoria) ?? "", valore } : null;
}

export type Concentrazione = { enti: number; media: number; mediana: number; oltre70: number; hhiAlto: number; fasce: number[] };
export function leggiConcentrazione(v: unknown): Concentrazione | null {
  const r = riga(v), enti = num(r.enti), media = num(r.media), mediana = num(r.mediana);
  if (!enti || media === null || mediana === null) return null;
  return { enti, media, mediana, oltre70: num(r.oltre70) ?? 0, hhiAlto: num(r.hhi_alto) ?? 0, fasce: [1, 2, 3, 4, 5].map((i) => num(r[`f${i}`]) ?? 0) };
}

export type Gruppo = { chiave: string; enti: number; media: number; mediana: number; hhi: number | null; oltre70: number };
export function leggiGruppo(v: unknown): Gruppo | null {
  const r = riga(v), chiave = str(r.chiave), enti = num(r.enti), media = num(r.media), mediana = num(r.mediana);
  return chiave && enti && media !== null && mediana !== null ? { chiave, enti, media, mediana, hhi: num(r.hhi), oltre70: num(r.oltre70) ?? 0 } : null;
}

export type Quota = { chiave: string; contratti: number; valore: number };
export function leggiQuota(v: unknown): Quota | null {
  const r = riga(v), contratti = num(r.contratti);
  return contratti === null ? null : { chiave: str(r.chiave) ?? "ND", contratti, valore: num(r.valore) ?? 0 };
}

export type RiepilogoCoppie = { coppie: number; totale: number; oltreSoglia: number; conVicini: number; vicini: number; sopraSogliaSingolo: number };
export function leggiRiepilogoCoppie(v: unknown): RiepilogoCoppie | null {
  const r = riga(v), coppie = num(r.coppie);
  return coppie ? { coppie, totale: num(r.totale) ?? 0, oltreSoglia: num(r.oltre) ?? 0, conVicini: num(r.con_vicini) ?? 0, vicini: num(r.vicini) ?? 0, sopraSogliaSingolo: num(r.sopra) ?? 0 } : null;
}

export const tutte = <T,>(righe: unknown, leggi: (v: unknown) => T | null): T[] =>
  lista(righe).map(leggi).filter((x): x is T => x !== null);
