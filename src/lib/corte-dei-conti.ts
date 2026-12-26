/**
 * Archivio delle delibere PRSE, PRSP e PRSS della Corte dei conti (2020-2026).
 * I numeri arrivano dal database pubblico DVNS e sono validati qui, fail-closed.
 */

export const DATA_PATH = "/corte-dei-conti" as const;
export const STUDY_PATH = "/studi/corte-dei-conti-bilanci-locali" as const;

export const ANNI = [2020, 2021, 2022, 2023, 2024, 2025, 2026] as const;
export type Anno = (typeof ANNI)[number];

export const TIPO_CODES = ["PRSE", "PRSP", "PRSS"] as const;
export type TipoCode = (typeof TIPO_CODES)[number];

export const TIPO_LABEL: Record<TipoCode, string> = {
  PRSE: "Enti locali (PRSE)",
  PRSP: "Enti locali, pronuncia specifica (PRSP)",
  PRSS: "Enti sanitari (PRSS)",
};

export const TIPO_SHORT: Record<TipoCode, string> = {
  PRSE: "PRSE",
  PRSP: "PRSP",
  PRSS: "PRSS",
};

export const CRITICITA_TAGS = [
  "indebitamento",
  "fcde_residui",
  "entrate_riscossione",
  "cassa_tesoreria",
  "partecipate",
  "ritardi_pagamenti_fgdc",
  "disavanzo",
  "debiti_fuori_bilancio",
  "omesso_invio",
  "pnrr",
  "sanita",
  "fal",
  "personale",
  "predissesto",
  "dissesto",
] as const;
export type CriticitaTag = (typeof CRITICITA_TAGS)[number];

export const CRITICITA_LABEL: Record<CriticitaTag, string> = {
  indebitamento: "Indebitamento",
  fcde_residui: "FCDE e residui attivi",
  entrate_riscossione: "Entrate e riscossione",
  cassa_tesoreria: "Cassa e anticipazioni di tesoreria",
  partecipate: "Società partecipate",
  ritardi_pagamenti_fgdc: "Ritardi nei pagamenti / FGDC",
  disavanzo: "Disavanzo",
  debiti_fuori_bilancio: "Debiti fuori bilancio",
  omesso_invio: "Omesso invio",
  pnrr: "PNRR",
  sanita: "Sanità",
  fal: "Fondo avanzo libero e vincoli",
  personale: "Personale",
  predissesto: "Segnali predissesto",
  dissesto: "Dissesto",
};

export const ESITO_CATEGORIE = [
  "accertamento_misure_correttive",
  "richiamo_raccomandazione",
  "omesso_invio_ritardo",
  "altro_non_classificato",
  "presa_atto_regolare",
  "istruttoria_o_deferimento",
  "diniego_riequilibrio_o_dissesto",
  "blocco_spesa_148bis",
] as const;
export type EsitoCategoria = (typeof ESITO_CATEGORIE)[number];

export const ESITO_LABEL: Record<EsitoCategoria, string> = {
  accertamento_misure_correttive: "Accertamento con misure correttive",
  richiamo_raccomandazione: "Richiamo o raccomandazione",
  omesso_invio_ritardo: "Omesso invio o ritardo",
  altro_non_classificato: "Altro / non classificato",
  presa_atto_regolare: "Presa d'atto regolare",
  istruttoria_o_deferimento: "Istruttoria o deferimento",
  diniego_riequilibrio_o_dissesto: "Diniego riequilibrio o dissesto",
  blocco_spesa_148bis: "Blocco spesa (art. 148-bis)",
};

export const GRAVITA_LEVELS = [0, 1, 2, 3, 4, 5] as const;
export type Gravita = (typeof GRAVITA_LEVELS)[number];

export const GRAVITA_LABEL: Record<Gravita, string> = {
  0: "Livello 0 · non classificato",
  1: "Livello 1 · presa d'atto",
  2: "Livello 2 · richiamo o istruttoria",
  3: "Livello 3 · invio mancato o in ritardo",
  4: "Livello 4 · misure correttive richieste",
  5: "Livello 5 · piano respinto o spesa bloccata",
};

