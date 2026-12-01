import assert from "node:assert/strict";
import test from "node:test";

import { assertExIlvaAmbiente, EX_ILVA_AMBIENTE, lastDocumentedSteel } from "../src/lib/ex-ilva-ambiente.ts";

const copy = () => structuredClone(EX_ILVA_AMBIENTE);

test("the animation uses the last documented year and never a value in between", () => {
  const values = [
    { year: 1965, mt: 1.5 },
    { year: 2014, mt: 6.2 },
    { year: 2016, mt: 5.8 },
  ];
  assert.equal(lastDocumentedSteel(values, 1964), 0);
  assert.equal(lastDocumentedSteel(values, 1990), 1.5);
  assert.equal(lastDocumentedSteel(values, 2015), 6.2);
  assert.equal(lastDocumentedSteel(values, 2030), 5.8);
});

test("a file that breaks the contract is refused", () => {
  const broken = [
    (d) => { d.money = 1; },
    (d) => { d.steel.unit = "kt"; },
    (d) => { d.steel.values.push({ ...d.steel.values[0] }); },
    (d) => { d.steel.values[0].mt = 0; },
    (d) => { d.steel.values[0].sourceId = "stampa"; },
    (d) => { d.pm10.stations[0].values[0].days = 200; },
    (d) => { d.emissions.series[0].values[0].value = -1; },
    (d) => { d.sources[0].license = ""; },
  ];
  for (const change of broken) {
    const data = copy();
    change(data);
    assert.throws(() => assertExIlvaAmbiente(data), /non validi/u, String(change));
  }
  assert.throws(() => assertExIlvaAmbiente(null), /non validi/u);
});
