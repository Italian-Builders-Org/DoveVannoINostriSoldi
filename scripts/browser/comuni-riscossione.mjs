// /comuni/riscossione and /simulatori/come-si-potevano-spendere end to end at 390 and 1280 px.
// Figures are recomputed here from the rows of the payload, not from the page's own libraries.
// Needs the two payloads in src/data/generated (written by their ETL, see docs/SIMULATORI.md and the source spec).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const STUDY = "/comuni/riscossione";
const SIMULATOR = "/simulatori/come-si-potevano-spendere";
await waitForServer(baseUrl, { readyPath: STUDY });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/comuni-riscossione`;
mkdirSync(screenshots, { recursive: true });

const read = (name) => JSON.parse(readFileSync(new URL(`../../src/data/generated/${name}.json`, import.meta.url), "utf8"));
const data = read("comuni-riscossione");
const catalogue = read("simulatori-spesa-alternativa");
const rows = data.comuni.rows;
const last = data.years.length - 1;
const it = (value, digits) => value.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const flat = (text) => text.replace(/\s+/gu, " ");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 160)}»`);

/** Assessed and collected of one Comune or many, summing the voices present in the latest year. */
function sums(list, voices = [6, 7, 8]) {
  let assessed = 0;
  let collected = 0;
  for (const row of list) for (const voice of voices) {
    const cell = row[voice][last];
    if (cell) { assessed += cell[0]; collected += cell[1]; }
  }
  return { assessed, collected, rate: (collected / assessed) * 100 };
}

