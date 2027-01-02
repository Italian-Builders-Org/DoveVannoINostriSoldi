import type { StateSpendingSnapshot } from "@/lib/bdap-payments";
import type { DatasetQuery } from "@/lib/mcp/catalog";

/** A verified copy carries its acquisition date so answers never look live when they are not. */
export type VerifiedStateSpendingSnapshot = StateSpendingSnapshot & { verifiedCopyAsOf?: string };

type StateSpendingFallbackLoader = (selection: { year?: number }) => Promise<{ snapshot: StateSpendingSnapshot; acquiredAt: string } | null>;

/**
 * An OpenBDAP outage must not read as «the data does not exist»: this is the
 * adapter the chat and MCP consult, so while the live source is unreachable it
 * serves the same receipt-pinned verified copy /stato serves, marking the
 * payload with verifiedCopyAsOf. A period the source never published stays a
 * period error (no copy may invent it) and monthly releases have no copy view.
 */
export async function stateSpendingForMcp(
  period: { year?: number; month?: number },
  options: {
    signal?: AbortSignal;
    // Test seams: production always calls the real live source and verified-copy store.
    loadLive?: (options: { year?: number; month?: number; signal?: AbortSignal }) => Promise<VerifiedStateSpendingSnapshot>;
    loadFallback?: StateSpendingFallbackLoader;
  } = {},
): Promise<VerifiedStateSpendingSnapshot> {
  const { getStateSpendingSnapshot, StatePaymentPeriodUnavailableError } = await import("@/lib/bdap-payments");
  const live = options.loadLive ?? getStateSpendingSnapshot;
  try {
    return await live({ ...period, signal: options.signal });
  } catch (error) {
    // A stop or timeout is not an outage: the caller no longer wants an answer, copy or live.
    if (options.signal?.aborted || error instanceof StatePaymentPeriodUnavailableError || period.month !== undefined) throw error;
    const { loadStateSpendingFallback } = await import("@/lib/state-spending-snapshot-store");
    const fallback = await (options.loadFallback ?? loadStateSpendingFallback)(
      period.year === undefined ? {} : { year: period.year },
    );
    if (!fallback) throw error;
    return { ...fallback.snapshot, verifiedCopyAsOf: fallback.acquiredAt };
  }
}

let cachedDatasetFilters: Map<string, Set<string>> | null = null;
async function getDatasetFilters(): Promise<Map<string, Set<string>>> {
  if (cachedDatasetFilters) return cachedDatasetFilters;
  const { queryableDatasetCatalog } = await import("@/lib/mcp/catalog");
  cachedDatasetFilters = new Map(queryableDatasetCatalog.map((dataset) => [dataset.id, new Set(dataset.filters)]));
  return cachedDatasetFilters;
}

let cachedRegionQuery: typeof import("@/lib/region-query") | null = null;
async function getRegionQuery(): Promise<typeof import("@/lib/region-query")> {
  if (cachedRegionQuery) return cachedRegionQuery;
  cachedRegionQuery = await import("@/lib/region-query");
  return cachedRegionQuery;
}

let cachedMdsMod: typeof import("@/lib/medical-device-spending") | null = null;
let cachedSiopeSnapshotMod: typeof import("@/lib/siope-snapshot") | null = null;
let cachedSiopeDetailMod: typeof import("@/lib/siope-municipality-detail") | null = null;
let cachedMuniGeoMod: typeof import("@/lib/municipality-geography") | null = null;
let cachedItalyRegionsMod: typeof import("@/lib/italy-regions") | null = null;
let cachedIstatPensionsMod: typeof import("@/lib/istat-pensions-snapshot") | null = null;
let cachedMefIrpefMod: typeof import("@/lib/mef-irpef-snapshot") | null = null;
let cachedPublicDebtMod: typeof import("@/lib/public-debt") | null = null;

async function rejectUnsupportedFilters(query: DatasetQuery) {
  const filters = cachedDatasetFilters ?? await getDatasetFilters();
  const supported = filters.get(query.dataset);
  if (!supported) {
    throw new Error(`Dataset non supportato o non disponibile: ${query.dataset}.`);
  }
  let unsupported: string[] | null = null;
  for (const key in query) {
    if (!Object.hasOwn(query, key) || key === "dataset") continue;
    if ((query as Record<string, unknown>)[key] === undefined) continue;
    if (!supported.has(key)) {
      if (!unsupported) unsupported = [];
      unsupported.push(key);
    }
  }
  if (unsupported !== null) {
    const accepted = [...supported];
    throw new Error(
      `Filtri non supportati per ${query.dataset}: ${unsupported.join(", ")}. ` +
      `Filtri ammessi: ${accepted.length > 0 ? accepted.join(", ") : "nessuno"}.`,
    );
  }
}

/**
 * One door for every published table: the integrated corpus and the files of the
 * single pages have different readers, but a caller only needs the code. Clients
 * that remember an older list of datasets reach new data through either name.
 */
async function publishedData(query: Omit<DatasetQuery, "dataset">, limit: number, first: "corpus" | "site", signal?: AbortSignal): Promise<unknown> {
  const [{ CorpusCodeNotFoundError, queryIntegratedMcpDataset }, { SiteCodeNotFoundError, SiteDataUnavailableError, querySiteDataset, siteCode }] = await Promise.all([
    import("@/lib/mcp/integrated-dataset"), import("@/lib/mcp/site-dataset"),
  ]);
  const { code, table, query: text, offset, cursor } = query;
  const site = () => querySiteDataset({ code, table, query: text, limit: query.limit, offset }, signal);
  const corpus = (id: string) => queryIntegratedMcpDataset({ code: id, query: text, limit, offset, cursor }, signal);
  if (first === "corpus" && table === undefined && code !== "indice") {
    try {
      return await corpus(code!);
    } catch (error) {
      if (!(error instanceof CorpusCodeNotFoundError) || cursor !== undefined) throw error;
      return site().catch((failure: unknown) => { throw failure instanceof SiteDataUnavailableError ? error : failure; });
    }
  }
  try {
    return await site();
  } catch (error) {
    if (!(error instanceof SiteCodeNotFoundError) || table !== undefined || !code) throw error;
    try {
      return await corpus(siteCode(code));
    } catch (missing) {
      // The site's own message also suggests the closest codes.
      throw missing instanceof CorpusCodeNotFoundError ? error : missing;
    }
  }
}

function rejectAmbiguousFilters(query: DatasetQuery) {
  if (query.dataset === "ipa_enti" && query.code !== undefined && query.query !== undefined) {
    throw new Error("Per ipa_enti usa code oppure query, non entrambi.");
  }
}

function boundedInteger(value: number | undefined, fallback: number, minimum: number, maximum: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.trunc(value as number)));
}

function requireText(value: string | undefined, label: string): string {
  const normalized = value?.trim();
  if (!normalized) throw new Error(`Il filtro ${label} è obbligatorio per questo dataset.`);
  return normalized;
}

function referencePeriod(query: DatasetQuery) {
  if (query.month !== undefined && query.year === undefined) {
    throw new Error("Per scegliere il mese devi indicare anche l’anno.");
  }
  return {
    year: query.year,
    month: query.month,
  };
}

const knownJsonClean = new WeakSet<object>();

function cleanJsonValue(value: unknown): unknown {
  if (value === null) return null;
  const kind = typeof value;
  if (kind === "string" || kind === "boolean") return value;
  if (kind === "number") {
    return Number.isFinite(value as number) ? ((value as number) === 0 ? 0 : value) : null;
  }
  if (kind !== "object") return undefined;
  const obj = value as Record<string, unknown>;
  if (knownJsonClean.has(obj)) return obj;
  if (typeof (obj as { toJSON?: unknown }).toJSON === "function") {
    return cleanJsonValue((obj as { toJSON: () => unknown }).toJSON());
  }
  if (Array.isArray(obj)) {
    const len = obj.length;
    const out = new Array<unknown>(len);
    for (let i = 0; i < len; i += 1) {
      const elem = obj[i];
      if (elem === undefined || typeof elem === "function" || typeof elem === "symbol") {
        out[i] = null;
      } else {
        const cleaned = cleanJsonValue(elem);
        out[i] = cleaned === undefined ? null : cleaned;
      }
    }
    return out;
  }
  const out: Record<string, unknown> = {};
  for (const key in obj) {
    if (!Object.hasOwn(obj, key)) continue;
    const raw = obj[key];
    if (raw === undefined || typeof raw === "function" || typeof raw === "symbol") continue;
    const cleaned = cleanJsonValue(raw);
    if (cleaned !== undefined) out[key] = cleaned;
  }
  return out;
}

