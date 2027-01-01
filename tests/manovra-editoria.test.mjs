import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { confronto, parseEditoria } = await import("../src/lib/manovra-editoria.ts");
const committed = () => JSON.parse(readFileSync(new URL("../src/data/generated/manovra-2027-editoria.json", import.meta.url), "utf8"));

test("the headline adds publishing and broadcasters and keeps Rai apart", () => {
  const data = parseEditoria(committed());
  assert.deepEqual(confronto(data, ["editoria", "emittenti"]), { ora: 414_297_862, prima: 401_394_022 });
  assert.deepEqual(confronto(data, ["rai"]), { ora: 1_851_658_906, prima: 1_835_881_476 });
});

test("a payload that no longer adds up is refused instead of being shown", () => {
  for (const [risk, change] of [
    ["line changed", (d) => { d.gruppi.editoria.voci[0].valori[0] += 1; }],
    ["missing turned into a shorter series", (d) => { d.gruppi.rai.voci[0].valori.pop(); }],
    ["missing group", (d) => { delete d.gruppi.rai; }],
    ["amount as text", (d) => { d.gruppi.rai.totale[0] = String(d.gruppi.rai.totale[0]); }],
    ["bridge", (d) => { d.bilancio2027.rai.governo += 1; }],
    ["paid above committed", (d) => { d.consuntivo[0].pagatoCent = d.consuntivo[0].impegnatoCent + 1; }],
    ["accounts of another appropriation", (d) => { d.consuntivo[0].inizialeCent += 100; }],
    ["source without fingerprint", (d) => { d.fonti[0].sha256 = ""; }],
    ["other schema", (d) => { d.schemaVersion = 2; }],
  ]) {
    const data = committed();
    change(data);
    assert.throws(() => parseEditoria(data), /editoria/u, risk);
  }
});
