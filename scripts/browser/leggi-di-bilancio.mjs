// /studi/leggi-di-bilancio end to end at 390, 768 and 1280 px: no horizontal overflow, no console
// errors, every cell of the table equal to the committed snapshot (counted here from the JSON),
// filters, keyboard movement, the list of commi and its links.
// Screenshots go to artifacts/browser/leggi-di-bilancio/.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PATH = "/studi/leggi-di-bilancio";
await waitForServer(baseUrl, { readyPath: PATH });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const snapshot = JSON.parse(readFileSync(new URL("../../src/data/generated/leggi-di-bilancio.json", import.meta.url), "utf8"));
const int = (value) => new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" }).format(value);
const shots = path.join(defaultArtifactsDir(), "leggi-di-bilancio");
mkdirSync(shots, { recursive: true });

const count = (keep) => {
  const cells = {};
  for (const r of snapshot.richiami.filter(keep)) cells[`${r.da}-${r.verso}`] = (cells[`${r.da}-${r.verso}`] ?? 0) + 1;
  return cells;
};
const cells = (page) => page.$$eval("[data-cella]", (all) => Object.fromEntries(all.filter((b) => b.textContent).map((b) => [b.dataset.cella, Number(b.textContent)])));
const filterBy = (page, label) => page.$$eval("[data-matrice] [role='group'] button", (all, text) => all.find((b) => b.textContent === text).click(), label);
const panel = (page) => page.$eval("[data-pannello]", (el) => el.innerText);
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

async function assertLayout(page, where) {
  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((f) => window.scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * f, behavior: "instant" }), fraction);
    await settle();
    const state = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      escaping: [...document.querySelectorAll("main *")].filter((el) => {
        if (el.closest(".table-scroll")) return false;
        const box = el.getBoundingClientRect();
        return box.width > 1 && box.height > 1 && (box.right > innerWidth + 1 || box.left < -1);
      }).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}`).slice(0, 5),
    }));
    assert.ok(state.overflow <= 1, `${where} ${fraction}: overflow orizzontale di ${state.overflow}px`);
    assert.deepEqual(state.escaping, [], `${where} ${fraction}: elementi fuori dalla pagina`);
  }
}

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      suite: "leggi-di-bilancio", label: `Leggi di bilancio ${width}px`, pathname: PATH, width, expectedFailure,
      async validate(page) {
        await assertLayout(page, `${width}px`);
        assert.equal((await page.$$("h1")).length, 1);
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        for (const id of ["mappa", "commi", "azioni", "ricorrenti", "storie", "metodo"]) assert.ok(await page.$(`section#${id} h2`), `manca ${id}`);

        const citing = new Set(snapshot.richiami.map((r) => `${r.da}.${r.art}.${r.comma}`)).size;
        const total = snapshot.leggi.reduce((all, l) => all + l.commi, 0);
        const stats = await page.$$eval("main header dd", (all) => all.map((el) => el.textContent));
        assert.deepEqual(stats.slice(0, 2), [int(total), int(citing)]);

        // The table is the snapshot, with and without filters.
        assert.deepEqual(await cells(page), count(() => true));
        await filterBy(page, "Spostano soldi");
        await settle();
        assert.deepEqual(await cells(page), count((r) => r.azioni.some((a) => a === "aumenta" || a === "riduce")));
        await filterBy(page, "Citano soltanto");
        await settle();
        assert.deepEqual(await cells(page), count((r) => r.azioni.length === 0));
        await filterBy(page, "Tutti");
        await settle();

        // One tab stop; arrows move, and stop at the edge.
        assert.equal((await page.$$("[data-cella][tabindex='0']")).length, 1);
        await page.focus("[data-cella='2026-2025']");
        await page.keyboard.press("ArrowUp");
        await page.keyboard.press("ArrowRight");
        assert.equal(await page.evaluate(() => document.activeElement.dataset.cella), "2026-2025");
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("ArrowLeft");
        await settle();
        assert.equal(await page.evaluate(() => document.activeElement.dataset.cella), "2025-2024");
        assert.match(await panel(page), /2025\s*→[\s\S]*2024/u);

        // The cell of the fund for urgent needs: summary, first commi, full list and links.
        await page.$eval("[data-cella='2025-2015']", (el) => el.click());
        await settle();
        const expected = count(() => true)["2025-2015"];
        assert.match(await panel(page), new RegExp(`^${expected} commi$`, "mu"));
        assert.equal((await page.$$("[data-pannello] li")).length, 8);
        await page.$eval("[data-pannello] button", (el) => el.click());
        await settle();
        assert.equal((await page.$$("[data-pannello] li")).length, expected);
        const links = await page.$$eval("[data-pannello] a", (all) => all.map((a) => a.href));
        assert.ok(links.length === 2 && links[0].includes("2024-12-30;207") && links[1].includes("2014-12-23;190"), String(links));
        if (width < 961) {
          const box = await page.$eval("[data-pannello]", (el) => el.getBoundingClientRect().top);
          assert.ok(box < 900, "il pannello deve essere visibile dopo la scelta");
        }
        for (const theme of ["light", "dark"]) {
          await page.evaluate((t) => { document.documentElement.dataset.theme = t; window.scrollTo(0, 0); }, theme);
          await settle();
          await page.screenshot({ path: path.join(shots, `${width}-${theme}.png`), fullPage: true });
        }
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
