import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { assertConsulentiSnapshot } from "../src/lib/data/consulenti-contract.ts";
import {
  assertIncarichiOverviewScope,
  INCARICHI_OVERVIEW_DATASET,
  INCARICHI_OVERVIEW_REUSE_TERMS,
  INCARICHI_OVERVIEW_YEARS,
} from "../src/app/incarichi/overview.ts";

const page = await readFile(
  new URL("../src/app/incarichi/page.tsx", import.meta.url),
  "utf8",
);
const snapshotJson = JSON.parse(
  await readFile(
    new URL("../src/data/generated/consulenti-overview.json", import.meta.url),
    "utf8",
  ),
);

test("the national appointments route keeps the two populations separate", () => {
  assert.match(page, /data\.externalAppointments/);
  assert.match(page, /data\.employeeAppointments/);
  assert.match(page, /riguardano gruppi diversi e non vanno sommati/);
  assert.doesNotMatch(page, /\be\.paidCents\s*\+|\bd\.paidCents\s*\+/);
});

test("the headline uses the last closed year and the current one is marked as partial", () => {
  assert.deepEqual(INCARICHI_OVERVIEW_YEARS, [2023, 2024, 2025, 2026]);
  assert.match(page, /esterni\.filter\(\(r\) => r\.year < recente\)\.at\(-1\)/);
  assert.match(page, /parziale: r\.year === recente/);
  assert.match(page, /può essere diversa dal compenso previsto/);
  assert.match(page, /chi non comunica non compare/);
});

test("the route rejects a snapshot that drifts outside its promised years", () => {
  const scoped = assertIncarichiOverviewScope(assertConsulentiSnapshot(snapshotJson));
  assert.equal(scoped.latestYear, 2026);
  assert.equal(scoped.source.dataset, INCARICHI_OVERVIEW_DATASET);
  assert.equal(scoped.source.reuseTerms, INCARICHI_OVERVIEW_REUSE_TERMS);

  const drifted = structuredClone(snapshotJson);
  drifted.externalAppointments[0].year = 2022;
  drifted.employeeAppointments[0].year = 2022;
  assert.throws(
    () => assertIncarichiOverviewScope(assertConsulentiSnapshot(drifted)),
    /copertura annuale 2023-2026 inattesa/,
  );

  const datasetDrift = structuredClone(snapshotJson);
  datasetDrift.source.dataset = "Dataset diverso";
  assert.throws(
    () => assertIncarichiOverviewScope(assertConsulentiSnapshot(datasetDrift)),
    /dataset DFP inatteso/,
  );

  const ownerDrift = structuredClone(snapshotJson);
  ownerDrift.source.owner = "Titolare diverso";
  assert.throws(
    () => assertIncarichiOverviewScope(assertConsulentiSnapshot(ownerDrift)),
    /titolare DFP inatteso/,
  );

  const reuseDrift = structuredClone(snapshotJson);
  reuseDrift.source.reuseTerms = "Termini diversi";
  assert.throws(
    () => assertIncarichiOverviewScope(assertConsulentiSnapshot(reuseDrift)),
    /condizioni di riuso inattese/,
  );
});

test("the page links its source, the licence and the regional view", () => {
  assert.match(page, /data\.source\.landingUrl/);
  assert.match(page, /data\.source\.licenseUrl/);
  assert.match(page, /href="\/incarichi\/territori"/);
});
