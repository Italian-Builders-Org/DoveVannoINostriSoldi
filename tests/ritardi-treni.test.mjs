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
  const entries = [manifest.stations, ...Object.values(manifest.series), ...Object.values(manifest.monthly), ...manifest.routes.files, base];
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
  const view = { metric: "minuti", period: "2024-10", group: "tutti", region: "03", station: "milano-centrale", from: null, to: null, solid: false };
  assert.deepEqual(lib.parseView(lib.viewQuery(view), files), view);
  assert.equal(lib.viewQuery(lib.DEFAULT_VIEW), "");
  assert.deepEqual(lib.parseView("?dato=x&periodo=2031&treni=y&regione=%3Cscript%3E&stazione=../a&vista=9", files), lib.DEFAULT_VIEW);
  const route = { ...lib.DEFAULT_VIEW, period: "2024", from: "milano-centrale", to: "roma-termini" };
  assert.deepEqual(lib.parseView(lib.viewQuery(route), files), route);
  // Routes have no months, and a route without a departure is no route.
  assert.equal(lib.parseView("?da=pisa-centrale&periodo=2024-10", files).period, "2024");
  assert.equal(lib.parseView("?a=pisa-centrale", files).to, null);
  assert.equal(lib.parseView("?da=pisa-centrale&stazione=lucca", files).station, null);
  // Phones open flat; the choice made there survives the link on any screen.
  assert.equal(lib.parseView("", files, true).solid, false);
  assert.equal(lib.parseView(lib.viewQuery(lib.DEFAULT_VIEW, true), files, false).solid, true);
  assert.equal(lib.viewQuery({ ...lib.DEFAULT_VIEW, solid: false }, true), "");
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

test("routes: every file is found from its departure and no train is counted twice or lost", async () => {
  const starts = manifest.routes.files.map((entry) => entry.from), kinds = lib.ROUTE_KINDS;
  assert.deepEqual(manifest.routes.kinds, kinds);
  assert.equal(starts[0], 0);
  assert.deepEqual(starts, starts.toSorted((a, b) => a - b));
  let pairs = 0, seen = 0, twice = 0;
  manifest.routes.files.forEach((entry, f) => {
    const block = JSON.parse(raw(entry.file));
    assert.equal(block.length, (starts[f + 1] ?? stations.length) - entry.from, entry.file);
    block.forEach((columns, offset) => {
      const from = entry.from + offset, found = lib.readDepartures(columns);
      pairs += found.size;
      for (const [to, rows] of found) {
        assert.ok(to !== from && to >= 0 && to < stations.length);
        assert.equal(new Set(rows.map((row) => `${row.year} ${row.kind}`)).size, rows.length, "stesso anno e tipo due volte");
        for (const row of rows) {
          const [trains, measured, late, cancelled, minutes] = row.cell, months = manifest.months.filter((month) => month.startsWith(years[row.year])).length;
          assert.ok(trains > 0 && measured + cancelled <= trains && late <= measured && row.over15 <= late && minutes >= 0 && row.months >= 1 && row.months <= months, `${stations[from][0]} > ${stations[to][0]}`);
          // No route has more trains of a kind than stop at its arrival. The source counts twice a train that calls twice at the departure: a handful of cases, by one or two trains.
          const extra = trains - (series[kinds[row.kind]][row.year][0][to] ?? 0);
          assert.ok(extra <= 2, `${stations[from][0]} > ${stations[to][0]} ${years[row.year]}: ${trains}`);
          if (extra > 0) twice += 1;
          seen += 1;
        }
      }
    });
  });
  assert.equal(pairs, manifest.routes.pairs);
  assert.ok(twice <= 4, `treni contati due volte in ${twice} tratte`);
  assert.ok(seen > 300_000);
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
  const start = manifest.routes.files.findLast((entry) => entry.from <= at), found = lib.readDepartures(JSON.parse(raw(start.file))[at - start.from]);
  const rome = stations.findIndex(([name]) => name === "Roma Termini"), total = lib.routeTotal(found.get(rome), years.indexOf("2025"));
  const route = await ask({ table: "tratte", query: "milano centrale > Roma Termini" });
  assert.equal(route.anni["2025"]["tutti i treni"].arriviInRitardo, total.cell[2]);
  assert.ok(route.anni["2025"].Frecce.treni > 10_000);
  assert.equal((await ask({ table: "tratte", query: "Milano Centrale" })).trovate, [...found.values()].filter((rows) => lib.routeTotal(rows, years.indexOf("2025"))).length);
  assert.deepEqual((await ask({ table: "tratte", query: "Cagliari > Roma Termini" })).anni, {});
  await assert.rejects(ask({ table: "tratte", query: "Atlantide > Roma Termini" }), /Atlantide non trovata/);
  await assert.rejects(ask({ table: "altro", query: "Milano Centrale" }), /Tabelle di ritardi-treni/);
});
