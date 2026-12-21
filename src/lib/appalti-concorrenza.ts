/**
 * Reading model for procurement competition indicators loaded from the private
 * dvns_appalti_concorrenza schema. Numbers are never embedded in page code.
 */

export type AppaltiConcorrenzaFonte = {
  id: string;
  nome: string;
  ente: string;
  url: string;
  urlDocumento: string | null;
  licenza: string;
  licenzaUrl: string | null;
  periodo: string;
  copertura: string;
  lacune: string;
  consultataIl: string;
  caricata: boolean;
};

export type AppaltiConcorrenzaIndicatore = {
  fonteId: string;
  indicatore: string;
  periodo: string;
  dimensione: string;
  categoria: string;
  sottocategoria: string;
  valore: number | null;
  unita: string;
  nBase: number | null;
  nota: string | null;
};

export type AppaltiConcorrenzaDomanda = {
  id: string;
  ordine: number;
  tema: string;
  domanda: string;
  datiDisponibili: string;
  lacune: string;
  metodoProposto: string;
};

export type AppaltiConcorrenzaData = {
  fonti: AppaltiConcorrenzaFonte[];
  indicatori: AppaltiConcorrenzaIndicatore[];
  domande: AppaltiConcorrenzaDomanda[];
};

export type IndicatoreQuery = {
  indicatore: string;
  fonteId?: string;
  periodo?: string;
  dimensione?: string;
  categoria?: string;
  sottocategoria?: string;
};

export function indicatoreMatches(row: AppaltiConcorrenzaIndicatore, query: IndicatoreQuery): boolean {
  if (row.indicatore !== query.indicatore) return false;
  if (query.fonteId !== undefined && row.fonteId !== query.fonteId) return false;
  if (query.periodo !== undefined && row.periodo !== query.periodo) return false;
  if (query.dimensione !== undefined && row.dimensione !== query.dimensione) return false;
  if (query.categoria !== undefined && row.categoria !== query.categoria) return false;
  if (query.sottocategoria !== undefined && row.sottocategoria !== query.sottocategoria) return false;
  return true;
}

export function findIndicatore(
  rows: readonly AppaltiConcorrenzaIndicatore[],
  query: IndicatoreQuery,
): AppaltiConcorrenzaIndicatore | undefined {
  return rows.find((row) => indicatoreMatches(row, query));
}

export function filterIndicatori(
  rows: readonly AppaltiConcorrenzaIndicatore[],
  query: IndicatoreQuery,
): AppaltiConcorrenzaIndicatore[] {
  return rows.filter((row) => indicatoreMatches(row, query));
}

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const oneDecimal = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Format an indicator value for display, using its declared unit. */
export function formatIndicatoreValore(row: AppaltiConcorrenzaIndicatore): string {
  if (row.valore === null || Number.isNaN(row.valore)) return "n.d.";
  const v = row.valore;
  if (row.unita === "%" || row.unita.startsWith("%")) return `${oneDecimal.format(v)}%`;
  if (row.unita === "euro") {
    if (v >= 1_000_000_000) return `${oneDecimal.format(v / 1_000_000_000)} mld €`;
    if (v >= 1_000_000) return `${oneDecimal.format(v / 1_000_000)} mln €`;
    return `${integer.format(Math.round(v))} €`;
  }
  if (row.unita === "CIG" || row.unita === "avvisi" || row.unita === "bandi" || row.unita === "affidamenti") {
    return integer.format(Math.round(v));
  }
  if (row.unita.includes("giorni")) return `${integer.format(Math.round(v))} giorni`;
  if (Number.isInteger(v) || Math.abs(v - Math.round(v)) < 0.0001) {
    return integer.format(Math.round(v));
  }
  return oneDecimal.format(v);
}

/** Fonti open data ANAC usate per la scomposizione per fascia di importo (#1060). */
export const ANAC_OD_PARTECIPANTI = "anac_od_partecipanti";
export const ANAC_OD_AGGIUDICAZIONI = "anac_od_aggiudicazioni";
export const ANAC_OD_SUBAPPALTI = "anac_od_subappalti";
export const ANAC_OD_VARIANTI = "anac_od_varianti";

/** Fasce standardizzate di importo a base d'asta (ordine crescente). */
export const FASCE_IMPORTO_ETICHETTE = [
  "40-140 mila",
  "140-500 mila",
  "500 mila-1 mln",
  "1-5 mln",
  ">= 5 mln",
] as const;

export type FasciaImportoEtichetta = (typeof FASCE_IMPORTO_ETICHETTE)[number];

export type NaturaContrattoFascia = "Tutti" | "Lavori" | "Servizi" | "Forniture";

export const NATURE_CONTRATTO_FASCE = ["Lavori", "Servizi", "Forniture"] as const;

export type PeriodoFasciaImporto = "2025" | "2026-Q1";

