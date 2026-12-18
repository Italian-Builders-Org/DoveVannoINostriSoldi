/**
 * Contract of the Superbonus study (scripts/etl/superbonus.py).
 *
 * The reader refuses a payload whose sums do not hold: in every area the four
 * building types must equal the totals, and in every report the regions must
 * equal the national page, to the building and to the cent. Amounts are euro
 * cents. A refused snapshot is never shown.
 */

export type BuildingKind = "condomini" | "unifamiliari" | "indipendenti" | "a9";
export type TypeFigures = { buildings: number; investmentCents: number; admittedCents: number; concludedCents: number };
export type Area = TypeFigures & {
  name: string;
  deductionsCents: number;
  types: Record<BuildingKind, TypeFigures>;
  population?: number;
};
export type Report = { date: string; national: Area; regions: (Area & { population: number })[] };
export type Totals = TypeFigures & { deductionsCents: number };
export type SeriesPoint = { date: string; national: Totals; regions: Record<string, { deductionsCents: number; buildings: number }> };
export type SourceReport = { date: string; label: string; url: string; sha256: string; bytes: number };
export type FraudDocument = { date: string; label: string; url: string; sha256: string; bytes: number };
export type FraudShare = { kind: string; label: string; pct: number };
/** Two written statements of the Agenzia delle Entrate to Parliament; both cover all building bonuses. */
export type Frauds = {
  /** 2 March 2023: irregular credits found with the Guardia di Finanza, and their split by bonus. */
  irregular: FraudDocument & { totalCents: number; seizedCents: number; suspendedCents: number; investigatingCents: number; shares: FraudShare[] };
  /** 29 October 2025: credits blocked by preventive checks over a period of years. */
  blocked: FraudDocument & { fromYear: number; toYear: number; communicationsMillions: number; atLeastCents: number };
};
export type SuperbonusSnapshot = {
  schemaVersion: 1;
  datasetId: "superbonus";
  version: string;
  observedAt: string;
  /** First and latest report in full. */
  reports: Report[];
  /** Every monthly report: national totals and regional deductions. */
  series: SeriesPoint[];
  frauds: Frauds;
  population: { label: string; referenceDate: string; url: string; sha256: string; total: number };
  sources: { page: string; owner: string; reports: SourceReport[] };
};

export const KINDS: readonly BuildingKind[] = ["condomini", "unifamiliari", "indipendenti", "a9"];
export const KIND_LABEL: Record<BuildingKind, string> = {
  condomini: "Condomini",
  unifamiliari: "Case unifamiliari",
  indipendenti: "Unità indipendenti in edifici plurifamiliari",
  a9: "Castelli e palazzi storici aperti al pubblico (A/9)",
};
const FIGURES = ["buildings", "investmentCents", "admittedCents", "concludedCents"] as const;
const ENEA = "https://www.efficienzaenergetica.enea.it/";
const ADE = "https://www.agenziaentrate.gov.it/";

function fail(message: string): never {
  throw new Error(`Snapshot Superbonus non valido: ${message}`);
}

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function checkArea(area: Area, where: string) {
  if (!area || typeof area.name !== "string" || !area.name) fail(`${where}: nome`);
  const label = `${where} ${area.name}`;
  if (![...FIGURES, "deductionsCents"].every((key) => isCount(area[key as keyof TypeFigures]))) fail(`${label}: importi`);
  for (const kind of KINDS) {
    if (!FIGURES.every((key) => isCount(area.types?.[kind]?.[key]))) fail(`${label}: tipo ${kind}`);
  }
  for (const key of FIGURES) {
    if (sum(KINDS.map((kind) => area.types[kind][key])) !== area[key]) fail(`${label}: tipi di edificio diversi dal totale (${key})`);
  }
  if (!(area.concludedCents <= area.admittedCents && area.admittedCents <= area.investmentCents)) fail(`${label}: conclusi oltre gli ammessi`);
}

