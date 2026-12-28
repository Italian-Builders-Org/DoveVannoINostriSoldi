import "server-only";

import { TRAINSTATS_MIN_MEASURED_RUNS } from "@/lib/trainstats/constants";
import { monthInRange, monthInYear, num, parseTrainstatsCsv } from "@/lib/trainstats/csv";
import { fetchTrainstatsText, loadTrainstatsManifest, trainstatsShardName } from "@/lib/trainstats/fetch";
import type { TrainstatsManifest } from "@/lib/trainstats/manifest";

export type TrainstatsBundleQuery = {
  year: string;
  categoria: string;
  monthFrom: number;
  monthTo: number;
};

export type TrainstatsKpiAgg = {
  corse_osservate: number;
  corse_con_misura: number;
  puntuali: number;
  in_ritardo: number;
  in_anticipo: number;
  non_effettuate: number;
  cancellate_tot: number;
  soppresse: number;
  minuti_ritardo_tot: number;
  minuti_anticipo_tot: number;
  ritardo_medio: number | null;
  scostamento_medio: number | null;
};

export type TrainstatsKpiBundle = Omit<TrainstatsKpiAgg, "minuti_anticipo_tot">;

export type TrainstatsHistogramBucket = {
  bucket: string;
  count: number;
};

export type TrainstatsStationPoint = {
  cod: string;
  nome: string;
  lat: number;
  lon: number;
  corse_osservate: number;
  corse_con_misura: number;
  in_ritardo: number;
  pct_ritardo: number | null;
  ritardo_medio: number | null;
  scostamento_medio: number | null;
  non_effettuate: number;
  cancellate_tot: number;
  lowSample: boolean;
};

export type TrainstatsOdRow = {
  cod_partenza: string;
  cod_arrivo: string;
  nome_partenza: string;
  nome_arrivo: string;
  corse_osservate: number;
  in_ritardo: number;
  pct_ritardo: number | null;
  ritardo_medio: number | null;
};

export type TrainstatsMonthlyPoint = {
  mese: string;
  corse_osservate: number;
  pct_ritardo: number | null;
  ritardo_medio: number | null;
};

export type TrainstatsBundle = {
  builtAt: string;
  pctMisureScartate: number | null;
  delayBucketLabels: string[];
  categories: string[];
  kpi: TrainstatsKpiBundle;
  histogram: TrainstatsHistogramBucket[];
  stations: TrainstatsStationPoint[];
  topStations: TrainstatsStationPoint[];
  topOd: TrainstatsOdRow[];
  monthly: TrainstatsMonthlyPoint[];
};

type Row = Record<string, string | null>;

type StationDim = Map<string, { lat: number; lon: number; nome: string }>;
type StationNames = Map<string, string>;

const KPI_SUM_FIELDS = [
  "corse_osservate",
  "corse_con_misura",
  "puntuali",
  "in_ritardo",
  "in_anticipo",
  "non_effettuate",
  "cancellate_tot",
  "soppresse",
  "minuti_ritardo_tot",
  "minuti_anticipo_tot",
] as const;

function emptyKpiAgg(): TrainstatsKpiAgg {
  return {
    corse_osservate: 0,
    corse_con_misura: 0,
    puntuali: 0,
    in_ritardo: 0,
    in_anticipo: 0,
    non_effettuate: 0,
    cancellate_tot: 0,
    soppresse: 0,
    minuti_ritardo_tot: 0,
    minuti_anticipo_tot: 0,
    ritardo_medio: null,
    scostamento_medio: null,
  };
}

function rowMatches(row: Row, query: TrainstatsBundleQuery): boolean {
  if (!monthInYear(row.mese, query.year)) return false;
  if (!monthInRange(row.mese, query.monthFrom, query.monthTo)) return false;
  const cat = String(row.categoria ?? "").trim();
  if (query.categoria && cat !== query.categoria) return false;
  return true;
}

function addKpi(target: TrainstatsKpiAgg, row: Row): void {
  for (const field of KPI_SUM_FIELDS) {
    target[field] += num(row[field]);
  }
}

function finalizeKpi(kpi: TrainstatsKpiAgg): void {
  kpi.ritardo_medio =
    kpi.corse_con_misura > 0 ? Math.round((kpi.minuti_ritardo_tot / kpi.corse_con_misura) * 100) / 100 : null;
  const net = kpi.minuti_ritardo_tot - kpi.minuti_anticipo_tot;
  kpi.scostamento_medio =
    kpi.corse_con_misura > 0 ? Math.round((net / kpi.corse_con_misura) * 100) / 100 : null;
}

