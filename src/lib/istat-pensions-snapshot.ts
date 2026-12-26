import "server-only";

import { join } from "node:path";

import {
  validateIstatPensionsBundleFromDigest,
  type IstatPensionBenefitObservation,
  type IstatPensionerObservation,
  type IstatPensionsData,
  type IstatPensionsMetadata,
} from "@/lib/data/istat-pensions-contract";
import { readJsonSnapshot, readJsonSnapshotWithDigest } from "@/lib/data/read-json-snapshot";

// La lettura runtime evita di inferire i tipi di tutte le righe durante il build.
// I percorsi letterali consentono a Next di includere gli snapshot nel deploy.
const DATA_PATH = join(
  process.cwd(),
  "src/data/generated/istat-pensions-2012-2022.data.json",
);
const METADATA_PATH = join(
  process.cwd(),
  "src/data/generated/istat-pensions-2012-2022.meta.json",
);

const rawData = readJsonSnapshotWithDigest(DATA_PATH, 16 * 1024 * 1024);
const rawMetadata = readJsonSnapshot(METADATA_PATH, 256 * 1024);
const validated = validateIstatPensionsBundleFromDigest(
  rawData.value,
  rawData.bytes,
  rawData.sha256,
  rawMetadata,
);

export const istatPensionsData: IstatPensionsData = validated.data;
export const istatPensionsMetadata: IstatPensionsMetadata = validated.metadata;

export type IstatPensionSource = Readonly<{
  id: string;
  title: string;
  url: string;
  sha256: string;
  observedAt: string;
  period: Readonly<{ from: 2012; to: 2022 }>;
}>;

export const istatPensionsSources: readonly IstatPensionSource[] = [
  istatPensionsMetadata.source.assets.pensionBenefits,
  istatPensionsMetadata.source.assets.pensioners,
].map((asset) => ({
  id: asset.id,
  title: asset.title,
  url: asset.url,
  sha256: asset.sha256,
  observedAt: asset.observedAt,
  period: asset.referencePeriod,
}));

export const istatPensionsSnapshot = { ...validated, sources: istatPensionsSources };

/** Mantiene il default nazionale delle query esistenti; il dettaglio territoriale va richiesto. */
export type IstatPensionsQuery = Readonly<{
  year?: number;
  territory?: string;
}>;

export const ISTAT_PENSIONS_DEFAULT_TERRITORY = "IT";

const ISTAT_PENSION_TERRITORY_CODES = new Set(istatPensionsData.territories.map((entry) => entry.code));

export type IstatPensionsQueryResult = Readonly<{
  datasetId: "istat-pensions";
  period: Readonly<{ from: 2012; to: 2022 }>;
  territory: string;
  territories: IstatPensionsData["territories"];
  territorialIdentities: IstatPensionsData["territorialIdentities"];
  territorialNotes: IstatPensionsData["territorialNotes"];
  pensionBenefits: readonly IstatPensionBenefitObservation[];
  pensioners: readonly IstatPensionerObservation[];
  sources: readonly IstatPensionSource[];
  provenance: Readonly<{
    owner: "Istat";
    sourceLockSha256: string;
    assets: IstatPensionsMetadata["source"]["assets"];
  }>;
  caveats: IstatPensionsData["caveats"];
}>;

const SHARED_PROVENANCE = {
  owner: istatPensionsMetadata.source.owner,
  sourceLockSha256: istatPensionsMetadata.integrity.sourceLockSha256,
  assets: istatPensionsMetadata.source.assets,
} as const;

type IstatPensionsIndex = {
  benefitsByTerritory: Map<string, IstatPensionBenefitObservation[]>;
  benefitsByTerritoryYear: Map<string, IstatPensionBenefitObservation[]>;
  pensionersByTerritory: Map<string, IstatPensionerObservation[]>;
  pensionersByTerritoryYear: Map<string, IstatPensionerObservation[]>;
};

let cachedIndex: IstatPensionsIndex | null = null;
const queryResultCache = new Map<string, IstatPensionsQueryResult>();
const EMPTY_BENEFITS: readonly IstatPensionBenefitObservation[] = [];
const EMPTY_PENSIONERS: readonly IstatPensionerObservation[] = [];