export class CorteDeiContiContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CorteDeiContiContractError";
  }
}

function require(condition: unknown, message: string): asserts condition {
  if (!condition) throw new CorteDeiContiContractError(message);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asInt(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) ? n : null;
}

function asBool(value: unknown): boolean {
  return value === true;
}

function asIsoDate(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const s = asString(value);
  return s && /^\d{4}-\d{2}-\d{2}$/u.test(s) ? s : null;
}

function asTags(value: unknown): CriticitaTag[] {
  if (!Array.isArray(value)) return [];
  return value.filter((t): t is CriticitaTag => typeof t === "string" && (CRITICITA_TAGS as readonly string[]).includes(t));
}

export type DeliberaRow = {
  docKey: string;
  tipoCode: TipoCode;
  anno: Anno;
  numero: string | null;
  sezioneRegionale: string;
  regione: string | null;
  dataDeposito: string | null;
  dataAdunanza: string | null;
  enteTipo: string;
  enteNormalizzato: string;
  codiceIstat: string | null;
  provinciaSigla: string | null;
  sintesiBreve: string | null;
  esitoCategoria: EsitoCategoria | null;
  gravita: Gravita;
  criticitaTags: CriticitaTag[];
  pqmText: string | null;
  pqmExtracted: boolean;
  permalink: string;
  isAllegato: boolean;
  isDuplicate: boolean;
  isPrimary: boolean;
};

export type StatsAnnoRow = {
  anno: Anno;
  totaleRecord: number;
  totalePrimarie: number;
  allegati: number;
  duplicati: number;
  prse: number;
  prsp: number;
  prss: number;
  gravita: Record<Gravita, number>;
  criticheG4Plus: number;
  esiti: Partial<Record<EsitoCategoria, number>>;
  criticita: Partial<Record<CriticitaTag, number>>;
};

export type StatsRegioneRow = {
  sezioneRegionale: string;
  regione: string;
  regioneCodice: string;
  totalePrimarie: number;
  prse: number;
  prsp: number;
  prss: number;
  criticheG4Plus: number;
  tassoCritichePct: number;
  comuniControllati: number;
  comuniTotaliIstat: number;
  coperturaComuniPct: number;
  topCriticita: { tag: CriticitaTag; count: number }[];
};

export type StatsEnteRow = {
  enteKey: string;
  codiceIstat: string | null;
  enteNormalizzato: string;
  enteTipo: string;
  regione: string | null;
  sezioneRegionale: string | null;
  provinciaSigla: string | null;
  totalePrimarie: number;
  totaleRecord: number;
  prse: number;
  prsp: number;
  prss: number;
  criticheG4Plus: number;
  gravitaMax: Gravita;
  primoAnno: Anno;
  ultimoAnno: Anno;
  anniDistinti: number;
  criticitaRicorrenti: { tag: CriticitaTag; count: number }[];
  inDissestoUfficiale: boolean;
  dissestoProcedura: "D" | "R" | "D+R" | null;
  dissestoAnni: number[];
};

export type StatsCriticitaRow = {
  tag: CriticitaTag;
  anno: Anno;
  totalePrimarie: number;
  pctPrimarie: number;
  prse: number;
  prsp: number;
  prss: number;
};

export type ArchiveSummary = {
  totals: {
    primarie: number;
    record: number;
    allegati: number;
    duplicati: number;
    prssPrimarie: number;
    criticheG4Plus: number;
    comuniCoperti: number;
    comuniIstatItalia: number;
    pqmPct: number;
    matchIstatPct: number;
  };
  byAnno: StatsAnnoRow[];
  sezioni: string[];
  entiTipo: string[];
  dissesto: {
    comuniUfficiali: number;
    proceduraD: number;
    proceduraR: number;
    mediaPrimarieDissesto: number | null;
    mediaPrimarieAltri: number | null;
    comuniPrseEPrsp: number;
    comuniAvvisoPrimaDissesto: number;
    comuniPrsePrimaDissesto: number;
  };
  enteBuckets: { label: string; count: number }[];
};

