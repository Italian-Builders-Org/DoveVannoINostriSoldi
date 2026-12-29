import { REGION_NAME_BY_ISTAT_CODE } from "@/lib/italy-regions";
import { municipalityName } from "@/lib/municipality-name";
import { getSiopeMunicipalityPeerObservations } from "@/lib/siope-municipality-detail";
import { availableSiopeYears } from "@/lib/siope-snapshot";

/** Path segments under /territori that are not region slugs. */
export const TERRITORI_STATIC_SEGMENTS = new Set([
  "confronto",
  "fisco",
  "griglia",
  "irpef",
]);

export function territorySlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .toLocaleLowerCase("it-IT")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const REGION_NAMES = [...new Set(Object.values(REGION_NAME_BY_ISTAT_CODE))];

const regionBySlug = new Map(
  REGION_NAMES.map((name) => [territorySlug(name), name]),
);

function resolveRegionName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const bySlug = regionNameFromSlug(territorySlug(trimmed));
  if (bySlug) return bySlug;
  const lower = trimmed.toLocaleLowerCase("it-IT");
  return REGION_NAMES.find((name) => name.toLocaleLowerCase("it-IT") === lower) ?? null;
}

export function regionNameFromSlug(slug: string): string | null {
  const normalized = slug.trim().toLowerCase();
  if (!normalized || TERRITORI_STATIC_SEGMENTS.has(normalized)) return null;
  return regionBySlug.get(normalized) ?? null;
}

export function regionTerritoryPath(regionName: string): string {
  return `/territori/${territorySlug(regionName)}`;
}

export function municipalityTerritoryPath(regionName: string, municipalityNameRaw: string): string {
  return `${regionTerritoryPath(regionName)}/${territorySlug(municipalityName(municipalityNameRaw))}`;
}

export type ResolvedMunicipality = {
  taxCode: string;
  name: string;
  province: string;
  region: string;
};

export function municipalitiesInRegion(year: number, regionName: string): ResolvedMunicipality[] {
  return getSiopeMunicipalityPeerObservations(year)
    .filter((item) => item.region === regionName)
    .map((item) => ({
      taxCode: item.taxCode,
      name: item.name,
      province: item.province,
      region: item.region!,
    }));
}

export function municipalityFromSlug(
  year: number,
  regionName: string,
  comuneSlug: string,
): ResolvedMunicipality | null {
  const target = comuneSlug.trim().toLowerCase();
  if (!target) return null;
  const matches = municipalitiesInRegion(year, regionName).filter(
    (item) => territorySlug(municipalityName(item.name)) === target,
  );
  if (matches.length !== 1) return null;
  return matches[0]!;
}

type LegacyTerritoriParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** Build a permanent redirect target from legacy query-string territori URLs, or null. */
export function territoriLegacyRedirectPath(searchParams: LegacyTerritoriParams): string | null {
  const regionRaw = firstParam(searchParams.regione);
  const comuneRaw = firstParam(searchParams.comune);
  if (!regionRaw && !comuneRaw) return null;

  const regionName = regionRaw ? resolveRegionName(regionRaw) : null;
  if (regionRaw && !regionName) return null;

  const comuneRegion = firstParam(searchParams.comune_regione);
  const resolvedRegion = regionName
    ?? (comuneRegion ? resolveRegionName(comuneRegion) : null);

  let pathname: string;
  if (comuneRaw && resolvedRegion) {
    const year = Number(firstParam(searchParams.anno));
    const lookupYear = availableSiopeYears.includes(year) ? year : availableSiopeYears[0];
    const municipality = municipalityFromSlug(lookupYear, resolvedRegion, territorySlug(comuneRaw))
      ?? municipalitiesInRegion(lookupYear, resolvedRegion).find(
        (item) => municipalityName(item.name).toLocaleLowerCase("it-IT") === comuneRaw.toLocaleLowerCase("it-IT"),
      )
      ?? null;
    if (!municipality) {
      if (regionName) pathname = regionTerritoryPath(regionName);
      else return null;
    } else {
      pathname = municipalityTerritoryPath(resolvedRegion, municipality.name);
    }
  } else if (regionName) {
    pathname = regionTerritoryPath(regionName);
  } else {
    return null;
  }

  const preserved = new URLSearchParams();
  for (const [key, raw] of Object.entries(searchParams)) {
    if (key === "regione" || key === "comune" || key === "comune_regione") continue;
    const value = firstParam(raw);
    if (value) preserved.set(key, value);
  }
  const query = preserved.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function allRegionSlugs(): string[] {
  return REGION_NAMES.map((name) => territorySlug(name));
}