function deepFreezeJsonClean(value: unknown): void {
  if (value === null || typeof value !== "object") return;
  const obj = value as Record<string, unknown>;
  if (knownJsonClean.has(obj)) return;
  knownJsonClean.add(obj);
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i += 1) deepFreezeJsonClean(obj[i]);
  } else {
    for (const key in obj) {
      if (Object.hasOwn(obj, key)) deepFreezeJsonClean(obj[key]);
    }
  }
  Object.freeze(obj);
}

function jsonSafe<T>(value: T): T {
  return cleanJsonValue(value) as T;
}

function freezeJsonClean<T>(value: T): T {
  const cleaned = cleanJsonValue(value);
  deepFreezeJsonClean(cleaned);
  return cleaned as T;
}

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, value: V, maxEntries: number): V {
  if (cache.size >= maxEntries) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
  return value;
}

const siopeTerritorialNormCache = new Map<number, Readonly<{
  source: unknown;
  regions: readonly { region: string; geography: unknown; perSquareKmCents: number | null }[];
  topMunicipalitiesByPerSquareKm: readonly { region: string | null }[];
  caveat: string;
}>>();
const siopeNationalCache = new Map<number, unknown>();
const siopeRegionalCache = new Map<string, unknown>();
const siopeNamedCache = new Map<string, unknown>();
const mefIrpefMcpCache = new Map<string, unknown>();
const istatPensionsMcpCache = new Map<string, unknown>();
const mdsAggregateMcpCache = new Map<string, unknown>();
let cachedMdsFiltersMcp: unknown = null;
let cachedPublicDebtDay = -1;
let cachedPublicDebtMcp: unknown = null;

/**
 * ASL paid in part by a regional payment centre (LAZIOcrea, SO.RE.SA.): the
 * yearly total gains what the centre paid for it. Without the snapshot the
 * answer keeps the ASL total alone, as before.
 */
async function withCentralPayments<T extends { entities: readonly { codiceIpa: string; year: number | null; status: string; amountCents: number | null }[]; caveat: string }>(entityType: string, totals: T): Promise<T> {
  if (entityType !== "ASL" || totals.entities.length === 0) return totals;
  const [{ loadSsnCentrali }, { withAslCentralPayments }] = await Promise.all([import("@/lib/siope-ssn-centrali-store"), import("@/lib/siope-ssn-centrali")]);
  const snapshot = await loadSsnCentrali().catch(() => null);
  return snapshot ? { ...totals, ...withAslCentralPayments(totals, snapshot) } as T : totals;
}

