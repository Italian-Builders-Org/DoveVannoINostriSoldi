/**
 * Contratto dello snapshot «Riscossione IMU, TARI e multe nei Comuni».
 * Payload in dvns_snapshots; in Git resta solo il receipt.
 */

export const COMUNI_RISCOSSIONE_DATASET = "comuni-riscossione" as const;

export type StatoCrisi = "ordinario" | "riequilibrio" | "dissesto";
export type VoceTributo = "imu" | "tari" | "multe" | "totale3";

export type TaxTuple = readonly [number, number, number, number];

export type TaxAggregate = {
  comuniCount: number;
  accertato: number;
  riscossoComp: number;
  riscossoRes: number;
  riscossoTot: number;
  nonRiscossoComp: number;
  tassoCompPonderato: number | null;
  tassoCompMediano: number | null;
  p25: number | null;
  p75: number | null;
  iqr: number | null;
};

export type CrisisStateBlock = {
  comuniTotali: number;
  rendicontoPresenti: number;
  rendicontoMancanti: number;
  imu: TaxAggregate;
  tari: TaxAggregate;
  multe: TaxAggregate;
  totale3: TaxAggregate;
};

export type ComuniRiscossioneAnomaly = {
  anno: number;
  istat: string;
  nome: string;
  regione: string;
  statoCrisi: StatoCrisi;
  voce: VoceTributo;
  accertato: number;
  riscossoComp: number;
  tassoComp: number;
};

export type ComuniRiscossioneListRow = {
  istat: string;
  nome: string;
  provincia: string | null;
  regione: string;
  macroArea: string;
  popolazione: number | null;
  fasciaPop: string;
  statoCrisi: StatoCrisi;
  imuTasso: number | null;
  tariTasso: number | null;
  multeTasso: number | null;
};

export type ComuniRiscossioneSnapshot = {
  schemaVersion: 1;
  datasetId: typeof COMUNI_RISCOSSIONE_DATASET;
  version: string;
  metadata: {
    observedAt: string;
    downloadedAt: string;
    latestYear: number;
    years: number[];
    totalComuni: number;
    coverageByYear: unknown;
    license: string;
    sources: Array<{
      id: string;
      label: string;
      owner: string;
      url: string;
      license: string;
      observedAt?: string;
      downloadedAt?: string;
      bytes?: number;
      sha256?: string;
    }>;
    methodology: string;
  };
  nationalSummary: {
    latestYear: number;
    latest: Record<VoceTributo, TaxAggregate>;
    byYear: Record<string, Record<VoceTributo, TaxAggregate>>;
  };
  crisisComparison: {
    latestYear: number;
    latest: Record<StatoCrisi, CrisisStateBlock>;
    byYear: Record<string, Record<StatoCrisi, CrisisStateBlock>>;
    controlledByMacroArea: Array<{ gruppo: string; stati: Record<StatoCrisi, CrisisStateBlock> }>;
    controlledByPopulationBand: Array<{ gruppo: string; stati: Record<StatoCrisi, CrisisStateBlock> }>;
  };
  breakdowns: {
    latestYear: number;
    byRegion: Array<Record<string, unknown>>;
    byMacroArea: Array<Record<string, unknown>>;
    byPopulationBand: Array<Record<string, unknown>>;
    histograms: Record<
      VoceTributo,
      Record<"tutti" | "ordinari" | "crisi", Array<{ bin: string; count: number }>>
    >;
  };
  anomalies: ComuniRiscossioneAnomaly[];
  comuni: {
    latestYear: number;
    years: number[];
    taxTupleFormat: readonly ["accertato", "riscossoComp", "riscossoRes", "tassoComp"];
    columns: readonly string[];
    rows: unknown[][];
  };
};

const STATI = new Set<StatoCrisi>(["ordinario", "riequilibrio", "dissesto"]);
const VOCI = new Set<VoceTributo>(["imu", "tari", "multe", "totale3"]);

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

