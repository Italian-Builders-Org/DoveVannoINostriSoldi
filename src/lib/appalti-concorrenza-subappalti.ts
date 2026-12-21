import { findIndicatore, type AppaltiConcorrenzaIndicatore } from "@/lib/appalti-concorrenza";

export const SUBAPPALTI_FONTE_ID = "anac_od_subappalti";
export const SUBAPPALTI_PERIODO = "2025";

const DIMENSIONE_CONFRONTO = "subappalti_confronto_gara";
const DIMENSIONE_INCROCIO = "subappalti_incrocio";
const DIMENSIONE_IMPRESA = "subappalti_impresa";
const DIMENSIONE_COPPIA = "subappalti_coppia";
const DIMENSIONE_SOA = "subappalti_categoria_soa";
const DIMENSIONE_CPV = "subappalti_cpv";
const DIMENSIONE_STAZIONE = "subappalti_stazione_appaltante";

const CON_SUBAPPALTI = "Con subappalti";
const SENZA_SUBAPPALTI = "Senza subappalti";

export const SUBAPPALTI_NATURA_SLICES = ["Lavori", "Servizi", "Forniture"] as const;
export const SUBAPPALTI_FASCIA_SLICES = [
  "40-140 mila",
  "140-500 mila",
  "500 mila-1 mln",
  "1-5 mln",
  ">= 5 mln",
] as const;

export type SubappaltiSliceKind = "totale" | "natura" | "fascia";

export type SubappaltiSliceId =
  | "totale"
  | (typeof SUBAPPALTI_NATURA_SLICES)[number]
  | (typeof SUBAPPALTI_FASCIA_SLICES)[number];

export type SubappaltiConfrontoMetriche = Readonly<{
  gareAggiudicateCon: number | null;
  gareAggiudicateSenza: number | null;
  quotaUnPartecipanteCon: number | null;
  quotaUnPartecipanteSenza: number | null;
  partecipantiMedianaCon: number | null;
  partecipantiMedianaSenza: number | null;
  partecipantiMediaCon: number | null;
  partecipantiMediaSenza: number | null;
  ribassoMedianoCon: number | null;
  ribassoMedianoSenza: number | null;
  valoreMedianoLottoCon: number | null;
  valoreMedianoLottoSenza: number | null;
}>;

export type SubappaltiIncrocioVoce = Readonly<{
  id: string;
  titolo: string;
  descrizione: string;
  autorizzazioni: number | null;
  cigDistinti: number | null;
  impreseDistinte: number | null;
  quotaAutorizzazioni: number | null;
  quotaCig: number | null;
}>;

export type SubappaltiImpresaRiga = Readonly<{
  nome: string;
  codiceFiscale: string;
  cigDistinti: number | null;
  autorizzazioni: number | null;
  valoreGarePrincipali: number | null;
  categoriaPrevalente: string | null;
  stazioniAppaltantiDistinte: number | null;
  quotaGareUnPartecipante: number | null;
  ribassoMedianoGara: number | null;
}>;

export type SubappaltiCoppiaRiga = Readonly<{
  vincitore: string;
  subappaltatore: string;
  cfVincitore: string | null;
  cfSubappaltatore: string | null;
  stazioneAppaltantePrincipale: string | null;
  cigDistinti: number | null;
  autorizzazioni: number | null;
  valoreGarePrincipali: number | null;
}>;

export type SubappaltiSoaRiga = Readonly<{
  etichetta: string;
  codiceSoa: string;
  autorizzazioni: number | null;
  cigDistinti: number | null;
  quotaPrevalente: number | null;
  prevalente: { count: number; pct: number } | null;
  scorporabile: { count: number; pct: number } | null;
}>;

export type SubappaltiCpvRiga = Readonly<{
  descrizione: string;
  codiceCpv: string;
  autorizzazioni: number | null;
  cigDistinti: number | null;
}>;

export type SubappaltiStazioneRiga = Readonly<{
  denominazione: string;
  codiceFiscale: string;
  cigDistinti: number | null;
  autorizzazioni: number | null;
  quotaGareSa: number | null;
  valoreGarePrincipaliMeuro: number | null;
  gareAggiudicate2025: number | null;
}>;

