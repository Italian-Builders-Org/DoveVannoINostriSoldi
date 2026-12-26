// National map of the Comuni and its payments map, from the first tap to the shared link,
// at 390, 768 and 1280 px. The map is drawn with WebGL: Chromium runs it in software.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import sharp from "sharp";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl(), shots = `${defaultArtifactsDir()}/comuni-mappa`, suite = "comuni-mappa";
const manifest = JSON.parse(await readFile(new URL("../../src/data/generated/comuni-map.json", import.meta.url), "utf8"));
await waitForServer(baseUrl, { readyPath: "/comuni/mappa" });
await mkdir(shots, { recursive: true });
const browser = await launchBrowser({ extraArgs: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const WAIT = { timeout: 25_000 };

const ready = (page) => page.waitForFunction(() => document.querySelector("canvas.maplibregl-canvas") && ![...document.querySelectorAll('[role="status"]')].some((item) => /Carico/u.test(item.textContent)), WAIT);
const query = (page, part) => page.waitForFunction((wanted) => location.search.includes(wanted), WAIT, part);
const main = (page) => page.$eval("main", (item) => item.innerText);
const month = (page) => page.$eval('input[aria-label="Mese"]', (item) => Number(item.value));

async function click(page, name, scope = "main") {
  const found = await page.evaluate((label, root) => {
    const item = [...document.querySelectorAll(`${root} button, ${root} a`)].find((node) => node.getClientRects().length && (node.getAttribute("aria-label") === label || node.textContent.trim().startsWith(label)));
    item?.click();
    return Boolean(item);
  }, name, scope);
  assert.ok(found, `comando «${name}» assente`);
}

async function fits(page, where) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 1, `${where}: overflow orizzontale di ${over}px`);
}

/** Chromium can drop a strip of the WebGL map under an opaque panel: the North must be painted, not only its names. */
async function landIsPainted(page, where) {
  const clip = await page.evaluate(() => { const box = document.querySelector("canvas.maplibregl-canvas").getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height * 0.27 }; });
  // The whole window, cut afterwards: a capture of one area paints the page again, without the defect.
  const { data, info } = await sharp(await page.screenshot({ captureBeyondViewport: false }))
    .extract({ left: Math.round(clip.x), top: Math.round(clip.y), width: Math.floor(clip.width), height: Math.floor(clip.height) }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const lands = [[208, 216, 223], [38, 44, 49]];
  let found = 0;
  for (let at = 0; at < data.length; at += info.channels) if (lands.some((land) => land.every((value, i) => Math.abs(data[at + i] - value) <= 3))) found += 1;
  assert.ok(found / (info.width * info.height) > 0.003, `${where}: Italia non disegnata (${found} pixel)`);
}

/** Every row of the sheet explains itself, by mouse, keyboard and touch, without being cut by the scrolling panel. */
async function notesExplain(page, where, width) {
  // The page does not grow when the sheet is wider than its panel: the figures on the right are cut.
  const cut = await page.$$eval("aside table", (tables) => tables.map((table) => { const panel = table.closest("aside").getBoundingClientRect(); return Math.round(table.getBoundingClientRect().right - panel.right); }).filter((over) => over > -8));
  assert.deepEqual(cut, [], `${where}: tabella più larga della scheda`);
  const names = await page.$$eval("aside table tbody tr", (rows) => rows.map((row) => [row.querySelector("th button").textContent, row.querySelector("button[aria-expanded]")?.getAttribute("aria-label") ?? ""]));
  for (const [name, note] of names) assert.equal(note, `Che cosa significa: ${name}`, `${where}: riga senza spiegazione`);
  const open = () => page.waitForFunction(() => { const note = document.querySelector('[role="tooltip"]'); return note?.matches(":popover-open") && getComputedStyle(note).visibility === "visible"; }, WAIT);
  const closed = () => page.waitForFunction(() => !document.querySelector('[role="tooltip"]:popover-open'), WAIT);
  const inside = async () => {
    const seen = await page.$eval('[role="tooltip"]', (item) => { const box = item.getBoundingClientRect(); return { text: item.innerText, fits: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, top: document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('[role="tooltip"]') === item }; });
    assert.ok(seen.fits && seen.top, `${where}: nota tagliata o coperta (${JSON.stringify(seen)})`);
    return seen.text;
  };
  const metric = await page.evaluate(() => new URL(location.href).searchParams.get("dato"));
  const notes = await page.$$("aside table button[aria-expanded]");
  // First, middle and last row: the panel scrolls and the note changes side.
  for (const at of [0, Math.floor(notes.length / 2), notes.length - 1]) {
    await notes[at].evaluate((item) => item.scrollIntoView({ block: "nearest" }));
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (width < 861) await notes[at].tap(); else await notes[at].hover();
    await open();
    assert.ok((await inside()).length > 25, `${where}: nota vuota`);
    if (width < 861) await notes[at].tap(); else await page.mouse.move(4, 4);
    await closed();
  }
  await notes[0].evaluate((item) => item.scrollIntoView({ block: "center" }));
  await new Promise((resolve) => setTimeout(resolve, 200));
  await page.focus("aside table tbody th button");
  await page.keyboard.press("Tab");
  await open();
  assert.match(await inside(), /cassa del Comune/u);
  await page.keyboard.press("Escape");
  await closed();
  assert.match(await page.$eval("aside h2", (item) => item.textContent), /Bologna/u, `${where}: Esc chiude anche la scheda`);
  assert.equal(await page.evaluate(() => new URL(location.href).searchParams.get("dato")), metric, `${where}: la nota cambia il dato sulla mappa`);
}

