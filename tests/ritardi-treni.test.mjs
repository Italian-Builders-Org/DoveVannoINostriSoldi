import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import "./helpers/register-ts-alias.mjs";

const lib = await import("../src/lib/ritardi-treni/data.ts");
const { RAIL_PNRR } = await import("../src/lib/ritardi-treni/public-money.ts");
const { queryArchive } = await import("../src/lib/site-data/archives.ts");

const ROOT = new URL("../", import.meta.url), PUBLIC = new URL("public/mappe/treni/", ROOT);
const json = (path) => JSON.parse(readFileSync(new URL(path, ROOT), "utf8"));
const raw = (file) => gunzipSync(readFileSync(new URL(file, PUBLIC)));
const manifest = json("src/data/generated/ritardi-treni.json"), base = json("src/data/generated/ritardi-treni-base.json");
const stations = JSON.parse(raw(manifest.stations.file)), years = Object.keys(manifest.monthly);
const series = Object.fromEntries(Object.entries(manifest.series).map(([kind, entry]) => [kind, JSON.parse(raw(entry.file))]));
const months = years.flatMap((year) => JSON.parse(raw(manifest.monthly[year].file)));
const files = { years, months: manifest.months, days: manifest.days };

test("every published file matches its fingerprint and nothing stale is left beside it", () => {
  const entries = [manifest.stations, ...Object.values(manifest.series), ...Object.values(manifest.monthly), base];
  for (const entry of entries) assert.equal(createHash("sha256").update(readFileSync(new URL(entry.file, PUBLIC))).digest("hex"), entry.sha256, entry.file);
  assert.deepEqual(readdirSync(PUBLIC).toSorted(), entries.map((entry) => entry.file).toSorted());
});

test("months add up to years and kinds of train add up to all trains, in every station", () => {
  const kinds = Object.keys(series).filter((kind) => kind !== "tutti");
  const sum = (cells) => lib.addCells(cells) ?? [0, 0, 0, 0, 0], near = (a, b, where) => a.forEach((value, k) => assert.ok(Math.abs(value - b[k]) <= (k === 4 ? 12 : 0), `${where}: ${a} ${b}`));
  assert.equal(months.length, manifest.months.length);
  years.forEach((year, y) => stations.forEach(([name], i) => {
    const whole = sum([lib.cellAt(series.tutti[y], i)]);
    near(whole, sum(kinds.map((kind) => lib.cellAt(series[kind][y], i))), `${name} ${year} tipi`);
    near(whole, sum(manifest.months.flatMap((month, m) => (month.startsWith(year) ? [lib.cellAt(months[m], i)] : []))), `${name} ${year} mesi`);
  }));
});

test("the figure for Italy holds every station, plus the few stops outside them", () => {
  const inStations = years.reduce((total, _, y) => total + series.tutti[y][0].reduce((sum, value) => sum + (value ?? 0), 0), 0);
  const italy = years.reduce((total, year) => total + manifest.italy[year].tutti[0], 0);
  assert.equal(inStations, manifest.coverage.stopsInStations);
  assert.equal(italy, manifest.coverage.stops);
  assert.equal(manifest.italyMonths.reduce((sum, cell) => sum + cell[0], 0), italy);
  assert.ok(inStations / italy > 0.99);
});

test("no cell counts more late, measured or cancelled stops than it has", () => {
  for (const columns of [...Object.values(series).flat(), ...months]) for (let i = 0; i < stations.length; i += 1) {
    const cell = lib.cellAt(columns, i);
    if (cell) assert.ok(cell[2] <= cell[1] && cell[1] + cell[3] <= cell[0] && cell.every((value) => value >= 0), `${stations[i][0]}: ${cell}`);
  }
});

test("stations have one address each and stand in or next to Italy", () => {
  const slugs = stations.map(([name]) => lib.slugOf(name));
  assert.equal(new Set(slugs).size, slugs.length, "due stazioni con lo stesso indirizzo");
  for (const [name, lat, lon] of stations) if (lat !== null) assert.ok(lat > 36 && lat < 49 && lon > 5 && lon < 19, name);
  assert.equal(stations.filter(([, lat]) => lat !== null).length, manifest.coverage.located);
});

