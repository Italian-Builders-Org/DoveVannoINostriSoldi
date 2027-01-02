import { municipalityNamedIn } from "@/lib/assistant/place-codes";
import { OPENCIVITAS_FUNCTION_SECTORS, OPENCIVITAS_FUNCTION_YEARS, OPENCIVITAS_FUNCTIONS_DATASET_ID } from "@/lib/data/opencivitas-function-releases";
import type { DatasetQuery } from "@/lib/mcp/catalog";

/** The dataset refuses a query without year and function, so that no answer mixes them. Readers rarely name
 * a year and the planner is told to omit it: here the application fills in what the question settles.
 * What stays open is left missing, and the dataset's own error asks the planner for a new plan. */

type Sector = (typeof OPENCIVITAS_FUNCTION_SECTORS)[number];

const SECTOR_WORDS: Readonly<Record<Sector, RegExp>> = {
  istruzione: /\b(?:istruzione|scuol[ae]|scolastic\w+)\b/u,
  polizia: /\b(?:polizia|vigili urbani)\b/u,
  viabilita: /\b(?:viabilita|strad[ae])\b/u,
  rifiuti: /\b(?:rifiuti|spazzatura|nettezza urbana)\b/u,
  "sociale-asili": /\b(?:sociale|sociali|asil[oi])\b/u,
  amministrazione: /\bamministrazione\b/u,
};
/** Periods named without a year: the latest release would answer another question. */
const RELATIVE_PERIOD = /\b(?:quest['’]anno|anno (?:scorso|prima|precedente))\b/iu;

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The function named in a text, when it is exactly one. */
function sectorIn(text: string): Sector | undefined {
  const words = plain(text);
  const exact = OPENCIVITAS_FUNCTION_SECTORS.find((sector) => sector === words.trim().replace(/[\s_]+/gu, "-"));
  if (exact) return exact;
  const named = OPENCIVITAS_FUNCTION_SECTORS.filter((sector) => SECTOR_WORDS[sector].test(words));
  return named.length === 1 ? named[0] : undefined;
}

/** The last period the reader named: one year, or `null` when it is not a single year. */
function yearNamed(questions: readonly string[]): number | null | undefined {
  for (const question of [...questions].reverse()) {
    const years = [...new Set(question.match(/\b(?:19|20)\d{2}\b/gu) ?? [])].map(Number);
    if (years.length || RELATIVE_PERIOD.test(question)) return years.length === 1 ? years[0] : null;
  }
  return undefined;
}

/** `questions` are the reader's messages, oldest first. Queries on other datasets come back untouched. */
export async function completeOpenCivitasQuery(query: DatasetQuery, questions: readonly string[]): Promise<DatasetQuery> {
  if (query.dataset !== OPENCIVITAS_FUNCTIONS_DATASET_ID) return query;
  const question = questions.at(-1) ?? "";
  const named = yearNamed(questions);
  const published = OPENCIVITAS_FUNCTION_YEARS.some((year) => year === query.year);
  const year = named === undefined
    ? (published ? query.year : Math.max(...OPENCIVITAS_FUNCTION_YEARS))
    : query.year ?? named ?? undefined;
  const sector = (query.sector && sectorIn(query.sector)) || sectorIn(question) || query.sector;
  const municipality = query.code ? undefined : await municipalityNamedIn(question);
  const completed: DatasetQuery = { ...query, year, sector };
  if (year === undefined) delete completed.year;
  if (sector === undefined) delete completed.sector;
  if (municipality) {
    completed.code = municipality;
    // A whole region in place of the Comune asked would show the first rows of the list.
    delete completed.region;
  }
  return completed;
}
