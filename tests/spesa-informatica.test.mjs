import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { parseSpesaInformatica } = await import("../src/lib/spesa-informatica.ts");
const raw = await readFile(new URL("../src/data/generated/spesa-informatica.json", import.meta.url), "utf8");
const copy = () => JSON.parse(raw);

test("the committed file is accepted", () => {
  assert.equal(parseSpesaInformatica(copy()).pagamenti.anni.length, 8);
});

test("a changed number, a wrong VAT match and a person's tax code are refused", () => {
  const cases = [
    [(d) => { d.pagamenti.categorie[0].euro[6] += 1_000_000; }, /non danno il totale/],
    [(d) => { d.pagamenti.gruppi[1].euro[0] -= 1_000_000; }, /non danno il totale/],
    [(d) => { d.contratti.canali[1].contratti[6] += 1; }, /non danno il totale/],
    [(d) => { d.importi.partitaIva.elenco[0].euro += 1; }, /partita IVA/],
    [(d) => { d.importi.partitaIva.elenco.pop(); }, /partita IVA/],
    [(d) => { d.subappalti.enti[0].conSubappalto = d.subappalti.enti[0].contratti + 1; }, /fuori scala/],
    [(d) => { d.compratori[0].nome = "ROSSI RSSMRA80A01H501U"; }, /codice fiscale/],
  ];
  for (const [change, message] of cases) {
    const data = copy();
    change(data);
    assert.throws(() => parseSpesaInformatica(data), message);
  }
});

test("a sole trader behind a wrong amount stays unnamed, amount included", () => {
  // The registered amount is the VAT number: showing it would name the person anyway.
  const hidden = copy().importi.partitaIva.elenco.filter((r) => r.impresa === null);
  assert.equal(hidden.length, 1);
  assert.deepEqual([hidden[0].euro, hidden[0].partitaIva], [null, null]);
});
