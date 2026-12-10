import "server-only";

import { ArtifactCache } from "@/lib/data/artifact-cache";

import type { IpaEntity } from "@/lib/ipa";
import { istatMunicipalityCodeAliases } from "@/lib/istat-municipality-code-aliases";
import type { OpenCivitasMunicipality, OpenCivitasSnapshot } from "@/lib/data/opencivitas-contract";
import type { PnrrChildcareMeta } from "@/lib/data/pnrr-childcare-contract";
import type { MefIrpefQueryResult, MefIrpefTerritoryRecord } from "@/lib/mef-irpef-snapshot";
import {
  getSiopeMunicipalityDetail,
  getSiopeMunicipalityPeerObservations,
  type SiopeMunicipalityDetail,
} from "@/lib/siope-municipality-detail";
import { getSiopeMunicipalSnapshot } from "@/lib/siope-snapshot";
import {
  eurosPerSquareKilometreCents,
  getMunicipalityGeographyByIstatCode,
  populationBand,
  surfaceBand,
  type MunicipalityGeography,
} from "@/lib/municipality-geography";

export type ProfileUnavailableReason = "outside_source_scope" | "no_matching_record";

export type ProfileSection<T> =
  | Readonly<{ status: "available"; data: T }>
  | Readonly<{ status: "out_of_scope" | "not_found"; reason: ProfileUnavailableReason; message: string }>;

export type MunicipalityFinancialProfile = Readonly<{
  identifiers: Readonly<{
    codiceIpa: string;
    taxCode: string;
    /** Code under which MEF publishes the Comune: other pre-2026 sources join on it. */
    istatCode: string | null;
    /** Current ISTAT code of the same Comune; differs from istatCode for Sardinia after 2026. */
    currentIstatCode: string | null;
    joinMethod: "exact_official_identifiers";
  }>;
  siope: Readonly<{
    status: "available";
    data: SiopeMunicipalityDetail;
    methodology: ReturnType<typeof getSiopeMunicipalSnapshot>["methodology"];
    sources: readonly Readonly<{ year: number; url: string; observedAt: string }>[];
    peerBenchmark: MunicipalityPeerBenchmark | null;
  }>;
  irpef: ProfileSection<Readonly<{
    period: MefIrpefQueryResult["period"];
    record: MefIrpefTerritoryRecord;
    methodology: MefIrpefQueryResult["methodology"];
    source: MefIrpefQueryResult["provenance"]["source"];
  }>>;
  openCivitas: ProfileSection<Readonly<{
    referenceYear: number;
    publishedAt: string;
    record: OpenCivitasMunicipality;
    methodology: OpenCivitasSnapshot["methodology"];
    source: OpenCivitasSnapshot["source"];
    geography: MunicipalityGeography | null;
    historicalPerSquareKmCents: number | null;
    standardPerSquareKmCents: number | null;
    differencePerSquareKmCents: number | null;
  }>>;
  pnrrChildcare: Readonly<{
    status: "available";
    data: Readonly<{
      referenceDate: string;
      submeasure: Readonly<{ code: string; label: string }>;
      totalProjects: number;
      knownTotalFundingCents: number;
      projectsWithKnownFunding: number;
      projects: readonly Readonly<{
        cup: string;
        title: string;
        progress: string | null;
        phase: string | null;
        totalFundingCents: number | null;
      }>[];
      methodology: PnrrChildcareMeta["methodology"];
      source: PnrrChildcareMeta["source"];
    }>;
  }>;
}>;

export type MunicipalityPeerBenchmark = Readonly<{
  year: number;
  populationYear: number | null;
  peers: number;
  criteria: readonly string[];
  fallbackLevel: number;
  taxCodes: readonly string[];
  perSquareKmCents: Readonly<{ p25: number; median: number; p75: number }>;
  perCapitaCents: Readonly<{ p25: number; median: number; p75: number }> | null;
  /** Median share of each SIOPE title over peer totals (0 to 1). Keys are title codes. */
  titleShares: Readonly<Record<string, Readonly<{ p25: number; median: number; p75: number }>>> | null;
}>;

