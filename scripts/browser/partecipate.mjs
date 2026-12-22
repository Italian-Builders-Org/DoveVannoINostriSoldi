// Società partecipate end to end: studio, ricerca (anche senza risultati) e scheda, nei due temi.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/studi/societa-partecipate" });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);

async function assertPagina(page, dove, vuota = false) {
  const stato = await page.evaluate(() => {
    const colore = (token) => {
      const el = document.createElement("i");
      el.style.background = token.startsWith("--") ? `var(${token})` : token;
      document.body.append(el);
      const c = getComputedStyle(el).backgroundColor;
      el.remove();
      return c;
    };
    const ammessi = ["--chart-data-primary", "--chart-map-1", "--chart-map-2", "--chart-map-3", "--chart-map-4", "--chart-map-5", "--color-raised", "--color-neutral-200", "--chart-context", "--chart-negative", "--chart-data-track", "--color-neutral-400", "--color-divider", "--color-text",
      // Le bolle dei contratti ripetuti: stessi due colori, semitrasparenti.
      ...["--chart-data-primary", "--chart-context"].map((t) => `color-mix(in srgb, var(${t}) 62%, transparent)`)].map(colore);
    const segni = [...document.querySelectorAll("[data-chart] *, main ol *")].filter((el) => !el.closest("table, svg, a, button") && !el.textContent.trim());
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      segni: segni.filter((el) => getComputedStyle(el).backgroundColor === ammessi[0]).length,
      testo: document.querySelector("main").innerText,
      fuoriPalette: segni.map((el) => getComputedStyle(el).backgroundColor).filter((c) => c !== "rgba(0, 0, 0, 0)" && !ammessi.includes(c)).slice(0, 3),
    };
  });
  assert.ok(stato.overflow <= 1, `${dove}: overflow orizzontale di ${stato.overflow}px`);
  assert.doesNotMatch(stato.testo, /\bNaN\b|\bundefined\b|\bnull\b|Infinity|—/u, `${dove}: valore non formattato`);
  assert.ok(vuota || stato.segni > 0, `${dove}: nessun segno di grafico trovato, controllo dei colori a vuoto`);
  assert.deepEqual(stato.fuoriPalette, [], `${dove}: colori fuori dalla palette del sito`);
}

try {
  for (const width of [390, 768, 1280]) {
    for (const theme of ["light", "dark"]) {
      const comune = {
        suite: "partecipate",
        width,
        expectedFailure,
        async afterNavigate(page) {
          await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
          await page.waitForFunction((atteso) => document.documentElement.dataset.theme === atteso, {}, theme);
        },
      };
      await runScenario(browser, {
        ...comune,
        label: `Studio partecipate ${width}px ${theme}`,
        pathname: "/studi/societa-partecipate",
        async validate(page) {
          await assertPagina(page, "studio");
          // Ogni voce dell'indice porta a una sezione esistente.
          const rotti = await page.$$eval(".page-index a", (as) => as.map((a) => a.hash).filter((h) => !document.querySelector(h)));
          assert.deepEqual(rotti, [], "voci dell'indice senza sezione");
          // Ogni regione colorata ha il suo valore anche in testo, senza passare il puntatore.
          const mappa = await page.$$eval('[data-chart="perdite-regioni"] path title', (ts) => ts.map((t) => t.textContent).sort());
          await page.focus('[data-chart="perdite-regioni"] summary');
          await page.keyboard.press("Enter");
          const elenco = await page.$$eval('[data-chart="perdite-regioni"] tbody tr', (rs) => rs.map((r) => {
            const [nome, ricorrenti, osservate, quota] = [...r.cells].map((c) => c.innerText.trim());
            return `${nome}: ${ricorrenti} società su ${osservate} (${quota})`;
          }).sort());
          assert.equal(mappa.length, 20, "regioni mancanti nella mappa");
          assert.deepEqual(elenco, mappa, "l'elenco delle regioni non coincide con la mappa");
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "overflow con l'elenco delle regioni aperto");
          await page.focus("main details summary");
          await page.keyboard.press("Enter");
          assert.equal(await page.$eval("main details", (d) => d.open), true, "dettaglio non apribile da tastiera");
        },
      });
      await runScenario(browser, {
        ...comune,
        label: `Ricerca partecipate ${width}px ${theme}`,
        pathname: "/partecipazioni/societa",
        async validate(page) {
          await assertPagina(page, "ricerca");
          await page.focus('main input[name="q"]');
          await page.keyboard.type("atac");
          await Promise.all([page.waitForNavigation(), page.keyboard.press("Enter")]);
          assert.equal(await page.$eval("main ol h2 a", (a) => a.textContent), "ATAC Roma", "la ricerca da tastiera non trova ATAC");
          assert.match(await page.$eval('meta[name="robots"]', (m) => m.content), /noindex/u, "ricerca filtrata indicizzabile");
        },
      });
      await runScenario(browser, {
        ...comune,
        label: `Ricerca vuota ${width}px ${theme}`,
        pathname: "/partecipazioni/societa?q=zzzzqx",
        async validate(page) {
          await assertPagina(page, "ricerca vuota", true);
          assert.match(await page.$eval("main", (m) => m.innerText), /Nessuna società con questi criteri/u);
        },
      });
      await runScenario(browser, {
        ...comune,
        label: `Scheda ATAC ${width}px ${theme}`,
        pathname: "/partecipazioni/societa/06341981006",
        async validate(page) {
          await assertPagina(page, "scheda");
          assert.equal(await page.$eval("h1", (h) => h.textContent), "ATAC Roma");
        },
      });
    }
  }
} finally {
  await closeBrowser(browser);
}
