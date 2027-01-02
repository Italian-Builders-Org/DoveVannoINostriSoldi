// DVNS Appalti end to end at 375x812 and 1280 px.
// Serve un server con i dati: in locale DVNS_APPALTI_LOCAL_DATABASE_URL verso un PostgreSQL
// con lo schema di scripts/etl/dvns_appalti_2025_schema.sql. Nessuna cifra è fissata qui:
// contratti, imprese ed enti si raggiungono seguendo i collegamenti delle pagine.
//   DVNS_BASE_URL=http://127.0.0.1:3000 node scripts/browser/dvns-appalti.mjs
// Facoltativi, per scegliere gli esempi: DVNS_APPALTI_IMPRESA, DVNS_APPALTI_ENTE, DVNS_APPALTI_ESCLUSO.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, delay, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/appalti" });
const out = `${defaultArtifactsDir()}/dvns-appalti`;
mkdirSync(out, { recursive: true });
const browser = await launchBrowser();
const esiti = [];
const ownError = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const FORM = 'form[aria-label="Cerca negli appalti"]';
const APRI = `${FORM} button[aria-haspopup="dialog"]`;

const hydrated = (page, selector) => page.waitForFunction((s) => {
  const el = document.querySelector(s);
  return Boolean(el && Object.keys(el).some((key) => key.startsWith("__reactProps")));
}, { timeout: 30_000 }, selector);
const go = async (page, path) => {
  const r = await page.goto(new URL(path, baseUrl).href, { waitUntil: "networkidle2", timeout: 60_000 });
  assert.ok([200, 304].includes(r.status()), `${path}: ${r.status()}`);
};
const urlHas = (page, part) => page.waitForFunction((p) => decodeURIComponent(location.href).includes(p), { timeout: 30_000 }, part);
const click = async (page, selector) => { await page.$eval(selector, (el) => el.scrollIntoView({ block: "center", behavior: "instant" })); await page.click(selector); };

async function layout(page, where, scope = "main") {
  const state = await page.evaluate((scope) => {
    const scrolls = (el) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (["auto", "scroll", "hidden"].includes(getComputedStyle(p).overflowX)) return true;
      }
      return false;
    };
    const root = document.querySelector(scope);
    const all = [...root.querySelectorAll("*")].filter((el) => !el.closest(".sr-only, dialog:not([open]), details:not([open]) > :not(summary)"));
    const seen = all.map((el) => [el, el.getBoundingClientRect()]).filter(([, b]) => b.width > 0 && b.height > 0);
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      escaping: seen.filter(([el, b]) => (b.right > innerWidth + 1 || b.left < -1) && !scrolls(el)).map(([el]) => `${el.tagName}.${String(el.className).slice(0, 50)}`).slice(0, 5),
      small: seen.filter(([el, b]) => el.matches("button, select, summary, .btn, .segmented > a") && b.height < 43.5).map(([el, b]) => `${el.textContent.trim().slice(0, 30)} ${Math.round(b.height)}`).slice(0, 5),
      h1: document.querySelectorAll("h1").length,
      text: root.innerText,
    };
  }, scope);
  assert.ok(state.overflow <= 1, `${where}: overflow orizzontale di ${state.overflow}px`);
  assert.deepEqual(state.escaping, [], `${where}: elementi fuori dallo schermo`);
  assert.deepEqual(state.small, [], `${where}: comandi più bassi di 44px`);
  assert.equal(state.h1, 1, `${where}: un solo h1`);
  assert.doesNotMatch(state.text, /\bNaN\b|\bundefined\b|\bnull\b|Infinity|Dati non disponibili in questo momento/u, `${where}: valore mancante`);
  return state.text;
}

async function shot(page, name, width) {
  // Scorre la pagina perché le mappe pigre si carichino.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 80)); }
    await new Promise((r) => setTimeout(r, 400));
    scrollTo({ top: 0, behavior: "instant" });
  });
  await page.waitForNetworkIdle({ idleTime: 300, timeout: 10_000 }).catch(() => {});
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.screenshot({ path: `${out}/${name}-${width}.png` });
  await page.screenshot({ path: `${out}/${name}-${width}-intera.png`, fullPage: true });
}

