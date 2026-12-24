import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertComuniRiscossioneSnapshot, righeElenco } = await import("../src/lib/comuni-riscossione-contract.ts");
const { FILTRI_VUOTI, filtraElenco, ordinaElenco } = await import("../src/lib/comuni-riscossione-elenco.ts");

// Written by the real ETL composition: tests/etl/test_comuni_riscossione.py fails when the two drift apart.
const sample = () => JSON.parse(readFileSync(new URL("./fixtures/comuni-riscossione-sample.json", import.meta.url), "utf8"));
const names = (rows) => rows.map((row) => row[1]);

test("il contratto accetta il pacchetto prodotto dall'ETL, con il totale per ogni gruppo", () => {
  const data = assertComuniRiscossioneSnapshot(sample());
  assert.equal(data.byRegion.length, 20);
  assert.equal(data.byState["2025"].riequilibrio.totale.tasso, 60.952381);
  assert.equal(data.byRegion.find((row) => row.name === "Campania").totale.tasso, 60.952381);
  assert.equal(data.national["2025"].conRendiconto, 3);
});

test("un importo cambiato in una riga o un totale che non torna bloccano la pagina", () => {
  const row = sample();
  row.comuni.rows[1][6][1][1] += 500;
  assert.throws(() => assertComuniRiscossioneSnapshot(row), /totale nazionale non corrisponde/u);
  const region = sample();
  region.byRegion.splice(11, 1);
  assert.throws(() => assertComuniRiscossioneSnapshot(region), /Regioni: la somma non torna/u);
  const zero = sample();
  zero.comuni.rows[0][6][1] = [0, 0, 0];
  assert.throws(() => assertComuniRiscossioneSnapshot(zero), /doveva essere mancante/u);
});

test("l'elenco parte dalle città più grandi e distingue rendiconto assente da voce mancante", () => {
  const rows = righeElenco(assertComuniRiscossioneSnapshot(sample()));
  assert.deepEqual(names(rows), ["Roma", "Napoli", "Aragona", "Agliè"]);
  const [, , aragona, aglie] = rows;
  assert.deepEqual(aragona.slice(5), [0, null, null, null, null, null]);
  assert.deepEqual(aglie.slice(5), [1, 104, null, null, 104, -4]);
});

test("i valori mancanti restano in fondo in entrambi i versi", () => {
  const rows = righeElenco(assertComuniRiscossioneSnapshot(sample()));
  assert.deepEqual(names(ordinaElenco(rows, { colonna: "tari", crescente: true })), ["Napoli", "Roma", "Aragona", "Agliè"]);
  assert.deepEqual(names(ordinaElenco(rows, { colonna: "tari", crescente: false })), ["Roma", "Napoli", "Aragona", "Agliè"]);
});

test("la ricerca ignora accenti e apostrofi e i filtri si combinano", () => {
  const rows = righeElenco(assertComuniRiscossioneSnapshot(sample()));
  assert.deepEqual(names(filtraElenco(rows, { ...FILTRI_VUOTI, cerca: "aglie" })), ["Agliè"]);
  assert.deepEqual(names(filtraElenco(rows, { ...FILTRI_VUOTI, cerca: "063049" })), ["Napoli"]);
  assert.deepEqual(names(filtraElenco(rows, { ...FILTRI_VUOTI, fascia: "2", stato: "dissesto" })), ["Aragona"]);
  assert.deepEqual(filtraElenco(rows, { ...FILTRI_VUOTI, regione: "01", stato: "dissesto" }), []);
});
