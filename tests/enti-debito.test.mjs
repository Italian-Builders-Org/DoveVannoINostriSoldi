import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertEntiDebito, cerca, composizione, quota } = await import("../src/lib/enti-debito-contract.ts");

// Invented authorities written by the real ETL: tests/etl/test_enti_debito.py fails when the two drift apart.
const sample = () => JSON.parse(readFileSync(new URL("./fixtures/enti-debito-sample.json", import.meta.url), "utf8"));
const TIPI = { regione: "Regione", "provincia-autonoma": "Provincia autonoma", provincia: "Provincia", consorzio: "Libero consorzio comunale", "citta-metropolitana": "Città metropolitana" };
const ente = (id) => assertEntiDebito(sample()).enti.find((e) => e.id === id);

test("interessi e rimborsi restano separati, con i derivati come voce a parte", () => {
  const conto = ente("r_alfa").anni[2025];
  assert.deepEqual([conto.totale, conto.interessi, conto.rimborsi], [1_000_000, 40_000, 70_000]);
  assert.deepEqual(conto.voci.interessi, [["mutui", 30_000], ["derivati", 10_000]]);
  assert.equal(quota(conto.interessi, conto.totale), 4);
  assert.deepEqual(composizione(assertEntiDebito(sample()), 2025, "rimborsi"), [["mutui", 51_500], ["derivati", 20_000]]);
});

test("zero osservato, voce assente e anno assente sono tre cose diverse", () => {
  const beta = ente("p_beta").anni;
  assert.equal(beta[2025].interessi, 0);
  assert.equal(beta[2025].rimborsi, null);
  assert.equal(beta[2026].interessi, null);
  assert.equal(ente("siope-000000003").anni[2026], undefined);
  assert.equal(quota(null, 100), null);
  assert.equal(quota(0, 100), 0);
});

test("un valore cambiato ferma la pagina", () => {
  const broken = (edit, message) => { const payload = sample(); edit(payload); assert.throws(() => assertEntiDebito(payload), message); };
  broken((p) => { p.dettaglio.rows[0][3] += 1; }, /somma degli enti/u);
  broken((p) => { p.pagamenti.rows[0][3] -= 1; }, /somma degli enti/u);
  broken((p) => p.dettaglio.rows.push([...p.dettaglio.rows[0]]), /ripetuta/u);
  broken((p) => { p.enti.rows.pop(); }, /pagamenti senza ente/u);
  broken((p) => { p.periodi[1].completo = true; }, /periodi non validi/u);
  broken((p) => { p.totali.rows.pop(); }, /totali mancanti/u);
  broken((p) => { p.dettaglio.rows[0][3] = 1.5; }, /importo non valido/u);
});

test("la ricerca legge nome e tipo di ente, senza accenti, in ordine alfabetico", () => {
  const { enti } = assertEntiDebito(sample());
  const nomi = (testo) => cerca(enti, testo, TIPI).map((e) => e.nome);
  assert.deepEqual(nomi("provincia"), ["Beta", "Gamma"]);
  assert.deepEqual(nomi("citta delta"), ["Delta"]);
  assert.deepEqual(nomi("eta"), []);
  assert.equal(nomi("  ").length, enti.length);
});
