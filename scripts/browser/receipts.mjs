import assert from "node:assert/strict";

async function assertHeadingVisible(page) {
  await page.waitForFunction(() => {
    const heading = document.getElementById("comuni-incassi-t").getBoundingClientRect();
    const header = document.querySelector(".site-header");
    const bottom = getComputedStyle(header).position === "sticky" ? header.getBoundingClientRect().bottom : 0;
    return heading.top >= bottom && heading.top < innerHeight;
  }, { timeout: 3_000 });
}

// Full navigations wait for "load", not networkidle0: the table's region and /enti links trigger router prefetch waves.
export async function inspectReceipts(page) {
  const national = await page.$eval(".stat-strip", (element) => element.textContent);
  assert.match(national, /2026/);
  assert.match(await page.$eval('main nav[aria-label="Anno"] [aria-current="page"]', (element) => element.textContent), /2026 \(parziale\)/);
  await page.select("#receipts-region", "Lazio");
  await page.focus("#receipts-region");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "receipts-name");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("type")), "submit");
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.keyboard.press("Enter")]);
  assert.equal(new URL(page.url()).searchParams.get("regione"), "Lazio");
  await page.waitForSelector("#comuni-incassi");
  assert.equal(await page.$eval(".stat-strip", (element) => element.textContent), national, "Il filtro deve conservare il contesto nazionale");
  const rows = '#comuni-incassi tbody tr';
  assert.equal(await page.$$eval(rows, (items) => items.length), 25);
  assert.ok(await page.$$eval(`${rows} td:first-of-type`, (items) => items.every((item) => item.textContent === "Lazio")));
  const firstPage = await page.$$eval(`${rows} th`, (items) => items.map((item) => item.textContent));
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click('a[rel="next"]')]);
  assert.equal(new URL(page.url()).searchParams.get("pagina"), "2");
  await assertHeadingVisible(page);
  const secondPage = await page.$$eval(`${rows} th`, (items) => items.map((item) => item.textContent));
  assert.ok(secondPage.every((name) => !firstPage.includes(name)), "Pagine senza duplicati");
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click('a[rel="prev"]')]);
  await assertHeadingVisible(page);
  assert.deepEqual(await page.$$eval(`${rows} th`, (items) => items.map((item) => item.textContent)), firstPage);
  await page.type("#receipts-name", "zzzzComuneInesistentezzzz");
  await Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.click('main form button[type="submit"]')]);
  await page.waitForSelector("#comuni-incassi");
  assert.match(await page.$eval("#comuni-incassi", (element) => element.textContent), /Nessun Comune corrisponde/);
  assert.equal(new URL(page.url()).searchParams.has("pagina"), false, "Il cambio filtro deve ripartire dalla prima pagina");
  const invalid = new URL("/entrate?anno=2023", page.url());
  await page.goto(invalid.href, { waitUntil: "load" });
  await page.waitForSelector('main [role="alert"]');
  assert.match(await page.$eval('main [role="alert"]', (element) => element.textContent), /Impossibile mostrare/);
  assert.ok(await page.$('[role="alert"] a[href="/entrate"]'));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "overflow incassi");
}
