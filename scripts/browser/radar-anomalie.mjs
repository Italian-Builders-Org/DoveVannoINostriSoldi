// Radar anomalie end to end, con dati veri: serve un server che legga la fonte dei salti (database o
// DVNS_APPALTI_CONCORRENZA_FIXTURE_DIR). Senza dati la pagina dice "Dati non disponibili" e il test fallisce.
import assert from "node:assert/strict";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const PAGE = "/controlli/radar-anomalie";
await waitForServer(defaultBaseUrl(), { readyPath: PAGE });
const browser = await launchBrowser();
// Basemap and analytics hosts may be unreachable where the test runs: not the page's failure.
const expectedFailure = (failure) => /googletagmanager|openfreemap|ERR_TUNNEL_CONNECTION_FAILED|ERR_ABORTED/u.test(failure);
const numero = (testo) => Number(testo.replaceAll(".", ""));

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      suite: "radar-anomalie", label: `Radar anomalie ${width}px`, pathname: PAGE, width, expectedFailure,
      async validate(page) {
        const larghezza = async (dove) => assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `overflow: ${dove}`);
        await larghezza("pagina");
        // I totali in alto devono tornare con la tabella anno per anno.
        const totali = (await page.$$eval("main dl dd", (els) => els.slice(0, 3).map((e) => e.textContent.trim()))).map(numero);
        await page.focus("#anni-title ~ details summary");
        await page.keyboard.press("Enter");
        const righe = await page.$$eval("#anni-title ~ details tbody tr", (rs) => rs.map((r) => [...r.querySelectorAll("td")].map((c) => c.innerText.trim())));
        const somma = (i) => righe.reduce((s, r) => s + numero(r[i]), 0);
        assert.equal(righe.length, 15, "anni dal 2010 al 2024");
        assert.deepEqual(totali, [somma(0) + somma(1), somma(0), somma(2)]);
        // Ogni impresa si sceglie da tastiera e la scheda porta fonte, avviso e testo completo.
        const imprese = await page.$$('ol[aria-label="Scegli un\'impresa"] button');
        assert.ok(imprese.length > 0, "nessuna impresa");
        for (const impresa of imprese) {
          const nome = await impresa.$eval("span:not([aria-hidden])", (e) => e.textContent.trim());
          await impresa.focus();
          await page.keyboard.press("Enter");
          await page.waitForFunction((n) => document.querySelector("article h3")?.textContent === n, {}, nome);
          const scheda = await page.$eval("article", (a) => ({ testo: a.innerText, link: [...a.querySelectorAll("a")].map((l) => l.href) }));
          assert.doesNotMatch(scheda.testo, /\bNaN\b|\bundefined\b|\bnull\b| \| |—/u, nome);
          assert.ok(scheda.link.every((l) => l.startsWith("https://")), `${nome}: link non https`);
          assert.ok(scheda.link.some((l) => l.startsWith("https://ted.europa.eu/it/notice/")), `${nome}: manca l'avviso europeo`);
          // Un importo di gruppo non deve sembrare tutto dell'impresa.
          if (/insieme a/u.test(scheda.testo)) assert.match(scheda.testo, /di tutto il gruppo/u, nome);
          await larghezza(nome);
          const immagini = await page.$$("article img");
          for (const img of immagini) {
            await img.evaluate((i) => i.scrollIntoView());
            await page.waitForFunction((i) => i.complete && i.naturalWidth > 0, { timeout: 10_000 }, img);
          }
        }
        await page.screenshot({ path: `${defaultArtifactsDir()}/radar-anomalie-${width}.png`, fullPage: true });
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
