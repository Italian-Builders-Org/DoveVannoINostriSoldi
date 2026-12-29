import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { spesaPerLegislatura } = await import("../src/lib/spesa-legislature.ts");
const { spesa } = JSON.parse(readFileSync("src/data/generated/bilancio-stato.json", "utf8"));

test("gli anni coprono 2015-2025 e coincidono con le tavole del Rendiconto", () => {
  const { anni } = spesaPerLegislatura();
  assert.deepEqual(anni.map((a) => a.anno), Array.from({ length: 11 }, (_, i) => 2015 + i));
  // Two tables of the source print the same total: a wrong column or year breaks the match.
  for (const t of spesa.totals) {
    const riga = anni.find((a) => a.anno === t.year);
    assert.ok(Math.abs(riga.totale - t.pagamenti / 1000) < 0.11, `${t.year}`);
  }
  for (const a of anni) if (a.primaria !== null) assert.ok(a.primaria < a.totale && a.primaria > a.totale / 2);
  assert.equal(anni[0].primaria, null);
});

test("ogni legislatura ha solo i suoi anni interi e il confronto usa il totale pagato", () => {
  const { anni, cicli } = spesaPerLegislatura();
  assert.deepEqual(cicli.map((c) => c.anni.map((a) => a.anno)), [[2015, 2016, 2017], [2019, 2020, 2021], [2023, 2024, 2025]]);
  assert.deepEqual(anni.filter((a) => a.legislatura === null).map((a) => a.anno), [2018, 2022]);
  assert.deepEqual(anni.filter((a) => a.elezioni).map((a) => a.anno), [2018, 2022]);
  const [xvii, , xix] = cicli;
  assert.equal(xvii.ultimo.anno, 2017);
  assert.ok(Math.abs(xvii.differenza - (833.1 - (812.9 + 762.6) / 2)) < 0.001);
  assert.equal(xix.ultimo, null);
  assert.equal(xix.differenza, null);
});
