import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  MedicalDeviceQueryError,
  aggregateMedicalDeviceSpending,
  assertIndexReceipts,
  getMedicalDeviceProfile,
  listMedicalDeviceFilters,
  listMedicalDeviceAggregateFacts,
  listMedicalDeviceFacts,
  medicalDeviceRegionLabel,
  medicalDeviceRegionName,
  searchMedicalDevices,
} = await import("../src/lib/medical-device-spending.ts");

test("the index is bound to its own datasets, so an unrelated append leaves it valid", () => {
  const meta = JSON.parse(readFileSync("src/data/generated/medical-device-spending-index/meta.json", "utf8"));
  const catalog = JSON.parse(readFileSync("src/data/generated/integrated/catalog.json", "utf8"));
  assert.equal(meta.corpusCatalogSha256, undefined);
  const receipts = meta.sourceReceiptSha256;
  const withEntries = (datasets) => ({ ...catalog, datasets });
  assert.doesNotThrow(() => assertIndexReceipts(receipts, withEntries([...catalog.datasets, { id: "zz-altro", receiptSha256: "0".repeat(64) }])));
  const changed = catalog.datasets.map((entry) => entry.id === "salute-spesa-dispositivi-2020" ? { ...entry, receiptSha256: "1".repeat(64) } : entry);
  assert.throws(() => assertIndexReceipts(receipts, withEntries(changed)), /ricevute/);
  assert.throws(() => assertIndexReceipts(receipts, withEntries(catalog.datasets.filter((entry) => entry.id !== "salute-dispositivi-bdrdm"))), /ricevute/);
  const fewer = Object.fromEntries(Object.entries(receipts).filter(([id]) => id !== "salute-spesa-dispositivi-2018"));
  assert.throws(() => assertIndexReceipts(fewer, catalog), /dataset dell'indice/);
});

test("medical-device region labels preserve historical codes while resolving their names", () => {
  assert.equal(medicalDeviceRegionName("010"), "Piemonte");
  assert.equal(medicalDeviceRegionLabel("010"), "Piemonte · 010");
  assert.equal(medicalDeviceRegionLabel("10"), "Piemonte · 10");
  assert.equal(medicalDeviceRegionLabel("999"), "Codice 999");
});

test("medical-device search keeps the composite key and supports combined territorial filters", async () => {
  const ambiguous = await searchMedicalDevices({ q: "122392", limit: 10 });
  assert.equal(ambiguous.requiresType, true);
  assert.deepEqual(new Set(ambiguous.hits.filter(hit => hit.number === "122392").map(hit => hit.type)), new Set(["1", "2"]));

  const byCatalog = await searchMedicalDevices({ q: "PRPR0005", type: "1", limit: 5 });
  assert.ok(byCatalog.hits.length > 0);
  assert.ok(byCatalog.hits.every(hit => hit.catalog === "PRPR0005"));
  assert.equal("facts" in byCatalog.hits[0], false);
  const byManufacturer = await searchMedicalDevices({ q: "MICROPORT ORTHOPEDICS", type: "1" });
  assert.ok(byManufacturer.matched > 0);
  assert.ok(byManufacturer.hits.every(hit => hit.manufacturer === "MICROPORT ORTHOPEDICS INC"));
  const byClassification = await searchMedicalDevices({ q: "P090804010204", type: "1" });
  assert.ok(byClassification.matched > 0);
  assert.ok(byClassification.hits.every(hit => hit.classification === "P090804010204"));

  const detail = await listMedicalDeviceFacts({ type: "1", number: "1175175", limit: 1 });
  assert.equal(detail.rows.length, 1);
  assert.equal("facts" in detail.device, false);
  assert.match(detail.rows[0].catalog.href, /^\/dati\/salute-spesa-dispositivi-/);
  assert.ok(detail.rows[0].catalog.sourceRow > 0);
  const fact = detail.rows[0];
  const filtered = await searchMedicalDevices({
    q: "PROFEMUR PRESERVE",
    type: "1",
    year: String(fact.year),
    region: fact.region,
    company: fact.company,
  });
  assert.ok(filtered.hits.some(hit => hit.number === "1175175"));
});

test("medical-device aggregates reconcile coverage and paginate without gaps", async () => {
  const first = await aggregateMedicalDeviceSpending({ year: "2020", dimension: "classification", limit: 1 });
  assert.deepEqual(first.coverage, {
    rows: 787845,
    spending: "5054732845.13",
    negativeRows: 887,
    zeroRows: 28173,
    matchedRows: 787842,
    matchedSpending: "5054725570.50",
    unresolvedRows: 3,
    unresolvedSpending: "7274.63",
  });
  assert.equal(first.rows.length, 1);
  assert.ok(first.pagination.nextCursor);
  const underlying = await listMedicalDeviceAggregateFacts({
    year: "2020",
    dimension: first.rows[0].drilldown.dimension,
    value: first.rows[0].drilldown.value,
    role: first.rows[0].drilldown.role,
    limit: 1,
  });
  assert.equal(underlying.matched, first.rows[0].rows);
  assert.equal(underlying.rows.length, 1);
  assert.match(underlying.rows[0].catalog.href, /^\/dati\/salute-spesa-dispositivi-2020\?q=\d+&limit=100$/);
  assert.ok(underlying.pagination.nextCursor);
  const nextUnderlying = await listMedicalDeviceAggregateFacts({
    year: "2020",
    dimension: first.rows[0].drilldown.dimension,
    value: first.rows[0].drilldown.value,
    role: first.rows[0].drilldown.role,
    limit: 1,
    cursor: underlying.pagination.nextCursor,
  });
  assert.notDeepEqual(nextUnderlying.rows[0].catalog, underlying.rows[0].catalog);
  const second = await aggregateMedicalDeviceSpending({
    year: "2020",
    dimension: "classification",
    limit: 1,
    cursor: first.pagination.nextCursor,
  });
  assert.notDeepEqual(second.rows[0], first.rows[0]);
  await assert.rejects(
    aggregateMedicalDeviceSpending({ year: "2020", region: "10", company: "10203", dimension: "other" }),
    MedicalDeviceQueryError,
  );
});

test("medical-device profile and filter options use the same indexed facts", async () => {
  const filters = listMedicalDeviceFilters();
  assert.deepEqual(filters.years.map((item) => item.year), [2018, 2019, 2020, 2021]);
  assert.equal(filters.registrySnapshotDate, "2026-09-14");
  assert.ok(filters.years.every((item) => item.regions.length > 0));

  const profile = await getMedicalDeviceProfile({ type: "1", number: "1175175" });
  assert.equal(profile.device.catalog, "PRPR0005");
  assert.equal(profile.facts, profile.years.reduce((sum, year) => sum + year.rows, 0));
  assert.ok(profile.years.every((year) => year.regions.length > 0));
});

test("medical-device facts use source-bound cursors and honor cancellation", async () => {
  const first = await listMedicalDeviceFacts({ type: "1", number: "1175175", limit: 1 });
  if (first.pagination.nextCursor) {
    const second = await listMedicalDeviceFacts({
      type: "1",
      number: "1175175",
      limit: 1,
      cursor: first.pagination.nextCursor,
    });
    assert.notEqual(second.rows[0].sourceRow, first.rows[0].sourceRow);
    await assert.rejects(
      listMedicalDeviceFacts({ type: "1", number: "1175175", year: "2020", cursor: first.pagination.nextCursor }),
      MedicalDeviceQueryError,
    );
  }
  const controller = new AbortController();
  controller.abort(new DOMException("annullato", "AbortError"));
  await assert.rejects(searchMedicalDevices({ q: "protesi", signal: controller.signal }), { name: "AbortError" });
  const duringSearch = new AbortController();
  const pending = searchMedicalDevices({ q: "protesi", signal: duringSearch.signal });
  setImmediate(() => duringSearch.abort(new DOMException("annullato", "AbortError")));
  await assert.rejects(pending, { name: "AbortError" });
});

test("manufacturer drilldown accepts the full labels emitted by aggregation", async () => {
  let cursor;
  let longest;
  do {
    const page = await aggregateMedicalDeviceSpending({ year: "2020", dimension: "manufacturer", limit: 100, cursor });
    for (const row of page.rows) {
      if ((row.label?.length ?? 0) > (longest?.label?.length ?? 0)) longest = row;
    }
    cursor = page.pagination.nextCursor;
  } while (cursor);
  assert.ok(longest.label.length > 0);
  const page = await listMedicalDeviceAggregateFacts({
    year: "2020", dimension: "manufacturer", value: longest.label, role: longest.role, limit: 1,
  });
  assert.equal(page.matched, longest.rows);
});

test("stripDetailBlockHeaders preserves escaped strings and rejects malformed facts or count drift", async () => {
  const { stripDetailBlockHeaders } = await import("../src/lib/data/medical-device-search-index.ts");
  const validLine = JSON.stringify({
    catalog: 'CAT-"A"',
    classification: "P090804",
    classificationLabel: 'Protesi "speciale" {test}',
    facts: [
      {
        company: "101",
        companyName: 'ASL "Centro"',
        datasetId: "salute-spesa-dispositivi-2020",
        joinStatus: "matched",
        region: "010",
        sourceClassification: "P090804",
        sourceRow: 12,
        spending: "1234.50",
        year: 2020,
      },
    ],
    manufacturer: "ACME MED",
    name: 'Device "X"',
    number: "12345",
    ref: "dm-0123456789abcdef0123",
    registryRecordId: "reg-1",
    role: "fabbricante",
    schemaVersion: 1,
    type: "1",
  });
  const stripped = stripDetailBlockHeaders(Buffer.from(`${validLine}\n`, "utf8"), 1, 1);
  assert.ok(stripped instanceof Buffer);
  const parsed = JSON.parse(stripped.toString("utf8").trim());
  assert.equal(parsed.catalog, 'CAT-"A"');
  assert.equal(parsed.classificationLabel, 'Protesi "speciale" {test}');
  assert.equal(parsed.name, 'Device "X"');
  assert.equal("facts" in parsed, false);

  // Count mismatch must return null so the caller falls back to full fail-closed validation.
  assert.equal(stripDetailBlockHeaders(Buffer.from(`${validLine}\n`, "utf8"), 1, 2), null);
  assert.equal(stripDetailBlockHeaders(Buffer.from(`${validLine}\n`, "utf8"), 2, 1), null);

  // Invalid money string inside facts must be rejected by the byte-level scanner.
  const badSpendingLine = validLine.replace('"1234.50"', '"NaN"');
  assert.equal(stripDetailBlockHeaders(Buffer.from(`${badSpendingLine}\n`, "utf8"), 1, 1), null);
});