/** Sottoinsieme serializzato verso i grafici client: niente elenco completo degli enti. */
export type StudyChartData = {
  summary: ArchiveSummary;
  regioni: StatsRegioneRow[];
  criticita: StatsCriticitaRow[];
  sanita: { byAnno: { anno: Anno; primarie: number }[] };
};

export function studyChartData(data: StudySnapshot): StudyChartData {
  return {
    summary: data.summary,
    regioni: data.regioni,
    criticita: data.criticita,
    sanita: { byAnno: data.sanita.byAnno },
  };
}

export type StudySnapshot = {
  summary: ArchiveSummary;
  regioni: StatsRegioneRow[];
  criticita: StatsCriticitaRow[];
  enti: StatsEnteRow[];
  topComuni: StatsEnteRow[];
  /** Comuni fuori classifica con lo stesso numero di primarie dell'ultimo in elenco. */
  topComuniPariMerito: number;
  sanita: {
    primarie: number;
    totali: number;
    byAnno: { anno: Anno; primarie: number }[];
    byRegione: { regione: string; primarie: number; critiche: number }[];
    topAsl: StatsEnteRow[];
  };
};

function parseGravitaJson(row: Record<string, unknown>): Record<Gravita, number> {
  const out = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } satisfies Record<Gravita, number>;
  for (const g of GRAVITA_LEVELS) {
    const key = `gravita_${g}`;
    const value = asInt(row[key]);
    if (value !== null) out[g] = value;
  }
  return out;
}

function parseJsonCounts<T extends string>(value: unknown, allowed: readonly T[]): Partial<Record<T, number>> {
  if (!value || typeof value !== "object") return {};
  const out: Partial<Record<T, number>> = {};
  for (const key of allowed) {
    const n = asInt((value as Record<string, unknown>)[key]);
    if (n !== null && n >= 0) out[key] = n;
  }
  return out;
}

function parseTopCriticita(value: unknown): { tag: CriticitaTag; count: number }[] {
  if (!value || typeof value !== "object") return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const r = item as Record<string, unknown>;
        const tag = asString(r.tag);
        const count = asInt(r.count ?? r.totale ?? r.n);
        if (!tag || !(CRITICITA_TAGS as readonly string[]).includes(tag) || count === null) return null;
        return { tag: tag as CriticitaTag, count };
      })
      .filter((x): x is { tag: CriticitaTag; count: number } => x !== null);
  }
  return Object.entries(value as Record<string, unknown>)
    .map(([tag, count]) => {
      if (!(CRITICITA_TAGS as readonly string[]).includes(tag)) return null;
      const n = asInt(count);
      if (n === null) return null;
      return { tag: tag as CriticitaTag, count: n };
    })
    .filter((x): x is { tag: CriticitaTag; count: number } => x !== null)
    .sort((a, b) => b.count - a.count);
}

export function parseStatsAnnoRow(row: unknown): StatsAnnoRow | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const anno = asInt(r.anno);
  if (anno === null || !(ANNI as readonly number[]).includes(anno)) return null;
  const totaleRecord = asInt(r.totale_record);
  const totalePrimarie = asInt(r.totale_primarie);
  if (totaleRecord === null || totalePrimarie === null) return null;
  return {
    anno: anno as Anno,
    totaleRecord,
    totalePrimarie,
    allegati: asInt(r.allegati) ?? 0,
    duplicati: asInt(r.duplicati) ?? 0,
    prse: asInt(r.prse) ?? 0,
    prsp: asInt(r.prsp) ?? 0,
    prss: asInt(r.prss) ?? 0,
    gravita: parseGravitaJson(r),
    criticheG4Plus: asInt(r.critiche_g4_plus) ?? 0,
    esiti: parseJsonCounts(r.esiti_json, ESITO_CATEGORIE),
    criticita: parseJsonCounts(r.criticita_json, CRITICITA_TAGS),
  };
}

