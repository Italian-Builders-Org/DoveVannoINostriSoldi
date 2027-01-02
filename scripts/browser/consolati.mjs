// /studi/consolati end to end at 320, 390, 768 and 1280 px, in Italian and in English.
// Figures are recomputed here from the rows of the snapshot, not from the page's own libraries.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PAGE = "/studi/consolati";
await waitForServer(baseUrl, { readyPath: PAGE });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/consolati`;
mkdirSync(screenshots, { recursive: true });

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/consolati.json", import.meta.url), "utf8"));
const sedi = data.sedi.rows.map((r) => Object.fromEntries(data.sedi.columns.map((name, i) => [name, r[i]])))
  .map((s) => ({ ...s, pratiche: s.passaporti + s.carteIdentita + s.documentiViaggio + s.statoCivile + s.cittadinanza, rapporto: s.personale ? s.iscritti / s.personale : -1 }));
const it = (n, digits = 0) => n.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const mln = (cents) => it(cents / 1e8, 1);
const rete = (anno, k) => data.bilancio.programmi.filter((p) => p.anno === anno && ["4.12", "4.13"].includes(p.programma)).reduce((sum, p) => sum + p[k], 0);
const CELLE = { rapporto: (s) => (s.personale ? it(s.rapporto) : "n.d."), iscritti: (s) => it(s.iscritti), personale: (s) => (s.personale ? it(s.personale) : "n.d."), pratiche: (s) => it(s.pratiche), praticheAddetto: (s) => (s.personale ? it(s.pratiche / s.personale) : "n.d.") };
/** The cells of an office, with the column that gives the order first. */
const riga = (s, campo) => [s.sede, CELLE[campo](s), ...Object.keys(CELLE).filter((k) => k !== campo).map((k) => CELLE[k](s))];
const flat = (text) => text.replace(/\s+/gu, " ");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 400)}»`);
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);