function stripKpiAgg(agg: TrainstatsKpiAgg): TrainstatsKpiBundle {
  return {
    corse_osservate: agg.corse_osservate,
    corse_con_misura: agg.corse_con_misura,
    puntuali: agg.puntuali,
    in_ritardo: agg.in_ritardo,
    in_anticipo: agg.in_anticipo,
    non_effettuate: agg.non_effettuate,
    cancellate_tot: agg.cancellate_tot,
    soppresse: agg.soppresse,
    minuti_ritardo_tot: agg.minuti_ritardo_tot,
    ritardo_medio: agg.ritardo_medio,
    scostamento_medio: agg.scostamento_medio,
  };
}

async function loadStationLookups(manifest: TrainstatsManifest): Promise<{ dim: StationDim; names: StationNames }> {
  const [dimText, namesText] = await Promise.all([
    fetchTrainstatsText("stations_dim.csv"),
    fetchTrainstatsText(manifest.station_names_file ?? "station_names.csv"),
  ]);
  const dim: StationDim = new Map();
  for (const row of parseTrainstatsCsv(dimText)) {
    const cod = String(row.cod_stazione ?? "").trim();
    const lat = num(row.lat);
    const lon = num(row.lon);
    if (!cod || !lat || !lon) continue;
    dim.set(cod, { lat, lon, nome: String(row.nome_stazione ?? cod).trim() });
  }
  const names: StationNames = new Map();
  for (const row of parseTrainstatsCsv(namesText)) {
    const cod = String(row.cod_stazione ?? "").trim();
    if (!cod) continue;
    names.set(cod, String(row.nome_stazione ?? cod).trim());
  }
  return { dim, names };
}

function stationName(cod: string, names: StationNames, dim: StationDim): string {
  return names.get(cod) ?? dim.get(cod)?.nome ?? cod;
}

function toStationPoint(
  cod: string,
  agg: TrainstatsKpiAgg,
  names: StationNames,
  dim: StationDim,
): TrainstatsStationPoint | null {
  const coords = dim.get(cod);
  if (!coords) return null;
  const pct =
    agg.corse_con_misura > 0 ? Math.round((agg.in_ritardo / agg.corse_con_misura) * 1000) / 10 : null;
  finalizeKpi(agg);
  return {
    cod,
    nome: stationName(cod, names, dim),
    lat: coords.lat,
    lon: coords.lon,
    corse_osservate: agg.corse_osservate,
    corse_con_misura: agg.corse_con_misura,
    in_ritardo: agg.in_ritardo,
    pct_ritardo: pct,
    ritardo_medio: agg.ritardo_medio,
    scostamento_medio: agg.scostamento_medio,
    non_effettuate: agg.non_effettuate,
    cancellate_tot: agg.cancellate_tot,
    lowSample: agg.corse_con_misura > 0 && agg.corse_con_misura < TRAINSTATS_MIN_MEASURED_RUNS,
  };
}

