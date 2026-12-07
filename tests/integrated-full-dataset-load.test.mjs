import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { loadAllIntegratedDatasetRows } = await import("../src/lib/integrated-full-dataset-page.ts");
const { selectIntegratedDataset } = await import("../src/lib/integrated-public-view.ts");
const {
  getIntegratedDatasetLoaderDiagnosticsForTests,
  resetIntegratedDatasetLoaderDiagnosticsForTests,
} = await import("../src/lib/integrated-sources.ts");

// TED open notices: 1,707 public rows in two chunks of 1,000.
const DATASET = "ted-bandi-aperti-italia-2026-10";

async function everyRowThroughPublicPages(q) {
  const rows = [];
  let cursor;
  for (;;) {
    const batch = await selectIntegratedDataset({ datasetId: DATASET, q, cursor, limit: 100 });
    rows.push(...batch.rows);
    cursor = batch.pagination.nextCursor;
    if (!cursor) return rows;
  }
}

async function chunkLoads(run) {
  resetIntegratedDatasetLoaderDiagnosticsForTests();
  const result = await run();
  return { result, loads: getIntegratedDatasetLoaderDiagnosticsForTests().completedChunkLoads };
}

// On the Supabase backend every chunk load is two queries in a transaction, not a cache hit:
// paging 100 rows at a time re-read each chunk ten times and took about 12 s in production.
test("a full dataset load reads each chunk once", async () => {
  const { result, loads } = await chunkLoads(() => loadAllIntegratedDatasetRows(DATASET, undefined));
  assert.equal(result.dataset.publicRows, 1707);
  assert.equal(result.rows.length, 1707);
  assert.equal(loads, 2);
});

test("a full dataset search reads each chunk once", async () => {
  const { loads } = await chunkLoads(() => loadAllIntegratedDatasetRows(DATASET, "servizi"));
  assert.equal(loads, 2);
});

test("a full dataset load returns the same rows, order and query as the public pages", async () => {
  for (const q of [undefined, "", "servizi", "  Servizi  ", "nessuna-corrispondenza-xyz"]) {
    const loaded = await loadAllIntegratedDatasetRows(DATASET, q);
    const paged = await everyRowThroughPublicPages(q);
    assert.deepEqual(loaded.rows, paged, `rows for q=${JSON.stringify(q)}`);
    const first = await selectIntegratedDataset({ datasetId: DATASET, q, limit: 1 });
    assert.equal(loaded.query, first.query);
    assert.deepEqual(loaded.dataset, first.dataset);
  }
});

test("a full dataset load keeps the public query and dataset errors", async () => {
  await assert.rejects(() => loadAllIntegratedDatasetRows(DATASET, "x".repeat(201)), { name: "IntegratedQueryError" });
  await assert.rejects(() => loadAllIntegratedDatasetRows("dataset-inesistente", undefined), { name: "IntegratedDatasetNotFoundError" });
});

const { loadDatasetInsightTeasers } = await import("../src/lib/integrated-dataset-insights.ts");

// /dati renders up to 24 teasers per visit; each read up to two chunks from Supabase on every request.
test("catalog teasers are computed once per release and instance", async () => {
  const ids = ["vincitori", "cig-autorita"];
  const first = await chunkLoads(() => loadDatasetInsightTeasers(ids));
  const second = await chunkLoads(() => loadDatasetInsightTeasers(ids));
  assert.ok(first.loads > 0);
  assert.equal(second.loads, 0);
  assert.equal(second.result.size, 2);
  assert.deepEqual([...second.result], [...first.result]);
});

test("a failed teaser load is not remembered", async () => {
  const ids = ["consulenze-legali"];
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(() => loadDatasetInsightTeasers(ids, { signal: controller.signal }));
  const retry = await chunkLoads(() => loadDatasetInsightTeasers(ids));
  assert.ok(retry.loads > 0, "the retry reads the chunks again");
});
