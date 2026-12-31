import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const releases = await import("../src/lib/data/opencivitas-function-releases.ts");
const { queryPublicDataset } = await import("../src/lib/mcp/datasets.ts");
const { datasetCatalog, datasetDescriptorForQuery, registeredDatasetCatalog, resolveDatasetQuery } = await import("../src/lib/mcp/catalog.ts");
const { datasetQuerySchema } = await import("../src/lib/mcp/query-schema.ts");
const dataset = "opencivitas_funzioni";
const { OPENCIVITAS_FUNCTION_YEARS: years, OPENCIVITAS_FUNCTION_SECTORS: sectors, OPENCIVITAS_FUNCTION_ALIAS_IDS: aliases } = releases;

test("one advertised dataset replaces the 24 per-release ids, which stay queryable over MCP only", () => {
  const advertised = new Set(datasetCatalog.map((item) => item.id));
  assert.equal(aliases.length, 24);
  assert.ok(advertised.has(dataset));
  for (const id of aliases) {
    assert.equal(advertised.has(id), false, `${id} è ancora pubblicizzato`);
    assert.equal(registeredDatasetCatalog.find((item) => item.id === id)?.integration, "alias", id);
    assert.equal(datasetQuerySchema.safeParse({ dataset: id, region: "Lazio" }).success, false, `${id} arriva ancora all'assistente`);
    // Without the alias the MCP server would read the old id as a code of dati_sito.
    assert.equal(resolveDatasetQuery({ dataset: id, region: "Lazio" }).dataset, id, `${id} non è più interrogabile`);
  }
  // Total services are another measure: they keep their own datasets.
  for (const id of ["opencivitas_fabbisogni", "opencivitas_fabbisogni_2018", "opencivitas_fabbisogni_2021"]) assert.ok(advertised.has(id));
});

test("each year and function answers with its own release, identical to the old id", async () => {
  const families = new Set();
  for (const year of years) for (const sector of sectors) {
    const id = releases.resolveOpenCivitasFunctionRelease({ year, sector });
    const filters = { year, region: "Lazio", limit: 2, offset: 1 };
    const [unified, old] = await Promise.all([
      queryPublicDataset({ dataset, sector, ...filters }),
      queryPublicDataset({ dataset: id, ...filters }),
    ]);
    assert.equal(unified.datasetId, dataset);
    assert.equal(unified.referenceYear, year, id);
    assert.deepEqual({ ...unified, datasetId: id }, old, id);
    families.add(unified.family);
  }
  assert.equal(families.size, 24, "due coppie anno/funzione rispondono con la stessa release");
});

test("a missing or unknown year or function is refused with the allowed values", async () => {
  await assert.rejects(queryPublicDataset({ dataset, sector: "rifiuti", region: "Lazio" }), /year fra 2018, 2019, 2021, 2022/);
  await assert.rejects(queryPublicDataset({ dataset, year: 2020, sector: "rifiuti", region: "Lazio" }), /year fra 2018/);
  await assert.rejects(queryPublicDataset({ dataset, year: 2019, region: "Lazio" }), /sector fra istruzione, polizia, viabilita, rifiuti, sociale-asili, amministrazione/);
  for (const sector of ["", "sociale_asili", "Rifiuti", "totale"]) {
    await assert.rejects(queryPublicDataset({ dataset, year: 2019, sector, region: "Lazio" }), /sector fra/, sector);
  }
  // The bounds of the single release still apply.
  await assert.rejects(queryPublicDataset({ dataset, year: 2019, sector: "rifiuti" }), /Specificare regione o codice/);
  await assert.rejects(queryPublicDataset({ dataset, year: 2019, sector: "rifiuti", region: "Sicilia" }));
  // The old ids never had a sector filter: it must not be silently ignored.
  await assert.rejects(queryPublicDataset({ dataset: "opencivitas_rifiuti_2019", sector: "polizia", region: "Lazio" }));
});

test("the assistant cites only the source of the release it read, not all 24", async () => {
  const query = { dataset, year: 2021, sector: "sociale-asili", region: "Lazio", limit: 1 };
  const descriptor = datasetDescriptorForQuery(query);
  const answer = await queryPublicDataset(query);
  assert.equal(descriptor.sources.length, 1);
  assert.equal(descriptor.sources[0].period, "2021");
  assert.equal(descriptor.sources[0].sha256, answer.provenance.sha256.data);
  assert.equal(datasetDescriptorForQuery({ dataset: "siope_comuni" }).id, "siope_comuni");
});
