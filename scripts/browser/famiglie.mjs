// /spese/famiglie end to end at 390, 768 and 1280 px, plus the grouped /studi archive. The figures
// on the page are recomputed here from the committed Eurostat cells and INPS rows, not from the
// page's own libraries.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PATH = "/spese/famiglie";
await waitForServer(baseUrl, { readyPath: PATH });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);

const snapshot = JSON.parse(readFileSync(new URL("../../src/content/studies/famiglie-pensioni-eurostat.json", import.meta.url), "utf8"));
const cell = (series, ...key) => {
  const found = snapshot.series[series].cells.find((c) => key.every((k, i) => c[i] === k));
  assert.ok(found, `${series} ${key.join("/")} assente nello snapshot`);
  return found[key.length] / 10 ** snapshot.series[series].decimals;
};
const it2 = (value) => value.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const it1 = (value) => value.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const oldIt = cell("exp-pc-gdp", "OLD_SRV", "IT", 2024);
const famIt = cell("exp-pc-gdp", "FAM", "IT", 2024);
const oldEu = cell("exp-pc-gdp", "OLD_SRV", "EU27_2020", 2024);
const famEu = cell("exp-pc-gdp", "FAM", "EU27_2020", 2024);
const perHeadIt =
  oldIt / cell("population-shares", "PC_Y65_MAX", "IT", 2024) / (famIt / cell("population-shares", "PC_Y0_17", "IT", 2024));
const geos = snapshot.geographies.map((g) => g.code).filter((g) => g !== "EU27_2020");
const ratios = geos
  .map((g) => ({ g, r: cell("exp-pc-gdp", "OLD_SRV", g, 2024) / cell("exp-pc-gdp", "FAM", g, 2024) }))
  .sort((a, b) => b.r - a.r);
// Assegno unico: national totals straight from the INPS rows of the "nuclei" table.
const auuRows = JSON.parse(readFileSync(new URL("../../src/data/generated/inps-assegno-unico-2022-2024.data.json", import.meta.url), "utf8"))
  .observations.filter((row) => row.table === "nuclei");