type PeerObservation = ReturnType<typeof getSiopeMunicipalityPeerObservations>[number];
type QuantileTriple = Readonly<{ p25: number; median: number; p75: number }>;

const TITLE_ORDER = ["0", "1", "2", "3", "4", "5", "7"] as const;
const STAGE_CRITERIA = [
  ["fascia di popolazione", "fascia di superficie", "zona altimetrica", "urbanizzazione", "litoraneità e insularità"],
  ["fascia di popolazione", "fascia di superficie", "zona altimetrica", "urbanizzazione"],
  ["fascia di popolazione", "fascia di superficie", "zona altimetrica"],
  ["fascia di popolazione", "fascia di superficie"],
  // Grandi città: poche osservazioni per fascia stretta; confrontiamo i comuni da 250.000+ abitanti.
  ["grandi città (250.000 abitanti o più)"],
  ["fascia di popolazione"],
] as const;
const STAGE_MIN_PEERS = [10, 10, 10, 10, 5, 10] as const;

type PreparedBucketStats = Readonly<{
  taxCodes: readonly string[];
  sortedPerSqKm: Float64Array;
  sortedPerCapita: Float64Array;
  titleCount: number;
  sortedTitleShares: readonly Float64Array[];
}>;

type PeerBucket = {
  items: PeerObservation[];
  indexByTaxCode: Map<string, number>;
  hasDuplicateTaxCode: boolean;
  prepared: PreparedBucketStats | null;
};

type PeerStageIndex = Readonly<{
  stage0: Map<string, PeerBucket>;
  stage1: Map<string, PeerBucket>;
  stage2: Map<string, PeerBucket>;
  stage3: Map<string, PeerBucket>;
  stage4LargeCities: PeerBucket;
  stage5: Map<string, PeerBucket>;
}>;

const peerStageIndexCache = new Map<string, PeerStageIndex>();

function createPeerBucket(): PeerBucket {
  return {
    items: [],
    indexByTaxCode: new Map(),
    hasDuplicateTaxCode: false,
    prepared: null,
  };
}

function addToBucket(bucket: PeerBucket, item: PeerObservation): void {
  const idx = bucket.items.length;
  bucket.items.push(item);
  if (bucket.indexByTaxCode.has(item.taxCode)) {
    bucket.hasDuplicateTaxCode = true;
  } else {
    bucket.indexByTaxCode.set(item.taxCode, idx);
  }
}

function addToMapBucket(map: Map<string, PeerBucket>, key: string, item: PeerObservation): void {
  let bucket = map.get(key);
  if (!bucket) {
    bucket = createPeerBucket();
    map.set(key, bucket);
  }
  addToBucket(bucket, item);
}

function getPeerStageIndex(year: number, populationYear: number | null): PeerStageIndex {
  const indexKey = `${year}\0${populationYear === null ? "N" : populationYear}`;
  let cached = peerStageIndexCache.get(indexKey);
  if (cached) return cached;

  const all = getSiopeMunicipalityPeerObservations(year);
  const stage0 = new Map<string, PeerBucket>();
  const stage1 = new Map<string, PeerBucket>();
  const stage2 = new Map<string, PeerBucket>();
  const stage3 = new Map<string, PeerBucket>();
  const stage4LargeCities = createPeerBucket();
  const stage5 = new Map<string, PeerBucket>();

  for (let i = 0; i < all.length; i += 1) {
    const item = all[i]!;
    const g = item.geography;
    if (g.populationYear !== populationYear) continue;
    const pBand = populationBand(g.residentPopulation) ?? "N";
    const sBand = surfaceBand(g.surfaceSquareMetres) ?? "N";
    const alt = g.altimetricZone === null ? "N" : String(g.altimetricZone);
    const urb = g.degreeUrbanization === null ? "N" : String(g.degreeUrbanization);
    const k3 = `${pBand}\0${sBand}`;
    const k2 = `${k3}\0${alt}`;
    const k1 = `${k2}\0${urb}`;
    const k0 = `${k1}\0${g.coastal ? "1" : "0"}${g.island ? "1" : "0"}`;

    addToMapBucket(stage0, k0, item);
    addToMapBucket(stage1, k1, item);
    addToMapBucket(stage2, k2, item);
    addToMapBucket(stage3, k3, item);
    if ((g.residentPopulation ?? 0) >= 250_000) {
      addToBucket(stage4LargeCities, item);
    }
    addToMapBucket(stage5, pBand, item);
  }

  cached = { stage0, stage1, stage2, stage3, stage4LargeCities, stage5 };
  peerStageIndexCache.set(indexKey, cached);
  return cached;
}

