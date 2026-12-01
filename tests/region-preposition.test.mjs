import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

// "Composizione degli impegni 2024 di Piemonte" is not Italian: regions take the article.
const { ofRegion } = await import("../src/lib/region-preposition.ts");

test("each regional administration takes its articulated preposition", () => {
  assert.equal(ofRegion("Piemonte"), "del Piemonte");
  assert.equal(ofRegion("Lombardia"), "della Lombardia");
  assert.equal(ofRegion("Emilia-Romagna"), "dell’Emilia-Romagna");
  assert.equal(ofRegion("Marche"), "delle Marche");
  assert.equal(ofRegion("Valle d'Aosta/Vallée d'Aoste"), "della Valle d'Aosta/Vallée d'Aoste");
  assert.equal(ofRegion("Provincia autonoma di Trento"), "della Provincia autonoma di Trento");
});

test("an unknown name falls back to plain «di»", () => {
  assert.equal(ofRegion("Atlantide"), "di Atlantide");
});
