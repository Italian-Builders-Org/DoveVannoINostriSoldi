export const SIMULATORI_SUPERBOLLO_DATASET = "simulatori-superbollo" as const;

export type SimulatoriNatura = "dato" | "derivato" | "stima_fonte" | "ipotesi";

export type SimulatoriFonte = {
  id: string;
  titolo: string;
  editore: string | null;
  anno: number | null;
  url: string;
  tipo: string | null;
  affidabilita: string | null;
  datoChiave: string | null;
  nota: string | null;
};

export type SimulatoriMisura = {
  id: string;
  titolo: string;
  descrizione: string | null;
  stato: "in_vigore" | "proposta" | "abrogata";
  normaAttuale: string | null;
  riferimentoUrl: string | null;
};

export type SimulatoriParametro = {
  misuraId: string;
  chiave: string;
  etichetta: string;
  unita: string | null;
  valoreDefault: number | null;
  valoreMin: number | null;
  valoreMax: number | null;
  passo: number | null;
  natura: SimulatoriNatura;
  fonteId: string | null;
  nota: string | null;
};

export type SimulatoriSerie = {
  misuraId: string;
  metrica: string;
  anno: number;
  perimetro: string;
  valore: number;
  unita: string;
  natura: SimulatoriNatura;
  fonteId: string;
  nota: string | null;
};

export type SimulatoriDiscrepanza = {
  id: string;
  titolo: string;
  testo: string;
  valori: Array<{ etichetta: string; mln: number; fonteId: string }>;
};

export type SimulatoriSuperbolloSnapshot = {
  schemaVersion: 1;
  datasetId: typeof SIMULATORI_SUPERBOLLO_DATASET;
  version: string;
  observedAt: string;
  nota: string;
  fonti: SimulatoriFonte[];
  misure: SimulatoriMisura[];
  parametri: SimulatoriParametro[];
  serie: SimulatoriSerie[];
  discrepanze: SimulatoriDiscrepanza[];
};

const NATURA = new Set<SimulatoriNatura>(["dato", "derivato", "stima_fonte", "ipotesi"]);
const STATO = new Set(["in_vigore", "proposta", "abrogata"]);

function fail(message: string): never {
  throw new Error(message);
}

