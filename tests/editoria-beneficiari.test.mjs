import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { parseBeneficiari, totale, vociClassifica } = await import("../src/lib/editoria-beneficiari.ts");
const committed = () => JSON.parse(readFileSync(new URL("../src/data/generated/editoria-beneficiari.json", import.meta.url), "utf8"));

test("the three headline totals come from the lists", () => {
  const data = parseBeneficiari(committed());
  assert.equal(totale(vociClassifica(data, "testate"), 2), 11_639_079_991);
  assert.equal(totale(vociClassifica(data, "locali"), 0), 13_027_015_493);
  assert.equal(data.poste.find((p) => p.anno === 2025).pagatoCent, 8_062_515_003);
});

test("a year without an amount stays missing, never zero", () => {
  const data = parseBeneficiari(committed());
  const rows = vociClassifica(data, "testate");
  const liberta = rows.find((row) => row.nome === "LIBERTA'");
  assert.deepEqual(liberta.valori.slice(0, 2), [null, null]);
  assert.ok(liberta.valori[2] > 0);
});

test("lists that no longer add up are refused instead of being shown", () => {
  for (const [risk, change] of [
    ["broadcaster amount changed", (d) => { d.locali.beneficiari[0].cent += 100_000; }],
    ["series of another length", (d) => { d.diretti.beneficiari[0].importi.pop(); }],
    ["unknown category", (d) => { d.diretti.beneficiari[0].categoria = "altro"; }],
    ["amount as text", (d) => { d.diretti.beneficiari[0].anticipo = "5"; }],
    ["source without fingerprint", (d) => { d.fonti[0].sha256 = ""; }],
    ["other schema", (d) => { d.schemaVersion = 2; }],
  ]) {
    const data = committed();
    change(data);
    assert.throws(() => parseBeneficiari(data), /beneficiari/u, risk);
  }
});
