import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { selectIntegratedDataset } = await import("../src/lib/integrated-public-view.ts");

test("SIOPE exact code lookups use the row index instead of scanning unrelated years", async () => {
  const result = await selectIntegratedDataset({
    datasetId: "siope-uscite-asl",
    equals: { year: "2025" },
    matchAnyEquals: [{ codiceIpa: "as_CE" }, { taxCode: "as_CE" }],
    limit: 2,
  });
  assert.equal(result.rows.length, 2);
  assert.ok(result.rows.every((row) => row.cells.codiceIpa === "as_CE" && row.cells.year === "2025"));
  assert.ok(result.pagination.scannedRows <= 2_000, `scanned ${result.pagination.scannedRows}`);
});

test("SIOPE absent exact codes fail closed without a corpus scan", async () => {
  const result = await selectIntegratedDataset({
    datasetId: "siope-uscite-asl",
    equals: { year: "2025" },
    matchAnyEquals: [{ codiceIpa: "__missing__" }, { taxCode: "__missing__" }],
    limit: 1,
  });
  assert.deepEqual(result.rows, []);
  assert.equal(result.pagination.scannedRows, 0);
  assert.equal(result.pagination.exhausted, true);
  assert.equal(result.pagination.nextCursor, null);
});

test("SIOPE year filters start inside the indexed year", async () => {
  const result = await selectIntegratedDataset({
    datasetId: "siope-uscite-asl",
    equals: { year: "2026" },
    limit: 2,
  });
  assert.equal(result.rows.length, 2);
  assert.ok(result.rows.every((row) => row.cells.year === "2026"));
  assert.ok(result.pagination.scannedRows <= 1_000, `scanned ${result.pagination.scannedRows}`);
});

test("unindexed structured filters stay bounded and expose cursor continuation", async () => {
  const query = {
    datasetId: "parti-atti",
    equals: { ipa: "__missing__" },
    limit: 1,
  };
  const first = await selectIntegratedDataset(query);
  assert.deepEqual(first.rows, []);
  assert.equal(first.pagination.scannedRows, 8_000);
  assert.equal(first.pagination.exhausted, false);
  assert.equal(typeof first.pagination.nextCursor, "string");
  const second = await selectIntegratedDataset({ ...query, cursor: first.pagination.nextCursor });
  assert.equal(second.pagination.scannedRows, 8_000);
  assert.ok(second.pagination.scanStartSourceRow > first.pagination.scanStartSourceRow);
});
