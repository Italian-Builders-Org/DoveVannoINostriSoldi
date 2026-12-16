// Christmas tax credit study end to end at 390, 768 and 1280 px. Needs the receipt-pinned payload
// (dvns_snapshots or the local ETL output): like /dvns-index it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/studi/tax-credit-film-natale" });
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
      suite: "tax-credit-natale",
      label: `Tax credit Natale ${width}px`,
      pathname: "/studi/tax-credit-film-natale",
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "studio tax credit Natale");
        await assertWholeWords(page, "studio tax credit Natale");
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /non disponibil/iu, "la pagina mostra lo stato senza dati");
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        assert.doesNotMatch(main, /—/u, "trattino lungo nel testo");
        for (const id of ["titoli", "anni", "tipo", "aliquote", "metodo", "fonti"]) {
          assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
        }

        // The ranking adds up to the headline total and is sorted by credit.
        const amounts = await page.$$eval("#titoli ol li > strong", (els) => els.map((el) => el.textContent ?? ""));
        const values = amounts.map(number);
        assert.ok(values.length >= 20, "classifica incompleta");
        assert.deepEqual(values, [...values].sort((a, b) => b - a), "classifica non ordinata");
        const total = values.reduce((sum, value) => sum + value, 0);
        const headline = number((await page.$eval("header dl div dd", (el) => el.textContent ?? "")).replace("mln", "")) * 1e6;
        assert.ok(Math.abs(total - headline) < 60000, `classifica ${total} diversa dal totale ${headline}`);

        // Year table: one row per official list, 2014 to 2024.
        const years = await page.$$eval("#anni tbody th", (ths) => ths.map((th) => th.textContent));
        assert.deepEqual(years, ["2014", "2015", "2016", "2017", "2018", "2019", "2020", "2021", "2022", "2023", "2024"]);

        // Year chart: every bar has height and every value label stays inside the figure.
        const yearChart = await page.$eval("#anni figure", (figure) => {
          const box = figure.getBoundingClientRect();
          const labels = [...figure.querySelectorAll("[data-year-value]")].map((el) => el.getBoundingClientRect());
          return {
            outside: labels.filter((r) => r.top < box.top || r.bottom > box.bottom || r.left < box.left || r.right > box.right).length,
            labels: labels.length,
            flatBars: [...figure.querySelectorAll("[data-year-value] + span")].filter((el) => el.getBoundingClientRect().height < 2).length,
            // Neighbouring values and year labels must not touch, and no text drops below the 12px floor.
            overlaps: [labels, [...figure.querySelectorAll("[data-year-label] > span")].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0)]
              .map((row) => row.filter((r, i) => i > 0 && row[i - 1].right > r.left - 1).length)
              .reduce((a, b) => a + b, 0),
            yearLabels: [...figure.querySelectorAll("[data-year-label] > span")].filter((el) => el.getBoundingClientRect().width > 0).length,
            tiny: [...figure.querySelectorAll("[data-year-value], [data-year-label] > span")].filter((el) => el.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(el).fontSize) < 12).length,
          };
        });
        assert.equal(yearChart.labels, 11, "etichette degli anni mancanti");
        assert.equal(yearChart.outside, 0, "etichette del grafico per anno fuori dal riquadro");
        assert.equal(yearChart.flatBars, 0, "barre del grafico per anno senza altezza");
        assert.equal(yearChart.yearLabels, 11, "anni sotto il grafico mancanti");
        assert.equal(yearChart.overlaps, 0, "etichette del grafico per anno sovrapposte");
        assert.equal(yearChart.tiny, 0, "testo del grafico per anno sotto i 12px");

        // Rates fell, as in the decree.
        const rates = await page.$$eval("#aliquote tbody tr", (trs) => trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => Number.parseInt(td.textContent ?? "", 10))));
        assert.ok(rates.length >= 2 && rates.every(([before, after]) => after < before), "aliquote non in calo");

        // Every source link points to the Ministry.
        const links = await page.$$eval("#fonti a", (as) => as.map((a) => a.href));
        assert.ok(links.length >= 12 && links.every((href) => href.startsWith("https://cinema.cultura.gov.it/")), "fonti non ufficiali");

        // Keyboard: the beneficiaries panel opens with Enter.
        await page.focus("#titoli details summary");
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval("#titoli details", (el) => el.open), true, "il pannello dei beneficiari non si apre con la tastiera");
        assert.ok((await page.$$("#titoli details tbody tr")).length >= values.length, "pannello dei beneficiari incompleto");

        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector("main h1");
        await page.keyboard.press("Tab");
        const skipShown = await page.evaluate(() => /Salta al contenuto/u.test(document.activeElement?.textContent ?? ""));
        assert.ok(skipShown, "il link per saltare al contenuto non compare con Tab");
      },
    });
  }

  await runScenario(browser, {
    suite: "tax-credit-natale",
    label: "Studi elenca il tax credit di Natale",
    pathname: "/studi",
    width: 1280,
    expectedFailure,
    async validate(page) {
      assert.ok(await page.$('#tax-credit-film-natale a[href="/studi/tax-credit-film-natale"]'), "manca la scheda dello studio in /studi");
    },
  });
} finally {
  await closeBrowser(browser);
}