function getIndex(): IstatPensionsIndex {
  if (cachedIndex) return cachedIndex;
  const benefitsByTerritory = new Map<string, IstatPensionBenefitObservation[]>();
  const benefitsByTerritoryYear = new Map<string, IstatPensionBenefitObservation[]>();
  const bObs = istatPensionsData.pensionBenefits.observations;
  for (let i = 0; i < bObs.length; i += 1) {
    const row = bObs[i]!;
    let byT = benefitsByTerritory.get(row.territory);
    if (!byT) {
      byT = [];
      benefitsByTerritory.set(row.territory, byT);
    }
    byT.push(row);
    const tyKey = `${row.territory}|${row.year}`;
    let byTY = benefitsByTerritoryYear.get(tyKey);
    if (!byTY) {
      byTY = [];
      benefitsByTerritoryYear.set(tyKey, byTY);
    }
    byTY.push(row);
  }
  const pensionersByTerritory = new Map<string, IstatPensionerObservation[]>();
  const pensionersByTerritoryYear = new Map<string, IstatPensionerObservation[]>();
  const pObs = istatPensionsData.pensioners.observations;
  for (let i = 0; i < pObs.length; i += 1) {
    const row = pObs[i]!;
    let byT = pensionersByTerritory.get(row.territory);
    if (!byT) {
      byT = [];
      pensionersByTerritory.set(row.territory, byT);
    }
    byT.push(row);
    const tyKey = `${row.territory}|${row.year}`;
    let byTY = pensionersByTerritoryYear.get(tyKey);
    if (!byTY) {
      byTY = [];
      pensionersByTerritoryYear.set(tyKey, byTY);
    }
    byTY.push(row);
  }
  cachedIndex = {
    benefitsByTerritory,
    benefitsByTerritoryYear,
    pensionersByTerritory,
    pensionersByTerritoryYear,
  };
  return cachedIndex;
}

function normalizeYear(year: number | undefined): number | undefined {
  if (year === undefined) return undefined;
  if (!Number.isInteger(year) || year < 2012 || year > 2022) {
    throw new RangeError("L'anno ISTAT pensioni deve essere un intero tra 2012 e 2022");
  }
  return year;
}

function normalizeTerritory(territory: string | undefined): string {
  const code = (territory ?? ISTAT_PENSIONS_DEFAULT_TERRITORY).toUpperCase();
  if (!ISTAT_PENSION_TERRITORY_CODES.has(code)) {
    throw new RangeError("Territorio non riconosciuto: usare un codice fra quelli pubblicati dallo snapshot");
  }
  return code;
}

export function queryIstatPensions(query: IstatPensionsQuery = {}): IstatPensionsQueryResult {
  const year = normalizeYear(query.year);
  const territory = normalizeTerritory(query.territory);
  const cacheKey = year === undefined ? territory : `${territory}|${year}`;
  const cached = queryResultCache.get(cacheKey);
  if (cached) return cached;
  const index = getIndex();
  const pensionBenefits = year === undefined
    ? (index.benefitsByTerritory.get(territory) ?? EMPTY_BENEFITS)
    : (index.benefitsByTerritoryYear.get(cacheKey) ?? EMPTY_BENEFITS);
  const pensioners = year === undefined
    ? (index.pensionersByTerritory.get(territory) ?? EMPTY_PENSIONERS)
    : (index.pensionersByTerritoryYear.get(cacheKey) ?? EMPTY_PENSIONERS);
  const result: IstatPensionsQueryResult = {
    datasetId: "istat-pensions",
    period: istatPensionsData.period,
    territory,
    territories: istatPensionsData.territories,
    territorialIdentities: istatPensionsData.territorialIdentities,
    territorialNotes: istatPensionsData.territorialNotes,
    pensionBenefits,
    pensioners,
    sources: istatPensionsSources,
    provenance: SHARED_PROVENANCE,
    caveats: istatPensionsData.caveats,
  };
  queryResultCache.set(cacheKey, result);
  return result;
}
