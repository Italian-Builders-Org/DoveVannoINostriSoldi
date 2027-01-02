import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertCentriImpiego, potenziamentoSenzaDoppioni } = await import("../src/lib/centri-impiego-contract.ts");
const file = () => JSON.parse(readFileSync(new URL("../src/data/generated/centri-impiego.json", import.meta.url), "utf8"));
const pagina = readFileSync(new URL("../src/app/studi/centri-impiego/page.tsx", import.meta.url), "utf8");
const dati = assertCentriImpiego(file());

test("the reader refuses missing regions, changed columns and totals that do not add up", () => {
  const altera = (change) => { const copy = file(); change(copy); return () => assertCentriImpiego(copy); };
  assert.throws(altera((d) => { d.regioni.rows.pop(); }), /venti Regioni/u);
  assert.throws(altera((d) => { d.regioni.columns.reverse(); }), /colonne/u);
  assert.throws(altera((d) => { d.regioni.rows[2][1] += 100; }), /somma/u);
  assert.throws(altera((d) => { d.regioni.rows[2][1] = "12"; }), /non numerico/u);
  assert.throws(altera((d) => { d.fonti[0].url = ""; }), /indirizzo/u);
});

test("the 400 million already in the State budget are counted once", () => {
  assert.equal(potenziamentoSenzaDoppioni(dati.nazionali), 107_030_000_000);
  assert.ok(dati.italia.potNazionali + dati.italia.potPnrr < potenziamentoSenzaDoppioni(dati.nazionali));
});

test("what the page says in words holds in the data", () => {
  const { italia, regioni } = dati;
  assert.equal(Math.round((100 * italia.golSpesa) / italia.golAssegnate), 47);
  const quota = italia.assunti2023 / italia.posti;
  assert.ok(quota > 0.45 && quota < 0.5, "«quasi a metà»");
  const di = (nome) => regioni.find((r) => r.regione === nome);
  assert.deepEqual([di("Puglia").assunti2022, di("Puglia").assunti2023], [881, 798]);
  assert.ok(di("P.A. Bolzano").golRiparto2025 < 0);
  assert.equal(regioni.filter((r) => r.quota2025 !== null).length, 11);
  assert.equal(regioni.filter((r) => r.provinceIndeterminato !== null).length, 15);
  for (const r of regioni) assert.equal(r.potPnrr === null, r.regione.startsWith("P.A."), r.regione);
});

test("the page separates employment from the effect of GOL and keeps regions in alphabetical order", () => {
  assert.match(pagina, /La quota di occupati non è l&apos;effetto di GOL/u);
  assert.match(pagina, /non va letta come una classifica/u);
  assert.doesNotMatch(pagina, /\.sort\(|toSorted/u);
  const nomi = dati.regioni.map((r) => r.regione);
  assert.deepEqual(nomi, [...nomi].sort((a, b) => a.localeCompare(b, "it")));
});
