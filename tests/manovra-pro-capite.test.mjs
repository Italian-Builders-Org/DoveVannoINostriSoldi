import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { euroAbitante, parsePopolazione, perAbitante, spesaPerAbitante, spesaVoci, spesaNel } = await import("../src/lib/manovra-pro-capite.ts");
const committed = () => JSON.parse(readFileSync(new URL("../src/data/generated/manovra-2027-popolazione.json", import.meta.url), "utf8"));
const points = readFileSync(new URL("../scripts/etl/specs/manovra-2027-odg.punti.csv", import.meta.url), "utf8").trim().split("\n").slice(1).map((line) => line.split(",", 1)[0]);

test("every Comune of the contributions has its residents, of one declared year", () => {
  const p = parsePopolazione(committed());
  assert.deepEqual(Object.keys(p.comuni).sort(), [...points].sort());
  assert.equal(p.anno, 2024);
  assert.equal(Object.values(p.regioni).reduce((a, b) => a + b, 0), p.italia);
});

test("a wrong denominator is refused instead of producing a wrong figure", () => {
  for (const change of [
    (p) => { p.comuni["001001"] = 0; },
    (p) => { p.comuni["001001"] = "2568"; },
    (p) => { p.italia += 1; },
    (p) => { delete p.regioni["01"]; },
    (p) => { p.anno = 20240; },
    (p) => { p.datasetId = "altro"; },
  ]) {
    const p = committed();
    change(p);
    assert.throws(() => parsePopolazione(p), /popolazione/u);
  }
});

test("euro per resident: missing residents are not zero, tiny amounts are not rounded to nothing", () => {
  assert.equal(perAbitante(45_000, 44).toFixed(2), "1022.73");
  assert.equal(perAbitante(45_000, undefined), null);
  assert.equal(euroAbitante(1022.727), "1.022,73 €");
  assert.equal(euroAbitante(27.9), "27,90 €");
  assert.equal(euroAbitante(0), "0 €");
  assert.equal(euroAbitante(0.0099), "meno di 1 cent");
  assert.equal(euroAbitante(0.01), "0,01 €");
});

// Every wording of the 25 costs in the approved text, as published in the snapshot of 24 December 2026.
const N = null;
const SPESE = [
  ["1.645 mln nel 2027", "tot 16,45 € nel 2027", [1645e6, N, N]],
  ["18.342.000 € l’anno", "tot 0,18 € l’anno", [18342000, 18342000, 18342000]],
  ["15 mln l’anno, 2027-2029", "tot 0,15 € l’anno, 2027-2029", [15e6, 15e6, 15e6]],
  ["8,1 mln nel 2027", "tot 0,08 € nel 2027", [8.1e6, N, N]],
  ["200 mln nel 2028, 200 nel 2029", "tot 2,00 € nel 2028, 2,00 € nel 2029", [N, 200e6, 200e6]],
  ["0,5 mln nel 2027, 1 mln nel 2028", "tot meno di 1 cent nel 2027, 0,01 € nel 2028", [0.5e6, 1e6, N]],
  ["4,59 mln nel 2027, 9 mln l’anno dal 2028", "tot 0,05 € nel 2027, 0,09 € l’anno dal 2028", [4.59e6, 9e6, 9e6]],
  ["tetto di 2.400 mln nel 2027 e 1.250 nel 2028", "tetto di 24,00 € nel 2027, 12,50 € nel 2028", [2400e6, 1250e6, N]],
  ["1.000 mln nel 2027, 1.430 nel 2028, 600 nel 2029, 500 nel 2030", "tot 10,00 € nel 2027, 14,30 € nel 2028, 6,00 € nel 2029, 5,00 € nel 2030", [1000e6, 1430e6, 600e6]],
  ["45,1 mln nel 2027, 90,1 nel 2028, 45,1 nel 2029", "tot 0,45 € nel 2027, 0,90 € nel 2028, 0,45 € nel 2029", [45.1e6, 90.1e6, 45.1e6]],
  ["2.100.000 € nel 2027", "tot 0,02 € nel 2027", [2.1e6, N, N]],
  ["5,5 mln l’anno, 2027-2029", "tot 0,06 € l’anno, 2027-2029", [5.5e6, 5.5e6, 5.5e6]],
];

test("the cost written in the act becomes euro per resident, year by year", () => {
  for (const [text, expected, years] of SPESE) {
    assert.equal(spesaPerAbitante(text, 100e6), expected.replace("tot ", ""), text);
    assert.deepEqual([2027, 2028, 2029].map((y) => spesaNel(spesaVoci(text), y)), years, text);
  }
});

test("a cost that is not fully understood gives no figure", () => {
  for (const text of [null, "", "circa 50 mln", "50 mln", "50 mld nel 2027", "50 mln nel 2027, di cui 10 al Sud", "50 mln nel 2027 e altri nel 2028", "50 nel 2027", "1.64 mln nel 2027", "nel 2027"]) {
    assert.equal(spesaVoci(text), null, String(text));
    assert.equal(spesaPerAbitante(text, 100e6), null, String(text));
  }
});
