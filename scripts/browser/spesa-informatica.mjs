// /studi/spesa-informatica end to end at 390, 768 and 1280 px: no horizontal overflow, no console
// errors, the published numbers equal to the committed snapshot, wrong prices equal to the VAT
// number beside them, the search of public bodies with keyboard and no result.
// Screenshots go to artifacts/browser/spesa-informatica/.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PATH = "/studi/spesa-informatica";
await waitForServer(baseUrl, { readyPath: PATH });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const data = JSON.parse(readFileSync(new URL("../../src/data/generated/spesa-informatica.json", import.meta.url), "utf8"));
const fixed = (digits) => new Intl.NumberFormat("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const [int, one, two] = [0, 1, 2].map((d) => (n) => fixed(d).format(n));
const shots = path.join(defaultArtifactsDir(), "spesa-informatica");
mkdirSync(shots, { recursive: true });
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));
const texts = (page, selector) => page.$$eval(selector, (all) => all.map((el) => el.textContent));

async function assertLayout(page, where) {
  for (const fraction of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
    await page.evaluate((f) => window.scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * f, behavior: "instant" }), fraction);
    await settle();
    const state = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      escaping: [...document.querySelectorAll("main *")].filter((el) => {
        if (el.closest(".table-scroll")) return false;
        const box = el.getBoundingClientRect();
        return box.width > 1 && box.height > 1 && (box.right > innerWidth + 1 || box.left < -1);
      }).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}`).slice(0, 5),
      cut: [...document.querySelectorAll("main .table-scroll")].filter((el) => !el.closest("details") && el.scrollWidth > el.clientWidth + 1).length,
    }));
    assert.ok(state.overflow <= 1, `${where} ${fraction}: overflow orizzontale di ${state.overflow}px`);
    assert.deepEqual(state.escaping, [], `${where} ${fraction}: elementi fuori dalla pagina`);
    assert.equal(state.cut, 0, `${where}: tabella tagliata`);
  }
}

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      suite: "spesa-informatica", label: `Spesa informatica ${width}px`, pathname: PATH, width, expectedFailure,
      async validate(page) {
        await assertLayout(page, `${width}px`);
        assert.equal((await page.$$("h1")).length, 1);
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity|\[object/u, "valore non formattato");
        for (const id of ["spesa", "enti", "acquisti", "imprese", "importi", "subappalti", "metodo"]) assert.ok(await page.$(`section#${id} h2`), `manca ${id}`);

        const { pagamenti: p, contratti: c, imprese, importi, subappalti: s } = data;
        const y = p.anni.indexOf(2025);
        const last = c.anni.length - 1;
        const direct = c.canali.find((x) => x.id === "diretto").contratti[last];
        const works = s.perAnno.filter((r) => r.natura === "LAVORI" && r.anno <= 2023).reduce((a, r) => [a[0] + r.conSubappalto, a[1] + r.contratti], [0, 0]);
        assert.deepEqual(await texts(page, "main header dd"), [
          `${one(p.totale[y] / 1e9)} miliardi`, `${two((100 * p.totale[y]) / p.pagamentiTotali[y])} euro`,
          `${one((100 * direct) / c.totale[last])}%`, `${one((100 * works[0]) / works[1])}%`,
        ]);
        const categories = await page.$$eval("[data-categoria]", (all) => Object.fromEntries(all.map((el) => [el.dataset.categoria, el.querySelector("strong").textContent])));
        assert.deepEqual(categories, Object.fromEntries(p.categorie.map((k) => [k.id, `${int(Math.round(k.euro[y] / 1e6))} milioni`])));
        assert.deepEqual(await texts(page, "[data-imprese] strong"), imprese.elenco.slice(0, 20).map((r) => int(r.contratti)));

        // The point of the section: price and VAT number are the same digits.
        const wrong = await page.$$eval("[data-errori] li", (all) => all.map((el) => [el.querySelector("strong").textContent, el.querySelectorAll("p")[1].textContent]));
        assert.equal(wrong.length, 8);
        for (const [price, supplier] of wrong) assert.equal(price.replace(/\D/gu, "").padStart(11, "0"), supplier.match(/\d{11}/u)[0]);
        await page.$eval("#importi summary", (el) => el.click());
        assert.equal((await page.$$("#importi details tbody tr")).length, importi.partitaIva.contratti);
        await page.$eval("#importi summary", (el) => el.click());

        // Search: accents do not matter, an unknown name says so, clearing restores the list.
        const search = "[data-enti-subappalti] input";
        const rows = () => page.$$eval("[data-ente]", (all) => all.map((el) => el.dataset.ente));
        assert.equal((await rows()).length, 12);
        await page.focus(search);
        await page.keyboard.type("citta torino");
        await settle();
        assert.deepEqual(await rows(), ["Città Metropolitana di Torino"]);
        await page.keyboard.type("zzz");
        await settle();
        assert.equal((await rows()).length, 0);
        assert.match(await page.$eval("[data-enti-subappalti] [role='status']", (el) => el.textContent), /Nessun ente/u);
        for (let i = 0; i < 15; i += 1) await page.keyboard.press("Backspace");
        await settle();
        await page.focus("[data-enti-subappalti] button");
        await page.keyboard.press("Enter");
        await settle();
        assert.equal((await rows()).length, s.enti.length);
        const shares = await page.$$eval("[data-ente]", (all) => all.map((el) => [el.querySelector("strong").textContent, el.querySelector("small").textContent]));
        assert.deepEqual(shares, s.enti.map((r) => [`${one((100 * r.conSubappalto) / r.contratti)}%`, `${int(r.conSubappalto)} su ${int(r.contratti)} lavori`]));
        await page.keyboard.press("Enter");
        await settle();
        assert.equal((await rows()).length, 12);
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
