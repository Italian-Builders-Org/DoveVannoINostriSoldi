import {
  filterIndicatori,
  findIndicatore,
  type AppaltiConcorrenzaData,
  type AppaltiConcorrenzaFonte,
} from "@/lib/appalti-concorrenza";

/**
 * Fornitori passati da quasi zero a milioni di contratti pubblici e tornati a quasi zero. Soglie, esclusioni e
 * verifica dei nomi stanno nell'ETL (scripts/etl/anac_salti_fornitori.py); qui si leggono i risultati.
 */
export const SALTI_FONTE = "anac_od_salti_fornitori";
const ANNI = Array.from({ length: 15 }, (_, i) => String(2010 + i));
const ALTRI = "Altri settori";
const ANNI_STORIA = Array.from({ length: 19 }, (_, i) => String(2007 + i));

export type RadarCaso = Readonly<{
  nome: string;
  /** Uno o due anni di fila. */
  anni: readonly string[];
  prima: number;
  valore: number;
  dopo: number;
  storia: readonly Readonly<{ anno: string; valore: number }>[];
  contratto: Readonly<{ cig: string; ente: string; data: string; valore: number; oggetto: string }>;
  avvisoUe: string;
  durata: Readonly<{ testo: string; fonte: string }> | null;
  contesto: Readonly<{ testo: string; url: string }>;
  dimensione: Readonly<{ testo: string; fonte: string }> | null;
  /** Che cosa si vede adesso, se una fonte lo racconta. */
  oggi: Readonly<{ testo: string; url: string }> | null;
  /** Immagini Sentinel-2 salvate nel sito, dalla più vecchia. */
  immagini: readonly Readonly<{ data: string; src: string; testo: string }>[];
  sede: Readonly<{ indirizzo: string; precisione: "indirizzo" | "via" | "comune"; fonte: string; lat: number; lon: number }>;
}>;

export type RadarAnno = Readonly<{ anno: string; covid: number; soli: number; conConcorrenti: number }>;

export type ControlliRadarModel = Readonly<{
  casi: readonly RadarCaso[];
  anni: readonly RadarAnno[];
  settori: readonly Readonly<{ nome: string; imprese: number }>[];
  totale: number;
  totaleSoli: number;
  totaleCovid: number;
  fonte: AppaltiConcorrenzaFonte;
}>;

const parti = (nota: string | null | undefined) => nota?.split(" | ") ?? [];

/** Null se manca un solo numero atteso: la pagina dice "non disponibile" invece di mostrare un dato parziale. */
export function buildControlliRadar(data: AppaltiConcorrenzaData | null): ControlliRadarModel | null {
  const fonte = data?.fonti.find((f) => f.id === SALTI_FONTE);
  if (!data || !fonte) return null;
  const rows = data.indicatori.filter((r) => r.fonteId === SALTI_FONTE);

  const anni: RadarAnno[] = [];
  for (const anno of ANNI) {
    const get = (indicatore: string) => findIndicatore(rows, { indicatore, periodo: anno, dimensione: "salto_anno" })?.valore;
    const [imprese, covid, soli] = [get("imprese"), get("covid"), get("senza_confronto")];
    if (imprese == null || covid == null || soli == null) return null;
    anni.push({ anno, covid, soli, conConcorrenti: imprese - soli });
  }

  const settori = [];
  for (const riga of filterIndicatori(rows, { indicatore: "imprese", dimensione: "salto_settore" })) {
    if (riga.valore == null) return null;
    settori.push({ nome: riga.categoria, imprese: riga.valore });
  }

  const casi: RadarCaso[] = [];
  for (const riga of filterIndicatori(rows, { indicatore: "valore", dimensione: "salto_caso" })) {
    const get = (indicatore: string, periodo = riga.periodo) =>
      findIndicatore(rows, { indicatore, dimensione: "salto_caso", periodo, categoria: riga.categoria });
    const prima = get("anno_migliore_prima")?.valore;
    const dopo = get("anno_migliore_dopo")?.valore;
    const durataSalto = get("anni_del_salto")?.valore;
    const contratto = get("contratto");
    const [cig, ente, dataContratto] = parti(contratto?.nota);
    const avvisoUe = get("gazzetta_ue")?.nota;
    const oggetto = get("oggetto")?.nota;
    const [contesto, url] = parti(get("contesto")?.nota);
    const lat = get("sede_lat");
    const lon = get("sede_lon")?.valore;
    const [indirizzo, precisione, fonteSede] = parti(lat?.nota);
    const storia = ANNI_STORIA.map((anno) => ({ anno, valore: get("storia", anno)?.valore }));
    if (riga.valore == null || prima == null || dopo == null || contratto?.valore == null) return null;
    if (durataSalto !== 1 && durataSalto !== 2) return null;
    if (!cig || !ente || !dataContratto || !avvisoUe || !oggetto || !contesto || !url?.startsWith("https://")) return null;
    if (lat?.valore == null || lon == null || !indirizzo || !fonteSede) return null;
    if (precisione !== "indirizzo" && precisione !== "via" && precisione !== "comune") return null;
    if (storia.some((s) => s.valore == null)) return null;
    const [durata, fonteDurata] = parti(get("durata")?.nota);
    const [dimensione, fonteDimensione] = parti(get("dimensione")?.nota);
    const [oggi, urlOggi] = parti(get("oggi")?.nota);
    const immagini = filterIndicatori(rows, { indicatore: "immagine", dimensione: "salto_caso", periodo: riga.periodo, categoria: riga.categoria })
      .map((r) => parti(r.nota))
      .filter(([data, src, testo]) => data && src?.startsWith("/controlli/") && testo)
      .map(([data, src, testo]) => ({ data, src, testo }))
      .sort((a, b) => a.data.localeCompare(b.data));
    casi.push({
      nome: riga.categoria,
      anni: Array.from({ length: durataSalto }, (_, i) => String(Number(riga.periodo) + i)),
      prima,
      valore: riga.valore,
      dopo,
      storia: storia as RadarCaso["storia"],
      contratto: { cig, ente, data: dataContratto, valore: contratto.valore, oggetto },
      avvisoUe,
      durata: durata && fonteDurata ? { testo: durata, fonte: fonteDurata } : null,
      contesto: { testo: contesto, url },
      dimensione: dimensione && fonteDimensione ? { testo: dimensione, fonte: fonteDimensione } : null,
      oggi: oggi && urlOggi?.startsWith("https://") ? { testo: oggi, url: urlOggi } : null,
      immagini,
      sede: { indirizzo, precisione, fonte: fonteSede, lat: lat.valore, lon },
    });
  }
  if (casi.length === 0 || settori.length === 0) return null;
  casi.sort((a, b) => b.valore - a.valore || a.nome.localeCompare(b.nome, "it"));

  const somma = (f: (a: RadarAnno) => number) => anni.reduce((s, a) => s + f(a), 0);
  return {
    casi,
    anni,
    settori: settori.sort((a, b) => Number(a.nome === ALTRI) - Number(b.nome === ALTRI) || b.imprese - a.imprese),
    totale: somma((a) => a.soli + a.conConcorrenti),
    totaleSoli: somma((a) => a.soli),
    totaleCovid: somma((a) => a.covid),
    fonte,
  };
}
