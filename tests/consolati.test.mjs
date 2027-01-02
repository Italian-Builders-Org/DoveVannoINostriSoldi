import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertConsolati, riassunto } = await import("../src/lib/consolati-contract.ts");
const file = () => JSON.parse(readFileSync(new URL("../src/data/generated/consolati.json", import.meta.url), "utf8"));
const dati = assertConsolati(file());

test("the reader refuses a file whose offices or chapters do not give the totals", () => {
  const altera = (change) => { const copy = file(); change(copy); return () => assertConsolati(copy); };
  assert.throws(altera((d) => { d.sedi.rows[3][5] += 1; }), /non danno il totale/u);
  assert.throws(altera((d) => { d.sedi.rows.pop(); }), /non danno il totale/u);
  assert.throws(altera((d) => { d.sedi.rows.find((r) => r.at(-1))[12] += 1; }), /categorie/u);
  assert.throws(altera((d) => { d.sedi.columns.reverse(); }), /colonne/u);
  assert.throws(altera((d) => { d.bilancio.capitoli[0].impegnato += 1; }), /capitoli/u);
  assert.throws(altera((d) => { d.bilancio.programmi[0].pagatoResidui += 1; }), /cassa/u);
  assert.throws(altera((d) => { d.bilancio.entrate.pop(); }), /anno senza conti/u);
});

test("embassies have services but no consular staff: the gap stays empty", () => {
  const ambasciate = dati.sedi.filter((s) => s.personale === null);
  assert.equal(ambasciate.length, 119);
  assert.ok(ambasciate.every((s) => ["ambasciata", "delegazione diplomatica speciale"].includes(s.tipo)));
  assert.ok(dati.sedi.filter((s) => s.personale !== null).every((s) => s.personale > 0 && s.tipo !== "ambasciata"));
});

test("what the page says in words holds in the data", () => {
  const r = riassunto(dati), [, prima, ora] = dati.anni;
  assert.deepEqual([2023, 2024, 2025].map((anno) => r.rete(anno).impegnato), [84898679478, 87909528208, 90375290307]);
  assert.deepEqual([r.massimo.sede, r.massimo.paese], ["Curitiba", "Brasile"]);
  assert.deepEqual([r.minimo.sede, r.minimo.paese], ["Chongqing", "Repubblica Popolare Cinese"]);
  assert.ok(ora.passaporti < prima.passaporti && ora.carteIdentita > prima.carteIdentita);
  assert.equal(dati.capitoli.find((c) => c.capitolo === "1615").iniziale, 0, "il fondo per i servizi consolari nasce in corso d'anno");
  assert.deepEqual(r.visti, { trattati: 1626037, rilasciati: 1460160 });
  const { anagrafeConsolare, aire, istat, paesi } = dati.residenti;
  assert.ok(anagrafeConsolare > aire && aire > istat && paesi.every((p) => p.anagrafeConsolare > p.istat));
});
