// /imprese/aiuti-di-stato end to end at 320, 390, 768 and 1280 px.
// Figures are recomputed here from the snapshot rows, not from the page's own library.
// DVNS_COLOR_SCHEME=dark repeats the same checks in the dark theme.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PAGE = "/imprese/aiuti-di-stato";
const theme = process.env.DVNS_COLOR_SCHEME ?? "light";
await waitForServer(baseUrl, { readyPath: PAGE });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/aiuti-di-stato`;
mkdirSync(screenshots, { recursive: true });

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/rna-aiuti-stato.data.json", import.meta.url), "utf8"));
const guarantee = (row) => row.form.startsWith("garanzia-");
const sum = (rows, value = (row) => row.elementCents) => rows.reduce((total, row) => total + value(row), 0);
const it = (value, digits) => value.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const bn = (cents) => it(cents / 1e11, 2);
const plain = data.totals.filter((row) => !guarantee(row));
const guarantees = data.totals.filter(guarantee);
const cut = (table, key) => sum(data.tables[table].filter((row) => !guarantee(row) && row.key === key));
const largest = (table, skip) => data.dimensions[table].filter((item) => item.id !== skip).map((item) => ({ ...item, cents: cut(table, item.id) })).sort((a, b) => b.cents - a.cents);
const flat = (text) => text.replace(/\s+/gu, " ");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 240)}»`);
const ownError = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);

