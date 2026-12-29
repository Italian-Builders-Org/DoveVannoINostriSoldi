// Map of the train delays, from the first tap to the shared link, at 390, 768 and 1280 px.
// The expected figures are read from the published files. WebGL runs in software.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl(), shots = `${defaultArtifactsDir()}/ritardi-treni`, suite = "ritardi-treni", PATH = "/mappe/ritardi-treni";
const root = new URL("../../", import.meta.url), manifest = JSON.parse(await readFile(new URL("src/data/generated/ritardi-treni.json", root), "utf8"));
const unpack = async (file) => JSON.parse(gunzipSync(await readFile(new URL(`public/mappe/treni/${file}`, root))));
const stations = await unpack(manifest.stations.file), all = await unpack(manifest.series.tutti.file), years = Object.keys(manifest.monthly);
const percent = (part, whole) => `${((100 * part) / whole).toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const late = (year, name) => { const at = stations.findIndex((row) => row[0] === name), columns = all[years.indexOf(year)]; return percent(columns[2][at], columns[1][at]); };

await waitForServer(baseUrl, { readyPath: PATH });
await mkdir(shots, { recursive: true });
const browser = await launchBrowser({ extraArgs: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const WAIT = { timeout: 25_000 };
const ready = (page) => page.waitForFunction(() => document.querySelector("canvas.maplibregl-canvas") && ![...document.querySelectorAll('[role="status"]')].some((item) => /Carico/u.test(item.textContent)), WAIT);
const query = (page, part) => page.waitForFunction((wanted) => location.search.includes(wanted), WAIT, part);
const text = (page, selector) => page.$eval(selector, (item) => item.innerText);
const shows = (page, selector, wanted) => page.waitForFunction((where, what) => document.querySelector(where)?.innerText.includes(what), WAIT, selector, wanted);

async function click(page, name, scope = "main") {
  const found = await page.evaluate((label, where) => {
    const item = [...document.querySelectorAll(`${where} button`)].find((node) => node.getClientRects().length && (node.getAttribute("aria-label") === label || node.textContent.trim().startsWith(label)));
    item?.click();
    return Boolean(item);
  }, name, scope);
  assert.ok(found, `comando «${name}» assente`);
}
async function fits(page, where) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 1, `${where}: overflow orizzontale di ${over}px`);
}

const at = (name) => stations.findIndex((row) => row[0] === name);
async function route(from, to, year) {
  const entry = manifest.routes.files.findLast((file) => file.from <= at(from)), columns = (await unpack(entry.file))[at(from) - entry.from], sum = [0, 0, 0];
  columns[0].forEach((end, i) => { if (end === at(to) && columns[1][i] === years.indexOf(year)) [3, 4, 5].forEach((k, j) => { sum[j] += columns[k][i]; }); });
  return percent(sum[2], sum[1]);
}

for (const width of [390, 768, 1280]) {
  await runScenario(browser, {
    suite, label: `Ritardi dei treni, tratta ${width}px`, pathname: PATH, width, expectedFailure,
    async validate(page) {
      const where = `${width}px tratta`, phone = width < 861, sheet = 'aside[aria-label^="Da "]';
      await ready(page);
      assert.equal(await page.$eval('[aria-label="Vista della mappa"] button[aria-pressed="true"]', (item) => item.textContent), phone ? "2D" : "3D", `${where}: vista iniziale`);
      if (phone) {
        const free = await page.evaluate(() => document.querySelector('section[aria-label="Dato mostrato"]').parentElement.lastElementChild.getBoundingClientRect().top / innerHeight);
        assert.ok(free > 0.55, `${where}: alla mappa resta il ${Math.round(free * 100)}% dello schermo`);
      }
      // From, then to, by keyboard: only stations with a direct train are offered.
      await click(page, "Tratta");
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Partenza", WAIT);
      await page.keyboard.type("milano centr");
      await page.waitForSelector('[role="option"][aria-selected="true"]', WAIT);
      await page.keyboard.press("Enter");
      await query(page, "da=milano-centrale");
      await page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some((item) => /Carico/u.test(item.textContent)), WAIT);
      await page.focus('input[aria-label="Arrivo"]');
      // All eight suggestions must remain reachable even when the map is short.
      await page.waitForSelector('#treni-a-esiti [aria-selected="true"]', WAIT);
      const count = await page.$$eval('#treni-a-esiti [role="option"]', (items) => items.length);
      assert.ok(count > 1, `${where}: mancano le destinazioni dirette`);
      for (let i = 1; i < count; i++) await page.keyboard.press("ArrowDown");
      await page.waitForFunction(() => {
        const list = document.querySelector("#treni-a-esiti"), last = list.lastElementChild;
        const box = last.getBoundingClientRect(), panel = list.getBoundingClientRect();
        return last.getAttribute("aria-selected") === "true" && box.top >= panel.top && box.bottom <= Math.min(innerHeight, panel.bottom);
      }, { timeout: 3000 });
      await page.keyboard.type("cagliari");
      await page.waitForFunction(() => /Nessun treno diretto da Milano Centrale/u.test(document.querySelector("#treni-a-esiti").textContent), WAIT);
      // Ctrl+A leaves the caret after "cagliari" on macOS. Select the old
      // query natively, then exercise the same keyboard replacement everywhere.
      await page.$eval('input[aria-label="Arrivo"]', (field) => field.select());
      await page.keyboard.type("roma termini");
      await page.waitForFunction(() => /Roma Termini/u.test(document.querySelector('#treni-a-esiti [aria-selected="true"]')?.textContent ?? ""), WAIT);
      await page.keyboard.press("Enter");
      await query(page, "a=roma-termini");
      await shows(page, sheet, await route("Milano Centrale", "Roma Termini", "2025"));
      await shows(page, sheet, await route("Roma Termini", "Milano Centrale", "2025"));
      await click(page, "2023", sheet);
      await query(page, "periodo=2023");
      await shows(page, sheet, await route("Milano Centrale", "Roma Termini", "2023"));
      await fits(page, where);
      await page.screenshot({ path: `${shots}/tratta-${width}.png` });
      await click(page, "Guarda il ritorno", sheet);
      await query(page, "da=roma-termini&a=milano-centrale");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !location.search.includes("&a="), WAIT);
      await click(page, "Chiudi la tratta");
      await page.waitForFunction(() => !location.search.includes("da="), WAIT);
      await page.waitForSelector('input[aria-label="Cerca una stazione"]', WAIT);
      await ready(page);
    },
  });
  const phone = width < 861, panel = 'section[aria-label="Dato mostrato"]';
  await runScenario(browser, {
    suite, label: `Ritardi dei treni ${width}px`, pathname: PATH, width, expectedFailure,
    async validate(page) {
      const where = `${width}px`, requests = [];
      page.on("request", (request) => requests.push(request.url()));
      await ready(page);
      await fits(page, where);
      const partner = await page.$eval('main footer a[href="https://github.com/DrElegantia/trainstats-dashboard"]', (item) => { const box = item.getBoundingClientRect(); return { text: item.closest("footer").innerText, seen: box.height > 30 && box.bottom <= innerHeight + 1 && box.right <= innerWidth }; });
      assert.ok(partner.seen && /In collaborazione con/u.test(partner.text), `${where}: il progetto di origine non è visibile`);
      assert.match(await text(page, panel), new RegExp(percent(manifest.italy["2025"].tutti[2], manifest.italy["2025"].tutti[1]).replace(".", "\\."), "u"), `${where}: valore nazionale`);

      // A station by keyboard: its figure, its years, the address that opens it again.
      await page.focus('input[role="combobox"]');
      await page.keyboard.type("milano centr");
      await page.waitForSelector('[role="option"][aria-selected="true"]', WAIT);
      await page.keyboard.press("Enter");
      await query(page, "stazione=milano-centrale");
      await shows(page, "aside", late("2025", "Milano Centrale"));
      await page.waitForFunction(() => document.querySelectorAll("aside table").length === 2, WAIT);
      await click(page, "2024", "aside");
      await query(page, "periodo=2024");
      await shows(page, "aside", late("2024", "Milano Centrale"));
      await fits(page, `${where} scheda`);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !location.search.includes("stazione"), WAIT);

      // Every measure, then the flat view.
      for (const [label, id] of [["Ritardo medio", "minuti"], ["Fermate soppresse", "soppresse"], ["Fermate al giorno", "fermate"]]) { await click(page, label, panel); await query(page, `dato=${id}`); }
      await click(page, "Arrivi in ritardo", panel);
      await click(page, phone ? "3D" : "2D");
      await query(page, phone ? "vista=3d" : "vista=2d");

      // The timeline: one month by keyboard, then it runs by itself and stops.
      await page.focus('input[aria-label="Mese"]');
      await page.keyboard.press("ArrowRight");
      await query(page, "periodo=2024-02");
      const month = manifest.italyMonths[manifest.months.indexOf("2024-02")];
      await shows(page, panel, percent(month[2], month[1]));
      await click(page, "Scorri i mesi");
      // Playback advances on timers. Under software WebGL a frame can span
      // several months, so sampling only on animation frames can miss April.
      await page.waitForFunction(() => location.search.includes("periodo=2024-04"), { ...WAIT, polling: 50 });
      await click(page, "Metti in pausa");
      const stopped = await page.evaluate(() => location.search);
      await new Promise((resolve) => setTimeout(resolve, 1300));
      assert.equal(await page.evaluate(() => location.search), stopped, `${where}: i mesi scorrono anche in pausa`);

      // Region and kind of train. One kind only exists by year.
      if (phone) await click(page, "Opzioni e fonti");
      await page.select(`${panel} label:nth-of-type(2) select`, "03");
      await query(page, "regione=03");
      await page.select(`${panel} label:nth-of-type(1) select`, "alta");
      await query(page, "periodo=2024&treni=alta");
      assert.match(await text(page, panel), /TrainStats[\s\S]*trainstats-dashboard/u, `${where}: fonte assente`);
      if (phone) await click(page, "Chiudi le opzioni");

      if (await page.$('aside[aria-label="Classifica"]') === null) await click(page, "Classifica");
      await page.waitForSelector('aside[aria-label="Classifica"] ol li', WAIT);
      await click(page, "Regioni", 'aside[aria-label="Classifica"]');
      await page.waitForFunction(() => document.querySelectorAll('aside[aria-label="Classifica"] ol li').length >= 12, WAIT);
      await fits(page, `${where} classifica`);
      await page.screenshot({ path: `${shots}/mappa-${width}.png` });
      const own = new URL(baseUrl).origin;
      assert.deepEqual(requests.filter((address) => /^https?:/u.test(address) && !address.startsWith(own) && !/googletagmanager|google-analytics|vercel/u.test(address)), [], `${where}: richieste a siti esterni`);
      assert.deepEqual(requests.filter((address) => /\/api\//u.test(address)), [], `${where}: richieste al server`);
    },
  });
}

await runScenario(browser, {
  suite, label: "Ritardi dei treni, puntatore e link", pathname: `${PATH}?stazione=roma-termini&vista=2d`, width: 1280, expectedFailure,
  async validate(page) {
    await ready(page);
    await shows(page, "aside h2", "Roma Termini");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("aside"), WAIT);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    // The chosen station was framed in the free part of the map: the pointer looks for it there.
    let name = "";
    for (let y = 250; y < 480 && !name; y += 12) for (let x = 440; x < 800 && !name; x += 12) {
      await page.mouse.move(x, y);
      name = await page.evaluate(() => { const tip = [...document.querySelectorAll("main div > strong")].find((item) => item.closest('[style*="translate"]')); return tip?.textContent ?? ""; });
      if (name) await page.mouse.click(x, y);
    }
    assert.ok(name, "nessuna stazione sotto il puntatore");
    await shows(page, "aside h2", name);
  },
});

await runScenario(browser, {
  suite, label: "Ritardi dei treni senza dati", pathname: PATH, width: 390,
  requestMocks: [{ pathname: `/mappe/treni/${manifest.series.tutti.file}`, status: 503, body: { ok: false } }],
  expectedFailure: (failure) => expectedFailure(failure) || /503/u.test(failure),
  async validate(page) {
    await shows(page, 'main [role="alert"]', "I dati non sono arrivati");
    await click(page, "Riprova");
    await fits(page, "errore");
  },
});

await closeBrowser(browser);
console.log("Mappa dei ritardi dei treni: PASS");