export function assertSuperbonusSnapshot(value: unknown): SuperbonusSnapshot {
  const data = value as SuperbonusSnapshot;
  if (!data || typeof data !== "object" || data.schemaVersion !== 1 || data.datasetId !== "superbonus") fail("intestazione");
  const sources = data.sources?.reports;
  if (!Array.isArray(data.reports) || data.reports.length !== 2 || !Array.isArray(sources) || sources.length < 2) fail("fonti");
  if (typeof data.sources.page !== "string" || !data.sources.page.startsWith(ENEA)) fail("fonti");
  sources.forEach((source, index) => {
    if (!source.url?.startsWith(ENEA) || !/^[0-9a-f]{64}$/u.test(source.sha256)) fail("fonti");
    if (index > 0 && !(sources[index - 1].date < source.date)) fail("fonti");
  });
  if (data.reports[0].date !== sources[0].date || data.reports[1].date !== sources.at(-1)!.date) fail("fonti");
  const population = data.population;
  if (!population || !isCount(population.total) || population.total === 0 || !/^[0-9a-f]{64}$/u.test(population.sha256)) fail("popolazione");
  const names = data.reports[0].regions.map((region) => region.name);
  for (const report of data.reports) {
    checkArea(report.national, report.date);
    if (!Array.isArray(report.regions) || report.regions.map((region) => region.name).join("|") !== names.join("|")) fail(`${report.date}: regioni`);
    for (const region of report.regions) {
      checkArea(region, report.date);
      if (!isCount(region.population) || region.population === 0) fail(`${report.date} ${region.name}: popolazione`);
    }
    if (sum(report.regions.map((region) => region.population)) !== population.total) fail(`${report.date}: popolazione diversa dal totale`);
    for (const key of [...FIGURES, "deductionsCents"] as const) {
      if (sum(report.regions.map((region) => region[key])) !== report.national[key]) fail(`${report.date}: somma delle regioni diversa dal nazionale (${key})`);
    }
    for (const kind of KINDS) {
      for (const key of FIGURES) {
        if (sum(report.regions.map((region) => region.types[kind][key])) !== report.national.types[kind][key]) {
          fail(`${report.date}: somma delle regioni diversa dal nazionale (${kind}.${key})`);
        }
      }
    }
  }
  checkSeries(data, names);
  checkFrauds(data.frauds);
  return data;
}

function checkFrauds(frauds: Frauds) {
  const { irregular, blocked } = frauds ?? ({} as Frauds);
  for (const doc of [irregular, blocked]) {
    if (!doc || !doc.url?.startsWith(ADE) || !/^[0-9a-f]{64}$/u.test(doc.sha256) || !/^\d{4}-\d{2}-\d{2}$/u.test(doc.date)) fail("frodi: fonte");
  }
  const parts = [irregular.seizedCents, irregular.suspendedCents, irregular.investigatingCents];
  if (![...parts, irregular.totalCents].every(isCount) || sum(parts) !== irregular.totalCents) fail("frodi: voci diverse dal totale");
  const shares = irregular.shares;
  if (!Array.isArray(shares) || !shares.length || !shares.every((row) => isCount(row.pct) && row.kind && row.label)) fail("frodi: quote");
  if (sum(shares.map((row) => row.pct)) !== 100 || !["superbonus", "facciate"].every((kind) => shares.some((row) => row.kind === kind))) fail("frodi: quote diverse da 100");
  if (![blocked.fromYear, blocked.toYear, blocked.communicationsMillions, blocked.atLeastCents].every(isCount) || blocked.fromYear > blocked.toYear) {
    fail("frodi: crediti bloccati");
  }
}

/** Share of irregular credits by bonus, as published, with bar widths relative to the largest. */
export function fraudShares(data: SuperbonusSnapshot) {
  const shares = data.frauds.irregular.shares;
  const max = Math.max(...shares.map((row) => row.pct));
  return shares.map((row) => ({ ...row, widthPct: (100 * row.pct) / max }));
}

