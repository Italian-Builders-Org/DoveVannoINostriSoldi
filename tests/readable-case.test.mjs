import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

// Source registries (ReGiS) publish titles and bodies in capitals: shown as they are they
// shout and break the type scale. The page shows readable case; the record keeps the original.
const { readableTitle, readableName } = await import("../src/lib/readable-case.ts");

test("an all-caps title becomes a sentence, codes with digits stay as they are", () => {
  assert.equal(readableTitle("SHIFTING TO ELECTRIC MOBILITY IN M2C2"), "Shifting to electric mobility in M2C2");
  assert.equal(readableTitle("RIQUALIFICAZIONE DELL'ASILO NIDO"), "Riqualificazione dell'asilo nido");
});

test("an all-caps body name becomes a proper name with lowercase particles", () => {
  assert.equal(readableName("COMUNE DI PIANO DI SORRENTO"), "Comune di Piano di Sorrento");
  assert.equal(readableName("UNIVERSITA' DEGLI STUDI DI NAPOLI FEDERICO II"), "Universita' degli Studi di Napoli Federico II");
});

test("text that is already in mixed case is left alone", () => {
  assert.equal(readableTitle("Nuova scuola primaria a Bari"), "Nuova scuola primaria a Bari");
  assert.equal(readableName("Comune di Bari"), "Comune di Bari");
});
