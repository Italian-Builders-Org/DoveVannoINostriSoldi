// The dossiers on institutions and territories: Parliament, university and research, State spending by region, the 1 km grid
// and public revenue by region. Published figures equal to the committed snapshots, keyboard controls, no overflow.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => JSON.parse(readFileSync(new URL(`../../src/data/generated/${name}.json`, import.meta.url), "utf8"));
const format = (digits) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const whole = (n) => format(0).format(n);
const one = (n) => format(1).format(n);
const billions = (cents) => `${one(cents / 1e11)} miliardi`;
const amount = (cents) => (cents >= 1e11 ? billions(cents) : cents >= 1e10 ? `${whole(cents / 1e8)} milioni` : `${one(cents / 1e8)} milioni`);
const sum = (all) => all.reduce((a, b) => a + b, 0);
const text = (page, selector) => page.$eval(selector, (el) => el.innerText);
const count = (page, selector) => page.$$eval(selector, (all) => all.length);
const strip = (page) => page.$$eval("main .stat-strip dd", (all) => all.map((el) => el.textContent));

async function assertPage(page, sections) {
  assert.equal(await count(page, "main h1"), 1);
  for (const id of sections) assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
  const main = await text(page, "main");
  assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity|\[object|−0,0\b/u, "valore non formattato");
  assert.doesNotMatch(main, /snapshot|SHA-256|runtime|\bAPI\b|issue/iu, "termine tecnico nel testo");
  const layout = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    regions: [...document.querySelectorAll("main .table-scroll")].filter((el) => el.tabIndex !== 0 || el.getAttribute("role") !== "region").length,
  }));
  assert.ok(layout.overflow <= 0, `overflow orizzontale di ${layout.overflow}px`);
  assert.equal(layout.regions, 0, "tabella non raggiungibile da tastiera");
}

/** Drawn sizes over their numbers: the same ratio for every mark, within 2% or one pixel. */
function assertProportional(marks, scope) {
  assert.ok(marks.length > 1, `${scope}: grafico assente`);
  const top = marks.reduce((a, b) => (b.value > a.value ? b : a));
  assert.ok(top.size > 20, `${scope}: grafico non disegnato`);
  for (const { size, value } of marks) {
    const expected = (top.size * value) / top.value;
    assert.ok(Math.abs(size - expected) <= Math.max(1.1, expected * 0.02), `${scope}: ${value} disegnato ${size}px invece di ${expected}px`);
  }
}
const columns = (page, scope) => page.$$eval(`${scope} figure span:has(> small):has(> b)`, (all) => all.map((el) => ({ size: el.querySelector("b").getBoundingClientRect().height, label: el.querySelector("small").textContent })));
const bars = (page, scope) => page.$$eval(`${scope} li[data-riga]`, (all) => all.map((el) => ({ id: el.dataset.riga, size: el.querySelector("b").getBoundingClientRect().width, label: el.querySelector("strong").firstChild.textContent })));

async function openDetails(page, scope) {
  const summary = await page.$(`${scope} details.data-details:has(.table-scroll) > summary`);
  // Opened before React takes over, the element would no longer match the server markup.
  await page.waitForFunction((el) => Object.keys(el).some((key) => key.startsWith("__reactFiber")), {}, summary);
  await summary.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction((s) => document.querySelector(`${s} details.data-details:has(.table-scroll)`).open, {}, scope);
  return page.$$eval(`${scope} details.data-details:has(.table-scroll) tbody tr`, (rows) => rows.map((r) => [...r.cells].map((c) => c.textContent)));
}