async function assertLayout(page, where) {
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll("main *")].filter((el) => {
      if (el.closest(".table-scroll, .sr-only, .segmented, nav, svg")) return false;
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
  for (const width of [320, 390, 768, 1280]) {
    await runScenario(browser, {
      suite: "consolati", label: `Consolati ${width}px`, pathname: PAGE, width, expectedFailure,
      async validate(page) {
        const text = (selector) => page.$eval(selector, (el) => el.innerText);
        const righe = () => page.$$eval("[data-sedi] tbody tr", (rows) => rows.map((row) => [row.querySelector("th span").textContent, ...[...row.querySelectorAll("td")].map((c) => c.textContent)]));
        const premi = (selector, n = 0) => page.$$eval(selector, (buttons, i) => buttons[i].click(), n);
        await page.waitForFunction(() => { const el = document.querySelector("[data-sedi] input"); return el && Object.keys(el).some((key) => key.startsWith("__reactProps")); });
        await assertLayout(page, `pagina ${width}px`);

        has(await text("[data-stat=impegnato]"), `${it(rete(2025, "impegnato") / 1e8)} milioni`, "impegnato");
        has(await text("[data-stat=uffici]"), String(sedi.filter((s) => s.personale).length), "uffici");
        has(await text("[data-stat=iscritti]"), it(sedi.reduce((n, s) => n + s.iscritti, 0)), "iscritti");
        has(await text("[data-stat=passaporti]"), it(sedi.reduce((n, s) => n + s.passaporti, 0)), "passaporti");
        for (const anno of [2023, 2024, 2025]) assert.deepEqual(await page.$$eval(`#spesa [data-anno="${anno}"] td`, (cells) => cells.map((c) => c.textContent)), ["stanziato", "impegnato", "pagato"].map((k) => mln(rete(anno, k))));
        for (const e of data.bilancio.entrate) has((await text("#incassi table")), `${e.anno} ${mln(e.dirittiConsolari)} ${mln(e.cittadinanza)}`, "incassi");
        for (const k of ["passaporti", "carteIdentita", "documentiViaggio", "statoCivile", "cittadinanza"]) has(await text("[data-servizi]"), data.anni.map((a) => it(a[k])).join(" "), k);
        assert.equal((await text("[data-servizi]")).match(/n\.d\./gu).length, 2, "due celle non disponibili nel 2025");
        for (const area of data.aree) {
          const mie = sedi.filter((s) => s.area === area.area && s.personale), i = mie.reduce((n, s) => n + s.iscritti, 0), p = mie.reduce((n, s) => n + s.personale, 0), q = mie.reduce((n, s) => n + s.pratiche, 0);
          has(await text("[data-aree]"), [area.area, mie.length, it(i), it(p), it(i / p), it(q / p)].join(" "), area.area);
        }

        // The list of offices: three orders, search, empty search, all rows.
        const campi = ["rapporto", "iscritti", "pratiche"];
        for (const [n, campo] of campi.entries()) {
          await premi("[data-sedi] [role=group] button", n);
          await page.waitForSelector(`[data-sedi=${campo}]`);
          const attese = [...sedi].sort((a, b) => b[campo] - a[campo] || b.iscritti - a.iscritti);
          assert.deepEqual(await righe(), attese.slice(0, 15).map((s) => riga(s, campo)), campo);
          if (campo === "rapporto") {
            await premi("[data-sedi] > button");
            await page.waitForFunction((n) => document.querySelectorAll("[data-sedi] tbody tr").length === n, {}, sedi.length);
            assert.deepEqual(await righe(), attese.map((s) => riga(s, campo)), "tutte le sedi");
            await premi("[data-sedi] > button");
          }
        }
        await page.type("[data-sedi] input", "argentina");
        await page.waitForFunction((n) => document.querySelectorAll("[data-sedi] tbody tr").length === n, {}, sedi.filter((s) => s.paese === "Argentina").length);
        await page.type("[data-sedi] input", " xyz");
        await page.waitForFunction(() => document.querySelector("[data-sedi] [role=status]").innerText === "Nessuna sede trovata");
        await page.$eval("[data-sedi] input", (el) => { el.focus(); el.select(); });
        await page.keyboard.press("Backspace");

        const small = await page.$$eval("main [data-sedi] button, main [data-sedi] input, main nav a", (els) => els.filter((el) => el.getBoundingClientRect().height < 44).length);
        assert.equal(small, 0, "comandi sotto 44 px");
        await page.screenshot({ path: `${screenshots}/it-${width}.png`, fullPage: true });
        await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
        await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
        await assertLayout(page, `tema scuro ${width}px`);
        await page.screenshot({ path: `${screenshots}/scuro-${width}.png`, fullPage: true });

        // In English every state of the list is translated, and a country is found by its English name.
        await page.goto(new URL(`${PAGE}?lang=en`, baseUrl), { waitUntil: "load" });
        const tradotta = async (stato) => {
          await page.waitForFunction(() => document.documentElement.lang === "en" && !document.documentElement.dataset.translating);
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 80))));
          const left = (await text("main")).split("\n").filter((line) => line !== "Mar del Plata" && /\b(da|di|del|nel|dal|della|sono|sedi|sede|iscritti|addetto|pratiche|uffici|consolati|consolato|ambasciata|spesa|milioni|anno|passaporti|dati|Paesi Bassi|Svizzera|Regno Unito|Germania|Brasile)\b/u.test(line));
          assert.deepEqual(left, [], `inglese, ${stato}: testi rimasti in italiano`);
        };
        await tradotta("apertura");
        await premi("[data-sedi] > button");
        await tradotta("tutte le sedi");
        await premi("[data-sedi] > button");
        await page.type("[data-sedi] input", "switzerland");
        await page.waitForFunction((n) => document.querySelectorAll("[data-sedi] tbody tr").length === n, {}, sedi.filter((s) => s.paese === "Svizzera").length);
        await tradotta("ricerca");
        await page.type("[data-sedi] input", " xyz");
        await page.waitForFunction(() => document.querySelectorAll("[data-sedi] tbody tr").length === 0);
        await tradotta("nessun risultato");
        await page.screenshot({ path: `${screenshots}/en-${width}.png`, fullPage: true });
        await page.goto(new URL(`${PAGE}?lang=it`, baseUrl), { waitUntil: "load" });
      },
    });
    await runScenario(browser, {
      suite: "consolati", label: `Ultime novità in home ${width}px`, pathname: "/", width, expectedFailure,
      async validate(page) {
        const links = await page.$$eval("[data-home-updates] a", (els) => els.map((el) => el.getAttribute("href")));
        assert.equal(links.length, 3, "tre novità");
        assert.equal(links[0], PAGE, "lo studio è la prima novità");
        await page.$eval("[data-home-updates]", (el) => el.scrollIntoView());
        await page.waitForFunction(() => [...document.querySelectorAll("[data-home-updates] img")].every((img) => img.complete && img.naturalWidth > 0));
        await (await page.$("[data-home-updates]")).screenshot({ path: `${screenshots}/novita-${width}.png` });
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
console.log("consolati: cifre, tabelle, ricerca, ordine, inglese e impaginazione corrette a 320, 390, 768 e 1280 px");
