import assert from "node:assert/strict";
import test from "node:test";

import { assertBilancioStato, missionRanking, missionValue } from "../src/lib/bilancio-stato.ts";
import raw from "../src/data/generated/bilancio-stato.json" with { type: "json" };

// Same validation as src/lib/bilancio-stato-data.ts, which the Next build loads on the server.
const BILANCIO_STATO = assertBilancioStato(raw);

const copy = () => structuredClone(BILANCIO_STATO);

test("the ranking of a reclassified year adds up to the published total", () => {
  for (const year of BILANCIO_STATO.spesa.reclassifiedYears) {
    const rows = missionRanking(BILANCIO_STATO.spesa.missions, year, "pagamenti", false);
    const total = BILANCIO_STATO.spesa.totals.find((t) => t.year === year).pagamenti;
    assert.equal(rows.length, 34);
    assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.value, 0) - total) < 2, String(year));
    assert.ok(rows.every((row, i) => i === 0 || rows[i - 1].value >= row.value));
  }
});

test("2025 uses its own classification and is never mixed into the series", () => {
  // /stato already shows the 2025 consuntivo per mission from OpenBDAP: the series stops at 2024.
  assert.deepEqual(BILANCIO_STATO.spesa.reclassifiedYears, [2015, 2022, 2023, 2024]);
  assert.ok(BILANCIO_STATO.spesa.missions.every((m) => m.values.every((v) => v.year !== 2025)));
  const debt = BILANCIO_STATO.spesa.missions.find((m) => m.code === "034");
  assert.equal(missionValue(debt, 2025, "pagamenti"), null);
  assert.equal(debt.y2025.pagamenti, 359572.4);
});

test("without the public debt the shares are computed on the remaining spending", () => {
  const rows = missionRanking(BILANCIO_STATO.spesa.missions, 2024, "pagamenti", true);
  assert.equal(rows.length, 33);
  assert.ok(rows.every((row) => row.code !== "034"));
  assert.ok(Math.abs(rows.reduce((sum, row) => sum + row.share, 0) - 100) < 0.01);
});

test("a file that breaks the contract is refused", () => {
  const broken = [
    (d) => { d.unit = "euro"; },
    (d) => { d.entrate.totals.pop(); },
    (d) => { d.entrate.totals[0].accertato = -1; },
    (d) => { d.entrate.classificationBreak = 2022; },
    (d) => { d.entrate.taxes[0].values.splice(2, 1); },
    (d) => { d.spesa.missions.pop(); },
    (d) => { d.spesa.missions[0].values.push({ year: 2025, stanziamenti: 1, impegni: 1, pagamenti: 1 }); },
    (d) => { d.spesa.missions[0].y2025 = null; },
    (d) => { d.spesa.sourceId = "stampa"; },
    (d) => { d.sources[0].license = ""; },
    (d) => { d.competenza2025.entrate.pop(); },
    (d) => { d.competenza2025.sourceId = "stampa"; },
  ];
  for (const change of broken) {
    const data = copy();
    change(data);
    assert.throws(() => assertBilancioStato(data), /non validi/u, String(change));
  }
  assert.throws(() => assertBilancioStato(null), /non validi/u);
});

test("accents written as apostrophes are restored, elisions are not", async () => {
  const { readable } = await import("../src/lib/bilancio-stato.ts");
  assert.equal(readable("Imposta sul reddito delle societa'"), "Imposta sul reddito delle società");
  assert.equal(readable("Competitivita' e sviluppo delle imprese"), "Competitività e sviluppo delle imprese");
  assert.equal(readable("Sviluppo sostenibile e tutela del territorio e dell'ambiente"), "Sviluppo sostenibile e tutela del territorio e dell'ambiente");
  assert.equal(readable("L'Italia in Europa e nel mondo"), "L'Italia in Europa e nel mondo");
});
