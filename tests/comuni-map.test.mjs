import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import "./helpers/register-ts-alias.mjs";

const { decodeComuniGeometry, fromLngLat, toLngLat } = await import("../src/lib/comuni-map/geometry.ts");
const { DEFAULT_VIEW, parseFlowView, parseView, viewQuery } = await import("../src/lib/comuni-map/state.ts");
const { MAP_METRICS } = await import("../src/lib/comuni-map/metrics.ts");
const { reportMailto, REPORT_TEXT_MAX } = await import("../src/lib/comuni-map/report.ts");
const flows = await import("../src/lib/comuni-map/flows.ts");

const ROOT = new URL("../", import.meta.url), PUBLIC = new URL("public/mappe/comuni/", ROOT);
const json = (path) => JSON.parse(readFileSync(new URL(path, ROOT), "utf8"));
const raw = (file) => gunzipSync(readFileSync(new URL(file, PUBLIC)));
const unpack = (file) => JSON.parse(raw(file));
const manifest = json("src/data/generated/comuni-map.json"), flowManifest = json("src/data/generated/comuni-map-flows.json");
const packed = unpack(manifest.listing.file);
const listing = { ...packed, comuni: packed.rows.map((row) => Object.fromEntries(packed.columns.map((name, at) => [name, row[at]]))) };
const provinceOf = listing.comuni.map((item) => item.province), regionOf = listing.comuni.map((item) => item.region);
const bytes = () => { const data = raw(manifest.geometry.file); return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength); };

test("every published file matches its fingerprint and nothing stale is left beside it", () => {
  const entries = [manifest.geometry, manifest.listing, ...Object.values(manifest.values), ...Object.values(manifest.sheets), flowManifest.summary, ...Object.values(flowManifest.sheets)];
  for (const entry of entries) assert.equal(createHash("sha256").update(raw(entry.file)).digest("hex"), entry.sha256, entry.file);
  const found = readdirSync(PUBLIC, { recursive: true }).filter((name) => name.endsWith(".gz"));
  assert.deepEqual(found.toSorted(), entries.map((entry) => entry.file).toSorted());
  assert.deepEqual(Object.keys(manifest.values).toSorted(), MAP_METRICS.map((item) => item.id).toSorted());
});

test("the boundary file holds every Comune, and a damaged or mismatched one is refused", () => {
  const geometry = decodeComuniGeometry(bytes(), provinceOf, regionOf);
  assert.equal(geometry.count, 7894);
  for (let i = 0; i < geometry.count; i += 1) {
    const [x, y] = [geometry.centre[i * 2], geometry.centre[i * 2 + 1]], [x0, y0, x1, y1] = geometry.box.subarray(i * 4, i * 4 + 4);
    assert.ok(x > x0 && x < x1 && y > y0 && y < y1, listing.comuni[i].name);
  }
  const rome = listing.comuni.findIndex((item) => item.istat === "058091"), [longitude, latitude] = toLngLat(geometry, geometry.centre[rome * 2], geometry.centre[rome * 2 + 1]);
  assert.ok(Math.abs(longitude - 12.5) < 0.15 && Math.abs(latitude - 41.9) < 0.15);
  const [x, y] = fromLngLat(geometry, longitude, latitude);
  assert.ok(Math.abs(x - geometry.centre[rome * 2]) < 1 && Math.abs(y - geometry.centre[rome * 2 + 1]) < 1);
  assert.throws(() => decodeComuniGeometry(bytes().slice(0, -50), provinceOf, regionOf), /Confini dei Comuni/);
  assert.throws(() => decodeComuniGeometry(bytes(), provinceOf.slice(1), regionOf), /numero di Comuni/);
  assert.throws(() => decodeComuniGeometry(new TextEncoder().encode("<!doctype html>".repeat(9)).buffer, provinceOf, regionOf), /formato inatteso/);
});