test("few trains, no trains and zero stay three different things", () => {
  assert.equal(lib.valueOf("ritardo", null, 365), null);
  assert.equal(lib.valueOf("ritardo", [400, 0, 400, 0, 0], 365), null);
  assert.equal(lib.valueOf("ritardo", [310, 299, 10, 0, 9], 365, 300), null);
  assert.equal(lib.valueOf("ritardo", [310, 300, 0, 0, 9], 365, 300), 0);
  assert.equal(lib.valueOf("soppresse", [400, 300, 0, 100, 0], 365), 25);
  assert.equal(lib.valueOf("fermate", [730, 1, 0, 0, 0], 365, 300), 2);
  assert.equal(lib.format("ritardo", null), "n.d.");
  assert.equal(lib.format("ritardo", 0), "0,0%");
  // Averages per day use the days the source covers, not the calendar.
  assert.equal(lib.coveredDays(files, "2020-01"), 21);
});

test("a shared link opens the same view and a broken one falls back", () => {
  const view = { metric: "minuti", period: "2024-10", group: "tutti", region: "03", station: "milano-centrale", solid: false };
  assert.deepEqual(lib.parseView(lib.viewQuery(view), files), view);
  assert.equal(lib.viewQuery(lib.DEFAULT_VIEW), "");
  assert.deepEqual(lib.parseView("?dato=x&periodo=2031&treni=y&regione=%3Cscript%3E&stazione=../a&vista=9", files), lib.DEFAULT_VIEW);
  // Months are published for all trains together.
  assert.equal(lib.parseView("?periodo=2024-10&treni=alta", files).group, "tutti");
  assert.equal(lib.periodName("2026", files), "gennaio-luglio 2026");
  assert.equal(lib.periodName("2025", files), "2025");
});

test("the PNRR amounts beside the map come from the published register", () => {
  const folder = "src/data/generated/pnrr-projects-index/", read = (name) => JSON.parse(gunzipSync(readFileSync(new URL(folder + name, ROOT))));
  // Rows are counted from one in the index.
  const rows = read("component.json.gz")[RAIL_PNRR.component], entries = read("payments.json.gz");
  const total = (field) => rows.reduce((sum, row) => sum + (entries[row - 1][field] ?? 0), 0) / 100;
  assert.equal(total(0), RAIL_PNRR.funded);
  assert.equal(total(2), RAIL_PNRR.paid);
  assert.equal(json(`${folder}payments-meta.json`).referenceDate, RAIL_PNRR.referenceDate);
});

test("the data connector answers with the numbers of the map", async () => {
  const ask = (input) => queryArchive({ code: "ritardi-treni", limit: 5, offset: 0, ...input });
  const at = stations.findIndex(([name]) => name === "Milano Centrale"), cell = lib.cellAt(series.tutti[years.indexOf("2025")], at);
  const one = await ask({ query: "milano centrale" });
  assert.equal(one.regione, "Lombardia");
  assert.equal(one.anni["2025"]["tutti i treni"].arriviInRitardo, cell[2]);
  const italy = await ask({});
  assert.equal(italy.anni["2025"]["tutti i treni"].fermatePreviste, manifest.italy["2025"].tutti[0]);
  const month = await ask({ query: "Milano Centrale", table: "mesi", limit: 100 });
  assert.equal(month.trovate, manifest.months.length);
  const list = await ask({ table: "classifica", query: "2025" });
  assert.equal(list.dati.length, 5);
  assert.ok(list.dati[0].percentualeInRitardo >= list.dati[1].percentualeInRitardo);
  assert.ok((await ask({ query: "Milano" })).trovate > 10);
  await assert.rejects(ask({ table: "classifica", query: "1999" }), /Anno 1999 assente/);
  await assert.rejects(ask({ table: "altro", query: "Milano Centrale" }), /Tabelle di ritardi-treni/);
});
