// /studi/fondi-manovre end to end at 320, 390, 768 and 1280 px: no horizontal overflow, no console
// errors, squares and bars equal to the committed snapshot (counted here from the JSON), search by
// word, comma, budget law and reading, "show more", keyboard and both themes.
// Screenshots go to artifacts/browser/fondi-manovre/.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PATH = "/studi/fondi-manovre";
await waitForServer(baseUrl, { readyPath: PATH });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const { fondi, decreti2025, tagli2008 } = JSON.parse(readFileSync(new URL("../../src/data/generated/fondi-manovre.json", import.meta.url), "utf8"));
const int = (value) => new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" }).format(value);
const shots = path.join(defaultArtifactsDir(), "fondi-manovre");
mkdirSync(shots, { recursive: true });
const settle = () => new Promise((resolve) => setTimeout(resolve, 200));
const count = (keep) => fondi.filter(keep).length;
const leggibili = fondi.filter((f) => f.lettura === "leggibile");
const part = (f) => f.pagatoMln / f.stanziatoMln;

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

const type = async (page, value) => {
  await page.$eval("[data-cerca] input", (el) => { el.focus(); el.select(); });
  await page.keyboard.press("Backspace");
  if (value) await page.keyboard.type(value);
  await settle();
};
const status = (page) => page.$eval("[data-cerca] [role='status'] strong", (el) => Number(el.textContent.replace(/\D/gu, "")));
const rows = (page) => page.$$eval("[data-fondo]", (all) => all.map((el) => el.dataset.fondo));