const auuYear = (year) => {
  const rows = auuRows.filter((row) => row.year === year);
  const sum = (key) => rows.reduce((total, row) => total + row[key], 0);
  return { amount: sum("amountMilli"), households: sum("householdCount"), months: sum("monthSum") };
};
const auu2023 = auuYear(2023);
const auu2024 = auuYear(2024);
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
const has = (text, needle, message) => assert.ok(text.replace(/\s+/gu, " ").includes(needle), `${message}: atteso «${needle}»`);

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
      suite: "famiglie",
      label: `Famiglie e figli ${width}px`,
      pathname: PATH,
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "pagina famiglie e figli");
        await assertWholeWords(page, "pagina famiglie e figli");
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        for (const id of ["assegno-unico", "europa", "tempo", "correzioni", "natalita", "fonti"]) {
          assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);
        }
        assert.equal((await page.$$("h1")).length, 1, "la pagina deve avere un solo h1");

        // Headline figures equal the Eurostat cells and the INPS rows.
        const stats = await page.$eval("header dl", (el) => el.innerText);
        has(stats, `${it2(oldIt)}%`, "quota vecchiaia e superstiti diversa dalla fonte");
        has(stats, `${it2(famIt)}%`, "quota famiglie diversa dalla fonte");
        has(stats, `${it1(oldIt / famIt)} a 1`, "rapporto Italia errato");
        has(stats, `${it1(oldEu / famEu)} a 1`, "rapporto UE errato");
        has(stats, `${ratios.findIndex((r) => r.g === "IT") + 1}ª su 27`, "posizione UE errata");
        has(stats, `${it1(auu2023.amount / 1e12)} miliardi`, "assegno unico 2023 diverso dalla fonte INPS");
        has(main, `${it1(cell("exp-mio-eur", "FAM", "IT", 2024) / 1000)} miliardi`, "importo famiglie in euro errato");

        // Assegno unico: three years, 2024 labelled partial by its months per household.
        const annual = "#assegno-unico figure:first-of-type details";
        assert.equal(await page.$eval(annual, (el) => el.open), false);
        await page.focus(`${annual} summary`);
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval(annual, (el) => el.open), true);
        assert.equal((await page.$$(`${annual} tbody tr`)).length, 3);
        const auu = await page.$eval("#assegno-unico", (el) => el.innerText);
        has(auu, "2024 (parziale)", "il 2024 parziale non è segnalato");
        has(auu, `${it1(auu2024.months / auu2024.households)} mensilità`, "mensilità medie 2024 errate");
        has(auu, Math.round(auu2023.amount / 1000 / auu2023.months).toLocaleString("it-IT"), "importo mensile 2023 errato");
        assert.equal((await page.$$("#assegno-unico [data-partial]")).length, 3, "attese tre barre annuali");
        const regionValues = await page.$$eval("#assegno-unico figure:nth-of-type(2) [class*=ratioRow] strong", (els) =>
          els.map((el) => Number((el.textContent ?? "").replace(/\./gu, ""))),
        );
        assert.equal(regionValues.length, 20, "attese 20 regioni");
        regionValues.forEach((v, i) => {
          if (i) assert.ok(regionValues[i - 1] >= v, "regioni non ordinate");
        });

        // Corrections: per head ratio and the published Eurostat 2023 net values.
        const corr = await page.$eval("#correzioni", (el) => el.innerText);
        has(corr, it1(perHeadIt), "rapporto per persona errato");
        for (const [fn, ind] of [["OLD_SRV", "GSP_PC_GDP"], ["OLD_SRV", "NSP_PC_GDP"], ["FAM", "GSP_PC_GDP"], ["FAM", "NSP_PC_GDP"]]) {
          has(corr, `${it2(cell("net-pc-gdp", fn, ind, "IT", 2023))}%`, `${fn} ${ind} assente`);
        }

        // Ranking: 27 countries plus the EU average, ordered, Italy highlighted once.
        const rows = await page.$$eval("#europa [data-focus]", (els) =>
          els.map((el) => ({ focus: el.getAttribute("data-focus"), value: el.querySelector("strong")?.textContent ?? "" })),
        );
        assert.equal(rows.length, 28, "classifica incompleta");
        assert.equal(rows.filter((r) => r.focus === "true").length, 1, "l'Italia deve essere evidenziata una volta");
        const values = rows.map((r) => Number(r.value.replace(",", ".")));
        values.forEach((v, i) => {
          if (i) assert.ok(values[i - 1] >= v, "classifica non ordinata");
        });

        // A gap stays a gap: the EU fertility rate is quoted for its last published year only.
        const natalita = await page.$eval("#natalita", (el) => el.innerText);
        has(natalita, "pubblicato, 2021", "anno dell'ultimo dato UE sulla fecondità errato");
        has(natalita, it2(cell("fertility", "IT", 2024)), "fecondità italiana 2024 errata");

        // Charts: two small multiples with one point per year for Italy and EU. The 2015 Eurostat
        // series break splits every EU line, while the continuous Italian line stays whole.
        assert.equal((await page.$$("#tempo svg")).length, 2, "attesi due grafici");
        assert.equal((await page.$$("#tempo svg circle")).length, 2 * 2 * 14, "punti dei grafici incompleti");
        const solidPathCounts = await page.$$eval("#tempo svg", (svgs) =>
          svgs.map((svg) => [...svg.querySelectorAll("path")].filter((path) => !(path.getAttribute("class") ?? "").includes("estimate")).length),
        );
        assert.deepEqual(solidPathCounts, [3, 3], "il break Eurostat 2015 non separa le serie UE");

        // The data table carries the break flag on the affected EU cells, not only on the Italian year header.
        const timeTable = (await page.$eval("#tempo details", (el) => el.textContent ?? "")).replace(/\s+/gu, "");
        for (const [measure, label] of [["OLD_SRV", "vecchiaia UE"], ["FAM", "famiglie UE"]]) {
          const flagged = `${it2(cell("exp-pc-gdp", measure, "EU27_2020", 2015))}b`;
          assert.ok(timeTable.includes(flagged), `${label}: cella 2015 senza flag b (${flagged})`);
        }
        assert.ok(timeTable.includes("interruzionedellaseriestorica"), "la tabella non spiega il flag b Eurostat");

        // Every source link is official and https.
        const links = await page.$$eval("#fonti a:not([href^='/'])", (as) => as.map((a) => a.href));
        const official = new RegExp(`^(${["https://ec.europa.eu/eurostat/", "https://opendata.inps.it/", "https://www.normattiva.it/", "https://www.gazzettaufficiale.it/"].map(escape).join("|")})`, "u");
        assert.ok(links.length >= 14, "fonti mancanti");
        for (const href of links) assert.match(href, official, "fonte non ufficiale");
        // Internal links of the limits list point to live pages of the site.
        for (const href of await page.$$eval("#fonti a[href^='/']", (as) => as.map((a) => a.getAttribute("href")))) {
          assert.equal((await fetch(new URL(href, baseUrl))).status, 200, `${href} non raggiungibile`);
        }

        // Keyboard: the data table opens with Enter.
        await page.focus("#europa details summary");
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval("#europa details", (el) => el.open), true, "la tabella non si apre con la tastiera");
        assert.equal((await page.$$("#europa details tbody tr")).length, 28, "tabella dei Paesi incompleta");
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector("main h1");
        await page.keyboard.press("Tab");
        const skipShown = await page.evaluate(() => /Salta al contenuto/u.test(document.activeElement?.textContent ?? ""));
        assert.ok(skipShown, "il link per saltare al contenuto non compare con Tab");
      },
    });
  }

  for (const width of [390, 1280]) {
    await runScenario(browser, {
      suite: "famiglie",
      label: `Studi raggruppati per tema ${width}px`,
      pathname: "/studi",
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "archivio studi");
        assert.ok(await page.$('#welfare #famiglie a[href="/spese/famiglie"]'), "manca la scheda famiglie nel tema welfare");
        assert.equal(await page.$('a[href="/studi/famiglie-pensioni"]'), null, "resta un link al vecchio indirizzo");
        // Every theme in the index exists and holds at least one entry; no card is listed twice.
        const anchors = await page.$$eval("nav[aria-label='Temi degli studi'] a", (as) => as.map((a) => a.getAttribute("href")));
        assert.ok(anchors.length >= 6, "indice dei temi incompleto");
        assert.ok(anchors.includes("#fisco"), "manca il tema Fisco");
        for (const anchor of anchors) {
          assert.ok((await page.$$(`${anchor} article`)).length >= 1, `tema ${anchor} vuoto`);
        }
        const ids = await page.$$eval("main article[id]", (els) => els.map((el) => el.id));
        assert.equal(new Set(ids).size, ids.length, "scheda duplicata nell'archivio");
        for (const id of ["exit-tax", "patrimoniale", "otto-e-due-per-mille", "dai-fondi-ai-posti", "studentati-pnrr", "luminarie-natale", "capodanno-piazza",
          "bilancio-stato-2025", "tre-interventi-sprechi", "ex-ilva", "leggi-alla-prova", "dvns-law", "presenze-camera", "costo-magistratura"]) {
          assert.ok(ids.includes(id), `manca la scheda ${id}`);
        }
        assert.equal(await page.$("#altri-paper"), null, "un paper non è assegnato a un tema");
        // Keyboard: the first theme chip is reachable and moves to its section.
        await page.focus("nav[aria-label='Temi degli studi'] a");
        await page.keyboard.press("Enter");
        await page.waitForFunction((target) => location.hash === target, {}, anchors[0]);
      },
    });
  }

  await runScenario(browser, {
    suite: "famiglie",
    label: "Pensioni rimanda a famiglie e figli",
    pathname: "/spese/pensioni",
    width: 1280,
    expectedFailure,
    async validate(page) {
      assert.ok(await page.$('main a[href="/spese/famiglie"]'), "manca il rimando da /spese/pensioni");
    },
  });
} finally {
  await closeBrowser(browser);
}
