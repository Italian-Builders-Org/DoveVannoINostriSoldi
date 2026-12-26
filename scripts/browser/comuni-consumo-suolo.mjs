// /comuni/consumo-suolo end to end at 390 and 1280 px.
// Figures are recomputed here from the municipal rows, not from the page's own libraries.
// Needs src/data/generated/comuni-consumo-suolo.json (written by scripts/etl/comuni_consumo_suolo.py).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const STUDY = "/comuni/consumo-suolo";
await waitForServer(baseUrl, { readyPath: STUDY });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/comuni-consumo-suolo`;
mkdirSync(screenshots, { recursive: true });

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/comuni-consumo-suolo.json", import.meta.url), "utf8"));
const rows = data.comuni.rows.map((row) => Object.fromEntries(data.comuni.columns.map((key, i) => [key, row[i]])));
const [START, END] = data.change.map((year) => data.soilYears.indexOf(year));
const LAST = data.soilYears.length - 1;
const it = (value, digits = 0) => value.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const flat = (text) => text.replace(/\s+/gu, " ");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 200)}»`);
const sum = (list, value) => list.reduce((total, row) => total + value(row), 0);
const added = (row) => (row.ettari * (row.quote[END] - row.quote[START])) / 100;
const comparable = rows.filter((row) => row.abitanti2015 !== null);
const falls = (row) => row.abitanti2023 < row.abitanti2015;
const both = comparable.filter((row) => falls(row) && row.quote[END] - row.quote[START] > 0.005);
const growing = comparable.filter((row) => !falls(row) && row.quote[END] - row.quote[START] > 0.005);
const mean = (row) => { const known = row.permessi.filter((value) => value !== null); return known.length ? sum(known, (value) => value) / known.length : null; };
const perHead = (list) => { const paying = list.filter((row) => mean(row) !== null); return sum(paying, mean) / sum(paying, (row) => row.abitanti2024); };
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
      suite: "comuni-consumo-suolo", label: `Consumo di suolo ${width}px`, pathname: STUDY, width, expectedFailure: simulatedError,
      async validate(page) {
        await assertLayout(page, `studio ${width}px`);
        const text = (selector) => page.$eval(selector, (el) => el.innerText);
        has(await text("h1"), `In ${it((both.length / comparable.length) * 100)} Comuni su 100`, "titolo");
        has(await text("main header"), `${it(sum(rows, added))} ettari`, "ettari nazionali");
        has(await text("main header"), `${it((sum(comparable, (row) => row.abitanti2015 - row.abitanti2023)) / 1e6, 1)} milioni`, "abitanti persi");
        const bothText = await text('[data-group="calaAumenta"]');
        has(bothText, `${it((both.length / comparable.length) * 100, 1)}%`, "quota dei Comuni");
        has(bothText, `${it((sum(both, added) / sum(rows, added)) * 100, 1)}%`, "quota degli ettari");
        for (let i = START + 1; i <= END; i += 1) {
          has(await text(`[data-year="${data.soilYears[i]}"]`), it(sum(rows, (row) => (row.ettari * (row.quote[i] - row.quote[i - 1])) / 100)), `anno ${data.soilYears[i]}`);
        }
        for (const code of new Set(rows.map((row) => row.regionCode))) {
          const own = rows.filter((row) => row.regionCode === code);
          const line = await text(`#regioni [data-block="${code}"]`);
          has(line, `${it((both.filter((row) => row.regionCode === code).length / own.filter((row) => row.abitanti2015 !== null).length) * 100, 1)}%`, `Regione ${code}`);
          has(line, `${it((sum(own, (row) => row.ettari * row.quote[LAST]) / sum(own, (row) => row.ettari)), 1)}%`, `suolo ${code}`);
          has(line, `${it(perHead(own))} €`, `permessi ${code}`);
        }
        has(await text("#permessi h2"), `${it(perHead(both))} €`, "permessi dove calano");
        has(await text("#permessi h2"), `${it(perHead(growing))} €`, "permessi dove crescono");
        has(await text("#permessi"), `${it(data.permitsIfZero.neverDelivered)} non hanno mai consegnato`, "rendiconti mancanti");
        const top = [...both].sort((a, b) => added(b) - added(a)).slice(0, 10);
        assert.deepEqual(await page.$$eval("[data-top]", (els) => els.map((el) => el.dataset.top)), top.map((row) => row.istat));
        // The method names a jump that belongs to the new edition, not to the ground: it must still be in the data.
        for (const code of ["16", "04"]) {
          const jump = sum(rows.filter((row) => row.regionCode === code), (row) => (row.ettari * (row.quote[LAST] - row.quote[END])) / 100);
          assert.ok(jump < -1600 && jump > -1700, `Regione ${code}: ${jump} ettari`);
        }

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
        const complete = () => page.waitForFunction((n) => document.querySelector("#cerca [role=status]").textContent.startsWith(n), {}, it(rows.length));
        await complete();
        const downloads = requests;

        const ravenna = rows.find((row) => row.name === "Ravenna");
        await type(page, input, "ravenna");
        await page.waitForFunction((istat) => document.querySelector("#cerca tbody tr")?.dataset.istat === istat, {}, ravenna.istat);
        const line = await text("#cerca tbody tr");
        for (const value of [it(ravenna.abitanti2024), `${it((ravenna.abitanti2023 / ravenna.abitanti2015 - 1) * 100, 1)}%`.replace("−", "-"), it(added(ravenna), 1), `${it(ravenna.quote[LAST], 1)}%`, it(mean(ravenna) / ravenna.abitanti2024, 1)]) has(line, value, "Ravenna");
        await type(page, input, "mappano");
        await page.waitForFunction(() => /Mappano/u.test(document.querySelector("#cerca tbody th")?.textContent ?? ""));
        has(await text("#cerca tbody tr td:nth-child(3)"), "n.d.", "Comune nato dopo il 2015");
        await type(page, input, "zzzz");
        await page.waitForFunction(() => document.querySelector("#cerca").innerText.includes("Nessun Comune"));
        await type(page, input, "");
        await complete();
        await page.select("#cerca select[id$=gruppo]", "calaAumenta");
        await page.waitForFunction((n) => document.querySelector("#cerca [role=status]").textContent.startsWith(n), {}, it(both.length));

        // Sorted from the keyboard by new hectares, most first.
        await page.focus("#cerca thead th:nth-child(4) button");
        await page.keyboard.press("Enter");
        await page.waitForFunction((istat) => document.querySelector("#cerca tbody tr").dataset.istat === istat, {}, top[0].istat);
        assert.equal(requests, downloads, "ricerche e ordinamenti non devono scaricare di nuovo l'elenco");
        await assertLayout(page, `elenco ${width}px`);
        await page.screenshot({ path: `${screenshots}/studio-${width}.png`, fullPage: true });
      },
    });
    await runScenario(browser, {
      suite: "comuni-consumo-suolo", label: `Ultime novità in home ${width}px`, pathname: "/", width, expectedFailure: ownError,
      async validate(page) {
        const links = await page.$$eval("[data-home-updates] a", (els) => els.map((el) => el.getAttribute("href")));
        assert.equal(links.length, 3, "tre novità");
        assert.ok(links.includes(STUDY), "manca lo studio tra le novità");
        await page.$eval("[data-home-updates]", (el) => el.scrollIntoView());
        await page.waitForFunction(() => [...document.querySelectorAll("[data-home-updates] img")].every((img) => img.complete && img.naturalWidth > 0));
        await (await page.$("[data-home-updates]")).screenshot({ path: `${screenshots}/novita-${width}.png` });
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
