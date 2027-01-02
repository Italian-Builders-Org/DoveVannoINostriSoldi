// /debito/enti-territoriali end to end at 390, 768 and 1280 px.
// Figures are recomputed here from the rows of the snapshot, not from the page's own libraries.
// Needs src/data/generated/enti-debito.json (written by scripts/etl/enti_debito.py).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PAGE = "/debito/enti-territoriali";
await waitForServer(baseUrl, { readyPath: PAGE });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/debito-enti-territoriali`;
mkdirSync(screenshots, { recursive: true });

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/enti-debito.json", import.meta.url), "utf8"));
const table = ({ columns, rows }) => rows.map((row) => Object.fromEntries(columns.map((key, i) => [key, row[i]])));
const enti = table(data.enti), pagamenti = table(data.pagamenti), dettaglio = table(data.dettaglio);
const gruppo = Object.fromEntries(data.voci.map((v) => [v.codice, v.gruppo])), tipoVoce = Object.fromEntries(data.voci.map((v) => [v.codice, v.tipo]));
const anno = data.periodi.filter((p) => p.completo).at(-1).anno, parziale = data.periodi.find((p) => !p.completo).anno;
const it = (value, digits = 0) => value.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const flat = (text) => text.replace(/\s+/gu, " ").replaceAll("−", "-");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 300)}»`);
/** Cents of a group in a year; null when the source has no rows. */
const somma = (g, a, ids = null, voce = null) => {
  const rows = dettaglio.filter((r) => gruppo[r.codice] === g && r.anno === a && (!ids || ids.has(r.ente)) && (!voce || tipoVoce[r.codice] === voce));
  return rows.length ? rows.reduce((t, r) => t + r.centesimi, 0) : null;
};
const totale = (a, ids = null) => pagamenti.filter((r) => r.anno === a && (!ids || ids.has(r.ente))).reduce((t, r) => t + r.totale, 0);
const quota = (g, a, ids = null) => `${it((100 * somma(g, a, ids)) / totale(a, ids), 1)} €`;
const attivi = (a) => enti.filter((e) => pagamenti.some((r) => r.ente === e.id && r.anno === a));
const ownError = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const hydrated = (page, selector) => page.waitForFunction((s) => {
  const el = document.querySelector(s);
  return Boolean(el && Object.keys(el).some((key) => key.startsWith("__reactProps")));
}, {}, selector);
async function assertLayout(page, where) {
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll("main *")].filter((el) => {
      if (el.closest(".table-scroll, .sr-only, nav")) return false;
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && (box.right > innerWidth + 1 || box.left < -1);
    }).map((el) => `${el.tagName}.${String(el.getAttribute("class")).slice(0, 40)}`).slice(0, 5),
    // Text wider than its own box is not seen by the check above.
    cut: [...document.querySelectorAll("[data-scheda] li strong, [data-quote] li strong, [data-voci] li strong")].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
    h1: document.querySelectorAll("h1").length,
    text: document.querySelector("main").innerText,
  }));
  assert.ok(state.overflow <= 1, `${where}: overflow orizzontale di ${state.overflow}px`);
  assert.deepEqual(state.escaping, [], `${where}: elementi fuori dallo schermo`);
  assert.deepEqual(state.cut, [], `${where}: importi fuori dalla colonna`);
  assert.equal(state.h1, 1, `${where}: un solo h1`);
  assert.doesNotMatch(state.text, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, `${where}: valore non formattato`);
}

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      suite: "debito-enti-territoriali", label: `Debito degli enti ${width}px`, pathname: PAGE, width, expectedFailure: ownError,
      async validate(page) {
        const text = (selector) => page.$eval(selector, (el) => el.innerText);
        const choose = (group, name) => page.$$eval(`[role=group][aria-label="${group}"] button`, (buttons, wanted) => buttons.find((b) => b.textContent === wanted).click(), name);
        const until = (selector, needle) => page.waitForFunction((s, n) => document.querySelector(s)?.innerText.replace(/\s+/gu, " ").includes(n), {}, selector, needle);
        const mostrati = () => page.$$eval("[data-riga]", (els) => els.map((el) => el.dataset.riga));
        await assertLayout(page, `pagina ${width}px`);

        // What is missing is said before any figure; interest and loans are never added up.
        const main = flat(await text("main"));
        assert.ok(main.indexOf("società partecipate") < main.indexOf("Interessi pagati nel"), "il perimetro va detto prima delle cifre");
        for (const g of ["interessi", "rimborsi"]) {
          has(await text(`[data-stat=${g}]`), it(somma(g, anno) / 1e11, 1), `totale ${g}`);
          const figura = flat(await text(`[data-quote=${g}]`));
          for (const tipi of [["regione", "provincia-autonoma"], ["provincia", "consorzio"], ["citta-metropolitana"]]) {
            has(figura, quota(g, anno, new Set(enti.filter((e) => tipi.includes(e.tipo)).map((e) => e.id))), `quota ${g} ${tipi[0]}`);
          }
          has(await text(`[data-voci=${g}]`), it(somma(g, anno, null, "derivati") / 1e8, 1), `derivati ${g}`);
        }
        const insieme = it((somma("interessi", anno) + somma("rimborsi", anno)) / 1e11, 1);
        assert.ok(!main.includes(`${insieme} miliardi`), "interessi e rimborsi non si sommano");

        // The list is alphabetical inside each kind of authority, in every period.
        const esplora = "[data-esplora]";
        await hydrated(page, `${esplora} button`);
        assert.deepEqual(await mostrati(), attivi(anno).slice(0, 12).map((e) => e.id));
        assert.equal((await page.$$(`${esplora} thead button`)).length, 0, "nessun ordine per importo");

        // Search from the keyboard: the first result opens with Enter.
        await page.focus(`${esplora} input[type=search]`);
        await page.keyboard.type("bresc");
        await page.keyboard.press("Enter");
        const brescia = new Set(["p_bs"]);
        await page.waitForSelector('[data-scheda="p_bs"]');
        for (const g of ["interessi", "rimborsi"]) {
          has(await text(`[data-gruppo=${g}]`), quota(g, anno, brescia), `Brescia ${g}`);
          for (const { anno: a } of data.periodi) has(await text("[data-anni]"), quota(g, a, brescia), `Brescia ${g} ${a}`);
        }
        assert.ok(page.url().endsWith("?ente=p_bs"), page.url());
        assert.equal(await page.$eval("[data-scheda] a", (a) => a.getAttribute("href")), "/enti/p_bs");

        // The year still open is called partial wherever it is chosen.
        await choose("Periodo", `${parziale} parziale`);
        await until("[data-periodo]", "anno non concluso");
        await until("[data-gruppo=interessi]", quota("interessi", parziale, brescia));
        await choose("Periodo", String(anno));

        // No rows in the source is not a zero.
        const senza = enti.find((e) => e.ipa && totale(anno, new Set([e.id])) > 0 && somma("interessi", anno, new Set([e.id])) === null);
        await page.goto(new URL(`${PAGE}?ente=${senza.id}`, baseUrl), { waitUntil: "domcontentloaded" });
        await page.waitForSelector(`[data-scheda="${senza.id}"]`);
        has(await text("[data-gruppo=interessi]"), "Nessun pagamento registrato", senza.nome);
        has(await text("[data-anni]"), "n.d.", senza.nome);

        // An authority born or closed along the way is listed only in its own years.
        const cessato = enti.find((e) => !e.ipa);
        await choose("Tipo di ente", "Province");
        await page.$$eval(`${esplora} button`, (buttons) => buttons.find((b) => b.textContent.startsWith("Mostra tutti")).click());
        const province = (a) => attivi(a).filter((e) => ["provincia", "consorzio"].includes(e.tipo)).map((e) => e.id);
        await page.waitForFunction((n) => document.querySelectorAll("[data-riga]").length === n, {}, province(anno).length);
        assert.ok((await mostrati()).includes(cessato.id));
        await choose("Periodo", `${parziale} parziale`);
        await page.waitForFunction((n) => document.querySelectorAll("[data-riga]").length === n, {}, province(parziale).length);
        assert.ok(!(await mostrati()).includes(cessato.id), `${cessato.nome}: ente cessato nel ${parziale}`);
        await page.focus(`${esplora} input[type=search]`);
        await page.keyboard.type("zzzz");
        await until(esplora, "Nessun ente con questo nome");
        await assertLayout(page, `esplora ${width}px`);

        // An unknown address falls back to the first authority.
        await page.goto(new URL(`${PAGE}?ente=p_bs`, baseUrl), { waitUntil: "domcontentloaded" });
        await page.waitForSelector('[data-scheda="p_bs"]');
        await page.screenshot({ path: `${screenshots}/pagina-${width}.png`, fullPage: true });
        await page.goto(new URL(`${PAGE}?ente=zzz`, baseUrl), { waitUntil: "domcontentloaded" });
        await hydrated(page, `${esplora} button`);
        assert.equal(await page.$eval("[data-scheda]", (el) => el.dataset.scheda), enti[0].id);
      },
    });
    await runScenario(browser, {
      suite: "debito-enti-territoriali", label: `Collegamento dalla scheda ente ${width}px`, pathname: "/enti/p_bs", width, expectedFailure: ownError,
      async validate(page) {
        assert.ok(await page.$(`a[href="${PAGE}?ente=p_bs"]`), "manca il collegamento dalla scheda");
      },
    });
    await runScenario(browser, {
      suite: "debito-enti-territoriali", label: `Ultime novità in home ${width}px`, pathname: "/", width, expectedFailure: ownError,
      async validate(page) {
        const links = await page.$$eval("[data-home-updates] a", (els) => els.map((el) => el.getAttribute("href")));
        assert.equal(links.length, 3, "tre novità");
        assert.ok(links.includes(PAGE), "manca la pagina tra le novità");
        await page.$eval("[data-home-updates]", (el) => el.scrollIntoView());
        await page.waitForFunction(() => [...document.querySelectorAll("[data-home-updates] img")].every((img) => img.complete && img.naturalWidth > 0));
        await (await page.$("[data-home-updates]")).screenshot({ path: `${screenshots}/novita-${width}.png` });
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