export type FasciaImportoMetriche = {
  procedureNelPerimetro: AppaltiConcorrenzaIndicatore | null;
  valoreBaseAsta: AppaltiConcorrenzaIndicatore | null;
  procedureConPartecipazione: AppaltiConcorrenzaIndicatore | null;
  quotaUnSoloPartecipante: AppaltiConcorrenzaIndicatore | null;
  partecipantiMedia: AppaltiConcorrenzaIndicatore | null;
  partecipantiMediana: AppaltiConcorrenzaIndicatore | null;
  procedureAggiudicate: AppaltiConcorrenzaIndicatore | null;
  quotaOffertaSingola: AppaltiConcorrenzaIndicatore | null;
  ribassoMediano: AppaltiConcorrenzaIndicatore | null;
  ribassoMedio: AppaltiConcorrenzaIndicatore | null;
  quotaContrattiConSubappalto: AppaltiConcorrenzaIndicatore | null;
  subappaltiPerContratto: AppaltiConcorrenzaIndicatore | null;
  quotaContrattiConVariante: AppaltiConcorrenzaIndicatore | null;
  variantiPerContratto: AppaltiConcorrenzaIndicatore | null;
};

export type FasciaImportoRiga = FasciaImportoMetriche & {
  fascia: FasciaImportoEtichetta;
};

export type FasciaImportoSezione = {
  natura: NaturaContrattoFascia;
  periodo: PeriodoFasciaImporto;
  fasce: FasciaImportoRiga[];
  /** Almeno una fascia con procedure nel perimetro registrate. */
  haDati: boolean;
};

function pickFasciaIndicatore(
  rows: readonly AppaltiConcorrenzaIndicatore[],
  opts: {
    fonteId: string;
    indicatore: string;
    periodo: PeriodoFasciaImporto;
    natura: NaturaContrattoFascia;
    fascia: FasciaImportoEtichetta;
  },
): AppaltiConcorrenzaIndicatore | null {
  const { fonteId, indicatore, periodo, natura, fascia } = opts;
  const dimensione = natura === "Tutti" ? "fascia_importo" : "natura_fascia_importo";
  const categoria = natura === "Tutti" ? fascia : natura;
  const sottocategoria = natura === "Tutti" ? "" : fascia;
  return findIndicatore(rows, { fonteId, indicatore, periodo, dimensione, categoria, sottocategoria }) ?? null;
}

function rigaFascia(
  rows: readonly AppaltiConcorrenzaIndicatore[],
  periodo: PeriodoFasciaImporto,
  natura: NaturaContrattoFascia,
  fascia: FasciaImportoEtichetta,
): FasciaImportoRiga {
  const q = (fonteId: string, indicatore: string) =>
    pickFasciaIndicatore(rows, { fonteId, indicatore, periodo, natura, fascia });
  const esecuzione = periodo === "2025";
  return {
    fascia,
    procedureNelPerimetro: q(ANAC_OD_PARTECIPANTI, "procedure_nel_perimetro"),
    valoreBaseAsta: q(ANAC_OD_PARTECIPANTI, "valore_base_asta"),
    procedureConPartecipazione: q(ANAC_OD_PARTECIPANTI, "procedure_con_dati_partecipazione"),
    quotaUnSoloPartecipante: q(ANAC_OD_PARTECIPANTI, "quota_un_solo_partecipante"),
    partecipantiMedia: q(ANAC_OD_PARTECIPANTI, "partecipanti_media"),
    partecipantiMediana: q(ANAC_OD_PARTECIPANTI, "partecipanti_mediana"),
    procedureAggiudicate: q(ANAC_OD_AGGIUDICAZIONI, "procedure_aggiudicate"),
    quotaOffertaSingola: q(ANAC_OD_AGGIUDICAZIONI, "quota_offerta_singola"),
    ribassoMediano: q(ANAC_OD_AGGIUDICAZIONI, "ribasso_mediano"),
    ribassoMedio: q(ANAC_OD_AGGIUDICAZIONI, "ribasso_medio"),
    quotaContrattiConSubappalto: esecuzione ? q(ANAC_OD_SUBAPPALTI, "quota_contratti_con_subappalto") : null,
    subappaltiPerContratto: esecuzione ? q(ANAC_OD_SUBAPPALTI, "subappalti_per_contratto") : null,
    quotaContrattiConVariante: esecuzione ? q(ANAC_OD_VARIANTI, "quota_contratti_con_variante") : null,
    variantiPerContratto: esecuzione ? q(ANAC_OD_VARIANTI, "varianti_per_contratto") : null,
  };
}

/** Verifica se il dataset contiene almeno una riga per fascia di importo. */
export function hasFasciaImportoIndicatori(rows: readonly AppaltiConcorrenzaIndicatore[]): boolean {
  return rows.some(
    (r) =>
      r.dimensione === "fascia_importo" ||
      (r.dimensione === "natura_fascia_importo" && NATURE_CONTRATTO_FASCE.includes(r.categoria as (typeof NATURE_CONTRATTO_FASCE)[number])),
  );
}

