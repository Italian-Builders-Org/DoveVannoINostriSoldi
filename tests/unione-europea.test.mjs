import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertBilancioUe, seriePaesi } = await import("../src/lib/unione-europea-contract.ts");
const { classe, classifica, massimo, valore } = await import("../src/lib/unione-europea-confronto.ts");
const { saldoScritto, somma } = await import("../src/lib/unione-europea-formato.ts");
const { europeCountries } = await import("../src/data/generated/europe-countries.ts");

// Invented accounts written by the real ETL: tests/etl/test_bilancio_ue.py fails when the two drift apart.
const sample = () => JSON.parse(readFileSync(new URL("./fixtures/bilancio-ue-sample.json", import.meta.url), "utf8"));
const change = (paese, anno, colonna, nuovo) => {
  const payload = sample(), { columns, rows } = payload.conti;
  rows.find((r) => r[0] === paese && r[1] === anno)[columns.indexOf(colonna)] = nuovo;
  return () => assertBilancioUe(payload);
};
const scelta = (altro) => ({ indice: 1, misura: "milioni", ngeu: false, ...altro });

test("un importo cambiato ferma la pagina", () => {
  assert.throws(change("IT", 2021, "saldo", -29), /IT 2021, saldo/u);
  assert.throws(change("IT", 2021, "coesione", 41), /voci ricevute/u);
  assert.throws(change("IT", 2021, "iva", 31), /voci versate/u);
  assert.throws(change("IT", 2020, "ngeu", 0), /fuori dal suo periodo/u);
  assert.throws(change("IT", 2021, "popolazione", null), /numero non valido/u);
  const payload = sample();
  payload.conti.rows = payload.conti.rows.filter((r) => !(r[0] === "MT" && r[1] === 2021));
  assert.throws(() => assertBilancioUe(payload), /Paesi mancanti/u);
});

test("l'elenco dei programmi non conta due volte le somme", () => {
  const data = assertBilancioUe(sample());
  // "2.1" is the sum of "2.1.11": only the second is a programme. 20 + 40 + 60 + 10 = 130.
  assert.deepEqual(data.programmi("IT").map((p) => [p.codice, p.importo]), [["1", 20], ["2.1.11", 40], ["3", 60], ["7", 10]]);
});

test("saldo in milioni, per abitante e sul reddito nazionale, con e senza Next Generation EU", () => {
  const serie = seriePaesi(assertBilancioUe(sample())), italia = serie.find((p) => p.id === "IT");
  assert.equal(valore(italia, scelta()), -30);
  assert.equal(valore(italia, scelta({ ngeu: true })), 10);
  assert.equal(valore(italia, scelta({ misura: "abitante" })).toFixed(4), (-30e6 / 58e6).toFixed(4));
  assert.equal(valore(italia, scelta({ misura: "reddito" })), -0.15);
  const uk = serie.find((p) => p.id === "UK");
  assert.equal(valore(uk, scelta()), null, "fuori dall'Unione non vale zero");
  assert.equal(classe(null, "milioni"), null);
});

test("Next Generation EU non cambia i conti degli anni in cui non c'era", () => {
  const italia = seriePaesi(assertBilancioUe(sample())).find((p) => p.id === "IT");
  assert.equal(valore(italia, scelta({ indice: 0, ngeu: true })), valore(italia, scelta({ indice: 0 })));
});

test("la classifica parte da chi versa di più e la scala non segue i Paesi con gli uffici", () => {
  const righe = classifica(seriePaesi(assertBilancioUe(sample())), scelta());
  assert.equal(righe.length, 27);
  assert.equal(righe[0].p.id, "IT");
  assert.equal(righe.at(-1).p.id, "BE");
  assert.ok(massimo(righe) < righe.at(-1).valore);
});

test("le classi della mappa sono simmetriche e ogni Paese ha un disegno", () => {
  for (const [n, atteso] of [[-5000, -3], [-4999, -2], [-999, -1], [1, 1], [1000, 2], [6000, 3]]) assert.equal(classe(n, "milioni"), atteso);
  assert.deepEqual(europeCountries.map((c) => c.id).sort(), sample().paesi.map((p) => p.id).sort());
  for (const c of europeCountries) assert.match(c.path, /^M[\d.,MLZ\s-]+$/iu, c.id);
});

test("gli importi hanno l'unità giusta attorno al miliardo", () => {
  assert.deepEqual([999.4, 999.6, 1000, 1049, 6023.8, 17395.8].map(somma), ["999 milioni", "1 miliardo", "1 miliardo", "1 miliardo", "6 miliardi", "17,4 miliardi"]);
  assert.deepEqual([-4137.8, 219, 0].map(saldoScritto), ["−4,1 miliardi", "+219 milioni", "0 milioni"]);
});
