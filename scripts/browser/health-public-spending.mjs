import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { defaultArtifactsDir, defaultBaseUrl } from "./harness.mjs";
import {
  assertSsnHistoryStoricoContent,
  waitForSsnHistoryStoricoPage,
} from "./ssn-storico-ready.mjs";

const exactEuro = (amount) => new Intl.NumberFormat("it-IT", {
  style: "currency", currency: "EUR", maximumFractionDigits: 2, useGrouping: "always",
}).format(amount);

export async function inspectHealthHistory(page) {
  const entry = 'main a[href="/spese/sanita?anno=2014"]';
  await page.focus(entry);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.pathname === "/spese/sanita");
  await page.waitForSelector('[data-testid="health-total"]');
  assert.equal(new URL(page.url()).searchParams.get("anno"), "2014");
  assert.equal(await page.$$eval("main h1", (elements) => elements.length), 1);
  const series = await page.evaluate(async () => {
    const response = await fetch("/api/spese/cofog?paese=IT&funzione=GF07");
    if (!response.ok) throw new Error(`Sanità COFOG API: ${response.status}`);
    return response.json();
  });
  assert.equal(series.observations.length, 11);
  assert.ok(series.observations.every((point) => point.geo === "IT" && point.function === "GF07"));

  const hierarchy = await page.evaluate(() => {
    const top = (selector) => document.querySelector(selector).getBoundingClientRect().top;
    const svg = document.querySelector('svg[aria-labelledby="health-chart-title health-chart-desc"]');
    const list = document.querySelector('ol[aria-label="Spesa PA per la sanità per anno"]');
    return {
      width: innerWidth,
      historyFirst: top("#health-history-title") < top("#ssn-accounting-title"),
      linkFirst: top('main header a[href="/spese/sanita/storico"]') < top("#health-history-title"),
      svgVisible: getComputedStyle(svg).display !== "none",
      listVisible: getComputedStyle(list).display !== "none",
      target: document.querySelector("#health-year").getBoundingClientRect().height,
    };
  });
  assert.ok(hierarchy.historyFirst && hierarchy.linkFirst, "History must precede SSN detail tables");
  assert.equal(hierarchy.svgVisible, hierarchy.width > 620);
  assert.equal(hierarchy.listVisible, hierarchy.width <= 620);
  assert.ok(hierarchy.target >= 44);

  await page.focus('[data-testid="health-annual"] summary');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector('[data-testid="health-annual"]').open);
  const rows = await page.$$eval('[data-testid="health-annual"] tbody tr', (elements) => elements.map((row) => [...row.cells].map((cell) => cell.textContent)));
  for (const point of series.observations) {
    const row = rows.find((row) => row[0] === String(point.year));
    assert.equal(row?.[1], exactEuro(point.amountCents / 100));
    assert.ok(row?.[2].includes(new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(point.shareOfGdpHundredths / 100)));
  }
  const table = '[data-testid="health-annual"] .table-scroll';
  await page.focus(table);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("role")), "region");
  if (await page.$eval(table, (element) => element.scrollWidth > element.clientWidth)) {
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction((selector) => document.querySelector(selector).scrollLeft > 0, {}, table);
  }
  await page.focus("#fonti-sanita-pa > summary");
  await page.keyboard.press("Enter");
  assert.match(await page.$eval("#fonti-sanita-pa", (element) => element.innerText), /non vanno sommati/);
  assert.match(await page.$eval("#fonti-sanita-pa", (element) => element.innerText), /SHA-256/);

  await page.waitForSelector('[data-testid="sha-health-panel"]');
  assert.match(await page.$eval("#sha-health-title", (element) => element.textContent), /Eurostat SHA · 2014/);
  const sha2014 = await page.evaluate(async () => {
    const response = await fetch("/api/sanita/sha?anno=2014&schema=TOT_HF");
    if (!response.ok) throw new Error(`SHA API: ${response.status}`);
    return response.json();
  });
  assert.equal(sha2014.observations.length, 1);
  const shaEuros = sha2014.observations[0].amountCents / 100;
  const shaCompact = `${new Intl.NumberFormat("it-IT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: "always",
  }).format(shaEuros / 1_000_000_000)} mld €`;
  assert.equal(await page.$eval('[data-testid="sha-TOT_HF"]', (element) => element.textContent), shaCompact);
  assert.match(await page.$eval('[data-testid="sha-health-panel"]', (element) => element.innerText), /non si somm|Non sommare/i);

  for (const year of [2014, 2020, 2024]) {
    if (year !== 2014) {
      await page.select("#health-year", String(year));
      await page.focus('form[action="/spese/sanita"] button');
      // Not networkidle0: Chromium holds the router's /storico prefetches open ~7 s before aborting them.
      await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.keyboard.press("Enter")]);
    }
    assert.equal(new URL(page.url()).searchParams.get("anno"), String(year));
    const expected = series.observations.find((point) => point.year === year);
    const summary = await page.$eval('section[aria-labelledby="health-total-title"]', (element) => element.textContent);
    assert.ok(summary.includes(exactEuro(expected.amountCents / 100)));
    const compact = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" }).format(expected.amountCents / 100_000_000_000);
    assert.equal(await page.$eval('[data-testid="health-total"]', (element) => element.textContent), `${compact} mld €`);
    const gdpShare = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(expected.shareOfGdpHundredths / 100);
    assert.ok(summary.includes(`${gdpShare}% del PIL`));
    assert.match(await page.$eval("#health-total-title", (element) => element.textContent), new RegExp(String(year)));
    assert.match(await page.$eval("#ssn-accounting-title", (element) => element.textContent), /2024/);
    assert.match(await page.$eval("#posti-letto", (element) => element.innerText), /1° gennaio 2023/);
    assert.match(await page.$eval("#sha-health-title", (element) => element.textContent), new RegExp(`Eurostat SHA · ${year}`));
    const shaYear = await page.evaluate(async (selectedYear) => {
      const response = await fetch(`/api/sanita/sha?anno=${selectedYear}&schema=TOT_HF`);
      if (!response.ok) throw new Error(`SHA API: ${response.status}`);
      return response.json();
    }, year);
    const shaYearCompact = `${new Intl.NumberFormat("it-IT", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      useGrouping: "always",
    }).format(shaYear.observations[0].amountCents / 100 / 1_000_000_000)} mld €`;
    assert.equal(await page.$eval('[data-testid="sha-TOT_HF"]', (element) => element.textContent), shaYearCompact);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), `Sanità ${year}: overflow`);
  }
  await page.reload({ waitUntil: "load" });
  assert.equal(await page.$eval("#health-year", (element) => element.value), "2024");
  const theme = await page.$eval("html", (element) => element.dataset.theme);
  const directory = path.join(defaultArtifactsDir(), "health-history", `${theme}-${hierarchy.width}`);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "state.json"), JSON.stringify({ ...hierarchy, years: rows, theme }, null, 2));
  const chart = await page.$('section[aria-labelledby="health-history-title"]');
  await chart.screenshot({ path: path.join(directory, "history.png") });

  if ([390, 1280].includes(hierarchy.width)) {
    const storicoLink = 'main header a[href="/spese/sanita/storico"]';
    await page.focus(storicoLink);
    await Promise.all([
      waitForSsnHistoryStoricoPage(page),
      page.keyboard.press("Enter"),
    ]);
    await assertSsnHistoryStoricoContent(page);
    const picker = "#ssn-history-series";
    const values = () => page.$$eval("main figure[aria-labelledby='ssn-series-title'] dd", (cells) =>
      cells.map((cell) => cell.textContent.trim()),
    );
    const costs = await values();
    assert.equal(costs.length, 13, "SSN: serie annuale incompleta");
    await page.select(picker, "personnelCost");
    await page.waitForFunction(() => document.querySelector("#ssn-series-title")?.textContent.includes("BA2080"));
    const staff = await values();
    assert.equal(staff.length, costs.length);
    assert.notDeepEqual(staff, costs, "SSN: importi invariati dopo la selezione");
    await page.focus("main details summary");
    await page.keyboard.press("Enter");
    const totals = await page.$$eval("main details[open] table tbody tr", (rows) =>
      rows.map((row) => [row.cells[1].textContent.trim(), row.cells[2].textContent.trim()]),
    );
    assert.deepEqual(totals.map(([cost]) => cost), costs, "SSN: costi diversi dalla tabella");
    assert.deepEqual(totals.map(([, salary]) => salary), staff, "SSN: personale diverso dalla tabella");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "SSN history: overflow");
  }
  console.log(`PASS Sanità history ${theme} ${hierarchy.width}px: home year, source values, keyboard, scope, reload, layout`);
}

export async function inspectInvalidHealthYears(baseUrl = defaultBaseUrl()) {
  for (const query of ["anno=", "anno=2013", "anno=2025", "anno=2024x", "anno=2024&anno=2023"]) {
    const response = await fetch(new URL(`/spese/sanita?${query}`, baseUrl));
    const html = await response.text();
    assert.ok(response.status === 404 || (response.status === 200 && /name="robots" content="noindex"/.test(html)), `invalid health selection ${query}`);
    assert.doesNotMatch(html, /data-testid="health-total"/);
  }
}
