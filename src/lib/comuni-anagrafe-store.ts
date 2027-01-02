import "server-only";

import { join } from "node:path";

import {
  assertComuniAnagrafeSnapshot,
  type ComuneAnagrafe,
  type ComuniAnagrafeSnapshot,
} from "@/lib/comuni-anagrafe-contract";
import { peerValues } from "@/lib/comuni-anagrafe-distribution";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { getMunicipalityGeographyByTaxCodeIfNameAgrees } from "@/lib/municipality-geography";
import { getMunicipalitySearchEntities } from "@/lib/siope-municipality-detail";

export const COMUNI_ANAGRAFE_PATH = "src/data/generated/comuni-anagrafe.json";
const MAX_BYTES = 16 * 1024 * 1024;

let cached: ComuniAnagrafeSnapshot | undefined;

export function comuniAnagrafe(): ComuniAnagrafeSnapshot {
  cached ??= assertComuniAnagrafeSnapshot(readJsonSnapshot(join(process.cwd(), COMUNI_ANAGRAFE_PATH), MAX_BYTES));
  return cached;
}

let istatByIpa: ReadonlyMap<string, string> | undefined;
let ipaByIstat: ReadonlyMap<string, string> | undefined;

function searchIndex(): ReadonlyMap<string, string> {
  const data = comuniAnagrafe();
  if (!istatByIpa) {
    const map = new Map<string, string>();
    const byTaxCode = new Map<string, string>();
    for (const comune of data.comuni.values()) {
      if (comune.codiceFiscale) byTaxCode.set(comune.codiceFiscale, comune.codiceIstat);
    }
    for (const entity of getMunicipalitySearchEntities()) {
      const taxCode = entity.codiceFiscale;
      if (!taxCode) continue;
      const istat = byTaxCode.get(taxCode)
        ?? getMunicipalityGeographyByTaxCodeIfNameAgrees(data.latestYear, taxCode, entity.denominazione)?.istatCode;
      if (istat) map.set(entity.codiceIpa, istat);
    }
    istatByIpa = map;
  }
  return istatByIpa;
}

export function anagrafeByIpa(codiceIpa: string): ComuneAnagrafe | null {
  const istat = searchIndex().get(codiceIpa);
  return (istat && comuniAnagrafe().comuni.get(istat)) || null;
}

export function anagrafeSummaryByIpa(codiceIpa: string) {
  const comune = anagrafeByIpa(codiceIpa);
  if (!comune) return null;
  const data = comuniAnagrafe();
  const year = data.latestYear;
  const latest = comune.anni.find((item) => item.anno === year);
  return {
    name: comune.comune,
    year,
    band: comune.fascia,
    value: latest?.stipendiPerAbitante ?? null,
    salaries: latest?.personale ?? null,
    total: latest?.perAbitante ?? null,
    median: medianFor(data, year, comune.fascia),
    cause: comune.confrontabile ? null : comune.esito,
    peers: peerValues(data, year, comune.fascia),
  };
}

export type AnagrafeSummary = NonNullable<ReturnType<typeof anagrafeSummaryByIpa>>;

export function ipaFor(codiceIstat: string): string | null {
  ipaByIstat ??= new Map([...searchIndex()].map(([ipa, istat]) => [istat, ipa]));
  return ipaByIstat.get(codiceIstat) ?? null;
}

export function medianFor(data: ComuniAnagrafeSnapshot, year: number, band: string): number | null {
  return data.medians.find((row) => row.anno === year && row.fascia === band)?.stipendiPerAbitante ?? null;
}