function prepareBucketStats(bucket: PeerBucket): PreparedBucketStats {
  if (bucket.prepared !== null) return bucket.prepared;
  const items = bucket.items;
  const count = items.length;
  const taxCodes = new Array<string>(count);
  const perSqKm = new Float64Array(count);
  let perCapitaCount = 0;
  let titleCount = 0;

  for (let i = 0; i < count; i += 1) {
    const item = items[i]!;
    taxCodes[i] = item.taxCode;
    perSqKm[i] = item.perSquareKmCents;
    if (item.perCapitaCents !== null) perCapitaCount += 1;
    if (item.titleCents && item.totalCents > 0 && item.titleCents.length === TITLE_ORDER.length) {
      titleCount += 1;
    }
  }
  perSqKm.sort();

  const perCapita = new Float64Array(perCapitaCount);
  const titleShares = Array.from({ length: TITLE_ORDER.length }, () => new Float64Array(titleCount));
  let pcCursor = 0;
  let titleCursor = 0;

  for (let i = 0; i < count; i += 1) {
    const item = items[i]!;
    if (item.perCapitaCents !== null) {
      perCapita[pcCursor] = item.perCapitaCents;
      pcCursor += 1;
    }
    if (item.titleCents && item.totalCents > 0 && item.titleCents.length === TITLE_ORDER.length) {
      const total = item.totalCents;
      const cents = item.titleCents;
      for (let t = 0; t < TITLE_ORDER.length; t += 1) {
        titleShares[t]![titleCursor] = cents[t]! / total;
      }
      titleCursor += 1;
    }
  }
  perCapita.sort();
  for (let t = 0; t < TITLE_ORDER.length; t += 1) {
    titleShares[t]!.sort();
  }

  const prepared: PreparedBucketStats = {
    taxCodes,
    sortedPerSqKm: perSqKm,
    sortedPerCapita: perCapita,
    titleCount,
    sortedTitleShares: titleShares,
  };
  bucket.prepared = prepared;
  return prepared;
}

function quantilesFromSorted(sorted: Float64Array): QuantileTriple {
  const n = sorted.length;
  return {
    p25: sorted[Math.max(0, Math.ceil(0.25 * n) - 1)]!,
    median: sorted[Math.max(0, Math.ceil(0.5 * n) - 1)]!,
    p75: sorted[Math.max(0, Math.ceil(0.75 * n) - 1)]!,
  };
}

/**
 * Exact O(1) leave-one-out order statistic for a sorted Float64Array containing `excluded`.
 * For any index k in [0, n - 2], removing one copy of `excluded` yields:
 *   sorted[k]     when sorted[k] < excluded (all copies of excluded lie strictly after k)
 *   sorted[k + 1] when sorted[k] >= excluded (removing one copy shifts elements >= k left by 1)
 */
