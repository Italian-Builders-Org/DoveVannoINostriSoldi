// /unione-europea end to end at 390, 768 and 1280 px, in Italian and in English.
// Figures are recomputed here from the rows of the snapshot, not from the page's own libraries.
// Needs src/data/generated/bilancio-ue.json (written by scripts/etl/bilancio_ue.py).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PAGE = "/unione-europea";
await waitForServer(baseUrl, { readyPath: PAGE });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/unione-europea`;
mkdirSync(screenshots, { recursive: true });

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/bilancio-ue.json", import.meta.url), "utf8"));
const conti = data.conti.rows.map((row) => Object.fromEntries(data.conti.columns.map((key, i) => [key, row[i]])));
const ANNO = data.anni.at(-1);
const italia = conti.filter((c) => c.paese === "IT");
const uno = (paese, anno) => conti.find((c) => c.paese === paese && c.anno === anno);
const it = (value, digits = 0) => value.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
/** Amount as the page writes it, with a plain minus. */
const somma = (n) => {
  if (Math.abs(n) < 999.5) return `${it(n)} milioni`;
  const testo = it(n / 1000, 1).replace(/,0$/u, "");
  return `${testo} ${/^-?1$/u.test(testo) ? "miliardo" : "miliardi"}`;
};
const saldo = (n) => (n > 0 ? "+" : "") + somma(n);
const tot = (rows, key) => rows.reduce((sum, row) => sum + (row[key] ?? 0), 0);
const flat = (text) => text.replace(/\s+/gu, " ").replaceAll("−", "-");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 300)}»`);
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const misure = { "In euro": (c, n) => n, "Per abitante": (c, n) => (n * 1e6) / c.popolazione, "Sul reddito nazionale": (c, n) => (100 * n) / c.redditoNazionale };
const ordine = (anno, misura, ngeu) => conti.filter((c) => c.anno === anno)
  .map((c) => ({ paese: c.paese, n: misure[misura](c, c.ricevuto - c.versato + (ngeu ? c.ngeu ?? 0 : 0)) })).sort((a, b) => a.n - b.n);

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
      suite: "unione-europea", label: `Unione europea ${width}px`, pathname: PAGE, width, expectedFailure,
      async validate(page) {
        const text = (selector) => page.$eval(selector, (el) => el.innerText);
        const until = (selector, needle) => page.waitForFunction((s, n) => document.querySelector(s)?.innerText.replace(/\s+/gu, " ").replaceAll("−", "-").includes(n), {}, selector, needle);
        const press = (name) => page.$$eval("[data-confronto] button", (buttons, wanted) => buttons.find((b) => b.textContent === wanted).click(), name);
        const elenco = () => page.$$eval("[data-riga]", (rows) => rows.map((row) => [row.dataset.riga, row.querySelector("strong").textContent.replaceAll("−", "-")]));
        await page.waitForFunction(() => { const el = document.querySelector("[data-flussi] input"); return el && Object.keys(el).some((key) => key.startsWith("__reactProps")); });
        await assertLayout(page, `pagina ${width}px`);

        const ora = uno("IT", ANNO);
        has(await text("[data-stat=versato]"), somma(ora.versato), "versati");
        has(await text("[data-stat=ricevuto]"), somma(ora.ricevuto), "ricevuti");
        has(await text("[data-stat=saldo]"), saldo(ora.ricevuto - ora.versato), "saldo");
        has(await text("[data-stat=con-ngeu]"), saldo(ora.ricevuto - ora.versato + ora.ngeu), "saldo con Next Generation EU");
        for (const n of [tot(italia, "versato"), tot(italia, "versato") - tot(italia, "ricevuto"), tot(italia, "ngeu")]) has(await text("#anni > p"), somma(n), "somma degli anni");
        for (const voce of ["rnl", "iva", "sconti", "plastica", "conguagli"]) has(await text(`[data-voce=${voce}]`), somma(ora[voce]), voce);
        for (const { id } of data.gruppi) has(await text(`[data-gruppo=${id}]`), somma(ora[id]), id);
        has(await text("#versiamo"), somma(tot(italia, "sconti")), "sconti dal 2000");
        has(await text("#ngeu"), somma(tot(italia, "ngeu")), "sovvenzioni");

        // The chart answers to the arrows: first year, first year of Next Generation EU, last year.
        await page.focus("[data-flussi] input");
        await page.keyboard.press("Home");
        await page.waitForSelector('[data-lettura="2000"]');
        has(await text("[data-lettura]"), saldo(uno("IT", 2000).ricevuto - uno("IT", 2000).versato), "saldo del 2000");
        has(await text("[data-lettura]"), "non c'era", "Next Generation EU nel 2000");
        await page.keyboard.press("End");
        for (let year = ANNO; year > 2021; year -= 1) await page.keyboard.press("ArrowLeft");
        await page.waitForSelector('[data-lettura="2021"]');
        has(await text("[data-lettura]"), somma(uno("IT", 2021).ngeu), "Next Generation EU nel 2021");

        // Ranking for each measure, with and without Next Generation EU.
        for (const ngeu of [false, true]) {
          if (ngeu) await page.click("[data-confronto] input[type=checkbox]");
          for (const misura of Object.keys(misure)) {
            await press(misura);
            const attesi = ordine(ANNO, misura, ngeu), mostrati = await elenco();
            assert.deepEqual(mostrati.map(([id]) => id), attesi.map((r) => r.paese), `${misura}, ordine`);
            const scritto = { "In euro": saldo, "Per abitante": (n) => `${n > 0 ? "+" : ""}${it(n)} €`, "Sul reddito nazionale": (n) => `${n > 0 ? "+" : ""}${it(n, 2)}%` }[misura];
            assert.deepEqual(mostrati.map(([, n]) => n), attesi.map((r) => scritto(r.n)), `${misura}, valori`);
            const scala = Math.max(...attesi.filter((r) => !["BE", "LU"].includes(r.paese)).map((r) => Math.abs(r.n)));
            assert.equal(await page.$$eval("[data-sfumata]", (els) => els.length), attesi.some((r) => Math.abs(r.n) > scala) ? 1 : 0, `${misura}: la nota sulle barre sfumate c'è solo quando serve`);
          }
        }
        // Before 2021 the grants cannot be counted; the United Kingdom is there and Croatia joins in 2013.
        await press("In euro");
        await page.focus("[data-confronto] input[type=range]");
        await page.keyboard.press("Home");
        await until("[data-confronto] h3 ~ ol, [data-confronto]", "Saldo di ogni Paese, 2000");
        assert.deepEqual((await elenco()).map(([id]) => id), ordine(2000, "In euro", false).map((r) => r.paese));
        assert.equal(await page.$eval("[data-confronto] input[type=checkbox]", (el) => el.disabled), true);
        assert.equal((await elenco()).length, 15);
        assert.equal(await page.$eval('path[data-paese="PL"]', (el) => el.hasAttribute("data-classe")), false, "la Polonia nel 2000 non ha colore");
        await page.keyboard.press("End");

        // A country opens from the map and from the list, with the keyboard too; the address keeps it.
        await page.$eval('path[data-paese="PL"]', (el) => el.scrollIntoView({ block: "center" }));
        await page.click('path[data-paese="PL"]');
        await page.waitForSelector('[data-scheda="PL"]');
        has(await text("[data-saldo]"), saldo(uno("PL", ANNO).saldo + uno("PL", ANNO).ngeu), "saldo della Polonia");
        await page.focus('[data-riga="LU"] button');
        await page.keyboard.press("Enter");
        await page.waitForSelector('[data-scheda="LU"]');
        has(await text("[data-scheda]"), somma(uno("LU", ANNO).amministrazione), "uffici in Lussemburgo");
        assert.match(page.url(), /[?&]paese=LU/u);
        await assertLayout(page, `confronto ${width}px`);

        await page.goto(new URL(`${PAGE}?paese=UK`, baseUrl), { waitUntil: "domcontentloaded" });
        await until("[data-scheda]", `Nel ${ANNO} non faceva parte dell'Unione europea`);
        // In English every state is translated: measures, legend, card, years before 2021 and outside the Union.
        await page.goto(new URL(`${PAGE}?lang=en`, baseUrl), { waitUntil: "load" });
        const english = async (where) => {
          await page.waitForFunction(() => document.documentElement.lang === "en" && !document.documentElement.dataset.translating);
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 60))));
          const left = (await text("[data-flussi]") + "\n" + await text("[data-confronto]")).split("\n")
            .filter((line) => /\b(da|di|del|nel|non|oltre|meno|versa|versati|riceve|ricevuti|saldo|posto|miliard[io]|milioni|abitante|anno|uffici|barra|sovvenzioni)\b/iu.test(line));
          assert.deepEqual(left, [], `inglese, ${where}: testi rimasti in italiano`);
        };
        for (const i of [0, 1, 2]) {
          await page.$$eval("[data-confronto] button", (buttons, n) => buttons[n].click(), i);
          await english(`misura ${i + 1}`);
        }
        await page.click("[data-confronto] input[type=checkbox]");
        await page.click('[data-riga="LU"] button');
        await english("Lussemburgo con Next Generation EU");
        for (const selector of ["[data-flussi] input", "[data-confronto] input[type=range]"]) { await page.focus(selector); await page.keyboard.press("Home"); }
        await english("anno 2000");

        await page.goto(new URL(`${PAGE}?lang=it`, baseUrl), { waitUntil: "load" });
        await page.screenshot({ path: `${screenshots}/unione-europea-${width}.png`, fullPage: true });
      },
    });
    await runScenario(browser, {
      suite: "unione-europea", label: `Ultime novità in home ${width}px`, pathname: "/", width, expectedFailure,
      async validate(page) {
        const links = await page.$$eval("[data-home-updates] a", (els) => els.map((el) => el.getAttribute("href")));
        assert.equal(links.length, 3, "tre novità");
        assert.equal(links[0], PAGE, "la pagina è la prima novità");
        await page.$eval("[data-home-updates]", (el) => el.scrollIntoView());
        await page.waitForFunction(() => [...document.querySelectorAll("[data-home-updates] img")].every((img) => img.complete && img.naturalWidth > 0));
        await (await page.$("[data-home-updates]")).screenshot({ path: `${screenshots}/novita-${width}.png` });
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
