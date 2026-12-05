import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertLeggiSnapshot, coverage, DIMENSIONS } = await import("../src/lib/leggi.ts");

const source = { url: "https://www.upbilancio.it/doc", owner: "UPB", title: "Rapporto", date: "2025-10-01", license: null, sha256: "a".repeat(64) };
const fact = (id, kind, value, unit = "euro") => ({
  id, kind, label: id, period: "2023", value, unit, valueText: value === null ? "in vigore" : String(value), quote: `frase ${id}`,
  page: 3, locator: null, cell: null, perimeter: "annuo", note: null, source,
});

function snapshot() {
  return {
    schemaVersion: 1, version: "2026.1", observedAt: "2026-12-05", method: null,
    measures: [{
      id: "misura", name: "Misura", theme: "casa", summary: "Sintesi.",
      law: { act: "DL 34/2020", normattivaUrl: "https://www.normattiva.it/x", status: "abrogata", statusAsOf: "2026-12-05", statusNote: "Chiusa." },
      facts: [fact("previsto", "costo-previsto", 100), fact("osservato", "costo-osservato", 250), fact("nuclei", "platea", 10, "nuclei"), fact("zero", "costo-osservato", 0)],
      indicators: [
        { id: "scarto", op: "difference", label: "Scarto", unit: "euro", value: 150, inputs: ["osservato", "previsto"], caveat: "Perimetri diversi.", note: null },
        { id: "per-nucleo", op: "ratio", label: "Per nucleo", unit: "euro per nucleo", value: 25, inputs: ["osservato", "nuclei"], caveat: "Stock su flusso.", note: null },
      ],
      rejected: [{ claim: "200 miliardi", source: "quotidiano", why: "non ufficiale" }],
      gaps: ["Nessuna valutazione d'impatto."],
      votes: [],
      sources: [{ id: "doc", ...source }],
    }],
  };
}

test("a coherent snapshot is accepted and keeps zero distinct from missing", () => {
  const out = assertLeggiSnapshot(snapshot());
  const zero = out.measures[0].facts.find((f) => f.id === "zero");
  assert.equal(zero.value, 0);
  const s = snapshot();
  s.measures[0].facts.push(fact("stato", "stato", null, "testo"));
  assert.equal(assertLeggiSnapshot(s).measures[0].facts.at(-1).value, null);
});

test("an indicator that does not follow from its facts is refused", () => {
  const s = snapshot();
  s.measures[0].indicators[0].value = 151;
  assert.throws(() => assertLeggiSnapshot(s), /scarto/);
  const t = snapshot();
  t.measures[0].indicators[1].inputs = ["osservato", "assente"];
  assert.throws(() => assertLeggiSnapshot(t), /assente/);
  const u = snapshot();
  u.measures[0].indicators[1].caveat = "";
  assert.throws(() => assertLeggiSnapshot(u), /caveat|testo/);
});

test("kinds, legal status and https sources are closed sets", () => {
  const s = snapshot();
  s.measures[0].facts[0].kind = "punteggio";
  assert.throws(() => assertLeggiSnapshot(s), /tipo/);
  const t = snapshot();
  t.measures[0].law.status = "promossa";
  assert.throws(() => assertLeggiSnapshot(t), /stato/);
  const u = snapshot();
  u.measures[0].facts[0].source = { ...source, url: "http://www.upbilancio.it/doc" };
  assert.throws(() => assertLeggiSnapshot(u), /https/);
  const v = snapshot();
  v.measures[0].facts[0].value = Number.NaN;
  assert.throws(() => assertLeggiSnapshot(v), /previsto/);
});

test("indicators work on the base unit, so millions of euro divide by people correctly", () => {
  const s = snapshot();
  s.measures[0].facts[1] = { ...fact("osservato", "costo-osservato", 2.5, "milioni di euro"), quote: null, cell: "Tavola 1!B2", page: null };
  s.measures[0].indicators = [{ id: "per-nucleo", op: "ratio", label: "Per nucleo", unit: "euro per nucleo", value: 250000, inputs: ["osservato", "nuclei"], caveat: "x", note: null }];
  const out = assertLeggiSnapshot(s);
  assert.equal(out.measures[0].facts[1].quote, null);
  s.measures[0].indicators[0].value = 0.25;
  assert.throws(() => assertLeggiSnapshot(s), /per-nucleo/);
  const t = snapshot();
  t.measures[0].facts[1].quote = null;
  assert.throws(() => assertLeggiSnapshot(t), /quote|cella/);
});

test("coverage names each dimension of the issue as present or not evaluated, never as a score", () => {
  const cov = coverage(assertLeggiSnapshot(snapshot()).measures[0]);
  assert.deepEqual(DIMENSIONS.map((d) => d.id), ["costo-previsto", "costo-osservato", "distribuzione", "valutazione", "stato"]);
  assert.deepEqual(cov.map((c) => [c.id, c.status]), [
    ["costo-previsto", "presente"], ["costo-osservato", "presente"], ["distribuzione", "non-valutato"], ["valutazione", "non-valutato"], ["stato", "presente"],
  ]);
  for (const row of cov) assert.equal(typeof row.facts, "number");
});
