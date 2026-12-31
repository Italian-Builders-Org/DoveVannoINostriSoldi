import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const { assertSisma2016Snapshot } = await import("../src/lib/sisma-2016-centro-italia-contract.ts");

test("snapshot studio sisma 2016 coerente con il contratto", () => {
  const raw = readFileSync(new URL("../src/data/generated/sisma-2016-centro-italia.json", import.meta.url), "utf8");
  const snap = assertSisma2016Snapshot(JSON.parse(raw));
  assert.equal(snap.privataRegioni.length, 4);
  assert.equal(snap.datasets.length, 15);
  const richiesto = snap.quadro.find((r) => r.stato === "Richiesto" && r.canale.startsWith("Ricostruzione privata"));
  assert.ok(richiesto && richiesto.importoCents > 1_000_000_000_000);
});