export type SubappaltiConcorrenzaView = Readonly<{
  disponibile: boolean;
  confrontoPerFetta: Readonly<Partial<Record<SubappaltiSliceId, SubappaltiConfrontoMetriche>>>;
  incrocio: readonly SubappaltiIncrocioVoce[];
  imprese: readonly SubappaltiImpresaRiga[];
  coppie: readonly SubappaltiCoppiaRiga[];
  categorieSoa: readonly SubappaltiSoaRiga[];
  cpv: readonly SubappaltiCpvRiga[];
  stazioniAppaltanti: readonly SubappaltiStazioneRiga[];
}>;

export type SubappaltiConcorrenzaPresentation = SubappaltiConcorrenzaView &
  Readonly<{
    operatorHrefByKey: Readonly<Record<string, string>>;
  }>;

const INCROCIO_VOCI: readonly {
  id: string;
  titolo: string;
  descrizione: string;
  categorie: readonly string[];
}[] = [
  {
    id: "stessa-gara",
    titolo: "Stessa gara, non vincitore",
    descrizione:
      "Il subappaltatore aveva partecipato alla stessa gara ma non risulta aggiudicatario dello stesso CIG.",
    categorie: ["Partecipante stessa gara", "Stessa gara (partecipante non vincitore)"],
  },
  {
    id: "altra-gara-sa",
    titolo: "Altra gara della stessa stazione appaltante",
    descrizione:
      "Il subappaltatore compare tra i partecipanti di almeno un'altra gara 2025 della stessa stazione appaltante.",
    categorie: ["Partecipante altra gara stessa SA", "Altra gara stessa stazione appaltante"],
  },
  {
    id: "aggiudicatario-diretto",
    titolo: "Aggiudicatario diretto nel 2025",
    descrizione:
      "Il subappaltatore risulta anche aggiudicatario diretto in almeno una gara dello stesso perimetro nel 2025.",
    categorie: ["Aggiudicatario diretto 2025"],
  },
];

function subappaltiRows(rows: readonly AppaltiConcorrenzaIndicatore[]): AppaltiConcorrenzaIndicatore[] {
  return rows.filter((row) => row.fonteId === SUBAPPALTI_FONTE_ID && row.periodo === SUBAPPALTI_PERIODO);
}

function valoreNumerico(row: AppaltiConcorrenzaIndicatore | undefined): number | null {
  if (!row || row.valore === null || !Number.isFinite(row.valore)) return null;
  return row.valore;
}

function pickConfronto(
  rows: readonly AppaltiConcorrenzaIndicatore[],
  gruppo: typeof CON_SUBAPPALTI | typeof SENZA_SUBAPPALTI,
  sottocategoria: string,
  indicatore: string,
): number | null {
  return valoreNumerico(
    findIndicatore(rows, {
      fonteId: SUBAPPALTI_FONTE_ID,
      periodo: SUBAPPALTI_PERIODO,
      dimensione: DIMENSIONE_CONFRONTO,
      categoria: gruppo,
      sottocategoria,
      indicatore,
    }),
  );
}

function buildConfrontoFetta(
  rows: readonly AppaltiConcorrenzaIndicatore[],
  sottocategoria: string,
): SubappaltiConfrontoMetriche {
  return {
    gareAggiudicateCon: pickConfronto(rows, CON_SUBAPPALTI, sottocategoria, "subappalti_gare_aggiudicate"),
    gareAggiudicateSenza: pickConfronto(rows, SENZA_SUBAPPALTI, sottocategoria, "subappalti_gare_aggiudicate"),
    quotaUnPartecipanteCon: pickConfronto(rows, CON_SUBAPPALTI, sottocategoria, "subappalti_quota_1_partecipante"),
    quotaUnPartecipanteSenza: pickConfronto(rows, SENZA_SUBAPPALTI, sottocategoria, "subappalti_quota_1_partecipante"),
    partecipantiMedianaCon: pickConfronto(rows, CON_SUBAPPALTI, sottocategoria, "subappalti_partecipanti_mediana"),
    partecipantiMedianaSenza: pickConfronto(rows, SENZA_SUBAPPALTI, sottocategoria, "subappalti_partecipanti_mediana"),
    partecipantiMediaCon: pickConfronto(rows, CON_SUBAPPALTI, sottocategoria, "subappalti_partecipanti_media"),
    partecipantiMediaSenza: pickConfronto(rows, SENZA_SUBAPPALTI, sottocategoria, "subappalti_partecipanti_media"),
    ribassoMedianoCon: pickConfronto(rows, CON_SUBAPPALTI, sottocategoria, "subappalti_ribasso_mediano"),
    ribassoMedianoSenza: pickConfronto(rows, SENZA_SUBAPPALTI, sottocategoria, "subappalti_ribasso_mediano"),
    valoreMedianoLottoCon: pickConfronto(rows, CON_SUBAPPALTI, sottocategoria, "subappalti_valore_mediano_lotto"),
    valoreMedianoLottoSenza: pickConfronto(rows, SENZA_SUBAPPALTI, sottocategoria, "subappalti_valore_mediano_lotto"),
  };
}

