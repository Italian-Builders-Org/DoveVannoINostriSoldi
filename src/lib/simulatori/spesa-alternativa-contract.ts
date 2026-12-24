/** Contract of the reference costs built by scripts/etl/simulatori_spesa_alternativa_build.py. */

export const SIMULATORI_SPESA_ALTERNATIVA_DATASET = "simulatori-spesa-alternativa" as const;

export const ICONE = [
  "infanzia", "scuola", "letto", "salute", "autobus", "ciclabile", "docente", "infermiere", "comune", "borsa", "famiglia",
] as const;
export type Icona = (typeof ICONE)[number];
/** "investimento": paid once. "ogni-anno": comes back every year. */
export type Natura = "investimento" | "ogni-anno";

export type SpesaAlternativaVoce = {
  id: string;
  categoria: string;
  icona: Icona;
  natura: Natura;
  singolare: string;
  plurale: string;
  costo: number;
  costoMin: number | null;
  costoMax: number | null;
  anno: string;
  come: string;
  attenzione: string;
  fonti: string[];
};
export type SpesaAlternativaRiferimento = { id: string; titolo: string; euro: number; anno: string; fonte: string; pagina: string | null };
export type SpesaAlternativaFonte = { id: string; titolo: string; editore: string; url: string };

export type SimulatoriSpesaAlternativaSnapshot = {
  version: string;
  observedAt: string;
  voci: SpesaAlternativaVoce[];
  riferimenti: SpesaAlternativaRiferimento[];
  fonti: SpesaAlternativaFonte[];
};

function fail(message: string): never {
  throw new Error(`simulatori-spesa-alternativa: ${message}`);
}

function rows(value: unknown, label: string): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length === 0) fail(`${label}: elenco mancante`);
  return value.map((item) => (item && typeof item === "object" ? (item as Record<string, unknown>) : fail(`${label}: riga non valida`)));
}

function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) fail(`${label}: testo mancante`);
  return value;
}

function euro(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) fail(`${label}: importo non valido`);
  return value;
}

export function assertSimulatoriSpesaAlternativaSnapshot(payload: unknown): SimulatoriSpesaAlternativaSnapshot {
  const root = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  if (root.schemaVersion !== 2 || root.datasetId !== SIMULATORI_SPESA_ALTERNATIVA_DATASET) fail("versione o dataset non riconosciuti");
  const fonti = rows(root.fonti, "fonti").map((row) => {
    const url = text(row.url, "fonte.url");
    if (!url.startsWith("https://")) fail("fonte senza indirizzo sicuro");
    return { id: text(row.id, "fonte.id"), titolo: text(row.titolo, "fonte.titolo"), editore: text(row.editore, "fonte.editore"), url };
  });
  const known = new Set(fonti.map((row) => row.id));
  const source = (value: unknown) => (known.has(value as string) ? (value as string) : fail(`fonte sconosciuta: ${String(value)}`));

  const voci = rows(root.voci, "voci").map((row): SpesaAlternativaVoce => {
    const id = text(row.id, "voce.id");
    const costo = euro(row.costo, `${id}.costo`);
    const costoMin = row.costoMin === null ? null : euro(row.costoMin, `${id}.costoMin`);
    const costoMax = row.costoMax === null ? null : euro(row.costoMax, `${id}.costoMax`);
    if ((costoMin === null) !== (costoMax === null) || (costoMin !== null && costoMax !== null && !(costoMin < costo && costo < costoMax))) {
      fail(`${id}: intervallo di costo non valido`);
    }
    if (!Array.isArray(row.fonti) || row.fonti.length === 0) fail(`${id}: nessuna fonte`);
    return {
      id,
      categoria: text(row.categoria, `${id}.categoria`),
      icona: ICONE.find((icona) => icona === row.icona) ?? fail(`${id}: icona sconosciuta`),
      natura: row.natura === "investimento" || row.natura === "ogni-anno" ? row.natura : fail(`${id}: natura non valida`),
      singolare: text(row.singolare, `${id}.singolare`),
      plurale: text(row.plurale, `${id}.plurale`),
      costo,
      costoMin,
      costoMax,
      anno: text(row.anno, `${id}.anno`),
      come: text(row.come, `${id}.come`),
      attenzione: text(row.attenzione, `${id}.attenzione`),
      fonti: row.fonti.map(source),
    };
  });
  if (new Set(voci.map((row) => row.id)).size !== voci.length) fail("voci ripetute");

  return {
    version: text(root.version, "version"),
    observedAt: text(root.observedAt, "observedAt"),
    voci,
    riferimenti: rows(root.riferimenti, "riferimenti").map((row) => ({
      id: text(row.id, "riferimento.id"),
      titolo: text(row.titolo, "riferimento.titolo"),
      euro: euro(row.euro, "riferimento.euro"),
      anno: text(row.anno, "riferimento.anno"),
      fonte: source(row.fonte),
      pagina: row.pagina === null ? null : text(row.pagina, "riferimento.pagina"),
    })),
    fonti,
  };
}
