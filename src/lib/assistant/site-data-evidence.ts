import type { AiEvidence, AiSiteLink } from "@/lib/assistant/byok-contracts";
import { cleanSiteLink } from "@/lib/assistant/site-link-map";
import { STOPWORDS } from "@/lib/assistant/site-link-search";
import type { DatasetQuery } from "@/lib/mcp/catalog";

// `dati_sito` reads every group of data the site publishes, in two steps: search the titles, then open
// one code. The first step alone gave the model a list of titles and no figures.

export type SiteDataGroup = { code: string; title: string; dataset?: string };
export const SITE_DATA_GROUPS = 20;
const SEARCH_WORDS = 3;

type ReadIndex = (query: DatasetQuery) => Promise<unknown>;

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function groupsIn(index: unknown): SiteDataGroup[] {
  const rows = record(index).righe;
  return (Array.isArray(rows) ? rows : []).map(record).flatMap(({ codice, titolo, dataset }) =>
    typeof codice === "string" && typeof titolo === "string" ? [{ code: codice, title: titolo.slice(0, 200), ...(typeof dataset === "string" ? { dataset } : {}) }] : []);
}

/** Groups whose title has every word asked; when none does, those matching the longer words one at a time. */
export async function findSiteDataGroups(text: string, read: ReadIndex): Promise<{ groups: SiteDataGroup[]; exact: boolean }> {
  const search = async (query: string) => groupsIn(await read({ dataset: "dati_sito", query, limit: SITE_DATA_GROUPS }));
  const exact = await search(text);
  if (exact.length) return { groups: exact.slice(0, SITE_DATA_GROUPS), exact: true };
  const words = [...new Set(text.toLocaleLowerCase("it-IT").match(/\p{L}{4,}/gu) ?? [])]
    .filter((word) => !STOPWORDS.has(word)).sort((left, right) => right.length - left.length).slice(0, SEARCH_WORDS);
  if (words.length < 2) return { groups: [], exact: false };
  const found = new Map<string, { group: SiteDataGroup; hits: number }>();
  for (const group of (await Promise.all(words.map(search))).flat()) {
    found.set(group.code, { group, hits: (found.get(group.code)?.hits ?? 0) + 1 });
  }
  return { groups: [...found.values()].sort((left, right) => right.hits - left.hits).slice(0, SITE_DATA_GROUPS).map(({ group }) => group), exact: false };
}

/** Titles name the page they feed: «Studio … (/appalti/senza-gara): fonti». */
function titleAndPage(title: string): { title: string; href?: string } {
  const match = title.match(/^(.*?)\s*\((\/[a-z0-9/-]+)\)/u);
  return match?.[1] ? { title: match[1], href: match[2] } : { title };
}

/** Page, title and official sources declared by the group that was read. */
export function siteDataEvidence(data: unknown): { evidence: AiEvidence; page: AiSiteLink | null } | null {
  const { titolo, documento } = record(data);
  if (typeof titolo !== "string") return null;
  const { title, href } = titleAndPage(titolo.trim());
  const page = href ? cleanSiteLink({ href, title }) : null;
  const declared = [record(documento).sources, record(documento).fonti].find(Array.isArray) as unknown[] | undefined;
  const sources = (declared ?? []).map(record).flatMap(({ url, label, titolo: name, name: alternative }) => {
    const text = [label, name, alternative].find((value): value is string => typeof value === "string" && value.trim().length > 0);
    try {
      const parsed = new URL(String(url));
      return text && parsed.protocol === "https:" && !parsed.username && !parsed.password ? [{ name: text.slice(0, 160), url: parsed.href }] : [];
    } catch { return []; }
  }).slice(0, 6);
  return { evidence: { dataset: "dati_sito", title: title.slice(0, 160), ...(page ? { href: page.href } : {}), sources }, page };
}

const TABLES_READ = 2;
const TABLE_ROWS = 60;
/** Tables about the reading itself, never the answer. */
const SERVICE_TABLE = /provenance|provenienza|source|fonti|receipt|sha|url/iu;

/** A group that keeps its rows in separate tables shows only references to them: read the short ones too,
 * otherwise the model has the notes of a study without its figures. A table that fails is left out. */
export async function withSiteTables(data: unknown, read: ReadIndex): Promise<unknown> {
  const { codice, tabelle, uso: _uso, ...rest } = record(data);
  void _uso;
  if (typeof codice !== "string" || !Array.isArray(tabelle)) return data;
  const names = tabelle.map(record).flatMap(({ table, righe }) => typeof table === "string" && typeof righe === "number" && righe > 0 && righe <= TABLE_ROWS && !SERVICE_TABLE.test(table) ? [table] : []).slice(0, TABLES_READ);
  const rows = await Promise.all(names.map((table) => read({ dataset: "dati_sito", code: codice, table, limit: TABLE_ROWS }).then((page) => [[table, record(page).dati]] as const, () => [])));
  return { codice, ...rest, ...(rows.flat().length ? { righePerTabella: Object.fromEntries(rows.flat()) } : {}) };
}
