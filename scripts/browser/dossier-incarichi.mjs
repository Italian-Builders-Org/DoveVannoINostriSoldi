// Municipal receipts, public assignments, MEPs, INDIRE's PNRR contracts and sport: figures on the page equal to the
// committed snapshots, proportional charts, keyboard access and no horizontal overflow.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";
import { inspectIncarichiTerritori } from "./incarichi-territori.mjs";
import { inspectReceipts } from "./receipts.mjs";

export { inspectIncarichiTerritori };

const read = (name) => JSON.parse(readFileSync(new URL(`../../src/data/generated/${name}.json`, import.meta.url), "utf8"));
const format = (digits) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const [n0, n1, n2] = [format(0), format(1), format(2)].map((f) => (n) => f.format(n));
/** Euro amounts use a no-break space: compare them with a plain one. */
const clean = (value) => value.replace(/\s+/gu, " ").trim();
const text = async (page, selector) => clean(await page.$eval(selector, (el) => el.textContent));
const count = (page, selector) => page.$$eval(selector, (all) => all.length);
const strip = async (page) => (await page.$$eval("main .stat-strip dd", (all) => all.map((el) => el.textContent))).map(clean);

async function assertPage(page, sections) {
  // A streamed page holds a hidden second copy until React puts it in place; a real duplicate never goes away.
  await page.waitForFunction(() => document.querySelectorAll("main h1").length === 1, { timeout: 10_000 });
  for (const id of sections) assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
  assert.doesNotMatch(await page.$eval("main", (el) => el.innerText), /\bNaN\b|\bundefined\b|\bnull\b|Infinity|\[object/u, "valore non formattato");
  const layout = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    regions: [...document.querySelectorAll("main .table-scroll")].filter((el) => el.tabIndex !== 0 || el.getAttribute("role") !== "region").length,
  }));
  assert.ok(layout.overflow <= 0, `overflow orizzontale di ${layout.overflow}px`);
  assert.equal(layout.regions, 0, "tabella non raggiungibile da tastiera");
}

/** Drawn heights follow the values, not only the inline style: a label that squeezes a column would be caught here. */
async function assertColumns(page, scope, values) {
  const heights = await page.$$eval(`${scope} span > b`, (all) => all.map((el) => el.getBoundingClientRect().height));
  assert.equal(heights.length, values.length, `${scope}: colonne`);
  const top = values.indexOf(Math.max(...values));
  values.forEach((value, i) => assert.ok(Math.abs(heights[i] - (heights[top] * value) / values[top]) < 1.5, `${scope}: colonna ${i + 1} non proporzionale`));
}

/** Opens a <details> from the keyboard and returns the cells of its table. */
async function openTable(page, section) {
  // Opening before React takes over changes the markup under its feet and logs a hydration mismatch.
  await page.waitForFunction((id) => Object.keys(document.querySelector(`#${id} details > summary`) ?? {}).some((key) => key.startsWith("__reactFiber")), {}, section);
  await page.focus(`#${section} details > summary`);
  await page.keyboard.press("Enter");
  await page.waitForFunction((id) => document.querySelector(`#${id} details`).open, {}, section);
  const rows = await page.$$eval(`#${section} details tbody tr`, (all) => all.map((row) => [...row.cells].map((cell) => cell.textContent)));
  return rows.map((row) => row.map(clean));
}

export async function inspectEntrate(page) {
  await assertPage(page, ["voci", "tempo", "regioni", "comuni-incassi", "metodo"]);
  const data = read("siope-municipal-receipts-2026");
  const figures = await strip(page);
  assert.equal(figures[0], `${n1(data.totalCollected / 1e9)} miliardi`);
  assert.equal(figures[1], `${n2(data.nationalPerCapita)} €`);
  assert.equal(figures[3], n0(data.coverage.withMovements));
  await assertColumns(page, '#tempo [role="img"]:nth-of-type(1)', data.monthly.map((m) => m.flow));
  await assertColumns(page, '#tempo [role="img"]:nth-of-type(2)', [2024, 2025, 2026].map((year) => read(`siope-municipal-receipts-${year}`).totalCollected));
  assert.equal(await count(page, "#regioni ol li"), data.regions.length);
  const rows = await openTable(page, "voci");
  for (const title of data.titles) assert.ok(rows.some((row) => row[0] === title.label && row[1] === `${n2(title.value)} €`), `voce ${title.code}`);
  await inspectReceipts(page);
}