export function parseStatsRegioneRow(row: unknown): StatsRegioneRow | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const sezione = asString(r.sezione_regionale);
  const regione = asString(r.regione);
  const regioneCodice = asString(r.regione_codice);
  const totalePrimarie = asInt(r.totale_primarie);
  if (!sezione || !regione || !regioneCodice || totalePrimarie === null) return null;
  const tasso = typeof r.tasso_critiche_pct === "number" ? r.tasso_critiche_pct : Number(r.tasso_critiche_pct);
  const copertura = typeof r.copertura_comuni_pct === "number" ? r.copertura_comuni_pct : Number(r.copertura_comuni_pct);
  return {
    sezioneRegionale: sezione,
    regione,
    regioneCodice,
    totalePrimarie,
    prse: asInt(r.prse) ?? 0,
    prsp: asInt(r.prsp) ?? 0,
    prss: asInt(r.prss) ?? 0,
    criticheG4Plus: asInt(r.critiche_g4_plus) ?? 0,
    tassoCritichePct: Number.isFinite(tasso) ? tasso : 0,
    comuniControllati: asInt(r.comuni_controllati) ?? 0,
    comuniTotaliIstat: asInt(r.comuni_totali_istat) ?? 0,
    coperturaComuniPct: Number.isFinite(copertura) ? copertura : 0,
    topCriticita: parseTopCriticita(r.top_criticita_json),
  };
}

export function parseStatsEnteRow(row: unknown): StatsEnteRow | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const enteKey = asString(r.ente_key);
  const ente = asString(r.ente_normalizzato);
  const enteTipo = asString(r.ente_tipo);
  const totalePrimarie = asInt(r.totale_primarie);
  const primo = asInt(r.primo_anno);
  const ultimo = asInt(r.ultimo_anno);
  const gMax = asInt(r.gravita_max);
  if (!enteKey || !ente || !enteTipo || totalePrimarie === null || primo === null || ultimo === null || gMax === null) {
    return null;
  }
  require((GRAVITA_LEVELS as readonly number[]).includes(gMax), "gravità massima fuori scala");
  require((ANNI as readonly number[]).includes(primo) && (ANNI as readonly number[]).includes(ultimo), "anni ente incoerenti");
  const proc = asString(r.dissesto_procedura);
  const dissestoProcedura = proc === "D" || proc === "R" || proc === "D+R" ? proc : null;
  const dissestoAnni = Array.isArray(r.dissesto_anni)
    ? r.dissesto_anni.map((y) => asInt(y)).filter((y): y is number => y !== null)
    : [];
  return {
    enteKey,
    codiceIstat: asString(r.codice_istat),
    enteNormalizzato: ente,
    enteTipo,
    regione: asString(r.regione),
    sezioneRegionale: asString(r.sezione_regionale),
    provinciaSigla: asString(r.provincia_sigla),
    totalePrimarie,
    totaleRecord: asInt(r.totale_record) ?? totalePrimarie,
    prse: asInt(r.prse) ?? 0,
    prsp: asInt(r.prsp) ?? 0,
    prss: asInt(r.prss) ?? 0,
    criticheG4Plus: asInt(r.critiche_g4_plus) ?? 0,
    gravitaMax: gMax as Gravita,
    primoAnno: primo as Anno,
    ultimoAnno: ultimo as Anno,
    anniDistinti: asInt(r.anni_distinti) ?? 0,
    criticitaRicorrenti: parseTopCriticita(r.criticita_ricorrenti),
    inDissestoUfficiale: asBool(r.in_dissesto_ufficiale),
    dissestoProcedura,
    dissestoAnni,
  };
}