test("the map opens flat, a link gives back the same view and nonsense falls back to it", () => {
  assert.equal(parseView("").solid, false);
  assert.equal(viewQuery(DEFAULT_VIEW), "");
  const view = { ...DEFAULT_VIEW, metric: "tributi", colour: null, year: "2024", per: true, level: "province", solid: true, region: "19", selected: "082" };
  assert.deepEqual(parseView(viewQuery(view)), view);
  assert.deepEqual(parseView("?dato=zzz&anno=ieri&livello=x&regione=<b>&scelto=1;drop&abitanti=9&vista=4d&soldi=boh"), DEFAULT_VIEW);
  const payments = { ...DEFAULT_VIEW, year: "2024", direction: "escono", selected: "037006" };
  assert.deepEqual(parseFlowView(viewQuery(payments)), payments);
  assert.deepEqual(parseFlowView("?dato=tributi&livello=regioni&vista=3d&scelto=19"), DEFAULT_VIEW);
});

test("a report opens an email to the project with the place, the value and the text, cut to a length mail programs accept", () => {
  const link = reportMailto({ kind: "sbagliato", text: "a&b\u0000 è\n".padEnd(REPORT_TEXT_MAX * 2, "x"), source: "", place: "Sant'Agata & C.", metric: "Tributi", year: "2025", value: "1 €", link: "https://example.test/?a=1&b=2" });
  const url = new URL(link), body = url.searchParams.get("body");
  assert.equal(url.protocol, "mailto:");
  assert.match(url.searchParams.get("subject"), /Sant'Agata & C\./);
  assert.match(body, /Pagina: https:\/\/example\.test\/\?a=1&b=2/);
  assert.match(body, /a&b  è/);
  assert.ok(body.length < REPORT_TEXT_MAX + 400);
});

const summary = unpack(flowManifest.summary.file), sheets = Object.values(flowManifest.sheets).map((entry) => unpack(entry.file).comuni), place = Object.assign({}, ...sheets);
const sum = (values) => values.reduce((total, value) => total + value, 0);

test("the payments of the Comuni add up to their Region and to the SIOPE total, group by group", () => {
  assert.equal(Object.keys(place).length, 7894);
  for (const year of flowManifest.years) for (const [side, names] of [["in", summary.in], ["out", summary.out]]) {
    const regions = listing.regions.map(() => names.map(() => 0));
    for (const item of listing.comuni) place[item.istat][year][side]?.forEach((euro, at) => { regions[item.region][at] += euro; });
    const published = summary.years[year][`${side}R`];
    regions.forEach((row, region) => row.forEach((euro, at) => assert.ok(Math.abs(euro - published[region][at]) <= 1600, `${year} ${side} ${names[at]} ${listing.regions[region].name}: ${euro} ${published[region][at]}`)));
    assert.ok(Math.abs(sum(flows.sumRows(published)) - flowManifest.coverage[`siope-${side}-${year}`].euro) < 200);
  }
});

test("no Comune shows less than SIOPE gives it in a closed year, mergers can only add", () => {
  const byName = new Map();
  for (const item of listing.comuni) {
    const key = `${listing.regions[item.region].name}|${item.name.split("/")[0].toUpperCase()}`;
    byName.set(key, [...(byName.get(key) ?? []), item.istat]);
  }
  for (const [side, file] of [["out", "siope-municipal-detail-2024"], ["in", "siope-municipal-receipts-detail-2024"]]) {
    let compared = 0;
    for (const [, , name, , region, , cents] of json(`src/data/generated/${file}.json`).municipalities) {
      const found = byName.get(`${region}|${name.replace(/^COMUNE DI /u, "")}`);
      if (found?.length !== 1 || cents === null) continue;
      const shown = sum(place[found[0]]["2024"][side]);
      assert.ok(shown >= cents / 100 - Math.max(50, cents / 2000), `${side} ${name}: ${shown} ${cents / 100}`);
      compared += 1;
    }
    assert.ok(compared > 6000, `${side}: ${compared}`);
  }
});

test("the moving dots stand for the amounts written beside them, in the months and places of the data", () => {
  const seats = flows.regionalSeats(listing), year = summary.years["2025"], name = (index) => listing.comuni[index].name;
  assert.equal(name(seats.rome), "Roma");
  assert.deepEqual(seats.all.map((seat) => name(seat.index).split("/")[0]).toSorted(), ["Ancona", "Aosta", "Bari", "Bologna", "Bolzano", "Cagliari", "Campobasso", "Catanzaro", "Firenze", "Genova", "L'Aquila", "Milano", "Napoli", "Palermo", "Perugia", "Potenza", "Roma", "Torino", "Trento", "Trieste", "Venezia"].toSorted());
  const merano = listing.comuni.findIndex((item) => item.istat === "021051");
  assert.match(name(seats.of(merano)), /^Bolzano/);
  const dots = flows.nationalDots(year, "entrano", seats, () => true), out = flows.nationalDots(year, "escono", seats, () => true);
  for (const lane of ["stato", "regione", "ue"]) {
    const euro = flows.sumRows(year.inR)[summary.in.indexOf(lane)], drawn = dots.filter((dot) => dot.lane === lane).length * summary.dot;
    assert.ok(Math.abs(drawn - euro) < euro * 0.03, `${lane}: ${drawn} ${euro}`);
  }
  const seatEuro = flowManifest.coverage["anac-2025"].seatEuro;
  assert.ok(Math.abs(out.filter((dot) => dot.lane === "contratti").length * summary.dot - seatEuro) < seatEuro * 0.03);
  assert.ok([...dots, ...out].every((dot) => dot.at >= 0 && dot.at < 12));
  assert.deepEqual(flows.nationalDots(year, "entrano", seats, () => true), dots, "same picture at every visit");
  const sicily = listing.regions.findIndex((item) => item.code === "19");
  assert.ok(flows.nationalDots(year, "entrano", seats, (index) => regionOf[index] === sicily).every((dot) => regionOf[dot.to] === sicily));
});

test("the list of one Comune shows every euro once and keeps contracts apart from payments", () => {
  const seats = flows.regionalSeats(listing), index = listing.comuni.findIndex((item) => item.istat === "037006"), own = place["037006"]["2025"];
  const rows = flows.flowRows(summary, "escono", own.out);
  assert.equal(sum(rows.map((row) => row.euro)), sum(own.out));
  assert.ok(!rows.some((row) => row.lane === "contratti"));
  assert.equal(rows.at(-1).id === "altro" || rows.at(-1).id === "giri" || rows.at(-1).id === "tesoreria", true);
  const routes = flows.placeRoutes(own, summary, index, "escono", seats);
  assert.ok(routes.every((route) => route.from === index && route.euro > 0));
  assert.equal(routes.filter((route) => route.lane === "contratti").length, own.contracts.top.length);
  const value = flows.dotValue(sum(routes.map((route) => route.euro)), 130);
  assert.match(String(value), /^[125]0*$/);
  assert.ok(flows.placeDots(routes, value).length <= 135);
  assert.deepEqual(flows.placeRoutes({ in: null, out: null }, summary, index, "entrano", seats), []);
});

test("the national lines keep every dot and leave loose the ones inside a province", () => {
  const dot = (lane, from, to) => ({ lane, from, to, at: 0, bend: 1 });
  // Comuni 0 e 1 nella provincia 0 (capofila 0), 2 e 3 nella provincia 1 (capofila 3).
  const dots = [dot("stato", 0, 2), dot("stato", 1, 3), dot("ue", flows.ABROAD, 2), dot("contratti", 2, 3), dot("regione", 0, 2)];
  const { lines, dots: joined } = flows.bundle(dots, (index) => (index < 2 ? 0 : 1), (province) => [0, 3][province]);
  assert.deepEqual(lines.map(({ lane, from, to, count }) => [lane, from, to, count]).sort(), [["stato", 0, 3, 2], ["ue", flows.ABROAD, 3, 1]]);
  assert.equal(joined.length, dots.length);
  assert.deepEqual(joined.slice(3), dots.slice(3));
});
