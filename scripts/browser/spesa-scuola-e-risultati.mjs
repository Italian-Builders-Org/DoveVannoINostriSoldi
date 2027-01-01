// /studi/spesa-scuola-e-risultati end to end at 390, 768 and 1280 px, in Italian and in English.
// Figures are recomputed here from the rows of the snapshot, not from the page's own libraries.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PAGE = "/studi/spesa-scuola-e-risultati";
await waitForServer(baseUrl, { readyPath: PAGE });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/spesa-scuola-e-risultati`;
mkdirSync(screenshots, { recursive: true });

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/scuola-risultati.json", import.meta.url), "utf8"));
const PROVE = [[8, "matematica"], [8, "italiano"], [13, "matematica"], [13, "italiano"]];
const riga = (tabella, ...chiavi) => data[tabella].rows.find((row) => chiavi.every((k, i) => row[i] === k));
const quote = (id) => PROVE.map(([grado, materia]) => riga("risultati", 2024, grado, materia, id)[5]);
const regioni = data.regioni.map(({ id, nome }) => {
  const [, , scuole, altro, comuni, province, , regione] = riga("spesa", 2024, id);
  const [tutti, statali] = [2, 3].map((i) => (2 * riga("alunni", 2023, id)[i] + riga("alunni", 2024, id)[i]) / 3);
  const euro = (milioni, alunni = tutti) => (milioni * 1e6) / alunni;
  return { id, nome, totale: euro(scuole + altro + comuni + province), stato: euro(scuole + altro), locali: euro(comuni + province), statali: euro(scuole, statali), regione: euro(regione), quote: quote(id), escs: riga("risultati", 2024, 8, "matematica", id)[6] };
});
const ordinate = [...regioni].sort((a, b) => b.totale - a.totale);
const it = (n, digits = 0) => n.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const pct = (n) => `${it(n, 1)}%`;
function legame(spesa, prova) {
  const x = regioni.map((r) => r[spesa]), y = regioni.map((r) => r.quote[prova]), media = (v) => v.reduce((a, b) => a + b) / v.length;
  const [mx, my] = [media(x), media(y)], cov = x.reduce((n, v, i) => n + (v - mx) * (y[i] - my), 0);
  return cov / Math.sqrt(x.reduce((n, v) => n + (v - mx) ** 2, 0) * y.reduce((n, v) => n + (v - my) ** 2, 0));
}
const flat = (text) => text.replace(/\s+/gu, " ").replaceAll("−", "-");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 400)}»`);
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const SPESE = ["totale", "stato", "locali", "statali"];