function quantilesLeaveOneOut(sorted: Float64Array, excluded: number): QuantileTriple {
  const n = sorted.length - 1;
  const k25 = Math.max(0, Math.ceil(0.25 * n) - 1);
  const k50 = Math.max(0, Math.ceil(0.5 * n) - 1);
  const k75 = Math.max(0, Math.ceil(0.75 * n) - 1);
  return {
    p25: sorted[k25]! < excluded ? sorted[k25]! : sorted[k25 + 1]!,
    median: sorted[k50]! < excluded ? sorted[k50]! : sorted[k50 + 1]!,
    p75: sorted[k75]! < excluded ? sorted[k75]! : sorted[k75 + 1]!,
  };
}

function quantilesSlow(values: number[]): QuantileTriple {
  const sorted = [...values].sort((left, right) => left - right);
  const value = (probability: number) => sorted[Math.max(0, Math.ceil(probability * sorted.length) - 1)]!;
  return { p25: value(0.25), median: value(0.5), p75: value(0.75) };
}

function buildBenchmarkFromBucketSlow(
  bucket: PeerBucket,
  taxCode: string,
  geography: MunicipalityGeography,
  fallbackLevel: number,
  minimumPeers: number,
): MunicipalityPeerBenchmark | null {
  const peers = bucket.items.filter((item) => item.taxCode !== taxCode);
  if (peers.length < minimumPeers) return null;
  const perCapita: number[] = [];
  const titleBuckets: number[][] = Array.from({ length: TITLE_ORDER.length }, () => []);
  for (let i = 0; i < peers.length; i += 1) {
    const peer = peers[i]!;
    if (peer.perCapitaCents !== null) perCapita.push(peer.perCapitaCents);
    if (peer.titleCents && peer.totalCents > 0 && peer.titleCents.length === TITLE_ORDER.length) {
      for (let t = 0; t < TITLE_ORDER.length; t += 1) {
        titleBuckets[t]!.push(peer.titleCents[t]! / peer.totalCents);
      }
    }
  }
  let titleShares: Record<string, QuantileTriple> | null = null;
  if (titleBuckets[0]!.length >= minimumPeers) {
    titleShares = {};
    for (let t = 0; t < TITLE_ORDER.length; t += 1) {
      titleShares[TITLE_ORDER[t]!] = quantilesSlow(titleBuckets[t]!);
    }
  }
  return {
    year: geography.year,
    populationYear: geography.populationYear,
    peers: peers.length,
    criteria: STAGE_CRITERIA[fallbackLevel]!,
    fallbackLevel,
    taxCodes: peers.map((item) => item.taxCode),
    perSquareKmCents: quantilesSlow(peers.map((item) => item.perSquareKmCents)),
    perCapitaCents: perCapita.length >= minimumPeers ? quantilesSlow(perCapita) : null,
    titleShares,
  };
}

