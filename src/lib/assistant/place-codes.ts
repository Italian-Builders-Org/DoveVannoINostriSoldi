import { OPENCIVITAS_FUNCTIONS_DATASET_ID } from "@/lib/data/opencivitas-function-releases";
import { REGION_NAME_BY_ISTAT_CODE } from "@/lib/italy-regions";
import type { DatasetId, DatasetQuery } from "@/lib/mcp/catalog";
import { municipalityNameKey } from "@/lib/municipality-name-match";

/** Datasets that take places only as codes. Readers and models write names: a model asked for the
 * code either guesses it or gives up, as it did with «PNRR a Napoli». */
export const DATASETS_WITH_PLACE_CODES: readonly DatasetId[] = ["pnrr_progetti", "aifa_farmaci_spesa"];

const isCode = (value: string) => /^\d+$/u.test(value.trim());

function istatRegion(name: string): string {
  const key = municipalityNameKey(name.replace(/^regione\s+/iu, ""));
  const found = Object.entries(REGION_NAME_BY_ISTAT_CODE).find(([, region]) => {
    const known = municipalityNameKey(region);
    return known === key || (key.length >= 6 && known.startsWith(`${key} `));
  });
  if (!found) throw new Error(`Regione non trovata: ${name.slice(0, 60)}.`);
  return found[0];
}

/** PNRR writes Puglia «016», AIFA «160» and splits Trentino-Alto Adige into its two provinces. */
function sourceRegionCode(dataset: DatasetId, istat: string): string {
  if (dataset !== "aifa_farmaci_spesa") return istat.padStart(3, "0");
  if (istat === "04") throw new Error("Trentino-Alto Adige è diviso in due: region 041 (Bolzano) o 042 (Trento).");
  return `${istat}0`;
}

/** Province names are those of their main town, whose ISTAT code starts with the code of the province. */
async function municipalityCode(name: string, what: string): Promise<string> {
  const { availableMunicipalityGeographyYears, municipalityGeographyRows } = await import("@/lib/municipality-geography");
  const key = municipalityNameKey(name.replace(/^(?:provincia|citt[aà] metropolitana)\s+di\s+/iu, ""));
  const matches = municipalityGeographyRows(Math.max(...availableMunicipalityGeographyYears)).filter((row) => municipalityNameKey(row.name) === key);
  // Homonyms exist (Samone, Livo…): without one certain match, ask instead of choosing.
  if (matches.length !== 1) throw new Error(`${what} ${matches.length ? "con più omonimi" : "non trovata"}: ${name.slice(0, 60)}.`);
  return matches[0].istatCode;
}

/** ISTAT code of the one Comune a question names as «Comune di …»; undefined when there is none, or more than one. */
export async function municipalityNamedIn(question: string): Promise<string | undefined> {
  const mentions = [...question.matchAll(/\bcomune\s+di\s+([^,.;:?!()]+)/giu)];
  if (mentions.length !== 1) return undefined;
  const words = mentions[0][1].trim().split(/\s+/u).slice(0, 7);
  // The longest name wins: «San Giovanni in Persiceto per i rifiuti» is not «San Giovanni».
  for (let length = words.length; length > 0; length -= 1) {
    const code = await municipalityCode(words.slice(0, length).join(" "), "Comune").catch(() => undefined);
    if (code) return code;
  }
  return undefined;
}

/** The same query with ISTAT codes where the planner wrote names. */
export async function withPlaceCodes(query: DatasetQuery): Promise<DatasetQuery> {
  // Here only the Comune is a code: the region is a name.
  if (query.dataset === OPENCIVITAS_FUNCTIONS_DATASET_ID) {
    return query.code && !isCode(query.code) ? { ...query, code: await municipalityCode(query.code, "Comune") } : query;
  }
  if (!DATASETS_WITH_PLACE_CODES.includes(query.dataset)) return query;
  const { region, province, territory } = query;
  return {
    ...query,
    ...(region && !isCode(region) ? { region: sourceRegionCode(query.dataset, istatRegion(region)) } : {}),
    ...(province && !isCode(province) ? { province: (await municipalityCode(province, "Provincia")).slice(0, 3) } : {}),
    ...(territory && !isCode(territory) ? { territory: await municipalityCode(territory, "Località") } : {}),
  };
}
