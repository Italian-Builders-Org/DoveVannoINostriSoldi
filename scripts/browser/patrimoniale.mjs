// Wealth tax study end to end at 390, 768 and 1280 px. Needs the receipt-pinned payload
// (dvns_snapshots or the local ETL output): like /studi/exit-tax it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/studi/patrimoniale" });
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


/** No word inside a table, a chart legend or a chart label may wrap across lines: a narrow column must scroll, not split "Anno" into "A n n o". */
async function assertWholeWords(page, where) {
  await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
  const broken = await page.evaluate(() => {
    const out = [];
    for (const cell of document.querySelectorAll("main table th, main table td, main figure li, main figure [data-stack] > span")) {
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
      suite: "patrimoniale",
      label: `Patrimoniale ${width}px`,
      pathname: "/studi/patrimoniale",
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "studio patrimoniale");
        await assertWholeWords(page, "studio patrimoniale");
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /non disponibil/iu, "la pagina mostra lo stato senza dati");
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        // "n.d." is legitimate in the OECD table (data not published); a scenario cell must never be missing.
        assert.doesNotMatch(await page.$eval("#scenari", (el) => el.innerText), /n\.d\./u, "scenario mancante");
        for (const id of ["esistenti", "distribuzione", "chi", "proposte", "scenari", "effetti", "imposte-patrimonio", "estero", "metodo"]) {
          assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
        }
        assert.match(main, /Sono ipotesi,\s+non previsioni/u, "gli scenari non sono dichiarati come ipotesi");
        assert.match(main, /41\.012/u, "manca l'emendamento AVS");

        // Bands: six, covering every household once.
        const bands = await page.$$eval("[data-band]", (els) => els.map((el) => el.getAttribute("data-band")));
        assert.deepEqual(bands, ["Q1", "Q2", "Q3", "Q4", "D9", "D10"]);

        // Flat scenarios: revenue grows with the rate (in proportion) and falls with the threshold.
        const grid = await page.$$eval("[data-scenario-row]", (trs) => trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => Number(td.getAttribute("data-revenue")))));
        assert.equal(grid.length, 3);
        for (const row of grid) {
          assert.ok(Math.abs(row[1] / row[0] - 2) < 0.01 && Math.abs(row[2] / row[1] - 2) < 0.01, `il gettito non è proporzionale all'aliquota: ${row}`);
        }
        for (let i = 1; i < grid.length; i += 1) assert.ok(grid[i][0] < grid[i - 1][0], "il gettito non scende alzando la soglia");

        // Variants: every reduction of the base lowers the revenue.
        const variants = await page.$$eval("[data-variant-row]", (trs) => trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent ?? "")));
        for (const row of variants.map((cells) => cells.map(number))) assert.ok(row[0] > row[1] && row[1] > row[2], `varianti non decrescenti: ${row}`);

        // Households above each threshold: the first level is checked, the top one extrapolated.
        const levels = await page.$$eval("[data-level]", (trs) => trs.map((tr) => tr.innerText));
        assert.equal(levels.length, 4);
        assert.match(levels.at(-1), /estrapolato/u);
        assert.doesNotMatch(levels[0], /estrapolato/u);
        assert.match(levels[1], /estrapolato/u, "le soglie oltre il 5% più ricco vanno segnate come estrapolate");

        // OECD ranking from the highest share, with Italy; four systems compared; https sources.
        const oecd = await page.$$eval("[data-oecd]", (trs) => trs.map((tr) => tr.getAttribute("data-oecd")));
        assert.ok(oecd.includes("ITA") && oecd.includes("CHE") && oecd[0] === "LUX", `classifica OCSE inattesa: ${oecd}`);

        // All taxes on property, split by type: one stacked bar per OECD country plus the average, sorted by total,
        // with a legend naming each part and a table whose parts add up to the total of every row.
        assert.equal(await page.$eval("#imposte-patrimonio-title", (el) => el.textContent), "Quanto incassano i Paesi da tutte le imposte sul patrimonio");
        const legend = await page.$$eval("#imposte-patrimonio [aria-label='Legenda'] li", (lis) => lis.map((li) => li.textContent ?? ""));
        assert.equal(legend.length, 5, "legenda del grafico incompleta");
        assert.match(legend.join(" | "), /immobili.*IMU.*patrimonio netto.*4200.*successioni.*transazioni.*registro.*Altre/su);
        const stack = await page.$$eval("[data-stack-row]", (trs) => trs.map((tr) => ({
          code: tr.getAttribute("data-stack-row"),
          year: tr.querySelector("td")?.textContent ?? "",
          parts: [...tr.querySelectorAll("[data-part]")].map((td) => Number(td.getAttribute("data-value"))),
          total: Number(tr.querySelector("[data-total]")?.getAttribute("data-total")),
        })));
        assert.equal(stack.length, 39, `righe del grafico: ${stack.length}`);
        assert.ok(stack.some((row) => row.code === "ITA") && stack.some((row) => row.code === "OECD_REP"));
        for (const [index, row] of stack.entries()) {
          assert.match(row.year, /^20\d\d$/u, `${row.code}: anno non visibile`);
          assert.ok(Math.abs(row.parts.reduce((a, b) => a + b, 0) - row.total) <= 0.002, `${row.code}: le voci non sommano al totale`);
          if (index) assert.ok(row.total <= stack[index - 1].total, `${row.code}: ordine non decrescente`);
        }
        // Bars: the largest total fills the track, Italy's bar is proportionally shorter.
        const widths = await page.$$eval("[data-stack]", (rows) => Object.fromEntries(rows.map((row) => {
          const bar = row.querySelector("span:nth-child(2)");
          const used = [...bar.children].reduce((sum, seg) => sum + seg.getBoundingClientRect().width, 0);
          return [row.getAttribute("data-stack"), used / bar.getBoundingClientRect().width];
        })));
        assert.ok(widths[stack[0].code] > 0.95, `la barra più lunga non riempie la riga: ${widths[stack[0].code]}`);
        const italyRow = stack.find((row) => row.code === "ITA");
        assert.ok(Math.abs(widths.ITA - italyRow.total / stack[0].total) < 0.05, "barra dell'Italia non proporzionale");
        // Italy, category by category: named taxes inside 4100, 4300 and 4400; the 4000 total closes the table.
        const italyTaxes = await page.$$eval("[data-italy-tax]", (trs) => trs.map((tr) => tr.innerText));
        assert.match(italyTaxes.join(" | "), /IMU.*Imposta su successioni.*Imposta di registro/su);
        assert.equal((await page.$$("[data-italy-category]")).length, 6);
        // The OECD "Registration tax" is not the MEF registro: the OECD label is shown and the MEF figure sits next to it.
        assert.match(await page.$eval("[data-italy-tax='L_2771']", (el) => el.innerText), /OCSE: Registration tax/u);
        assert.match(await page.$eval("#imposte-patrimonio", (el) => el.innerText), /MEF riporta 5\.751 milioni di imposta di registro/u);

        // The title names the measure (OECD 4200), not "a wealth tax"; the subtitle says what it includes.
        assert.equal(await page.$eval("#estero-title", (el) => el.textContent), "Quanto incassano i Paesi dalle imposte ricorrenti sul patrimonio netto");
        assert.match(await page.$eval("#estero", (el) => el.innerText), /Gettito in percentuale del PIL · Persone fisiche e società · OCSE, voce 4200/u);
        // Each row shows its year; individuals (4210) never exceed the total for a country, "n.d." is never a zero.
        const cells = await page.$$eval("[data-oecd]", (trs) => trs.map((tr) => ({
          code: tr.getAttribute("data-oecd"),
          year: tr.querySelector("[data-year-cell]")?.textContent ?? "",
          total: Number(tr.querySelector("[data-pct4200]")?.getAttribute("data-pct4200")),
          people: tr.querySelector("[data-pct4210]")?.getAttribute("data-pct4210"),
          shown: tr.querySelector("[data-pct4210]")?.textContent ?? "",
        })));
        for (const row of cells) {
          assert.match(row.year, /^20\d\d$/u, `${row.code}: anno non visibile`);
          if (row.people === "nd") assert.equal(row.shown, "n.d.", `${row.code}: dato mancante non indicato come n.d.`);
          else if (row.code !== "OECD_REP") assert.ok(Number(row.people) <= row.total + 1e-9, `${row.code}: persone fisiche oltre il totale`);
        }
        assert.ok(cells.some((row) => row.people === "nd") && cells.some((row) => row.people === "0"), "servono sia n.d. sia zeri veri");
        assert.match(await page.$eval("#che-cosa-conta", (el) => el.innerText), /Che cosa conta come patrimoniale\?[\s\S]*4000[\s\S]*IMU[\s\S]*4200[\s\S]*4210[\s\S]*4220/u);
        // Italian example: same OECD database, two categories, two years; the OCPI figures keep their own denominators.
        const example = await page.$$eval("[data-example]", (trs) => trs.map((tr) => tr.innerText.replace(/\s+/gu, " ")));
        assert.equal(example.length, 4);
        assert.match(example[0], /0,026%.*0,011%/u);
        assert.match(example[1], /2,427%.*2,252%/u);
        assert.match(example[2], /PIL.*2,4%/u);
        assert.match(example[3], /Entrate tributarie.*5,5%/u);
        assert.deepEqual(await page.$$eval("[data-country]", (trs) => trs.map((tr) => tr.getAttribute("data-country"))), ["Svizzera", "Norvegia", "Spagna", "Francia"]);
        const links = await page.$$eval("#metodo a", (as) => as.map((a) => a.href));
        assert.ok(links.length >= 10 && links.every((href) => href.startsWith("https://")), "fonti non https");

        // Keyboard: the regional table opens with Enter.
        await page.focus("#chi details summary");
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval("#chi details", (el) => el.open), true, "il pannello delle regioni non si apre con la tastiera");
        assert.equal((await page.$$("[data-region]")).length, 20);

        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector("main h1");
        await page.keyboard.press("Tab");
        const skipShown = await page.evaluate(() => /Salta al contenuto/u.test(document.activeElement?.textContent ?? ""));
        assert.ok(skipShown, "il link per saltare al contenuto non compare con Tab");
      },
    });
  }

  await runScenario(browser, {
    suite: "patrimoniale",
    label: "Studi elenca la patrimoniale",
    pathname: "/studi",
    width: 1280,
    expectedFailure,
    async validate(page) {
      assert.ok(await page.$('#patrimoniale a[href="/studi/patrimoniale"]'), "manca la scheda dello studio in /studi");
    },
  });
} finally {
  await closeBrowser(browser);
}
