import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertConsumoSuolo, euroPerAbitante, quotaCalaAumenta, righeElenco } = await import("../src/lib/comuni-consumo-suolo-contract.ts");
const { FILTRI_VUOTI, filtraElenco, ordinaElenco } = await import("../src/lib/comuni-consumo-suolo-elenco.ts");

// Written by the real ETL: tests/etl/test_comuni_consumo_suolo.py fails when the two drift apart.
const sample = () => JSON.parse(readFileSync(new URL("./fixtures/comuni-consumo-suolo-sample.json", import.meta.url), "utf8"));

test("le quote usano solo i Comuni confrontabili e quelli che pubblicano i permessi", () => {
  const data = assertConsumoSuolo(sample());
  assert.equal(quotaCalaAumenta(data.national), 25);
  assert.equal(euroPerAbitante(data.national).toFixed(2), "3.22");
  assert.equal(euroPerAbitante(data.byRegion.find((region) => region.code === "20")), null, "nessun dato non vale zero euro");
});

test("una riga cambiata, o una variazione misurata fino al 2024, bloccano la pagina", () => {
  const broken = (edit, message) => {
    const payload = sample();
    edit(payload);
    assert.throws(() => assertConsumoSuolo(payload), message);
  };
  const row = (p, name) => p.comuni.rows.find((item) => item[1] === name);
  broken((p) => { p.change = [2015, 2024]; }, /periodo della variazione/u);
  broken((p) => { row(p, "Alfa")[5] = 1100; }, /gruppo diverso dai dati/u);
  broken((p) => { row(p, "Alfa")[7][8] = 10.9; }, /non torna/u);
  broken((p) => { row(p, "Beta")[8][1] = null; }, /non torna/u);
  broken((p) => { p.comuni.rows.pop(); }, /non torna/u);
});

test("una variazione minuscola non diventa uno zero negativo", () => {
  const data = assertConsumoSuolo(sample());
  const beta = data.comuni.find((row) => row.name === "Beta");
  beta.ettari = 468.18;
  beta.quote = beta.quote.map((value, i) => (i === 8 ? value - 0.01 : value));
  const hectares = righeElenco(data).find((row) => row[1] === "Beta")[6];
  assert.ok(Object.is(hectares, 0), `atteso 0, trovato ${Object.is(hectares, -0) ? "-0" : hectares}`);
});

test("nell'elenco il dato mancante resta vuoto e in fondo", () => {
  const rows = righeElenco(assertConsumoSuolo(sample()));
  // Alfa: 1,000 to 900 residents, 10.5% in 2024, 80 hectares, 13,350 euro over 890 residents.
  assert.deepEqual(rows.find((row) => row[1] === "Alfa").slice(3), [890, -10, 10.5, 80, 15, "calaAumenta"]);
  for (const crescente of [true, false]) {
    assert.equal(ordinaElenco(rows, { colonna: "variazione", crescente }).at(-1)[1], "Zeta");
    assert.deepEqual(ordinaElenco(rows, { colonna: "permessi", crescente }).slice(-2).map((row) => row[7]), [null, null]);
  }
  assert.deepEqual(filtraElenco(rows, { ...FILTRI_VUOTI, cerca: "gamma d", regione: "03" }).map((row) => row[1]), ["Gamma Delta"]);
  assert.deepEqual(filtraElenco(rows, { ...FILTRI_VUOTI, cerca: "gamma", gruppo: "calaAumenta" }), []);
});