function hasConfrontoData(metriche: SubappaltiConfrontoMetriche): boolean {
  return Object.values(metriche).some((value) => value !== null);
}

function parseImpresaNota(nota: string | null): {
  categoriaPrevalente: string | null;
  stazioniAppaltantiDistinte: number | null;
} {
  if (!nota) return { categoriaPrevalente: null, stazioniAppaltantiDistinte: null };
  const cat = nota.match(/Categoria prevalente:\s*([^;]+)/i);
  const sa = nota.match(/stazioni appaltanti distinte:\s*(\d+)/i);
  return {
    categoriaPrevalente: cat?.[1]?.trim() ?? null,
    stazioniAppaltantiDistinte: sa ? Number(sa[1]) : null,
  };
}

function parseCoppiaNota(nota: string | null): {
  cfVincitore: string | null;
  cfSubappaltatore: string | null;
  stazioneAppaltantePrincipale: string | null;
} {
  if (!nota) return { cfVincitore: null, cfSubappaltatore: null, stazioneAppaltantePrincipale: null };
  const cfV = nota.match(/CF vincitore:\s*([0-9]{11})/i);
  const cfS = nota.match(/CF subappaltatore:\s*([0-9]{11})/i);
  const sa = nota.match(/stazione appaltante principale:\s*(.+?)\.\s*Procedure/i);
  return {
    cfVincitore: cfV?.[1] ?? null,
    cfSubappaltatore: cfS?.[1] ?? null,
    stazioneAppaltantePrincipale: sa?.[1]?.trim() ?? null,
  };
}

function parseSoaNota(nota: string | null): {
  prevalente: { count: number; pct: number } | null;
  scorporabile: { count: number; pct: number } | null;
} {
  if (!nota) return { prevalente: null, scorporabile: null };
  const prev = nota.match(/Prevalente:\s*(\d+)\s*\(([\d,.]+)%\)/i);
  const scorp = nota.match(/Scorporabile:\s*(\d+)\s*\(([\d,.]+)%\)/i);
  const pct = (raw: string) => Number(raw.replace(",", "."));
  return {
    prevalente: prev ? { count: Number(prev[1]), pct: pct(prev[2]) } : null,
    scorporabile: scorp ? { count: Number(scorp[1]), pct: pct(scorp[2]) } : null,
  };
}

function parseStazioneNota(nota: string | null): {
  valoreGarePrincipaliMeuro: number | null;
  gareAggiudicate2025: number | null;
} {
  if (!nota) return { valoreGarePrincipaliMeuro: null, gareAggiudicate2025: null };
  const val = nota.match(/valore gare principali:\s*([\d,.]+)\s*M euro/i);
  const gare = nota.match(/gare aggiudicate 2025:\s*(\d+)/i);
  return {
    valoreGarePrincipaliMeuro: val ? Number(val[1].replace(",", ".")) : null,
    gareAggiudicate2025: gare ? Number(gare[1]) : null,
  };
}

function righeDimensione(rows: readonly AppaltiConcorrenzaIndicatore[], dimensione: string): AppaltiConcorrenzaIndicatore[] {
  return rows.filter((row) => row.dimensione === dimensione);
}

function raggruppaIndicatori(
  rows: readonly AppaltiConcorrenzaIndicatore[],
  dimensione: string,
): Map<string, AppaltiConcorrenzaIndicatore[]> {
  const gruppi = new Map<string, AppaltiConcorrenzaIndicatore[]>();
  for (const row of righeDimensione(rows, dimensione)) {
    const key = `${row.categoria}\u0000${row.sottocategoria}`;
    const list = gruppi.get(key) ?? [];
    list.push(row);
    gruppi.set(key, list);
  }
  return gruppi;
}

