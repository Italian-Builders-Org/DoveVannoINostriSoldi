import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { collectorSource, pageTranslator, uncovered } from "../i18n/missing.mjs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PAGE = "/comuni/anagrafe";
await waitForServer(baseUrl, { readyPath: PAGE });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/comuni-anagrafe`;
mkdirSync(screenshots, { recursive: true });

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/comuni-anagrafe.json", import.meta.url), "utf8"));
const rows = (table) => table.rows.map((row) => Object.fromEntries(table.columns.map((column, index) => [column, row[index]])));
const comuni = rows(data.comuni);
const spending = rows(data.spese);
const year = data.latestYear;
const money = (value) => new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: 2, useGrouping: "always" }).format(value);
const flat = (text) => text.replace(/\s+/gu, " ");
const has = (text, needle, message) => assert.ok(flat(text).includes(flat(needle)), `${message}: atteso «${needle}» in «${flat(text).slice(0, 200)}»`);
const rowOf = (comune, item = year) => spending.find((entry) => entry.codiceIstat === comune.codiceIstat && entry.anno === item);
const over = (row, column) => (row[column] === null ? null : row[column] / row.abitanti);
const perResident = (comune, item = year) => over(rowOf(comune, item), "personale");
const totalPerResident = (comune) => over(rowOf(comune), "correnti");
const euro = (value) => new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" }).format(value);
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const bandMedian = (band) => median(comuni.filter((comune) => comune.fascia === band && comune.esito === "Confrontabile").map((comune) => perResident(comune)));

const EXAMPLES = { confrontabile: "c_e897", escluso: "c_f979", mancante: "c_l086" };
const collector = await collectorSource();
const placeNames = new Set(comuni.map((comune) => comune.comune));
const ENGLISH = [
  ["Panoramica", PAGE, ["Civil registry, civil status, elections", "Salaries per resident, 2025", "No salaries 2025"]],
  ["Comune", `${PAGE}/c_e897`, ["Median of similar", "Total spending per resident", "Similar in Lombardy"]],
  ["Escluso", `${PAGE}/c_f979`, ["Not comparable", "No salaries 2023", "Municipality profile"]],
  ["Mancante", `${PAGE}/c_l086`, ["Final accounts missing"]],
];
const byName = (name, region) => comuni.find((comune) => comune.comune === name && comune.regione === region);
const mantova = byName("Mantova", "Lombardia");
const nuoro = byName("Nuoro", "Sardegna");

const ownError = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const hydrated = (page, selector) => page.waitForFunction((s) => {
  const el = document.querySelector(s);
  return Boolean(el && Object.keys(el).some((key) => key.startsWith("__reactProps")));
}, {}, selector);
const text = (page, selector) => page.$eval(selector, (el) => el.innerText);

async function assertLayout(page, where) {
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll("main *")].filter((el) => {
      if (el.closest(".table-scroll") || el.closest("[class*=tableScroll]") || el.closest("[class*=sr-only]")) return false;
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && (box.right > innerWidth + 1 || box.left < -1);
    }).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}`).slice(0, 5),
    h1: document.querySelectorAll("h1").length,
    text: document.querySelector("main").innerText,
  }));
  assert.ok(state.overflow <= 1, `${where}: overflow orizzontale di ${state.overflow}px`);
  assert.deepEqual(state.escaping, [], `${where}: elementi fuori dallo schermo`);
  assert.equal(state.h1, 1, `${where}: un solo h1`);
  assert.doesNotMatch(state.text, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, `${where}: valore non formattato`);
}

