// /edilizia, /poverta, /inflazione and /cuneo-fiscale: the figures written and drawn on each page against the committed
// snapshots, tables opened from the keyboard, missing cells never shown as zero, no horizontal overflow.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => JSON.parse(readFileSync(new URL(`../../src/data/generated/${name}.json`, import.meta.url), "utf8"));
const format = (digits) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const [n0, n1, n2] = [0, 1, 2].map((digits) => (n) => format(digits).format(n));
const signed = (tenths) => `${tenths > 0 ? "+" : tenths < 0 ? "−" : ""}${n1(Math.abs(tenths) / 10)}%`;
const list = (page, selector) => page.$$eval(selector, (all) => all.map((el) => el.textContent.trim()));
const strip = (page) => list(page, "main .stat-strip dd");

async function assertPage(page, sections) {
  assert.equal((await list(page, "main h1")).length, 1);
  for (const id of sections) assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
  assert.doesNotMatch(await page.$eval("main", (el) => el.innerText), /\bNaN\b|\bundefined\b|\bnull\b|Infinity|\[object|[−-]0,0\b/u, "valore non formattato");
  const layout = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    regions: [...document.querySelectorAll("main .table-scroll")].filter((el) => el.tabIndex !== 0 || el.getAttribute("role") !== "region").length,
  }));
  assert.ok(layout.overflow <= 0, `overflow orizzontale di ${layout.overflow}px`);
  assert.equal(layout.regions, 0, "tabella non raggiungibile da tastiera");
}

