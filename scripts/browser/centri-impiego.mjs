// /studi/centri-impiego end to end at 390, 768 and 1280 px, in Italian and in English.
// Figures are recomputed here from the rows of the snapshot, not from the page's own libraries.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PAGE = "/studi/centri-impiego";
await waitForServer(baseUrl, { readyPath: PAGE });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/centri-impiego`;
mkdirSync(screenshots, { recursive: true });

const { regioni } = JSON.parse(readFileSync(new URL("../../src/data/generated/centri-impiego.json", import.meta.url), "utf8"));
const righe = regioni.rows.map((row) => Object.fromEntries(regioni.columns.map((c, i) => [c, row[i]])));
const di = (nome) => righe.find((r) => r.regione === nome);
const tot = (colonna) => righe.reduce((sum, r) => sum + (r[colonna] ?? 0), 0);
const it = (n, digits = 1) => n.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const mln = (cents) => (cents === null ? "n.d." : it(cents / 1e8).replace("-", "−"));
const quota = (a, b) => (a === null || b === null ? "n.d." : `${it((100 * a) / b)}%`);
const intero = (n) => (n === null ? "n.d." : it(n, 0));
const flat = (text) => text.replace(/\s+/gu, " ");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 400)}»`);
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const italia = { regione: "Italia", ...Object.fromEntries(regioni.columns.slice(1).map((c) => [c, c === "quota2025" ? null : tot(c)])) };
const TABELLE = {
  centri: (r) => [mln(r.potNazionali), r.potPnrr === null ? "esclusa" : mln(r.potPnrr), mln(r.potNazionali + (r.potPnrr ?? 0)), r.potPnrr === null ? "esclusa" : mln(r.potPnrrPagato)],
  personale: (r) => [intero(r.posti), intero(r.assunti2022), intero(r.assunti2023), r.quota2025 === null ? "n.d." : `${it(r.quota2025)}%`, mln(r.personaleD + r.personaleE)],
  gol: (r) => [mln(r.golRiparto2021), mln(r.golRiparto2023), mln(r.golRiparto2025), mln(r.golAssegnate), mln(r.golImpegni), mln(r.golSpesa), quota(r.golSpesa, r.golAssegnate)],
  risultati: (r) => [intero(r.presiInCarico), quota(r.conPolitica, r.raggiunti), quota(r.occupati60, r.base60), quota(r.occupati180, r.base180), quota(r.occupati, r.baseOccupati), quota(r.nuoviOccupati, r.baseOccupati)],
};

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
      suite: "centri-impiego", label: `Centri per l'Impiego ${width}px`, pathname: PAGE, width, expectedFailure,
      async validate(page) {
        const text = (selector) => page.$eval(selector, (el) => el.innerText);
        await page.waitForFunction(() => { const el = document.querySelector("#regione-scelta"); return el && Object.keys(el).some((key) => key.startsWith("__reactProps")); });
        await assertLayout(page, `pagina ${width}px`);
        has(await text("[data-stat=potenziamento]"), `${it((italia.potNazionali + italia.potPnrr) / 1e8, 0)} milioni`, "potenziamento");
        has(await text("[data-stat=personale]"), `${it((italia.personaleD + italia.personaleE) / 1e8, 0)} milioni`, "personale");
        has(await text("[data-stat=persone]"), `${it(italia.presiInCarico / 1e6)} milioni`, "persone");
        has(await text("#risultati"), "La quota di occupati non è l'effetto di GOL", "avvertenza");

        // Every cell of the four tables: Italy first, then regions in alphabetical order.
        for (const [id, celle] of Object.entries(TABELLE)) {
          const lette = await page.$$eval(`#${id} tbody tr`, (rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent)));
          assert.deepEqual(lette, [italia, ...righe].map((r) => [r.regione, ...celle(r)]), `tabella ${id}`);
        }

        // The card follows the chosen region. The two autonomous provinces are outside the plan for the centres.
        for (const nome of ["Sicilia", "P.A. Trento", "Valle d'Aosta"]) {
          await page.select("#regione-scelta", nome);
          await page.waitForSelector(`[data-scheda="${nome}"]`);
          const scheda = await text("[data-scheda]"), r = di(nome);
          has(scheda, intero(r.presiInCarico), nome);
          has(scheda, quota(r.occupati, r.baseOccupati), nome);
          has(scheda, "non misura l'effetto di GOL", nome);
          has(scheda, nome.startsWith("P.A.") ? "Non partecipa" : `${intero(r.assunti2023)} su ${intero(r.posti)} posti`, nome);
          await assertLayout(page, `${nome} ${width}px`);
        }
        const small = await page.$$eval("main select, main nav a", (els) => els.filter((el) => el.getBoundingClientRect().height < 44).length);
        assert.equal(small, 0, "comandi sotto 44 px");
        assert.ok(await page.$('main a[href="/pnrr?measure=M5C1I1.01"]'), "collegamento ai progetti PNRR");
        await page.screenshot({ path: `${screenshots}/it-${width}.png`, fullPage: true });
        await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
        await assertLayout(page, `tema scuro ${width}px`);
        await page.screenshot({ path: `${screenshots}/scuro-${width}.png`, fullPage: true });

        // In English the card of every region is translated.
        await page.goto(new URL(`${PAGE}?lang=en`, baseUrl), { waitUntil: "load" });
        for (const { regione: nome } of righe) {
          await page.select("#regione-scelta", nome);
          await page.waitForFunction(() => document.documentElement.lang === "en" && !document.documentElement.dataset.translating);
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 60))));
          const left = (await text("main")).split("\n").filter((line) => /\b(della|del|nel|non(?!-)|dal|al|fondi|persone|lavoro|assunti|posti|miliard[io]|milioni|anno|spesi|Regioni|Regione)\b/u.test(line));
          assert.deepEqual(left, [], "inglese: testi rimasti in italiano");
        }
        await assertLayout(page, `inglese ${width}px`);
        await page.screenshot({ path: `${screenshots}/en-${width}.png`, fullPage: true });
        await page.goto(new URL(`${PAGE}?lang=it`, baseUrl), { waitUntil: "load" });
      },
    });
    await runScenario(browser, {
      suite: "centri-impiego", label: `Ultime novità in home ${width}px`, pathname: "/", width, expectedFailure,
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
console.log("centri-impiego: cifre, tabelle, scelta della Regione, inglese e impaginazione corrette a 390, 768 e 1280 px");
