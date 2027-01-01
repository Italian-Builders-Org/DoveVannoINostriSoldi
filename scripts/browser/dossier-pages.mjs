// The data dossiers: /spese/sanita, /palazzo-chigi, the five pages on one function of public spending, GDP, ministry consultancies and civil disability: published figures equal to the committed
// snapshots, keyboard and pointer controls, searches with no result, no horizontal overflow.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { assertSsnHistoryStoricoContent, waitForSsnHistoryStoricoPage } from "./ssn-storico-ready.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(`../../src/data/generated/${name}.json`, import.meta.url), "utf8"));
const format = (digits) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const one = (cents) => `${format(1).format(cents / 1e11)} miliardi`;
const text = (page, selector) => page.$eval(selector, (el) => el.innerText);
const count = (page, selector) => page.$$eval(selector, (all) => all.length);

async function type(page, selector, value) {
  await page.focus(selector);
  await page.keyboard.down("Control");
  await page.keyboard.press("KeyA");
  await page.keyboard.up("Control");
  await page.keyboard.press("Backspace");
  if (value) await page.keyboard.type(value);
}
const waitText = (page, selector, pattern) => page.waitForFunction((s, p) => new RegExp(p, "u").test(document.querySelector(s)?.textContent ?? ""), { timeout: 15_000 }, selector, pattern);

async function press(page, scope, label) {
  const handle = await page.evaluateHandle((s, l) => [...document.querySelectorAll(`${s} button`)].find((b) => b.textContent.trim() === l), scope, label);
  assert.ok(handle.asElement(), `pulsante assente: ${label}`);
  await handle.asElement().focus();
  await page.keyboard.press("Enter");
}

async function assertPage(page, sections) {
  assert.equal(await count(page, "main h1"), 1);
  for (const id of sections) assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
  assert.doesNotMatch(await text(page, "main"), /\bNaN\b|\bundefined\b|\bnull\b|Infinity|\[object|−0,0\b/u, "valore non formattato");
  const layout = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    regions: [...document.querySelectorAll("main .table-scroll")].filter((el) => el.tabIndex !== 0 || el.getAttribute("role") !== "region").length,
  }));
  assert.ok(layout.overflow <= 0, `overflow orizzontale di ${layout.overflow}px`);
  assert.equal(layout.regions, 0, "tabella non raggiungibile da tastiera");
}

/** Labelled columns: a chart too short for its labels squeezes the tallest ones, and the drawing stops matching the numbers. */
async function assertColumns(page, scope) {
  const ratios = await page.$$eval(`${scope} span:has(> small):has(> b)`, (all) => all.map((el) => el.querySelector("b").getBoundingClientRect().height / Number(el.querySelector("small").textContent.replaceAll(".", "").replace(",", "."))));
  assert.ok(ratios.length > 1, `${scope}: colonne assenti`);
  assert.ok(Math.max(...ratios) / Math.min(...ratios) < 1.02, `${scope}: colonne non proporzionali ai numeri`);
}

