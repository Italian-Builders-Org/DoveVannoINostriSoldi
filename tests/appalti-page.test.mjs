import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { CONTRATTI, PROCEDURE, VALORE_CENTS, nomeProcedura, procedurePrincipali } = await import("../src/lib/procedure-appalti.ts");
const { anacCigSnapshot } = await import("../src/lib/anac-cig-snapshot.ts");

test("le procedure mostrate ricompongono tutti i contratti e tutto il valore", () => {
  const somma = (righe, chiave) => righe.reduce((s, r) => s + r[chiave], 0);
  for (const righe of [PROCEDURE, procedurePrincipali()]) {
    assert.equal(somma(righe, "contratti"), CONTRATTI);
    assert.equal(somma(righe, "cents"), VALORE_CENTS);
  }
  assert.equal(CONTRATTI, 1_453_918);
  assert.equal(PROCEDURE.length, 32);
  assert.equal(anacCigSnapshot.procedureChoice.directAward.records, PROCEDURE.find((p) => p.originale === "AFFIDAMENTO DIRETTO").contratti);
});

test("una procedura con pochi contratti ma molto valore non finisce tra le altre", () => {
  const id = procedurePrincipali().map((p) => p.id);
  assert.ok(id.includes("AFFIDAMENTO DIRETTO A SOCIETA' IN HOUSE"));
  assert.ok(id.includes("ND P1_19"));
});

test("i nomi sono leggibili e i codici senza descrizione restano riconoscibili", () => {
  assert.equal(nomeProcedura("AFFIDAMENTO DIRETTO A SOCIETA' IN HOUSE"), "Affidamento diretto a società in house");
  assert.equal(nomeProcedura("ND P1_19"), "Procedura non descritta (codice P1_19)");
  assert.equal(new Set(PROCEDURE.map((p) => p.nome)).size, PROCEDURE.length);
});
