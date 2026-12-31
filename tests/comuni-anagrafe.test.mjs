import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertComuniAnagrafeSnapshot, medianOf } = await import("../src/lib/comuni-anagrafe-contract.ts");

const raw = readFileSync(new URL("../src/data/generated/comuni-anagrafe.json", import.meta.url), "utf8");
const payload = () => JSON.parse(raw);
const column = (table, name) => table.columns.indexOf(name);
const comuneRow = (data, outcome) => data.comuni.rows.find((row) => row[column(data.comuni, "esito")] === outcome);
const spendingRow = (data, istat, year) =>
  data.spese.rows.find((row) => row[column(data.spese, "codiceIstat")] === istat && row[column(data.spese, "anno")] === year);

test("lo snapshot versionato passa il contratto e ha ogni Comune per ogni anno", () => {
  const data = assertComuniAnagrafeSnapshot(payload());
  assert.equal(data.comuni.size, 7896);
  assert.deepEqual(data.years, [2021, 2022, 2023, 2024, 2025]);
  assert.ok(data.comuni.values().every((comune) => comune.anni.length === 5));
});

test("un importo, un totale o una mediana cambiati bloccano i dati", () => {
  const amount = payload();
  const istat = comuneRow(amount, "Confrontabile")[0];
  spendingRow(amount, istat, 2025)[column(amount.spese, "correnti")] += 1000;
  assert.throws(() => assertComuniAnagrafeSnapshot(amount), /macroaggregati|totale/u);

  const median = payload();
  const at = column(median.mediane, "spesaPerAbitante");
  median.mediane.rows.find((row) => row[at] !== null)[at] += 1;
  assert.throws(() => assertComuniAnagrafeSnapshot(median), /mediana/u);
});

test("un Comune non confrontabile non può rientrare nel confronto", () => {
  const data = payload();
  comuneRow(data, "Senza stipendi 2025")[column(data.comuni, "esito")] = "Confrontabile";
  assert.throws(() => assertComuniAnagrafeSnapshot(data), /esito/u);
});

test("un dato mancante non può diventare zero", () => {
  const data = payload();
  const row = data.spese.rows.find((item) => item[column(data.spese, "stato")] === "Voce assente");
  row[column(data.spese, "correnti")] = 0;
  assert.throws(() => assertComuniAnagrafeSnapshot(data), /mancante/u);
});

test("il valore per abitante resta visibile anche quando il Comune non è confrontabile", () => {
  const data = assertComuniAnagrafeSnapshot(payload());
  const all = [...data.comuni.values()];
  const excluded = all.find((comune) => comune.esito === "Senza stipendi 2025");
  const year = excluded.anni.at(-1);
  assert.equal(year.perAbitante, year.correnti / excluded.abitanti);
  const missing = all.find((comune) => comune.esito === "Rendiconto mancante").anni.at(-1);
  assert.equal(missing.perAbitante, null);
  assert.equal(medianOf([3, 1, 2, 10]), 2.5);
});

test("nel confronto un Comune non confrontabile mostra il valore ma non entra nel gruppo", async () => {
  const { buildComuniComparison, parseCompareParams } = await import("../src/lib/comuni-compare.ts");
  const { group, base } = buildComuniComparison(parseCompareParams({ ente: "c_e897" }));
  const excluded = group.members.filter((member) => "anagrafe" in member.notComparable);
  assert.ok(excluded.length > 0);
  assert.ok(excluded.every((member) => member.values.anagrafe === null));
  const other = buildComuniComparison(parseCompareParams({ ente: excluded[0].codiceIpa }));
  assert.equal(other.base.values.anagrafe, null);
  assert.equal(other.basePercentile.anagrafe, null);
  assert.ok("anagrafe" in other.base.notComparable);
  assert.equal(typeof base.values.anagrafe, "number");
});
