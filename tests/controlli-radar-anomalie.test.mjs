import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

async function source(relativePath) {
  return readFile(new URL(relativePath, import.meta.url), "utf8");
}

test("radar anomalie keeps verification copy and navigation hooks", async () => {
  const [page, lib, nav, discovery] = await Promise.all([
    source("../src/app/controlli/radar-anomalie/page.tsx"),
    source("../src/lib/controlli-radar-anomalie.ts"),
    source("../src/lib/site-navigation.ts"),
    source("../src/lib/public-discovery.ts"),
  ]);

  assert.match(page, /Indicatori statistici da verificare/);
  assert.match(page, /buildControlliRadarAnomalie/);
  assert.match(page, /Falsi positivi e filtri/);
  assert.doesNotMatch(page, /—|–/);
  assert.doesNotMatch(lib, /—|–/);
  assert.doesNotMatch(lib, /\b(frode|corrotto|colpevole)\b/i);
  assert.match(lib, /Registro Imprese/);
  assert.match(nav, /\/controlli\/radar-anomalie/);
  assert.match(nav, /label: "Radar anomalie"/);
  assert.match(discovery, /"\/controlli\/radar-anomalie"/);
});

test("buildControlliRadarAnomalie returns four pillars when data is available", async () => {
  const { buildControlliRadarAnomalie } = await import("../src/lib/controlli-radar-anomalie.ts");
  const model = await buildControlliRadarAnomalie();
  if (!model.available) {
    assert.equal(model.pillars.length, 0);
    return;
  }
  assert.equal(model.pillars.length, 4);
  assert.ok(model.pillars.some((p) => p.id === "sottosoglia"));
  assert.ok(model.pillars.every((p) => p.metrics.length > 0));
});