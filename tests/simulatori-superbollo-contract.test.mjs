import assert from "node:assert/strict";
import test from "node:test";

import { assertSimulatoriSuperbolloSnapshot } from "../src/lib/simulatori/contract.ts";

const base = () => ({
  schemaVersion: 1,
  datasetId: "simulatori-superbollo",
  version: "v",
  observedAt: "2026-12-14",
  nota: "n",
  fonti: [{ id: "f1", titolo: "t", url: "https://example.org" }],
  misure: [{ id: "superbollo", titolo: "Superbollo", stato: "in_vigore" }],
  parametri: [],
  serie: [],
  discrepanze: [],
});

test("snapshot minimo valido passa", () => {
  assert.equal(assertSimulatoriSuperbolloSnapshot(base()).misure[0].id, "superbollo");
});

for (const campo of ["fonti", "misure", "parametri", "serie", "discrepanze"]) {
  test(`${campo} mancante o non lista: errore esplicito, non TypeError`, () => {
    for (const valore of [undefined, null, {}, "x"]) {
      const snap = base();
      snap[campo] = valore;
      assert.throws(
        () => assertSimulatoriSuperbolloSnapshot(snap),
        (error) => !(error instanceof TypeError) && error.message.includes(campo),
      );
    }
  });
}

test("valori di una discrepanza non lista: errore esplicito", () => {
  const snap = base();
  snap.discrepanze = [{ id: "d", titolo: "t", testo: "x", valori: null }];
  assert.throws(
    () => assertSimulatoriSuperbolloSnapshot(snap),
    (error) => !(error instanceof TypeError) && error.message.includes("valori"),
  );
});
