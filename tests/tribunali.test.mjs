import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertTribunali, calo, righeUffici, schede, smaltite } = await import("../src/lib/tribunali-contract.ts");
const { SCELTA_INIZIALE, cambio, cerca, classe, ordina, posto } = await import("../src/lib/tribunali-elenco.ts");

// Invented offices written by the real ETL: tests/etl/test_tribunali.py fails when the two drift apart.
const sample = () => JSON.parse(readFileSync(new URL("./fixtures/tribunali-sample.json", import.meta.url), "utf8"));
const set = (payload, name, where, column, value) => {
  const { columns, rows } = payload[name];
  const row = rows.find((r) => Object.entries(where).every(([key, wanted]) => r[columns.indexOf(key)] === wanted));
  row[columns.indexOf(column)] = value;
};

test("gli obiettivi si misurano sulla somma dei tre gradi e sulle cause da smaltire", () => {
  const data = assertTribunali(sample());
  // 2019: 700/465x365 = 549.4624, then 1000 and 1095. June 2026: 400/543x181 = 133.3333, then 100 and 200.
  assert.equal(calo(data, "civile").toFixed(2), (100 * (1 - 433.3333 / 2644.4624)).toFixed(2));
  assert.equal(smaltite(data.totale("tribunale", "civile").at(-1)).toFixed(1), "83.3");
  assert.equal(smaltite(data.totale("tribunale", "civile")[0]), null, "un obiettivo assente non vale zero");
});

test("i giorni non passano da due arrotondamenti", () => {
  // The file says 133.3: the page must round 400/543 x 181 once, or 395.47 would be shown as 396.
  assert.equal(assertTribunali(sample()).totale("tribunale", "civile").at(-1).giorni, 133.3333);
});

test("un valore cambiato ferma la pagina", () => {
  const broken = (edit, message) => { const payload = sample(); edit(payload); assert.throws(() => assertTribunali(payload), message); };
  const alfa = { ufficio: "tribunale-alfa", periodo: "2025" };
  broken((p) => set(p, "civile", alfa, "giorni", 201), /giorni non tornano/u);
  broken((p) => set(p, "civile", { ufficio: "tribunale-monte-di-prova", periodo: "2025" }, "giorni", 0), /giorni non tornano/u);
  broken((p) => set(p, "civile", alfa, "arretrato", 51), /somma degli uffici/u);
  broken((p) => set(p, "totali", { ambito: "Italia", tipo: "tribunale", materia: "civile", periodo: "2019" }, "obiettivo2026", 0), /somma degli uffici/u);
  broken((p) => p.penale.rows.pop(), /manca cassazione/u);
  broken((p) => p.durataEffettiva.rows[0][5].pop(), /serie incompleta/u);
  broken((p) => { p.periodi[7].giorni = 365; }, /giorni non tornano/u);
});

test("la scheda somma solo le cause contenziose e segna i mesi senza dato", () => {
  const [alfa, monte] = schede(assertTribunali(sample()));
  assert.deepEqual([alfa.flussi.arrivate.at(-2), alfa.flussi.arrivate.at(-1), alfa.flussi.mancanti.at(-1)], [30, 20, 1]);
  assert.deepEqual(monte.civile.obiettivo, [100, 40]);
  assert.equal(schede(assertTribunali(sample())).find((s) => s.id === "appello-alfa").flussi, null);
});

test("un ufficio senza cause chiuse resta senza giorni, in fondo e fuori dalla graduatoria", () => {
  const rows = righeUffici(assertTribunali(sample())), monte = rows.find((r) => r.nome === "Monte di Prova"), alfa = rows.find((r) => r.id === "tribunale-alfa");
  assert.equal(rows.length, 3, "la Cassazione non ha un punto sulla mappa");
  assert.equal(cambio(monte, SCELTA_INIZIALE), null);
  assert.equal(classe(null, "giorni"), 0);
  const tribunali = rows.filter((r) => r.tipo === "tribunale");
  for (const crescente of [true, false]) assert.equal(ordina(tribunali, SCELTA_INIZIALE, "giorni", crescente).at(-1).id, monte.id);
  assert.equal(posto(rows, monte, SCELTA_INIZIALE), null);
  assert.deepEqual(posto(rows, alfa, SCELTA_INIZIALE), [1, 1]);
  assert.deepEqual(posto(rows, alfa, { ...SCELTA_INIZIALE, anno: "2026-S1" }), [2, 2]);
});

test("i limiti delle classi stanno nella classe che aprono", () => {
  assert.deepEqual([249.9, 250, 499.9, 750].map((v) => classe(v, "giorni")), [1, 2, 3, 5]);
  assert.deepEqual([-41, -40, -10, 9.9, 40].map((v) => classe(v, "cambio")), [1, 2, 3, 3, 5]);
});

test("la ricerca parte dall'inizio delle parole e guarda anche il distretto", () => {
  const rows = [["Potenza", "Potenza"], ["Roma", "Roma"], ["Rieti", "Roma"], ["Forlì", "Bologna"]].map(([nome, distretto]) => ({ nome, distretto }));
  assert.deepEqual(cerca(rows, "rom").map((r) => r.nome), ["Roma", "Rieti"]);
  assert.deepEqual(cerca(rows, "forli").map((r) => r.nome), ["Forlì"]);
  assert.deepEqual(cerca(rows, "enza"), []);
});
