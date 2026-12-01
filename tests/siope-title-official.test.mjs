import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

// The official SIOPE name sits next to the readable one only when it adds something:
// "Spese correnti · spese correnti" and "Rimborso di prestiti · rimborso prestiti" repeated the title.
const { officialAddsInformation } = await import("../src/lib/siope-titles.ts");

test("an official name equal to the readable one, up to case and small words, is not repeated", () => {
  assert.equal(officialAddsInformation({ name: "Spese correnti", official: "spese correnti" }), false);
  assert.equal(officialAddsInformation({ name: "Rimborso di prestiti", official: "rimborso prestiti" }), false);
  assert.equal(officialAddsInformation({ name: "Chiusura anticipazioni", official: "chiusura anticipazioni" }), false);
});

test("an official name that says something else stays visible", () => {
  assert.equal(officialAddsInformation({ name: "Investimenti in opere", official: "conto capitale" }), true);
  assert.equal(officialAddsInformation({ name: "Investimenti finanziari", official: "attività finanziarie" }), true);
  assert.equal(officialAddsInformation({ name: "Altra uscita", official: "titolo non mappato" }), true);
});
