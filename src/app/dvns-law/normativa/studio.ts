import raw from "../../../../data/dvns-law/normativa-studio.json";

/**
 * Figures of the "Come cambiano le leggi" study, built by
 * scripts/dvns-law/build_normativa_studio.py from the versioning database export.
 */
export type DiffOp = readonly [op: "eq" | "ins" | "del", text: string];
export type Example = Readonly<{ article: number; date: string; by: string; added: number; deleted: number; diff: readonly DiffOp[] }>;

export const studio = raw;
export const examples = raw.examples as unknown as readonly Example[];

const longDate = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const formatDate = (iso: string) => longDate.format(new Date(`${iso}T00:00:00Z`));

/** "L. cost. 11/02/2022, n. 1" -> "Legge cost. 1/2022", twice when two laws took effect together. */
export const shortSource = (source: string) =>
  [...source.matchAll(/L\. cost\. \d{2}\/\d{2}\/(\d{4}), n\. (\d+)/g)].map((m) => `Legge cost. ${m[2]}/${m[1]}`).join(" e ");

export type Reform = Readonly<{ date: string; by: string; articles: readonly number[]; added: number; deleted: number }>;

/** Constitution changes grouped by the day they took effect, newest first. */
export function constitutionalReforms(): readonly Reform[] {
  const byDate = new Map<string, { date: string; by: string; articles: number[]; added: number; deleted: number }>();
  for (const { article, changes } of raw.constitution.changed) {
    for (const change of changes) {
      const reform = byDate.get(change.date) ?? { date: change.date, by: "", articles: [], added: 0, deleted: 0 };
      reform.by ||= shortSource(change.by);
      reform.articles.push(article);
      reform.added += change.added;
      reform.deleted += change.deleted;
      byDate.set(change.date, reform);
    }
  }
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}
