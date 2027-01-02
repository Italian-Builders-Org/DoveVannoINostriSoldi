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
  const at = column(median.mediane, "stipendiPerAbitante");
  median.mediane.rows.find((row) => row[at] !== null)[at] += 1;
  assert.throws(() => assertComuniAnagrafeSnapshot(median), /mediana/u);
});

test("ogni fonte dichiara la propria licenza, senza attribuirne una a chi non la dichiara", () => {
  const data = assertComuniAnagrafeSnapshot(payload());
  const licenses = Object.fromEntries(data.sources.map((source) => [source.id, source.license]));
  assert.equal(licenses["popolazione-2025"], "CC BY 4.0");
  assert.equal(licenses["rendiconto-2025"], "non dichiarata");
  for (const [id, license] of [["popolazione-2025", undefined], ["rendiconto-2025", "CC BY 4.0"]]) {
    const broken = payload();
    broken.sources.find((source) => source.id === id).license = license;
    assert.throws(() => assertComuniAnagrafeSnapshot(broken), /licenza/u);
  }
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
  assert.equal(year.perAbitante, year.correnti / year.abitanti);
  assert.equal(year.stipendiPerAbitante, year.personale / year.abitanti);
  const missing = all.find((comune) => comune.esito === "Rendiconto mancante").anni.at(-1);
  assert.equal(missing.perAbitante, null);
  assert.equal(missing.stipendiPerAbitante, null);
  assert.equal(medianOf([3, 1, 2, 10]), 2.5);
});

test("ogni anno si divide per i propri abitanti, e senza abitanti non ci sono dati", () => {
  const data = assertComuniAnagrafeSnapshot(payload());
  const mantova = data.comuni.get("020030");
  assert.deepEqual([mantova.anni[0].abitanti, mantova.anni.at(-1).abitanti, mantova.abitanti], [48441, 50013, 50013]);
  assert.equal(mantova.anni[0].stipendiPerAbitante.toFixed(2), "12.82");
  const broken = payload();
  spendingRow(broken, "020030", 2021)[column(broken.spese, "abitanti")] = null;
  assert.throws(() => assertComuniAnagrafeSnapshot(broken), /popolazione/u);
});

test("ogni Comune ha i conti del proprio codice fiscale, non di un vicino", () => {
  const data = assertComuniAnagrafeSnapshot(payload());
  const codes = ["109014", "109016", "065036", "065121"].map((istat) => data.comuni.get(istat).codiceFiscale);
  assert.deepEqual(codes, ["00357180447", "81001970441", "80018790651", "80018830655"]);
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

const distribution = () => import("../src/lib/comuni-anagrafe-distribution.ts");

test("l'istogramma conta ogni Comune una volta e raccoglie gli estremi nell'ultima classe", async () => {
  const { histogram, binIndex } = await distribution();
  assert.deepEqual(histogram([0, 4.9, 5, 19.9, 20, 1000, -1], 20, 4), [3, 1, 0, 3]);
  assert.equal(binIndex(1000, 20, 4), 3);
});

test("un solo valore enorme non schiaccia la scala della fascia", async () => {
  const { scaleMax } = await distribution();
  const values = Array.from({ length: 99 }, (_, index) => 10 + (index % 10));
  assert.equal(scaleMax(values), scaleMax([...values, 5000]));
  assert.ok(scaleMax(values) >= 19 && scaleMax(values) <= 40);
  assert.ok(scaleMax([]) > 0);
});

test("la distribuzione usa gli stessi Comuni della mediana", async () => {
  const { peerValues } = await distribution();
  const data = assertComuniAnagrafeSnapshot(payload());
  for (const row of data.medians) {
    const values = peerValues(data, row.anno, row.fascia);
    assert.equal(values.length, row.comuni, `${row.anno} ${row.fascia}`);
    if (row.stipendiPerAbitante !== null) assert.ok(Math.abs(medianOf(values) - row.stipendiPerAbitante) < 0.006);
  }
});

test("i Comuni vicini sono confrontabili, della stessa Regione e fascia, i più simili per abitanti", async () => {
  const { neighbours } = await distribution();
  const data = assertComuniAnagrafeSnapshot(payload());
  const mantova = [...data.comuni.values()].find((comune) => comune.comune === "Mantova");
  const found = neighbours(data, mantova, 6);
  assert.equal(found.length, 6);
  assert.ok(found.every((item) => item.confrontabile && item.regione === mantova.regione && item.fascia === mantova.fascia));
  assert.ok(!found.includes(mantova));
  const gap = (comune) => Math.abs(comune.abitanti - mantova.abitanti);
  const farthest = Math.max(...found.map(gap));
  const left = [...data.comuni.values()].filter((item) =>
    item !== mantova && !found.includes(item) && item.confrontabile && item.regione === mantova.regione && item.fascia === mantova.fascia);
  assert.ok(left.every((item) => gap(item) >= farthest));
});

test("il riquadro mostra stipendi per abitante, importo e spesa totale", async () => {
  const { anagrafeSummaryByIpa } = await import("../src/lib/comuni-anagrafe-store.ts");
  const mantova = anagrafeSummaryByIpa("c_e897");
  assert.equal(mantova.year, 2025);
  assert.equal(mantova.value.toFixed(2), "15.48");
  assert.equal(mantova.salaries, 774000.28);
  assert.equal(mantova.total.toFixed(2), "19.82");
  assert.equal(mantova.cause, null);
  assert.ok(mantova.peers.includes(mantova.value));
  const excluded = anagrafeSummaryByIpa("c_f979");
  assert.notEqual(excluded.cause, null);
  const missing = anagrafeSummaryByIpa("c_l086");
  assert.equal(missing.value, null);
  assert.equal(missing.salaries, null);
  assert.equal(missing.total, null);
  assert.notEqual(missing.cause, null);
  assert.equal(anagrafeSummaryByIpa("non_esiste"), null);
});

test("il confronto usa gli stipendi per abitante", async () => {
  const { buildComuniComparison, parseCompareParams } = await import("../src/lib/comuni-compare.ts");
  const { base } = buildComuniComparison(parseCompareParams({ ente: "c_e897" }));
  assert.equal(base.values.anagrafe.toFixed(2), "15.48");
});
