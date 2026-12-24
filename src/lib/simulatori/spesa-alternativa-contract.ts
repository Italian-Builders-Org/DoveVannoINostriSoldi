export const SIMULATORI_SPESA_ALTERNATIVA_DATASET = "simulatori-spesa-alternativa" as const;

export type NaturaSpesa = "capitale" | "corrente_annua";

export type SpesaAlternativaFonte = {
  id: string;
  titolo: string;
  editore: string;
  anno: number | null;
  url: string;
  tipo: string;
  licenza: string;
  datoChiave: string;
};

export type SpesaAlternativaVoce = {
  id: string;
  titolo: string;
  categoria: string;
  naturaSpesa: NaturaSpesa;
  unitaSingolare: string;
  unitaPlurale: string;
  costoUnitarioEuro: number;
  intervalloMinEuro: number;
  intervalloMaxEuro: number;
  annoRiferimento: string;
  metodo: string;
  avvertenza: string;
  fonteId: string;
};

export type SpesaAlternativaRiferimento = {
  id: string;
  titolo: string;
  importoEuro: number;
  naturaSpesa: NaturaSpesa;
  descrizione: string;
  annoRiferimento: string;
  fonteId: string;
};

export type SimulatoriSpesaAlternativaSnapshot = {
  schemaVersion: 1;
  datasetId: typeof SIMULATORI_SPESA_ALTERNATIVA_DATASET;
  version: string;
  observedAt: string;
  notaMetodologica: string;
  voci: SpesaAlternativaVoce[];
  riferimenti: SpesaAlternativaRiferimento[];
  fonti: SpesaAlternativaFonte[];
};

const NATURA = new Set<NaturaSpesa>(["capitale", "corrente_annua"]);

function fail(message: string): never {
  throw new Error(message);
}

function num(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${label}: numero non valido`);
  return value;
}

function str(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) fail(`${label}: stringa mancante`);
  return value;
}

function natura(value: unknown, label: string): NaturaSpesa {
  const raw = str(value, label);
  if (!NATURA.has(raw as NaturaSpesa)) fail(`${label}: natura non valida`);
  return raw as NaturaSpesa;
}

function voce(value: unknown, index: number): SpesaAlternativaVoce {
  const row = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const label = `voci[${index}]`;
  const intervalloMin = num(row.intervalloMinEuro, `${label}.intervalloMinEuro`);
  const intervalloMax = num(row.intervalloMaxEuro, `${label}.intervalloMaxEuro`);
  const costo = num(row.costoUnitarioEuro, `${label}.costoUnitarioEuro`);
  if (intervalloMin <= 0 || intervalloMax <= 0 || costo <= 0) fail(`${label}: costi non positivi`);
  if (intervalloMin > intervalloMax) fail(`${label}: intervallo incoerente`);
  return {
    id: str(row.id, `${label}.id`),
    titolo: str(row.titolo, `${label}.titolo`),
    categoria: str(row.categoria, `${label}.categoria`),
    naturaSpesa: natura(row.naturaSpesa, `${label}.naturaSpesa`),
    unitaSingolare: str(row.unitaSingolare, `${label}.unitaSingolare`),
    unitaPlurale: str(row.unitaPlurale, `${label}.unitaPlurale`),
    costoUnitarioEuro: costo,
    intervalloMinEuro: intervalloMin,
    intervalloMaxEuro: intervalloMax,
    annoRiferimento: str(row.annoRiferimento, `${label}.annoRiferimento`),
    metodo: str(row.metodo, `${label}.metodo`),
    avvertenza: str(row.avvertenza, `${label}.avvertenza`),
    fonteId: str(row.fonteId, `${label}.fonteId`),
  };
}

export function assertSimulatoriSpesaAlternativaSnapshot(payload: unknown): SimulatoriSpesaAlternativaSnapshot {
  const root = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  if (root.schemaVersion !== 1 || root.datasetId !== SIMULATORI_SPESA_ALTERNATIVA_DATASET) fail("versione o dataset");
  const vociRaw = Array.isArray(root.voci) ? root.voci : fail("voci mancante");
  if (vociRaw.length === 0) fail("voci vuote");
  const voci = vociRaw.map((item, index) => voce(item, index));
  const ids = new Set(voci.map((v) => v.id));
  if (ids.size !== voci.length) fail("voci duplicate");

  const fontiRaw = Array.isArray(root.fonti) ? root.fonti : fail("fonti mancante");
  const fonti: SpesaAlternativaFonte[] = fontiRaw.map((item, index) => {
    const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const label = `fonti[${index}]`;
    return {
      id: str(row.id, `${label}.id`),
      titolo: str(row.titolo, `${label}.titolo`),
      editore: str(row.editore, `${label}.editore`),
      anno: row.anno === null || row.anno === undefined ? null : num(row.anno, `${label}.anno`),
      url: str(row.url, `${label}.url`),
      tipo: str(row.tipo, `${label}.tipo`),
      licenza: str(row.licenza, `${label}.licenza`),
      datoChiave: str(row.datoChiave, `${label}.datoChiave`),
    };
  });
  const fontiIds = new Set(fonti.map((f) => f.id));

  const riferimentiRaw = Array.isArray(root.riferimenti) ? root.riferimenti : fail("riferimenti mancante");
  const riferimenti: SpesaAlternativaRiferimento[] = riferimentiRaw.map((item, index) => {
    const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const label = `riferimenti[${index}]`;
    const fonteId = str(row.fonteId, `${label}.fonteId`);
    if (!fontiIds.has(fonteId)) fail(`riferimento senza fonte: ${fonteId}`);
    return {
      id: str(row.id, `${label}.id`),
      titolo: str(row.titolo, `${label}.titolo`),
      importoEuro: num(row.importoEuro, `${label}.importoEuro`),
      naturaSpesa: natura(row.naturaSpesa, `${label}.naturaSpesa`),
      descrizione: str(row.descrizione, `${label}.descrizione`),
      annoRiferimento: str(row.annoRiferimento, `${label}.annoRiferimento`),
      fonteId,
    };
  });

  for (const entry of voci) {
    if (!fontiIds.has(entry.fonteId)) fail(`voce senza fonte: ${entry.fonteId}`);
  }

  return {
    schemaVersion: 1,
    datasetId: SIMULATORI_SPESA_ALTERNATIVA_DATASET,
    version: str(root.version, "version"),
    observedAt: str(root.observedAt, "observedAt"),
    notaMetodologica: str(root.notaMetodologica, "notaMetodologica"),
    voci,
    riferimenti,
    fonti,
  };
}