function taxAggregate(value: unknown, label: string): TaxAggregate {
  const row = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    comuniCount: num(row.comuniCount, `${label}.comuniCount`),
    accertato: num(row.accertato, `${label}.accertato`),
    riscossoComp: num(row.riscossoComp, `${label}.riscossoComp`),
    riscossoRes: num(row.riscossoRes, `${label}.riscossoRes`),
    riscossoTot: num(row.riscossoTot, `${label}.riscossoTot`),
    nonRiscossoComp: num(row.nonRiscossoComp, `${label}.nonRiscossoComp`),
    tassoCompPonderato: optionalNum(row.tassoCompPonderato, `${label}.tassoCompPonderato`),
    tassoCompMediano: optionalNum(row.tassoCompMediano, `${label}.tassoCompMediano`),
    p25: optionalNum(row.p25, `${label}.p25`),
    p75: optionalNum(row.p75, `${label}.p75`),
    iqr: optionalNum(row.iqr, `${label}.iqr`),
  };
}

function crisisBlock(value: unknown, label: string): CrisisStateBlock {
  const row = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    comuniTotali: num(row.comuniTotali, `${label}.comuniTotali`),
    rendicontoPresenti: num(row.rendicontoPresenti, `${label}.rendicontoPresenti`),
    rendicontoMancanti: num(row.rendicontoMancanti, `${label}.rendicontoMancanti`),
    imu: taxAggregate(row.imu, `${label}.imu`),
    tari: taxAggregate(row.tari, `${label}.tari`),
    multe: taxAggregate(row.multe, `${label}.multe`),
    totale3: taxAggregate(row.totale3, `${label}.totale3`),
  };
}

function parseTaxTuple(value: unknown): TaxTuple | null {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length !== 4) fail("tupla tributo non valida");
  return [num(value[0], "accertato"), num(value[1], "riscossoComp"), num(value[2], "riscossoRes"), num(value[3], "tassoComp")];
}

function readRow(row: unknown[], columns: readonly string[], index: number): Record<string, unknown> {
  if (!Array.isArray(row) || row.length !== columns.length) fail(`riga Comune ${index}: colonne incoerenti`);
  const out: Record<string, unknown> = {};
  columns.forEach((name, i) => {
    out[name] = row[i];
  });
  return out;
}

export function buildComuniListRows(snapshot: ComuniRiscossioneSnapshot): ComuniRiscossioneListRow[] {
  const { columns, rows } = snapshot.comuni;
  return rows.map((row, index) => {
    const item = readRow(row, columns, index);
    const imu = parseTaxTuple(item.imu);
    const tari = parseTaxTuple(item.tari);
    const multe = parseTaxTuple(item.multe);
    const stato = str(item.statoCrisi, "statoCrisi");
    if (!STATI.has(stato as StatoCrisi)) fail(`statoCrisi non valido: ${stato}`);
    return {
      istat: str(item.istat, "istat"),
      nome: str(item.nome, "nome"),
      provincia: item.provincia === null ? null : str(item.provincia, "provincia"),
      regione: str(item.regione, "regione"),
      macroArea: str(item.macroArea, "macroArea"),
      popolazione: optionalNum(item.popolazione, "popolazione"),
      fasciaPop: str(item.fasciaPop, "fasciaPop"),
      statoCrisi: stato as StatoCrisi,
      imuTasso: imu ? imu[3] : null,
      tariTasso: tari ? tari[3] : null,
      multeTasso: multe ? multe[3] : null,
    };
  });
}

