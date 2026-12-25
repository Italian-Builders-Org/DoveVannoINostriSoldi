import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertAppaltiSenzaGara, casiCsv, quota } = await import("../src/lib/appalti-senza-gara-contract.ts");
const { FILTRI_VUOTI, filtraStazioni, ordinaStazioni } = await import("../src/lib/appalti-senza-gara-elenco.ts");

// Written by the real ETL: tests/etl/test_anac_senza_gara_territori.py fails when the two drift apart.
const sample = () => JSON.parse(readFileSync(new URL("./fixtures/appalti-senza-gara-sample.json", import.meta.url), "utf8"));

test("le quote contano tutte le procedure pubblicate", () => {
  const data = assertAppaltiSenzaGara(sample());
  const year = data.national.at(-1);
  // 19 direct awards, 2 negotiated and 5 open tenders.
  assert.equal(quota(year, ["diretto", "negoziata"]).toFixed(1), "80.8");
  assert.equal(quota(year, ["diretto"], 1).toFixed(1), "15.0");
  assert.equal(quota(data.national[0], ["diretto"]), null, "un anno senza procedure non vale zero");
});

test("una riga cambiata o una somma che non torna bloccano la pagina", () => {
  const broken = (edit, message) => {
    const payload = sample();
    edit(payload);
    assert.throws(() => assertAppaltiSenzaGara(payload), message);
  };
  broken((p) => { p.byType[0].diretto[0] += 1; }, /tipi di ente: la somma non torna/u);
  broken((p) => { p.byProvince[0].aperta[0] += 1; }, /Regione 03: la somma non torna/u);
  broken((p) => { p.cases.rows.pop(); }, /diversi tra elenco e stazioni/u);
  broken((p) => { p.cases.rows[0][5] = "vuoto"; }, /conteggio diverso dai casi/u);
  broken((p) => { p.cases.rows[0][3] = p.cases.rows[0][4]; }, /non sopra la soglia/u);
});

test("le stazioni con poche procedure non hanno una quota e restano in fondo", () => {
  const data = assertAppaltiSenzaGara(sample());
  const names = (rows) => rows.map((row) => row[0]);
  for (const crescente of [true, false]) {
    const sorted = ordinaStazioni(data.stations, { colonna: "quotaDiretti", crescente }, data.minimumStation);
    assert.equal(sorted[0][0], "COMUNE DI MILANO");
  }
  assert.deepEqual(names(filtraStazioni(data.stations, { ...FILTRI_VUOTI, cerca: "napoli azienda" })), ["AZIENDA SANITARIA DI NAPOLI"]);
  assert.deepEqual(filtraStazioni(data.stations, { ...FILTRI_VUOTI, cerca: "napoli", tipo: "comuni" }), []);
});

test("il CSV ha un caso per riga e non esegue formule", () => {
  const payload = sample();
  const station = payload.cases.rows[0][2];
  payload.stations.rows[station][0] = '=1+1 "A"';
  const lines = casiCsv(assertAppaltiSenzaGara(payload)).trim().split("\n");
  assert.equal(lines.length, payload.cases.rows.length + 1);
  assert.ok(lines[1].includes(`"'=1+1 ""A"""`));
});
