// /studi/deficit-e-prestiti end to end at 390, 768 and 1280 px, in Italian and in English.
// Figures are recomputed here from the monthly rows of the snapshot, not from the page's own libraries.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PAGE = "/studi/deficit-e-prestiti";
await waitForServer(baseUrl, { readyPath: PAGE });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/deficit-e-prestiti`;
mkdirSync(screenshots, { recursive: true });

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/deficit-prestiti.json", import.meta.url), "utf8"));
const mesi = (anno, colonna) => data.mesi.rows.filter(([m]) => m.startsWith(`${anno}-`)).reduce((sum, row) => sum + row[colonna], 0);
const anni = data.anni.rows.map(([anno, deficit, interessi, pil]) => {
  const imprese = mesi(anno, 1), famiglie = mesi(anno, 2);
  return { anno, deficit, interessi, pil, imprese, famiglie, prestiti: imprese + famiglie };
});
const di = (anno) => anni.find((a) => a.anno === anno), ora = anni.at(-1);
const it = (n, digits = 1) => n.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" }).replace(/,0$/u, "").replace(/^-0$/u, "0");
const mld = (n) => `${it(n / 1000)} miliardi`;
const tot = (righe, chiave) => righe.reduce((sum, a) => sum + a[chiave], 0);
const flat = (text) => text.replace(/\s+/gu, " ").replaceAll("−", "-");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 400)}»`);
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const GRAFICI = { confronto: ["deficit", "prestiti"], chi: ["imprese", "famiglie"], interessi: ["deficit", "interessi"] };

