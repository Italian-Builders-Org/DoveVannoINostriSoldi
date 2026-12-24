import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertSimulatoriSpesaAlternativaSnapshot } = await import("../src/lib/simulatori/spesa-alternativa-contract.ts");
const {
  arrotondaOrdineGrandezza,
  calcolaEquivalenza,
  formattaEquivalenzaQuantita,
  parseImportoEuro,
} = await import("../src/lib/simulatori/spesa-alternativa-engine.ts");

function voce(overrides = {}) {
  return {
    id: "posto-asilo",
    titolo: "Posto asilo",
    categoria: "Infanzia",
    naturaSpesa: "capitale",
    unitaSingolare: "posto",
    unitaPlurale: "posti",
    costoUnitarioEuro: 20_000,
    intervalloMinEuro: 18_000,
    intervalloMaxEuro: 22_000,
    annoRiferimento: "2025",
    metodo: "Rapporto PNRR/posti.",
    avvertenza: "Solo capitale.",
    fonteId: "fonte-1",
    ...overrides,
  };
}

function snapshot() {
  return {
    schemaVersion: 1,
    datasetId: "simulatori-spesa-alternativa",
    version: "2026.1",
    observedAt: "2026-12-24",
    notaMetodologica: "Nota.",
    fonti: [
      {
        id: "fonte-1",
        titolo: "Fonte",
        editore: "MEF",
        anno: 2025,
        url: "https://example.com",
        tipo: "documento",
        licenza: "CC BY 4.0",
        datoChiave: "chiave",
      },
    ],
    voci: [voce()],
    riferimenti: [
      {
        id: "rif-1",
        titolo: "Esempio",
        importoEuro: 1_000_000,
        naturaSpesa: "capitale",
        descrizione: "Desc",
        annoRiferimento: "2025",
        fonteId: "fonte-1",
      },
    ],
  };
}

test("contratto: voce senza fonte viene rifiutata", () => {
  const broken = snapshot();
  broken.voci[0].fonteId = "manca";
  assert.throws(() => assertSimulatoriSpesaAlternativaSnapshot(broken), /senza fonte/);
});

test("engine: importo piccolo restituisce meno di 1 unità", () => {
  const result = formattaEquivalenzaQuantita(0.2, voce());
  assert.match(result, /meno di 1 posto/u);
});

test("engine: intervallo min/max quando i costi divergono", () => {
  const calc = calcolaEquivalenza(1_000_000, voce());
  assert.ok(calc.haIntervallo);
  assert.ok(calc.testoIntervallo);
  assert.ok(calc.massimo > calc.minimo);
});

test("engine: arrotonda importi grandi a ordine di grandezza leggibile", () => {
  assert.equal(arrotondaOrdineGrandezza(123_456), 120_000);
});

test("parseImportoEuro accetta virgola italiana", () => {
  assert.equal(parseImportoEuro("1.234,56"), 1234.56);
});