/** A result lies over the map: choosing it must not also press the Comune behind it. */
async function resultIsNotTheMap(page, where, touch) {
  // From Bologna the list covers land: in the opening shot a stray press could fall into the sea and pass.
  for (const [name, code] of [["faenza", "039010"], ["modena", "036023"], ["imola", "037032"]]) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const field = await page.$('input[role="combobox"]');
    if (touch) await field.tap(); else await field.click();
    await page.keyboard.type(name);
    const result = await page.waitForSelector(`#mappa-esito-${code}`, { ...WAIT, visible: true });
    if (touch) await result.tap(); else await result.click({ delay: 80 });
    await query(page, `scelto=${code}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.equal(await page.evaluate(() => new URL(location.href).searchParams.get("scelto")), code, `${where}: scelto «${name}», si apre il Comune dietro l'elenco`);
    assert.equal((await page.$eval("aside h2", (item) => item.textContent)).toLowerCase(), name, `${where}: scheda di un altro Comune`);
    // With touch the on-screen keyboard would cover the sheet that has just opened.
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("role") === "combobox"), !touch, `${where}: focus dopo la scelta`);
  }
}

async function mapScenario(width) {
  const label = `Mappa dei Comuni ${width}px`;
  await runScenario(browser, { suite, label, pathname: "/comuni/mappa", width, expectedFailure, async validate(page) {
    await ready(page);
    await fits(page, label);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll("button")].find((item) => item.textContent.trim() === "2D").getAttribute("aria-pressed")), "true", `${label}: non si apre piatta`);

    // The bars of the ranking are proportional to the amounts (Milan is 57% of Rome).
    if (width >= 1280) {
      const bars = await page.$$eval('aside[aria-label="Classifica"] li i', (items) => items.slice(0, 2).map((item) => item.getBoundingClientRect().width));
      assert.ok(Math.abs(bars[1] / bars[0] - 0.566) < 0.02, `${label}: barre non proporzionali (${bars.join(", ")})`);
    }

    // Keyboard only: search, choose, read the sheet.
    await page.focus('input[role="combobox"]');
    await page.keyboard.type("bologna");
    await page.waitForSelector('[role="option"]', WAIT);
    // The best match is already chosen; the arrows move away from it and back.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await query(page, "scelto=037006");
    await page.waitForFunction(() => /Bologna/u.test(document.querySelector("aside h2")?.textContent ?? "") && document.querySelectorAll("aside table tr").length > 30, WAIT);
    await fits(page, `${label}, scheda`);
    await notesExplain(page, `${label}, note`, width);
    await page.screenshot({ path: `${shots}/scheda-${width}.png` });

    // The report is a message for the reader's own mail program, never sent by the site.
    await click(page, "Segnala un errore");
    await page.waitForSelector("dialog[open]", WAIT);
    await fits(page, `${label}, segnalazione`);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog[open]"), WAIT);

    // The payments map opens from here, on the same Comune.
    await click(page, "Da chi arrivano e a chi vanno i soldi", "aside");
    await page.waitForFunction(() => location.pathname === "/comuni/pagamenti" && location.search.includes("037006"), WAIT);
    await page.waitForFunction(() => /Bologna/u.test(document.querySelector('section[aria-label="Pagamenti"] h2')?.textContent ?? ""), WAIT);
  } });
}