try {
  for (const width of [390, 768, 1280]) {
    const scenario = (label, pathname, validate, extra = {}) =>
      runScenario(browser, { suite: "comuni-anagrafe", label: `${label} ${width}px`, pathname, width, expectedFailure: ownError, validate, ...extra });

    await scenario("Panoramica", PAGE, async (page) => {
      await assertLayout(page, `panoramica ${width}px`);
      const table = await text(page, "#simili");
      has(table, money(bandMedian("5.000–19.999 abitanti")), "mediana della fascia");
      assert.equal(await page.$$eval("#simili [role=img]", (els) => els.length), 8, "una distribuzione per fascia");
      const excluded = comuni.filter((comune) => comune.esito === "Senza stipendi 2025").length;
      has(await text(page, "#esclusi"), `Senza stipendi 2025 ${excluded}`, "motivi di esclusione");
      await page.screenshot({ path: `${screenshots}/panoramica-${width}.png`, fullPage: true });

      const input = "#cerca input[type=search]";
      await hydrated(page, input);
      await page.focus(input);
      await page.keyboard.type("Mantova");
      await page.waitForSelector("#cerca [role=option]");
      await page.keyboard.press("ArrowDown");
      await Promise.all([
        page.waitForFunction(() => location.pathname === "/comuni/anagrafe/c_e897"),
        page.keyboard.press("Enter"),
      ]);
      await page.waitForFunction(() => document.querySelector("main h1").textContent === "Mantova");
    });

    await scenario("Comune confrontabile", `${PAGE}/${EXAMPLES.confrontabile}`, async (page) => {
      await assertLayout(page, `Mantova ${width}px`);
      const stats = await text(page, "main dl");
      has(stats, money(perResident(mantova)), "per abitante");
      has(stats, money(bandMedian(mantova.fascia)), "mediana dei simili");
      has(stats, euro(rowOf(mantova).personale), "importo degli stipendi");
      has(stats, money(totalPerResident(mantova)), "spesa totale per abitante");
      assert.equal(await page.$("main [data-excluded]"), null, "Mantova è confrontabile");
      has(stats, new Intl.NumberFormat("it-IT", { style: "percent", maximumFractionDigits: 0, signDisplay: "exceptZero" }).format(perResident(mantova) / bandMedian(mantova.fascia) - 1), "differenza dalla mediana");
      has(await text(page, "#simili-title ~ [role=img] b"), "Mantova", "il Comune è segnato nella distribuzione");
      has(await text(page, "section[aria-labelledby=vicini-title]"), money(perResident(mantova)), "il Comune compare tra i simili");
      for (const item of data.years) {
        has(await text(page, `main [data-year="${item}"]`), money(perResident(mantova, item)), `serie ${item}`);
      }
      assert.equal((await page.$$eval("main [data-year] small", (els) => els.length)), data.voteYears.length, "anni di voto segnati");
      await page.screenshot({ path: `${screenshots}/comune-${width}.png`, fullPage: true });
    });

    await scenario("Comune non confrontabile", `${PAGE}/${EXAMPLES.escluso}`, async (page) => {
      await assertLayout(page, `Nuoro ${width}px`);
      has(await text(page, "main header"), "Non confrontabile", "stato");
      has(await text(page, "main header"), nuoro.esito, "motivo");
      assert.doesNotMatch(await text(page, "main dl"), /Differenza/u, "nessuna differenza per un Comune escluso");
      has(await text(page, "main dl"), perResident(nuoro) === null ? "n.d." : money(perResident(nuoro)), "il valore resta visibile");
      has(await text(page, "main dl"), money(totalPerResident(nuoro)), "la spesa totale resta visibile");
      await page.screenshot({ path: `${screenshots}/escluso-${width}.png`, fullPage: true });
    });

    await scenario("Scheda del Comune", `/comuni?ente=${EXAMPLES.confrontabile}`, async (page) => {
      await page.waitForSelector("#dossier-anagrafe dd");
      const panel = await text(page, "#dossier-anagrafe");
      has(panel, money(perResident(mantova)), "stipendi per abitante nel riquadro");
      has(panel, euro(rowOf(mantova).personale), "importo nel riquadro");
      has(panel, money(totalPerResident(mantova)), "spesa totale nel riquadro");
      await page.$eval("#dossier-anagrafe", (el) => el.scrollIntoView());
      await (await page.$("#dossier-anagrafe")).screenshot({ path: `${screenshots}/riquadro-${width}.png` });
    });

    await scenario("Rendiconto mancante", `${PAGE}/${EXAMPLES.mancante}`, async (page) => {
      await assertLayout(page, `mancante ${width}px`);
      has(await text(page, "main dl"), "n.d.", "nessuno zero inventato");
      has(await text(page, "main"), "Rendiconto mancante", "stato");
    });

    for (const [label, pathname, expected] of ENGLISH) {
      await scenario(`Inglese ${label}`, pathname, async (page) => {
        await hydrated(page, "[data-language-toggle] button");
        await page.evaluate(collector);
        const left = uncovered(await page.evaluate(() => window.sentences()), pageTranslator(pathname))
          .filter((key) => !placeNames.has(key.replace(/^<1\/>/u, "")));
        assert.deepEqual(left, [], "frasi senza traduzione");
        await page.goto(new URL(`${pathname}?lang=en`, baseUrl).href, { waitUntil: "load" });
        await page.waitForFunction(() => document.documentElement.lang === "en" && !document.documentElement.dataset.translating);
        await page.waitForFunction((needle) => document.querySelector("main").textContent.includes(needle), {}, expected[0]);
        const main = await page.$eval("main", (el) => el.textContent);
        for (const needle of expected) has(main, needle, "testo in inglese");
        assert.equal(await page.$('[role="note"][lang="en"]'), null, "nessun avviso di pagina solo in italiano");
        await assertLayout(page, `inglese ${label} ${width}px`);
        await page.screenshot({ path: `${screenshots}/en-${label.toLowerCase()}-${width}.png`, fullPage: true });
        await page.goto(new URL(`${pathname}?lang=it`, baseUrl).href, { waitUntil: "load" });
      });
    }

    await scenario("Confronta", `/comuni/confronta?ente=${EXAMPLES.confrontabile}&con=${EXAMPLES.escluso}`, async (page) => {
      const table = await page.$$eval("main table tbody tr", (els) => els.map((el) => el.innerText).find((row) => row.startsWith("Anagrafe")));
      has(table, "Non confrontabile", "il Comune escluso è segnato");
      await assertLayout(page, `confronta ${width}px`);
      await page.screenshot({ path: `${screenshots}/confronta-${width}.png`, fullPage: true });
    });
  }

  const missing = await fetch(new URL(`${PAGE}/c_zzzz`, baseUrl));
  assert.equal(missing.status, 404, "un codice ignoto deve dare 404");
} finally {
  await closeBrowser(browser);
}
