import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import snapshot from "../../src/data/generated/consulenti-regionali.json" with { type: "json" };
import {
  closeBrowser,
  defaultBaseUrl,
  launchBrowser,
  runScenario,
  waitForServer,
} from "./harness.mjs";

const exactEuro = (amount) =>
  new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
    useGrouping: "always",
  }).format(amount).replace(/\s/gu, " ");
/** Euro amounts use a no-break space: compare them with a plain one. */
const clean = (value) => value.replace(/\s+/gu, " ").trim();

const region = (label) => label.replace(/^Emilia Romagna$/u, "Emilia-Romagna").split("/")[0];

/** Totals and every region of one year, equal to the snapshot; the two spellings of Emilia-Romagna are one row. */
async function assertYear(page, item) {
  const expected = new Map();
  for (const row of item.territories) {
    const name = region(row.territoryLabel);
    const previous = expected.get(name) ?? { assignments: 0, paidCents: 0 };
    expected.set(name, { assignments: previous.assignments + row.assignments, paidCents: previous.paidCents + row.paidCents });
  }
  assert.ok(clean(await page.$eval('[data-testid="territori-summary"]', (el) => el.textContent)).includes(exactEuro(item.paidCents / 100)));
  const cells = await page.$$eval('[data-testid="territori-table"] tbody tr', (all) => all.map((row) => [...row.cells].map((cell) => cell.textContent)));
  const rows = cells.map((row) => row.map(clean));
  assert.equal(rows.length, expected.size);
  for (const [name, values] of expected) {
    const row = rows.find(([label]) => label === name);
    assert.ok(row, `manca ${name}`);
    assert.equal(row[1], values.assignments.toLocaleString("it-IT", { useGrouping: "always" }));
    assert.equal(row[3], exactEuro(values.paidCents / 100));
  }
  const widths = await page.$$eval("#regioni ol li b", (all) => all.map((el) => Number.parseFloat(el.style.width)));
  const paid = [...expected.values()].map((v) => v.paidCents).sort((a, b) => b - a);
  assert.equal(widths.length, paid.length);
  widths.forEach((width, i) => assert.ok(Math.abs(width - (100 * paid[i]) / paid[0]) < 0.01, "barra non proporzionale"));
}

export async function inspectIncarichiTerritori(page) {
  await page.waitForSelector('[data-testid="territori-summary"]');
  assert.equal(await page.$$eval("main h1", (elements) => elements.length), 1);
  await assertYear(page, snapshot.years.at(-1));
  assert.ok(await page.$('[data-testid="territori-partial-year"]'), "anno parziale non dichiarato");

  await page.focus("#regioni summary");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#regioni details").open);
  await page.focus('[data-testid="territori-table"]');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("role")), "region");

  const closed = snapshot.years[0];
  await page.focus(`main nav[aria-label="Anno"] a[href$="anno=${closed.year}"]`);
  await page.keyboard.press("Enter");
  await page.waitForFunction((year) => new URLSearchParams(location.search).get("anno") === String(year) && document.querySelector('main nav[aria-label="Anno"] [aria-current="page"]')?.textContent === String(year), { timeout: 15_000 }, closed.year);
  await assertYear(page, closed);
  assert.equal(await page.$('[data-testid="territori-partial-year"]'), null);

  const api = await page.evaluate(async (year) => {
    const response = await fetch(`/api/incarichi/territori?anno=${year}`);
    if (!response.ok) throw new Error(`API territori: ${response.status}`);
    return response.json();
  }, closed.year);
  assert.equal(api.ok, true);
  assert.equal(api.selectedYear, closed.year);
  assert.equal(api.data.paidCents, closed.paidCents);
  assert.equal(api.data.territories.length, closed.territoryCount);
  assert.match(await page.$eval("#metodo", (el) => el.textContent), /Dipartimento della Funzione Pubblica/);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await waitForServer(defaultBaseUrl());
  const browser = await launchBrowser();
  try {
    for (const width of [390, 768, 1280]) {
      await runScenario(browser, {
        label: `Incarichi territori ${width}px`,
        pathname: "/incarichi/territori",
        width,
        validate: inspectIncarichiTerritori,
        suite: "incarichi-territori",
      });
      console.log(`PASS incarichi territori ${width}px`);
    }
  } finally {
    await closeBrowser(browser);
  }
}