export async function inspectParlamento(page) {
  await assertPage(page, ["anni", "camera", "senato", "quirinale", "stato", "metodo"]);
  const { chambers } = read("parliament-overview");
  const accounts = (id) => chambers.find((c) => c.id === id).statements.filter((s) => s.categories?.length).sort((a, b) => a.year - b.year);
  const total = (s) => s.values.effectivePayments ?? s.values.plannedExpenditure;
  const [camera, senato, quirinale] = ["camera", "senato", "quirinale"].map(accounts);
  const pensions = camera.at(-1).categories.find((c) => c.id === "pensions");
  assert.deepEqual(await strip(page), [...[camera, senato, quirinale].map((s) => amount(total(s.at(-1)) * 1e8)), `${one((100 * pensions.paid) / total(camera.at(-1)))}%`]);

  const all = [...camera, ...senato, ...quirinale];
  const drawn = await columns(page, "#anni");
  assert.deepEqual(drawn.map((c) => c.label), all.map((s) => one(total(s))));
  assertProportional(drawn.map((c, i) => ({ size: c.size, value: total(all[i]) })), "#anni");
  assert.match(await text(page, "#camera"), /non equivale ai soli vitalizi/u);

  const yearPickers = await page.$$eval('select[id^="parlamento-anno-"]', (fields) => fields.map((field) => {
    const css = getComputedStyle(field);
    return {
      rounded: parseFloat(css.borderRadius) > 0,
      inset: parseFloat(css.paddingRight) >= 36 && css.backgroundImage !== "none" && css.appearance === "none",
      fits: field.clientWidth >= field.scrollWidth && field.getBoundingClientRect().height >= 44,
    };
  }));
  assert.equal(yearPickers.length, 3);
  for (const picker of yearPickers) assert.deepEqual(picker, { rounded: true, inset: true, fits: true });

  // Another year, from the keyboard: total, items and details follow.
  const first = camera[0];
  // End does not select the last native option on macOS. Type the year instead.
  await page.focus("#parlamento-anno-camera");
  await page.keyboard.type(String(first.year));
  await page.waitForFunction((t) => document.querySelector("#camera [role=status]").textContent.includes(t), { timeout: 10_000 }, `Totale ${first.year}: ${amount(total(first) * 1e8)}`);
  const deputies = first.categories.find((c) => c.id === "deputies");
  const row = '#camera [data-voce="deputies"]';
  assert.ok((await text(page, row)).includes(amount(deputies.paid * 1e8)));
  await page.focus(`${row} summary`);
  await page.keyboard.press("Enter");
  await page.waitForFunction((s) => document.querySelector(`${s} details`).open, {}, row);
  for (const c of deputies.components) assert.ok((await text(page, row)).includes(amount(c.paid * 1e8)), c.label);
  assert.equal(await count(page, "#senato [data-voce]"), senato.at(-1).categories.length);
  assert.equal(await count(page, "#quirinale [data-voce]"), quirinale.at(-1).categories.length);
  assert.equal((await openDetails(page, "#camera > [data-voci]")).length, camera.at(-1).categories.length);
  assert.equal(await count(page, "#metodo li a"), sum(chambers.map((c) => c.statements.length)));
  assert.ok(await page.$('main .page-intro a[href="/parlamento/indennita"]'));
  await assertPage(page, []);
}

function territorial(level, mission) {
  const data = read("rgs-state-budget-territorial-2023");
  const { territories, missions } = data.dimensions;
  const out = new Map();
  for (const r of data.rows) {
    if (territories[r.territory].level !== level || (mission && !missions[r.mission].startsWith(mission))) continue;
    const t = out.get(r.territory) ?? { label: territories[r.territory].label, total: 0, person: 0 };
    t.total += r.values[0] * 1e6;
    t.person += r.values[2];
    out.set(r.territory, t);
  }
  return [...out.values()].sort((a, b) => b.person - a.person);
}

export async function inspectUniversita(page) {
  await assertPage(page, ["anni", "confronto", "regioni", "metodo"]);
  const shown = await strip(page);
  assert.deepEqual(shown, ["11,4 miliardi", "+44,1%", "4,3 miliardi", "+54,1%"]);
  assert.equal(await count(page, "#anni figure span:has(> b)"), 20);
  const rows = await openDetails(page, "#anni");
  assert.equal(rows.length, 10);
  assert.deepEqual(rows[0], ["2026", "11.432.211.698,00 €", "4.254.614.396,00 €"]);
  assert.deepEqual(rows.at(-1), ["2017", "7.936.106.705,00 €", "2.761.236.019,00 €"]);
  // Heights against the exact euros of the table, oldest first.
  const euros = [1, 2].flatMap((i) => rows.map((r) => Number(r[i].replace(/[^\d,]/gu, "").replace(",", "."))).reverse());
  assertProportional((await columns(page, "#anni")).map((c, i) => ({ size: c.size, value: euros[i] })), "#anni");
  assert.equal(await count(page, "#confronto li[data-scelta]"), 2);

  const regions = territorial("region", "023");
  const drawn = await bars(page, "#regioni");
  assert.deepEqual(drawn.map((b) => b.label), regions.map((r) => `${whole(r.person / 100)} €`));
  assertProportional(drawn.map((b, i) => ({ size: b.size, value: regions[i].person })), "#regioni");
  assert.equal((await openDetails(page, "#regioni")).length, 20);
  await assertPage(page, []);
}

