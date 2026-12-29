import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { leggiDifesa, leggiFunzione, leggiMissione } = await import("../src/lib/funzione-spesa.ts");
const { buildHomeItalyFunnel } = await import("../src/lib/home-italy-funnel.ts");
const { PUBLIC_INDEXABLE_PATHS } = await import("../src/lib/public-discovery.ts");
const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/generated/${name}.json`, import.meta.url), "utf8"));

const PAGINE = { GF01: "servizi-generali", GF02: "difesa", GF03: "sicurezza", GF05: "ambiente", GF08: "cultura" };
const testi = (codice) => Object.fromEntries(read("eurostat-cofog-2014-2024.data").details[codice].functions.map((f) => [f.code, { nome: f.label, spiega: "" }]));

test("each function keeps the published total of every year and its items add up to it", () => {
  const source = read("eurostat-cofog-2014-2024.data").observations.filter((r) => r.geo === "IT");
  for (const codice of Object.keys(PAGINE)) {
    const f = leggiFunzione(codice, testi(codice));
    assert.deepEqual(f.anni, Array.from({ length: 11 }, (_, i) => 2014 + i));
    f.anni.forEach((anno, i) => {
      assert.equal(f.spesa[i], source.find((r) => r.function === codice && r.year === anno).amountCents);
      assert.equal(f.totale[i], source.find((r) => r.function === "TOTAL" && r.year === anno).amountCents);
      // Eurostat rounds each cell on its own to 0.1 million: a wider gap means a lost item.
      const somma = f.voci.reduce((s, v) => s + v.valori[i], 0);
      assert.ok(Math.abs(somma - f.spesa[i]) <= 1_000_000_00 * 5, `${codice} ${anno}: ${somma} e ${f.spesa[i]}`);
    });
    assert.equal(f.europa.length, 28);
    assert.equal(new Set(f.europa.map((p) => p.nome)).size, 28);
  }
});

test("a function with a missing or unknown item is refused, a published zero is declared", () => {
  const completi = testi("GF01");
  assert.throws(() => leggiFunzione("GF01", { ...completi, GF0199: { nome: "X", spiega: "" } }), /voci senza testo/u);
  assert.throws(() => leggiFunzione("GF01", Object.fromEntries(Object.entries(completi).slice(1))), /voci senza testo/u);
  assert.equal(leggiFunzione("GF01", completi).zero.length, 1);
});

test("the defence mission matches its items in every budget year", () => {
  const righe = leggiDifesa();
  assert.deepEqual(righe.map((r) => r.anno), leggiMissione("Difesa e sicurezza del territorio").anni);
  for (const r of righe) assert.equal(Object.values(r.voci).reduce((s, v) => s + v, 0), r.totale);
  const ultimo = righe.at(-1);
  assert.deepEqual([ultimo.anno, ultimo.investimenti, ultimo.totale], [2026, 979_190_739_200, 3_182_910_530_500]);
});

test("the spending overview keeps the chosen year when it links to a function", () => {
  const { slices } = buildHomeItalyFunnel(2014).pa;
  for (const [codice, pagina] of Object.entries(PAGINE)) {
    assert.equal(slices.find((s) => s.id === codice).href, `/spese/${pagina}?anno=2014`);
    assert.ok(PUBLIC_INDEXABLE_PATHS.includes(`/spese/${pagina}`));
  }
});
