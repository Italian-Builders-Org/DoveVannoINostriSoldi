// /appalti/senza-gara end to end at 390 and 1280 px.
// Figures are recomputed here from the payload, not from the page's own libraries.
// Needs src/data/generated/appalti-senza-gara.json (written by scripts/etl/anac_senza_gara_territori.py).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const STUDY = "/appalti/senza-gara";
await waitForServer(baseUrl, { readyPath: STUDY });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/appalti-senza-gara`;
mkdirSync(screenshots, { recursive: true });

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/appalti-senza-gara.json", import.meta.url), "utf8"));
const it = (value, digits = 0) => value.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const flat = (text) => text.replace(/\s+/gu, " ");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 200)}»`);
const add = (blocks) => Object.fromEntries(data.families.map((f) => [f, blocks.reduce((sum, block) => sum + block[f][0], 0)]));
const share = (sums) => ((sums.diretto + sums.negoziata) / Object.values(sums).reduce((a, b) => a + b, 0)) * 100;
const ownError = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const simulatedError = (failure) => ownError(failure) || /503|elenco/u.test(failure);
const hydrated = (page, selector) => page.waitForFunction((s) => {
  const el = document.querySelector(s);
  return Boolean(el && Object.keys(el).some((key) => key.startsWith("__reactProps")));
}, {}, selector);
async function type(page, selector, text) {
  for (let i = 0; i < 5 && (await page.$eval(selector, (input) => input.value)); i += 1) {
    await page.$eval(selector, (input) => { input.focus(); input.select(); });
    await page.keyboard.press("Backspace");
  }
  await page.focus(selector);
  if (text) await page.keyboard.type(text);
}
async function assertLayout(page, where) {
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll("main *")].filter((el) => {
      if (el.closest(".table-scroll") || el.closest(".sr-only")) return false;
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
  for (const width of [390, 1280]) {
    await runScenario(browser, {
      suite: "appalti-senza-gara", label: `Appalti senza gara ${width}px`, pathname: STUDY, width, expectedFailure: simulatedError,
      async validate(page) {
        await assertLayout(page, `studio ${width}px`);
        const text = (selector) => page.$eval(selector, (el) => el.innerText);
        const last = add([data.national.at(-1)]);
        has(await text("h1"), `${it(share(last))} appalti su 100`, "quota nel titolo");
        for (const year of data.national) {
          has(await page.$eval(`[data-share-row="n-${year.year}"]`, (el) => el.textContent), `${it(share(add([year])), 1)}%`, `anno ${year.year}`);
        }
        const recent = data.recentYears.map((year) => data.years.indexOf(year));
        for (const region of data.byRegion) {
          has(await text(`[data-territory="${region.code}"]`), `${it(share(add(recent.map((i) => region.years[i]))), 1)}%`, region.name);
        }
        for (const kind of data.reasons.classes) {
          const n = data.cases.rows.filter((row) => row[5] === kind.id).length;
          has(await text(`[data-class="${kind.id}"]`), it(n), kind.name);
        }
        // The limits of the figures are on the page: contracts of 100 million or more, and cases without a winner.
        const large = data.national.at(-1).oltre100Milioni;
        const senza = (blocks) => (blocks.reduce((sum, b) => sum + b.diretto[1] + b.negoziata[1], 0)
          / blocks.reduce((sum, b) => sum + ["diretto", "negoziata", "ristretta", "aperta", "altra"].reduce((n, f) => n + b[f][1], 0), 0)) * 100;
        for (const blocks of [[data.national.at(-1), large], [data.national.at(-1), { ...large, diretto: [0, 0] }]]) has(await text("#anni"), `${it(senza(blocks), 1)}%`, "quota con gli importi grandi");
        has(await text("#motivi"), it(data.withoutWinner.reduce((sum, n) => sum + n, 0)), "casi senza vincitore");
        // The provinces open from the keyboard.
        await page.focus("#regioni summary");
        await page.keyboard.press("Enter");
        assert.equal((await page.$$("#regioni details[open] tbody tr")).length, data.byProvince.length);

        // The full list is downloaded at the first search, and a failure can be retried.
        let requests = 0;
        let fail = true;
        await page.setRequestInterception(true);
        page.on("request", (request) => {
          if (request.isInterceptResolutionHandled()) return;
          if (!request.url().endsWith(`${STUDY}/elenco`)) return void request.continue();
          requests += 1;
          if (fail) request.respond({ status: 503, contentType: "application/json", body: "{}" });
          else request.continue();
        });
        const input = "#cerca input[type=search]";
        await hydrated(page, input);
        assert.equal(requests, 0, "l'elenco completo non va chiesto senza un'azione");
        await page.focus(input);
        await page.waitForFunction(() => document.querySelector("#cerca [role=status]").textContent.includes("Riprova"));
        // Asking for the next page while the list is missing must not number the first rows as page 2.
        const pager = () => page.$eval("#cerca nav span", (el) => el.textContent);
        const tries = requests;
        await page.$$eval("#cerca nav button", (buttons) => buttons[1].click());
        await page.waitForFunction(() => document.querySelector("#cerca [role=status]").textContent.includes("Riprova"));
        assert.equal(requests, tries + 1, "la pagina successiva deve riprovare lo scaricamento");
        assert.match(await pager(), /^1 di /u, "pagina indicata senza l'elenco completo");
        fail = false;
        await page.$$eval("#cerca [role=status] button", (buttons) => buttons[0].click());
        const complete = () => page.waitForFunction((n) => document.querySelector("#cerca [role=status]").textContent.startsWith(n), {}, it(data.stations.rows.length));
        await complete();
        const downloads = requests;

        const milano = data.stations.rows.find((row) => row[0] === "COMUNE DI MILANO");
        await type(page, input, "comune di milano");
        await page.waitForFunction(() => document.querySelector("#cerca tbody th")?.textContent.startsWith("COMUNE DI MILANO"));
        const row = await text("#cerca tbody tr");
        for (const value of [it(milano[3]), `${it((milano[3] / milano[5]) * 100, 1)}%`, it(milano[5]), it(milano[7])]) has(row, value, "Comune di Milano");
        await type(page, input, "zzzz");
        await page.waitForFunction(() => document.querySelector("#cerca").innerText.includes("Nessun ente"));
        await type(page, input, "");
        await complete();

        // Sorted from the keyboard by cases above threshold, most first.
        await page.focus("#cerca thead th:nth-child(7) button");
        await page.keyboard.press("Enter");
        const most = Math.max(...data.stations.rows.map((station) => station[7]));
        await page.waitForFunction((value) => document.querySelector("#cerca tbody td:nth-child(7)")?.textContent === value, {}, it(most));
        // Lowest share first: bodies with too few contracts never come before a real share.
        await page.focus("#cerca thead th:nth-child(3) button");
        await page.keyboard.press("Enter");
        await page.keyboard.press("Space");
        await page.waitForFunction(() => document.querySelector("#cerca thead th:nth-child(3)").getAttribute("aria-sort") === "ascending"
          && document.querySelector("#cerca tbody td:nth-child(3)").textContent === "0,0%");
        assert.equal(requests, downloads, "ricerche e ordinamenti non devono scaricare di nuovo l'elenco");

        // The CSV holds every case.
        assert.ok(await page.$(`#motivi a[href="${STUDY}/casi"][download]`), "manca il link al CSV");
        const csv = await (await fetch(new URL(`${STUDY}/casi`, baseUrl))).text();
        assert.equal(csv.trim().split("\n").length, data.cases.rows.length + 1);
        await assertLayout(page, `elenco ${width}px`);
        await page.screenshot({ path: `${screenshots}/studio-${width}.png`, fullPage: true });
      },
    });
    await runScenario(browser, {
      suite: "appalti-senza-gara", label: `Ultime novità in home ${width}px`, pathname: "/", width, expectedFailure: ownError,
      async validate(page) {
        const links = await page.$$eval("[data-home-updates] a", (els) => els.map((el) => el.getAttribute("href")));
        assert.equal(links.length, 3, "tre novità");
        assert.ok(links.includes(STUDY), "manca lo studio tra le novità");
        await page.$eval("[data-home-updates]", (el) => el.scrollIntoView());
        await page.waitForFunction(() => [...document.querySelectorAll("[data-home-updates] img")].every((img) => img.complete && img.naturalWidth > 0));
        const box = await page.$("[data-home-updates]");
        await box.screenshot({ path: `${screenshots}/novita-${width}.png` });
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