async function assertLayout(page, where) {
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll("main *")].filter((el) => {
      if (el.closest(".table-scroll") || el.closest(".sr-only") || el.closest("svg")) return false;
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && (box.right > innerWidth + 1 || box.left < -1);
    }).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)}`).slice(0, 5),
    h1: document.querySelectorAll("h1").length,
    text: document.querySelector("main").innerText,
  }));
  assert.ok(state.overflow <= 1, `${where}: overflow orizzontale di ${state.overflow}px`);
  assert.deepEqual(state.escaping, [], `${where}: elementi fuori dallo schermo`);
  assert.equal(state.h1, 1, `${where}: un solo h1`);
  assert.doesNotMatch(state.text, /\bNaN\b|\bundefined\b|\bnull\b|Infinity|—/u, `${where}: valore non formattato o trattino lungo`);
}

try {
  for (const width of [320, 390, 768, 1280]) {
    await runScenario(browser, {
      suite: "aiuti-di-stato", label: `Aiuti di Stato ${width}px ${theme}`, pathname: PAGE, width, expectedFailure: ownError,
      async validate(page) {
        assert.equal(await page.$eval("html", (el) => el.dataset.theme), theme);
        await assertLayout(page, `pagina ${width}px`);
        const text = (selector) => page.$eval(selector, (el) => el.innerText);

        // The headline is the total without guarantees; guarantees keep their own figure.
        has(await text("h1"), `${bn(sum(plain))} miliardi`, "titolo");
        has(await text("main header + dl"), it(sum(plain) / 100, 2), "importo esatto");
        has(await text("#garanzie h2"), `${bn(sum(guarantees))} miliardi`, "garanzie");
        assert.ok(!flat(await text("main")).includes(bn(sum(data.totals))), "garanzie e resto non vanno mai sommati");

        const years = [...new Set(data.totals.map((row) => row.year))].sort();
        for (const year of years) {
          // The figure alone: the whole row also contains the year, and «2016» would satisfy a search for «0».
          assert.equal(await text(`[data-year="${year}"] > b`), bn(sum(plain.filter((row) => row.year === year))), `anno ${year}`);
          const own = sum(guarantees.filter((row) => row.year === year));
          assert.equal(await text(`[data-guarantee-year="${year}"] > b`), own ? bn(own) : "0", `garanzie ${year}`);
        }
        has(await text('[data-year="2016"]'), "solo dicembre", "primo anno");
        has(await text('[data-year="2026"]'), "fino al 2 dicembre", "ultimo anno");
        has(await text("main header"), "al 2 dicembre 2026", "periodo nell'introduzione");
        // An incomplete year also looks different from a complete one.
        const shadow = (year) => page.$eval(`[data-year="${year}"] [data-form="altri"]`, (el) => getComputedStyle(el).boxShadow);
        assert.equal(await shadow(2016), await shadow(2026));
        assert.notEqual(await shadow(2026), await shadow(2025), "l'anno incompleto non si distingue");
        assert.doesNotMatch(await page.$eval("main", (el) => el.textContent), /(?<!\d)0,0%/u, "una quota piccola non è zero");
        // Bars share one scale: the drawn width of each year follows its total.
        const drawn = await page.$$eval("[data-year] > span[aria-hidden]", (els) => els.map((el) => [...el.children].reduce((total, part) => total + part.getBoundingClientRect().width, 0) / el.getBoundingClientRect().width));
        const totals = years.map((year) => sum(plain.filter((row) => row.year === year)));
        drawn.forEach((share, i) => assert.ok(Math.abs(share - totals[i] / Math.max(...totals)) < 0.01, `barra ${years[i]}: ${share}`));

        const crisis = (framework, year) => sum(data.frameworks.filter((row) => row.framework === framework && (!year || row.year === year)));
        const reasons = await text("[data-reasons]");
        has(reasons, `${bn(crisis("covid"))} per il COVID e ${bn(crisis("ucraina"))} per l'Ucraina`, "COVID e Ucraina in tutto");
        for (const year of [2023, 2024]) has(reasons, bn(crisis("covid", year)), `COVID ${year}`);
        has(reasons, bn(crisis("ucraina", 2025)), "Ucraina 2025");
        const biomethane = data.tables.measure.filter((row) => row.key === "24991");
        const explained = await text("[data-biomethane]");
        has(explained, `vale ${bn(sum(biomethane.filter((row) => row.year === 2026)))} miliardi nel 2026, con ${data.aids.measure.find((row) => row.key === "24991" && row.year === 2026).aids} aiuti`, "biometano nel 2026");
        has(explained, `vale in tutto ${bn(sum(biomethane))} miliardi`, "biometano in tutto");
        has(explained, `sarebbe a ${bn(totals.at(-1) - sum(biomethane.filter((row) => row.year === 2026)))} miliardi`, "2026 senza biometano");
        assert.equal(await page.$$eval("[data-biomethane] a[href^='https://']", (els) => els.length), 2, "le due cifre esterne hanno la fonte");

        for (const [table, list, rest] of [["body", "enti", "altri-enti"], ["measure", "misure", "altre-misure"], ["size", "dimensione", ""]]) {
          const expected = largest(table, rest).slice(0, 12);
          const shown = await page.$$eval(`[data-list="${list}"] [data-row]:not([data-row="rest"])`, (els) => els.map((el) => [el.dataset.row, el.innerText]));
          assert.deepEqual(shown.map(([id]) => id), expected.map((item) => item.id), `ordine di ${list}`);
          shown.forEach(([id, line], i) => has(line, bn(expected[i].cents), `${list} ${id}`));
          if (rest) has(await text(`[data-list="${list}"] [data-row="rest"]`), bn(sum(plain) - expected.reduce((total, item) => total + item.cents, 0)), `resto di ${list}`);
        }
        has(await text('[data-list="enti"] [data-row="rest"]'), "nomi di enti", "gli altri enti si contano per nome");
        has(await text("#anni"), "contiene anche contributi a fondo perduto", "nota sul finanziamento del rischio");
        for (const item of largest("measure", "altre-misure").slice(0, 12)) {
          const line = await text(`[data-list="misure"] [data-row="${item.id}"]`);
          assert.equal(/\d enti,/u.test(flat(line)), item.bodies > 1, `enti della misura ${item.id}`);
          const alone = await page.$(`[data-largest-aid="${item.id}"]`);
          assert.equal(Boolean(alone), item.largestAidCents > item.cents / 2, `aiuto singolo nella misura ${item.id}`);
          if (alone) {
            const note = await alone.evaluate((el) => el.innerText);
            has(note, `${bn(item.largestAidCents)} miliardi`, "aiuto singolo più grande");
            has(note, "non l'abbiamo potuto verificare", "limite dichiarato");
          }
        }
        // Companies: order and figures from the snapshot, and no personal tax code anywhere on the page.
        assert.deepEqual(await page.$$eval("main > section", (els) => els.map((el) => el.id)), ["anni", "enti", "misure", "societa", "regioni", "settori", "dimensione", "garanzie", "metodo", "fonte"]);
        const companies = data.companies;
        has(await text("#societa h2"), `${it((sum(companies) / sum(plain)) * 100, 1)}%`, "quota delle società");
        has(await text("#societa"), "Le persone fisiche sono comprese nei totali", "persone fisiche");
        const bars = await page.$$eval('[data-list="societa"] [data-row]:not([data-row="rest"])', (els) => els.map((el) => [el.dataset.row, el.querySelector("b").innerText]));
        assert.deepEqual(bars, companies.slice(0, 12).map((row) => [row.taxCode, bn(row.elementCents)]));
        assert.equal(await text('[data-list="societa"] [data-row="rest"] b'), bn(sum(plain) - sum(companies.slice(0, 12))));
        assert.doesNotMatch(await page.$eval("main", (el) => el.innerHTML), /\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/u, "codice fiscale di una persona");
        for (const [list, prefix] of [["nace2", "nace2-"], ["nace21", "nace2.1-"]]) {
          const own = largest("sector").filter((item) => item.id.startsWith(prefix));
          const shown = await page.$$eval(`[data-list="${list}"] [data-row]`, (els) => els.map((el) => [el.dataset.row, el.innerText]));
          shown.forEach(([letter, line], i) => {
            assert.equal(letter.toLowerCase(), own[i].id.slice(prefix.length));
            has(line, bn(own[i].cents), `${list} ${letter}`);
          });
          has(await text(`[data-sectors="${list}"]`), `${bn(own.reduce((total, item) => total + item.cents, 0))} miliardi`, `totale ${list}`);
        }

        assert.equal(await page.$$eval("#regioni path[data-region]", (els) => els.filter((el) => el.dataset.shareClass !== "0").length), 20, "regioni colorate");
        has(await text('[data-region-row="04"]'), bn(cut("region", "trento") + cut("region", "bolzano")), "Trentino-Alto Adige");
        for (const [code, key] of [["03", "lombardia"], ["15", "campania"], ["piu-regioni", "piu-regioni"], ["estero", "estero"], ["extra-regio", "extra-regio"]]) {
          has(await text(`[data-region-row="${code}"]`), bn(cut("region", key)), key);
        }

        // Every panel opens from the keyboard and shows the full names and tables without widening the page.
        const summaries = await page.$$("main details > summary");
        assert.equal(summaries.length, 7);
        for (const summary of summaries) {
          await summary.focus();
          const outline = await summary.evaluate((el) => getComputedStyle(el).outlineStyle);
          assert.notEqual(outline, "none", "il pannello con il focus deve avere un contorno visibile");
          await page.keyboard.press("Enter");
          assert.equal(await summary.evaluate((el) => el.parentElement.open), true, "il pannello non si apre da tastiera");
        }
        await assertLayout(page, `pannelli aperti ${width}px`);
        for (const [table, section] of [["body", "enti"], ["measure", "misure"]]) {
          for (const item of largest(table, table === "body" ? "altri-enti" : "altre-misure").slice(0, 12)) {
            has(await text(`#${section} [data-original="${item.id}"]`), flat(item.label), "nome nel Registro");
          }
        }
        const table = await page.$$eval("[data-company]", (els) => els.map((el) => [el.dataset.company, el.querySelector("small").innerText, ...[...el.querySelectorAll("td")].slice(0, 3).map((cell) => cell.innerText)]));
        assert.deepEqual(table, companies.map((row) => [row.taxCode, flat(row.name), bn(row.elementCents), `${it((row.elementCents / sum(plain)) * 100, 1)}%`, it(row.aids, 0)]));
        for (const row of plain) {
          const amount = row.elementCents < 5e8 ? "meno di 0,01" : bn(row.elementCents);
          has(await text(`[data-table-year="${row.year}"]`), amount, `tabella ${row.year} ${row.form}`);
        }
        const scrollable = await page.$$eval("main .table-scroll", (els) => els.map((el) => [el.tabIndex, el.getAttribute("aria-label")]));
        assert.ok(scrollable.every(([tabIndex, label]) => tabIndex === 0 && label), "le tabelle devono scorrere da tastiera");
        await page.screenshot({ path: `${screenshots}/pagina-${width}-${theme}.png`, fullPage: true });
      },
    });
  }
  for (const width of [390, 1280]) {
    await runScenario(browser, {
      suite: "aiuti-di-stato", label: `Ultime novità in home ${width}px ${theme}`, pathname: "/", width, expectedFailure: ownError,
      async validate(page) {
        const links = await page.$$eval("[data-home-updates] a", (els) => els.map((el) => el.getAttribute("href")));
        assert.equal(links.length, 3, "tre novità");
        assert.equal(links[0], PAGE, "la pagina è la novità più recente");
        await page.$eval("[data-home-updates]", (el) => el.scrollIntoView());
        await page.waitForFunction(() => [...document.querySelectorAll("[data-home-updates] img")].every((img) => img.complete && img.naturalWidth > 0));
        await (await page.$("[data-home-updates]")).screenshot({ path: `${screenshots}/novita-${width}-${theme}.png` });
      },
    });
    await runScenario(browser, {
      suite: "aiuti-di-stato", label: `Link dall'atlante ${width}px ${theme}`, pathname: "/imprese", width, expectedFailure: ownError,
      async validate(page) {
        assert.ok(await page.$(`main a[href="${PAGE}"]`), "manca il link dalla pagina delle imprese");
        await page.screenshot({ path: `${screenshots}/imprese-${width}-${theme}.png` });
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