export async function inspectSanita(page) {
  await page.focus('main a[href="/spese/sanita"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.pathname === "/spese/sanita");
  await page.waitForSelector("[data-anni-sanita]");
  const data = read("sanita");
  const last = data.anni.length - 1;
  await assertPage(page, ["anni", "regioni", "disavanzi", "cittadini", "attese", "ospedali", "personale", "farmaci", "dipendenze", "europa", "enti", "metodo"]);
  const strip = await page.$$eval("main .stat-strip dd", (all) => all.map((el) => el.textContent));
  assert.equal(strip[0], one(data.nazionale.spesa[last]));
  assert.equal(strip[1], `${format(2).format((100 * data.nazionale.spesa[last]) / data.nazionale.pil[last])}%`);
  assert.equal(strip[2], `−${one(-data.italia.risultato[last])}`);

  // Choosing a year from the keyboard shows that year's public spending.
  const years = await page.$$("[data-anni-sanita] button[aria-pressed]");
  await years[4].focus();
  await page.keyboard.press("Enter");
  await waitText(page, "[data-anni-sanita] dl", one(data.nazionale.spesa[4]));

  assert.equal(await count(page, "[data-territorio]"), 21);
  await press(page, "[data-territori]", "Avanzo o perdita");
  await page.$eval('[data-territorio="042"]', (el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.click('[data-territorio="042"]');
  await waitText(page, "[data-scheda]", "Trento");
  assert.equal(await count(page, "[data-disavanzi] tbody tr"), 21);
  await press(page, "[data-europa]", "Per abitante");
  assert.ok((await count(page, "[data-europa] li[data-paese]")) >= 27);
  await page.focus("#posti-letto summary");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#posti-letto").open);
  assert.match(await text(page, "#posti-letto"), /212\.768/u);

  // Hospital outcomes and addiction services: Italy's figure, 21 territories, and a hospital's own rate.
  const services = read("sanita-servizi");
  const hip = services.indicatori[0];
  await waitText(page, "[data-esiti] li", `${format(1).format(hip.italia.at(-1))}%`);
  assert.equal(await count(page, '[data-esito="femore"] li'), 22);
  assert.equal(await count(page, "#dipendenze ol[aria-label] li"), 22);
  assert.ok((await text(page, "[data-seguiti]")).includes(format(0).format(services.dipendenze.totale.at(-1))));
  assert.equal(await count(page, "[data-ospedale]"), 0, "nessun ospedale prima della ricerca");
  const hospital = services.ospedali.find((o) => o.nome.includes("Niguarda"));
  await type(page, "[data-cerca-ospedali] input", "niguarda");
  await page.waitForSelector(`[data-ospedale="${hospital.id}"]`, { timeout: 15_000 });
  assert.ok((await text(page, `[data-ospedale="${hospital.id}"]`)).includes(`${format(1).format(hospital.v[0][1])}%`));
  await type(page, "[data-cerca-ospedali] input", "zzzz");
  await waitText(page, "[data-cerca-ospedali] [role=status]", "Nessun ospedale");

  const search = "[data-cerca-enti] input";
  await type(page, search, "cardarelli");
  await page.waitForFunction(() => document.querySelectorAll("[data-cerca-enti] [data-ente]").length === 1, { timeout: 15_000 });
  await type(page, search, "zzzz");
  await page.waitForFunction(() => document.querySelectorAll("[data-cerca-enti] [data-ente]").length === 0);
  await assertPage(page, []);

  await page.focus('main a[href="/spese/sanita/storico"]');
  await Promise.all([waitForSsnHistoryStoricoPage(page), page.keyboard.press("Enter")]);
  await assertSsnHistoryStoricoContent(page);
  assert.equal(await count(page, "[data-storico] [data-voce]"), 4);
  await assertPage(page, ["voci", "tabella", "fonti"]);
}

export async function inspectPalazzoChigi(page) {
  const data = read("palazzo-chigi");
  const total = data.totali.at(-1);
  await assertPage(page, ["flusso", "anni", "voci", "fermi", "palazzo", "incarichi", "previsione", "metodo"]);
  assert.ok((await text(page, "main")).includes(one(total.definitivo)), "disponibili diversi dal file");

  const first = await page.$("[data-esplora] button[aria-pressed]");
  await first.focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector(`[data-anno="${data.anni[0]}"]`);
  await press(page, "[data-esplora]", "Obiettivo");
  await page.waitForSelector("[data-riquadro]");
  await page.focus("[data-riquadro]");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelectorAll("[data-dettaglio] ol li").length > 0, { timeout: 15_000 });

  const search = "[data-cerca-voci] input";
  await type(page, search, "affitti");
  await waitText(page, "[data-cerca-voci] [role=status]", "^\\d+ voc[ei]");
  assert.ok((await count(page, "[data-cerca-voci] [data-voce]")) > 0);
  await type(page, search, "zzzz");
  await waitText(page, "[data-cerca-voci] [role=status]", "Nessuna voce trovata");
  await assertPage(page, []);
}

export const FUNZIONI = [
  { path: "/spese/servizi-generali", code: "GF01", item: "GF0107" },
  { path: "/spese/difesa", code: "GF02", item: "GF0201" },
  { path: "/spese/sicurezza", code: "GF03", item: "GF0301" },
  { path: "/spese/ambiente", code: "GF05", item: "GF0501" },
  { path: "/spese/cultura", code: "GF08", item: "GF0802" },
];

/** Follow the link of the 2014 overview: the year must survive, and choosing another one must move every figure. */
export async function inspectFunzione(page, { path, code, item }) {
  const link = `main a[href="${path}?anno=2014"]`;
  await page.waitForSelector(link);
  await page.focus(link);
  await page.keyboard.press("Enter");
  await page.waitForFunction((p) => location.pathname === p, {}, path);
  const data = read("eurostat-cofog-2014-2024.data");
  const value = (rows, fn, year) => rows.find((r) => r.function === fn && r.year === year && (r.geo ?? "IT") === "IT");
  const check = async (year) => {
    const total = value(data.observations, code, year);
    await waitText(page, "[data-funzione] dl", `Spesa nel ${year}`);
    assert.ok((await text(page, "[data-funzione] dl")).includes(one(total.amountCents)), `${path}: totale ${year}`);
    assert.ok((await text(page, `[data-voce="${item}"]`)).includes(one(value(data.details[code].observations, item, year).amountCents)), `${path}: voce ${item} ${year}`);
    const europe = data.observations.find((r) => r.function === code && r.year === year && r.geo === "EU27_2020");
    assert.ok((await text(page, "[data-confronto]")).includes(`${format(1).format(total.shareOfGdpHundredths / 100)}% del PIL. La media dell'Unione europea è il ${format(1).format(europe.shareOfGdpHundredths / 100)}%`), `${path}: confronto ${year}`);
    assert.equal(await count(page, "[data-paese]"), 28);
  };
  await check(2014);
  const years = await page.$$("[data-funzione] button[aria-pressed]");
  assert.equal(years.length, 11);
  await years[7].focus();
  await page.keyboard.press("Enter");
  await check(2021);
  assert.equal(new URL(page.url()).searchParams.get("anno"), "2021");
  await assertPage(page, ["anni", "voci", "europa", "bilancio", "metodo"]);
  for (const summary of await page.$$("main .data-details > summary")) {
    await summary.focus();
    await page.keyboard.press("Enter");
  }
  await assertPage(page, []);

  // An address with a year outside the series shows the latest one.
  await page.goto(new URL(`${path}?anno=1999`, page.url()).href, { waitUntil: "networkidle0" });
  await check(2024);
}

/** GDP: the growth of the last year and quarter come from the file, and every chart keeps its own drop below zero. */
export async function inspectPil(page) {
  const data = read("eurostat-gdp-2015-2026.data");
  const signed = (tenths) => `${tenths > 0 ? "+" : tenths < 0 ? "−" : ""}${format(1).format(Math.abs(tenths) / 10)}%`;
  assert.equal(await text(page, "[data-testid=gdp-yoy]"), signed(data.quarterlyObservations.at(-1).yoyGrowthTenths));
  const strip = await text(page, "main .stat-strip");
  assert.ok(strip.includes(signed(data.annualObservations.at(-1).yoyGrowthTenths)));
  assert.ok(strip.includes(`${format(1).format(data.annualObservations.at(-1).nominalMillionEuroTenths / 1e4)} miliardi`));
  assert.equal(await count(page, "#crescita [data-segno=meno]"), data.annualObservations.filter((r) => r.yoyGrowthTenths < 0).length);
  assert.equal(await count(page, "[data-paese]"), data.geographies.length);
  await page.focus("main .data-details > summary");
  await page.keyboard.press("Enter");
  assert.equal(await count(page, "main .data-details[open] tbody tr"), data.annualObservations.length);
  await assertColumns(page, "#valore");
  await assertPage(page, ["valore", "crescita", "trimestri", "composizione", "europa", "metodo"]);
}

/** Ministries: totals from the file, then search, filter and one item opened from the keyboard. */
export async function inspectConsulenze(page) {
  const { rows } = read("rgs-consulting-payments-2024-2025");
  const total = (year, of = rows) => of.filter((r) => r.year === year).reduce((s, r) => s + r.paidCashCents, 0);
  assert.ok((await text(page, "main .stat-strip")).includes(format(1).format(total(2025) / 1e8)));
  assert.equal(await count(page, "[data-ministero]"), new Set(rows.map((r) => r.administration)).size);
  const first = await page.$("[data-voce] button");
  await first.focus();
  await page.keyboard.press("Enter");
  const top = rows.filter((r) => r.year === 2025).sort((a, b) => b.paidCashCents - a.paidCashCents)[0];
  await waitText(page, "[data-voce]", `2025: ${format(2).format(top.paidCashCents / 100).replace(".", "\\.")}`);
  await type(page, "[data-cerca-voci] input", "traffico stradale");
  await waitText(page, "[data-cerca-voci] [role=status]", "^\\d+ voc[ei]");
  await type(page, "[data-cerca-voci] input", "zzzz");
  await waitText(page, "[data-cerca-voci] [role=status]", "Nessuna voce trovata");
  await assertPage(page, ["ministeri", "voci", "metodo"]);
}

/** Civil disability: the provisional year is drawn but never compared. */
export async function inspectInvalidita(page) {
  const data = read("inps-civil-invalidity");
  const { nationalTotals, regions, years, provisionalYears } = data.regionalNewPensions;
  const last = years.indexOf(provisionalYears[0]) - 1;
  const strip = await text(page, "main .stat-strip");
  assert.ok(strip.includes(`${format(1).format(data.spending.series.at(-1).amountCents / 1e11)} miliardi`));
  assert.ok(strip.toLowerCase().includes(`nuove pensioni nel ${years[last]}`) && strip.includes(format(0).format(nationalTotals[last])));
  assert.equal(await count(page, "[data-parziale]"), provisionalYears.length);
  assert.equal(await count(page, "[data-regione]"), regions.length);
  await page.focus("main .data-details > summary");
  await page.keyboard.press("Enter");
  assert.ok((await text(page, "main .data-details[open] tfoot")).includes(format(0).format(nationalTotals.at(-1))));
  await assertColumns(page, "#spesa");
  await assertColumns(page, "#nuove");
  await assertPage(page, ["spesa", "prestazioni", "nuove", "regioni", "metodo"]);
}
