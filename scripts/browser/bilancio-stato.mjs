// State budget snapshot (src/data/generated/bilancio-stato.json) end to end at 390, 768 and 1280 px.
// It has no page of its own: revenue since 2011 extends section 01 of /studi/bilancio-stato-2025,
// the 2015-2024 missions are a static section of /stato that must stay readable when OpenBDAP is down.
// The annual accounts of /stato and /stato/legislature are checked against the same snapshots.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const readSnapshot = async (name) => JSON.parse(await readFile(new URL(`../../src/data/generated/${name}`, import.meta.url), "utf8"));
const BUDGET = await readSnapshot("bilancio-stato.json");
const annual = await readSnapshot("rgs-state-payments-2025.json");
const ACCOUNT = {
  year: annual.year,
  cents: annual.totalPaidCents,
  administrations: annual.administrations.length,
  missions: new Set(annual.administrations.flatMap((a) => a.missions.map((m) => m.code))).size,
};
const report = "/studi/bilancio-stato-2025";
await waitForServer(baseUrl, { readyPath: report });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);

/** Horizontal overflow and elements escaping the viewport, outside the scrollable tables. */
async function assertLayout(page, where) {
  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
    await page.evaluate((f) => window.scrollTo({ top: (document.documentElement.scrollHeight - window.innerHeight) * f, behavior: "instant" }), fraction);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const state = await page.evaluate(() => {
      const escaping = [...document.querySelectorAll("[data-state-revenue] *, [data-state-missions] *")].filter((el) => {
        if (el.closest('[role="region"]') || el.closest("svg")) return false;
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height) return false;
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none" || style.position === "absolute") return false;
        return box.right > window.innerWidth + 1 || box.left < -1;
      }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`).slice(0, 5);
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, escaping };
    });
    assert.ok(state.overflow <= 1, `${where} ${fraction}: overflow orizzontale di ${state.overflow}px`);
    assert.deepEqual(state.escaping, [], `${where} ${fraction}: elementi fuori dallo schermo`);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
}

const text = (page, selector) => page.$eval(selector, (el) => el.innerText.replace(/\s+/gu, " ").trim());
const clickByText = async (page, scope, label) => {
  const handle = await page.evaluateHandle((s, l) => [...document.querySelectorAll(`${s} button`)].find((b) => b.textContent.trim() === l), scope, label);
  assert.ok(handle.asElement(), `pulsante «${label}» assente in ${scope}`);
  await handle.asElement().click();
};

async function assertCommon(page, scope, where) {
  const body = await text(page, scope);
  assert.doesNotMatch(body, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, `${where}: valore non formattato`);
  assert.doesNotMatch(body, /(?<![\d.])0,0 mld/u, `${where}: un importo piccolo appare come zero`);
  const links = await page.$$eval(`${scope} a[target=_blank]`, (as) => as.map((a) => a.href));
  assert.ok(links.length >= 1 && links.every((href) => /^https:\/\/(openbdap|www)\.rgs\.mef\.gov\.it\//u.test(href)), `${where}: fonte non ufficiale`);
  const dupes = await page.$$eval("[id]", (els) => {
    const seen = new Map();
    for (const el of els) seen.set(el.id, (seen.get(el.id) ?? 0) + 1);
    return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
  });
  assert.deepEqual(dupes, [], `${where}: id duplicati`);
  // A checkbox is hit through its label: the label is the target.
  const small = await page.$$eval(`${scope} button, ${scope} input, ${scope} summary`, (els) => els.map((el) => el.closest("label") ?? el).filter((el) => el.getBoundingClientRect().height < 24 && getComputedStyle(el).display !== "none").map((el) => el.outerHTML.slice(0, 60)));
  assert.deepEqual(small, [], `${where}: bersagli sotto i 24px`);
}

try {
  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      suite: "bilancio-stato",
      label: `Rapporto 2025, entrate dal 2011 ${width}px`,
      pathname: report,
      width,
      expectedFailure,
      async validate(page) {
        const block = "#soldi-in-entrata [data-state-revenue]";
        assert.ok(await page.$(block), "le entrate dal 2011 non sono nella sezione 01 del rapporto");
        // The existing 2025 view of the section is still there, untouched.
        assert.ok(await page.$("#soldi-in-entrata #chart-revenue-caption"), "manca il grafico delle entrate 2025 del rapporto");
        assert.match(await text(page, "#soldi-in-entrata"), /783,17/u);

        // Totals: Rendiconto 2025, art. 3 (accertato) and the 2011-2025 OpenBDAP series.
        assert.match(await text(page, "[data-readout-year]"), /^2025 accertate 661,9 mld incassate 642,3 mld previste/u);
        const rows = await page.$$eval("figure[data-revenue-view] .chart-data tbody tr", (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent.trim())));
        assert.equal(rows.length, 15);
        assert.deepEqual(rows.at(-1).slice(0, 3), ["2025", "661,9 mld", "642,3 mld"]);
        assert.deepEqual(rows[0].slice(4), ["n.d.", "135,5 mld", "45,5 mld"], "IRPEF prima del 2014 deve restare vuota");
        const overlap = await page.$$eval("figure[data-revenue-view] svg text[class*=endLabel]", (els) => {
          const boxes = els.map((el) => el.getBoundingClientRect());
          return boxes.some((a, i) => boxes.some((b, j) => i < j && a.top < b.bottom && b.top < a.bottom));
        });
        assert.equal(overlap, false, "etichette di fine linea sovrapposte");

        await clickByText(page, "figure[data-revenue-view]", "IRPEF, IVA, IRES");
        await page.waitForSelector('figure[data-revenue-view="imposte"]');
        // IVA and IRES start in 2011, IRPEF only in 2014: the title follows the data.
        assert.match(await text(page, "#entrate-caption"), /accertate, 2011-2025 .*IRPEF dal 2014/u);
        assert.match(await text(page, "[data-readout-year]"), /IRPEF 242,2 mld IVA 206,5 mld IRES 65,1 mld/u);
        await page.focus('figure[data-revenue-view] input[type="range"]');
        await page.keyboard.press("ArrowLeft");
        await page.waitForFunction(() => document.querySelector("[data-readout-year]").dataset.readoutYear === "2024");
        assert.match(await text(page, "[data-readout-year]"), /IRPEF 249,4 mld/u);
        await clickByText(page, "figure[data-revenue-view]", "Tutte le tasse");
        // The chart is drawn at its real width: its text must stay readable on a phone.
        const smallest = await page.$$eval("figure[data-revenue-view] svg text", (els) => Math.min(...els.map((el) => el.getBoundingClientRect().height)));
        assert.ok(smallest >= 11, `testo del grafico alto ${smallest.toFixed(1)}px`);
        // 2020 is the tenth of the 15 hover areas, one per year.
        const hit = (await page.$$("figure[data-revenue-view] svg rect"))[9];
        await hit.scrollIntoView();
        const box = await hit.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForFunction(() => document.querySelector("[data-readout-year]").dataset.readoutYear === "2020");
        assert.match(await text(page, "[data-readout-year]"), /accertate 480,8 mld/u);

        // Composition by tipologia (2023 coding), checked against table 6 bis by the ETL.
        const firstItem = () => text(page, "figure[data-composition-year] ol li:first-child");
        assert.match(await firstItem(), /^Imposta sul reddito delle persone fisiche 242,2 mld · 36,6%/u);
        await clickByText(page, "figure[data-composition-year]", "2023");
        await page.waitForSelector('figure[data-composition-year="2023"]');
        assert.match(await firstItem(), /234,9 mld/u);

        await assertCommon(page, block, `rapporto ${width}`);
        await page.evaluate(() => document.querySelectorAll("[data-state-revenue] details").forEach((d) => { d.open = true; }));
        await assertLayout(page, `rapporto ${width}`);
      },
    });

    await runScenario(browser, {
      suite: "bilancio-stato",
      label: `Stato, conti ${ACCOUNT.year} ${width}px`,
      pathname: `/stato?anno=${ACCOUNT.year}`,
      width,
      expectedFailure,
      async validate(page) {
        // The annual accounts are the same live or from the stored copy: amounts must match the snapshot.
        const total = Number(await page.$eval("[data-totale]", (el) => el.dataset.totale));
        assert.ok(Math.abs(total * 100 - ACCOUNT.cents) < 100, `totale ${total}`);
        assert.equal(await page.$$eval("#ministeri li a", (as) => as.length), ACCOUNT.administrations);
        // Debt is stated in the text and left out of the bars.
        assert.equal(await page.$$eval("#missioni li", (lis) => lis.length), ACCOUNT.missions - 1);
        assert.doesNotMatch(await text(page, "#missioni ol"), /Debito pubblico/u);
        assert.equal(await page.$("#mesi"), null, "i mesi non si mescolano ai conti annuali");
        assert.equal(await page.$eval('nav[aria-label="Periodo dei pagamenti"] [aria-current]', (a) => a.textContent), `Conti definitivi ${ACCOUNT.year}`);
        assert.ok(await page.$$eval('nav[aria-label="Periodo dei pagamenti"] a', (as) => as.every((a) => a.getBoundingClientRect().height >= 44)));
        assert.doesNotMatch(await text(page, "main"), /MINISTERO|HTML|JSON|non disponibile/u);
        await assertLayout(page, `stato conti ${width}`);
      },
    });

    await runScenario(browser, {
      suite: "bilancio-stato",
      label: `Legislature ${width}px`,
      pathname: "/stato/legislature",
      width,
      expectedFailure,
      async validate(page) {
        const { series } = BUDGET.spesa;
        const paid = series.years.map((_, i) => (series.primaria.pagamentiCompetenza[i] + series.primaria.pagamentiResidui[i]).toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
        assert.deepEqual(await page.$$eval("#anni [role=img] small", (els) => els.map((el) => el.textContent)), paid);
        assert.equal(await page.$$eval("#anni [data-voto]", (els) => els.length), 2);
        assert.deepEqual(await page.$$eval("[data-legislatura]", (els) => els.map((el) => el.dataset.legislatura)), ["XVII", "XVIII"]);
        assert.equal(await page.$$eval("#tabella tbody tr", (trs) => trs.length), series.years.length + 1);
        await assertLayout(page, `legislature ${width}`);
      },
    });

    await runScenario(browser, {
      suite: "bilancio-stato",
      label: `Stato, missioni 2015-2024 ${width}px`,
      pathname: "/stato",
      width,
      expectedFailure,
      async validate(page) {
        // Static section: present whether OpenBDAP answers, falls back or is down.
        const fig = "#missioni-nel-tempo figure[data-missions-year]";
        await page.waitForSelector(fig);
        assert.equal(await page.$eval(`${fig} ol`, (ol) => ol.dataset.missionCount), "34");
        assert.equal(await page.$$eval(`${fig} ol li`, (lis) => lis.length), 12);
        assert.match(await text(page, `${fig} ol li:first-child`), /^Debito pubblico 368,6 mld · 31,8%/u);
        // 2025 is shown by the live view of the page: the series must not repeat it.
        const years = await page.$$eval(`${fig} [aria-label="Anno"] button`, (bs) => bs.map((b) => b.textContent.trim()));
        assert.deepEqual(years, ["2015", "2022", "2023", "2024"]);
        await page.click(`${fig} button[aria-expanded]`);
        assert.equal(await page.$$eval(`${fig} ol li`, (lis) => lis.length), 34);
        await page.click(`${fig} input[type="checkbox"]`);
        await page.waitForFunction((f) => document.querySelector(`${f} ol`).dataset.missionCount === "33", {}, fig);
        assert.match(await text(page, `${fig} ol li:first-child`), /^Relazioni finanziarie con le autonomie territoriali 148,3 mld/u);
        await clickByText(page, fig, "Impegnati");
        await page.waitForSelector('figure[data-missions-measure="impegni"]');
        await clickByText(page, fig, "2015");
        await page.waitForSelector('figure[data-missions-year="2015"]');
        assert.match(await text(page, `${fig} ol li:first-child`), /^Relazioni finanziarie con le autonomie territoriali 117,2 mld/u);
        // Keyboard: Enter on the second row selects it and the detail follows.
        await page.focus(`${fig} ol li:nth-child(2) button`);
        await page.keyboard.press("Enter");
        const code = await page.$eval("[data-mission-detail]", (el) => el.dataset.missionDetail);
        assert.notEqual(code, "003", "la tastiera non cambia la missione selezionata");
        const detail = await page.$$eval("[data-mission-detail] tbody tr", (trs) => trs.map((tr) => tr.firstElementChild.textContent));
        assert.deepEqual(detail, ["2015", "2022", "2023", "2024"]);
        assert.doesNotMatch(await text(page, "#missioni-nel-tempo"), /Svil\.|\bstenibile|Amm\. Gen\.|intern\. zione|paesagg\./u, "nome abbreviato della tavola 11");

        await assertCommon(page, "#missioni-nel-tempo", `stato ${width}`);
        await page.evaluate(() => document.querySelectorAll("#missioni-nel-tempo details").forEach((d) => { d.open = true; }));
        await assertLayout(page, `stato ${width}`);
      },
    });
  }

  await runScenario(browser, {
    suite: "bilancio-stato",
    label: "Nessuna pagina duplicata",
    pathname: "/studi",
    width: 1280,
    expectedFailure,
    async validate(page) {
      assert.equal(await page.$('a[href="/studi/entrate-spese-stato"]'), null, "/studi rimanda ancora a una pagina duplicata");
      const response = await fetch(new URL("/studi/entrate-spese-stato", baseUrl));
      assert.equal(response.status, 404);
    },
  });
} finally {
  await closeBrowser(browser);
}
