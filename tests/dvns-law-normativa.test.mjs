import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const text = await readFile(new URL("../data/dvns-law/normativa-studio.json", import.meta.url), "utf8");
const studio = JSON.parse(text);

test("the study file stays small and its totals reconcile", () => {
  assert.ok(text.length < 300_000, "full texts of the laws do not belong in this file");
  assert.equal(studio.by_decade.reduce((sum, r) => sum + r.acts, studio.without_date), studio.corpus.acts);
  assert.equal(studio.by_type.total, studio.corpus.acts);
  assert.ok(studio.by_type.rows.reduce((sum, r) => sum + r.acts, 0) <= studio.by_type.total);
  assert.equal(Object.values(studio.status).reduce((sum, n) => sum + n, 0), studio.corpus.acts);
});

test("the budget chart covers every year, without gaps", () => {
  assert.deepEqual(studio.budget_laws.map((r) => r.year), Array.from({ length: 26 }, (_, i) => 2001 + i));
});

test("no change takes effect after the reference date", () => {
  for (const law of studio.laws) {
    assert.ok(law.changes.length > 0, law.name);
    assert.ok(law.changes.every((date) => date <= studio.as_of && date >= law.since), law.name);
  }
  for (const { article, changes } of studio.constitution.changed) {
    assert.ok(article >= 1 && article <= studio.constitution.articles);
    assert.ok(changes.every((c) => c.date <= studio.as_of && c.date > "1948-01-31"));
  }
});

test("every technical label on the page has its explanation", async () => {
  const { TYPE_NOTES, LAW_NOTES, REPEALER_NOTES } = await import("../src/app/dvns-law/normativa/glossary.ts");
  for (const { type } of studio.by_type.rows) assert.ok(TYPE_NOTES[type], type);
  for (const { codice, name } of studio.laws) assert.ok(LAW_NOTES[codice], name);
  for (const { codice, name } of studio.bulk_repealers) assert.ok(REPEALER_NOTES[codice], name);
});

test("each example shows a real change", () => {
  for (const example of studio.examples) {
    assert.ok(example.diff.some(([op]) => op === "ins" || op === "del"), `articolo ${example.article}`);
    assert.ok(example.by);
  }
});
