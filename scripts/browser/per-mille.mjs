// 8 and 2 per mille study end to end at 390, 768 and 1280 px. Needs the receipt-pinned payload
// (dvns_snapshots or the local ETL output): like /studi/costo-magistratura it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/studi/otto-e-due-per-mille" });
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

// Figures read from the official MEF exports locked in scripts/etl/specs/per-mille.source.json.
const OFFICIAL = {
  otto2026: { total: 1603683324, state: 426298445, ceiAdvance: 1062957279, ceiBalance: 23571123, choices: 16893963, contributors: 42026960 },
  due2025: { total: 32584199, pd: 10570887, choices: 2216663 },
  due2015: { theoretical: 12353575, paid: 9600000, later: 2753575 },
};

async function tableRows(page, explorer) {
  return page.$$eval(`[data-explorer="${explorer}"] tbody tr`, (trs) => trs.map((tr) => [tr.querySelector("th")?.textContent ?? "", ...[...tr.querySelectorAll("td")].map((td) => td.textContent ?? "")]));
}

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      suite: "per-mille",
      label: `8 e 2 per mille ${width}px`,
      pathname: "/studi/otto-e-due-per-mille",
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "studio per mille");
        await assertWholeWords(page, "studio per mille");
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /non disponibil/iu, "la pagina mostra lo stato senza dati");
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        for (const id of ["come-funziona", "otto-per-mille", "due-per-mille", "cinque-per-mille", "metodo"]) {
          assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
        }
        assert.match(main, /1,60 mld €/u, "totale 8 per mille 2026 nel riquadro");

        // 8 per mille 2026: the table adds up to the official total; CEI is advance plus balance.
        const otto = await tableRows(page, "otto");
        const amounts = otto.map((row) => number(row[3]));
        assert.ok(Math.abs(amounts.reduce((a, b) => a + b, 0) - OFFICIAL.otto2026.total) <= 5, "gli importi 2026 non sommano al totale ufficiale");
        const choices = otto.reduce((acc, row) => acc + number(row[1]), 0);
        assert.equal(choices, OFFICIAL.otto2026.choices, "le scelte 2026 non sommano alle scelte valide");
        const cei = otto.find((row) => /Chiesa Cattolica/u.test(row[0]));
        assert.equal(number(cei[3]), OFFICIAL.otto2026.ceiAdvance + OFFICIAL.otto2026.ceiBalance);
        assert.equal(number(otto.find((row) => row[0] === "Stato")[3]), OFFICIAL.otto2026.state);
        assert.match(main, new RegExp(`${(OFFICIAL.otto2026.contributors).toLocaleString("it-IT")}`, "u"));

        // A provisional year: choices shown, amounts not computed (not zero). Changed with the keyboard.
        await page.focus('[data-explorer="otto"] select');
        await page.select('[data-explorer="otto"] select', "2027");
        const provisional = await tableRows(page, "otto");
        assert.ok(provisional.every((row) => row[3] === "Non ancora calcolato"), "un anno provvisorio mostra importi");
        assert.ok(provisional.every((row) => number(row[1]) > 0));
        // Native desktop selects on macOS ignore Home. Type the year with the select focused.
        assert.equal(await page.$eval('[data-explorer="otto"] select', (el) => el.options[0].value), "2028");
        await page.keyboard.type("2028");
        await page.waitForFunction(() => document.querySelector('[data-explorer="otto"] select').value === "2028");
        assert.match(await page.$eval('[data-explorer="otto"] [aria-live]', (el) => el.textContent), /Ripartizione 2028/u);

        // 2 per mille 2025: parties add up to the official total within the declared rounding.
        const due = await tableRows(page, "due");
        assert.ok(Math.abs(due.reduce((acc, row) => acc + number(row[3]), 0) - OFFICIAL.due2025.total) <= 5);
        assert.equal(due.reduce((acc, row) => acc + number(row[1]), 0), OFFICIAL.due2025.choices);
        assert.equal(number(due[0][3]), OFFICIAL.due2025.pd);
        await page.select('[data-explorer="due"] select', "2015");
        assert.match(await page.$eval('[data-explorer="due"] thead', (el) => el.textContent), /teorico/u);
        assert.match(main, new RegExp(OFFICIAL.due2015.later.toLocaleString("it-IT"), "u"));

        // Series: every closed year from 2008 to 2026 and every declaration from 2015 to 2025.
        assert.deepEqual(await page.$$eval("[data-otto-year]", (els) => els.map((el) => Number(el.getAttribute("data-otto-year")))), Array.from({ length: 19 }, (_, i) => 2008 + i));
        assert.deepEqual(await page.$$eval("[data-due-year]", (els) => els.map((el) => Number(el.getAttribute("data-due-year")))), Array.from({ length: 11 }, (_, i) => 2015 + i));

        // The gap between the two MEF tables is disclosed, the notes are there, sources are https.
        assert.match(await page.$eval('[data-discrepancy="2011"]', (el) => el.textContent), /18\.929\.945[\s\S]*18\.929\.936/u);
        await page.focus("#metodo details summary");
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval("#metodo details", (el) => el.open), true, "le note non si aprono con la tastiera");
        assert.equal(await page.$$eval("#metodo details li", (lis) => lis.length), 5);
        const links = await page.$$eval("#metodo a", (as) => as.map((a) => a.href));
        assert.ok(links.length >= 5 && links.every((href) => href.startsWith("https://")), "fonti non https");
      },
    });
  }

  await runScenario(browser, {
    suite: "per-mille",
    label: "Studi elenca lo studio sull'8 e 2 per mille",
    pathname: "/studi",
    width: 1280,
    expectedFailure,
    async validate(page) {
      assert.ok(await page.$('#otto-e-due-per-mille a[href="/studi/otto-e-due-per-mille"]'), "manca la scheda dello studio in /studi");
    },
  });
} finally {
  await closeBrowser(browser);
}
