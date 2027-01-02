/**
 * Releases behind the single MCP dataset `opencivitas_funzioni` (#282).
 * Every (year, sector) pair keeps its own snapshot, lock, exclusions and contract:
 * the pair only selects which release answers, it never merges two of them.
 * Crypto-free on purpose: the MCP catalog imports it.
 */
export const OPENCIVITAS_FUNCTIONS_DATASET_ID = "opencivitas_funzioni";

/** 2020 does not exist in the index of the source; 2015-2017 are not integrated yet. */
export const OPENCIVITAS_FUNCTION_YEARS = [2018, 2019, 2021, 2022] as const;

export const OPENCIVITAS_FUNCTION_SECTORS = [
  "istruzione",
  "polizia",
  "viabilita",
  "rifiuti",
  "sociale-asili",
  "amministrazione",
] as const;

type FunctionYear = (typeof OPENCIVITAS_FUNCTION_YEARS)[number];
type FunctionSector = (typeof OPENCIVITAS_FUNCTION_SECTORS)[number];
type Underscored<S extends string> = S extends `${infer Head}-${infer Tail}` ? `${Head}_${Tail}` : S;

/** Per-release ids published before the single dataset: still queryable, no longer advertised. */
export type OpenCivitasFunctionAliasId = `opencivitas_${Underscored<FunctionSector>}_${FunctionYear}`;

function aliasId(year: FunctionYear, sector: FunctionSector): OpenCivitasFunctionAliasId {
  return `opencivitas_${sector.replace("-", "_") as Underscored<FunctionSector>}_${year}`;
}

export const OPENCIVITAS_FUNCTION_ALIAS_IDS: readonly OpenCivitasFunctionAliasId[] =
  OPENCIVITAS_FUNCTION_YEARS.flatMap((year) => OPENCIVITAS_FUNCTION_SECTORS.map((sector) => aliasId(year, sector)));

/** Both filters are mandatory, so no answer can mix years or functions. */
export function resolveOpenCivitasFunctionRelease(query: { year?: number; sector?: string }): OpenCivitasFunctionAliasId {
  const year = OPENCIVITAS_FUNCTION_YEARS.find((value) => value === query.year);
  if (year === undefined) {
    throw new Error(`Specificare year fra ${OPENCIVITAS_FUNCTION_YEARS.join(", ")}: ogni risposta riguarda una sola annualità.`);
  }
  const sector = OPENCIVITAS_FUNCTION_SECTORS.find((value) => value === query.sector);
  if (sector === undefined) {
    throw new Error(`Specificare sector fra ${OPENCIVITAS_FUNCTION_SECTORS.join(", ")}: ogni risposta riguarda una sola funzione.`);
  }
  return aliasId(year, sector);
}