try {
  for (const width of [320, 390, 768, 1280]) {
    await runScenario(browser, {
      suite: "fondi-manovre", label: `Fondi delle manovre ${width}px`, pathname: PATH, width, expectedFailure,
      async validate(page) {
        await assertLayout(page, `${width}px`);
        assert.equal((await page.$$("h1")).length, 1);
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        for (const id of ["lettura", "pagato", "esempi", "manovra-2025", "tagli-2008", "cerca", "metodo"]) assert.ok(await page.$(`section#${id} h2`), `manca ${id}`);

        const stats = await page.$$eval("main header dd", (all) => all.map((el) => el.textContent));
        assert.deepEqual(stats, [fondi.length, leggibili.length, leggibili.filter((f) => part(f) >= 0.9).length, leggibili.filter((f) => part(f) < 0.02).length].map(int));

        // One square per fund, and the legend says the same numbers.
        const squares = await page.$$eval("#lettura div[aria-hidden='true'] > i[data-gruppo]", (all) => all.reduce((n, el) => ({ ...n, [el.dataset.gruppo]: (n[el.dataset.gruppo] ?? 0) + 1 }), {}));
        const legend = await page.$$eval("[data-lettura]", (all) => Object.fromEntries(all.map((el) => [el.dataset.lettura, Number(el.querySelector("strong").textContent)])));
        assert.equal(Object.values(squares).reduce((a, n) => a + n, 0), fondi.length);
        assert.deepEqual(legend, squares);
        assert.equal(squares.leggibile, leggibili.length);
        assert.equal(squares.condiviso, count((f) => f.lettura === "capitolo condiviso"));

        const bars = await page.$$eval("[data-periodo]", (all) => all.map((el) => [...el.querySelectorAll("b")].reduce((n, b) => n + Number(b.textContent), 0)));
        assert.deepEqual(bars, [[2008, 2014], [2015, 2018], [2019, 2025]].map(([a, b]) => leggibili.filter((f) => f.manovra >= a && f.manovra <= b).length));
        // Each segment has its own number: two swapped bands must not pass.
        const bands = await page.$$eval("[data-periodo]", (all) => all.map((el) => [...el.querySelectorAll("b")].map((b) => Number(b.textContent))));
        const expected = [[2008, 2014], [2015, 2018], [2019, 2025]].map(([a, b]) => leggibili.filter((f) => f.manovra >= a && f.manovra <= b))
          .map((group) => [[0.9, 2], [0.5, 0.9], [0.02, 0.5], [-1, 0.02]].map(([from, to]) => group.filter((f) => part(f) >= from && part(f) < to).length));
        assert.deepEqual(bands, expected);
        const cuts = await page.$$eval("[data-taglio]", (all) => all.map((el) => [el.dataset.taglio, el.querySelector("strong").textContent]));
        assert.deepEqual(cuts, tagli2008.fondi.filter((r) => r.azzerato).map((r) => [r.id, `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 }).format(r.toltoEuro / 1e6)} mln`]));
        assert.equal((await page.$$("[data-esempio]")).length, 6);
        const law2025 = await page.$eval("#manovra-2025", (el) => el.innerText);
        for (const shown of ["3.025,8", "963,4", "902,4", "766,0"]) assert.ok(law2025.includes(shown), `manovra 2025: manca ${shown}`);
        for (const { stanziatoMln, pagatoMln, id } of fondi.filter((f) => ["2020-59-1613", "2008-1/244-171"].includes(f.id))) {
          const card = await page.$eval(`[data-esempio="${id}"]`, (el) => el.innerText);
          for (const value of [stanziatoMln, pagatoMln]) assert.ok(card.includes(new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)), `${id}: ${value}`);
        }
        assert.equal((await page.$$("[data-fermo]")).length, decreti2025.filter((d) => d.impegnatoEuro === 0).length);
        assert.equal((await page.$$("[data-taglio]")).length, tagli2008.fondi.filter((f) => f.azzerato).length);

        // Search: all, more, by comma, by law and reading together, nothing found.
        assert.equal(await status(page), fondi.length);
        assert.equal((await rows(page)).length, 20);
        await page.$eval("[data-cerca] > button", (el) => el.click());
        await settle();
        assert.equal((await rows(page)).length, 40);
        assert.equal(await page.evaluate(() => document.activeElement?.closest("[data-fondo]")?.dataset.fondo), (await rows(page))[20], "il focus va sul primo fondo aggiunto");
        await type(page, "comma 59");
        assert.equal(await status(page), count((f) => f.comma === "59"));
        assert.ok((await rows(page)).includes(fondi.find((f) => f.manovra === 2020 && f.comma === "59").id));
        await type(page, "zzzz");
        assert.equal(await status(page), 0);
        assert.match(await page.$eval("[data-cerca]", (el) => el.innerText), /Nessun fondo corrisponde/u);
        await type(page, "");
        const [law, reading] = await page.$$("[data-cerca] select");
        await law.select("2008");
        await reading.select("leggibile");
        await settle();
        assert.equal(await status(page), count((f) => f.manovra === 2008 && f.lettura === "leggibile"));

        // The proof of the link opens from the keyboard.
        await page.focus("[data-fondo] summary");
        await page.keyboard.press("Enter");
        await settle();
        const [id] = await rows(page);
        const proof = await page.$eval("[data-fondo] details[open]", (el) => el.innerText);
        assert.ok(proof.includes(fondi.find((f) => f.id === id).prova.slice(0, 40)));
        assert.match(proof, /Capitolo:/u);
        assert.match(proof, /Importi esatti: [\d.]+,\d{2} euro pagati su [\d.]+,\d{2} euro/u);
        // Space closes the proof, Tab reaches the next fund.
        await page.keyboard.press("Space");
        await settle();
        assert.equal(await page.$("[data-fondo] details[open]"), null);
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(() => document.activeElement?.closest("[data-fondo]")?.dataset.fondo), (await rows(page))[1], "Tab porta al fondo dopo");

        for (const theme of ["light", "dark"]) {
          await page.evaluate((t) => { document.documentElement.dataset.theme = t; window.scrollTo(0, 0); }, theme);
          await assertLayout(page, `${width}px ${theme}`);
          await page.evaluate(() => window.scrollTo(0, 0));
          await settle();
          await page.screenshot({ path: path.join(shots, `${width}-${theme}.png`), fullPage: true });
        }
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
