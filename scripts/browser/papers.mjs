import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
mkdirSync("artifacts/browser", { recursive: true });
await waitForServer(baseUrl);
const alias = await fetch(new URL("/paper", baseUrl), { redirect: "manual" });
assert.equal(alias.status, 308, "L'alias deve conservare l'archivio canonico Studi");
assert.equal(new URL(alias.headers.get("location"), baseUrl).pathname, "/studi");
assert.equal((await fetch(new URL("/studi/non-pubblicato", baseUrl))).status, 404, "Le bozze non devono avere route pubbliche");
const browser = await launchBrowser();
try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      label: `Archivio Studi ${width}px`, pathname: "/paper", width, suite: "papers",
      validate: async (page) => {
        await page.waitForNetworkIdle({ idleTime: 250, timeout: 10_000 });
        await page.click('.mobile-menu-trigger');
        await page.waitForSelector('#mobile-navigation:modal .primary-nav', {visible: true});
        const state = await page.evaluate(() => ({
          headings: [...document.querySelectorAll("main h1")].map((node) => node.textContent),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          current: [...document.querySelectorAll('nav.primary-nav a[data-section-active="true"]')].map((node) => node.textContent.trim()),
          text: document.querySelector("main").textContent,
          canonical: document.querySelector('link[rel="canonical"]')?.getAttribute("href"),
          // The archive is grouped by theme: read the links of the Camera paper's own card.
          pdf: document.querySelector('#presenze-camera a[href$=".pdf"]')?.getAttribute("href"),
          research: document.querySelector('#presenze-camera a[href*="/tree/"]')?.getAttribute("href"),
        }));
        assert.deepEqual(state.headings, ["Studi"]);
        assert.equal(state.overflow, false);
        assert.deepEqual(state.current, ["Studi"]);
        assert.match(state.text, /Presenze al voto alla Camera/);
        assert.match(state.text, /Tre interventi per ridurre gli sprechi/);
        assert.match(state.text, /Dai fondi ai posti/);
        assert.match(state.text, /Versione 1(?:\.3)?/);
        assert.match(state.text, /22 settembre 2026/);
        assert.match(state.text, /13 giugno 2026/);
        assert.doesNotMatch(state.text, /Non ci sono ancora studi/);
        assert.equal(state.pdf, "/studi/presenze-camera/v2.1/presenze-camera.pdf");
        assert.match(state.research, /\/tree\/[a-f0-9]{40}\//);
        assert.equal(state.canonical, "https://www.dovevannoinostrisoldi.com/studi");
        const navLabels = await page.$$eval('#mobile-navigation-links .nav-item > a', (links) => links.map((link) => link.textContent.trim()));
        assert.deepEqual(navLabels.slice(0, 7), ['Home', 'Soldi', 'Economia e società', 'Territori', 'Fondi e progetti', 'Istituzioni', 'Cosa controllare']);
        assert.deepEqual(navLabels.slice(-1), ['Studi']);
        assert.equal(navLabels.includes('Report'), false, 'Report non deve restare nella nav primaria');
        assert.equal(await page.$$eval('#mobile-navigation-links .nav-item > a > svg', (icons) => icons.length), navLabels.length);
        await page.keyboard.press('Escape');
        const details = await page.$("main details summary");
        await details.focus();
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval("main details", (node) => node.open), true);
        assert.match(await page.$eval("main details code", (node) => node.textContent), /^[a-f0-9]{64}$/);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1), false);
        await page.screenshot({ path: `artifacts/browser/papers-${width}.png`, fullPage: true });
      },
    });
  }
} finally { await closeBrowser(browser); }
console.log("PASS paper: canonical archive, published study, versions, alias, keyboard and responsive layouts");
