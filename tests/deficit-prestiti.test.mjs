import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertDeficitPrestiti, riassunto } = await import("../src/lib/deficit-prestiti-contract.ts");
const file = () => JSON.parse(readFileSync(new URL("../src/data/generated/deficit-prestiti.json", import.meta.url), "utf8"));
const dati = assertDeficitPrestiti(file());

test("the reader refuses a file whose months do not give the year, or with a hole", () => {
  const altera = (change) => { const copy = file(); change(copy); return () => assertDeficitPrestiti(copy); };
  assert.throws(altera((d) => { d.mesi.rows[30][2] += 5; }), /dodici mesi/u);
  assert.throws(altera((d) => { d.mesi.rows.splice(30, 1); }), /mesi/u);
  assert.throws(altera((d) => { d.anni.rows[4][4] = null; }), /non numerico/u);
  assert.throws(altera((d) => { d.anni.rows.pop(); }), /anni/u);
  assert.throws(altera((d) => { d.anni.columns.reverse(); }), /colonne/u);
});

test("what the page says in words holds in the data", () => {
  // The titles name years and directions: a revision of the sources that moves them must stop the build here.
  const r = riassunto(dati);
  assert.deepEqual(r.prestitiSopra, [2004, 2005, 2006, 2007, 2008]);
  assert.deepEqual(r.prestitiNegativi, [2012, 2013, 2014, 2015, 2023, 2024]);
  assert.deepEqual(r.interessiSotto, [2009, 2020, 2021, 2022, 2023]);
  assert.ok(r.prima.imprese > 0 && r.dopo.imprese < 0 && r.dopo.famiglie > 0);
  assert.ok(dati.anni.every((a) => a.deficit > 0));
});

test("the GDP used for the shares stays close to the one of /pil", () => {
  const pil = JSON.parse(readFileSync(new URL("../src/data/generated/eurostat-gdp-2015-2026.data.json", import.meta.url), "utf8"));
  for (const { period, nominalMillionEuroTenths } of pil.annualObservations) {
    const anno = dati.anni.find((a) => a.anno === Number(period));
    assert.ok(Math.abs(anno.pil / (nominalMillionEuroTenths / 10) - 1) < 0.01, `${period}: PIL diverso oltre le revisioni ordinarie`);
  }
});
