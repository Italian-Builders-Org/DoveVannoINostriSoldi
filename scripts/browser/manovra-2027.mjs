// «La manovra 2027 nel testo del Governo» end to end at 390, 768 and 1280 px. Needs the receipt-pinned payload
// (dvns_snapshots or the local ETL output): like the studies it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/manovra/2027/testo-governo" });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
/** «−17.154» / «+2,30 mld €» / «+964 mln €» → millions. */
const millions = (text) => {
  const clean = text.replace(/\s/gu, "");
  const sign = /^[−-]/u.test(clean) ? -1 : 1;
  const n = Number(clean.replace(/\./gu, "").replace(",", ".").replace(/[^\d.]/gu, ""));
  return sign * (/mld/u.test(clean) ? n * 1000 : n);
};

async function assertLayout(page, where) {
  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((f) => window.scrollTo({ top: (document.documentElement.scrollHeight - window.innerHeight) * f, behavior: "instant" }), fraction);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const state = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      escaping: [...document.querySelectorAll("main *")].filter((el) => {
        if (el.closest(".table-scroll, [role='region']")) return false;
        const box = el.getBoundingClientRect();
        return box.width && box.height && (box.right > window.innerWidth + 1 || box.left < -1);
      }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`).slice(0, 5),
    }));
    assert.ok(state.overflow <= 1, `${where} ${fraction}: overflow orizzontale di ${state.overflow}px`);
    assert.deepEqual(state.escaping, [], `${where} ${fraction}: elementi fuori dallo schermo`);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
}

async function assertWholeWords(page, where) {
  const broken = await page.evaluate(() => {
    const out = [];
    for (const cell of document.querySelectorAll("main table th, main table td, main [data-iter] li, main [data-measure-list] li, main [data-measure-years] li, main dl div")) {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const re = /[^\s\-/]+/gu;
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
  assert.deepEqual(broken.slice(0, 10), [], `${where}: parole spezzate`);
}

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      label: `manovra 2027 ${width}px`,
      pathname: "/manovra/2027/testo-governo",
      width,
      suite: "manovra-2027",
      expectedFailure,
      validate: async (page) => {
        const where = `${width}px`;
        assert.equal(await page.$eval("main h1", (h) => h.textContent), "La manovra 2027 nel testo del Governo");
        for (const id of ["iter", "quadro", "saldi", "entrate", "missioni", "misure", "anni", "ministeri", "metodo"]) {
          assert.ok(await page.$(`section h2#${id}`), `${where}: manca la sezione ${id}`);
        }
        // The bill became law: every step of the iter has its date.
        assert.deepEqual(await page.$$eval("[data-iter] li", (l) => l.map((x) => x.dataset.status)), Array(7).fill("done"));

        // The flow rebuilds its total from the four rows shown.
        const flow = await page.$$eval("[data-flow] > div strong", (s) => s.map((x) => x.textContent));
        const parts = flow.slice(0, 4).map(millions);
        assert.ok(Math.abs(parts.reduce((a, b) => a + b, 0) - millions(flow[4])) <= 10, `${where}: il totale del flusso non torna (${flow.join(" | ")})`);

        // Macro chart: every view draws bars and the data table follows the view.
        for (const view of ["deficit", "debito", "prezzi", "spesa", "crescita"]) {
          await page.click(`[data-chart='macro'] button[data-view='${view}']`);
          await page.waitForFunction((v) => document.querySelector(`[data-chart='macro'] button[data-view='${v}']`)?.getAttribute("aria-pressed") === "true", {}, view);
          const bars = await page.$$eval("[data-chart='macro'] path.recharts-rectangle", (p) => p.length);
          assert.ok(bars >= 3, `${where}: vista ${view} senza barre`);
        }

        // Missions: 34 top-level rows; the effect sort puts the superbonus mission (M11) first; a row opens its panel by keyboard.
        assert.equal(await page.$$eval("[data-missions] tbody tr[data-mission]", (r) => r.length), 34);
        assert.equal(await page.$eval("[data-missions] tbody tr[data-mission]", (r) => r.dataset.mission), "M11");
        await page.focus("[data-missions] tr[data-mission='M5'] button");
        await page.keyboard.press("Enter");
        await page.waitForSelector("[data-mission-panel='M5']");
        const panel = await page.$eval("[data-mission-panel='M5']", (p) => p.textContent);
        assert.match(panel, /33\.361/u, `${where}: pannello Difesa senza la spesa a legislazione vigente`);
        assert.match(panel, /4\.058/u);
        await page.click("[data-missions] button[data-sort='codice']");
        assert.equal(await page.$eval("[data-missions] tbody tr[data-mission]", (r) => r.dataset.mission), "M1");

        // Measures 2027: two lists, never empty.
        assert.ok((await page.$$("[data-measures] li")).length >= 20);

        // Multi-year explorer: area filter, year switch, null shown as «non indicato», never as zero.
        await page.select("[data-area-select]", "famiglie");
        const famiglie = await page.$$eval("[data-measure-list] li", (l) => l.map((x) => x.dataset.measure));
        assert.ok(famiglie.includes("irpef") && famiglie.includes("bolloAuto") && !famiglie.includes("ftt"), `${where}: filtro famiglie errato (${famiglie})`);
        const bollo2027 = await page.$eval("[data-measure-list] li[data-measure='bolloAuto'] strong", (s) => s.textContent);
        assert.equal(bollo2027, "non indicato");
        await page.click("[data-multiyear] button[data-year='2028']");
        const bollo2028 = await page.$eval("[data-measure-list] li[data-measure='bolloAuto'] strong", (s) => s.textContent);
        assert.equal(millions(bollo2028), -2385.3, `${where}: bollo auto 2028 (${bollo2028})`);
        assert.equal(await page.$eval("[data-measure-list] li", (l) => l.dataset.measure), "bolloAuto", `${where}: nel 2028 il bollo è la misura più grande delle famiglie`);
        await page.focus("[data-measure-list] li[data-measure='irpef'] button");
        await page.keyboard.press("Enter");
        await page.waitForSelector("[data-measure-panel='irpef']");
        assert.match(await page.$eval("[data-measure-panel='irpef']", (f) => f.textContent), /1\.166 milioni/u);
        assert.deepEqual(await page.$$eval("[data-measure-years] li strong", (s) => s.map((x) => x.textContent)), ["−1.166 mln €", "−495,7 mln €", "−212 mln €"]);
        assert.equal(await page.$$eval("[data-measure-panel='irpef'] path.recharts-rectangle", (p) => p.length), 3);
        await page.select("[data-area-select]", "all");
        assert.equal(await page.$$eval("[data-measure-list] li", (l) => l.length), 40);

        // Amendments per article: the IRPEF panel and the 2027 list link to the filtered list; the table splits modifying and additional proposals.
        assert.match(await page.$eval("[data-measure-panel='irpef'] [data-measure-amendments]", (p) => p.textContent), /57 emendamenti sull'articolo 9\..*38 lo modificano, 19 propongono articoli aggiuntivi.*18 dichiarati inammissibili/su);
        assert.equal(await page.$eval("[data-measure-2027='ssn'] [data-amendments-link]", (a) => a.getAttribute("href")), "/parlamento/emendamenti?articolo=69#elenco");
        const amended = await page.$$eval("[data-table='emendate'] tbody tr", (trs) => trs.map((tr) => [tr.dataset.amendedArticle, ...[...tr.querySelectorAll("td.num, td[class*='num']")].map((td) => td.textContent)]));
        assert.ok(amended.length >= 5, `${where}: tabella emendamenti vuota`);
        assert.deepEqual(amended[0], ["69", "245", "282", "87"], `${where}: art. 69 (${amended[0]})`);
        for (let i = 1; i < amended.length; i += 1) assert.ok(Number(amended[i - 1][1].replace(/\./gu, "")) >= Number(amended[i][1].replace(/\./gu, "")), `${where}: ordine`);

        // Ministries: each row adds up on screen.
        const rows = await page.$$eval("[data-table='ministeri'] tbody tr", (trs) => trs.map((tr) => [...tr.querySelectorAll("td")].slice(0, 3).map((td) => td.textContent)));
        for (const [blv, ddl, total] of rows.slice(0, -1)) assert.equal(millions(blv) + millions(ddl), millions(total), `${where}: ${blv} ${ddl} ${total}`);

        // Buttons keep the site's own colours: the page's link rule must not repaint them (dark text on the red primary).
        const buttons = await page.evaluate(() => [...document.querySelectorAll("main a.btn")].map((a) => {
          const probe = document.createElement("a");
          probe.className = a.className;
          probe.href = "#";
          document.body.append(probe);
          const expected = getComputedStyle(probe).color;
          probe.remove();
          return { text: a.textContent, actual: getComputedStyle(a).color, expected };
        }));
        assert.ok(buttons.length >= 2, `${where}: pulsanti assenti`);
        for (const b of buttons) assert.equal(b.actual, b.expected, `${where}: colore del pulsante «${b.text}»`);

        await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
        await assertWholeWords(page, where);
        await assertLayout(page, where);
        await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = false; }));
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