const scenario = (label, width, pathname, validate) => runScenario(browser, {
  suite: "dvns-appalti", label: `${label} ${width}px`, pathname, width, expectedFailure: ownError, waitUntil: "networkidle2",
  afterNavigate: (page) => page.setViewport({ width, height: width < 600 ? 812 : 900, hasTouch: width < 1100, isMobile: width <= 390 }),
  validate: async (page) => { await validate(page); esiti.push(`${label} ${width}px`); },
});

try {
  for (const width of [375, 1280]) {
    let impresa, ente;
    await scenario("Panoramica", width, "/appalti", async (page) => {
      await layout(page, "panoramica");
      assert.match(await page.$eval('[data-kpi="valore"]', (el) => el.textContent), /\d/);
      impresa = process.env.DVNS_APPALTI_IMPRESA ?? await page.$eval('main a[href^="/appalti/operatori/op-"]', (a) => a.getAttribute("href"));
      ente = process.env.DVNS_APPALTI_ENTE ?? await page.$eval('main a[href^="/enti/"]', (a) => a.getAttribute("href"));
      await shot(page, "panoramica", width);
      const tab = (i) => `[aria-label="Dividi per"] > button:nth-child(${i})`;
      await hydrated(page, tab(1));
      for (const i of [2, 3, 4, 5]) {
        await click(page, tab(i));
        await page.waitForSelector(`${tab(i)}[aria-pressed="true"]`);
        if (i === 4) await page.waitForSelector("#dove svg path", { timeout: 15_000 });
        await layout(page, `ripartizione ${i}`);
        if (i >= 4) await (await page.$("#dove")).screenshot({ path: `${out}/panoramica-${i === 4 ? "regioni" : "mesi"}-${width}.png` });
      }
      await page.focus(tab(1));
      await page.keyboard.press("Enter");
      await page.waitForSelector(`${tab(1)}[aria-pressed="true"]`);
      await page.type("#appalti-q", "servizio");
      await Promise.all([page.waitForNavigation({ waitUntil: "networkidle2" }), page.keyboard.press("Enter")]);
      assert.match(page.url(), /\/appalti\/cerca\?q=servizio/);
      assert.ok(await page.$("[data-contratto]"), "nessun risultato per «servizio»");
    });

    await scenario("Ricerca e contratto", width, "/appalti/cerca", async (page) => {
      await layout(page, "ricerca");
      await shot(page, "cerca", width);
      await hydrated(page, APRI);
      // La barra resta in vista scorrendo.
      await page.evaluate(() => scrollTo({ top: 1500, behavior: "instant" }));
      await delay(100);
      const top = await page.$eval(FORM, (el) => el.getBoundingClientRect().top);
      assert.ok(top >= 40 && top < 120, `barra di ricerca a ${top}px`);
      await page.focus(APRI);
      await page.keyboard.press("Enter");
      await page.waitForSelector("dialog[open]");
      await delay(300);
      const box = await page.$eval("dialog[open]", (d) => { const b = d.getBoundingClientRect(); return { bottom: b.bottom, width: b.width, h: innerHeight }; });
      assert.ok(Math.abs(box.bottom - box.h) < 2, "il pannello dei filtri non tocca il fondo");
      if (width < 600) assert.equal(Math.round(box.width), width);
      await layout(page, "filtri");
      await page.screenshot({ path: `${out}/cerca-filtri-${width}.png` });
      await page.keyboard.press("Escape");
      await page.waitForSelector("dialog:not([open])");
      await page.click(APRI);
      await page.click('dialog input[name="settore"][value="SERVIZI"]');
      await page.click('dialog button[type="submit"]');
      await urlHas(page, "settore=SERVIZI");
      await page.waitForSelector('[aria-label="Filtri attivi"] a');
      assert.doesNotMatch(page.url(), /anno=|q=/, "parametri vuoti nell'indirizzo");
      await layout(page, "ricerca filtrata");
      await shot(page, "cerca-filtrata", width);
      await click(page, 'a[rel="next"]');
      await urlHas(page, "pagina=2");
      await page.waitForSelector('a[rel="prev"]');

      const cig = await page.$eval("[data-contratto]", (el) => el.dataset.contratto);
      await click(page, "[data-contratto] h3 a");
      await urlHas(page, `/appalti/contratti/${cig}`);
      await page.waitForSelector("[data-sintesi]");
      await layout(page, "contratto");
      assert.ok(await page.$(`main a[href*="dettaglio_cig/?cig=${cig}"]`), "manca il collegamento ad ANAC");
      await hydrated(page, "[data-info-tooltip] button");
      await page.focus("[data-info-tooltip] button");
      await page.waitForSelector('[role="tooltip"][data-open="true"]');
      await page.keyboard.press("Escape");
      await click(page, "main details > summary");
      await layout(page, "dati tecnici");
      await shot(page, "contratto", width);

      await go(page, `/appalti/cerca?q=${cig.toLowerCase()}`);
      assert.ok(page.url().endsWith(`/appalti/contratti/${cig}`), "un CIG esatto apre il contratto");
      await go(page, "/appalti/cerca?q=zzqxwv");
      assert.match(await layout(page, "nessun risultato"), /Nessun risultato/);
      await go(page, "/appalti/cerca?tipo=imprese");
      await layout(page, "imprese");
      await shot(page, "cerca-imprese", width);
      await go(page, "/appalti/cerca?tipo=enti");
      await layout(page, "enti");
      await go(page, "/appalti/cerca?anomalia=esclusi");
      await go(page, process.env.DVNS_APPALTI_ESCLUSO ?? await page.$eval("[data-contratto] a", (a) => a.getAttribute("href")));
      assert.match(await layout(page, "contratto escluso"), /Importo escluso dai totali/);
      await shot(page, "contratto-escluso", width);
    });

    await scenario("Analisi", width, "/appalti/affidamenti-ripetuti", async (page) => {
      assert.match(await layout(page, "ripetuti"), /segnali statistici da verificare/);
      await shot(page, "affidamenti-ripetuti", width);
      await hydrated(page, APRI);
      await click(page, '[aria-label="Ordina i casi per"] a[href*="ordine=valore"]');
      await urlHas(page, "ordine=valore");
      await page.waitForSelector('[aria-current="page"][href*="ordine=valore"]');
      for (const v of ["concentrazione", "offerta-unica", "importi-anomali", "metodo"]) {
        await go(page, `/appalti/${v}`);
        await shot(page, v, width);
        if (["concentrazione", "offerta-unica"].includes(v)) assert.ok(await page.$("#regioni svg path"), `${v}: mappa assente`);
        await page.$$eval("main details", (ds) => ds.forEach((d) => { d.open = true; }));
        await layout(page, v);
      }
    });

    await scenario("Pagine esistenti", width, impresa, async (page) => {
      await layout(page, "impresa", "[data-dvns-appalti]");
      await shot(page, "impresa", width);
      await go(page, ente);
      await layout(page, "ente", "[data-dvns-appalti]");
      await shot(page, "ente", width);
      await go(page, "/appalti/operatori");
      await layout(page, "operatori", "[data-dvns-appalti]");
      await shot(page, "operatori", width);
      for (const [p, to] of [["procedure", "/appalti"], ["concorrenza", "/appalti/offerta-unica"], ["senza-gara", "/appalti/affidamenti-ripetuti"]]) {
        await go(page, `/appalti/${p}`);
        assert.ok(await page.$(`main a[href="${to}"]`), `${p}: manca il rimando`);
        await page.screenshot({ path: `${out}/${p}-${width}.png` });
      }
    });
  }
  for (const [p, status] of [["/appalti/contratti/non-valido", 404], ["/appalti/contratti/0000000000", 404], ["/appalti/anni/1999", 404], ["/appalti/anni/2025/metodo", 308]]) {
    assert.equal((await fetch(new URL(p, baseUrl), { redirect: "manual" })).status, status, p);
  }
  esiti.push("404 e redirect");
} finally {
  await closeBrowser(browser);
  let revisione = "sconosciuta";
  try { revisione = execSync("git rev-parse HEAD").toString().trim(); } catch { /* fuori da un checkout */ }
  writeFileSync(`${out}/esito.json`, JSON.stringify({ comando: "node scripts/browser/dvns-appalti.mjs", base: baseUrl.origin, revisione, superati: esiti }, null, 2));
}
