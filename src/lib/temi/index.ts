import { cache } from "react";

import { getIntegratedDataOverview, selectAllIntegratedDatasetRows } from "@/lib/integrated-public-view";
import * as altri from "@/lib/temi/altri";
import type { Righe, Sintesi } from "@/lib/temi/base";
import * as incarichi from "@/lib/temi/incarichi";

type Quante = (datasetId: string) => Promise<number>;

/** What each topic page draws, computed from the published rows. */
export const TEMI: Readonly<Record<string, (righe: Righe, quante: Quante) => Promise<Sintesi>>> = {
  "appalti/affidamenti-diretti": altri.affidamentiDiretti,
  "appalti/fornitori": altri.fornitori,
  "appalti/rinnovi-proroghe": altri.rinnovi,
  "appalti/consip-da-confrontare": altri.consipDaConfrontare,
  "incarichi/consulenze-legali": incarichi.consulenzeLegali,
  "incarichi/pnrr": incarichi.incarichiPnrr,
  "incarichi/nominativi": incarichi.nominativi,
  "incarichi/personale-organi": incarichi.personale,
  "spese/eventi": altri.eventi,
  "spese/campagne": altri.campagne,
  "spese/affitti": altri.affitti,
  "spese/missioni": altri.missioni,
  "spese/auto-welfare": altri.autoWelfare,
  "spese/rimborsi": altri.rimborsi,
  "spese/capitoli-progetti": altri.capitoli,
  "spese/sisma-2016-cratere": altri.sisma2016Cratere,
  "trasparenza/documenti-mancanti": altri.documentiMancanti,
  "trasparenza/perimetro-enti": altri.perimetroEnti,
  "controlli/segnalazioni": altri.segnalazioni,
  "controlli/corte-dei-conti": altri.corteDeiConti,
  "controlli/working-set": altri.casiDaVerificare,
  "confronti/catalogo": altri.confrontiFraEnti,
};

const righe: Righe = async (id) => (await selectAllIntegratedDatasetRows(id, undefined)).rows.map((r) => r.cells);
const quante: Quante = async (id) => {
  const dataset = (await getIntegratedDataOverview()).datasets.find((d) => d.id === id);
  if (!dataset) throw new Error(`Raccolta sconosciuta: ${id}`);
  return dataset.sourceRows;
};

export const sintesiTema = cache((tema: string): Promise<Sintesi> => {
  const calcola = TEMI[tema];
  if (!calcola) throw new Error(`Tema senza grafici: ${tema}`);
  return calcola(righe, quante);
});