function num(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${label}: numero non valido`);
  return value;
}

function optionalNum(value: unknown, label: string): number | null {
  if (value === null || value === undefined) return null;
  return num(value, label);
}

function str(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) fail(`${label}: stringa mancante`);
  return value;
}

function optionalStr(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") fail("campo testo non valido");
  return value;
}

function list(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) fail(`${label}: lista mancante`);
  return value;
}

function natura(value: unknown): SimulatoriNatura {
  if (typeof value !== "string" || !NATURA.has(value as SimulatoriNatura)) fail("natura non valida");
  return value as SimulatoriNatura;
}

export function assertSimulatoriSuperbolloSnapshot(value: unknown): SimulatoriSuperbolloSnapshot {
  const root = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  if (root.schemaVersion !== 1) fail("schemaVersion inatteso");
  if (root.datasetId !== SIMULATORI_SUPERBOLLO_DATASET) fail("datasetId inatteso");

  const fonti = list(root.fonti, "fonti").map((row, index) => {
    const f = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
    return {
      id: str(f.id, `fonti[${index}].id`),
      titolo: str(f.titolo, `fonti[${index}].titolo`),
      editore: optionalStr(f.editore),
      anno: f.anno === null || f.anno === undefined ? null : num(f.anno, `fonti[${index}].anno`),
      url: str(f.url, `fonti[${index}].url`),
      tipo: optionalStr(f.tipo),
      affidabilita: optionalStr(f.affidabilita),
      datoChiave: optionalStr(f.datoChiave ?? f.dato_chiave),
      nota: optionalStr(f.nota ?? f.notes),
    };
  });

  const fonteIds = new Set(fonti.map((f) => f.id));

  const misure = list(root.misure, "misure").map((row, index) => {
    const m = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
    const stato = str(m.stato, `misure[${index}].stato`);
    if (!STATO.has(stato)) fail(`misure[${index}].stato non valido`);
    return {
      id: str(m.id, `misure[${index}].id`),
      titolo: str(m.titolo, `misure[${index}].titolo`),
      descrizione: optionalStr(m.descrizione),
      stato: stato as SimulatoriMisura["stato"],
      normaAttuale: optionalStr(m.normaAttuale ?? m.norma_attuale),
      riferimentoUrl: optionalStr(m.riferimentoUrl ?? m.riferimento_url),
    };
  });

  const parametri = list(root.parametri, "parametri").map((row, index) => {
    const p = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
    const nat = natura(p.natura);
    const fonteId = optionalStr(p.fonteId ?? p.fonte_id);
    if (nat !== "ipotesi" && !fonteId) fail(`parametri[${index}]: fonte obbligatoria`);
    if (fonteId && !fonteIds.has(fonteId)) fail(`parametri[${index}]: fonte sconosciuta`);
    return {
      misuraId: str(p.misuraId ?? p.misura_id, `parametri[${index}].misuraId`),
      chiave: str(p.chiave, `parametri[${index}].chiave`),
      etichetta: str(p.etichetta, `parametri[${index}].etichetta`),
      unita: optionalStr(p.unita),
      valoreDefault: optionalNum(p.valoreDefault ?? p.valore_default, `parametri[${index}].default`),
      valoreMin: optionalNum(p.valoreMin ?? p.valore_min, `parametri[${index}].min`),
      valoreMax: optionalNum(p.valoreMax ?? p.valore_max, `parametri[${index}].max`),
      passo: optionalNum(p.passo, `parametri[${index}].passo`),
      natura: nat,
      fonteId,
      nota: optionalStr(p.nota),
    };
  });

  const chiavi = new Set(parametri.map((p) => p.chiave));
  if (chiavi.size !== parametri.length) fail("chiavi parametro duplicate");

  const serie = list(root.serie, "serie").map((row, index) => {
    const s = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
    const fonteId = str(s.fonteId ?? s.fonte_id, `serie[${index}].fonteId`);
    if (!fonteIds.has(fonteId)) fail(`serie[${index}]: fonte sconosciuta`);
    return {
      misuraId: str(s.misuraId ?? s.misura_id, `serie[${index}].misuraId`),
      metrica: str(s.metrica, `serie[${index}].metrica`),
      anno: num(s.anno, `serie[${index}].anno`),
      perimetro: str(s.perimetro, `serie[${index}].perimetro`),
      valore: num(s.valore, `serie[${index}].valore`),
      unita: str(s.unita, `serie[${index}].unita`),
      natura: natura(s.natura),
      fonteId,
      nota: optionalStr(s.nota),
    };
  });

  const serieKeys = new Set(serie.map((s) => `${s.metrica}|${s.anno}|${s.perimetro}`));
  if (serieKeys.size !== serie.length) fail("serie duplicate");

  const discrepanze = list(root.discrepanze, "discrepanze").map((row, index) => {
    const d = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
    const valori = list(d.valori, `discrepanze[${index}].valori`).map((v, j) => {
      const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
      const fonteId = str(r.fonteId ?? r.fonte_id, `discrepanze[${index}].valori[${j}]`);
      if (!fonteIds.has(fonteId)) fail(`discrepanza ${index}: fonte sconosciuta`);
      return { etichetta: str(r.etichetta, "etichetta"), mln: num(r.mln, "mln"), fonteId };
    });
    return {
      id: str(d.id, `discrepanze[${index}].id`),
      titolo: str(d.titolo, `discrepanze[${index}].titolo`),
      testo: str(d.testo, `discrepanze[${index}].testo`),
      valori,
    };
  });

  if (!misure.some((m) => m.id === "superbollo")) fail("misura superbollo assente");

  return {
    schemaVersion: 1,
    datasetId: SIMULATORI_SUPERBOLLO_DATASET,
    version: str(root.version, "version"),
    observedAt: str(root.observedAt, "observedAt"),
    nota: str(root.nota, "nota"),
    fonti,
    misure,
    parametri,
    serie,
    discrepanze,
  };
}

export function parametroMap(parametri: SimulatoriParametro[]): Map<string, SimulatoriParametro> {
  return new Map(parametri.map((p) => [p.chiave, p]));
}

export function parametroNumeric(map: Map<string, SimulatoriParametro>, chiave: string): number {
  const row = map.get(chiave);
  if (!row || row.valoreDefault === null) throw new Error(`parametro ${chiave} mancante`);
  return row.valoreDefault;
}