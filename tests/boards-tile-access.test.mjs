import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { sharedBoardAllowsTileRequest } = await import("../src/lib/boards/tile-access.ts");

const document = {
  schemaVersion: 1,
  title: "Board",
  layout: "grid",
  tiles: [
    {
      id: "tile-1",
      kind: "data",
      datasetId: "siope_asl",
      view: "line",
      filters: { year: 2025, region: "Lazio" },
    },
  ],
};

test("shared tile access requires the same dataset and exact saved filters", () => {
  assert.equal(sharedBoardAllowsTileRequest(document, "siope_asl", { region: "Lazio", year: 2025 }), true);
  assert.equal(sharedBoardAllowsTileRequest(document, "siope_asl", { year: 2025 }), false);
  assert.equal(sharedBoardAllowsTileRequest(document, "siope_asl", { year: 2026, region: "Lazio" }), false);
  assert.equal(sharedBoardAllowsTileRequest(document, "siope_regioni", { year: 2025, region: "Lazio" }), false);
});

test("shared tile access ignores non-data tiles and non-primitive filter values", () => {
  assert.equal(sharedBoardAllowsTileRequest({ ...document, tiles: [{ ...document.tiles[0], kind: "note" }] }, "siope_asl", { year: 2025, region: "Lazio" }), false);
  assert.equal(sharedBoardAllowsTileRequest(document, "siope_asl", { year: 2025, region: "Lazio", extra: { nested: true } }), false);
});
