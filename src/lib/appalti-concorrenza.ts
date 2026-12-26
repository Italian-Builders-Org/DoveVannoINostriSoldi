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