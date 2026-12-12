import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const fp = await import("../src/lib/famiglie-pensioni.ts");
const { parseFamigliePensioni, famigliePensioni: data, FamigliePensioniContractError } = fp;

const raw = JSON.parse(readFileSync(new URL("../src/content/studies/famiglie-pensioni-eurostat.json", import.meta.url), "utf8"));
const clone = () => structuredClone(raw);
const cellOf = (doc, series, ...key) => doc.series[series].cells.find((c) => key.every((k, i) => c[i] === k));

test("the committed snapshot passes the contract", () => {
  assert.equal(parseFamigliePensioni(clone()).geographies.length, 28);
});

test("headline 2024 figures are the published Eurostat cells, not recomputed", () => {
  const h = fp.headline(data, 2024);
  assert.deepEqual([h.it.oldSurvivors, h.it.family, h.eu.oldSurvivors, h.eu.family], [16.92, 1.65, 12.81, 2.4]);
  assert.equal(h.it.flag, "p");
  // 374.089 e 36.377 milioni di euro.
  assert.equal(Math.round(h.it.oldSurvivorsMioEur), 374089);
  assert.equal(Math.round(h.it.familyMioEur), 36377);
  assert.equal(h.it.ratio.toFixed(1), "10.3");
  assert.equal(h.eu.ratio.toFixed(1), "5.3");
});

test("trend keeps the Eurostat series-break flag attached to each spending measure", () => {
  const row = fp.trend(data, fp.EU).find((point) => point.year === 2015);
  assert.equal(row.oldSurvivorsFlag, "b");
  assert.equal(row.familyFlag, "b");
});

test("the ranking orders the 27 member states and excludes the EU aggregate", () => {
  const r = fp.ranking(data, 2024);
  assert.equal(r.length, 27);
  assert.ok(r.every((row) => row.geo !== "EU27_2020"));
  r.forEach((row, i) => { if (i) assert.ok(r[i - 1].ratio >= row.ratio); });
  assert.equal(r[0].geo, "EL");
  assert.equal(r.findIndex((row) => row.geo === "IT") + 1, 2);
});

test("per head figures divide by the matching population share and skip a gap instead of using zero", () => {
  const p = fp.perHead(data, 2024);
  const it = p.find((row) => row.geo === "IT");
  assert.equal((it.perElder * 100).toFixed(1), (16.92 / 24.3 * 100).toFixed(1));
  assert.equal((it.perChild * 100).toFixed(1), (1.65 / 15.1 * 100).toFixed(1));
  // 2020: quota di minori assente per l'Italia nella fonte.
  assert.equal(fp.perHead(data, 2020).find((row) => row.geo === "IT"), undefined);
});

test("gross and net benefits come from the same year for both functions", () => {
  const n = fp.netComparison(data, 2023);
  assert.deepEqual([n.it.oldGross, n.it.oldNet, n.it.familyGross, n.it.familyNet], [16.49, 13.06, 1.55, 1.52]);
});

test("a gap is never published as a value", () => {
  const f = fp.fertility(data);
  assert.equal(f.eu.find((row) => row.year === 2024), undefined);
  assert.equal(f.it.find((row) => row.year === 2024).value, 1.18);
});

test("a cell that also appears as a gap is rejected", () => {
  const doc = clone();
  doc.series.fertility.gaps.push(["IT", 2024]);
  assert.throws(() => parseFamigliePensioni(doc), FamigliePensioniContractError);
});

test("a missing spending cell is rejected instead of becoming zero", () => {
  const doc = clone();
  doc.series["exp-pc-gdp"].cells = doc.series["exp-pc-gdp"].cells.filter((c) => !(c[0] === "FAM" && c[1] === "IT" && c[2] === 2024));
  assert.throws(() => parseFamigliePensioni(doc), FamigliePensioniContractError);
});

test("old age plus survivors must match the published sum", () => {
  const doc = clone();
  cellOf(doc, "exp-pc-gdp", "OLD", "IT", 2024)[3] += 50;
  assert.throws(() => parseFamigliePensioni(doc), /vecchiaia/);
});

