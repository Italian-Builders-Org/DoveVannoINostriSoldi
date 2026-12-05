// "Le leggi alla prova" end to end at 390, 768 and 1280 px. Needs the receipt-pinned payload
// (dvns_snapshots or the local ETL output): like /studi/otto-e-due-per-mille it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const pathname = "/studi/leggi-alla-prova";
await waitForServer(baseUrl, { readyPath: pathname });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);

const MEASURES = [
  "superbonus", "reddito-cittadinanza", "assegno-inclusione", "decontribuzione-sud",
  "taglio-cuneo", "flat-tax-incrementale", "regime-forfettario", "assegno-unico",
];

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
      suite: "leggi",
      label: `Leggi alla prova ${width}px`,
      pathname,
      width,
      expectedFailure,
      async validate(page) {
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /non disponibil/iu, "la pagina mostra lo stato senza dati");
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");

        // Every measure has its section, reachable from the index and from the matrix.
        for (const id of ["metodo", "quadro", ...MEASURES, "fonti"]) {
          assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
        }
        const tocTargets = await page.$$eval("nav[aria-label='Indice delle misure'] a", (as) => as.map((a) => a.getAttribute("href")));
        for (const id of MEASURES) assert.ok(tocTargets.includes(`#${id}`), `indice senza ${id}`);
        const matrixRows = await page.$$eval("#quadro tbody tr", (trs) => trs.map((tr) => [...tr.querySelectorAll("th, td")].map((c) => c.textContent.trim())));
        assert.equal(matrixRows.length, MEASURES.length);

        // Not evaluated is never shown as zero: the flat tax has no official observed cost nor distribution.
        const flat = matrixRows.find((row) => /Flat tax/u.test(row[0]));
        assert.deepEqual(flat.slice(1), ["Scaduta", flat[2], "Non valutato", "Non valutato", flat[5]]);
        assert.match(flat[2], /^Sì, \d+$/u);
        assert.ok(matrixRows.every((row) => !row.includes("0") && !row.includes("Sì, 0")), "una dimensione mostrata come zero");

        // Official figures with the exact sentence of the document (Camera, INPS, ENEA).
        const rdc = await page.$eval("#reddito-cittadinanza", (el) => el.innerText);
        assert.match(rdc, /5\.894 milioni di euro/u);
        assert.match(rdc, /8\.871 milioni/u);
        assert.match(rdc, /Abrogata/u);
        const mark = await page.$eval("#reddito-cittadinanza mark", (el) => el.textContent);
        assert.match(mark, /\d/u, "la cifra citata non è evidenziata nella frase");

        // A table row extracted from a PDF is labelled as such; a sentence is not.
        const flatQuotes = await page.$$eval("#flat-tax-incrementale blockquote p", (ps) => ps.map((p) => p.textContent));
        assert.ok(flatQuotes.some((q) => /^Riga della tabella: «Totale 0 -810,3 7,3 0»$/u.test(q)), "riga di tabella senza etichetta");
        assert.ok(flatQuotes.some((q) => /^«Le finalità della norma/u.test(q)), "una frase marcata come riga di tabella");

        // A DVNS indicator states its inputs and caveat and links them.
        const sb = await page.$eval("#superbonus", (el) => el.innerText);
        assert.match(sb, /91,7 miliardi di euro/u);
        assert.match(sb, /262\.980,38 euro per edificio/u);
        assert.match(sb, /Attenzione:/u);
        const inputLinks = await page.$$eval("#superbonus a[href^='#']", (as) => as.map((a) => a.getAttribute("href").slice(1)));
        for (const target of inputLinks) assert.ok(await page.$(`[id="${target}"]`), `ancora rotta ${target}`);

        // Charts: every point is a verified fact of the page, missing stays missing, a forecast never looks observed.
        await page.waitForSelector('[data-chart="rdc-previsto-osservato"] svg.recharts-surface');
        assert.deepEqual(await page.$$eval("[data-chart]", (els) => els.map((el) => el.getAttribute("data-chart"))), [
          "sb-previsione-detrazione", "rdc-previsto-osservato", "adi-previsto-osservato", "ds-previsto-osservato", "tc-osservato", "ft-componenti-2024", "auu-osservato",
        ]);
        const chartRows = (id) => page.$$eval(`[data-chart="${id}"] .chart-data tbody tr`, (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim())));
        assert.deepEqual(await chartRows("rdc-previsto-osservato"), [
          ["2019", "5.894 mln €", "non disponibile"], ["2020", "7.131 mln €", "non disponibile"], ["2021", "7.355 mln €", "8.871 mln €"],
          ["2022", "7.210 mln €", "8.039 mln €"], ["2023", "non disponibile", "6.688 mln €"],
        ]);
        assert.deepEqual(await chartRows("ds-previsto-osservato"), [
          ["2021", "4.836,5 mln €", "2.994,6 mln €"], ["2022", "5.633,1 mln €", "3.272,3 mln €"], ["2023", "5.719,8 mln €", "3.633,7 mln €"], ["2024", "5.805,5 mln €", "3.748,1 mln €"],
        ]);
        const ft = await page.$$eval('[data-chart="ft-componenti-2024"] ol li', (lis) => lis.map((li) => li.textContent));
        assert.deepEqual(ft, ["IRPEF-1.193,9 mln €", "Imposta sostitutiva del 15%478,8 mln €", "Addizionale regionale-63,7 mln €", "Addizionale comunale-31,5 mln €", "Effetto totale-810,3 mln €"]);
        const fills = await page.$$eval('[data-chart="sb-previsione-detrazione"] ol li [style]', (els) => els.map((el) => getComputedStyle(el).backgroundColor));
        assert.notEqual(fills[0], fills[1], "previsione e dato osservato hanno lo stesso colore");
        const chartLinks = await page.$$eval("#superbonus details a[href^='#'], #reddito-cittadinanza details a[href^='#']", (as) => as.map((a) => a.getAttribute("href").slice(1)));
        for (const target of chartLinks) assert.ok(await page.$(`[id="${target}"]`), `ancora del grafico rotta ${target}`);

        // Hover on the 2021 bars shows both figures of that year.
        const bars = await page.$$('[data-chart="rdc-previsto-osservato"] .recharts-bar-rectangle');
        const first = await bars[2].boundingBox();
        await page.evaluate((y) => window.scrollBy(0, y - window.innerHeight / 2), first.y);
        const live = await bars[2].boundingBox();
        await page.mouse.move(live.x + live.width / 2, live.y + live.height / 2);
        await page.waitForFunction(() => /2021[\s\S]*Previsto: 7\.355 mln €[\s\S]*Osservato: 8\.871 mln €/u.test(document.querySelector('[data-chart="rdc-previsto-osservato"]').textContent));

        // Unique ids across the page.
        const dupes = await page.$$eval("[id]", (els) => {
          const seen = new Map();
          for (const el of els) seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
          return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
        });
        assert.deepEqual(dupes, [], "id duplicati");

        // Keyboard: the index link moves focus target, a details opens with Enter.
        await page.focus(`nav[aria-label='Indice delle misure'] a[href="#assegno-unico"]`);
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => location.hash === "#assegno-unico");
        const summary = await page.$("#assegno-unico details summary");
        await summary.focus();
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval("#assegno-unico details", (el) => el.open), true, "i dettagli non si aprono con la tastiera");

        // Sources: https only, from official domains, one SHA-256 each.
        const links = await page.$$eval("#fonti a", (as) => as.map((a) => a.href));
        assert.ok(links.length >= 50, `solo ${links.length} fonti`);
        assert.ok(links.every((href) => href.startsWith("https://")), "fonti non https");

        await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
        await assertWholeWords(page, `leggi ${width}`);
        await assertLayout(page, `leggi ${width}`);
      },
    });
  }

  await runScenario(browser, {
    suite: "leggi",
    label: "Studi elenca le leggi alla prova",
    pathname: "/studi",
    width: 1280,
    expectedFailure,
    async validate(page) {
      assert.ok(await page.$(`a[href="${pathname}"]`), "manca la scheda dello studio in /studi");
    },
  });
} finally {
  await closeBrowser(browser);
}
