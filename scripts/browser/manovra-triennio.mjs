// `/manovra/2027` with its analysis pages, the themed study, the map and list of contributions at 390,
// 768 and 1280 px. Needs the receipt-pinned payload (dvns_snapshots or the local ETL output): like
// the other studies it is not part of the CI gates.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const STUDY = "/studi/manovra-2027-2029";
const HUB = "/manovra/2027";
const LIST = "/manovra/2027/contributi";
// Festivals with a known Comune, from the same payload the page reads.
const payload = JSON.parse(await readFile(new URL("../../src/data/generated/manovra-2027-2029.json", import.meta.url), "utf8"));
const FESTE = payload.beneficiari.filter((b) => b.categoria === "feste" && b.istat).length;
const residents = JSON.parse(await readFile(new URL("../../src/data/generated/manovra-2027-popolazione.json", import.meta.url), "utf8"));
const euro2 = (value) => `${new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" }).format(value)} €`;
/** Municipal ranking per resident, computed here from the payload: [name, euro per resident, residents]. */
const PRO_CAPITE = Object.entries(Object.groupBy(payload.beneficiari.filter((b) => b.istat), (b) => b.istat))
  .map(([code, rows]) => [payload.punti[code].nome, rows.reduce((a, b) => a + (b.cent[0] ?? 0) + (b.cent[1] ?? 0), 0) / 100 / residents.comuni[code], residents.comuni[code]])
  .sort((a, b) => b[1] - a[1]);
const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: STUDY });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const list = (query) => new URL(`${LIST}${query}`, baseUrl).href;
const number = (text) => Number(text.replace("−", "-").replace(/\./gu, "").replace(",", ".").replace(/[^\d.-]/gu, ""));