function buildBenchmarkFromBucket(
  bucket: PeerBucket,
  taxCode: string,
  geography: MunicipalityGeography,
  fallbackLevel: number,
  minimumPeers: number,
): MunicipalityPeerBenchmark | null {
  if (bucket.hasDuplicateTaxCode) {
    return buildBenchmarkFromBucketSlow(bucket, taxCode, geography, fallbackLevel, minimumPeers);
  }
  const selfIdx = bucket.indexByTaxCode.get(taxCode);
  const peerCount = selfIdx === undefined ? bucket.items.length : bucket.items.length - 1;
  if (peerCount < minimumPeers) return null;

  const stats = prepareBucketStats(bucket);
  const self = selfIdx === undefined ? null : bucket.items[selfIdx]!;

  let taxCodes: readonly string[];
  if (selfIdx === undefined) {
    taxCodes = stats.taxCodes;
  } else {
    const allCodes = stats.taxCodes;
    const out = new Array<string>(peerCount);
    for (let i = 0; i < selfIdx; i += 1) out[i] = allCodes[i]!;
    for (let i = selfIdx + 1; i < allCodes.length; i += 1) out[i - 1] = allCodes[i]!;
    taxCodes = out;
  }

  const perSquareKmCents = self === null
    ? quantilesFromSorted(stats.sortedPerSqKm)
    : quantilesLeaveOneOut(stats.sortedPerSqKm, self.perSquareKmCents);

  const selfHasPerCapita = self !== null && self.perCapitaCents !== null;
  const peerPerCapitaCount = selfHasPerCapita
    ? stats.sortedPerCapita.length - 1
    : stats.sortedPerCapita.length;
  const perCapitaCents = peerPerCapitaCount >= minimumPeers
    ? (selfHasPerCapita
        ? quantilesLeaveOneOut(stats.sortedPerCapita, self.perCapitaCents!)
        : quantilesFromSorted(stats.sortedPerCapita))
    : null;

  const selfHasTitles =
    self !== null &&
    self.titleCents !== null &&
    self.titleCents !== undefined &&
    self.totalCents > 0 &&
    self.titleCents.length === TITLE_ORDER.length;
  const peerTitleCount = selfHasTitles ? stats.titleCount - 1 : stats.titleCount;
  let titleShares: Record<string, QuantileTriple> | null = null;
  if (peerTitleCount >= minimumPeers) {
    titleShares = {};
    if (selfHasTitles) {
      const selfTotal = self.totalCents;
      const selfCents = self.titleCents!;
      for (let t = 0; t < TITLE_ORDER.length; t += 1) {
        titleShares[TITLE_ORDER[t]!] = quantilesLeaveOneOut(
          stats.sortedTitleShares[t]!,
          selfCents[t]! / selfTotal,
        );
      }
    } else {
      for (let t = 0; t < TITLE_ORDER.length; t += 1) {
        titleShares[TITLE_ORDER[t]!] = quantilesFromSorted(stats.sortedTitleShares[t]!);
      }
    }
  }

  return {
    year: geography.year,
    populationYear: geography.populationYear,
    peers: peerCount,
    criteria: STAGE_CRITERIA[fallbackLevel]!,
    fallbackLevel,
    taxCodes,
    perSquareKmCents,
    perCapitaCents,
    titleShares,
  };
}

const peerBenchmarks = new ArtifactCache<MunicipalityPeerBenchmark>(512, 8 * 1024 * 1024);

function peerBenchmark(taxCode: string, geography: MunicipalityGeography): MunicipalityPeerBenchmark | null {
  const pBand = populationBand(geography.residentPopulation) ?? "N";
  const sBand = surfaceBand(geography.surfaceSquareMetres) ?? "N";
  const alt = geography.altimetricZone === null ? "N" : String(geography.altimetricZone);
  const urb = geography.degreeUrbanization === null ? "N" : String(geography.degreeUrbanization);
  const popYearKey = geography.populationYear === null ? "N" : String(geography.populationYear);
  const isLargeCity = (geography.residentPopulation ?? 0) >= 250_000;
  const cacheKey = `${taxCode}\0${geography.year}\0${popYearKey}\0${pBand}\0${sBand}\0${alt}\0${urb}\0${geography.coastal ? "1" : "0"}${geography.island ? "1" : "0"}${isLargeCity ? "1" : "0"}`;

  const cached = peerBenchmarks.get(cacheKey);
  if (cached) return cached;

  const idx = getPeerStageIndex(geography.year, geography.populationYear);
  const k3 = `${pBand}\0${sBand}`;
  const k2 = `${k3}\0${alt}`;
  const k1 = `${k2}\0${urb}`;
  const k0 = `${k1}\0${geography.coastal ? "1" : "0"}${geography.island ? "1" : "0"}`;

  const stageBuckets: readonly (PeerBucket | undefined)[] = [
    idx.stage0.get(k0),
    idx.stage1.get(k1),
    idx.stage2.get(k2),
    idx.stage3.get(k3),
    isLargeCity ? idx.stage4LargeCities : undefined,
    idx.stage5.get(pBand),
  ];

  for (let fallbackLevel = 0; fallbackLevel < stageBuckets.length; fallbackLevel += 1) {
    const bucket = stageBuckets[fallbackLevel];
    if (!bucket) continue;
    const benchmark = buildBenchmarkFromBucket(
      bucket,
      taxCode,
      geography,
      fallbackLevel,
      STAGE_MIN_PEERS[fallbackLevel]!,
    );
    if (benchmark !== null) {
      const approxBytes = 512 + benchmark.peers * 16;
      peerBenchmarks.set(cacheKey, benchmark, approxBytes);
      return benchmark;
    }
  }
  return null;
}

