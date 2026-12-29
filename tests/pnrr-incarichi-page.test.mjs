import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");
const page = await source("../src/app/pnrr/incarichi/page.tsx");

test("PNRR assignments page derives every figure from the snapshot", async () => {
  const data = JSON.parse(await source("../src/data/generated/indire-pnrr-assignments.json"));
  assert.equal(page.match(/<h1\b/g)?.length, 1);
  // The old page wrote totals and shares by hand: an update of the source would have left them wrong.
  for (const figure of [data.coverage.pnrrAssignments, data.coverage.workbookAssignments, "5,98"]) {
    assert.doesNotMatch(page, new RegExp(`\\b${figure}\\b`), `cifra scritta a mano: ${figure}`);
  }
});

test("PNRR assignments page says that amounts are contract totals and that payments are unknown", () => {
  assert.match(page, /per l&apos;intera durata/);
  assert.match(page, /non dice quanto è già stato pagato/);
  assert.match(page, /non indica una licenza di riuso/);
});

test("PNRR assignments page stays server-rendered and uses only the official links of the snapshot", () => {
  assert.doesNotMatch(page, /^["']use client["'];/m);
  assert.match(page, /data\.source\.landingUrl/);
  assert.match(page, /data\.source\.resourceUrl/);
  assert.doesNotMatch(page, /https?:\/\//);
});
