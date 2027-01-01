import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  assertConsulentiRegionaliSnapshot,
  queryConsulentiRegionali,
} from "../src/lib/data/consulenti-regionali-contract.ts";
import { regioniUnite } from "../src/app/incarichi/territori/regioni.ts";

const page = await readFile(
  new URL("../src/app/incarichi/territori/page.tsx", import.meta.url),
  "utf8",
);
const apiRoute = await readFile(
  new URL("../src/app/api/incarichi/territori/route.ts", import.meta.url),
  "utf8",
);
const snapshot = assertConsulentiRegionaliSnapshot(
  JSON.parse(
    await readFile(
      new URL("../src/data/generated/consulenti-regionali.json", import.meta.url),
      "utf8",
    ),
  ),
);

test("the territorial page keeps the ministries' budget and employees apart, and marks the partial year", () => {
  assert.match(page, /consulentiRegionaliSnapshot/);
  assert.match(page, /non vanno sommate a questi importi/);
  assert.match(page, /href="\/spese\/consulenze"/);
  assert.match(page, /href="\/incarichi"/);
  assert.match(page, /non sono dipendenti pubblici/);
  assert.match(page, /data-testid="territori-partial-year"/);
  assert.match(page, /non si confrontano con gli anni interi/);
});

test("the split by kind of recipient counts assignments, not distinct people", () => {
  // The two fields add up to the assignments in every row: a "Persone" heading would overstate the people involved.
  for (const row of snapshot.years.flatMap((year) => year.territories)) {
    assert.equal(row.individualRecipients + row.organizationRecipients, row.assignments, row.territoryLabel);
  }
  assert.match(page, />Incarichi a persone</);
  assert.doesNotMatch(page, /<th[^>]*>Persone</);
});

test("the two spellings of one region become one row and no figure is lost", () => {
  for (const year of snapshot.years) {
    const regions = regioniUnite(year.territories);
    assert.equal(regions.length, 20, `${year.year}`);
    for (const field of ["paidCents", "assignments", "completedAssignments", "individualRecipients", "organizationRecipients"]) {
      const sum = (rows) => rows.reduce((total, row) => total + row[field], 0);
      assert.equal(sum(regions), sum(year.territories), `${year.year} ${field}`);
    }
    assert.deepEqual(regions.filter((row) => row.etichette > 1).map((row) => row.territoryLabel), ["Emilia-Romagna"]);
  }
});

test("the territorial API route wires snapshot helpers and year selection", () => {
  assert.match(apiRoute, /getConsulentiRegionaliYear/);
  assert.match(apiRoute, /Parametro sconosciuto o ripetuto/);
  assert.match(apiRoute, /Il parametro anno richiede quattro cifre/);
  assert.equal(queryConsulentiRegionali(snapshot).year, snapshot.latestYear);
  assert.equal(
    queryConsulentiRegionali(snapshot, snapshot.years[0].year).year,
    snapshot.years[0].year,
  );
  assert.throws(() => queryConsulentiRegionali(snapshot, 1999), /assente/);
});
