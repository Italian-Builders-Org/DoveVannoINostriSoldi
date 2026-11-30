import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { describePlant } from "../src/lib/ex-ilva-plant-info.ts";

const asset = JSON.parse(readFileSync(new URL("../public/mappe/ilva/stabilimento.json", import.meta.url), "utf8"));
const all = [
  ...asset.plants.features.map((f) => f.properties),
  ...asset.reliefs.groups,
  ...asset.factory.features.map((f) => f.properties),
  ...asset.concessions.features.map((f) => ({ ...f.properties, kind: "concession" })),
];

test("every structure on the map has a name, an explanation and a source", () => {
  for (const props of all) {
    const info = describePlant(props, 2015);
    for (const key of ["title", "detail", "credit"]) {
      assert.ok(info[key].trim(), `${props.kind}: ${key} vuoto`);
      assert.doesNotMatch(info[key], /undefined|null|NaN/u, `${props.kind}: ${info[key]}`);
    }
  }
});

test("a blast furnace is described in the state of the chosen year", () => {
  const furnaces = all.filter((p) => p.kind === "furnace");
  const five = furnaces.find((p) => p.stopped === 2015);
  assert.match(describePlant(five, 2014).detail, /ghisa/u);
  assert.match(describePlant(five, 2015).detail, /fermo dal 2015/u);
});

test("an unknown kind is refused instead of getting an empty card", () => {
  assert.throws(() => describePlant({ kind: "reactor", h: 1 }, 2015), /reactor/u);
});