export function assertComuniRiscossioneSnapshot(payload: unknown): ComuniRiscossioneSnapshot {
  const root = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  if (root.schemaVersion !== 1 || root.datasetId !== COMUNI_RISCOSSIONE_DATASET) fail("versione o dataset");
  const meta = (root.metadata && typeof root.metadata === "object" ? root.metadata : {}) as Record<string, unknown>;
  const totalComuni = num(meta.totalComuni, "metadata.totalComuni");
  const comuni = (root.comuni && typeof root.comuni === "object" ? root.comuni : {}) as Record<string, unknown>;
  const columns = comuni.columns;
  if (!Array.isArray(columns) || columns.length === 0) fail("comuni.columns mancante");
  const rows = comuni.rows;
  if (!Array.isArray(rows)) fail("comuni.rows mancante");
  if (rows.length !== totalComuni) fail("conteggio Comuni diverso da metadata.totalComuni");
  const expectedCols = [
    "istat",
    "nome",
    "provincia",
    "regione",
    "macroArea",
    "popolazione",
    "fasciaPop",
    "statoCrisi",
    "imu",
    "tari",
    "multe",
    "serieImu",
    "serieTari",
    "serieMulte",
  ];
  if (columns.length !== expectedCols.length || !expectedCols.every((name, i) => columns[i] === name)) {
    fail("schema colonne Comuni non riconosciuto");
  }

  const national = (root.nationalSummary && typeof root.nationalSummary === "object" ? root.nationalSummary : {}) as Record<
    string,
    unknown
  >;
  const latest = (national.latest && typeof national.latest === "object" ? national.latest : {}) as Record<string, unknown>;
  const nationalLatest: Record<VoceTributo, TaxAggregate> = {
    imu: taxAggregate(latest.imu, "nationalSummary.latest.imu"),
    tari: taxAggregate(latest.tari, "nationalSummary.latest.tari"),
    multe: taxAggregate(latest.multe, "nationalSummary.latest.multe"),
    totale3: taxAggregate(latest.totale3, "nationalSummary.latest.totale3"),
  };

  const crisis = (root.crisisComparison && typeof root.crisisComparison === "object" ? root.crisisComparison : {}) as Record<
    string,
    unknown
  >;
  const crisisLatest = (crisis.latest && typeof crisis.latest === "object" ? crisis.latest : {}) as Record<string, unknown>;
  const crisisLatestParsed: Record<StatoCrisi, CrisisStateBlock> = {
    ordinario: crisisBlock(crisisLatest.ordinario, "crisisComparison.latest.ordinario"),
    riequilibrio: crisisBlock(crisisLatest.riequilibrio, "crisisComparison.latest.riequilibrio"),
    dissesto: crisisBlock(crisisLatest.dissesto, "crisisComparison.latest.dissesto"),
  };

  const anomaliesRaw = Array.isArray(root.anomalies) ? root.anomalies : [];
  const anomalies: ComuniRiscossioneAnomaly[] = anomaliesRaw.map((item, index) => {
    const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const voce = str(row.voce, `anomalies[${index}].voce`);
    if (!VOCI.has(voce as VoceTributo) || voce === "totale3") fail(`anomalia voce non valida: ${voce}`);
    const stato = str(row.statoCrisi, `anomalies[${index}].statoCrisi`);
    if (!STATI.has(stato as StatoCrisi)) fail(`anomalia stato non valido: ${stato}`);
    return {
      anno: num(row.anno, `anomalies[${index}].anno`),
      istat: str(row.istat, `anomalies[${index}].istat`),
      nome: str(row.nome, `anomalies[${index}].nome`),
      regione: str(row.regione, `anomalies[${index}].regione`),
      statoCrisi: stato as StatoCrisi,
      voce: voce as Exclude<VoceTributo, "totale3">,
      accertato: num(row.accertato, `anomalies[${index}].accertato`),
      riscossoComp: num(row.riscossoComp, `anomalies[${index}].riscossoComp`),
      tassoComp: num(row.tassoComp, `anomalies[${index}].tassoComp`),
    };
  });

  for (let i = 0; i < Math.min(rows.length, 3); i += 1) {
    const sample = readRow(rows[i] as unknown[], columns as string[], i);
    parseTaxTuple(sample.imu);
    parseTaxTuple(sample.tari);
    parseTaxTuple(sample.multe);
    const stato = str(sample.statoCrisi, "statoCrisi");
    if (!STATI.has(stato as StatoCrisi)) fail("statoCrisi campione non valido");
  }

  const breakdowns = (root.breakdowns && typeof root.breakdowns === "object" ? root.breakdowns : {}) as Record<string, unknown>;

  return {
    schemaVersion: 1,
    datasetId: COMUNI_RISCOSSIONE_DATASET,
    version: str(root.version, "version"),
    metadata: {
      observedAt: str(meta.observedAt, "metadata.observedAt"),
      downloadedAt: str(meta.downloadedAt, "metadata.downloadedAt"),
      latestYear: num(meta.latestYear, "metadata.latestYear"),
      years: Array.isArray(meta.years) ? meta.years.map((y, i) => num(y, `metadata.years[${i}]`)) : fail("metadata.years"),
      totalComuni,
      coverageByYear: meta.coverageByYear ?? {},
      license: str(meta.license, "metadata.license"),
      sources: Array.isArray(meta.sources)
        ? meta.sources.map((source, i) => {
            const row = (source && typeof source === "object" ? source : {}) as Record<string, unknown>;
            return {
              id: str(row.id, `metadata.sources[${i}].id`),
              label: str(row.label, `metadata.sources[${i}].label`),
              owner: str(row.owner, `metadata.sources[${i}].owner`),
              url: str(row.url, `metadata.sources[${i}].url`),
              license: str(row.license, `metadata.sources[${i}].license`),
              observedAt: optionalStr(row.observedAt) ?? undefined,
              downloadedAt: optionalStr(row.downloadedAt) ?? undefined,
              bytes: optionalNum(row.bytes, `metadata.sources[${i}].bytes`) ?? undefined,
              sha256: optionalStr(row.sha256) ?? undefined,
            };
          })
        : fail("metadata.sources"),
      methodology: str(meta.methodology, "metadata.methodology"),
    },
    nationalSummary: {
      latestYear: num(national.latestYear, "nationalSummary.latestYear"),
      latest: nationalLatest,
      byYear:
        national.byYear && typeof national.byYear === "object"
          ? (national.byYear as Record<string, Record<VoceTributo, TaxAggregate>>)
          : fail("nationalSummary.byYear"),
    },
    crisisComparison: {
      latestYear: num(crisis.latestYear, "crisisComparison.latestYear"),
      latest: crisisLatestParsed,
      byYear:
        crisis.byYear && typeof crisis.byYear === "object"
          ? (crisis.byYear as Record<string, Record<StatoCrisi, CrisisStateBlock>>)
          : fail("crisisComparison.byYear"),
      controlledByMacroArea: Array.isArray(crisis.controlledByMacroArea)
        ? (crisis.controlledByMacroArea as Array<{ gruppo: string; stati: Record<StatoCrisi, CrisisStateBlock> }>)
        : [],
      controlledByPopulationBand: Array.isArray(crisis.controlledByPopulationBand)
        ? (crisis.controlledByPopulationBand as Array<{ gruppo: string; stati: Record<StatoCrisi, CrisisStateBlock> }>)
        : [],
    },
    breakdowns: {
      latestYear: num(breakdowns.latestYear, "breakdowns.latestYear"),
      byRegion: Array.isArray(breakdowns.byRegion) ? (breakdowns.byRegion as Array<Record<string, unknown>>) : [],
      byMacroArea: Array.isArray(breakdowns.byMacroArea) ? (breakdowns.byMacroArea as Array<Record<string, unknown>>) : [],
      byPopulationBand: Array.isArray(breakdowns.byPopulationBand)
        ? (breakdowns.byPopulationBand as Array<Record<string, unknown>>)
        : [],
      histograms:
        breakdowns.histograms && typeof breakdowns.histograms === "object"
          ? (breakdowns.histograms as ComuniRiscossioneSnapshot["breakdowns"]["histograms"])
          : ({} as ComuniRiscossioneSnapshot["breakdowns"]["histograms"]),
    },
    anomalies,
    comuni: {
      latestYear: num(comuni.latestYear, "comuni.latestYear"),
      years: Array.isArray(comuni.years) ? comuni.years.map((y, i) => num(y, `comuni.years[${i}]`)) : fail("comuni.years"),
      taxTupleFormat: ["accertato", "riscossoComp", "riscossoRes", "tassoComp"],
      columns: columns as string[],
      rows,
    },
  };
}

function optionalStr(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") fail("campo testo non valido");
  return value;
}