export async function inspectSpesaTerritoriale(page) {
  await assertPage(page, ["regioni", "missioni", "tabella", "metodo"]);
  const [italy] = territorial("national");
  const regions = territorial("region");
  const person = (r) => `${whole(r.person / 100)} €`;
  assert.deepEqual(await strip(page), [billions(italy.total), person(italy), person(regions[0]), person(regions.at(-1))]);
  const drawn = await bars(page, "#regioni");
  assert.deepEqual(drawn.map((b) => b.label), regions.map(person));
  assertProportional(drawn.map((b, i) => ({ size: b.size, value: regions[i].person })), "#regioni");
  assert.equal(await count(page, "[data-aree] li"), 5);
  assert.equal((await openDetails(page, "#missioni")).length, read("rgs-state-budget-territorial-2023").dimensions.missions.length);

  // The filters: territory chosen in the form, then unit and page, all kept in the address.
  await page.select("#tabella select[name=territorio]", "MOLISE");
  await page.select("#tabella select[name=misura]", "per-inhabitant");
  await page.focus("#tabella form button[type=submit]");
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.keyboard.press("Enter")]);
  let url = new URL(page.url());
  assert.deepEqual([url.searchParams.get("territorio"), url.searchParams.get("misura"), url.hash], ["MOLISE", "per-inhabitant", "#tabella"]);
  assert.deepEqual(await page.$$eval("#tabella tbody th", (all) => [...new Set(all.map((el) => el.textContent))]), ["Molise"]);
  assert.match(await text(page, "#tabella tbody tr td:last-child"), /^\d[\d.]*,\d{2} €$/u);
  await page.focus('#tabella nav a[href*="misura=absolute"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /mln €/u.test(document.querySelector("#tabella tbody td:last-child").textContent), { timeout: 15_000 });
  assert.equal(new URL(page.url()).searchParams.get("territorio"), "MOLISE", "il territorio scelto resta");
  await page.focus("#tabella a[rel=next]");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.search.includes("offset=25") && /Importi da 26 a 50/u.test(document.querySelector("#tabella").textContent), { timeout: 15_000 });
  url = new URL(page.url());
  await page.goto(`${url.origin}/spese/territoriale?livello=region&territorio=ITALIA`, { waitUntil: "load" });
  assert.match(await text(page, "#tabella [role=alert]"), /non esiste nei dati/u);
  await assertPage(page, []);
}

export async function inspectGriglia(page) {
  await assertPage(page, ["quadrati", "persone", "regioni", "metodo"]);
  const { totals, populationBands } = read("istat-population-grid-2021.data");
  assert.deepEqual(await strip(page), [whole(totals.residentPopulation), whole(totals.cells), `${one((100 * totals.cellsWithZeroPopulation) / totals.cells)}%`, whole(populationBands.at(-1).cells)]);
  const squares = await page.$$eval("#quadrati [role=img] b", (all) => all.map((el) => Number(el.dataset.fascia)));
  assert.equal(squares.length, 100);
  assert.ok(Math.abs(squares.filter((f) => f === 0).length - (100 * totals.cellsWithZeroPopulation) / totals.cells) < 1);
  const rows = await openDetails(page, "#quadrati");
  assert.deepEqual(rows.map((r) => r[1]), populationBands.map((b) => whole(b.cells)));
  const people = await text(page, "#persone");
  for (const key of ["malePopulation", "femalePopulation", "populationAge65plus", "bornInItaly", "employed"]) assert.ok(people.includes(`${whole(totals[key])} persone`), key);
  const drawn = await bars(page, "#regioni");
  assert.equal(drawn.length, 20);
  assertProportional(drawn.filter((b) => Number(b.label) >= 100).map((b) => ({ size: b.size, value: Number(b.label) })), "#regioni");
  await assertPage(page, []);
}

export async function inspectFisco(page) {
  await assertPage(page, ["saldo", "confronto", "storia", "metodo"]);
  const { rows, defaultYear, referenceYears } = read("cpt-regional-fiscal");
  const latest = rows.filter((r) => r.year === defaultYear);
  const signed = (n, written) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${written}`;
  const [revenue, expenditure] = ["revenueCents", "expenditureCents"].map((k) => sum(latest.map((r) => r[k])));
  assert.deepEqual(await strip(page), [billions(revenue), billions(expenditure), signed(revenue - expenditure, billions(Math.abs(revenue - expenditure))), `${latest.filter((r) => r.balanceCents > 0).length} territori su ${latest.length}`]);

  const balances = () => page.$$eval("#saldo ol li", (all) => all.map((el) => ({ id: el.id, size: el.querySelector("b").getBoundingClientRect().width, label: el.querySelector("strong").textContent })));
  const check = async (key, write) => {
    const expected = [...latest].sort((a, b) => b[key] - a[key]);
    const drawn = await balances();
    assert.deepEqual(drawn.map(({ id, label }) => [id, label]), expected.map((r) => [`regione-${r.regionCode}`, signed(r[key], write(Math.abs(r[key])))]));
    assertProportional(drawn.map((d, i) => ({ size: d.size, value: Math.abs(expected[i][key]) })), "#saldo");
  };
  await check("balancePerCapitaCents", (n) => `${whole(n / 100)} €`);
  assert.equal(await count(page, "#storia ul > li [role=img]"), latest.length);
  assert.equal(await count(page, "#storia ul > li:first-child [role=img] > span"), referenceYears.length);
  assert.equal((await openDetails(page, "#confronto")).length, latest.length);

  await page.focus('#saldo a[href="/territori/fisco?misura=totale"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector('#saldo a[aria-current="page"]')?.textContent === "Totale" && /miliardi/u.test(document.querySelector("#saldo ol strong").textContent), { timeout: 15_000 });
  await check("balanceCents", billions);
  await assertPage(page, []);
}
