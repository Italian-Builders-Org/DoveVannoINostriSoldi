import raw from "../data/generated/ex-ilva-ambiente.json" with { type: "json" };

/**
 * Contract of scripts/etl/ex_ilva_ambiente.py: steel, PM10 and declared
 * emissions share only the year. A refused file is never shown.
 */
export type SteelValue = { year: number; mt: number; measure: string; basis: "direct" | "cited"; sourceId: string; page: string };
export type Pm10Value = { year: number; mean: number; days: number };
export type EmissionValue = { year: number; value: number; method: string | null };
export type AmbienteSource = { id: string; label: string; owner: string; url: string; license: string };
export type ExIlvaAmbiente = {
  version: string;
  observedAt: string;
  money: null;
  steel: { unit: "Mt"; values: SteelValue[] };
  pm10: {
    unit: "µg/m³";
    minCoverage: number;
    limit: { value: number; sourceId: string };
    sourceId: string;
    stations: { id: string; name: string; values: Pm10Value[]; short: { year: number; days: number; reason?: string }[] }[];
  };
  emissions: { sourceId: string; series: { id: string; label: string; unit: string; values: EmissionValue[] }[] };
  sources: AmbienteSource[];
};

function fail(message: string): never {
  throw new Error(`Dati ambientali ex Ilva non validi: ${message}`);
}

function ordered(label: string, years: number[]): void {
  if (!years.length || years.some((year, i) => !Number.isInteger(year) || (i > 0 && year <= years[i - 1]))) fail(`${label}: anni assenti, ripetuti o non ordinati`);
}

export function assertExIlvaAmbiente(value: unknown): ExIlvaAmbiente {
  const data = value as ExIlvaAmbiente;
  if (!data || typeof data !== "object" || data.money !== null || data.steel?.unit !== "Mt" || data.pm10?.unit !== "µg/m³") fail("schema inatteso");
  const sources = new Set(data.sources.map((s) => s.id));
  if (data.sources.some((s) => !s.url.startsWith("https://") || !s.license)) fail("fonte incompleta");
  for (const id of [data.pm10.sourceId, data.pm10.limit.sourceId, data.emissions.sourceId, ...data.steel.values.map((v) => v.sourceId)]) {
    if (!sources.has(id)) fail(`fonte ${id} non dichiarata`);
  }
  ordered("acciaio", data.steel.values.map((v) => v.year));
  if (data.steel.values.some((v) => !(v.mt > 0) || (v.basis !== "direct" && v.basis !== "cited"))) fail("acciaio: valore o base");
  for (const station of data.pm10.stations) {
    ordered(station.id, station.values.map((v) => v.year));
    if (station.values.some((v) => !(v.mean > 0) || v.days < data.pm10.minCoverage * 365)) fail(`${station.id}: media senza copertura`);
  }
  for (const series of data.emissions.series) {
    ordered(series.id, series.values.map((v) => v.year));
    if (series.values.some((v) => !(v.value >= 0))) fail(`${series.id}: valore negativo`);
  }
  return data;
}

export const EX_ILVA_AMBIENTE = assertExIlvaAmbiente(raw);

/** Steel of the last documented year: the animation must not invent the years between two figures. */
export function lastDocumentedSteel(values: SteelValue[], year: number): number {
  return values.findLast((v) => v.year <= year)?.mt ?? 0;
}
