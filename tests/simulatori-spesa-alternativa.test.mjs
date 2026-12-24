import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertSimulatoriSpesaAlternativaSnapshot } = await import("../src/lib/simulatori/spesa-alternativa-contract.ts");
const { calcolaEquivalenza, importoBreve, parseImportoEuro } = await import("../src/lib/simulatori/spesa-alternativa-engine.ts");

const catalogo = JSON.parse(readFileSync(new URL("../data/simulatori/spesa-alternativa/catalogo.json", import.meta.url), "utf8"));
/** Same shape the build writes, from the real catalogue. */
const snapshot = () => structuredClone({
  schemaVersion: 2, datasetId: "simulatori-spesa-alternativa", version: catalogo.version, observedAt: catalogo.observedAt,
  voci: catalogo.voci.map(({ costo, intervallo, ...voce }) => ({
    ...voce, costo: costo.euro, costoMin: intervallo?.min.euro ?? null, costoMax: intervallo?.max.euro ?? null,
  })),
  riferimenti: catalogo.riferimenti.map((row) => ({ ...row, pagina: row.pagina ?? null })),
  fonti: catalogo.fonti.map(({ id, titolo, editore, url }) => ({ id, titolo, editore, url })),
});
const voce = (id) => assertSimulatoriSpesaAlternativaSnapshot(snapshot()).voci.find((item) => item.id === id);

test("il contratto accetta il catalogo reale e rifiuta voci senza fonte o fuori intervallo", () => {
  assert.equal(assertSimulatoriSpesaAlternativaSnapshot(snapshot()).voci.length, 11);
  const source = snapshot();
  source.voci[0].fonti = ["manca"];
  assert.throws(() => assertSimulatoriSpesaAlternativaSnapshot(source), /fonte sconosciuta/u);
  const range = snapshot();
  range.voci[0].costoMin = 40_000;
  assert.throws(() => assertSimulatoriSpesaAlternativaSnapshot(range), /intervallo/u);
});

test("gli importi si leggono come li scrive una persona, senza sbagliare di cento volte", () => {
  const cases = {
    "1.000.000": 1_000_000, "1000000.50": 1_000_000.5, "1.234,56": 1234.56, "1,234.56": 1234.56, "1.5": 1.5, "1.500": 1500, "1000,5": 1000.5,
    "€ 1.000": 1000, "1000 euro": 1000, "10 mln": 10_000_000, "2,5 miliardi": 2_500_000_000, "1.5 mld": 1_500_000_000,
    "3 milioni di euro": 3_000_000, "50 mila": 50_000, "1 miliardo": 1_000_000_000, "10 MLN": 10_000_000, "0,5 mln": 500_000,
  };
  for (const [input, expected] of Object.entries(cases)) assert.equal(parseImportoEuro(input), expected, input);
  for (const input of ["", "abc", "0x10", "1e6", "-5", "1.00.000", "1,2,3", "10 mlnn", "Infinity", "0", "99999999999999999"]) {
    assert.equal(parseImportoEuro(input), null, input);
  }
});

test("sotto un'unità dice quanta parte copre, invece di «meno di 1»", () => {
  const result = calcolaEquivalenza(1_000_000, voce("casa-comunita"));
  assert.deepEqual(result, { numero: "52%", unita: "di una Casa della Comunità", intervallo: null, parte: true });
});

test("l'intervallo compare solo se dice qualcosa in più del numero principale", () => {
  assert.equal(calcolaEquivalenza(10_000_000, voce("borsa-studio")).intervallo, "da 1.200 a 3.500, secondo l'importo");
  assert.equal(calcolaEquivalenza(10_000_000, voce("autobus-elettrico")).intervallo, null);
  assert.equal(calcolaEquivalenza(2_500, voce("assegno-unico")).intervallo, "da 1 a 4, secondo l'importo");
  assert.equal(calcolaEquivalenza(1_000_000, voce("casa-comunita")).intervallo, null);
});

test("i conteggi grandi restano ordini di grandezza, singolare e plurale concordano", () => {
  const bus = calcolaEquivalenza(100_000_000, voce("autobus-elettrico"));
  assert.deepEqual([bus.numero, bus.unita], ["120", "autobus a emissioni zero"]);
  const one = calcolaEquivalenza(6_100_000, voce("nuova-scuola"));
  assert.deepEqual([one.numero, one.unita], ["1", "scuola demolita e ricostruita"]);
  assert.equal(calcolaEquivalenza(7_100_000_000, voce("posto-studentato")).numero, "360.000");
  assert.equal(calcolaEquivalenza(19_800_000_000, voce("assegno-unico")).numero, "9,3 milioni");
  // 99,7% non deve diventare «100%» di qualcosa che ancora non si paga.
  assert.equal(calcolaEquivalenza(6_050_000, voce("nuova-scuola")).numero, "99%");
});

test("gli importi di esempio si leggono in parole", () => {
  assert.deepEqual([8_978_483.6, 100_000_000, 1_000_000_000, 7_100_000_000, 1500].map(importoBreve),
    ["9 milioni", "100 milioni", "1 miliardo", "7,1 miliardi", "1.500 euro"]);
});