/** Open a table with Enter and return its rows; the page must stay inside the screen with the table open. */
async function openTable(page, region) {
  const details = await page.evaluateHandle((r) => document.querySelector(`[role="region"][aria-label="${r}"]`)?.closest("details"), region);
  assert.ok(details.asElement(), `tabella assente: ${region}`);
  // Opened before React owns the page, the table would differ from the server's HTML and log a hydration error.
  await page.waitForFunction((el) => Object.keys(el).some((key) => key.startsWith("__reactProps")), {}, details);
  await (await details.asElement().$("summary")).focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction((el) => el.open, {}, details);
  const result = await details.evaluate((el) => ({
    rows: [...el.querySelectorAll("tbody tr")].map((row) => [...row.cells].map((cell) => cell.textContent)),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  assert.ok(result.overflow <= 0, `${region}: overflow con la tabella aperta`);
  return result.rows;
}

/** Every drawn length divided by its number must give the same ratio: this fails on a cut axis or a squeezed bar. */
function assertRatios(lengths, values, name) {
  assert.equal(lengths.length, values.length, `${name}: ${lengths.length} segni per ${values.length} valori`);
  values.forEach((v, i) => assert.equal(lengths[i] === null, v === null, `${name}: dato assente disegnato o dato perso, posizione ${i}`));
  const pairs = values.map((v, i) => [Math.abs(v ?? 0), lengths[i]]).filter(([v]) => v > 0);
  const scale = Math.max(...pairs.map(([, l]) => l)) / Math.max(...pairs.map(([v]) => v));
  assert.ok(scale > 0, `${name}: grafico vuoto`);
  for (const [v, l] of pairs) assert.ok(Math.abs(l - v * scale) <= 1.5, `${name}: ${l}px per ${v}, attesi ${(v * scale).toFixed(1)}px`);
}
const columns = async (page, label, values) => assertRatios(
  await page.$$eval(`main [role="img"][aria-label^="${label}:"] span`, (all) => all.map((el) => el.querySelector("b")?.getBoundingClientRect().height ?? null)), values, label);
const bars = async (page, scope, values) => assertRatios(
  await page.$$eval(`${scope} li`, (all) => all.map((el) => el.querySelector("i > b")?.getBoundingClientRect().width ?? null)), values, scope);

export async function inspectEdilizia(page) {
  const { a1, a2, a3, a4 } = read("istat-permessi-costruire-2015-2025.data").tables;
  const cell = (c) => (c.status === "observed" ? c.value : null);
  const write = (v) => (v === null ? "non disponibile" : n0(v));
  await assertPage(page, ["case", "dimensioni", "volumi", "settori", "tabelle", "metodo"]);
  const homes = a1.years.map((r) => cell(r.abitazioni.numero));
  const last = a1.years.at(-1);
  assert.deepEqual(await strip(page), [write(homes.at(-1)), write(cell(last.fabbricati.numero)), `${n0(cell(last.abitazioni.superficieUtile) / homes.at(-1))} m²`, write(cell(a3.years.at(-1).sectors.totale.fabbricati))]);
  await columns(page, "Abitazioni in edifici nuovi", homes);
  await columns(page, "Stanze", a1.years.map((r, i) => cell(r.abitazioni.stanze) / homes[i]));

  const volumes = [cell(last.fabbricati.volume), cell(a2.years.at(-1).totaleAmpliamenti.volume), cell(a3.years.at(-1).sectors.totale.volume), cell(a4.years.at(-1).sectors.totale.volume)];
  await bars(page, "#volumi ol", volumes);
  assert.deepEqual(await list(page, "#volumi ol li strong"), volumes.map((v) => n1(v / 1e6)));
  const sectors = ["agricoltura", "industria", "commercio", "altro"];
  assert.deepEqual(await list(page, "#settori ol:first-of-type li strong").then((all) => all.slice(0, 4)), sectors.map((s) => write(cell(a3.years.at(-1).sectors[s].fabbricati))));

  assert.deepEqual(await openTable(page, "Nuovi edifici residenziali per anno"), a1.years.map((r) => [String(r.year), ...[r.fabbricati.numero, r.fabbricati.volume, r.fabbricati.superficieTotale, r.abitazioni.numero, r.abitazioni.superficieUtile, r.abitazioni.stanze, r.abitazioni.accessoriInterni].map((c) => write(cell(c)))]).reverse());
  assert.deepEqual(await openTable(page, "Numero di nuovi edifici non residenziali per settore e anno"), a3.years.map((r) => [String(r.year), ...[...sectors, "totale"].map((s) => write(cell(r.sectors[s].fabbricati)))]).reverse());
  assert.deepEqual(await openTable(page, "Volume degli ampliamenti non residenziali per settore e anno, in metri cubi"), a4.years.map((r) => [String(r.year), ...[...sectors, "totale"].map((s) => write(cell(r.sectors[s].volume)))]).reverse());
}

export async function inspectPoverta(page) {
  const [absolute, relative] = ["assoluta", "relativa"].map((name) => read(`istat-poverta-${name}-2014-2024.data`));
  const find = (data, measure, territory, year = data.period.to) => data.observations.find((r) => r.measure === measure && r.territory === territory && r.year === year).valueTenths / 10;
  const arope = read("eurostat-arope-2015-2025.data").observations;
  await assertPage(page, ["assoluta", "territori", "relativa", "regioni", "soglie", "rischio", "metodo"]);
  assert.deepEqual(await strip(page), [find(absolute, "INCID_POVASS_FAM", "IT"), find(absolute, "INCID_POVASS_INDIV", "IT"), find(relative, "INCID_POVREL_FAM", "IT"), arope.at(-1).rateTenths / 10].map((v) => `${n1(v)}%`));
  const years = Array.from({ length: absolute.period.to - absolute.period.from + 1 }, (_, i) => absolute.period.from + i);
  await columns(page, "Persone in povertà assoluta", years.map((y) => find(absolute, "INCID_POVASS_INDIV", "IT", y)));
  await columns(page, "Famiglie in povertà relativa", years.map((y) => find(relative, "INCID_POVREL_FAM", "IT", y)));
  await columns(page, "Persone a rischio di povertà o esclusione sociale", arope.map((r) => r.rateTenths));
  // The five areas from north to south, then Italy: North and Mezzogiorno would count the same families twice.
  const areas = ["ITC", "ITD", "ITE", "ITF", "ITG", "IT"];
  assert.deepEqual(await page.$$eval("#territori ol li", (all) => all.map((el) => el.dataset.voce)), areas);
  await bars(page, "#territori ol", areas.map((a) => find(absolute, "INCID_POVASS_FAM", a)));

  // Twenty regions; a cell ISTAT does not publish is written as missing and has no column.
  const regional = read("istat-poverta-regioni-2014-2024.data");
  const value = (code, year) => { const v = regional.observations.find((r) => r.measure === "households" && r.territory === code && r.year === year)?.valueHundredths; return v == null ? null : v / 100; };
  const codes = await page.$$eval("[data-regione]", (all) => all.map((el) => el.dataset.regione));
  assert.equal(new Set(codes).size, 20);
  const table = await openTable(page, "Famiglie in povertà relativa per regione e anno, in percentuale");
  assert.equal(table.length, 21);
  let missing = 0;
  for (const [i, code] of [...codes, "IT"].entries()) {
    const values = years.map((y) => value(code, y));
    missing += values.filter((v) => v === null).length;
    assert.deepEqual(table[i].slice(1), values.map((v) => (v === null ? "non diffuso" : `${n1(v)}%`)), code);
    if (code !== "IT") assertRatios(await page.$$eval(`[data-regione="${code}"] [role="img"] span`, (all) => all.map((el) => el.querySelector("b")?.getBoundingClientRect().height ?? null)), values, code);
  }
  assert.ok(missing > 0, "le celle non pubblicate devono restare visibili come assenti");

  const thresholds = read("istat-poverta-soglia-assoluta-2005-2024.data");
  const profile = await page.$eval("[data-profilo]", (el) => el.dataset.profilo);
  const shown = await page.$$eval(`[data-profilo="${profile}"] li`, (all) => all.map((el) => [el.dataset.voce, el.querySelector("strong").textContent]));
  assert.equal(shown.length, 20);
  for (const [code, label] of shown) assert.equal(label, `${n0(thresholds.observations.find((r) => r.year === thresholds.period.to && r.householdTypology === profile && r.municipalitySize === "INH_OTH_UN5000" && r.territory === code).valueHundredths / 100)} €`, code);
  const relativeLines = read("istat-poverta-soglia-relativa-2014-2024.data");
  const lines = await openTable(page, "Soglia mensile di povertà relativa per anno e numero di persone");
  assert.deepEqual(lines[0], [String(relativeLines.period.to), ...relativeLines.householdCompositions.map((c) => `${n2(relativeLines.observations.find((r) => r.year === relativeLines.period.to && r.householdComposition === c.code).valueHundredths / 100)} €`)]);
  assert.ok(!lines.some(([year]) => year === String(relativeLines.excludedYear)), "l'anno escluso non va mostrato");
}

export async function inspectInflazione(page) {
  const data = read("eurostat-hicp-2022-2026.data");
  const yearly = read("eurostat-hicp-annuale").observations;
  const months = data.totalObservations;
  await assertPage(page, ["mesi", "anni", "voci", "europa", "metodo"]);
  const eu = data.comparison.find((r) => r.geo === "EU27_2020");
  assert.deepEqual(await strip(page), [months.at(-1).annualRateTenths, months.at(-1).monthlyRateTenths, eu.annualRateTenths, yearly.at(-1).annualAverageRateTenths].map(signed));
  await columns(page, "Inflazione, ultimi tredici mesi", months.slice(-13).map((r) => r.annualRateTenths));
  await columns(page, "Inflazione da gennaio 2022", months.map((r) => r.annualRateTenths));
  await columns(page, "Inflazione media annua", yearly.slice(1).map((r) => r.annualAverageRateTenths));
  // Years with falling prices hang below the zero line.
  const below = await page.$$eval('main [aria-label^="Inflazione media annua:"] span', (all) => all.map((el) => el.querySelector("b").getBoundingClientRect().top >= el.querySelector("u").getBoundingClientRect().top - 1));
  yearly.slice(1).forEach((r, i) => { if (r.annualAverageRateTenths) assert.equal(below[i], r.annualAverageRateTenths < 0, String(r.year)); });

  const monthly = await openTable(page, "Inflazione in Italia, mese per mese");
  assert.deepEqual(monthly.map((row) => row.slice(1)), months.map((r) => [signed(r.annualRateTenths), signed(r.monthlyRateTenths), n2(r.indexHundredths / 100)]).reverse());
  const annual = await openTable(page, "Prezzi medi annui in Italia");
  assert.deepEqual(annual, yearly.map((r) => [String(r.year), r.annualAverageRateTenths === undefined ? "primo anno della serie" : signed(r.annualAverageRateTenths), n1(r.indexTenths / 10)]).reverse());

  const items = await page.$$eval("#voci li[data-voce]", (all) => all.map((el) => [el.dataset.voce, el.querySelector("strong").textContent, el.querySelector("b").getBoundingClientRect().width]));
  const expected = new Map(data.divisionObservations.map((r) => [r.code, r.annualRateTenths]));
  assert.equal(new Set(items.map(([code]) => code)).size, expected.size);
  for (const [code, label] of items) assert.equal(label, signed(expected.get(code)), code);
  assertRatios(items.map(([, , width]) => width), items.map(([code]) => expected.get(code)), "voci di spesa");
  const europe = data.comparison.toSorted((a, b) => b.annualRateTenths - a.annualRateTenths);
  assert.deepEqual(await list(page, "#europa ol li strong"), europe.map((r) => signed(r.annualRateTenths)));
  await bars(page, "#europa ol", europe.map((r) => r.annualRateTenths));
}

export async function inspectCuneo(page) {
  const data = read("oecd-taxing-wages-2000-2025.data");
  const rows = data.italyObservations;
  const last = rows.at(-1);
  const percent = (millionths) => `${n1(millionths / 1e6)}%`;
  const peers = data.peerObservations.filter((r) => r.year === data.period.peersTo).toSorted((a, b) => b.taxWedgeMillionths - a.taxWedgeMillionths);
  await assertPage(page, ["cento", "anni", "parti", "stipendi", "europa", "metodo"]);
  // Out of 100 euro of labour cost, what is left after the published wedge is the take-home pay.
  assert.deepEqual(await strip(page), [percent(last.taxWedgeMillionths), `${n1(100 - last.taxWedgeMillionths / 1e6)} €`, percent(peers.find((r) => r.geo === "OECD_REP").taxWedgeMillionths), percent(last.lowWageTaxWedgeMillionths)]);
  const gross = 1e8 / (1e8 + last.employerSscMillionths);
  const parts = [100 - last.taxWedgeMillionths / 1e6, ...[last.incomeTaxMillionths, last.employeeSscMillionths, last.employerSscMillionths].map((v) => (v / 1e6) * gross)];
  const drawn = await page.$$eval('[data-testid="tax-wedge-components"] > i', (all) => all.map((el) => [el.dataset.parte, el.getBoundingClientRect().width]));
  assert.equal(new Set(drawn.map(([id]) => id)).size, 4);
  const width = drawn.reduce((sum, [, w]) => sum + w, 0);
  drawn.forEach(([id, w], i) => assert.ok(Math.abs((100 * w) / width - parts[i]) < 1.2, `${id}: ${(100 * w) / width}% disegnato, ${parts[i]} atteso`));
  assert.deepEqual(await list(page, "#cento li strong"), parts.map((v) => `${n1(v)} €`));

  await columns(page, "Cuneo fiscale in Italia", rows.map((r) => r.taxWedgeMillionths));
  await columns(page, "Cuneo fiscale con uno stipendio al 67% della media", rows.map((r) => r.lowWageTaxWedgeMillionths));
  await columns(page, "Contributi del lavoratore", rows.map((r) => r.employeeSscMillionths));
  assert.deepEqual(await openTable(page, "Cuneo fiscale in Italia e sue parti, per anno"), rows.map((r) => [String(r.year), ...[r.taxWedgeMillionths, r.incomeTaxMillionths, r.employeeSscMillionths, r.employerSscMillionths, r.lowWageTaxWedgeMillionths].map(percent)]).reverse());
  assert.deepEqual(await page.$$eval("#europa ol li", (all) => all.map((el) => [el.dataset.voce, el.querySelector("strong").textContent])), peers.map((r) => [r.geo, percent(r.taxWedgeMillionths)]));
  await bars(page, "#europa ol", peers.map((r) => r.taxWedgeMillionths));
  const byYear = await openTable(page, "Cuneo fiscale per paese e anno");
  assert.deepEqual(byYear[0].slice(1), data.geographies.map((g) => percent(peers.find((r) => r.geo === g.code).taxWedgeMillionths)));
}