type FinancialSnapshotModules = Readonly<{
  irpef: typeof import("@/lib/mef-irpef-snapshot");
  openCivitas: typeof import("@/lib/opencivitas-snapshot");
  pnrr: typeof import("@/lib/pnrr-childcare-snapshot");
  openCivitasByIstat: ReadonlyMap<string, OpenCivitasMunicipality>;
  openCivitasRegions: ReadonlySet<string>;
}>;

let loadedFinancialModules: FinancialSnapshotModules | null = null;
let loadingFinancialModules: Promise<FinancialSnapshotModules> | null = null;

async function loadFinancialSnapshotModules(): Promise<FinancialSnapshotModules> {
  if (loadedFinancialModules !== null) return loadedFinancialModules;
  loadingFinancialModules ??= Promise.all([
    import("@/lib/mef-irpef-snapshot"),
    import("@/lib/opencivitas-snapshot"),
    import("@/lib/pnrr-childcare-snapshot"),
  ]).then(([irpef, openCivitas, pnrr]) => {
    const openCivitasByIstat = new Map<string, OpenCivitasMunicipality>();
    const list = openCivitas.openCivitasSnapshot.municipalities;
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i]!;
      if (!openCivitasByIstat.has(item.istatCode)) {
        openCivitasByIstat.set(item.istatCode, item);
      }
    }
    const openCivitasRegions = new Set(openCivitas.openCivitasSnapshot.coverage.regionNames);
    const bundled: FinancialSnapshotModules = {
      irpef,
      openCivitas,
      pnrr,
      openCivitasByIstat,
      openCivitasRegions,
    };
    loadedFinancialModules = bundled;
    return bundled;
  });
  return loadingFinancialModules;
}

const financialProfileCache = new ArtifactCache<MunicipalityFinancialProfile>(512, 16 * 1024 * 1024);

function unavailable(
  status: "out_of_scope" | "not_found",
  reason: ProfileUnavailableReason,
  message: string,
): ProfileSection<never> {
  return { status, reason, message };
}

function normalizedIstatCode(value: string | null): string | null {
  const code = value?.trim() ?? "";
  return /^\d{6}$/.test(code) ? code : null;
}

function normalizedCadastralCode(value: string | null): string | null {
  const code = value?.trim().toLocaleUpperCase("it-IT") ?? "";
  return /^[A-Z][0-9]{3}$/.test(code) ? code : null;
}

/** Synchronous cache lookup for warm financial profiles (immutable snapshots). */
export function tryGetCachedMunicipalityFinancialProfileSync(
  entity: IpaEntity,
  options: Readonly<{ allowCommittedIstatIdentity?: boolean }> = {},
): MunicipalityFinancialProfile | undefined {
  const taxCode = entity.codiceFiscale?.trim() ?? "";
  if (!/^\d{11}$/.test(taxCode)) return undefined;
  const candidateIstatCode = normalizedIstatCode(entity.sede.codiceComuneIstat);
  const cadastralCode = normalizedCadastralCode(entity.sede.codiceCatastaleComune);
  const profileCacheKey = `${entity.codiceIpa}\0${taxCode}\0${candidateIstatCode ?? ""}\0${cadastralCode ?? ""}\0${options.allowCommittedIstatIdentity ? "1" : "0"}`;
  return financialProfileCache.get(profileCacheKey);
}

