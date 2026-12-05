// Mobility report page (issue #858) end to end at 390, 768 and 1280 px. Needs the receipt-pinned
// payload (dvns_snapshots or the local ETL output): like the studies it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const PATH = "/mobilita/rapporti/roma-2025";
const PDF = "https://romamobilita.it/wp-content/uploads/2025/10/Rapporto_Mobilita_0310_Web_Compresso.pdf";
const REPORT_PAGE = "https://romamobilita.it/rapporto-annuale-mobilita-ram-2025/";
const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: PATH });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const number = (text) => Number(text.replace(/\./gu, "").replace(",", ".").replace("−", "-").replace(/[^\d.-]/gu, ""));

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
        if (el.closest(".table-scroll, [role=region]")) return false;
        // Strips that scroll sideways on purpose (the /mobilita reading path) keep links off screen.
        for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) {
          if (/auto|scroll/u.test(getComputedStyle(up).overflowX)) return false;
        }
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

/** No word inside a table may wrap across lines: a narrow column must scroll, not split a word letter by letter. */
async function assertWholeWords(page, where) {
  const broken = await page.evaluate(() => {
    const out = [];
    for (const cell of document.querySelectorAll("main table th, main table td")) {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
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
  assert.deepEqual(broken.slice(0, 10), [], `${where}: parole spezzate nelle tabelle`);
}

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      suite: "rapporti-mobilita",
      label: `Rapporto Mobilità Roma 2025 ${width}px`,
      pathname: PATH,
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "rapporto mobilità");
        await assertWholeWords(page, "rapporto mobilità");
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /non disponibil/iu, "la pagina mostra lo stato senza dati");
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        assert.match(main, /lettura editoriale del rapporto ufficiale e non lo sostituisce/u, "manca l'avvertenza");
        assert.match(main, /Pubblicato il 23\/09\/2025/u);
        assert.match(main, /Aggiornato il 03\/10\/2025/u);

        // The official PDF and the presentation page are linked; external links are https.
        // Exact URL equality through a Set, not a substring check.
        const hrefs = await page.$$eval("main a[href^='http']", (as) => as.map((a) => a.href));
        assert.ok(hrefs.every((href) => new URL(href).protocol === "https:"), "collegamenti non https");
        const linked = new Set(hrefs);
        assert.ok(linked.has(PDF), "manca il PDF ufficiale");
        assert.ok(linked.has(REPORT_PAGE), "manca la pagina del rapporto");

        // Indicators asked by the issue: post-pandemic recovery, TPL and Metrebus, sharing, deaths, gender.
        for (const id of ["spostamenti", "produzione-tpl", "metrebus", "sharing-noleggi", "morti", "abbonate-metrebus", "conducenti-deceduti-uomini"]) {
          assert.ok(await page.$(`[data-highlight="${id}"]`), `manca l'indicatore ${id}`);
        }
        const deaths = await page.$eval('[data-highlight="morti"]', (el) => el.innerText);
        assert.match(deaths, /134/u);
        assert.match(deaths, /−13,0%/u);
        assert.match(deaths, /154/u);
        assert.match(deaths, /pagina 142 del PDF/u);
        assert.equal((await page.$$("[data-highlight] blockquote")).length, 16, "ogni indicatore citato ha la sua frase");
        const pageLinks = await page.$$eval("[data-highlight] a", (as) => as.map((a) => a.href));
        assert.ok(pageLinks.every((href) => href.startsWith(`${PDF}#page=`)), "i rimandi alle pagine devono aprire il PDF ufficiale");

        // Six sections; five with a comparison table, the Municipi open the PDF.
        assert.equal((await page.$$("#sezioni ~ ol li a, section ol li a[href^='#sezione-'], section ol li a[href*='#page=']")).length >= 6, true);
        for (const id of ["01", "02", "03", "04", "05"]) assert.ok(await page.$(`section#sezione-${id} table`), `manca la sezione ${id}`);
        assert.equal(await page.$("section#sezione-06"), null);
        assert.ok(await page.$(`a[href="${PDF}#page=146"]`), "il confronto tra i Municipi deve aprire il PDF");

        // 72 rows; the three population rows show the recomputed variation next to the printed one.
        const rows = await page.$$eval("[data-row]", (trs) => trs.map((tr) => ({ id: tr.dataset.row, ok: tr.dataset.consistent, cells: [...tr.querySelectorAll("td")].map((td) => td.innerText) })));
        assert.equal(rows.length, 72);
        const flagged = rows.filter((row) => row.ok === "false").map((row) => row.id);
        assert.equal(flagged.length, 3);
        assert.ok(flagged.every((id) => id.startsWith("popolazione")), `righe segnalate inattese: ${flagged}`);
        const roma = rows.find((row) => row.id === "popolazione-comune-roma-residenti");
        assert.equal(number(roma.cells[0]), 2746984);
        assert.match(roma.cells[2], /−0,17%[\s\S]*dai valori: −0,3%/u);
        const metrebus = rows.find((row) => row.id === "totale-titoli-metrebus-in-mln");
        assert.deepEqual(metrebus.cells.map((c) => c.trim()), ["84,42", "80,24", "+5,2%"]);
        const surveys = rows.find((row) => row.id === "n-spostamenti-in-mln-roma");
        assert.deepEqual(surveys.cells.map((c) => c.trim()), ["6,05", "4,32", "+40,0%"]);

        // Keyboard: the section index jumps to the table; the scrollable tables take focus.
        await page.focus("a[href='#sezione-05']");
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => location.hash === "#sezione-05");
        await page.focus("section#sezione-05 [role=region]");
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("role")), "region");

        await page.goto(`${baseUrl}${PATH}`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector("main h1");
        await page.keyboard.press("Tab");
        const skipShown = await page.evaluate(() => /Salta al contenuto/u.test(document.activeElement?.textContent ?? ""));
        assert.ok(skipShown, "il link per saltare al contenuto non compare con Tab");
      },
    });
  }

  for (const width of [390, 1280]) {
    await runScenario(browser, {
      suite: "rapporti-mobilita",
      label: `Mobilità collega il rapporto ${width}px`,
      pathname: "/mobilita",
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "mobilità");
        assert.ok(await page.$('#rapporti-citta a[href="/mobilita/rapporti/roma-2025"]'), "manca il collegamento da /mobilita");
        assert.ok(await page.$('nav a[href="#rapporti-citta"]'), "manca la voce nella barra dei temi");
      },
    });
  }

  // Unknown or malformed ids are a 404, not an error page or an empty report.
  for (const id of ["milano-2025", "Roma-2025", "roma_2025"]) {
    const response = await fetch(`${baseUrl}/mobilita/rapporti/${id}`);
    assert.equal(response.status, 404, `${id}: stato ${response.status}`);
  }
} finally {
  await closeBrowser(browser);
}