export function parseStatsCriticitaRow(row: unknown): StatsCriticitaRow | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const tag = asString(r.tag);
  const anno = asInt(r.anno);
  const totalePrimarie = asInt(r.totale_primarie);
  if (!tag || !(CRITICITA_TAGS as readonly string[]).includes(tag) || anno === null || !(ANNI as readonly number[]).includes(anno)) {
    return null;
  }
  const pct = typeof r.pct_primarie === "number" ? r.pct_primarie : Number(r.pct_primarie);
  return {
    tag: tag as CriticitaTag,
    anno: anno as Anno,
    totalePrimarie: totalePrimarie ?? 0,
    pctPrimarie: Number.isFinite(pct) ? pct : 0,
    prse: asInt(r.prse) ?? 0,
    prsp: asInt(r.prsp) ?? 0,
    prss: asInt(r.prss) ?? 0,
  };
}

export function parseDeliberaRow(row: unknown): DeliberaRow | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const docKey = asString(r.doc_key);
  const tipo = asString(r.tipo_code);
  const anno = asInt(r.anno);
  const sezione = asString(r.sezione_regionale);
  const enteTipo = asString(r.ente_tipo);
  const ente = asString(r.ente_normalizzato);
  const permalink = asString(r.permalink);
  const gravita = asInt(r.gravita);
  if (
    !docKey ||
    !tipo ||
    !(TIPO_CODES as readonly string[]).includes(tipo) ||
    anno === null ||
    !(ANNI as readonly number[]).includes(anno) ||
    !sezione ||
    !enteTipo ||
    !ente ||
    !permalink ||
    gravita === null ||
    !(GRAVITA_LEVELS as readonly number[]).includes(gravita)
  ) {
    return null;
  }
  const esitoRaw = asString(r.esito_categoria);
  const esito =
    esitoRaw && (ESITO_CATEGORIE as readonly string[]).includes(esitoRaw) ? (esitoRaw as EsitoCategoria) : null;
  return {
    docKey,
    tipoCode: tipo as TipoCode,
    anno: anno as Anno,
    numero: asString(r.numero),
    sezioneRegionale: sezione,
    regione: asString(r.regione),
    dataDeposito: asIsoDate(r.data_deposito),
    dataAdunanza: asIsoDate(r.data_adunanza),
    enteTipo,
    enteNormalizzato: ente,
    codiceIstat: asString(r.codice_istat),
    provinciaSigla: asString(r.provincia_sigla),
    sintesiBreve: asString(r.sintesi_breve),
    esitoCategoria: esito,
    gravita: gravita as Gravita,
    criticitaTags: asTags(r.criticita_tags),
    pqmText: asString(r.pqm_text),
    pqmExtracted: asBool(r.pqm_extracted),
    permalink,
    isAllegato: asBool(r.is_allegato),
    isDuplicate: asBool(r.is_duplicate),
    isPrimary: asBool(r.is_primary),
  };
}

export type DeliberaMeta = {
  pqmPct: number;
  comuniDistinct: number;
  righeComune: number;
  righeComuneMatched: number;
  comuniIstatItalia?: number;
};

