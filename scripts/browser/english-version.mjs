// The English version at 320, 390 and 1280 px: the switch, the dialog, a page without English, and back to Italian.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/" });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/english-version`;
mkdirSync(screenshots, { recursive: true });

const SWITCH = '[data-language-toggle] button';
const state = (page) => page.evaluate(() => ({
  lang: document.documentElement.lang,
  h1: document.querySelector("h1")?.textContent.trim(),
  menu: document.querySelector('.section-nav, header')?.textContent,
  notice: document.querySelector('[role="note"][lang="en"]')?.textContent.trim() ?? "",
  content: document.querySelector("#contenuto-principale")?.lang,
  dialog: Boolean(document.querySelector("dialog[open]")),
  focus: document.activeElement?.textContent.trim(),
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
}));
const inLanguage = (page, lang) => page.waitForFunction((l) => document.documentElement.lang === l && !document.documentElement.dataset.translating, {}, lang);

try {
  for (const width of [320, 390, 1280]) {
    await runScenario(browser, {
      suite: "english-version", label: `Inglese ${width}px`, pathname: "/debito", width,
      async validate(page) {
        await page.waitForSelector(SWITCH);
        await page.waitForFunction((s) => Object.keys(document.querySelector(s)).some((key) => key.startsWith("__reactProps")), {}, SWITCH);
        const italian = await state(page);
        assert.equal(italian.lang, "it", "un lettore nuovo parte in italiano");
        assert.equal(await page.evaluate(() => performance.getEntriesByType("resource").filter((r) => r.name.includes("/i18n/")).length), 0, "chi legge in italiano non scarica il dizionario");

        // Keyboard: choose English, the dialog opens on its main button, Esc gives the focus back.
        await page.focus(`${SWITCH}:last-of-type`);
        await page.keyboard.press("Enter");
        await page.waitForSelector("dialog[open]");
        await inLanguage(page, "en");
        await page.waitForFunction((h1) => document.querySelector("h1").textContent.trim() !== h1, {}, italian.h1);
        assert.equal((await state(page)).focus, "Continue in English");
        const mail = await page.$eval('dialog[open] a[href^="mailto:"]', (a) => ({ href: a.href, text: a.textContent }));
        assert.ok(mail.href.startsWith(`mailto:${mail.text}?subject=`), "la richiesta parte verso l'indirizzo mostrato");
        await page.screenshot({ path: `${screenshots}/dialog-${width}.png` });
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => document.activeElement?.matches("[data-language-toggle] > button"), { timeout: 5_000 });
        const english = await state(page);
        assert.equal(english.dialog, false);
        assert.match(english.focus, width < 380 ? /Italiano/u : /English/u, "il focus torna al selettore, sul pulsante visibile");
        assert.equal(english.notice, "", "una pagina tradotta non ha l'avviso");
        assert.ok(english.overflow <= 1, `overflow di ${english.overflow}px`);

        // The choice stays on the next page, and a page without English keeps its Italian text.
        await page.goto(`${baseUrl}/privacy`, { waitUntil: "load" });
        await inLanguage(page, "en");
        await page.waitForSelector('[role="note"][lang="en"]');
        const untranslated = await state(page);
        assert.match(untranslated.notice, /only available in Italian/u);
        assert.equal(untranslated.content, "it");
        assert.equal(untranslated.dialog, false, "l'avviso si apre solo quando si sceglie l'inglese");
        assert.ok(untranslated.overflow <= 1, `overflow di ${untranslated.overflow}px`);

        // Back to Italian, without a reload: the original text returns.
        await page.goto(`${baseUrl}/debito`, { waitUntil: "load" });
        await inLanguage(page, "en");
        await page.waitForFunction((h1) => document.querySelector("h1").textContent.trim() === h1, {}, english.h1);
        await page.click(`${SWITCH}:first-of-type`);
        await inLanguage(page, "it");
        await page.waitForFunction((s) => document.activeElement?.matches(s), {}, SWITCH);
        const back = await state(page);
        assert.equal(back.h1, italian.h1);
        assert.equal(back.menu, italian.menu);
        assert.equal(back.dialog, false);
      },
    });
  }
  // The maps have their own bar, with less room: its controls must not cover the name of the map.
  for (const width of [320, 360, 390]) for (const lang of ["it", "en"]) {
    await runScenario(browser, {
      suite: "english-version", label: `Barra della mappa ${lang} ${width}px`, pathname: `/comuni/mappa?lang=${lang}`, width,
      async validate(page) {
        await inLanguage(page, lang);
        const [title, tools] = await page.evaluate(() => [".immersive-bar-title", ".immersive-bar-utilities"]
          .map((selector) => document.querySelector(selector).getBoundingClientRect().toJSON()));
        assert.ok(title.right <= tools.left + 1, `il nome della mappa finisce a ${title.right}, i comandi iniziano a ${tools.left}`);
      },
    });
  }
  // The index is Italian: an English word must still find the page, and its title is shown in English.
  await runScenario(browser, {
    suite: "english-version", label: "Ricerca in inglese 1280px", pathname: "/privacy?lang=en", width: 1280,
    async validate(page) {
      await inLanguage(page, "en");
      await page.type("#global-site-search", "healthcare");
      await page.waitForFunction(() => document.querySelector('[role="option"]')?.textContent.includes("Healthcare"));
      assert.equal(await page.$eval('[role="option"]', (link) => link.getAttribute("href")), "/spese/sanita");
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => location.pathname === "/cerca" && /results for/u.test(document.getElementById("global-search-results-title")?.textContent ?? ""));
    },
  });
} finally {
  await closeBrowser(browser);
}
