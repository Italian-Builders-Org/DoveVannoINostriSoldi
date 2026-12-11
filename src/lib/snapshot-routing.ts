export const SNAPSHOT_PREFIX = "/snapshot-pages/";
export const IPA_CODE = /^[A-Za-z0-9_]{1,100}$/;
export const DATASET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const OPERATOR_REF = /^op-[0-9]{8}$/;
/** Conto Annuale institution codes in the committed occupation index. */
export const OCCUPAZIONE_INSTITUTION_CODE = /^\d{1,10}$/;
const COMPARE_QUERY_KEYS = ["ente", "con", "regione", "zona", "costa"] as const;
const DVNS_LAW_QUERY_KEYS = ["categoria", "blocco", "ente", "grado", "anno", "q", "pagina"] as const;
/** Public `view=` values that share a deployment snapshot when unfiltered. */
export const CACHED_ENTITY_VIEWS = new Set(["summary", "operators", "procedures", "awards"]);
/**
 * ISR path slugs under `/snapshot-pages/enti/[codice]/[view]`.
 * `operators-value` is the unfiltered ranking by attributed value; `operators` stays count.
 */
export const CACHED_ENTITY_SNAPSHOT_SLUGS = new Set([
  "summary",
  "operators",
  "operators-value",
  "procedures",
  "awards",
]);

export function entitySnapshotSlug(view: string, metric: string | null): string | null {
  if (!CACHED_ENTITY_VIEWS.has(view)) return null;
  if (view === "operators" && metric === "value") return "operators-value";
  return view;
}

export function entitySearchParamsFromSlug(slug: string): { view: string; metric?: string } | null {
  if (slug === "operators-value") return { view: "operators", metric: "value" };
  if (CACHED_ENTITY_VIEWS.has(slug)) return { view: slug };
  return null;
}

/** Municipal compare URLs use only these keys; duplicates (except repeated `con`) break the cache key. */
export function isCacheableCompareQuery(query: URLSearchParams): boolean {
  for (const key of COMPARE_QUERY_KEYS) {
    if (!query.has(key)) continue;
    const all = query.getAll(key);
    if (key === "con") {
      if (all.length > 8) return false;
      continue;
    }
    if (all.length !== 1) return false;
  }
  return true;
}

/** DVNS Law filters expose at most one value per parameter; duplicate keys stay dynamic. */
export function isCacheableDvnsLawQuery(query: URLSearchParams): boolean {
  for (const key of DVNS_LAW_QUERY_KEYS) {
    if (!query.has(key)) continue;
    if (query.getAll(key).length !== 1) return false;
  }
  return true;
}

export function publicSnapshotPath(path: string): string | null {
  const parts = path.slice(SNAPSHOT_PREFIX.length).split("/");
  if (parts[0] === "enti" && parts.length === 3 && IPA_CODE.test(parts[1]!) && CACHED_ENTITY_SNAPSHOT_SLUGS.has(parts[2]!)) {
    return `/enti/${parts[1]}/appalti`;
  }
  if (parts[0] === "dati" && parts.length === 2 && parts[1]!.length <= 200 && DATASET_ID.test(parts[1]!)) return `/dati/${parts[1]}`;
  if (parts[0] === "operatori" && parts.length === 2 && OPERATOR_REF.test(parts[1]!)) return `/appalti/operatori/${parts[1]}`;
  if (parts[0] === "comuni" && parts[1] === "confronta" && parts.length === 2) return "/comuni/confronta";
  if (parts[0] === "comuni" && parts.length === 2 && IPA_CODE.test(parts[1]!)) return "/comuni";
  if (parts[0] === "studi" && parts[1] === "dvns-law" && parts.length === 2) return "/studi/dvns-law";
  if (parts[0] === "studi" && parts[1] === "dvns-law" && parts[2] === "report" && parts.length === 3) {
    return "/studi/dvns-law/report";
  }
  if (
    parts[0] === "personale-pa"
    && parts[1] === "conto-annuale"
    && parts.length === 2
  ) {
    return "/personale-pa/conto-annuale";
  }
  if (
    parts[0] === "personale-pa"
    && parts[1] === "conto-annuale"
    && parts.length === 3
    && OCCUPAZIONE_INSTITUTION_CODE.test(parts[2]!)
  ) {
    return `/personale-pa/conto-annuale/${parts[2]}`;
  }
  return null;
}

/** Server rewrites and client URL bars must select the same navigation. */
export function publicSurfacePath(path: string): string {
  return path.startsWith(SNAPSHOT_PREFIX) ? publicSnapshotPath(path) ?? path : path;
}