test("an unknown flag, a duplicate cell or a non official URL are rejected", () => {
  let doc = clone();
  cellOf(doc, "exp-pc-gdp", "FAM", "IT", 2024)[4] = "z";
  assert.throws(() => parseFamigliePensioni(doc), FamigliePensioniContractError);
  doc = clone();
  doc.series["exp-pc-gdp"].cells.push([...cellOf(doc, "exp-pc-gdp", "FAM", "IT", 2024)]);
  assert.throws(() => parseFamigliePensioni(doc), FamigliePensioniContractError);
  doc = clone();
  doc.series.fertility.url = "https://example.org/eurostat/";
  assert.throws(() => parseFamigliePensioni(doc), FamigliePensioniContractError);
});

test("claims written in the page text still hold on the data", () => {
  // «la Polonia, che fra i 27 spende di più per famiglie e figli» e il calo del rapporto dal 2012.
  const r = fp.ranking(data, 2024);
  assert.equal([...r].sort((a, b) => b.family - a.family)[0].geo, "PL");
  const t = fp.trend(data, "IT");
  assert.ok(t.filter((row) => row.year <= 2020).every((row) => row.ratio > 14));
  // «resta circa il doppio della media UE» al netto.
  const n = fp.netComparison(data, 2023);
  const relative = (n.it.oldNet / n.it.familyNet) / (n.eu.oldNet / n.eu.familyNet);
  assert.ok(relative > 1.7 && relative < 2.1, String(relative));
});

const auu = await import("../src/lib/assegno-unico-summary.ts");
const auuRaw = JSON.parse(readFileSync(new URL("../src/data/generated/inps-assegno-unico-2022-2024.data.json", import.meta.url), "utf8"));

test("assegno unico yearly totals reconcile with the per-year totals published in the snapshot", () => {
  const years = auu.auuByYear(auuRaw.observations);
  assert.deepEqual(years.map((y) => y.year), [2022, 2023, 2024]);
  for (const y of years) {
    const ref = auuRaw.nucleiChildrenColumn.byYear[String(y.year)];
    assert.equal(y.households, ref.households, `nuclei ${y.year}`);
    assert.equal(y.months, ref.months, `mesi ${y.year}`);
  }
  const y2023 = years.find((y) => y.year === 2023);
  assert.equal(y2023.amountMilli, 16_461_152_334_599);
  assert.equal(y2023.householdsWithDisability, 362_609);
  assert.equal(y2023.euroPerMonth.toFixed(2), "255.40");
});

test("2024 is flagged by its months per household, not read as a full year", () => {
  const [y2022, y2023, y2024] = auu.auuByYear(auuRaw.observations);
  // 2022 parte da marzo; il 2024 della fonte copre in media meno di cinque mensilità.
  assert.ok(y2023.monthsPerHousehold > 11 && y2022.monthsPerHousehold < 10 && y2024.monthsPerHousehold < 5);
  assert.ok(y2024.amountMilli < y2023.amountMilli / 2, "il totale 2024 non è confrontabile con il 2023");
});

test("regional averages cover the 20 regions and sum back to the national total", () => {
  const regions = auu.auuByRegion(auuRaw.observations, 2023);
  assert.equal(regions.length, 20);
  const total = auu.auuByYear(auuRaw.observations).find((y) => y.year === 2023);
  assert.equal(regions.reduce((s, r) => s + r.amountMilli, 0), total.amountMilli);
  regions.forEach((r, i) => { if (i) assert.ok(regions[i - 1].euroPerMonth >= r.euroPerMonth); });
});

test("assegno unico summary fails closed on a broken nuclei row or an unknown year", () => {
  const rows = structuredClone(auuRaw.observations);
  const first = rows.find((r) => r.table === "nuclei");
  first.monthSum = 0;
  assert.throws(() => auu.auuByYear(rows), /riga nuclei non valida/);
  delete first.householdCount;
  first.monthSum = 1;
  assert.throws(() => auu.auuByYear(rows), /nuclei mancanti/);
  assert.throws(() => auu.auuByRegion(auuRaw.observations, 2019), /nessuna riga per il 2019/);
});
