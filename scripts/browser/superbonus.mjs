// Superbonus study end to end at 390, 768 and 1280 px. Needs the receipt-pinned payload
// (dvns_snapshots or the local ETL output): like the other studies it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/studi/superbonus" });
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
      suite: "superbonus",
      label: `Superbonus ${width}px`,
      pathname: "/studi/superbonus",
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "studio Superbonus");
        await assertWholeWords(page, "studio Superbonus");
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /non disponibil/iu, "la pagina mostra lo stato senza dati");
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        assert.doesNotMatch(main, /—/u, "trattino lungo nel testo");
        for (const id of ["regioni", "edifici", "costo", "variazione", "frodi", "mancano", "metodo", "fonti"]) {
          assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
        }
        // Twenty regions, sorted by deductions per resident, every bar with a width.
        const ranking = await page.$$eval("[data-region-ranking] li", (lis) => lis.map((li) => ({
          value: li.querySelector("strong")?.textContent ?? "",
          bar: li.querySelector("span[style]")?.getBoundingClientRect().width ?? 0,
        })));
        assert.equal(ranking.length, 20, "regioni mancanti nella classifica");
        const values = ranking.map((row) => number(row.value));
        assert.deepEqual(values, [...values].sort((a, b) => b - a), "classifica non ordinata");
        assert.ok(ranking.every((row) => row.bar > 0), "barre senza larghezza");
        // The regional table sums to the national row (deductions in millions, rounded).
        const table = await page.$$eval("#regioni tbody tr", (trs) => trs.map((tr) => tr.querySelectorAll("td")[3].textContent ?? ""));
        const nationalRow = await page.$eval("#regioni tfoot td:nth-of-type(4)", (td) => td.textContent ?? "");
        const sum = table.map(number).reduce((a, b) => a + b, 0);
        assert.ok(Math.abs(sum - number(nationalRow)) <= 20, `regioni ${sum} diverse dall'Italia ${number(nationalRow)}`);
        // Map: one coloured region per ENEA region, each with its value in the tooltip.
        const map = await page.$$eval("[data-region-map] path", (paths) => paths.map((p) => ({ fill: getComputedStyle(p).fill, title: p.querySelector("title")?.textContent ?? "" })));
        assert.equal(map.length, 20, "regioni mancanti nella mappa");
        assert.ok(map.every((r) => /€ per abitante$/u.test(r.title) && r.fill && r.fill !== "none"), "regione della mappa senza colore o valore");
        // Monthly series: one dot per report, labels never below 12px.
        const chart = await page.$eval("[data-monthly-chart]", (svg) => ({
          dots: svg.querySelectorAll("title").length,
          tiny: [...svg.querySelectorAll("text")].filter((t) => t.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a < 11.5).length,
        }));
        assert.ok(chart.dots >= 20, "serie mensile incompleta");
        assert.equal(chart.tiny, 0, "etichette del grafico mensile sotto i 12px");
        // Type shares: the two stacked bars fill the width.
        const splits = await page.$$eval("#edifici [class*=split] > span", (spans) => spans.length);
        assert.equal(splits, 6, "barre per tipo di edificio incomplete");
        // Sources: only ENEA and ISTAT.
        const shares = await page.$$eval("#frodi [data-fraud-shares] li > strong", (cells) => cells.map((cell) => Number(cell.textContent.replace("%", ""))));
        assert.equal(shares.length, 6, "quote delle frodi incomplete");
        assert.equal(shares.reduce((a, b) => a + b, 0), 100, "le quote delle frodi non sommano a 100");
        const fraudText = await page.$eval("#frodi", (section) => section.textContent);
        assert.match(fraudText, /Superbonus/u);
        assert.match(fraudText, /9,0 mld/u);
        const links = await page.$$eval("#fonti [data-official-sources] a", (as) => as.map((a) => a.href));
        assert.ok(links.length >= 6 && links.every((href) => /^https:\/\/www\.(efficienzaenergetica\.enea|agenziaentrate\.gov)\.it\/|^https:\/\/situas(-servizi)?\.istat\.it\//u.test(href)), "fonti non ufficiali");
        assert.equal(links.filter((href) => href.includes("agenziaentrate.gov.it")).length, 2, "fonti sulle frodi mancanti");
        // Keyboard: the details open with Enter and the scrollable table takes focus.
        await page.focus("#regioni summary");
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval("#regioni details", (d) => d.open), true, "dettaglio regioni non apribile da tastiera");
        await page.keyboard.press("Tab");
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("role")), "region", "tabella non raggiungibile da tastiera");
        await page.$eval("#regioni details", (d) => { d.open = false; });
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
