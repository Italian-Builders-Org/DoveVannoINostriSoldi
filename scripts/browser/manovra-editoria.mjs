import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const PATH = "/manovra/2027/editoria";
const SUITE = "manovra-editoria";
const read = async (name) => JSON.parse(await readFile(new URL(`../../src/data/generated/${name}.json`, import.meta.url), "utf8"));
const data = await read("manovra-2027-editoria");
const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const mln = (euro) => N1.format(euro / 1e6);
const at = (groups, i) => groups.reduce((a, g) => a + data.gruppi[g].totale.at(i), 0);
const uniti = ["editoria", "emittenti"];

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: PATH });
const shots = path.join(defaultArtifactsDir(), SUITE);
await mkdir(shots, { recursive: true });
const browser = await launchBrowser();
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);

/** No horizontal overflow and nothing drawn outside the window, scrolling tables and closed panels aside. */
async function assertFits(page) {
  const layout = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll("main *")].filter((el) => {
      if (el.closest("[role='region']")) return false;
      const box = el.getBoundingClientRect();
      return box.width && box.height && (box.right > window.innerWidth + 1 || box.left < -1);
    }).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}`).slice(0, 5),
  }));
  assert.ok(layout.overflow <= 1, `overflow di ${layout.overflow}px`);
  assert.deepEqual(layout.escaping, []);
}

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      label: `manovra ${width}`, pathname: PATH, width, suite: SUITE, expectedFailure,
      validate: async (page) => {
        const figures = await page.$$eval("header dl > div", (cards) => cards.map((c) => [...c.children].slice(0, 3).map((x) => x.textContent)));
        assert.deepEqual(figures.map((f) => f[0]), ["Editoria ed emittenti", "Rai"]);
        assert.equal(figures[0][1], `${mln(at(uniti, -1))} mln €`);
        assert.equal(figures[0][2], `+${mln(at(uniti, -1) - at(uniti, -2))} mln sul 2026`);
        assert.equal(figures[1][1], "1,85 mld €");

        const bridge = await page.$$eval("#manovra li", (items) => items.map((li) => [li.firstChild.textContent, li.lastChild.textContent]));
        assert.deepEqual(bridge.map((r) => r[0]), ["Già previsto", "Governo", "Camera", "Legge"]);
        assert.equal(bridge.at(-1)[1], mln(at(uniti, -1)));

        const cells = await page.$$eval("#voci tbody tr", (all) => all.map((r) => [r.cells[0].textContent, ...[...r.cells].slice(1).map((c) => c.textContent)]));
        const straordinario = cells.find((r) => r[0].startsWith("Fondo straordinario"));
        assert.deepEqual(straordinario.slice(-2), ["0", "assente"], "zero e assente devono restare distinti");

        assert.equal(await page.$$eval("#speso ol > li", (r) => r.length), 2 * new Set(data.consuntivo.map((r) => r.anno)).size);
        assert.equal(await page.$$eval("#anni figure li", (c) => c.length), 16);
        assert.equal(await page.$$eval("#norme li", (c) => c.length), data.norme.length);
        assert.ok((await page.$$("#fonti a[href^='https://']")).length >= 20);
        assert.equal((await page.$$("#altre-title ~ ul a")).length, 12);
        await assertFits(page);
        await page.screenshot({ path: path.join(shots, `manovra-${width}.png`), fullPage: true });

        await page.focus("#voci summary");
        await page.keyboard.press("Enter");
        const region = "#voci [role='region']";
        await page.focus(region);
        assert.equal(await page.evaluate((s) => document.activeElement === document.querySelector(s), region), true);
        if (width === 390) {
          assert.ok(await page.$eval(region, (el) => el.scrollWidth > el.clientWidth));
          await page.keyboard.press("ArrowRight");
          await page.waitForFunction((s) => document.querySelector(s).scrollLeft > 0, {}, region);
        }
        await assertFits(page);
      },
    });

  }
} finally {
  await closeBrowser(browser);
}
