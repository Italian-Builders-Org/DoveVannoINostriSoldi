import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertScuolaRisultati, correlazione, legami, riassunto, zona } = await import("../src/lib/scuola-risultati-contract.ts");
const file = () => JSON.parse(readFileSync(new URL("../src/data/generated/scuola-risultati.json", import.meta.url), "utf8"));
const dati = assertScuolaRisultati(file());

test("the reader refuses a missing region, a hole or a value out of scale", () => {
  const altera = (change) => { const copy = file(); change(copy); return () => assertScuolaRisultati(copy); };
  assert.throws(altera((d) => { d.spesa.rows.pop(); }), /riga mancante/u);
  assert.throws(altera((d) => { d.risultati.rows[3][5] = null; }), /non numerico/u);
  assert.throws(altera((d) => { d.spesa.rows[20][2] *= 1000; }), /fuori scala/u);
  assert.throws(altera((d) => { d.spesa.rows.push(d.spesa.rows[0]); }), /ripetute/u);
  assert.throws(altera((d) => { d.regioni.push(d.autonome.pop()); }), /18 regioni/u);
  assert.throws(altera((d) => { d.pisa.aree[0].regioni.pop(); }), /una sola area/u);
});

test("spending per pupil follows the school years inside the calendar year", () => {
  // Veneto 2024 by hand: State 2734.106 + 83.195, Comuni 404.737, Province 80.877; pupils 2/3 of 2023/24 and 1/3 of 2024/25.
  const righe = new Map(file().alunni.rows.map(([anno, id, tutti]) => [`${anno}-${id}`, tutti]));
  const alunni = (2 * righe.get("2023-ITD3") + righe.get("2024-ITD3")) / 3;
  const veneto = dati.regioni.find((r) => r.nome === "Veneto");
  assert.ok(Math.abs(veneto.spesa[2024].totale - (3302.915 * 1e6) / alunni) < 0.01);
  // The national value is a total over a total: the mean of the regions would weigh Molise like Lombardia.
  const media = dati.regioni.reduce((n, r) => n + r.spesa[2024].totale, 0) / 18;
  assert.ok(media - dati.media[2024].totale > 100);
});

test("what the page says in words holds in the data", () => {
  const r = riassunto(dati), spesa = (nome) => dati.regioni.find((x) => x.nome === nome).spesa[2024];
  assert.deepEqual([r.totale.min.nome, r.totale.max.nome], ["Veneto", "Molise"]);
  assert.deepEqual([r.stato.min.nome, r.stato.max.nome], ["Lombardia", "Molise"]);
  assert.deepEqual([r.locali.min.nome, r.locali.max.nome], ["Campania", "Emilia-Romagna"]);
  assert.deepEqual([r.quota.min.nome, r.quota.max.nome], ["Sicilia", "Veneto"]);
  assert.deepEqual(r.regione.slice(0, 2).map((x) => x.nome), ["Sardegna", "Friuli-Venezia Giulia"]);
  assert.ok(spesa("Sicilia").totale > dati.media[2024].totale && Math.abs(spesa("Sicilia").totale - spesa("Marche").totale) < 50);
  const perSpesa = [...dati.regioni].sort((a, b) => b.spesa[2024].totale - a.spesa[2024].totale).map((x) => x.nome);
  assert.equal(perSpesa[4], "Umbria");
  assert.equal([...dati.regioni].sort((a, b) => b.prove["2024-8-italiano"].quota - a.prove["2024-8-italiano"].quota)[0].nome, "Umbria");
  const insieme = (sud, chi) => { const quali = dati.regioni.filter((x) => (zona(x.id) === "mezzogiorno") === sud); return quali.reduce((n, x) => n + x.spesa[2024][chi] * x.alunni, 0) / quali.reduce((n, x) => n + x.alunni, 0); };
  assert.ok(insieme(true, "stato") > insieme(false, "stato") && insieme(true, "locali") < insieme(false, "locali"));
  // The sign of every link, in both years: negative for the total and the State, positive for local bodies.
  for (const anno of dati.anniSpesa) for (const l of legami(dati, anno)) {
    assert.ok(l.spesa === "locali" ? l.senzaUna[0] > 0 : l.senzaUna[1] < 0, `${anno} ${l.spesa} ${l.grado} ${l.materia}`);
  }
});

test("the correlation is the known one on simple points", () => {
  assert.equal(correlazione([[1, 2], [2, 4], [3, 6]]), 1);
  assert.equal(correlazione([[1, 6], [2, 4], [3, 2]]), -1);
  assert.ok(Math.abs(correlazione([[1, 1], [2, 3], [3, 1]])) < 1e-12);
});