async function searchScenario(width, touch) {
  const label = `Ricerca sulla mappa ${width}px, ${touch ? "tocco" : "mouse"}`;
  await runScenario(browser, { suite, label, pathname: "/comuni/mappa?scelto=037006", width, expectedFailure, async validate(page) {
    await ready(page);
    if (touch) await click(page, "3D");
    await resultIsNotTheMap(page, label, touch);
    await fits(page, label);
    await page.screenshot({ path: `${shots}/ricerca-${width}-${touch ? "tocco" : "mouse"}.png` });
  } });
}

async function paymentsScenario(width) {
  const label = `Pagamenti dei Comuni ${width}px`;
  await runScenario(browser, { suite, label, pathname: "/comuni/pagamenti?anno=2025", width, expectedFailure, async validate(page) {
    await ready(page);
    await fits(page, label);
    if (await page.$('button[aria-label="Avvia i flussi"]')) await click(page, "Avvia i flussi");
    const start = await month(page);
    await page.waitForFunction((from) => Number(document.querySelector('input[aria-label="Mese"]').value) !== from, WAIT, start);
    await click(page, "Metti in pausa");
    const still = await month(page);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    assert.equal(await month(page), still, `${label}: in pausa il mese avanza`);
    await page.focus('input[aria-label="Mese"]');
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    assert.equal(await month(page), 1, `${label}: il mese non si sceglie da tastiera`);

    await landIsPainted(page, label);

    // One row of the legend leaves only its money on the map.
    await click(page, "Stato");
    assert.equal(await page.$$eval('button[aria-pressed="true"]', (items) => items.filter((item) => item.textContent.startsWith("Stato")).length), 1);
    await click(page, "Stato");

    await click(page, "A chi vanno");
    await query(page, "soldi=escono");
    assert.match(await main(page), /114,2 mld/u, `${label}: totale nazionale 2025 assente`);
    await page.screenshot({ path: `${shots}/pagamenti-${width}.png` });
    await page.select("select", "19");
    await query(page, "regione=19");
    assert.doesNotMatch(await main(page), /114,2 mld/u, `${label}: la Regione non cambia i totali`);

    // A shared link opens on the same view.
    await page.reload({ waitUntil: "domcontentloaded" });
    await ready(page);
    assert.equal(await page.$eval("select", (item) => item.value), "19");
    await fits(page, `${label}, Sicilia`);
  } });
}

/** Only the map of the Comuni leads to the payments: the home page does not advertise them. */
async function entranceScenario() {
  await runScenario(browser, { suite, label: "Pagamenti solo dalla mappa dei Comuni", pathname: "/", width: 1280, expectedFailure, async validate(page) {
    assert.equal((await page.$$('a[href^="/comuni/pagamenti"]')).length, 0);
    assert.ok((await page.$$('a[href^="/comuni/mappa"]')).length > 0, "la home non porta alla mappa dei Comuni");
  } });
}

/** A file that does not arrive gives a message, not an empty map. */
async function failureScenario() {
  await runScenario(browser, { suite, label: "Mappa dei Comuni senza confini", pathname: "/comuni/mappa", width: 390,
    requestMocks: [{ pathname: `/mappe/comuni/${manifest.geometry.file}`, status: 503, body: { ok: false } }],
    expectedFailure: (failure) => expectedFailure(failure) || /503/u.test(failure),
    async validate(page) {
      await page.waitForFunction(() => [...document.querySelectorAll('main [role="alert"]')].some((item) => item.textContent.trim().length > 10), WAIT);
      await fits(page, "errore");
    } });
}

const widths = process.env.DVNS_WIDTHS?.split(",").map(Number) ?? [390, 768, 1280];
try {
  for (const width of widths) {
    await searchScenario(width, width < 861);
    // Tablets and touch laptops have the wide layout.
    if (width >= 861) await searchScenario(1024, true);
    await mapScenario(width);
    await paymentsScenario(width);
  }
  await entranceScenario();
  await failureScenario();
} finally {
  await closeBrowser(browser);
}
