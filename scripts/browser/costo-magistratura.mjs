// Cost of the judiciary study end to end at 390, 768 and 1280 px. Needs the receipt-pinned payload
// (dvns_snapshots or the local ETL output): like /studi/exit-tax it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/studi/costo-magistratura" });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const number = (text) => Number(text.replace(/\./gu, "").replace(",", ".").replace(/[^\d.]/gu, ""));

/** Layout checks that a full-page screenshot can hide: run at the top and while scrolling. */
async function assertLayout(page, where) {
  for (const fraction of [0, 0.35, 0.7, 1]) {
    await page.evaluate((f) => window.scrollTo({ top: (document.documentElement.scrollHeight - window.innerHeight) * f, behavior: "instant" }), fraction);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const state = await page.evaluate(() => {
      const skip = [...document.querySelectorAll("a")].find((a) => /Salta al contenuto/u.test(a.textContent ?? ""));
      const header = document.querySelector(".site-header")?.getBoundingClientRect();
      // Visible elements whose box leaves the viewport sideways, outside the scrollable tables.
      const escaping = [...document.querySelectorAll("main *")].filter((el) => {
        if (el.closest(".table-scroll")) return false;
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height) return false;
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none") return false;
        return box.right > window.innerWidth + 1 || box.left < -1;
      }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`).slice(0, 5);
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        skipVisible: skip ? skip.getBoundingClientRect().bottom > 0 && document.activeElement !== skip : false,
        headerTop: header ? Math.round(header.top) : null,
        escaping,
      };
    });
    assert.ok(state.overflow <= 1, `${where} ${fraction}: overflow orizzontale di ${state.overflow}px`);
    assert.equal(state.skipVisible, false, `${where} ${fraction}: link "Salta al contenuto" visibile senza focus`);
    assert.equal(state.headerTop, 0, `${where} ${fraction}: barra del sito non ferma in alto`);
    assert.deepEqual(state.escaping, [], `${where} ${fraction}: elementi fuori dallo schermo`);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
}


/** No word inside a table may wrap across lines: a narrow column must scroll, not split "Anno" into "A n n o". */
async function assertWholeWords(page, where) {
  await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
  const broken = await page.evaluate(() => {
    const out = [];
    for (const cell of document.querySelectorAll("main table th, main table td")) {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        // A line break after a hyphen ("Trentino-" / "Alto Adige") is normal typography.
        const re = /[^\s-]+/gu;
        let m;
        while ((m = re.exec(node.data))) {
          const range = document.createRange();
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          if (new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size > 1) out.push(m[0]);
        }
      }
    }
    return out;
  });
  await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = false; }));
  assert.deepEqual(broken.slice(0, 10), [], `${where}: parole spezzate nelle tabelle`);
}

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      suite: "costo-magistratura",
      label: `Costo magistratura ${width}px`,
      pathname: "/studi/costo-magistratura",
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "studio magistratura");
        await assertWholeWords(page, "studio magistratura");
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /non disponibil/iu, "la pagina mostra lo stato senza dati");
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        for (const id of ["verifica", "quanti", "stipendi", "costo", "adeguamento", "metodo"]) {
          assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
        }

        // The four claims of the post, each with a verdict; the unverified fund is flagged as not found.
        assert.deepEqual(await page.$$eval("[data-claim]", (trs) => trs.map((tr) => tr.getAttribute("data-claim"))), ["staff", "ordinary", "comparto", "fund"]);
        assert.match(await page.$eval('[data-claim="fund"]', (tr) => tr.innerText), /Non trovato/u);
        assert.match(main, /non la consideriamo un dato verificato/u, "manca l'avviso sul fondo non verificato");

        // Staff by type adds up to the comparto total shown in the same table.
        const staff = await page.$$eval("[data-type]", (trs) => trs.map((tr) => [tr.getAttribute("data-type"), tr.querySelector("td")?.textContent ?? ""]));
        const total = number(staff.find(([code]) => code === "total")[1]);
        const sum = staff.filter(([code]) => code !== "total").reduce((acc, [, text]) => acc + number(text), 0);
        assert.equal(sum, total, "il personale per magistratura non somma al totale del comparto");
        assert.ok(staff.some(([code]) => code === "AVST"), "l'Avvocatura dello Stato va mostrata a parte");

        // Posts by law: nobody in service beyond the posts; unpublished figures are labelled, not zero.
        const posts = await page.$$eval("[data-posts]", (trs) => trs.map((tr) => [...tr.querySelectorAll("td")].slice(0, 2).map((td) => td.textContent ?? "")));
        assert.equal(posts.length, 5);
        for (const [organico, servizio] of posts) {
          if (/non pubblicato/u.test(servizio)) continue;
          assert.ok(number(servizio) <= number(organico), `più presenti (${servizio}) che posti (${organico})`);
        }
        assert.ok(posts.some(([, servizio]) => /non pubblicato/u.test(servizio)));

        // Cost by type: shares add up to 100%.
        const shares = await page.$$eval("[data-cost]", (trs) => trs.map((tr) => tr.querySelectorAll("td")[1]?.textContent ?? ""));
        assert.ok(Math.abs(shares.reduce((acc, text) => acc + number(text), 0) - 100) < 0.5, `le quote di costo non sommano a 100: ${shares}`);

        const years = await page.$$eval("[data-year]", (els) => els.map((el) => Number(el.getAttribute("data-year"))));
        assert.deepEqual(years, [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024]);
        const links = await page.$$eval("#metodo a", (as) => as.map((a) => a.href));
        assert.ok(links.length >= 12 && links.every((href) => href.startsWith("https://")), "fonti non https");

        // Keyboard: the year-by-year table opens with Enter.
        await page.focus("#stipendi details summary");
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval("#stipendi details", (el) => el.open), true, "il pannello anno per anno non si apre con la tastiera");
        assert.equal((await page.$$("[data-series-year]")).length, 6);

        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector("main h1");
        await page.keyboard.press("Tab");
        const skipShown = await page.evaluate(() => /Salta al contenuto/u.test(document.activeElement?.textContent ?? ""));
        assert.ok(skipShown, "il link per saltare al contenuto non compare con Tab");
      },
    });
  }

  await runScenario(browser, {
    suite: "costo-magistratura",
    label: "Studi elenca il costo della magistratura",
    pathname: "/studi",
    width: 1280,
    expectedFailure,
    async validate(page) {
      assert.ok(await page.$('#costo-magistratura a[href="/studi/costo-magistratura"]'), "manca la scheda dello studio in /studi");
    },
  });
} finally {
  await closeBrowser(browser);
}