function valoreIndicatore(gruppo: readonly AppaltiConcorrenzaIndicatore[], indicatore: string): number | null {
  return valoreNumerico(gruppo.find((row) => row.indicatore === indicatore));
}

function ordinaPerAutorizzazioni<T extends { autorizzazioni: number | null }>(righe: T[]): T[] {
  return [...righe].sort((a, b) => (b.autorizzazioni ?? -1) - (a.autorizzazioni ?? -1));
}

function categoriaIncrocio(rows: readonly AppaltiConcorrenzaIndicatore[], aliases: readonly string[]): string | null {
  const presenti = new Set(righeDimensione(rows, DIMENSIONE_INCROCIO).map((row) => row.categoria));
  for (const alias of aliases) {
    if (presenti.has(alias)) return alias;
  }
  return null;
}

/** Trasforma gli indicatori già caricati in un modello di lettura per la sezione Subappalti 2025. */
export function parseSubappaltiConcorrenza(
  rows: readonly AppaltiConcorrenzaIndicatore[],
): SubappaltiConcorrenzaView {
  const scoped = subappaltiRows(rows);
  const confrontoRows = scoped.filter((row) => row.dimensione === DIMENSIONE_CONFRONTO);
  if (confrontoRows.length === 0) {
    return {
      disponibile: false,
      confrontoPerFetta: {},
      incrocio: [],
      imprese: [],
      coppie: [],
      categorieSoa: [],
      cpv: [],
      stazioniAppaltanti: [],
    };
  }

  const confrontoPerFetta: Partial<Record<SubappaltiSliceId, SubappaltiConfrontoMetriche>> = {};
  const totale = buildConfrontoFetta(scoped, "");
  if (hasConfrontoData(totale)) confrontoPerFetta.totale = totale;
  for (const natura of SUBAPPALTI_NATURA_SLICES) {
    const metriche = buildConfrontoFetta(scoped, natura);
    if (hasConfrontoData(metriche)) confrontoPerFetta[natura] = metriche;
  }
  for (const fascia of SUBAPPALTI_FASCIA_SLICES) {
    const metriche = buildConfrontoFetta(scoped, fascia);
    if (hasConfrontoData(metriche)) confrontoPerFetta[fascia] = metriche;
  }

  const incrocio: SubappaltiIncrocioVoce[] = [];
  for (const voce of INCROCIO_VOCI) {
    const categoria = categoriaIncrocio(scoped, voce.categorie);
    if (!categoria) continue;
    const base = {
      fonteId: SUBAPPALTI_FONTE_ID,
      periodo: SUBAPPALTI_PERIODO,
      dimensione: DIMENSIONE_INCROCIO,
      categoria,
    };
    incrocio.push({
      id: voce.id,
      titolo: voce.titolo,
      descrizione: voce.descrizione,
      autorizzazioni: valoreNumerico(findIndicatore(scoped, { ...base, indicatore: "subappalti_incrocio_autorizzazioni" })),
      cigDistinti: valoreNumerico(findIndicatore(scoped, { ...base, indicatore: "subappalti_incrocio_cig_distinti" })),
      impreseDistinte: valoreNumerico(
        findIndicatore(scoped, { ...base, indicatore: "subappalti_incrocio_imprese_distinte" }),
      ),
      quotaAutorizzazioni: valoreNumerico(
        findIndicatore(scoped, { ...base, indicatore: "subappalti_incrocio_quota_autorizzazioni" }),
      ),
      quotaCig: valoreNumerico(findIndicatore(scoped, { ...base, indicatore: "subappalti_incrocio_quota_cig" })),
    });
  }

  const imprese = ordinaPerAutorizzazioni(
    [...raggruppaIndicatori(scoped, DIMENSIONE_IMPRESA).entries()].map(([key, gruppo]) => {
      const [nome, codiceFiscale] = key.split("\u0000");
      const nota = gruppo.find((row) => row.nota)?.nota ?? null;
      const meta = parseImpresaNota(nota);
      return {
        nome,
        codiceFiscale,
        cigDistinti: valoreIndicatore(gruppo, "subappalti_cig_distinti"),
        autorizzazioni: valoreIndicatore(gruppo, "subappalti_autorizzazioni"),
        valoreGarePrincipali: valoreIndicatore(gruppo, "subappalti_valore_gare_principali"),
        categoriaPrevalente: meta.categoriaPrevalente,
        stazioniAppaltantiDistinte: meta.stazioniAppaltantiDistinte,
        quotaGareUnPartecipante: valoreIndicatore(gruppo, "subappalti_quota_gara_1_partecipante"),
        ribassoMedianoGara: valoreIndicatore(gruppo, "subappalti_ribasso_mediano_gara"),
      };
    }),
  );

  const coppie = ordinaPerAutorizzazioni(
    [...raggruppaIndicatori(scoped, DIMENSIONE_COPPIA).entries()].map(([key, gruppo]) => {
      const [vincitore, subappaltatore] = key.split("\u0000");
      const nota = gruppo.find((row) => row.nota)?.nota ?? null;
      const meta = parseCoppiaNota(nota);
      return {
        vincitore,
        subappaltatore,
        cfVincitore: meta.cfVincitore,
        cfSubappaltatore: meta.cfSubappaltatore,
        stazioneAppaltantePrincipale: meta.stazioneAppaltantePrincipale,
        cigDistinti: valoreIndicatore(gruppo, "subappalti_cig_distinti"),
        autorizzazioni: valoreIndicatore(gruppo, "subappalti_autorizzazioni"),
        valoreGarePrincipali: valoreIndicatore(gruppo, "subappalti_valore_gare_principali"),
      };
    }),
  );

  const categorieSoa = ordinaPerAutorizzazioni(
    [...raggruppaIndicatori(scoped, DIMENSIONE_SOA).entries()].map(([key, gruppo]) => {
      const [etichetta, codiceSoa] = key.split("\u0000");
      const nota = gruppo.find((row) => row.nota)?.nota ?? null;
      const split = parseSoaNota(nota);
      return {
        etichetta,
        codiceSoa,
        autorizzazioni: valoreIndicatore(gruppo, "subappalti_autorizzazioni"),
        cigDistinti: valoreIndicatore(gruppo, "subappalti_cig_distinti"),
        quotaPrevalente: valoreIndicatore(gruppo, "subappalti_quota_prevalente"),
        prevalente: split.prevalente,
        scorporabile: split.scorporabile,
      };
    }),
  );

  const cpv = ordinaPerAutorizzazioni(
    [...raggruppaIndicatori(scoped, DIMENSIONE_CPV).entries()].map(([key, gruppo]) => {
      const [descrizione, codiceCpv] = key.split("\u0000");
      return {
        descrizione,
        codiceCpv,
        autorizzazioni: valoreIndicatore(gruppo, "subappalti_autorizzazioni"),
        cigDistinti: valoreIndicatore(gruppo, "subappalti_cig_distinti"),
      };
    }),
  );

  const stazioniAppaltanti = ordinaPerAutorizzazioni(
    [...raggruppaIndicatori(scoped, DIMENSIONE_STAZIONE).entries()].map(([key, gruppo]) => {
      const [denominazione, codiceFiscale] = key.split("\u0000");
      const nota = gruppo.find((row) => row.nota)?.nota ?? null;
      const meta = parseStazioneNota(nota);
      return {
        denominazione,
        codiceFiscale,
        cigDistinti: valoreIndicatore(gruppo, "subappalti_cig_distinti"),
        autorizzazioni: valoreIndicatore(gruppo, "subappalti_autorizzazioni"),
        quotaGareSa: valoreIndicatore(gruppo, "subappalti_quota_gare_sa"),
        valoreGarePrincipaliMeuro: meta.valoreGarePrincipaliMeuro,
        gareAggiudicate2025: meta.gareAggiudicate2025,
      };
    }),
  );

  return {
    disponibile: Object.keys(confrontoPerFetta).length > 0,
    confrontoPerFetta,
    incrocio,
    imprese,
    coppie,
    categorieSoa,
    cpv,
    stazioniAppaltanti,
  };
}

export function sliceKindForId(sliceId: SubappaltiSliceId): SubappaltiSliceKind {
  if (sliceId === "totale") return "totale";
  if ((SUBAPPALTI_NATURA_SLICES as readonly string[]).includes(sliceId)) return "natura";
  return "fascia";
}