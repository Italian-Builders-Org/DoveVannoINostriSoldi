import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertManovra2027Snapshot, missionMovers, yearValue, AREA_LABELS } = await import("../src/lib/manovra-2027.ts");

const series = (id, unit, points) => ({ id, group: "conti", label: id, unit, artefact: "sintesi", page: "p. 7", phrase: "frase", points: points.map(([year, value]) => ({ year, value, text: String(value) })) });
const years = (a, b, c) => [a, b, c].map((mln, i) => ({ year: 2027 + i, mln, text: mln === null ? null : String(Math.abs(mln)) }));

function snapshot() {
  return {
    schemaVersion: 1, datasetId: "manovra-2027-riepilogo", version: "v", observedAt: "2026-12-01",
    act: { id: "A.C. 3174-bis", title: "Bilancio", url: "https://www.camera.it/x", articles: 157 },
    series: [series("deficit", "pct", [[2026, -2.9], [2027, -3.4]])],
    state: [
      { id: "entrateFinali", label: "Entrate finali", mln: 155, text: "155", phrase: "p" },
      { id: "speseFinali", label: "Spese finali", mln: 145, text: "145", phrase: "p" },
      { id: "saldoNetto2027", label: "Saldo", mln: 10, text: "10", phrase: "p" },
      { id: "sezione1", label: "I", mln: 7596.7, text: "+7.596,7", phrase: "p" },
      { id: "sezione2", label: "II", mln: -5299.1, text: "−5.299,1", phrase: "p" },
      { id: "retroazione", label: "R", mln: 964, text: "964", phrase: "p" },
      { id: "interessi", label: "I", mln: -98, text: "98", phrase: "p" },
    ],
    entrate: [
      { id: "a", label: "A", parent: null, blv: 100, ddl: 5, text: "100 +5" },
      { id: "b", label: "B", parent: null, blv: 50, ddl: 0, text: "50 0" },
      { id: "a1", label: "A1", parent: "a", blv: 100, ddl: 5, text: "100 +5" },
    ],
    missioni: [
      { id: "M1", code: "M1", parent: null, label: "Uno", lv: 100, ddl: 10, text: "" },
      { id: "M1-dc1", code: null, parent: "M1", label: "di cui", lv: 40, ddl: 1, text: "" },
      { id: "M2", code: "M2", parent: null, label: "Due", lv: 50, ddl: -20, text: "" },
    ],
    misure: [
      { id: "x", label: "X", ref: "art. 1", section: "I", mln: 100, text: "100", phrase: "p" },
      { id: "y", label: "Y", ref: "MD", section: "II", mln: -50, text: "50", phrase: "p" },
    ],
    ministeri: [{ id: "mef", label: "MEF", blv: 145, ddl: -5, total: 140, text: "", phrase: "" }],
    ministeriTotal: { blv: 145, ddl: -5, total: 140, phrase: "" },
    pluriennali: [{ id: "irpef", area: "famiglie", label: "IRPEF", ref: "art. 9", years: years(-1166, -495.7, null), phrase: "p", page: "p. 3", note: "" }],
    reconciliation: {
      entrate: { rebuilt: 155, published: 155 },
      missioni: { rebuilt: 140, published: 140, ddl: -10 },
      ministeri: { blv: 145, ddl: -5, total: 140 },
      sezioni: { sezioneI: 7596.7, sezioneII: -5299.1, manovra: 2297.6, conEffettiIndotti: 3163.6 },
      saldo: 10,
    },
    ministeriNote: "nota",
    iter: [
      { id: "a", label: "A", date: "2026-11-04", status: "done", phrase: "p" },
      { id: "b", label: "B", date: "2026-11-12", status: "current", phrase: "p" },
      { id: "c", label: "C", date: null, status: "next", phrase: null },
    ],
    pages: { state: "p. 8", entrate: "p. 8", missioni: "p. 9", misure: "p. 10", ministeri: "p. 11" },
    notes: ["n"],
    sources: [{ id: "sintesi", label: "Dossier", owner: "Camera", url: "https://documenti.camera.it/x.pdf", license: "c" }],
  };
}

test("accepts a coherent snapshot", () => {
  const data = assertManovra2027Snapshot(snapshot());
  assert.equal(data.missioni.length, 3);
  assert.equal(AREA_LABELS.famiglie.length > 0, true);
});

test("refuses totals that the rows no longer rebuild", () => {
  const missions = snapshot();
  missions.reconciliation.missioni.rebuilt = 190; // the «di cui» row counted twice
  assert.throws(() => assertManovra2027Snapshot(missions), /missioni/u);
  const revenue = snapshot();
  revenue.entrate[1].blv = 60;
  assert.throws(() => assertManovra2027Snapshot(revenue), /entrate/u);
  const ministry = snapshot();
  ministry.ministeri[0].total = 141;
  assert.throws(() => assertManovra2027Snapshot(ministry), /mef/u);
  const balance = snapshot();
  balance.state[2].mln = 11;
  assert.throws(() => assertManovra2027Snapshot(balance), /saldo/u);
  const sections = snapshot();
  sections.reconciliation.sezioni.manovra = 7596.7;
  assert.throws(() => assertManovra2027Snapshot(sections), /sezioni/u);
});

test("a missing year stays null and is never read as zero", () => {
  const data = assertManovra2027Snapshot(snapshot());
  assert.equal(yearValue(data.pluriennali[0], 2029), null);
  assert.equal(yearValue(data.pluriennali[0], 2027), -1166);
  const zero = snapshot();
  zero.pluriennali[0].years[2] = { year: 2029, mln: null, text: "0" };
  assert.throws(() => assertManovra2027Snapshot(zero), /null/u);
});

test("closed lists: area, status, one phase in progress", () => {
  const area = snapshot();
  area.pluriennali[0].area = "varie";
  assert.throws(() => assertManovra2027Snapshot(area), /area/u);
  const two = snapshot();
  two.iter[2].status = "current";
  assert.throws(() => assertManovra2027Snapshot(two), /iter/u);
});

test("refuses links that are not https and an unknown dataset", () => {
  const link = snapshot();
  link.sources[0].url = "http://documenti.camera.it/x.pdf";
  assert.throws(() => assertManovra2027Snapshot(link), /https/u);
  const id = snapshot();
  id.datasetId = "altro";
  assert.throws(() => assertManovra2027Snapshot(id), /dataset/u);
});

test("mission movers rank the top-level missions by the change, without the «di cui» rows", () => {
  const data = assertManovra2027Snapshot(snapshot());
  const movers = missionMovers(data);
  assert.deepEqual(movers.map((m) => m.id), ["M2", "M1"]);
});

test("a measure is linked to its article only when the reference names one article of the bill", async () => {
  const { articleOf } = await import("../src/lib/manovra-2027.ts");
  assert.equal(articleOf("art. 9, c. 1"), 9);
  assert.equal(articleOf("art. 137, c. 2"), 137);
  assert.equal(articleOf("art. 57, cc. 1-4"), 57);
  // Ranges, Ministries, sections and titles name no single article.
  for (const ref of ["artt. 91-95", "MD", "Sezione II", "Titolo VII", "Agricoltura 4.0", "ex FIS pesca"]) assert.equal(articleOf(ref), null, ref);
});
