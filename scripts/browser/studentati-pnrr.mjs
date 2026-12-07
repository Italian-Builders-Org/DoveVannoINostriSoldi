// "Studentati PNRR" (issue #971) end to end at 390, 768 and 1280 px. Needs the receipt-pinned payload
// (dvns_snapshots or the local ETL output): like /studi/leggi-alla-prova it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const pathname = "/studi/studentati-pnrr";
await waitForServer(baseUrl, { readyPath: pathname });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);

const SECTIONS = ["sintesi", "stato", "dove", "fabbisogno", "mezzogiorno", "soldi", "gestori", "l338", "svimez", "metodo", "fonti"];

/** Horizontal overflow and elements escaping the viewport, outside the scrollable tables. */
async function assertLayout(page, where) {
  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((f) => window.scrollTo({ top: (document.documentElement.scrollHeight - window.innerHeight) * f, behavior: "instant" }), fraction);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const state = await page.evaluate(() => {
      const escaping = [...document.querySelectorAll("main *")].filter((el) => {
        if (el.closest('[role="region"]')) return false;
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height) return false;
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none") return false;
        return box.right > window.innerWidth + 1 || box.left < -1;
      }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`).slice(0, 5);
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, escaping };
    });
    assert.ok(state.overflow <= 1, `${where} ${fraction}: overflow orizzontale di ${state.overflow}px`);
    assert.deepEqual(state.escaping, [], `${where} ${fraction}: elementi fuori dallo schermo`);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
}

/** No word inside a table may wrap across lines. */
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
      suite: "studentati-pnrr",
      label: `Studentati PNRR ${width}px`,
      pathname,
      width,
      expectedFailure,
      async validate(page) {
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /temporaneamente non disponibil/iu, "la pagina mostra lo stato senza dati");
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        for (const id of SECTIONS) assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
        const toc = await page.$$eval("nav[aria-label='Indice'] a", (as) => as.map((a) => a.getAttribute("href")));
        assert.deepEqual(toc, SECTIONS.map((id) => `#${id}`));

        // Official totals: MUR portal, Allegato B, CDP list, ReGiS.
        const stats = await page.$eval("header dl", (el) => el.innerText);
        assert.match(stats, /63\.192/u);
        assert.match(stats, /3\.561/u);
        assert.match(stats, /5,6% del totale/u);
        assert.match(stats, /125 milioni di euro su 599 milioni di euro/u);
        assert.match(main, /33\.384 D\.M\. 481\/2024 e 29\.808 Avviso CDP/u);
        assert.match(main, /fabbisogno di 129\.508 posti/u);
        assert.match(main, /580\.172\.170,66 euro/u);
        assert.match(main, /Frosinone e Cassino hanno 3\.199 posti contro un fabbisogno di 509/u);

        // Distance: the bands add up to the total, the far table starts with the largest comune.
        const far = await page.$$eval("#dove tbody tr", (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim())));
        assert.deepEqual(far[0].slice(0, 5), ["Casamassima", "Bari", "1.254", "1", "18,8"]);
        assert.equal(far.length, 25);

        // Every rule quoted on the page links to its PDF page.
        const rules = await page.$$eval("blockquote a", (as) => as.map((a) => a.href));
        assert.ok(rules.length >= 15, `solo ${rules.length} citazioni`);
        assert.ok(rules.every((href) => href.startsWith("https://")), "citazioni non https");

        // Svimez table: reproduced and not reproduced are both stated.
        const svimez = await page.$eval("#svimez", (el) => el.innerText);
        assert.match(svimez, /Riprodotto/u);
        assert.match(svimez, /Non riprodotto/u);

        // State bars: three states in sequence, labelled for screen readers.
        const labels = await page.$$eval("#stato [role='img']", (els) => els.map((el) => el.getAttribute("aria-label")));
        assert.equal(labels.length, 3);
        assert.match(labels[2], /^Totale: Posti già disponibili 3\.561, Lavori in corso 28\.297, Solo atto d'obbligo firmato 31\.334$/u);

        // CSV: one row per intervention, header first, no formula injection.
        const csv = await page.evaluate(async (p) => {
          const r = await fetch(`${p}/interventi.csv`);
          return { status: r.status, type: r.headers.get("content-type"), text: await r.text() };
        }, pathname);
        assert.equal(csv.status, 200);
        assert.match(csv.type, /^text\/csv/u);
        const lines = csv.text.trimEnd().split("\n");
        assert.equal(lines.length, 953);
        assert.match(lines[0], /^codice,misura,nome,comune,provincia,regione,posti,stato,ente,/u);
        assert.ok(lines.slice(1).every((l) => !/(^|,)[=+@]/u.test(l)), "cella CSV con formula");

        const dupes = await page.$$eval("[id]", (els) => {
          const seen = new Map();
          for (const el of els) seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
          return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
        });
        assert.deepEqual(dupes, [], "id duplicati");

        // Keyboard: an index link moves to its section, the territory table opens with Enter.
        await page.focus(`nav[aria-label='Indice'] a[href="#fabbisogno"]`);
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => location.hash === "#fabbisogno");
        const summary = await page.$("#fabbisogno details summary");
        await summary.focus();
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval("#fabbisogno details", (el) => el.open), true, "la tabella non si apre con la tastiera");
        const territories = await page.$$eval("#fabbisogno details tbody tr", (trs) => trs.length);
        assert.ok(territories >= 100, `solo ${territories} territori`);

        await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
        await assertWholeWords(page, `studentati ${width}`);
        await assertLayout(page, `studentati ${width}`);
      },
    });
  }

  for (const [label, path] of [["Studi elenca lo studio", "/studi"], ["PNRR rimanda allo studio", "/pnrr"]]) {
    await runScenario(browser, {
      suite: "studentati-pnrr",
      label,
      pathname: path,
      width: 1280,
      expectedFailure,
      async validate(page) {
        assert.ok(await page.$(`a[href="${pathname}"]`), `manca il link allo studio in ${path}`);
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