export async function buildTrainstatsBundle(query: TrainstatsBundleQuery): Promise<TrainstatsBundle> {
  const manifest = await loadTrainstatsManifest();
  const { dim, names } = await loadStationLookups(manifest);

  const kpiFile = trainstatsShardName(
    "kpi_dettaglio_categoria.csv",
    query.year,
    manifest.year_sharded,
  );
  const histFile = trainstatsShardName(
    "hist_dettaglio_categoria.csv",
    query.year,
    manifest.year_sharded,
  );
  const stationsFile = trainstatsShardName(
    "stazioni_mese_categoria_nodo.csv",
    query.year,
    manifest.year_sharded,
  );
  const odFile = trainstatsShardName("od_dettaglio_categoria.csv", query.year, manifest.year_sharded);

  const [kpiText, histText, stationsText, odText] = await Promise.all([
    fetchTrainstatsText(kpiFile),
    fetchTrainstatsText(histFile),
    fetchTrainstatsText(stationsFile),
    fetchTrainstatsText(odFile),
  ]);

  const kpiRows = parseTrainstatsCsv(kpiText);
  const categories = [...new Set(kpiRows.map((r) => String(r.categoria ?? "").trim()).filter(Boolean))].sort();

  const kpiAgg = emptyKpiAgg();

  const monthlyMap = new Map<string, TrainstatsKpiAgg>();
  for (const row of kpiRows) {
    if (!rowMatches(row, query)) continue;
    addKpi(kpiAgg, row);
    const mese = String(row.mese ?? "");
    let monthAgg = monthlyMap.get(mese);
    if (!monthAgg) {
      monthAgg = emptyKpiAgg();
      monthlyMap.set(mese, monthAgg);
    }
    addKpi(monthAgg, row);
  }
  finalizeKpi(kpiAgg);
  const kpi = stripKpiAgg(kpiAgg);

  const monthly: TrainstatsMonthlyPoint[] = [...monthlyMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mese, agg]) => {
      finalizeKpi(agg);
      return {
        mese,
        corse_osservate: agg.corse_osservate,
        pct_ritardo:
          agg.corse_con_misura > 0
            ? Math.round((agg.in_ritardo / agg.corse_con_misura) * 1000) / 10
            : null,
        ritardo_medio: agg.ritardo_medio,
      };
    });

  const histMap = new Map<string, number>();
  for (const row of parseTrainstatsCsv(histText)) {
    if (!rowMatches(row, query)) continue;
    const bucket = String(row.bucket_ritardo_arrivo ?? "").trim();
    if (!bucket) continue;
    histMap.set(bucket, (histMap.get(bucket) ?? 0) + num(row.count));
  }
  const histogram: TrainstatsHistogramBucket[] = manifest.delay_bucket_labels.map((bucket) => ({
    bucket,
    count: histMap.get(bucket) ?? 0,
  }));

  const stationAgg = new Map<string, TrainstatsKpiAgg>();
  for (const row of parseTrainstatsCsv(stationsText)) {
    if (!rowMatches(row, query)) continue;
    const cod = String(row.cod_stazione ?? "").trim();
    if (!cod || !dim.has(cod)) continue;
    let agg = stationAgg.get(cod);
    if (!agg) {
      agg = emptyKpiAgg();
      stationAgg.set(cod, agg);
    }
    addKpi(agg, row);
  }

  const stations: TrainstatsStationPoint[] = [];
  for (const [cod, agg] of stationAgg) {
    const point = toStationPoint(cod, agg, names, dim);
    if (point) stations.push(point);
  }

  const topStations = [...stations]
    .filter((s) => s.corse_con_misura >= TRAINSTATS_MIN_MEASURED_RUNS)
    .sort((a, b) => (b.pct_ritardo ?? 0) - (a.pct_ritardo ?? 0))
    .slice(0, 10);

  const odAgg = new Map<string, TrainstatsKpiAgg>();
  for (const row of parseTrainstatsCsv(odText)) {
    if (!rowMatches(row, query)) continue;
    const dep = String(row.cod_partenza ?? "").trim();
    const arr = String(row.cod_arrivo ?? "").trim();
    if (!dep || !arr) continue;
    const key = `${dep}\0${arr}`;
    let agg = odAgg.get(key);
    if (!agg) {
      agg = emptyKpiAgg();
      odAgg.set(key, agg);
    }
    addKpi(agg, row);
  }

  const topOd: TrainstatsOdRow[] = [...odAgg.entries()]
    .map(([key, agg]) => {
      const [cod_partenza, cod_arrivo] = key.split("\0");
      finalizeKpi(agg);
      const measured = agg.corse_con_misura;
      return {
        cod_partenza,
        cod_arrivo,
        nome_partenza: stationName(cod_partenza, names, dim),
        nome_arrivo: stationName(cod_arrivo, names, dim),
        corse_osservate: agg.corse_osservate,
        in_ritardo: agg.in_ritardo,
        pct_ritardo:
          measured > 0 ? Math.round((agg.in_ritardo / measured) * 1000) / 10 : null,
        ritardo_medio: agg.ritardo_medio,
      };
    })
    .filter((row) => row.corse_osservate >= TRAINSTATS_MIN_MEASURED_RUNS)
    .sort((a, b) => (b.pct_ritardo ?? 0) - (a.pct_ritardo ?? 0))
    .slice(0, 12);

  return {
    builtAt: manifest.built_at_utc,
    pctMisureScartate: manifest.pct_misure_scartate ?? null,
    delayBucketLabels: manifest.delay_bucket_labels,
    categories,
    kpi,
    histogram,
    stations,
    topStations,
    topOd,
    monthly,
  };
}