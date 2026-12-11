// /spese/capodanno-piazza end to end at 390, 768 and 1280 px: layout without horizontal overflow,
// keyboard access to tables and CIG lists, no console errors, and headline figures equal to the
// committed snapshot (read here from the JSON, not from the page's own library).
// Screenshots of every width go to artifacts/browser/capodanno-piazza/ as evidence of the run.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PATH = "/spese/capodanno-piazza";
await waitForServer(baseUrl, { readyPath: PATH });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);

const snapshot = JSON.parse(readFileSync(new URL("../../src/content/studies/capodanno-piazza-2025.json", import.meta.url), "utf8"));
const lights = JSON.parse(readFileSync(new URL("../../src/content/studies/luminarie-natale-2025.json", import.meta.url), "utf8"));
const lightCigs = new Set(["comuni", "suspended"].flatMap((g) => lights[g].flatMap((c) => c.contracts.map((k) => k.cig))));
const int = (value) => new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" }).format(value);
const shots = path.join(defaultArtifactsDir(), "capodanno-piazza");
mkdirSync(shots, { recursive: true });

async function assertLayout(page, where) {
  for (const fraction of [0, 0.35, 0.7, 1]) {
    await page.evaluate((f) => window.scrollTo({ top: (document.documentElement.scrollHeight - window.innerHeight) * f, behavior: "instant" }), fraction);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const state = await page.evaluate(() => {
      const escaping = [...document.querySelectorAll("main *")].filter((el) => {
        if (el.closest(".table-scroll")) return false;
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height) return false;
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none") return false;
        return box.right > window.innerWidth + 1 || box.left < -1;
      }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`).slice(0, 5);
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, escaping };
    });
    assert.ok(state.overflow <= 1, `${where} ${fraction}: overflow orizzontale di ${state.overflow}px`);
    assert.deepEqual(state.escaping, [], `${where} ${fraction}: elementi fuori dalla pagina`);
  }
}

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      suite: "capodanno-piazza",
      label: `Capodanno in piazza ${width}px`,
      pathname: PATH,
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, `capodanno ${width}px`);
        assert.equal((await page.$$("h1")).length, 1, "la pagina deve avere un solo h1");
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        for (const id of ["classifica", "piccoli", "regioni", "sardegna", "olbia", "contratti", "voci", "sospesi", "esclusi", "metodo", "fonti"]) {
          assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
        }
        // Headline figures equal the snapshot.
        const stats = await page.$eval("header dl", (el) => el.innerText);
        assert.ok(stats.includes(int(snapshot.totals.includedContracts)), "numero di affidamenti diverso dallo snapshot");
        assert.ok(stats.includes(int(snapshot.totals.rankedComuni)), "numero di Comuni diverso dallo snapshot");
        // Every CIG link on the page points to ANAC and none was already counted for the Christmas lights.
        const cigs = await page.$$eval('main a[href*="dettaglio_cig"]', (as) => as.map((a) => new URL(a.href).searchParams.get("cig")));
        assert.ok(cigs.length > 20, "pochi link ai CIG");
        assert.deepEqual(cigs.filter((c) => lightCigs.has(c)), [], "CIG gia' contati nello studio luminarie");
        // Suspended Comuni never appear in the ranking tables.
        const rankedIstat = new Set(await page.$$eval("#classifica tr[data-istat], #piccoli tr[data-istat]", (rows) => rows.map((r) => r.dataset.istat)));
        for (const c of snapshot.suspended) assert.ok(!rankedIstat.has(c.istat), `${c.name} sospeso ma in classifica`);
        // The region table shows how many Comuni stand behind each figure.
        const regionRows = await page.$$eval("#regioni tbody tr", (rows) => rows.map((r) => r.innerText));
        assert.equal(regionRows.length, 20);
        assert.ok(regionRows.every((r) => / su /u.test(r)), "manca il numero di Comuni accanto a una regione");
        // Keyboard: the ranking table is focusable and a CIG list opens with Enter.
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.focus("#classifica [role=region]");
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("role")), "region");
        await page.keyboard.press("Tab");
        const focused = await page.evaluate(() => document.activeElement?.tagName);
        assert.equal(focused, "SUMMARY", "il primo elenco di CIG non riceve il focus");
        await page.keyboard.press("Enter");
        assert.ok(await page.$eval("#classifica details", (d) => d.open), "l'elenco dei CIG non si apre con Invio");
        await page.screenshot({ path: path.join(shots, `capodanno-${width}.png`), fullPage: width !== 1280 });
      },
    });
  }

  await runScenario(browser, {
    suite: "capodanno-piazza",
    label: "Archivio studi e luminarie rimandano al Capodanno",
    pathname: "/studi",
    width: 1280,
    expectedFailure,
    async validate(page) {
      assert.ok(await page.$('#capodanno-piazza a[href="/spese/capodanno-piazza"]'), "manca la scheda nell'archivio studi");
    },
  });
  await runScenario(browser, {
    suite: "capodanno-piazza",
    label: "Luminarie rimanda al Capodanno",
    pathname: "/spese/luminarie-natale",
    width: 390,
    expectedFailure,
    async validate(page) {
      assert.ok(await page.$('main a[href="/spese/capodanno-piazza"]'), "manca il rimando dalle luminarie");
    },
  });
} finally {
  await closeBrowser(browser);
}