/** Assembla le cinque fasce per natura e periodo; mancano righe → campi null, mai eccezioni. */
export function buildFasciaImportoSezione(
  rows: readonly AppaltiConcorrenzaIndicatore[],
  natura: NaturaContrattoFascia,
  periodo: PeriodoFasciaImporto,
): FasciaImportoSezione {
  const fasce = FASCE_IMPORTO_ETICHETTE.map((fascia) => rigaFascia(rows, periodo, natura, fascia));
  const haDati = fasce.some((r) => (r.procedureNelPerimetro?.valore ?? 0) > 0);
  return { natura, periodo, fasce, haDati };
}

/** Tutte le combinazioni standard (Tutti + tre nature, 2025 e 2026-Q1). */
export function buildFasciaImportoPacchetto(
  rows: readonly AppaltiConcorrenzaIndicatore[],
): FasciaImportoSezione[] {
  const nature: NaturaContrattoFascia[] = ["Tutti", ...NATURE_CONTRATTO_FASCE];
  const periodi: PeriodoFasciaImporto[] = ["2025", "2026-Q1"];
  return nature.flatMap((natura) => periodi.map((periodo) => buildFasciaImportoSezione(rows, natura, periodo)));
}

function quota(row: AppaltiConcorrenzaIndicatore | null): number | null {
  return row?.valore !== null && row?.valore !== undefined && Number.isFinite(row.valore) ? row.valore : null;
}

/**
 * Sintesi editoriale dai dati (null se mancano le righe minime per un confronto sensato).
 */
export function sintesiFasciaImporto(rows: readonly AppaltiConcorrenzaIndicatore[], periodo: PeriodoFasciaImporto): string | null {
  const piccola: FasciaImportoEtichetta = "40-140 mila";
  const grande: FasciaImportoEtichetta = ">= 5 mln";
  const lavoriPiccoli = pickFasciaIndicatore(rows, {
    fonteId: ANAC_OD_PARTECIPANTI,
    indicatore: "quota_un_solo_partecipante",
    periodo,
    natura: "Lavori",
    fascia: piccola,
  });
  const lavoriGrandi = pickFasciaIndicatore(rows, {
    fonteId: ANAC_OD_PARTECIPANTI,
    indicatore: "quota_un_solo_partecipante",
    periodo,
    natura: "Lavori",
    fascia: grande,
  });
  const fornPiccoli = pickFasciaIndicatore(rows, {
    fonteId: ANAC_OD_PARTECIPANTI,
    indicatore: "quota_un_solo_partecipante",
    periodo,
    natura: "Forniture",
    fascia: piccola,
  });
  const fornGrandi = pickFasciaIndicatore(rows, {
    fonteId: ANAC_OD_PARTECIPANTI,
    indicatore: "quota_un_solo_partecipante",
    periodo,
    natura: "Forniture",
    fascia: grande,
  });
  const offLavoriPiccoli = pickFasciaIndicatore(rows, {
    fonteId: ANAC_OD_AGGIUDICAZIONI,
    indicatore: "quota_offerta_singola",
    periodo,
    natura: "Lavori",
    fascia: piccola,
  });
  const offLavoriGrandi = pickFasciaIndicatore(rows, {
    fonteId: ANAC_OD_AGGIUDICAZIONI,
    indicatore: "quota_offerta_singola",
    periodo,
    natura: "Lavori",
    fascia: grande,
  });
  const lp = quota(lavoriPiccoli);
  const lg = quota(lavoriGrandi);
  const fp = quota(fornPiccoli);
  const fg = quota(fornGrandi);
  if (lp === null || lg === null || fp === null || fg === null) return null;
  const anno =
    periodo === "2025" ? "nel 2025" : "da gennaio ad aprile 2026";
  const offSingola =
    offLavoriPiccoli?.valore != null && offLavoriGrandi?.valore != null
      ? ` Sulle aggiudicazioni, nei lavori l'offerta unica scende dal ${oneDecimal.format(offLavoriPiccoli.valore)}% sotto i 140 mila euro al ${oneDecimal.format(offLavoriGrandi.valore)}% oltre i 5 milioni.`
      : "";
  return (
    `Nei lavori ${anno} la quota di gare con un solo partecipante passa dal ${oneDecimal.format(lp)}% sotto i 140 mila euro ` +
    `al ${oneDecimal.format(lg)}% oltre i 5 milioni: salire di fascia significa più concorrenza registrata. ` +
    `Nelle forniture invece resta alta (${oneDecimal.format(fp)}% sotto i 140 mila, ${oneDecimal.format(fg)}% oltre i 5 milioni), ` +
    `e spiega perché l'offerta unica aggregata resta elevata nonostante i lavori di grande importo siano più contesi.${offSingola}`
  );
}