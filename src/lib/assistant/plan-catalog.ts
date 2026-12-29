import { datasetCatalog, type DatasetId } from "@/lib/mcp/catalog";
import { STOPWORDS } from "@/lib/assistant/site-link-search";
import { linksForDatasetQuery } from "@/lib/assistant/site-link-map";

// The planner reads the catalogue on every question and the provider limits tokens per minute for the
// whole site: sending every detail of every dataset let about six questions a minute exhaust it.
// The first plan therefore names all datasets and details the relevant ones. When it finds nothing the
// engine looks through the lists of the whole site (site-finder.ts).

const DETAILED_DATASETS = 16;
// The summary says what a dataset measures (paid, awarded, declared): titles alone made the planner
// deny data the site has.
const SUMMARY_CHARS = 130;
/** Datasets the planning instructions refer to by name: their filters are always shown. */
const NAMED_IN_INSTRUCTIONS: readonly DatasetId[] = ["siope_comuni", "siope_regioni", "openbdap_spesa_stato", "mef_irpef_comunale", "dati_sito"];

function shortSummary(summary: string): string {
  if (summary.length <= SUMMARY_CHARS) return summary;
  return `${summary.slice(0, SUMMARY_CHARS).replace(/\s+\S*$/u, "")}…`;
}

/** Italian words without accents and final vowels, so «scuola» and «scuole» meet. */
function stems(text: string): string[] {
  const words = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[a-z]{3,}/gu) ?? [];
  return [...new Set(words.filter((word) => !STOPWORDS.has(word)).map((word) => {
    const stem = word.replace(/[aeiou]+$/u, "");
    // «IVA», «Imu», «Asl»: a short word or acronym stripped of its vowel would no longer be itself.
    return stem.length >= 3 ? stem : word;
  }))];
}

function sameWord(left: string, right: string): boolean {
  if (left === right) return true;
  const [short, long] = left.length < right.length ? [left, right] : [right, left];
  return short.length >= 5 && long.startsWith(short);
}

/** Where a word counts, and how much. The site pages built on a dataset name its topic in the readers' words:
 * «Conto Economico degli enti del SSN» is reached from «sanità» through /spese/sanita. */
const INDEX = datasetCatalog.map((entry) => {
  const pages = linksForDatasetQuery({ dataset: entry.id }).map(({ href, title }) => `${href.replace(/[?#].*$/u, "")} ${title}`);
  return { id: entry.id, fields: [
    { weight: 3, words: stems(`${entry.id.replaceAll("_", " ")} ${entry.title}`) },
    { weight: 2, words: stems(pages.join(" ")) },
    { weight: 1, words: stems(entry.summary) },
    { weight: 0.5, words: stems(entry.caveat ?? "") },
  ] };
});

/** Datasets whose name or summary shares the rarer words of the questions, most relevant first. */
export function relevantDatasets(questions: readonly string[]): Set<DatasetId> {
  const words = stems(questions.join(" "));
  const scores = new Map<DatasetId, number>();
  for (const word of words) {
    const hits = INDEX.flatMap(({ id, fields }) => {
      const weight = fields.find(({ words: field }) => field.some((stem) => sameWord(stem, word)))?.weight;
      return weight ? [{ id, weight }] : [];
    });
    // A word found in most datasets says little about which one is meant.
    const rarity = Math.log(1 + INDEX.length / Math.max(1, hits.length));
    for (const { id, weight } of hits) scores.set(id, (scores.get(id) ?? 0) + weight * rarity);
  }
  // Editions of one dataset (…_2018, …_2022) would fill the list with copies: detail the latest, the titles name the others.
  const latest = new Map<string, DatasetId>();
  for (const id of scores.keys()) {
    const family = id.replace(/_\d{4}$/u, "");
    if ((latest.get(family) ?? "") < id) latest.set(family, id);
  }
  const ranked = [...scores].filter(([id]) => latest.get(id.replace(/_\d{4}$/u, "")) === id).sort((left, right) => right[1] - left[1]).map(([id]) => id);
  return new Set([...NAMED_IN_INSTRUCTIONS, ...ranked.filter((id) => !NAMED_IN_INSTRUCTIONS.includes(id)).slice(0, DETAILED_DATASETS - NAMED_IN_INSTRUCTIONS.length)]);
}

/** Catalogue lines for the planner: details for some datasets, titles for all the others. */
export function planningCatalog(detailed: ReadonlySet<string>): string {
  const rows = datasetCatalog.filter(({ id }) => detailed.has(id)).map(({ id, title, filters, exampleQuery, summary }) => JSON.stringify([
    id, title, filters,
    Object.fromEntries(Object.entries(exampleQuery).filter(([key]) => key !== "dataset")),
    shortSummary(summary),
  ]));
  const others = datasetCatalog.filter(({ id }) => !detailed.has(id)).map(({ id, title }) => `${id}: ${title}`);
  return `Ogni riga del catalogo contiene [dataset, titolo, filtri ammessi, filtri di esempio, che cosa misura], in questo ordine.
Catalogo verificato dall'applicazione:
${rows.join("\n")}${others.length ? `
Altri dataset disponibili (nome: titolo). Se uno risponde meglio alla domanda scegli quello, anche senza filtri: l'app te ne mostrerà i filtri prima di leggerlo.
${others.join("\n")}` : ""}`;
}