async function assertLayout(page, where) {
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll("main *")].filter((el) => {
      if (el.closest("[role='region'], [data-contributi-map] [role='group'], nav[aria-label='Contenuti']")) return false;
      const box = el.getBoundingClientRect();
      return box.width && box.height && (box.right > window.innerWidth + 1 || box.left < -1);
    }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`).slice(0, 5),
  }));
  assert.ok(state.overflow <= 1, `${where}: overflow orizzontale di ${state.overflow}px`);
  assert.deepEqual(state.escaping, [], `${where}: elementi fuori dallo schermo`);
}

/** The page index only points to sections that exist. */
async function assertIndex(page) {
  const dead = await page.$$eval("nav[aria-label='Contenuti'] a", (links) => links.map((a) => a.getAttribute("href")).filter((href) => !document.querySelector(href)));
  assert.deepEqual(dead, []);
}
const sum = (rows, i) => rows.reduce((a, r) => a + number(r[i]), 0);
/** What only each page can get wrong: totals on screen, rows per table, words the acts write differently. */
const ANALISI = {
  spesa: async (page, where) => {
    // The rounded shares shown on screen still make 100 euro.
    const shares = (await page.$$eval("#cento li > strong", (s) => s.map((x) => x.textContent))).map(number);
    assert.equal(shares.length, 14);
    assert.ok(Math.abs(shares.reduce((a, b) => a + b, 0) - 100) < 0.8, `${where}: ${shares.join(" + ")}`);
    assert.equal(await page.$$eval("#missioni details", (d) => d.length), 34);
    await page.focus("#missioni summary");
    await page.keyboard.press("Enter");
    await page.waitForSelector("#missioni details[open] tbody tr");
    // Seven missions repay loans: programmes, less the loans, give the total, within the rounding of each row.
    const loans = await page.$$eval("#missioni tbody", (bodies) => bodies.filter((b) => b.querySelector("[data-prestiti]")).map((b) => [...b.rows].map((row) => row.cells[1].textContent)));
    assert.equal(loans.length, 7);
    for (const cells of loans) {
      const values = cells.map(number), total = values.pop();
      assert.ok(Math.abs(values.reduce((a, v) => a + v, 0) - total) <= cells.length / 2, `${where}: ${cells.join(" ")}`);
    }
  },
  "cosa-cambia": async (page, where) => {
    const rows = await page.$$eval("#previsto tbody tr", (trs) => trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent)));
    assert.equal(rows.length, 35);
    // The 34 rows rebuild every printed total, within the rounding of each row.
    const total = rows.pop();
    for (const i of [0, 1, 2, 3, 4]) assert.ok(Math.abs(sum(rows, i) - number(total[i])) <= 17, `${where}: colonna ${i} ${sum(rows, i)} ${total[i]}`);
    // Repaid loans leave the mission that holds them, not only the debt.
    const text = await page.$eval("#previsto table", (table) => table.textContent);
    assert.match(text, /166\.524\+11\.958/u);
    assert.match(text, /109\.302\+6\.265/u);
    assert.match(await page.$eval("#camera li", (li) => li.textContent), /superbonus.*\+18\.483/u);
  },
  entrate: async (page) => {
    assert.equal(await page.$$eval("#camera tbody tr", (r) => r.length), 16);
    assert.match(await page.$eval("#misure table", (table) => table.textContent), /188 \(entrata\)/u);
    // Every tax change is on screen once, with a link to its page; the surcharge on banks is told as removed, not as in force.
    assert.equal(await page.$$eval("#tasse tbody tr", (r) => r.length), payload.fisco.length);
    assert.ok(await page.$$eval("#tasse tbody tr", (rows) => rows.every((r) => /#page=\d+$/u.test(r.querySelector("a[href]")?.getAttribute("href") ?? ""))));
    assert.match(await page.$eval("#tasse-piu", (s) => s.textContent), /0,4% allo 0,8%/u);
    assert.doesNotMatch(await page.$eval("#tasse-piu", (s) => s.textContent), /3 punti di IRES/u);
    assert.match(await page.$eval("#tasse-tolte", (s) => s.textContent), /3 punti di IRES/u);
    assert.match(await page.$eval("#imposte li", (li) => li.textContent), /IRPEF.*258,4 mld.*248,1 mld nel 2026/u);
  },
  previsioni: async (page) => {
    // The source gives no unemployment for 2028: the column is missing, not zero.
    assert.match(await page.$eval("[aria-label^='Tasso di disoccupazione']", (d) => d.getAttribute("aria-label")), /2026 5,7%, 2027 5,6%, 2029 5,5%$/u);
    assert.equal(await page.$$eval("#amministrazione tbody tr", (r) => r.length), 10);
  },
  bonus: async (page) => {
    assert.equal(await page.$$eval("#persone tbody tr, #imprese tbody tr", (r) => r.length), payload.bonus.length);
    // Total first; the switch, by keyboard, changes ranking and tables together and keeps the order.
    const seen = () => page.$$eval("#costo li", (l) => l.filter((x) => x.offsetParent).map((x) => [x.querySelector("span").textContent, x.querySelector("strong").textContent]));
    const cost = "#persone tbody tr td[data-label='Costa']";
    const totals = await seen();
    assert.match(await page.$eval(cost, (c) => c.innerText), /1\.645 mln nel 2027/u);
    await page.focus("main .segmented button:nth-child(2)");
    await page.keyboard.press("Enter");
    await page.waitForFunction((s) => document.querySelector(s).innerText.includes("27,91 € nel 2027"), {}, cost);
    assert.doesNotMatch(await page.$eval(cost, (c) => c.innerText), /1\.645/u);
    const each = await seen();
    assert.deepEqual(each.map((x) => x[0]), totals.map((x) => x[0]));
    // Rebuilt here: over 75, 1,645 million on the residents of Italy.
    assert.equal(each.find((x) => x[0] === "Salute over 75")[1], euro2(1_645_000_000 / residents.italia));
    assert.equal(await page.$$eval("#territorio tbody tr", (t) => t.length), 4);
  },
  finanziamenti: async (page) => {
    assert.equal(await page.$$eval("#nominati li", (l) => l.length), 22);
    assert.match(await page.$eval("#fondo h2", (h) => h.textContent), /798 contributi in 10 ordini/u);
  },
  "voci-insolite": async (page) => {
    assert.equal(await page.$$eval("#curiosita li", (l) => l.length), payload.curiosita.length);
    assert.equal(await page.$$eval("#deputati [class*='people'] li", (l) => l.length), payload.evidenza.flatMap((e) => e.righe).length);
  },
};

try {
  for (const width of [390, 768, 1280]) {
    const where = `${width}px`;
    await runScenario(browser, {
      label: `manovra triennio ${where}`, pathname: STUDY, width, suite: "manovra-triennio", expectedFailure,
      validate: async (page) => {
        assert.equal(await page.$eval("main h1", (h) => h.textContent), "La manovra 2027-2029, tema per tema");
        assert.match(await page.$eval("main aside", (a) => a.textContent), /La manovra è legge.*30 dicembre 2026, n\. 242.*in vigore dal 1 gennaio 2027/u);
        await assertIndex(page);
        for (const id of ["sanita", "pensioni", "scuola", "difesa", "investimenti", "debito", "territori"]) assert.ok(await page.$(`section#${id}`), `${where}: manca ${id}`);
        // The scheme left out: the three votes on screen are those of the Chamber's list, and every amendment opens its own text.
        const votes = await page.$$eval("#opzione-donna ~ ul[aria-label^='Votazione'] li strong", (s) => s.map((x) => x.textContent));
        assert.deepEqual(votes, ["110", "146", "8"], where);
        const tabled = await page.$$eval("#opzione-donna ~ [role='region'] tbody th a", (links) => links.map((a) => new URL(a.href).searchParams.get("idPropostaEmendativa")));
        assert.deepEqual(tabled, ["47.06.", "51.02.", "52.039.", "52.040.", "52.041.", "52.042."], where);
        const outcomes = await page.$$eval("#opzione-donna ~ [role='region'] tbody td", (cells) => cells.map((c) => c.textContent));
        assert.deepEqual([outcomes.filter((o) => /^Votato e respinto/u.test(o)).length, outcomes.filter((o) => /^Non indicato/u.test(o)).length, /né un voto né un ritiro/u.test(outcomes[1])], [1, 4, true], where);
        // Four shares of paragraph 341: without the note a reader would add them to it.
        assert.equal((await page.$$eval("#sanita tbody small", (s) => s.map((x) => x.textContent))).filter((x) => /già compresa nel comma 341/u.test(x)).length, 4);
        assert.match(await page.$eval("#territori h2", (h) => h.textContent), /166,5 miliardi/u);
        assert.doesNotMatch(await page.$eval("main", (m) => m.innerText), /[a-z]ita'(\s|$)/mu);
        await assertLayout(page, where);
      },
    });
    await runScenario(browser, {
      label: `manovra panoramica ${where}`, pathname: HUB, width, suite: "manovra-triennio", expectedFailure,
      validate: async (page) => {
        assert.match(await page.$eval("main aside", (a) => a.textContent), /La manovra è legge.*30 dicembre 2026, n\. 242.*in vigore dal 1 gennaio 2027/u);
        await assertIndex(page);
        const pages = await page.$$eval("#pagine a", (l) => l.map((a) => a.getAttribute("href")));
        for (const name of [...Object.keys(ANALISI), "contributi", "testo-governo"]) assert.ok(pages.includes(`${HUB}/${name}`), `${where}: manca ${name}`);
        // Map: the metric switch changes values, not only the label; the ranking works by keyboard.
        const first = () => page.$eval("[data-fondo-map] ol button", (b) => b.textContent);
        const before = await first();
        await page.click("[data-fondo-map] [role='group'] button:nth-child(2)");
        await page.waitForFunction((t) => document.querySelector("[data-fondo-map] ol button").textContent !== t, {}, before);
        await page.focus("[data-fondo-map] ol li:nth-child(3) button");
        await page.keyboard.press("Enter");
        const picked = await page.$eval("[data-fondo-map] ol li:nth-child(3) button span", (s) => s.textContent);
        await page.waitForFunction((n) => document.querySelector("[data-fondo-map] [aria-live] strong").textContent === n, {}, picked);
        assert.equal(await page.$$eval("[data-fondo-map] ol li", (l) => l.length), 20);
        await assertLayout(page, `${where} panoramica`);
        // From the overview to an analysis and back, by keyboard.
        await page.focus("#cosa-cambia a.btn");
        await Promise.all([page.waitForFunction((p) => location.pathname === p, {}, `${HUB}/cosa-cambia`), page.keyboard.press("Enter")]);
        await page.waitForSelector("#previsto");
        await page.focus(`main nav[aria-label='Percorso'] a[href='${HUB}']`);
        await Promise.all([page.waitForFunction((p) => location.pathname === p, {}, HUB), page.keyboard.press("Enter")]);
      },
    });
    for (const [name, check] of Object.entries(ANALISI)) {
      await runScenario(browser, {
        label: `manovra ${name} ${where}`, pathname: `${HUB}/${name}`, width, suite: "manovra-triennio", expectedFailure,
        validate: async (page) => {
          await check(page, where);
          // Final accents written as apostrophes in the acts must not reach the reader.
          assert.doesNotMatch(await page.$eval("main", (m) => m.innerText), /[a-z]ita'(\s|$)/mu);
          assert.ok(await page.$("#fonti a[href^='https://']"), `${where}: fonti assenti`);
          assert.equal((await page.$$("#altre-title ~ ul a")).length, 11);
          await assertLayout(page, `${where} ${name}`);
        },
      });
    }
    await runScenario(browser, {
      label: `manovra contributi ${where}`, pathname: LIST, width, suite: "manovra-triennio", expectedFailure,
      validate: async (page) => {
        assert.equal(await page.$$eval("main tbody tr", (r) => r.length), 50);
        assert.match(await page.$eval("#elenco", (s) => s.textContent), /798 contributi/u);
        const total = "[data-map-total]", panel = "[data-map-panel]", region = "[data-contributi-map] select", map = "[data-contributi-map] figure > svg";
        const shows = (selector, text) => page.waitForFunction((s, t) => document.querySelector(s).textContent.includes(t), {}, selector, text);
        await shows(total, "per 765 contributi in 478 Comuni");
        const chips = await page.$$("[data-contributi-map] [role='group'][aria-label='Per che cosa'] button");
        assert.equal(chips.length, 14);
        // Keyboard: only festivals, then a Region that has none, then Lombardy.
        await chips[1].focus();
        await page.keyboard.press("Enter");
        await shows(total, `per ${FESTE} contributi`);
        await page.select(region, "20");
        await shows(panel, "Nessun contributo di questo tipo");
        await page.select(region, "03");
        await shows(panel, "Mantova");
        // A small circle far from the others answers to a tap.
        await page.select(region, "");
        await chips[0].click();
        await shows(total, "per 765 contributi");
        await page.$eval(map, (el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        const orune = await page.$eval(map, (el) => { const b = el.getBoundingClientRect(); return { x: b.left + (127.6 / 560) * b.width, y: b.top + (411.2 / 640) * b.height }; });
        await page.mouse.click(orune.x, orune.y);
        await shows(`${panel} h3`, "Orune");
        await assertLayout(page, `${where} mappa`);
        // Per resident: the ranking is the one computed above, small Comuni are flagged, the class filter leaves them out.
        const rank = "[data-contributi-map] ol button";
        const ranking = () => page.$$eval(rank, (l) => l.map((b) => [b.querySelector("span").firstChild.textContent, b.querySelector("strong").textContent]));
        await page.focus("[data-contributi-map] .segmented button:nth-child(2)");
        await page.keyboard.press("Enter");
        await shows(rank, PRO_CAPITE[0][0]);
        assert.deepEqual(await ranking(), PRO_CAPITE.slice(0, 8).map(([name, value]) => [name, euro2(value)]));
        await page.click(rank);
        await page.waitForSelector("[data-piccolo]");
        await page.select("[data-classe]", "3");
        const middle = PRO_CAPITE.filter(([, , n]) => n >= 5000 && n < 20_000);
        await shows(rank, middle[0][0]);
        assert.deepEqual(await ranking(), middle.slice(0, 8).map(([name, value]) => [name, euro2(value)]));
        assert.equal(await page.$("[data-piccolo]"), null);
        await assertLayout(page, `${where} mappa per abitante`);
        // The Regions have their own switch.
        await page.click("#regioni .segmented button:nth-child(2)");
        const first = await page.$$eval("#regioni li", (l) => l.find((x) => x.offsetParent).textContent);
        assert.match(first, /^Calabria4,79 €/u);
        await page.type("#elenco input[name='q']", "mantova trame");
        await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), page.keyboard.press("Enter")]);
        assert.equal(await page.$$eval("main tbody tr", (r) => r.length), 1);
        assert.match(await page.$eval("main tbody tr", (r) => r.textContent), /Comune di Mantova.*400\.000 €.*400\.000 €/u);
        assert.match(await page.$eval("meta[name='robots']", (m) => m.content), /noindex/u);
        await assertLayout(page, `${where} filtro`);
        // Ordered per resident the small place comes first, the rows without a Comune last.
        await page.goto(list("?ordine=abitante"), { waitUntil: "domcontentloaded" });
        assert.match(await page.$eval("main tbody tr", (r) => r.textContent), /Forni di Sopra.*3\.307,61 €907 abitanti/u);
        assert.match(await page.$eval("nav[aria-label='Pagine'] a", (a) => a.href), /ordine=abitante&pagina=2/u);
        await page.goto(list("?ordine=abitante&pagina=16"), { waitUntil: "domcontentloaded" });
        assert.match(await page.$eval("main tbody tr:last-child", (r) => r.textContent), /senza Comune/u);
        await page.goto(list("?pagina=999"), { waitUntil: "domcontentloaded" });
        assert.match(await page.$eval("nav[aria-label='Pagine']", (n) => n.textContent), /Pagina 16 di 16/u);
        assert.equal(await page.$$eval("main tbody tr", (r) => r.length), 48);
        await page.goto(list(`?q=${encodeURIComponent("<script>zzz")}`), { waitUntil: "domcontentloaded" });
        assert.match(await page.$eval("main", (m) => m.textContent), /Nessun contributo corrisponde/u);
        await assertLayout(page, `${where} vuoto`);
      },
    });
    await runScenario(browser, {
      label: `home novità ${where}`, pathname: "/", width, suite: "manovra-triennio", expectedFailure,
      validate: async (page) => {
        const links = await page.$$eval("[data-home-updates] a", (a) => a.map((x) => x.getAttribute("href")));
        assert.equal(links.length, 3);
        assert.ok(links.includes(HUB), `la panoramica manca dalle novità: ${links.join(", ")}`);
        await page.focus(`[data-home-updates] a[href='${HUB}']`);
        await Promise.all([page.waitForFunction((p) => location.pathname === p, {}, HUB), page.keyboard.press("Enter")]);
      },
    });
  }
  console.log("PASS manovra triennio: panoramica, analisi, studio, mappa dei contributi e novità in home a 390, 768 e 1280 px");
} finally {
  await closeBrowser(browser);
}
