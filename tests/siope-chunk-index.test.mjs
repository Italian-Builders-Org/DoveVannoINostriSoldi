import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import test from "node:test";

import "./helpers/register-ts-alias.mjs";

const { selectIntegratedDataset } = await import("../src/lib/integrated-public-view.ts");
const { siopeChunks } = await import("../src/lib/siope-chunk-index.ts");
const { queryMedicalDevicesApi } = await import("../src/lib/mcp/medical-devices.ts");

const ROWS = new URL("../src/data/generated/integrated/rows/", import.meta.url);
const read = (id) => readdirSync(ROWS).filter((name) => name.startsWith(`${id}.part-`)).sort()
  .flatMap((name) => gunzipSync(readFileSync(new URL(name, ROWS))).toString("utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)));

test("filtered SIOPE queries return the same rows as a full read of the archive", async () => {
  const all = { "siope-uscite-regioni": read("siope-uscite-regioni"), "siope-uscite-citta-metropolitane": read("siope-uscite-citta-metropolitane") };
  const has = (row, q) => Object.values(row.cells).some((value) => value?.toLowerCase().includes(q));
  const cases = [
    ["siope-uscite-regioni", { equals: { year: "2024", region: "Puglia" } }, (row) => row.cells.year === "2024" && row.cells.region === "Puglia"],
    ["siope-uscite-regioni", { equals: { year: "2026" }, matchAnyEquals: [{ codiceIpa: "r_puglia" }, { taxCode: "r_puglia" }] }, (row) => row.cells.year === "2026" && row.cells.codiceIpa === "r_puglia"],
    ["siope-uscite-regioni", { q: "Carburanti", equals: { year: "2025" } }, (row) => row.cells.year === "2025" && has(row, "carburanti")],
    ["siope-uscite-regioni", { q: "1.03.01.02.002", equals: { year: "2025", region: "Lazio" } }, (row) => row.cells.year === "2025" && row.cells.region === "Lazio" && has(row, "1.03.01.02.002")],
    ["siope-uscite-citta-metropolitane", { q: "bari", equals: { year: "2025" } }, (row) => row.cells.year === "2025" && has(row, "bari")],
    ["siope-uscite-citta-metropolitane", { equals: { region: "Molise" } }, () => false],
  ];
  for (const [datasetId, filter, matches] of cases) {
    const expected = all[datasetId].filter(matches).map((row) => row.sourceRow);
    const found = [];
    let cursor;
    do {
      const page = await selectIntegratedDataset({ datasetId, ...filter, limit: 100, cursor });
      found.push(...page.rows.map((row) => row.sourceRow));
      cursor = page.pagination.nextCursor ?? undefined;
    } while (cursor);
    assert.deepEqual(found, expected, `${datasetId} ${JSON.stringify(filter)}`);
  }
});

test("a Region and year read a few chunks, and a stale index is ignored", async () => {
  const { datasets } = JSON.parse(readFileSync(new URL("../src/data/generated/integrated/catalog.json", import.meta.url), "utf8"));
  const receipt = datasets.find((item) => item.id === "siope-uscite-asl").receiptSha256;
  const filter = { q: null, equals: [["year", "2025"], ["region", "lazio"]], matchAnyEquals: [] };
  assert.ok((await siopeChunks("siope-uscite-asl", receipt, filter)).length <= 30);
  assert.ok((await siopeChunks("siope-uscite-asl", receipt, { q: "caserta", equals: [["year", "2025"]], matchAnyEquals: [] })).length <= 5);
  assert.equal(await siopeChunks("siope-uscite-asl", "0".repeat(64), filter), null);
  assert.equal(await siopeChunks("salute-posti-letto", receipt, filter), null);
});

test("medical devices on the hosted MCP ask the public API with its own parameter names", async (t) => {
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    seen.push(String(url));
    return seen.length === 1 ? Response.json({ hits: [] }) : Response.json({ error: "Dispositivo non presente." }, { status: 404 });
  });
  assert.deepEqual(await queryMedicalDevicesApi({ dataset: "salute_dispositivi_medici", view: "search", query: "PRPR0005", year: 2021, limit: 20 }), { hits: [] });
  assert.equal(seen[0], "https://www.dovevannoinostrisoldi.com/api/spese/sanita/dispositivi?vista=ricerca&q=PRPR0005&anno=2021&limit=20");
  await assert.rejects(queryMedicalDevicesApi({ dataset: "salute_dispositivi_medici", view: "device", deviceType: "1", deviceNumber: "9" }), /non presente/);
});