export function buildSummary(
  byAnno: StatsAnnoRow[],
  meta: DeliberaMeta,
  entiTipo: string[],
  sezioni: string[],
  dissesto: ArchiveSummary["dissesto"],
  enteBuckets: ArchiveSummary["enteBuckets"],
): ArchiveSummary {
  require(byAnno.length === ANNI.length, "serie annua incompleta");
  const primarie = byAnno.reduce((s, r) => s + r.totalePrimarie, 0);
  const record = byAnno.reduce((s, r) => s + r.totaleRecord, 0);
  const allegati = byAnno.reduce((s, r) => s + r.allegati, 0);
  const duplicati = byAnno.reduce((s, r) => s + r.duplicati, 0);
  const prssPrimarie = byAnno.reduce((s, r) => s + r.prss, 0);
  const criticheG4Plus = byAnno.reduce((s, r) => s + r.criticheG4Plus, 0);
  const matchIstatPct = meta.righeComune > 0 ? (100 * meta.righeComuneMatched) / meta.righeComune : 0;
  return {
    totals: {
      primarie,
      record,
      allegati,
      duplicati,
      prssPrimarie,
      criticheG4Plus,
      comuniCoperti: meta.comuniDistinct,
      // Somma dei Comuni ISTAT per Sezione, dalla tabella regionale: nessun totale scritto a mano.
      comuniIstatItalia: meta.comuniIstatItalia ?? 0,
      pqmPct: meta.pqmPct,
      matchIstatPct,
    },
    byAnno: [...byAnno].sort((a, b) => a.anno - b.anno),
    sezioni: [...sezioni].sort((a, b) => a.localeCompare(b, "it")),
    entiTipo: [...entiTipo].sort((a, b) => a.localeCompare(b, "it")),
    dissesto,
    enteBuckets,
  };
}

export function buildStudySnapshot(
  summary: ArchiveSummary,
  regioni: StatsRegioneRow[],
  criticita: StatsCriticitaRow[],
  enti: StatsEnteRow[],
): StudySnapshot {
  const comuni = enti.filter((e) => e.enteTipo === "Comune" && e.codiceIstat !== null);
  const sortedComuni = [...comuni].sort(
    (a, b) =>
      b.totalePrimarie - a.totalePrimarie ||
      b.criticheG4Plus - a.criticheG4Plus ||
      a.enteNormalizzato.localeCompare(b.enteNormalizzato, "it"),
  );
  const topComuni = sortedComuni.slice(0, 25);
  const soglia = topComuni.at(-1)?.totalePrimarie;
  const topComuniPariMerito =
    soglia === undefined ? 0 : sortedComuni.slice(25).filter((e) => e.totalePrimarie === soglia).length;
  const sanitaEnti = enti.filter((e) => e.enteTipo === "Azienda sanitaria" || e.enteTipo.includes("ospedal"));
  const byAnnoSanita = summary.byAnno.map((r) => ({ anno: r.anno, primarie: r.prss }));
  const sanitaMap = new Map<string, { primarie: number; critiche: number }>();
  for (const e of sanitaEnti) {
    const key = e.regione ?? e.sezioneRegionale ?? "n.d.";
    const cur = sanitaMap.get(key) ?? { primarie: 0, critiche: 0 };
    cur.primarie += e.prss;
    cur.critiche += e.criticheG4Plus;
    sanitaMap.set(key, cur);
  }
  const byRegioneSanita = [...sanitaMap.entries()]
    .map(([regione, v]) => ({ regione, primarie: v.primarie, critiche: v.critiche }))
    .sort((a, b) => b.primarie - a.primarie);
  const topAsl = [...sanitaEnti].sort((a, b) => b.totalePrimarie - a.totalePrimarie).slice(0, 15);
  const primarieSanita = summary.totals.prssPrimarie;
  const totaliSanita = summary.byAnno.reduce((s, r) => {
    const row = criticita.find((c) => c.tag === "sanita" && c.anno === r.anno);
    return s + (row?.totalePrimarie ?? 0);
  }, 0);
  return {
    summary,
    regioni: [...regioni].sort((a, b) => b.totalePrimarie - a.totalePrimarie),
    criticita: [...criticita].sort((a, b) => a.tag.localeCompare(b.tag, "it") || a.anno - b.anno),
    enti,
    topComuni,
    topComuniPariMerito,
    sanita: {
      primarie: primarieSanita,
      totali: Math.max(primarieSanita, totaliSanita),
      byAnno: byAnnoSanita,
      byRegione: byRegioneSanita,
      topAsl,
    },
  };
}

export function entePath(enteKey: string): string {
  return `${DATA_PATH}/ente/${encodeURIComponent(enteKey)}`;
}

export function comuneDissestoPath(): string {
  return "/comuni/dissesto";
}