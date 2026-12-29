import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const records = 'section[aria-labelledby="results-title"] article';

// Form submits and gotos are full navigations: wait for "load", the assertions read server HTML.
async function submit(page) {
  await page.focus('main button[type="submit"]');
  await Promise.all([
    page.waitForNavigation({ waitUntil: "load" }),
    page.keyboard.press("Enter"),
  ]);
}

async function cupSearch(page, cup) {
  await page.focus('input[name="cup"]');
  await page.$eval('input[name="cup"]', (input) => input.select());
  await page.keyboard.type(cup);
  await submit(page);
}

export async function inspectPnrrProjects(page) {
  const width = page.viewport().width;
  const directory = "artifacts/browser/pnrr-projects";
  await mkdir(directory, { recursive: true });
  assert.match(await page.$eval("h1", (node) => node.textContent), /Dove vanno i soldi del PNRR/);
  assert.match(await page.$eval("main", (node) => node.innerText), /285\.992/);
  assert.match(await page.$eval("main", (node) => node.textContent), /Finanziamento non significa pagamento/);
  assert.match(await page.$eval('dl[aria-label="Il PNRR in numeri"]', (node) => node.innerText), /Assegnati ai progetti\s*171,3 miliardi[\s\S]*Già pagati\s*101,4 miliardi/i);
  // The overview draws the plan; the list of projects opens only with a search.
  assert.equal(await page.$$eval(records, (rows) => rows.length), 0);
  assert.equal(await page.$$eval('ol[aria-label="Assegnato e pagato per missione"] li', (rows) => rows.length), 7);
  assert.equal(await page.$$eval('ol[aria-label="Assegnato e pagato per Regione"] li', (rows) => rows.length), 20);
  assert.equal(await page.$$eval('svg[aria-label^="Mappa delle Regioni"] path[data-passo]', (paths) => paths.length), 20);
  const scale = await page.$$eval('ol[aria-label="Assegnato e pagato per Regione"] li', (rows) => rows.map((row) => row.querySelector("i > b").getBoundingClientRect().width));
  assert.ok(scale.every((bar, index) => index === 0 || bar <= scale[index - 1] + 1), "bars follow the amounts");
  await page.screenshot({ path: join(directory, `overview-${width}.png`), fullPage: true });
  await page.goto(new URL("/pnrr?comune=", page.url()).href, { waitUntil: "load" });
  const summary = await page.$eval('dl[aria-label="Totali delle registrazioni trovate"]', (node) => node.innerText);
  assert.match(summary, /171\.315\.490\.777,86 €/);
  assert.match(summary, /101\.355\.085\.024,39 €/);
  assert.equal(await page.$$eval(records, (rows) => rows.length), 25);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
  await page.screenshot({ path: join(directory, `catalog-${width}.png`), fullPage: false });
  const firstCups = await page.$$eval(`${records} dd a`, (links) => links.map((link) => link.href));
  const next = 'nav[aria-label="Pagine risultati PNRR"] a';
  await page.focus(next);
  await page.keyboard.press("Tab");
  await page.keyboard.down("Shift"); await page.keyboard.press("Tab"); await page.keyboard.up("Shift");
  assert.ok(await page.$eval(next, (node) => document.activeElement === node && getComputedStyle(node).outlineStyle !== "none"));
  // The pager is a router link: no load event, so wait for the network instead.
  await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.keyboard.press("Enter")]);
  assert.match(await page.$eval("#results-title + p", (node) => node.textContent), /Mostrate 26 a 50/);
  const jsonHref = await page.$eval('section[aria-labelledby="results-title"] a[href^="/api/pnrr/progetti"]', (link) => link.href);
  assert.equal(new URL(jsonHref).searchParams.get("cursor"), new URL(page.url()).searchParams.get("cursor"));
  const secondCups = await page.$$eval(`${records} dd a`, (links) => links.map((link) => link.href));
  assert.notDeepEqual(firstCups, secondCups);
  // A town is typed by name: one code opens its projects, two codes ask which one.
  await page.goto(new URL("/pnrr", page.url()).href, { waitUntil: "load" });
  await page.focus('input[name="comune"]');
  await page.keyboard.type("matera");
  await submit(page);
  assert.equal(new URL(page.url()).searchParams.get("territory"), "077014");
  assert.equal(await page.$eval('input[name="comune"]', (input) => input.value), "Matera");
  await page.goto(new URL("/pnrr?comune=Meda", page.url()).href, { waitUntil: "load" });
  assert.deepEqual(await page.$$eval('main a[href*="territory="]', (links) => links.map((link) => new URL(link.href).searchParams.get("territory"))), ["108030", "015138"]);
  await page.goto(new URL("/pnrr?comune=Atlantide", page.url()).href, { waitUntil: "load" });
  assert.match(await page.$eval('[role="alert"]', (node) => node.textContent), /Nessun progetto indica un Comune chiamato/);
  await page.goto(new URL("/pnrr?cup=", page.url()).href, { waitUntil: "load" });
  await cupSearch(page, "F81C23001370006");
  assert.equal(new URL(page.url()).searchParams.has("cursor"), false);
  assert.equal(await page.$$eval(records, (rows) => rows.length), 2);
  assert.match(await page.$eval(records, (node) => node.innerText), /2\.299\.193,71 €/);
  // This registration is absent from the payments file: shown as such, never as zero.
  assert.match(await page.$eval(records, (node) => node.innerText), /Pagato\s*Non presente nel file dei pagamenti/);
  assert.match(await page.$eval('dl[aria-label="Totali delle registrazioni trovate"]', (node) => node.innerText), /Pagati\s*Non presenti nel file dei pagamenti/i);
  await page.click(`${records} summary`);
  assert.ok(await page.$eval(`${records} details`, (node) => node.open));
  assert.match(await page.$eval(records, (node) => node.innerText), /97832870584/);
  const api = await page.evaluate(async () => {
    const response = await fetch("/api/pnrr/progetti?cup=F81C23001370006");
    if (!response.ok) throw new Error(`API PNRR ${response.status}`);
    return response.json();
  });
  assert.equal(api.matchedRows, 2);
  assert.equal(api.rows[0].cells["Finanziamento PNRR"], "2299193,71");
  await page.screenshot({ path: join(directory, `cup-${width}.png`), fullPage: true });
  await page.focus('input[name="cup"]');
  await page.$eval('input[name="cup"]', (input) => input.select());
  await page.keyboard.press("Backspace");
  await page.focus("main form summary");
  await page.keyboard.press("Enter");
  await page.waitForSelector('select[name="mission"]', { visible: true });
  await page.select('select[name="mission"]', "M1");
  await page.select('select[name="region"]', "012");
  await submit(page);
  assert.ok(await page.$eval("main form details", (filters) => filters.open));
  assert.ok(await page.$$eval(records, (rows) => rows.length > 0));
  assert.equal(await page.$('dl[aria-label="Totali delle registrazioni trovate"]'), null);
  assert.match(await page.$eval("main", (node) => node.innerText), /Quando cerchi un luogo non sommiamo gli importi/);
  const territorialApi = await page.evaluate(async () => (await fetch("/api/pnrr/progetti?mission=M1&region=012")).json());
  const titles = await page.$$eval(`${records} h3`, (nodes) => nodes.map((node) => node.textContent));
  // Same records in the same order; capitals published by ReGiS are shown in readable case.
  const fold = (text) => (text ?? "").toLocaleLowerCase("it-IT");
  assert.deepEqual(titles.map(fold), territorialApi.rows.map((row) => fold(row.cells["Titolo Progetto"])));
  await page.screenshot({ path: join(directory, `filters-${width}.png`), fullPage: false });
  // Fresh URL: the form still carries the mission/region filters chosen above.
  await page.goto(new URL("/pnrr?cup=B56E23004900006", page.url()).href, { waitUntil: "load" });
  const paid = await page.$$eval(records, (nodes) => nodes.map((node) => node.innerText));
  assert.ok(paid.some((text) => /Pagato\s*72\.828\.473,98 €/.test(text)));
  const paidApi = await page.evaluate(async () => (await fetch("/api/pnrr/progetti?cup=B56E23004900006")).json());
  assert.equal(paidApi.payments.length, paidApi.rows.length);
  assert.ok(paidApi.payments.some((payment) => payment.paymentPnrr === "72828473,98"));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
  await page.screenshot({ path: join(directory, `payments-${width}.png`), fullPage: false });
  await cupSearch(page, "Z99Z99999999999");
  assert.equal(await page.$$eval(records, (rows) => rows.length), 0);
  assert.match(await page.$eval("#results-title + p", (node) => node.textContent), /Nessun progetto/);
  await page.goto(new URL("/pnrr?cursor=invalid", page.url()).href, { waitUntil: "load" });
  assert.match(await page.$eval('[role="alert"]', (node) => node.textContent), /Cursor PNRR/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
  await page.goto(new URL("/pnrr", page.url()).href, { waitUntil: "load" });
  assert.ok(await page.$('main a[href="/coesione/asili"]'));
}