const ownError = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const simulatedError = (failure) => ownError(failure) || /503|elenco/u.test(failure);
const hydrated = (page, selector) => page.waitForFunction((s) => {
  const el = document.querySelector(s);
  return Boolean(el && Object.keys(el).some((key) => key.startsWith("__reactProps")));
}, {}, selector);
async function type(page, selector, text) {
  // A render between the selection and the key can drop the selection: repeat until the field is empty.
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
      if (el.closest(".table-scroll") || el.closest("[class*=examples]")) return false;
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
      suite: "comuni-riscossione", label: `Riscossione ${width}px`, pathname: STUDY, width, expectedFailure: simulatedError,
      async validate(page) {
        await assertLayout(page, `studio ${width}px`);
        const all = sums(rows);
        const text = (selector) => page.$eval(selector, (el) => el.innerText);
        has(await text("h1"), `incassano ${it(all.rate, 0)} entro`, "quota nel titolo");
        has(await text("main > dl"), `${it((all.assessed - all.collected) / 1e9, 1)} miliardi`, "non incassato");
        for (const [voice, column] of [["imu", 6], ["tari", 7], ["multe", 8]]) {
          has(await text(`[data-voce="${voice}"]`), `${it(sums(rows, [column]).rate, 0)}%`, voice);
        }
        // Every region, total column included: the first draft of this page showed n.d. there.
        for (const { code } of data.byRegion) {
          has(await text(`[data-region-row="${code}"]`), `${it(sums(rows.filter((row) => row[2] === code)).rate, 1)}%`, `Regione ${code}`);
        }
        const napoli = rows.find((row) => row[1] === "Napoli");
        has(await text(`[data-city="${napoli[0]}"]`), `${it(sums([napoli]).rate, 1)}%`, "Napoli");

        // The full list is not in the page: it is downloaded at the first search, and a failure can be retried.
        let requests = 0;
        let fail = true;
        await page.setRequestInterception(true);
        page.on("request", (request) => {
          if (request.isInterceptResolutionHandled()) return;
          if (!request.url().endsWith("/comuni/riscossione/elenco")) return void request.continue();
          requests += 1;
          if (fail) request.respond({ status: 503, contentType: "application/json", body: "{}" });
          else request.continue();
        });
        const input = "#cerca input[type=search]";
        await hydrated(page, input);
        const listed = () => page.$$eval("#cerca tbody tr", (els) => els.map((el) => el.querySelector("a").textContent));
        assert.equal((await listed())[0], "Roma", "si parte dai Comuni più grandi");
        assert.equal(requests, 0, "l'elenco completo non va chiesto senza un'azione");
        await page.focus(input);
        await page.waitForFunction(() => document.querySelector("#cerca [role=status]").textContent.includes("Riprova"));
        fail = false;
        await page.$$eval("#cerca [role=status] button", (buttons) => buttons[0].click());
        const ready = () => page.waitForFunction(() => /^\d/u.test(document.querySelector("#cerca [role=status]").textContent) && !document.querySelector("#cerca [aria-busy=true]"));
        await ready();
        const downloads = requests;

        await type(page, input, "cantu");
        await page.waitForFunction(() => document.querySelector("#cerca tbody a")?.textContent === "Cantù");
        await type(page, input, "zzzz");
        await page.waitForFunction(() => document.querySelector("#cerca").innerText.includes("Nessun Comune"));
        await type(page, input, "");
        await page.waitForFunction((n) => document.querySelector("#cerca [role=status]").textContent.startsWith(n), {}, it(rows.length, 0));

        // Sorting from the keyboard: lowest first, and never the missing values on top.
        const header = "#cerca thead th:nth-child(4) button";
        await page.focus(header);
        await page.keyboard.press("Enter");
        await page.keyboard.press("Space");
        await page.waitForFunction(() => document.querySelector("#cerca thead th:nth-child(4)").getAttribute("aria-sort") === "ascending");
        const lowest = rows.map((row) => row[7][last]).filter(Boolean).map((cell) => (cell[1] / cell[0]) * 100).sort((a, b) => a - b)[0];
        await page.waitForFunction((value) => document.querySelector("#cerca tbody td:nth-child(4)")?.textContent === value, {}, `${it(lowest, 1)}%`);
        // A Comune without the accounts says so instead of showing zero.
        const absent = rows.find((row) => !row[5].includes(data.latestYear));
        await type(page, input, absent[0]);
        await page.waitForFunction((code) => document.querySelector(`[data-row-istat="${code}"]`)?.innerText.includes("non ancora pubblicato"), {}, absent[0]);
        await type(page, input, "");
        assert.equal(requests, downloads, "ricerche e ordinamenti non devono scaricare di nuovo l'elenco");
        await assertLayout(page, `elenco ${width}px`);
        await page.screenshot({ path: `${screenshots}/studio-${width}.png`, fullPage: true });
      },
    });

    await runScenario(browser, {
      suite: "comuni-riscossione", label: `Come si potevano spendere ${width}px`, pathname: SIMULATOR, width, expectedFailure: ownError,
      async validate(page) {
        await assertLayout(page, `simulatore ${width}px`);
        const input = "main input[type=text]";
        await hydrated(page, input);
        const card = (id) => page.$eval(`[data-voce="${id}"]`, (el) => el.innerText);
        const item = (id) => catalogue.voci.find((row) => row.id === id);
        const hint = () => page.$eval("main [role=status]", (el) => el.textContent);

        await type(page, input, "40 mln");
        await page.waitForFunction(() => document.querySelector("main [role=status]").textContent.includes("40 milioni"));
        await page.waitForFunction((n) => document.querySelector('[data-voce="nuova-scuola"]')?.innerText.trim().startsWith(n), {}, String(Math.round(40e6 / item("nuova-scuola").costo)));
        // Typed with an English decimal point: it must not become a hundred times bigger.
        await type(page, input, "1000000.50");
        await page.waitForFunction(() => document.querySelector("main [role=status]").textContent.includes("1 milione"));
        await page.waitForFunction(() => document.querySelector('[data-voce="nuova-scuola"]')?.innerText.includes("%"));
        has(await card("nuova-scuola"), `${Math.round((1e6 / item("nuova-scuola").costo) * 100)}% di una scuola`, "quota di una scuola");
        await type(page, input, "0x10");
        await page.waitForFunction(() => document.querySelector("main input").getAttribute("aria-invalid") === "true");
        has(await hint(), "Scrivi una cifra", "importo non valido");
        assert.equal((await page.$$("[data-voce]")).length, 0, "nessun risultato per un importo non valido");

        // An example chosen from the keyboard fills the field, shows every cost and links to its source page.
        const example = catalogue.riferimenti.findIndex((row) => row.pagina);
        await page.focus(`main [class*=examples] li:nth-child(${example + 1}) button`);
        await page.keyboard.press("Enter");
        await page.waitForFunction((n) => document.querySelectorAll("[data-voce]").length === n, {}, catalogue.voci.length);
        assert.ok(await page.$(`main a[href="${catalogue.riferimenti[example].pagina}"]`), "manca il link allo studio");
        await page.focus('[data-voce="nuova-scuola"] summary');
        await page.keyboard.press("Enter");
        has(await card("nuova-scuola"), item("nuova-scuola").come, "calcolo del costo");
        await assertLayout(page, `simulatore con dettaglio ${width}px`);
        await page.screenshot({ path: `${screenshots}/simulatore-${width}.png`, fullPage: true });
      },
    });

    // The home lists the three latest pages; both new ones must be reachable from there.
    await runScenario(browser, {
      suite: "comuni-riscossione", label: `Ultime novità in home ${width}px`, pathname: "/", width, expectedFailure: ownError,
      async validate(page) {
        const links = await page.$$eval("[data-home-updates] a", (els) => els.map((el) => el.getAttribute("href")));
        assert.equal(links.length, 3, "tre novità");
        const box = await page.$("[data-home-updates]");
        await box.screenshot({ path: `${screenshots}/novita-${width}.png` });
        await page.focus("[data-home-updates] a");
        await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
        assert.equal(new URL(page.url()).pathname, links[0]);
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