function checkSeries(data: SuperbonusSnapshot, names: string[]) {
  const series = data.series;
  if (!Array.isArray(series) || series.length !== data.sources.reports.length) fail("serie mensile");
  series.forEach((point, index) => {
    if (point.date !== data.sources.reports[index].date) fail("serie mensile: date diverse dalle fonti");
    if (![...FIGURES, "deductionsCents"].every((key) => isCount(point.national?.[key as keyof Totals]))) fail(`serie mensile ${point.date}`);
    // jsonb reorders object keys, so compare the set of regions, not their order.
    if (Object.keys(point.regions ?? {}).sort().join("|") !== [...names].sort().join("|")) fail(`serie mensile ${point.date}: regioni`);
    const regions = Object.values(point.regions);
    if (!regions.every((region) => isCount(region.deductionsCents) && isCount(region.buildings))) fail(`serie mensile ${point.date}: valori`);
    if (sum(regions.map((region) => region.deductionsCents)) !== point.national.deductionsCents) fail(`serie mensile ${point.date}: somma delle regioni`);
    if (sum(regions.map((region) => region.buildings)) !== point.national.buildings) fail(`serie mensile ${point.date}: somma degli edifici`);
  });
  for (const [report, point] of [[data.reports[0], series[0]], [data.reports[1], series.at(-1)!]] as const) {
    for (const key of [...FIGURES, "deductionsCents"] as const) {
      if (report.national[key] !== point.national[key]) fail(`serie mensile ${point.date}: diversa dal report completo`);
    }
    for (const region of report.regions) {
      if (point.regions[region.name]?.deductionsCents !== region.deductionsCents) fail(`serie mensile ${point.date}: diversa dal report completo`);
    }
  }
}

/** National totals month by month. */
export function monthlySeries(data: SuperbonusSnapshot) {
  return data.series.map((point) => ({ date: point.date, ...point.national }));
}

export const latest = (data: SuperbonusSnapshot): Report => data.reports[data.reports.length - 1];
const round2 = (value: number) => Math.round(value * 100) / 100;

export type RegionRow = Area & {
  population: number;
  deductionsPerResidentEur: number;
  buildingsPer1000: number;
  /** Deductions over concluded works: above 1 because most of the works earned 110%. */
  deductionsRatio: number;
  condominiInvestmentPct: number;
  deductionsChangeCents: number;
  widthPct: number;
};

/** Regions of the latest report by deductions per resident, with the change since the first report. */
export function regionRows(data: SuperbonusSnapshot): RegionRow[] {
  const first = new Map(data.reports[0].regions.map((region) => [region.name, region]));
  const rows = latest(data).regions.map((region) => ({
    ...region,
    deductionsPerResidentEur: round2(region.deductionsCents / 100 / region.population),
    buildingsPer1000: round2((1000 * region.buildings) / region.population),
    deductionsRatio: region.concludedCents ? region.deductionsCents / region.concludedCents : 0,
    condominiInvestmentPct: region.investmentCents ? (100 * region.types.condomini.investmentCents) / region.investmentCents : 0,
    deductionsChangeCents: region.deductionsCents - (first.get(region.name)?.deductionsCents ?? 0),
    widthPct: 0,
  }));
  const max = Math.max(...rows.map((row) => row.deductionsPerResidentEur));
  return rows
    .map((row) => ({ ...row, widthPct: max ? (100 * row.deductionsPerResidentEur) / max : 0 }))
    .sort((a, b) => b.deductionsPerResidentEur - a.deductionsPerResidentEur || a.name.localeCompare(b.name, "it"));
}

export type TypeRow = TypeFigures & { kind: BuildingKind; buildingsPct: number; investmentPct: number; averageEur: number | null };

/** National figures by building type in the latest report: shares and average investment per building. */
export function typeRows(data: SuperbonusSnapshot): TypeRow[] {
  const national = latest(data).national;
  return KINDS.map((kind) => {
    const figures = national.types[kind];
    return {
      kind,
      ...figures,
      buildingsPct: national.buildings ? (100 * figures.buildings) / national.buildings : 0,
      investmentPct: national.investmentCents ? (100 * figures.investmentCents) / national.investmentCents : 0,
      averageEur: figures.buildings ? round2(figures.investmentCents / 100 / figures.buildings) : null,
    };
  });
}

/** National change from the first report to the latest. */
export function nationalChange(data: SuperbonusSnapshot) {
  const from = data.reports[0];
  const to = latest(data);
  return {
    from: from.date,
    to: to.date,
    buildings: to.national.buildings - from.national.buildings,
    investmentCents: to.national.investmentCents - from.national.investmentCents,
    concludedCents: to.national.concludedCents - from.national.concludedCents,
    deductionsCents: to.national.deductionsCents - from.national.deductionsCents,
  };
}