export async function getMunicipalityFinancialProfile(
  entity: IpaEntity,
  options: Readonly<{ allowCommittedIstatIdentity?: boolean }> = {},
): Promise<MunicipalityFinancialProfile | null> {
  const taxCode = entity.codiceFiscale?.trim() ?? "";
  if (!/^\d{11}$/.test(taxCode)) return null;
  const siope = getSiopeMunicipalityDetail(taxCode);
  if (!siope || siope.codiceIpa !== entity.codiceIpa) return null;
  const candidateIstatCode = normalizedIstatCode(entity.sede.codiceComuneIstat);
  const cadastralCode = normalizedCadastralCode(entity.sede.codiceCatastaleComune);

  const profileCacheKey = `${entity.codiceIpa}\0${taxCode}\0${candidateIstatCode ?? ""}\0${cadastralCode ?? ""}\0${options.allowCommittedIstatIdentity ? "1" : "0"}`;
  const cachedProfile = financialProfileCache.get(profileCacheKey);
  if (cachedProfile !== undefined) return cachedProfile;

  const modules = loadedFinancialModules ?? await loadFinancialSnapshotModules();
  const irpefModule = modules.irpef;
  const openCivitasModule = modules.openCivitas;
  const pnrrModule = modules.pnrr;

  let irpef: MunicipalityFinancialProfile["irpef"];
  let istatCode: string | null = null;
  let currentIstatCode: string | null = null;
  if (!candidateIstatCode || (!cadastralCode && !options.allowCommittedIstatIdentity)) {
    irpef = unavailable(
      "not_found",
      "no_matching_record",
      "IPA non pubblica codici ISTAT e catastale comunali validi per verificare il collegamento MEF.",
    );
  } else {
    // MEF 2024 predates the 2026 ISTAT recoding of Sardinia: try every official
    // alias of the IPA/SITUAS code. The first record found decides the join and
    // must still match the cadastral code; a mismatch never falls through.
    const aliases = istatMunicipalityCodeAliases(candidateIstatCode);
    let found: Readonly<{ code: string; result: MefIrpefQueryResult }> | null = null;
    for (const code of aliases) {
      try {
        found = {
          code,
          result: irpefModule.queryMefMunicipalIrpef({
            year: 2024,
            level: "municipality",
            code,
            limit: 1,
            detail: "income-bands",
          }),
        };
        break;
      } catch (error) {
        if (!(error instanceof irpefModule.MefIrpefQueryError) || error.code !== "not_found") throw error;
      }
    }
    const record = found?.result.data[0];
    if (!found) {
      irpef = unavailable(
        "not_found",
        "no_matching_record",
        `Il rilascio MEF 2024 non contiene un Comune con codice ISTAT ${aliases.join(" o ")}.`,
      );
    } else if (
      record?.territory.level !== "municipality" ||
      (cadastralCode !== null && record.territory.cadastralCode !== cadastralCode)
    ) {
      irpef = unavailable(
        "not_found",
        "no_matching_record",
        "I codici ISTAT e catastale IPA non riconciliano con lo stesso record MEF.",
      );
    } else {
      istatCode = found.code;
      currentIstatCode = aliases[0] ?? null;
      irpef = {
        status: "available",
        data: {
          period: found.result.period,
          record,
          methodology: found.result.methodology,
          source: found.result.provenance.source,
        },
      };
    }
  }

  const openCivitasSnapshot = openCivitasModule.openCivitasSnapshot;
  const openCivitasRecord = istatCode ? modules.openCivitasByIstat.get(istatCode) : undefined;
  let openCivitas: MunicipalityFinancialProfile["openCivitas"];
  if (openCivitasRecord) {
    const geography = getMunicipalityGeographyByIstatCode(openCivitasSnapshot.referenceYear, istatCode!);
    openCivitas = {
      status: "available",
      data: {
        referenceYear: openCivitasSnapshot.referenceYear,
        publishedAt: openCivitasSnapshot.publishedAt,
        record: openCivitasRecord,
        methodology: openCivitasSnapshot.methodology,
        source: openCivitasSnapshot.source,
        geography,
        historicalPerSquareKmCents: eurosPerSquareKilometreCents(
          openCivitasRecord.historicalSpendingCents,
          geography?.surfaceSquareMetres ?? null,
        ),
        standardPerSquareKmCents: eurosPerSquareKilometreCents(
          openCivitasRecord.standardSpendingCents,
          geography?.surfaceSquareMetres ?? null,
        ),
        differencePerSquareKmCents: eurosPerSquareKilometreCents(
          openCivitasRecord.differenceCents,
          geography?.surfaceSquareMetres ?? null,
        ),
      },
    };
  } else if (
    siope.region &&
    !modules.openCivitasRegions.has(siope.region.toLocaleUpperCase("it-IT"))
  ) {
    openCivitas = unavailable(
      "out_of_scope",
      "outside_source_scope",
      "OpenCivitas 2022 copre soltanto i Comuni delle Regioni a statuto ordinario.",
    );
  } else {
    openCivitas = unavailable(
      "not_found",
      "no_matching_record",
      istatCode
        ? `OpenCivitas 2022 non contiene un record collegabile al codice ISTAT ${istatCode}.`
        : "IPA non pubblica un codice ISTAT comunale valido per collegare OpenCivitas.",
    );
  }

  const pnrrProjects = pnrrModule.getPnrrChildcareProjectsForMunicipality({
    taxCode,
    entityName: siope.name,
  });
  let knownTotalFundingCents = 0;
  let projectsWithKnownFunding = 0;
  for (let i = 0; i < pnrrProjects.length; i += 1) {
    const funding = pnrrProjects[i]!.funding.totalCents;
    if (funding !== null) {
      knownTotalFundingCents += funding;
      projectsWithKnownFunding += 1;
    }
  }
  const sampleCount = Math.min(6, pnrrProjects.length);
  const sampleProjects = new Array<{
    cup: string;
    title: string;
    progress: string | null;
    phase: string | null;
    totalFundingCents: number | null;
  }>(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    const project = pnrrProjects[i]!;
    sampleProjects[i] = {
      cup: project.cup,
      title: project.title,
      progress: project.status.progress,
      phase: project.status.phase,
      totalFundingCents: project.funding.totalCents,
    };
  }

  const peer = siope.years[0]!.geography
    ? peerBenchmark(taxCode, siope.years[0]!.geography)
    : null;

  const profile: MunicipalityFinancialProfile = {
    identifiers: {
      codiceIpa: entity.codiceIpa,
      taxCode,
      istatCode,
      currentIstatCode,
      joinMethod: "exact_official_identifiers",
    },
    siope: {
      status: "available",
      data: siope,
      methodology: getSiopeMunicipalSnapshot().methodology,
      sources: siope.years.map((year) => {
        const snapshot = getSiopeMunicipalSnapshot(year.year);
        return { year: year.year, url: snapshot.source.siopeMovementsUrl, observedAt: year.observedAt };
      }),
      peerBenchmark: peer,
    },
    irpef,
    openCivitas,
    pnrrChildcare: {
      status: "available",
      data: {
        referenceDate: pnrrModule.pnrrChildcareData.referenceDate,
        submeasure: pnrrModule.pnrrChildcareData.submeasure,
        totalProjects: pnrrProjects.length,
        knownTotalFundingCents,
        projectsWithKnownFunding,
        projects: sampleProjects,
        methodology: pnrrModule.pnrrChildcareMeta.methodology,
        source: pnrrModule.pnrrChildcareMeta.source,
      },
    },
  };

  const approxProfileBytes = 4096 + (peer?.peers ?? 0) * 16 + sampleCount * 192;
  financialProfileCache.set(profileCacheKey, profile, approxProfileBytes);
  return profile;
}