async function assertLayout(page, where) {
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll("main *")].filter((el) => {
      if (el.closest(".table-scroll, .segmented, .sr-only, nav, svg")) return false;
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
      suite: "spesa-scuola-e-risultati", label: `Spesa per la scuola ${width}px`, pathname: PAGE, width, expectedFailure,
      async validate(page) {
        const text = (selector) => page.$eval(selector, (el) => el.innerText);
        const celle = (selector) => page.$$eval(`${selector} tbody tr`, (rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent.replaceAll("−", "-"))));
        const premi = (gruppo, n) => page.$$eval("[data-grafico=regioni] .segmented", (groups, g, i) => groups[g].querySelectorAll("button")[i].click(), gruppo, n);
        await page.waitForFunction(() => { const el = document.querySelector("[data-grafico=regioni] select"); return el && Object.keys(el).some((key) => key.startsWith("__reactProps")); });
        await assertLayout(page, `pagina ${width}px`);

        has(await text("[data-stat=massima]"), `${it(ordinate[0].totale)} €`, "più alta");
        has(await text("[data-stat=minima]"), `${it(ordinate.at(-1).totale)} €`, "più bassa");
        has(await text("[data-stat=italia]"), pct(quote("IT")[0]), "Italia");
        assert.deepEqual(await celle("[data-regioni]"), ordinate.map((r) => [r.nome, ...[...SPESE, "regione"].map((k) => it(r[k])), ...r.quote.map(pct), it(r.escs, 2)]));
        assert.deepEqual((await celle("[data-legami]")).map((row) => row.slice(1)), SPESE.map((s) => PROVE.map((_, i) => it(legame(s, i), 2))));
        assert.deepEqual((await celle("[data-autonome]")).map((row) => row.slice(1)), data.autonome.map((t) => [`${it(t.spesaCpt)} milioni`, ...quote(t.id).map(pct)]));
        assert.equal((await celle("[data-pisa]")).length, 5);
        const barre = await page.$$eval("[data-barre] li", (rows) => rows.map((row) => [...row.querySelectorAll("b")].map((b) => b.getBoundingClientRect().width / row.querySelector("div").getBoundingClientRect().width)));
        barre.forEach(([stato, locali], i) => {
          assert.ok(Math.abs(stato - ordinate[i].stato / ordinate[0].totale) < 0.01, `${ordinate[i].nome}: barra dello Stato`);
          assert.ok(Math.abs(locali - ordinate[i].locali / ordinate[0].totale) < 0.01, `${ordinate[i].nome}: barra degli enti locali`);
        });

        // Every view of the chart: link, reading of a region and order of the dots on both axes.
        for (const [s, spesa] of SPESE.entries()) for (const [p] of PROVE.entries()) {
          await premi(0, s); await premi(1, p % 2); await premi(2, p < 2 ? 0 : 1);
          const r = regioni[(s * 4 + p) % 18];
          await page.select("#regione-scelta", r.id);
          await page.waitForSelector(`[data-lettura="${r.id}"]`);
          has(await text("[data-lettura]"), `${it(r[spesa])} €`, `${spesa} ${r.nome}`);
          has(await text("[data-lettura]"), pct(r.quote[p]), `prova ${p} ${r.nome}`);
          has(await text("[data-legame]"), `Legame fra le due misure: ${it(legame(spesa, p), 2)},`, `legame ${spesa} ${p}`);
          const posti = await page.$$eval("[data-punto]", (dots) => Object.fromEntries(dots.map((dot) => [dot.dataset.punto, [parseFloat(dot.style.left), parseFloat(dot.style.bottom)]])));
          for (const a of regioni) for (const b of regioni) {
            if (a[spesa] > b[spesa]) assert.ok(posti[a.id][0] > posti[b.id][0], `${spesa}: ${a.nome} a destra di ${b.nome}`);
            if (a.quote[p] > b.quote[p]) assert.ok(posti[a.id][1] > posti[b.id][1], `prova ${p}: ${a.nome} sopra ${b.nome}`);
          }
          assert.ok(Object.values(posti).flat().every((n) => n >= 0 && n <= 100), "punti fuori dal grafico");
          await assertLayout(page, `grafico ${spesa} ${p} ${width}px`);
        }
        await premi(0, 0); await premi(1, 0); await premi(2, 0);
        // A tap on a dot reads that region.
        await page.$eval("[data-grafico=regioni]", (el) => el.scrollIntoView({ block: "end", behavior: "instant" }));
        const box = await (await page.$('[data-punto="ITF2"]')).boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForSelector('[data-lettura="ITF2"]');

        const small = await page.$$eval("main figure button, main figure select, main nav a", (els) => els.filter((el) => el.getBoundingClientRect().height < 44).length);
        assert.equal(small, 0, "comandi sotto 44 px");
        await page.screenshot({ path: `${screenshots}/it-${width}.png`, fullPage: true });
        const nascoste = await page.$eval("[data-regioni]", (tabella) => { const area = tabella.parentElement; return area.scrollHeight - area.clientHeight; });
        assert.ok(nascoste <= 1, "regioni nascoste nella tabella completa");
        await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
        await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
        await assertLayout(page, `tema scuro ${width}px`);
        await page.screenshot({ path: `${screenshots}/scuro-${width}.png`, fullPage: true });

        // In English every state of the chart is translated.
        await page.goto(new URL(`${PAGE}?lang=en`, baseUrl), { waitUntil: "load" });
        for (const s of SPESE.keys()) {
          await page.waitForFunction(() => document.documentElement.lang === "en" && !document.documentElement.dataset.translating);
          await premi(0, s);
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 60))));
          const left = (await text("main")).split("\n").filter((line) => /\b(della|degli|delle|nel|non(?!-)|dal|spesa|scuola|scuole|alunno|alunni|regione|regioni|matematica|italiano|livello|risultati|legame|Stato|Comuni|milioni)\b/u.test(line));
          assert.deepEqual(left, [], "inglese: testi rimasti in italiano");
        }
        await page.screenshot({ path: `${screenshots}/en-${width}.png`, fullPage: true });
        await page.goto(new URL(`${PAGE}?lang=it`, baseUrl), { waitUntil: "load" });
      },
    });
    await runScenario(browser, {
      suite: "spesa-scuola-e-risultati", label: `Ultime novità in home ${width}px`, pathname: "/", width, expectedFailure,
      async validate(page) {
        const links = await page.$$eval("[data-home-updates] a", (els) => els.map((el) => el.getAttribute("href")));
        assert.equal(links.length, 3, "tre novità");
        assert.ok(links.includes(PAGE), "lo studio è fra le novità");
        await page.$eval("[data-home-updates]", (el) => el.scrollIntoView());
        await page.waitForFunction(() => [...document.querySelectorAll("[data-home-updates] img")].every((img) => img.complete && img.naturalWidth > 0));
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
console.log("spesa-scuola-e-risultati: cifre, tabelle, grafico, legami, inglese e impaginazione corretti a 390, 768 e 1280 px");