export async function queryPublicDataset(
  query: DatasetQuery,
  /**
   * entitySummary: for a named non-municipal SIOPE entity, answer from the committed yearly
   * totals and skip the monthly row search (seconds on a cold function). Used by the chat,
   * which discards those rows; MCP clients keep the full answer.
   */
  options: { signal?: AbortSignal; entitySummary?: boolean } = {},
): Promise<unknown> {
  await rejectUnsupportedFilters(query);
  rejectAmbiguousFilters(query);
  const limit = boundedInteger(query.limit, 50, 1, 100);
  const offset = boundedInteger(query.offset, 0, 0, 100_000);

  switch (query.dataset) {
    case "opencup_progetto": {
      const { selectOpenCupProjects } = await import("@/lib/integrated-public-view");
      return jsonSafe(await selectOpenCupProjects({
        cup: query.cup,
        limit: query.limit,
        cursor: query.cursor,
        signal: options.signal,
      }));
    }
    case "pnrr_progetti": {
      const { selectPnrrProjects } = await import("@/lib/integrated-public-view");
      return jsonSafe(await selectPnrrProjects({
        cup: query.cup, mission: query.mission, component: query.component,
        measure: query.measure, submeasure: query.submeasure, code: query.code,
        region: query.region, province: query.province, territory: query.territory,
        limit: query.limit, cursor: query.cursor, signal: options.signal,
      }));
    }
    case "salute_posti_letto": {
      const { queryIntegratedMcpDataset } = await import("@/lib/mcp/integrated-dataset");
      return jsonSafe(await queryIntegratedMcpDataset({
        code: "salute-posti-letto-2023", query: query.query, limit,
        offset: query.offset, cursor: query.cursor,
      }, options.signal));
    }
    case "salute_dispositivi_medici": {
      if (process.env.VERCEL === "1") {
        const { queryMedicalDevicesApi } = await import("@/lib/mcp/medical-devices");
        return jsonSafe(await queryMedicalDevicesApi(query, options.signal));
      }
      const {
        aggregateMedicalDeviceSpending,
        getMedicalDeviceProfile,
        listMedicalDeviceAggregateFacts,
        listMedicalDeviceFacts,
        listMedicalDeviceFilters,
        searchMedicalDevices,
      } = cachedMdsMod ?? (cachedMdsMod = await import("@/lib/medical-device-spending"));
      const view = query.view ?? "search";
      if (view === "filters") {
        if (cachedMdsFiltersMcp !== null) return cachedMdsFiltersMcp;
        cachedMdsFiltersMcp = freezeJsonClean(listMedicalDeviceFilters());
        return cachedMdsFiltersMcp;
      }
      if (view === "search") {
        return jsonSafe(await searchMedicalDevices({
          q: query.query,
          type: query.deviceType,
          year: query.year === undefined ? undefined : String(query.year),
          region: query.region,
          company: query.code,
          limit: query.limit,
          cursor: query.cursor,
          signal: options.signal,
        }));
      }
      if (view === "aggregate") {
        if (options.signal?.aborted) options.signal.throwIfAborted();
        const aggKey = JSON.stringify([
          query.year ?? null,
          query.region ?? null,
          query.code ?? null,
          query.dimension ?? null,
          query.limit ?? null,
          query.cursor ?? null,
        ]);
        const cachedAgg = mdsAggregateMcpCache.get(aggKey);
        if (cachedAgg !== undefined) return cachedAgg;
        return setBoundedCache(mdsAggregateMcpCache, aggKey, freezeJsonClean(await aggregateMedicalDeviceSpending({
          year: query.year === undefined ? undefined : String(query.year),
          region: query.region,
          company: query.code,
          dimension: query.dimension,
          limit: query.limit,
          cursor: query.cursor,
          signal: options.signal,
        })), 140);
      }
      if (view === "device") {
        return jsonSafe({
          profile: await getMedicalDeviceProfile({
            type: query.deviceType,
            number: query.deviceNumber,
            signal: options.signal,
          }),
          facts: await listMedicalDeviceFacts({
            type: query.deviceType,
            number: query.deviceNumber,
            year: query.year === undefined ? undefined : String(query.year),
            region: query.region,
            company: query.code,
            limit: query.limit,
            cursor: query.cursor,
            signal: options.signal,
          }),
        });
      }
      return jsonSafe(await listMedicalDeviceAggregateFacts({
        year: query.year === undefined ? undefined : String(query.year),
        region: query.region,
        company: query.code,
        dimension: query.dimension,
        value: query.value,
        role: query.role,
        limit: query.limit,
        cursor: query.cursor,
        signal: options.signal,
      }));
    }
    case "siope_inventario_enti":
    case "siope_asl":
    case "siope_province":
    case "siope_regioni":
    case "siope_citta_metropolitane": {
      const canonicalDatasetId = {
        siope_inventario_enti: "siope-inventario-enti",
        siope_asl: "siope-uscite-asl",
        siope_province: "siope-uscite-province",
        siope_regioni: "siope-uscite-regioni",
        siope_citta_metropolitane: "siope-uscite-citta-metropolitane",
      } as const;
      const equals: Record<string, string> = {};
      const matchAnyEquals: Record<string, string>[] = [];
      if (query.year !== undefined) equals.year = String(query.year);
      if (query.dataset !== "siope_inventario_enti") {
        const regionInput = query.region?.trim();
        if (regionInput) {
          const { formatRegionNotFoundError, resolveCanonicalRegionName } = await getRegionQuery();
          const canonicalRegion = resolveCanonicalRegionName(regionInput);
          if (!canonicalRegion) throw new Error(formatRegionNotFoundError(regionInput));
          equals.region = canonicalRegion;
        }
        const code = query.code?.trim();
        if (code) {
          matchAnyEquals.push({ codiceIpa: code }, { taxCode: code });
        }
      }
      const named = query.dataset !== "siope_inventario_enti" && Boolean(query.code?.trim() || query.query?.trim());
      const entityType = ({ siope_asl: "ASL", siope_province: "PROVINCIA", siope_regioni: "REGIONE", siope_citta_metropolitane: "CITTA_METROP", siope_inventario_enti: null } as const)[query.dataset];
      if (named && entityType && options.entitySummary) {
        const { entityTotalsForQuery } = await import("@/lib/siope-nonmunicipal");
        const entityTotals = await withCentralPayments(entityType, entityTotalsForQuery({ type: entityType, code: query.code, query: query.query, year: query.year }));
        if (entityTotals.matched > 0) {
          return jsonSafe({ dataset: { id: canonicalDatasetId[query.dataset] }, query: { year: query.year ?? null, region: equals.region ?? null, code: query.code ?? null, q: query.query ?? null }, entityTotals });
        }
      }
      const { selectIntegratedDataset } = await import("@/lib/integrated-public-view");
      const selected = await selectIntegratedDataset({
        datasetId: canonicalDatasetId[query.dataset],
        q: query.query,
        equals,
        matchAnyEquals: matchAnyEquals.length > 0 ? matchAnyEquals : undefined,
        limit,
        offset: query.offset,
        cursor: query.cursor,
        signal: options.signal,
      });
      if (!named || !entityType) return jsonSafe(selected);
      // A named entity: its yearly total from the committed detail, so a question like
      // «quanto spende l'ASL di Caserta» is not answered from a handful of monthly rows.
      const { entityTotalsForQuery } = await import("@/lib/siope-nonmunicipal");
      return jsonSafe({
        ...selected,
        entityTotals: await withCentralPayments(entityType, entityTotalsForQuery({
          type: entityType,
          code: query.code,
          query: query.query,
          year: query.year,
        })),
      });
    }
    case "siope_entrate_comuni": {
      const { querySiopeMunicipalReceipts } = await import("@/lib/siope-receipts");
      return jsonSafe(querySiopeMunicipalReceipts({
        year: query.year, region: query.region, code: query.code, query: query.query,
        limit: query.limit, offset: query.offset,
      }));
    }
    case "siope_comuni": {
      const { availableSiopeYears, getSiopeMunicipalSnapshot } = cachedSiopeSnapshotMod
        ?? (cachedSiopeSnapshotMod = await import("@/lib/siope-snapshot"));
      const year = query.year ?? availableSiopeYears[0];
      if (!availableSiopeYears.includes(year)) {
        throw new Error(`Anno SIOPE non disponibile. Anni validi: ${availableSiopeYears.join(", ")}.`);
      }
      const code = query.code?.trim();
      const name = query.query?.trim();
      const regionInput = query.region?.trim();
      if (code || name) {
        const namedKey = JSON.stringify([year, code ?? null, name ?? null, regionInput ?? null]);
        const cachedNamed = siopeNamedCache.get(namedKey);
        if (cachedNamed !== undefined) return cachedNamed;
        // One or a few named Comuni: their own year of payments, not the national aggregate.
        const { findSiopeMunicipalityPayments } = cachedSiopeDetailMod
          ?? (cachedSiopeDetailMod = await import("@/lib/siope-municipality-detail"));
        let region: string | null = null;
        if (regionInput) {
          const { formatRegionNotFoundError, resolveCanonicalRegionName } = await getRegionQuery();
          region = resolveCanonicalRegionName(regionInput);
          if (!region) throw new Error(formatRegionNotFoundError(regionInput));
        }
        const found = findSiopeMunicipalityPayments(year, { code, name, region });
        return setBoundedCache(siopeNamedCache, namedKey, freezeJsonClean({
          dataset: "siope_comuni",
          year,
          filters: { code: code ?? null, query: name ?? null, region },
          ...found,
          caveat: "Pagamenti di cassa SIOPE del Comune nell'anno: non sono il bilancio, gli impegni né la qualità dei servizi. Con completeness \"partial\" l'anno è aggiornato fino a latestMonth. Un nome breve può corrispondere a più Comuni: verifica provincia e regione. Nessun risultato significa nessun Comune trovato, non spesa zero.",
        }), 140);
      }
      if (!regionInput) {
        const cachedNational = siopeNationalCache.get(year);
        if (cachedNational !== undefined) return cachedNational;
      } else {
        const regKey = JSON.stringify([year, regionInput]);
        const cachedReg = siopeRegionalCache.get(regKey);
        if (cachedReg !== undefined) return cachedReg;
      }
      const snapshot = getSiopeMunicipalSnapshot(year);
      let territorialNormalization = siopeTerritorialNormCache.get(year);
      if (!territorialNormalization) {
        const { getTopSiopeMunicipalitiesByPerSquareKm } = cachedSiopeDetailMod
          ?? (cachedSiopeDetailMod = await import("@/lib/siope-municipality-detail"));
        const { getRegionGeography, eurosPerSquareKilometreCents, municipalityGeographySource } = cachedMuniGeoMod
          ?? (cachedMuniGeoMod = await import("@/lib/municipality-geography"));
        const { istatCodeOfRegion } = cachedItalyRegionsMod
          ?? (cachedItalyRegionsMod = await import("@/lib/italy-regions"));
        territorialNormalization = freezeJsonClean({
          source: municipalityGeographySource,
          regions: snapshot.regions.map((item) => {
            const regionCode = istatCodeOfRegion(item.region);
            const geography = regionCode ? getRegionGeography(year, regionCode) : null;
            return {
              region: item.region,
              geography,
              perSquareKmCents: eurosPerSquareKilometreCents(
                Math.round(item.value * 100),
                geography?.surfaceSquareMetres ?? null,
              ),
            };
          }),
          topMunicipalitiesByPerSquareKm: getTopSiopeMunicipalitiesByPerSquareKm(year),
          caveat: "La misura per km² è descrittiva e non misura efficienza, qualità o fabbisogno.",
        });
        siopeTerritorialNormCache.set(year, territorialNormalization);
      }
      if (!regionInput) {
        const payload = freezeJsonClean({ ...snapshot, territorialNormalization });
        siopeNationalCache.set(year, payload);
        return payload;
      }
      const { formatRegionNotFoundError, resolveCanonicalRegionName } = await getRegionQuery();
      const canonicalRegion = resolveCanonicalRegionName(regionInput);
      if (!canonicalRegion) {
        throw new Error(formatRegionNotFoundError(regionInput));
      }
      const matchesRegion = (item: { region: string | null }) => item.region === canonicalRegion;
      const filteredRegions = snapshot.regions.filter(matchesRegion);
      if (filteredRegions.length === 0) {
        throw new Error(formatRegionNotFoundError(regionInput));
      }
      const { distribution: nationalDistribution, ...snapshotWithoutDistribution } = snapshot;
      return setBoundedCache(siopeRegionalCache, JSON.stringify([year, regionInput]), freezeJsonClean({
        ...snapshotWithoutDistribution,
        regions: filteredRegions,
        topMunicipalities: snapshot.topMunicipalities.filter(matchesRegion),
        topMunicipalitiesByValue: snapshot.topMunicipalitiesByValue.filter(matchesRegion),
        topMunicipalitiesByPerCapita: snapshot.topMunicipalitiesByPerCapita.filter(matchesRegion),
        regionFilter: {
          requested: regionInput,
          resolved: canonicalRegion,
          matched: true,
        },
        queryLimitations: {
          regionAggregateComplete: false,
          regionAggregateCompleteDeprecated:
            "Campo legacy: false perché il totale nazionale include pagamenti non regionalizzabili. Usare regionAggregateCompleteWithinIpaJoin e regionAggregateCoverage.",
          regionAggregateCompleteWithinIpaJoin: true,
          regionAggregateCoverage:
            `Il totale nazionale include anche ${snapshot.coverage.withoutRegion} Comuni con movimenti senza Regione IPA, pari a ${snapshot.coverage.paymentsWithoutRegion} euro; non vengono distribuiti artificialmente tra le Regioni.`,
          municipalityLists:
            "Sottoinsieme dei primi 100 Comuni nazionali per totale o pro capite, non elenco completo della regione.",
          distribution:
            `La distribuzione completa ${nationalDistribution.period.year} è disponibile soltanto nella risposta nazionale senza filtro regione; qui l'aggregato regionale è in regions.`,
        },
        territorialNormalization: {
          ...territorialNormalization,
          regions: territorialNormalization.regions.filter((item) => item.region === canonicalRegion),
          topMunicipalitiesByPerSquareKm: territorialNormalization.topMunicipalitiesByPerSquareKm.filter((item) => item.region === canonicalRegion),
        },
      }), 140);
    }
    case "openbdap_spesa_stato": {
      const period = referencePeriod(query);
      return jsonSafe(await stateSpendingForMcp(period, { signal: options.signal }));
    }
    case "openbdap_amministrazione": {
      const code = requireText(query.code, "code");
      const period = referencePeriod(query);
      const { resolveStateAdministrationSpending } = await import("@/lib/data/resolve-state-spending");
      const { data, verifiedCopyAsOf } = await resolveStateAdministrationSpending(code, period, { signal: options.signal });
      return jsonSafe(verifiedCopyAsOf ? { ...data, verifiedCopyAsOf } : data);
    }
    case "openbdap_opere_pubbliche": {
      const cup = requireText(query.cup, "cup");
      const { getPublicWorksByCup } = await import("@/lib/bdap-public-works");
      return jsonSafe(await getPublicWorksByCup(cup, { signal: options.signal }));
    }
    case "openbdap_ssn_conto_economico": {
      const { querySsnCce } = await import("@/lib/ssn-cce-snapshot");
      return jsonSafe(querySsnCce({
        year: query.year,
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "openbdap_ssn_storico_nazionale": {
      const { getMcpCachedSsnNationalHistory } = await import("@/lib/data/cached-ssn-history");
      return jsonSafe(await getMcpCachedSsnNationalHistory({ signal: options.signal }));
    }
    case "openbdap_spesa_legislature": {
      const { getMcpCachedLegislatureSpendingCycles } = await import("@/lib/data/cached-legislature-spending");
      return jsonSafe({
        cycles: await getMcpCachedLegislatureSpendingCycles({ signal: options.signal }),
      });
    }
    case "openbdap_legge_bilancio_storico": {
      const { getCommittedBudgetLawMissionSeries, selectBudgetLawMission } = await import("@/lib/bdap-legge-bilancio");
      const series = getCommittedBudgetLawMissionSeries(query.years);
      return jsonSafe(query.mission === undefined ? series : selectBudgetLawMission(series, query.mission));
    }
    case "opencivitas_funzioni": {
      const { resolveOpenCivitasFunctionRelease } = await import("@/lib/data/opencivitas-function-releases");
      // One release per request: the pair picks its adapter, so only that snapshot is loaded.
      const release = await queryPublicDataset({
        ...query,
        dataset: resolveOpenCivitasFunctionRelease(query),
        sector: undefined,
      }, options) as Record<string, unknown>;
      return { ...release, datasetId: query.dataset };
    }
    case "opencivitas_polizia_2021": {
      const { queryOpenCivitas2021Polizia } = await import("@/lib/opencivitas-2021-polizia-snapshot");
      if (query.year !== undefined && query.year !== 2021) {
        throw new Error("OpenCivitas FC70POLIZIA è disponibile per il 2021. I servizi totali 2021 restano su opencivitas_fabbisogni_2021.");
      }
      return jsonSafe(queryOpenCivitas2021Polizia({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_sociale_asili_2021": {
      const { queryOpenCivitas2021SocialeAsili } = await import("@/lib/opencivitas-2021-sociale-asili-snapshot");
      if (query.year !== undefined && query.year !== 2021) {
        throw new Error("OpenCivitas FC70SOCNID è disponibile per il 2021. I servizi totali 2021 restano su opencivitas_fabbisogni_2021; il sociale 2022 su opencivitas_sociale_asili_2022.");
      }
      return jsonSafe(queryOpenCivitas2021SocialeAsili({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_viabilita_2021": {
      const { queryOpenCivitas2021Viabilita } = await import("@/lib/opencivitas-2021-viabilita-snapshot");
      if (query.year !== undefined && query.year !== 2021) {
        throw new Error("OpenCivitas FC70TERRVIAB è disponibile per il 2021. I servizi totali 2021 restano su opencivitas_fabbisogni_2021; la viabilità 2022 su opencivitas_viabilita_2022.");
      }
      return jsonSafe(queryOpenCivitas2021Viabilita({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_istruzione_2022": {
      const { queryOpenCivitas2022Istruzione } = await import("@/lib/opencivitas-2022-istruzione-snapshot");
      if (query.year !== undefined && query.year !== 2022) {
        throw new Error("OpenCivitas FC80ISTRUZ è disponibile per il 2022. I servizi totali restano su opencivitas_fabbisogni.");
      }
      return jsonSafe(queryOpenCivitas2022Istruzione({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_fabbisogni": {
      const { openCivitasSnapshot } = await import("@/lib/opencivitas-snapshot");
      if (query.year && query.year !== openCivitasSnapshot.referenceYear) {
        throw new Error(`OpenCivitas è disponibile per il ${openCivitasSnapshot.referenceYear}.`);
      }
      const regionInput = query.region?.trim();
      let region: string | null = null;
      if (regionInput) {
        const { formatRegionNotFoundError, resolveOpenCivitasRegionName } = await getRegionQuery();
        region = resolveOpenCivitasRegionName(regionInput);
        if (!region) {
          throw new Error(formatRegionNotFoundError(regionInput));
        }
      }
      const code = query.code?.trim();
      const matches = openCivitasSnapshot.municipalities.filter((item) =>
        (!region || item.region === region) && (!code || item.istatCode === code));
      if (region && matches.length === 0) {
        const { formatRegionNotFoundError } = await getRegionQuery();
        throw new Error(formatRegionNotFoundError(regionInput!));
      }
      return jsonSafe({
        referenceYear: openCivitasSnapshot.referenceYear,
        publishedAt: openCivitasSnapshot.publishedAt,
        pagination: { total: matches.length, offset, limit, returned: matches.slice(offset, offset + limit).length },
        data: matches.slice(offset, offset + limit),
        coverage: openCivitasSnapshot.coverage,
        methodology: openCivitasSnapshot.methodology,
        provenance: openCivitasSnapshot.source,
      });
    }
    case "opencivitas_fabbisogni_2021": {
      const { queryOpenCivitas2021 } = await import("@/lib/opencivitas-2021-snapshot");
      if (query.year !== undefined && query.year !== 2021) {
        throw new Error("OpenCivitas FC70TOT è disponibile per il 2021. Il 2022 resta sul dataset opencivitas_fabbisogni.");
      }
      return jsonSafe(queryOpenCivitas2021({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_rifiuti_2022": {
      const { queryOpenCivitas2022Rifiuti } = await import("@/lib/opencivitas-2022-rifiuti-snapshot");
      if (query.year !== undefined && query.year !== 2022) {
        throw new Error("OpenCivitas FC80RIFIUTI è disponibile per il 2022. I servizi totali restano su opencivitas_fabbisogni.");
      }
      return jsonSafe(queryOpenCivitas2022Rifiuti({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_rifiuti_2021": {
      const { queryOpenCivitas2021Rifiuti } = await import("@/lib/opencivitas-2021-rifiuti-snapshot");
      if (query.year !== undefined && query.year !== 2021) {
        throw new Error("OpenCivitas FC70RIFIUTI è disponibile per il 2021. I servizi totali 2021 restano su opencivitas_fabbisogni_2021; i rifiuti 2022 su opencivitas_rifiuti_2022.");
      }
      return jsonSafe(queryOpenCivitas2021Rifiuti({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_viabilita_2022": {
      const { queryOpenCivitas2022Viabilita } = await import("@/lib/opencivitas-2022-viabilita-snapshot");
      if (query.year !== undefined && query.year !== 2022) {
        throw new Error("OpenCivitas FC80TERRVIAB è disponibile per il 2022. I servizi totali restano su opencivitas_fabbisogni.");
      }
      return jsonSafe(queryOpenCivitas2022Viabilita({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_amministrazione_2021": {
      const { queryOpenCivitas2021Amministrazione } = await import("@/lib/opencivitas-2021-amministrazione-snapshot");
      if (query.year !== undefined && query.year !== 2021) {
        throw new Error("OpenCivitas FC70AMMIN è disponibile per il 2021. I servizi totali restano su opencivitas_fabbisogni.");
      }
      return jsonSafe(queryOpenCivitas2021Amministrazione({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_amministrazione_2022": {
      const { queryOpenCivitas2022Amministrazione } = await import("@/lib/opencivitas-2022-amministrazione-snapshot");
      if (query.year !== undefined && query.year !== 2022) {
        throw new Error("OpenCivitas FC80AMMIN è disponibile per il 2022. I servizi totali restano su opencivitas_fabbisogni.");
      }
      return jsonSafe(queryOpenCivitas2022Amministrazione({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_istruzione_2021": {
      const { queryOpenCivitas2021Istruzione } = await import("@/lib/opencivitas-2021-istruzione-snapshot");
      if (query.year !== undefined && query.year !== 2021) {
        throw new Error("OpenCivitas FC70ISTRUZ è disponibile per il 2021. I servizi totali 2021 restano su opencivitas_fabbisogni_2021.");
      }
      return jsonSafe(queryOpenCivitas2021Istruzione({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_sociale_asili_2022": {
      const { queryOpenCivitas2022SocialeAsili } = await import("@/lib/opencivitas-2022-sociale-asili-snapshot");
      if (query.year !== undefined && query.year !== 2022) {
        throw new Error("OpenCivitas FC80SOCNID è disponibile per il 2022. I servizi totali restano su opencivitas_fabbisogni.");
      }
      return jsonSafe(queryOpenCivitas2022SocialeAsili({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_polizia_2022": {
      const { queryOpenCivitas2022Polizia } = await import("@/lib/opencivitas-2022-polizia-snapshot");
      if (query.year !== undefined && query.year !== 2022) {
        throw new Error("OpenCivitas FC80POLIZIA è disponibile per il 2022. I servizi totali restano su opencivitas_fabbisogni.");
      }
      return jsonSafe(queryOpenCivitas2022Polizia({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_fabbisogni_2015": {
      const { queryOpenCivitas2015 } = await import("@/lib/opencivitas-2015-snapshot");
      if (query.year !== undefined && query.year !== 2015) {
        throw new Error("OpenCivitas FC20TOT è disponibile per il 2015. Le altre annualità restano nei rispettivi dataset.");
      }
      return jsonSafe(queryOpenCivitas2015({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_fabbisogni_2016": {
      const { queryOpenCivitas2016 } = await import("@/lib/opencivitas-2016-snapshot");
      if (query.year !== undefined && query.year !== 2016) {
        throw new Error("OpenCivitas FC30TOT è disponibile per il 2016. Le altre annualità restano nei rispettivi dataset.");
      }
      return jsonSafe(queryOpenCivitas2016({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_fabbisogni_2017": {
      const { queryOpenCivitas2017 } = await import("@/lib/opencivitas-2017-snapshot");
      if (query.year !== undefined && query.year !== 2017) {
        throw new Error("OpenCivitas FC40TOT è disponibile per il 2017. Le altre annualità restano nei rispettivi dataset.");
      }
      return jsonSafe(queryOpenCivitas2017({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_fabbisogni_2018": {
      const { queryOpenCivitas2018 } = await import("@/lib/opencivitas-2018-snapshot");
      if (query.year !== undefined && query.year !== 2018) {
        throw new Error("OpenCivitas FC50TOT è disponibile per il 2018. 2019, 2021 e 2022 restano nei rispettivi dataset.");
      }
      return jsonSafe(queryOpenCivitas2018({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_fabbisogni_2019": {
      const { queryOpenCivitas2019 } = await import("@/lib/opencivitas-2019-snapshot");
      if (query.year !== undefined && query.year !== 2019) {
        throw new Error("OpenCivitas FC60TOT è disponibile per il 2019. 2021 e 2022 restano nei rispettivi dataset.");
      }
      return jsonSafe(queryOpenCivitas2019({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_istruzione_2018":
    case "opencivitas_polizia_2018":
    case "opencivitas_viabilita_2018":
    case "opencivitas_rifiuti_2018":
    case "opencivitas_sociale_asili_2018":
    case "opencivitas_amministrazione_2018": {
      if (query.year !== undefined && query.year !== 2018) {
        throw new Error("Questo dataset OpenCivitas per funzione copre solo il 2018. I servizi totali 2018 restano su opencivitas_fabbisogni_2018; 2019, 2021 e 2022 nei rispettivi dataset.");
      }
      // Import per funzione: ogni richiesta carica un solo snapshot, non tutti e sei.
      const loaders = {
        opencivitas_istruzione_2018: async () => (await import("@/lib/opencivitas-2018-istruzione-snapshot")).queryOpenCivitas2018Istruzione,
        opencivitas_polizia_2018: async () => (await import("@/lib/opencivitas-2018-polizia-snapshot")).queryOpenCivitas2018Polizia,
        opencivitas_viabilita_2018: async () => (await import("@/lib/opencivitas-2018-viabilita-snapshot")).queryOpenCivitas2018Viabilita,
        opencivitas_rifiuti_2018: async () => (await import("@/lib/opencivitas-2018-rifiuti-snapshot")).queryOpenCivitas2018Rifiuti,
        opencivitas_sociale_asili_2018: async () => (await import("@/lib/opencivitas-2018-sociale-asili-snapshot")).queryOpenCivitas2018SocialeAsili,
        opencivitas_amministrazione_2018: async () => (await import("@/lib/opencivitas-2018-amministrazione-snapshot")).queryOpenCivitas2018Amministrazione,
      };
      const queryFunction = await loaders[query.dataset]();
      return jsonSafe(queryFunction({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_istruzione_2019": {
      if (query.year !== undefined && query.year !== 2019) {
        throw new Error("Questo dataset OpenCivitas per funzione copre solo il 2019. I servizi totali 2019 restano su opencivitas_fabbisogni_2019; 2021 e 2022 nei rispettivi dataset.");
      }
      const { queryOpenCivitas2019Istruzione } = await import("@/lib/opencivitas-2019-istruzione-snapshot");
      return jsonSafe(queryOpenCivitas2019Istruzione({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_polizia_2019": {
      if (query.year !== undefined && query.year !== 2019) {
        throw new Error("Questo dataset OpenCivitas per funzione copre solo il 2019. I servizi totali 2019 restano su opencivitas_fabbisogni_2019; 2021 e 2022 nei rispettivi dataset.");
      }
      const { queryOpenCivitas2019Polizia } = await import("@/lib/opencivitas-2019-polizia-snapshot");
      return jsonSafe(queryOpenCivitas2019Polizia({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_viabilita_2019": {
      if (query.year !== undefined && query.year !== 2019) {
        throw new Error("Questo dataset OpenCivitas per funzione copre solo il 2019. I servizi totali 2019 restano su opencivitas_fabbisogni_2019; 2021 e 2022 nei rispettivi dataset.");
      }
      const { queryOpenCivitas2019Viabilita } = await import("@/lib/opencivitas-2019-viabilita-snapshot");
      return jsonSafe(queryOpenCivitas2019Viabilita({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_rifiuti_2019": {
      if (query.year !== undefined && query.year !== 2019) {
        throw new Error("Questo dataset OpenCivitas per funzione copre solo il 2019. I servizi totali 2019 restano su opencivitas_fabbisogni_2019; 2021 e 2022 nei rispettivi dataset.");
      }
      const { queryOpenCivitas2019Rifiuti } = await import("@/lib/opencivitas-2019-rifiuti-snapshot");
      return jsonSafe(queryOpenCivitas2019Rifiuti({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_sociale_asili_2019": {
      if (query.year !== undefined && query.year !== 2019) {
        throw new Error("Questo dataset OpenCivitas per funzione copre solo il 2019. I servizi totali 2019 restano su opencivitas_fabbisogni_2019; 2021 e 2022 nei rispettivi dataset.");
      }
      const { queryOpenCivitas2019SocialeAsili } = await import("@/lib/opencivitas-2019-sociale-asili-snapshot");
      return jsonSafe(queryOpenCivitas2019SocialeAsili({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencivitas_amministrazione_2019": {
      if (query.year !== undefined && query.year !== 2019) {
        throw new Error("Questo dataset OpenCivitas per funzione copre solo il 2019. I servizi totali 2019 restano su opencivitas_fabbisogni_2019; 2021 e 2022 nei rispettivi dataset.");
      }
      const { queryOpenCivitas2019Amministrazione } = await import("@/lib/opencivitas-2019-amministrazione-snapshot");
      return jsonSafe(queryOpenCivitas2019Amministrazione({
        region: query.region,
        code: query.code,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "opencoesione_progetti": {
      const {
        deriveOpenCoesioneDimension,
        openCoesionePaymentCostRatio,
        openCoesioneSnapshot,
      } = await import("@/lib/opencoesione-snapshot");
      const derive = (items: typeof openCoesioneSnapshot.themes) =>
        items.map((item) =>
          deriveOpenCoesioneDimension(item, openCoesioneSnapshot.totals.publicCostCents),
        );
      return jsonSafe({
        ...openCoesioneSnapshot,
        derived: {
          paymentCostRatio: openCoesionePaymentCostRatio,
          themes: derive(openCoesioneSnapshot.themes),
          natures: derive(openCoesioneSnapshot.natures),
          statuses: derive(openCoesioneSnapshot.statuses),
          definitions: {
            costPaymentDifferenceCents:
              "Differenza contabile fra costo pubblico e pagamenti: non è debito né arretrato e può essere negativa.",
          },
          caveat:
            "Le medie per progetto sono rapporti contabili fra record eterogenei; non misurano qualità, risultato, completamento o irregolarità.",
        },
      });
    }
    case "pnrr_asili": {
      const { queryPnrrChildcare } = await import("@/lib/pnrr-childcare-snapshot");
      return jsonSafe(queryPnrrChildcare({
        cup: query.cup,
        query: query.query,
        region: query.region,
        province: query.province,
        limit: query.limit,
        offset: query.offset,
      }));
    }
    case "anac_operatori": {
      const { queryAnacOperatorAwards } = await import("@/lib/anac-operator-public-view");
      return jsonSafe(queryAnacOperatorAwards({ query: query.query, code: query.code, measure: query.measure, limit: query.limit }, options.signal));
    }
    case "anac_cig_snapshot": {
      const { getAnacCigSnapshot } = await import("@/lib/anac-cig-snapshot");
      return jsonSafe(getAnacCigSnapshot(query.year));
    }
    case "inps_invalidita_civile": {
      const { queryInpsCivilInvalidity } = await import("@/lib/inps-invalidity-snapshot");
      return jsonSafe(queryInpsCivilInvalidity({ year: query.year, region: query.region }));
    }
    case "inps_pensioni_vigenti": {
      const { queryInpsPensionsOsservatorio } = await import("@/lib/inps-pensions-snapshot");
      return jsonSafe(queryInpsPensionsOsservatorio());
    }
    case "istat_pensioni_prestazioni":
    case "istat_pensionati_persone": {
      const cacheKey = JSON.stringify([query.dataset, query.year ?? null, query.territory ?? null]);
      const cached = istatPensionsMcpCache.get(cacheKey);
      if (cached !== undefined) return cached;
      const { queryIstatPensions } = cachedIstatPensionsMod
        ?? (cachedIstatPensionsMod = await import("@/lib/istat-pensions-snapshot"));
      const result = queryIstatPensions({ year: query.year, territory: query.territory });
      const { pensionBenefits, pensioners, ...shared } = result;
      const payload = query.dataset === "istat_pensioni_prestazioni"
        ? freezeJsonClean({ ...shared, dataset: query.dataset, pensionBenefits })
        : freezeJsonClean({ ...shared, dataset: query.dataset, pensioners });
      return setBoundedCache(istatPensionsMcpCache, cacheKey, payload, 256);
    }
    case "eurostat_cofog": {
      const { queryEurostatCofogPublic } = await import("@/lib/eurostat-cofog-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryEurostatCofogPublic({ geo: query.country, year: query.year, function: query.cofog }),
      });
    }
    case "eurostat_conti_pa": {
      const { queryEurostatGovMain } = await import("@/lib/eurostat-gov-main-snapshot");
      return jsonSafe({ dataset: query.dataset, ...queryEurostatGovMain({ year: query.year, naItem: query.code }) });
    }
    case "mef_iva": {
      const { queryMefIva } = await import("@/lib/mef-iva-snapshot");
      return jsonSafe({ dataset: query.dataset, ...queryMefIva({
        year: query.year, breakdown: query.breakdown, limit: query.limit, offset: query.offset,
      }) });
    }
    case "eu_vat_gap_italy": {
      const { queryEuVatGapItaly } = await import("@/lib/eu-vat-gap-italy-snapshot");
      return jsonSafe({ dataset: query.dataset, ...queryEuVatGapItaly({ year: query.year }) });
    }
    case "istat_permessi_costruire": {
      const { queryIstatPermessiCostruire } = await import("@/lib/istat-permessi-costruire-snapshot");
      const table = query.table === undefined
        ? undefined
        : (["a1", "a2", "a3", "a4"] as const).find((id) => id === query.table);
      if (query.table !== undefined && table === undefined) {
        throw new Error("Tavola non canonica: usare a1, a2, a3 o a4.");
      }
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatPermessiCostruire({ year: query.year, table }),
      });
    }
    case "mef_tax_gap_nazionale": {
      const { queryMefTaxGapNazionale } = await import("@/lib/mef-tax-gap-nazionale-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryMefTaxGapNazionale({ year: query.year, tax: query.tax }),
      });
    }
    case "eurostat_taxag": {
      const { queryEurostatTaxag } = await import("@/lib/eurostat-taxag-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryEurostatTaxag({ year: query.year, sector: query.sector, tax: query.tax }),
      });
    }
    case "eurostat_sha_health": {
      const { queryEurostatShaHealth } = await import("@/lib/eurostat-sha-health-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryEurostatShaHealth({ year: query.year, scheme: query.code }),
      });
    }
    case "mef_irpef_dettaglio": {
      const { queryMefIrpefDettaglio } = await import("@/lib/mef-irpef-dettaglio-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryMefIrpefDettaglio({ family: query.family, breakdown: query.breakdown, year: query.year, limit: query.limit, offset: query.offset }),
      });
    }
    case "inps_naspi": {
      const { queryInpsNaspi } = await import("@/lib/inps-naspi-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryInpsNaspi({ table: query.table, measure: query.measure, year: query.year, territory: query.territory }),
      });
    }
    case "manovra_2027": {
      const [{ queryManovra2027 }, { loadManovraTriennio }] = await Promise.all([import("@/lib/manovra-mcp"), import("@/lib/manovra-triennio-store")]);
      const { table, code, family, region, query: text, limit: rows, offset: from } = query;
      // Only the forecasts need the second snapshot, from the Government's text.
      const [data, quadro] = await Promise.all([
        loadManovraTriennio(),
        table === "previsioni" ? import("@/lib/manovra-2027-store").then((store) => store.loadManovra2027()) : undefined,
      ]);
      return jsonSafe({ dataset: query.dataset, ...queryManovra2027(data, { table, code, family, region, query: text, limit: rows, offset: from }, quadro) });
    }
    case "rna_aiuti_stato": {
      const { queryRnaAiutiStato } = await import("@/lib/rna-aiuti-stato-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryRnaAiutiStato({ table: query.table, year: query.year, key: query.code, form: query.family }),
      });
    }
    case "inps_assegno_unico": {
      const { queryInpsAssegnoUnico } = await import("@/lib/inps-assegno-unico-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryInpsAssegnoUnico({
          table: query.table,
          year: query.year,
          province: query.province,
          region: query.region,
        }),
      });
    }
    case "inps_integrazioni_salariali": {
      const { queryInpsIntegrazioniSalariali } = await import(
        "@/lib/inps-integrazioni-salariali-snapshot"
      );
      return jsonSafe({
        dataset: query.dataset,
        ...queryInpsIntegrazioniSalariali({
          table: query.table,
          year: query.year,
          month: query.period,
          region: query.region,
          interventionType: query.code,
        }),
      });
    }
    case "aifa_farmaci_spesa": {
      const { queryAifaSpesaConsumi } = await import("@/lib/aifa-spesa-consumi-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryAifaSpesaConsumi({
          year: query.year,
          regionCode: query.region,
          class: query.band,
          atc2: query.code,
        }),
      });
    }
    case "inps_cig_fondi_solidarieta": {
      const { queryInpsCigFondiSolidarieta } = await import(
        "@/lib/inps-cig-fondi-solidarieta-snapshot"
      );
      return jsonSafe({
        dataset: query.dataset,
        ...queryInpsCigFondiSolidarieta({
          year: query.year,
          month: query.period,
          region: query.region,
          fundManagement: query.code,
          sector: query.sector,
        }),
      });
    }
    case "inl_vigilanza": {
      const { queryInlVigilanza } = await import("@/lib/inl-vigilanza-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryInlVigilanza({
          year: query.year,
          table: query.table,
          territory: query.territory,
          sector: query.sector,
        }),
      });
    }
    case "istat_cofog": {
      const { queryIstatCofog } = await import("@/lib/istat-cofog-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatCofog({ area: query.territory, year: query.year, function: query.cofog }),
      });
    }
      case "istat_epea": {
      const { queryIstatEpea } = await import("@/lib/istat-epea-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatEpea({ year: query.year, sector: query.sector, cepa: query.cepa }),
      });
    }
    case "istat_poverta_assoluta": {
      const { queryIstatPovertaAssoluta } = await import("@/lib/istat-poverta-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatPovertaAssoluta({ territory: query.territory, year: query.year, measure: query.measure }),
      });
    }
    case "istat_poverta_relativa": {
      const { queryIstatPovertaRelativa } = await import("@/lib/istat-poverta-relativa-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatPovertaRelativa({ territory: query.territory, year: query.year, measure: query.measure }),
      });
    }
    case "istat_poverta_soglia_assoluta": {
      options.signal?.throwIfAborted();
      const { queryIstatPovertaSogliaAssoluta } = await import("@/lib/istat-poverta-soglia-assoluta-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatPovertaSogliaAssoluta({
          territory: query.territory,
          year: query.year,
          householdTypology: query.family,
          municipalitySize: query.band,
          limit: query.limit,
          offset: query.offset,
        }, options),
      });
    }
    case "istat_poverta_soglia_relativa": {
      options.signal?.throwIfAborted();
      const { queryIstatPovertaSogliaRelativa } = await import("@/lib/istat-poverta-soglia-relativa-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatPovertaSogliaRelativa({
          territory: query.territory,
          year: query.year,
          householdComposition: query.band,
          limit: query.limit,
          offset: query.offset,
        }, options),
      });
    }
    case "istat_poverta_regioni": {
      options.signal?.throwIfAborted();
      const { queryIstatPovertaRegioni } = await import("@/lib/istat-poverta-regioni-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatPovertaRegioni({
          territory: query.territory,
          measure: query.measure,
          year: query.year,
          limit: query.limit,
          offset: query.offset,
        }, options),
      });
    }
    case "eurostat_arope": {
      options.signal?.throwIfAborted();
      const { queryEurostatArope } = await import("@/lib/eurostat-arope-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryEurostatArope({
          territory: query.territory,
          year: query.year,
          limit: query.limit,
          offset: query.offset,
        }, options),
      });
    }
    case "istat_bes_economico": {
      const { queryIstatBes } = await import("@/lib/istat-bes-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBes({
          territory: query.territory,
          year: query.year,
          indicator: query.measure,
          sex: query.sex,
        }),
      });
    }
    case "istat_bes_salute": {
      const { queryIstatBesSalute } = await import("@/lib/istat-bes-salute-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBesSalute({ territory: query.territory, year: query.year, indicator: query.measure,
          sex: query.sex, limit: query.limit, offset: query.offset }),
      });
    }
    case "istat_bes_istruzione": {
      options.signal?.throwIfAborted();
      const { queryIstatBesIstruzione } = await import("@/lib/istat-bes-istruzione-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBesIstruzione({ territory: query.territory, year: query.year, indicator: query.measure,
          sex: query.sex, limit: query.limit, offset: query.offset }, options),
      });
    }
    case "istat_bes_lavoro": {
      options.signal?.throwIfAborted();
      const { queryIstatBesLavoro } = await import("@/lib/istat-bes-lavoro-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBesLavoro({ territory: query.territory, year: query.year, indicator: query.measure,
          sex: query.sex, limit: query.limit, offset: query.offset }, options),
      });
    }
    case "istat_bes_relazioni": {
      options.signal?.throwIfAborted();
      const { queryIstatBesRelazioni } = await import("@/lib/istat-bes-relazioni-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBesRelazioni({ territory: query.territory, year: query.year, indicator: query.measure,
          sex: query.sex, limit: query.limit, offset: query.offset }, options),
      });
    }
    case "istat_bes_politica": {
      options.signal?.throwIfAborted();
      const { queryIstatBesPolitica } = await import("@/lib/istat-bes-politica-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBesPolitica({ territory: query.territory, year: query.year, indicator: query.measure,
          sex: query.sex, limit: query.limit, offset: query.offset }, options),
      });
    }
    case "istat_bes_sicurezza": {
      options.signal?.throwIfAborted();
      const { queryIstatBesSicurezza } = await import("@/lib/istat-bes-sicurezza-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBesSicurezza({ territory: query.territory, year: query.year, indicator: query.measure,
          sex: query.sex, limit: query.limit, offset: query.offset }, options),
      });
    }
    case "istat_bes_paesaggio": {
      options.signal?.throwIfAborted();
      const { queryIstatBesPaesaggio } = await import("@/lib/istat-bes-paesaggio-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBesPaesaggio({ territory: query.territory, year: query.year, indicator: query.measure,
          sex: query.sex, limit: query.limit, offset: query.offset }, options),
      });
    }
    case "istat_bes_servizi": {
      options.signal?.throwIfAborted();
      const { queryIstatBesServizi } = await import("@/lib/istat-bes-servizi-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBesServizi({ territory: query.territory, year: query.year, indicator: query.measure,
          sex: query.sex, limit: query.limit, offset: query.offset }, options),
      });
    }
    case "istat_bes_ambiente": {
      options.signal?.throwIfAborted();
      const { queryIstatBesAmbiente } = await import("@/lib/istat-bes-ambiente-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBesAmbiente({ territory: query.territory, year: query.year, indicator: query.measure,
          sex: query.sex, limit: query.limit, offset: query.offset }, options),
      });
    }
    case "istat_bes_innovazione": {
      options.signal?.throwIfAborted();
      const { queryIstatBesInnovazione } = await import("@/lib/istat-bes-innovazione-snapshot");
      return jsonSafe({
        dataset: query.dataset,
        ...queryIstatBesInnovazione({ territory: query.territory, year: query.year, indicator: query.measure,
          sex: query.sex, limit: query.limit, offset: query.offset }, options),
      });
    }
    case "consip_ordini": {
      const { queryConsipOrdini } = await import("@/lib/consip-ordini-snapshot");
      return jsonSafe({ dataset: query.dataset, ...queryConsipOrdini({ year: query.year, channel: query.channel }) });
    }
    case "cpt_finanza_regionale": {
      const { queryCptRegionalFiscal } = await import("@/lib/cpt-regional-fiscal-snapshot");
      return jsonSafe(queryCptRegionalFiscal({ year: query.year, region: query.region }));
    }
    case "mef_irpef_comunale": {
      const cacheKey = JSON.stringify([
        query.year ?? null,
        query.level ?? null,
        query.region ?? null,
        query.province ?? null,
        query.code ?? null,
        query.query ?? null,
        query.detail ?? null,
        query.limit ?? null,
        query.offset ?? null,
      ]);
      const cached = mefIrpefMcpCache.get(cacheKey);
      if (cached !== undefined) return cached;
      const { queryMefMunicipalIrpef } = cachedMefIrpefMod
        ?? (cachedMefIrpefMod = await import("@/lib/mef-irpef-snapshot"));
      return setBoundedCache(mefIrpefMcpCache, cacheKey, freezeJsonClean(queryMefMunicipalIrpef({
        year: query.year,
        level: query.level,
        region: query.region,
        province: query.province,
        code: query.code,
        query: query.query,
        detail: query.detail,
        limit: query.limit,
        offset: query.offset,
      })), 140);
    }
    case "ipa_enti": {
      const { getIpaEntityByCode, searchIpaEntities } = await import("@/lib/ipa");
      if (query.code?.trim()) {
        const record = await getIpaEntityByCode(query.code.trim(), options.signal);
        return jsonSafe({ record, found: record !== null });
      }
      return jsonSafe(await searchIpaEntities({ query: query.query, limit, offset, signal: options.signal }));
    }
    case "ipa_struttura": {
      const code = requireText(query.code, "code");
      const { getIpaOrganizationStructure } = await import("@/lib/ipa-structure");
      return jsonSafe(await getIpaOrganizationStructure(code, limit, offset, { signal: options.signal }));
    }
    case "mef_partecipazioni": {
      const { mefParticipationsSnapshot } = await import("@/lib/mef-participations-snapshot");
      return jsonSafe(mefParticipationsSnapshot);
    }
    case "consulenti_incarichi": {
      const { consulentiSnapshot } = await import("@/lib/consulenti-snapshot");
      const year = query.year;
      const filterYear = <T extends { year: number }>(items: T[]) => year ? items.filter((item) => item.year === year) : items;
      return jsonSafe({
        ...consulentiSnapshot,
        externalAppointments: filterYear(consulentiSnapshot.externalAppointments),
        employeeAppointments: filterYear(consulentiSnapshot.employeeAppointments),
      });
    }
    case "consulenti_incarichi_territori": {
      const {
        consulentiRegionaliSnapshot,
        getConsulentiRegionaliYear,
      } = await import("@/lib/consulenti-regionali-snapshot");
      if (query.year !== undefined) {
        return jsonSafe({
          ...consulentiRegionaliSnapshot,
          years: [getConsulentiRegionaliYear(query.year)],
        });
      }
      return jsonSafe(consulentiRegionaliSnapshot);
    }
    case "parlamento_bilanci": {
      const { parliamentSnapshot } = await import("@/lib/parliament-snapshot");
      return jsonSafe({
        ...parliamentSnapshot,
        chambers: parliamentSnapshot.chambers
          .filter((item) => !query.chamber || item.id === query.chamber)
          .map((item) => ({ ...item, statements: item.statements.filter((statement) => !query.year || statement.year === query.year) }))
          .filter((item) => item.statements.length > 0),
      });
    }
    case "controlli_segnali": {
      const {
        auditClassifications,
        auditMethodology,
        auditReviewedAt,
        auditSignals,
        procurementComparisons,
      } = await import("@/lib/audit-data");
      const { queryOpenCivitasSpendingOutliers } = await import("@/lib/opencivitas-outliers");
      const area = query.area?.trim().toLocaleLowerCase("it-IT");
      const result: Record<string, unknown> = {
        reviewedAt: auditReviewedAt,
        signals: auditSignals.filter((signal) =>
          (!area || signal.area.toLocaleLowerCase("it-IT") === area) &&
          (!query.year || signal.referenceDate.startsWith(String(query.year)))),
        classifications: auditClassifications,
        procurementComparisons,
        methodology: auditMethodology,
      };
      if (area === "spesa-comuni") {
        result.spendingOutliers = queryOpenCivitasSpendingOutliers({
          year: query.year,
          region: query.region,
          limit: query.limit,
          offset: query.offset,
        });
      }
      return jsonSafe(result);
    }
    case "debito_pubblico_italiano": {
      const day = Math.floor(Date.now() / 86_400_000);
      if (cachedPublicDebtMcp !== null && cachedPublicDebtDay === day) {
        return cachedPublicDebtMcp;
      }
      const { getPublicDebtView } = cachedPublicDebtMod
        ?? (cachedPublicDebtMod = await import("@/lib/public-debt"));
      const next = freezeJsonClean(getPublicDebtView());
      cachedPublicDebtMcp = next;
      cachedPublicDebtDay = day;
      return next;
    }
    case "registro_fonti": {
      const { publicSources } = await import("@/lib/sources");
      const term = query.query?.trim().toLocaleLowerCase("it-IT");
      return jsonSafe(publicSources.filter((source) => !term || [source.name, source.owner, source.area, source.note]
        .some((value) => value.toLocaleLowerCase("it-IT").includes(term))));
    }
    case "spesa_pa_dettaglio": {
      const code = requireText(query.code, "code");
      return jsonSafe(await publishedData({ ...query, code }, limit, "corpus", options.signal));
    }
    case "dati_sito":
      return jsonSafe(await publishedData(query, limit, "site", options.signal));
    case "company_active_enterprises":
    case "company_workforce":
    case "company_production_value_bands": {
      const { queryCompanyAtlasDataset } = await import("@/lib/company-atlas");
      return jsonSafe(queryCompanyAtlasDataset({
        dataset: query.dataset,
        period: query.period,
        region: query.region,
        sector: query.sector,
        band: query.band,
        limit,
        offset,
      }));
    }
    case "company_turnover_istat": {
      const { queryIstatTurnoverDataset } = await import("@/lib/istat-turnover");
      return jsonSafe(queryIstatTurnoverDataset({
        period: query.period,
        region: query.region,
        sector: query.sector,
        limit,
        offset,
      }));
    }
    case "education_students_by_pathway": {
      const { queryEducationAtlasDataset } = await import("@/lib/education-atlas");
      return jsonSafe(queryEducationAtlasDataset({
        dataset: query.dataset,
        period: query.period,
        region: query.region,
        schoolType: query.schoolType,
        pathway: query.pathway,
        limit,
        offset,
      }));
    }
    default: {
      const unsupported: never = query.dataset;
      throw new Error(`Dataset non supportato: ${String(unsupported)}.`);
    }
  }
}
