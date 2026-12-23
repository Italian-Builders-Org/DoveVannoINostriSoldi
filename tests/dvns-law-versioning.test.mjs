import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  loadDvnsLawVersioningMeta,
  loadDvnsLawGlobalStats,
  loadDvnsLawFeaturedActIndex,
  loadDvnsLawFeaturedAct,
  listDvnsLawFeaturedCodici,
} = await import("../src/lib/dvns-law-versioning.ts");

test("showcase normativa: meta e indice coerenti con il file locale", () => {
  const meta = loadDvnsLawVersioningMeta();
  assert.equal(meta.corpus_acts, 205_125);
  assert.equal(meta.featured_acts_count, 46);
  assert.match(meta.source, /Normattiva/i);

  const index = loadDvnsLawFeaturedActIndex();
  assert.equal(index.length, 46);
  const codici = listDvnsLawFeaturedCodici();
  assert.equal(codici.length, 46);
  assert.ok(codici.includes("047U0001"));

  const costituzione = loadDvnsLawFeaturedAct("047U0001");
  assert.ok(costituzione);
  assert.equal(costituzione.sample_diffs.length, 52);
  assert.equal(costituzione.current_nodes_truncated, false);

  const stats = loadDvnsLawGlobalStats();
  assert.ok(stats.by_tipo.length > 0);
  assert.ok(stats.top_most_modified_acts[0].commits_count >= 300);
  assert.ok(typeof stats.repealed_breakdown === "object");
});

test("loadDvnsLawFeaturedAct ritorna null per codici fuori vetrina", () => {
  assert.equal(loadDvnsLawFeaturedAct("ZZZZZZZZZ"), null);
});