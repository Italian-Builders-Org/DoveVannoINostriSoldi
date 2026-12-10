import "server-only";
import type { IpaEntity } from "@/lib/ipa";
import {
  getMunicipalityFinancialProfile,
  tryGetCachedMunicipalityFinancialProfileSync,
  type MunicipalityFinancialProfile,
} from "@/lib/municipality-financial-profile";
import {
  getMunicipalityRealEstate,
  tryGetMunicipalityRealEstateSync,
  type MunicipalityRealEstate,
} from "@/lib/municipality-real-estate";
import {
  getMunicipalitySchoolServices,
  tryGetMunicipalitySchoolServicesSync,
  type MunicipalitySchoolServices,
} from "@/lib/municipality-school-services";
import { getSiopeMunicipalityDetail } from "@/lib/siope-municipality-detail";
export type { MunicipalityPeerBenchmark, ProfileSection, ProfileUnavailableReason } from "@/lib/municipality-financial-profile";

export type MunicipalityProfile = MunicipalityFinancialProfile & Readonly<{
  schoolServices: MunicipalitySchoolServices;
  realEstate: MunicipalityRealEstate;
}>;

export async function getMunicipalityProfile(
  entity: IpaEntity,
  options: Readonly<{ allowCommittedIstatIdentity?: boolean; signal?: AbortSignal }> = {},
): Promise<MunicipalityProfile | null> {
  options.signal?.throwIfAborted();
  const taxCode = entity.codiceFiscale?.trim() ?? "";
  if (!/^\d{11}$/.test(taxCode)) return null;

  // Synchronous warm fast path: single env read, zero Promise.all allocations when caches & stat checks hit.
  const cachedFinancial = tryGetCachedMunicipalityFinancialProfileSync(entity, options);
  if (cachedFinancial !== undefined) {
    const backend = process.env.DVNS_BUILD_DATA_BACKEND ?? process.env.DVNS_DATA_BACKEND ?? "filesystem";
    const schoolIdentity =
      cachedFinancial.irpef.status === "available" &&
      cachedFinancial.irpef.data.record.territory.level === "municipality"
        ? cachedFinancial.irpef.data.record.territory
        : null;
    const syncRealEstate = tryGetMunicipalityRealEstateSync(taxCode, options.signal, backend);
    const syncSchool = tryGetMunicipalitySchoolServicesSync(schoolIdentity, options.signal, backend);
    if (syncRealEstate !== null && syncSchool !== null) {
      return { ...cachedFinancial, schoolServices: syncSchool, realEstate: syncRealEstate };
    }
    const [schoolServices, realEstate] = await Promise.all([
      syncSchool !== null ? syncSchool : getMunicipalitySchoolServices(schoolIdentity, options.signal),
      syncRealEstate !== null ? syncRealEstate : getMunicipalityRealEstate(taxCode, options.signal),
    ]);
    return { ...cachedFinancial, schoolServices, realEstate };
  }

  const siope = getSiopeMunicipalityDetail(taxCode);
  if (!siope || siope.codiceIpa !== entity.codiceIpa) return null;

  // Overlap financial snapshot imports with real-estate corpus lookup on cold start.
  const [financial, realEstate] = await Promise.all([
    getMunicipalityFinancialProfile(entity, options),
    getMunicipalityRealEstate(taxCode, options.signal),
  ]);
  if (!financial) return null;
  options.signal?.throwIfAborted();
  const schoolServices = await getMunicipalitySchoolServices(
    financial.irpef.status === "available" && financial.irpef.data.record.territory.level === "municipality"
      ? financial.irpef.data.record.territory : null,
    options.signal,
  );
  return { ...financial, schoolServices, realEstate };
}