async function assertLayout(page, where) {
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll("main *")].filter((el) => {
      if (el.closest(".table-scroll, .sr-only, nav, svg")) return false;
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && (box.right > innerWidth + 1 || box.left < -1);
    }).map((el) => `${el.tagName}.${String(el.getAttribute("class")).slice(0, 40)}`).slice(0, 5),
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
    await runScenario(browser, {
      suite: "deficit-e-prestiti", label: `Deficit e prestiti ${width}px`, pathname: PAGE, width, expectedFailure,
      async validate(page) {
        const text = (selector) => page.$eval(selector, (el) => el.innerText);
        await page.waitForFunction(() => { const el = document.querySelector("[data-grafico] input"); return el && Object.keys(el).some((key) => key.startsWith("__reactProps")); });
        await assertLayout(page, `pagina ${width}px`);

        for (const chiave of ["deficit", "prestiti", "imprese", "famiglie"]) has(await text(`[data-stat=${chiave}]`), mld(ora[chiave]), chiave);
        const prima = anni.filter((a) => a.anno <= 2008), dopo = anni.filter((a) => a.anno > 2008);
        has(await text("#confronto"), `Nel 2007 valevano ${mld(di(2007).prestiti)}, contro ${it(di(2007).deficit / 1000)} di deficit`, "2007");
        has(await text("#confronto"), `In ${anni.filter((a) => a.prestiti < 0).length} anni i prestiti netti sono stati negativi`, "anni negativi");
        has(await text("#confronto"), `Nel 2023 la differenza è stata di ${mld(-di(2023).prestiti)}, mentre il deficit era di ${mld(di(2023).deficit)}`, "2023");
        for (const n of [tot(prima, "imprese"), -tot(dopo, "imprese"), tot(prima, "famiglie"), tot(dopo, "famiglie")]) has(await text("#chi"), mld(n), "somma dei due periodi");
        has(await text("#interessi"), `In ${anni.filter((a) => a.interessi > a.deficit).length} anni su ${anni.length}`, "interessi");

        // Every cell of the table, newest year first.
        const celle = await page.$$eval("#tabella tbody tr", (rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent.replaceAll("−", "-"))));
        assert.deepEqual(celle, [...anni].reverse().map((a) => [String(a.anno), ...["deficit", "interessi", "prestiti", "imprese", "famiglie"].map((k) => it(a[k], 0))]));

        // Each chart: geometry of every column on its own scale, then the arrows and the unit.
        for (const [id, chiavi] of Object.entries(GRAFICI)) {
          const qui = `[data-grafico=${id}]`;
          const colonne = await page.$$eval(`${qui} input`, ([input]) => [...input.parentElement.querySelectorAll("span")].map((span) => [...span.children].map((b) => [b.offsetTop, b.getBoundingClientRect().height])));
          const valori = anni.flatMap((a) => chiavi.map((k) => a[k])), max = Math.max(...valori, 0), min = Math.min(...valori, 0);
          const alto = await page.$eval(`${qui} input`, (el) => el.getBoundingClientRect().height);
          colonne.forEach((coppia, i) => coppia.forEach(([top, height], j) => {
            const n = anni[i][chiavi[j]];
            assert.ok(Math.abs(height - Math.max(1, (alto * Math.abs(n)) / (max - min))) < 1.5, `${id} ${anni[i].anno}: altezza ${height}`);
            assert.ok(Math.abs(top - (alto * (max - Math.max(n, 0))) / (max - min)) < 1.5, `${id} ${anni[i].anno}: posizione ${top}`);
          }));
          await page.focus(`${qui} input`);
          for (const [tasto, anno] of [["Home", 2004], ["ArrowRight", 2005], ["End", ora.anno], ["ArrowLeft", ora.anno - 1]]) {
            await page.keyboard.press(tasto);
            await page.waitForSelector(`${qui} [data-lettura="${anno}"]`);
            for (const k of chiavi) has(await text(`${qui} [data-lettura]`), mld(di(anno)[k]), `${id} ${anno} ${k}`);
          }
          await page.$$eval(`${qui} button`, (buttons) => buttons[1].click());
          await page.waitForFunction((s) => document.querySelector(s).innerText.includes("% del PIL"), {}, `${qui} [data-lettura]`);
          const a = di(ora.anno - 1);
          for (const k of chiavi) has(await text(`${qui} [data-lettura]`), `${it((100 * a[k]) / a.pil)}% del PIL`, `${id} in rapporto al PIL`);
          await assertLayout(page, `${id} in rapporto al PIL ${width}px`);
          await page.$$eval(`${qui} button`, (buttons) => buttons[0].click());
          await page.focus(`${qui} input`);
          await page.keyboard.press("End");
          await page.waitForSelector(`${qui} [data-lettura="${ora.anno}"]`);
        }
        // The mouse reads the column under the pointer.
        await page.$eval("[data-grafico=confronto] input", (el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        const box = await (await page.$("[data-grafico=confronto] input")).boundingBox();
        await page.mouse.move(box.x + (box.width * 3.5) / anni.length, box.y + box.height / 2);
        await page.waitForSelector('[data-grafico=confronto] [data-lettura="2007"]');
        has(await text("[data-grafico=confronto] [data-lettura]"), mld(di(2007).prestiti), "2007 col mouse");
        await page.mouse.click(box.x + (box.width * 19.5) / anni.length, box.y + box.height / 2);
        await page.waitForSelector('[data-grafico=confronto] [data-lettura="2023"]');

        const small = await page.$$eval("main figure button, main figure input, main nav a", (els) => els.filter((el) => el.getBoundingClientRect().height < 44).length);
        assert.equal(small, 0, "comandi sotto 44 px");
        assert.ok(await page.$('main a[href="/debito"]'), "collegamento al debito");
        await page.screenshot({ path: `${screenshots}/it-${width}.png`, fullPage: true });
        await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
        await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
        await assertLayout(page, `tema scuro ${width}px`);
        await page.screenshot({ path: `${screenshots}/scuro-${width}.png`, fullPage: true });

        // In English every state of the charts is translated.
        await page.goto(new URL(`${PAGE}?lang=en`, baseUrl), { waitUntil: "load" });
        for (const tasto of ["End", "Home"]) for (const misura of [0, 1]) {
          for (const id of Object.keys(GRAFICI)) {
            await page.$$eval(`[data-grafico=${id}] button`, (buttons, n) => buttons[n].click(), misura);
            await page.focus(`[data-grafico=${id}] input`);
            await page.keyboard.press(tasto);
          }
          await page.waitForFunction(() => document.documentElement.lang === "en" && !document.documentElement.dataset.translating);
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 60))));
          const left = (await text("main")).split("\n").filter((line) => /\b(da|di|del|nel|non(?!-)|dal|prestiti|netti|famiglie|imprese|interessi|miliard[io]|milioni|anno|anni|banche|PIL)\b/u.test(line));
          assert.deepEqual(left, [], "inglese: testi rimasti in italiano");
        }
        await page.screenshot({ path: `${screenshots}/en-${width}.png`, fullPage: true });
        await page.goto(new URL(`${PAGE}?lang=it`, baseUrl), { waitUntil: "load" });
      },
    });
    await runScenario(browser, {
      suite: "deficit-e-prestiti", label: `Ultime novità in home ${width}px`, pathname: "/", width, expectedFailure,
      async validate(page) {
        const links = await page.$$eval("[data-home-updates] a", (els) => els.map((el) => el.getAttribute("href")));
        assert.equal(links.length, 3, "tre novità");
        assert.ok(links.includes(PAGE), "lo studio è fra le novità");
        await page.$eval("[data-home-updates]", (el) => el.scrollIntoView());
        await page.waitForFunction(() => [...document.querySelectorAll("[data-home-updates] img")].every((img) => img.complete && img.naturalWidth > 0));
        await (await page.$("[data-home-updates]")).screenshot({ path: `${screenshots}/novita-${width}.png` });
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
console.log("deficit-e-prestiti: cifre, colonne, tabella, tastiera, mouse e impaginazione corrette a 390, 768 e 1280 px");