export async function inspectIncarichi(page) {
  await assertPage(page, ["esterni", "dipendenti", "chi", "regioni", "approfondire", "metodo"]);
  const data = read("consulenti-overview");
  const [external, employee] = [data.externalAppointments, data.employeeAppointments];
  const [e, d] = [external.at(-2), employee.at(-2)];
  assert.deepEqual(await strip(page), [n0(e.assignments), `${n0(e.paidCents / 1e8)} milioni`, n0(d.assignments), `${n0(d.paidCents / 1e8)} milioni`]);
  for (const [id, series] of [["esterni", external], ["dipendenti", employee]]) {
    await assertColumns(page, `#${id} figure:nth-of-type(1)`, series.map((r) => r.assignments));
    await assertColumns(page, `#${id} figure:nth-of-type(2)`, series.map((r) => r.paidCents));
    assert.equal(await count(page, `#${id} [data-parziale]`), 2, "anno parziale non distinto");
    const rows = await openTable(page, id);
    assert.equal(rows.length, series.length);
    for (const r of series) assert.ok(rows.some((row) => row[0].startsWith(String(r.year)) && row[1] === n0(r.assignments) && row[3] === `${n2(r.paidCents / 100)} €`), `${id} ${r.year}`);
  }
  assert.equal(await count(page, "#regioni ol li"), 20);
  await page.focus('#regioni a[href="/incarichi/territori"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.pathname === "/incarichi/territori");
}

export async function inspectEurodeputati(page) {
  await assertPage(page, ["gruppi", "persone", "metodo"]);
  const data = read("politici-eurodeputati-it");
  assert.deepEqual((await strip(page)).slice(0, 2), [String(data.meps.length), String(data.groups.length)]);
  const bars = await page.$$eval("#gruppi ol li", (all) => Object.fromEntries(all.map((el) => [el.dataset.riga, el.querySelector("strong").textContent])));
  assert.deepEqual(bars, Object.fromEntries(data.groups.map((g) => [g.code, String(g.memberCount)])));
  const links = await page.$$eval("#persone ul a", (all) => all.map((a) => a.href));
  assert.deepEqual(links.sort(), data.meps.map((m) => m.officialPage).sort());
  assert.equal((await openTable(page, "persone")).length, data.meps.length);
}

export async function inspectPnrrIncarichi(page) {
  await assertPage(page, ["progetti", "compensi", "elenco", "metodo"]);
  const data = read("indire-pnrr-assignments");
  const total = data.totals.contractCompensationCents;
  const figures = await strip(page);
  assert.equal(figures[0], `${n1(total / 1e8)} milioni`);
  assert.equal(figures[1], n0(data.assignments.length));
  assert.equal(figures[2], `${n2(Math.round(total / data.assignments.length) / 100)} €`);
  assert.equal(await count(page, "[data-progetto]"), data.programs.length);
  assert.equal(await count(page, "#compensi ol li"), data.tiers.length);
  const rows = await openTable(page, "elenco");
  assert.equal(rows.length, data.assignments.length);
  for (const a of data.assignments) assert.ok(rows.some((row) => row[0] === `${a.firstName} ${a.lastName}` && row[4] === `${n2(a.compensation.valueCents / 100)} €`), a.id);
  await assertPage(page, []);
}

export async function inspectSport(page) {
  await assertPage(page, ["stanziamenti", "destinatari", "chigi", "societa", "metodo"]);
  const law = read("openbdap-budget-law-missions").series.allocations.filter((r) => r.mission === "Giovani e sport").sort((a, b) => a.year - b.year);
  await assertColumns(page, "#stanziamenti", law.map((r) => r.amountEur));
  const chigi = read("palazzo-chigi");
  const mission = chigi.missioni.find((m) => m.id === 30);
  await assertColumns(page, "#chigi", mission.pagato.filter((v) => v !== null));
  assert.ok((await text(page, "#chigi")).includes(`${n0(mission.pagato.at(-1) / 1e8)} milioni`));
  assert.equal(await count(page, "[data-capitolo]"), 8);
  const rows = await openTable(page, "destinatari");
  const euros = (cell) => (/^\d/u.test(cell) ? Math.round(100 * Number(cell.replace(" €", "").replaceAll(".", "").replace(",", "."))) : 0);
  const totals = await page.$$eval("#destinatari tfoot td", (all) => all.map((el) => el.textContent));
  for (const column of [1, 2]) assert.equal(rows.reduce((sum, row) => sum + euros(row[column]), 0), euros(clean(totals[column - 1])), `totale colonna ${column}`);
  await assertPage(page, []);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await waitForServer(defaultBaseUrl());
  const browser = await launchBrowser();
  try {
    for (const width of [320, 390, 768, 1280]) {
      for (const [label, pathname, validate] of [
        ["Incassi comunali", "/entrate", inspectEntrate], ["Incarichi", "/incarichi", inspectIncarichi],
        ["Incarichi per territorio", "/incarichi/territori", inspectIncarichiTerritori], ["Eurodeputati", "/politici/europa", inspectEurodeputati],
        ["Incarichi PNRR", "/pnrr/incarichi", inspectPnrrIncarichi], ["Sport", "/spese/sport", inspectSport],
      ]) {
        await runScenario(browser, { label: `${label} ${width}px`, pathname, width, validate, suite: "dossier-incarichi" });
        console.log(`PASS ${label} ${width}px`);
      }
    }
  } finally {
    await closeBrowser(browser);
  }
}
