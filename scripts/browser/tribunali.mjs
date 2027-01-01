// /tribunali end to end at 390 and 1280 px.
// Figures are recomputed here from the rows of the snapshot, not from the page's own libraries.
// Needs src/data/generated/tribunali.json (written by scripts/etl/tribunali.py).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const PAGE = "/tribunali";
await waitForServer(baseUrl, { readyPath: PAGE });
const browser = await launchBrowser();
const screenshots = `${defaultArtifactsDir()}/tribunali`;
mkdirSync(screenshots, { recursive: true });

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/tribunali.json", import.meta.url), "utf8"));
const table = ({ columns, rows }) => rows.map((row) => Object.fromEntries(columns.map((key, i) => [key, row[i]])));
const uffici = table(data.uffici), righe = { civile: table(data.civile), penale: table(data.penale) };
const giorniDi = Object.fromEntries(data.periodi.map((p) => [p.id, p.giorni]));
const it = (value, digits = 0) => value.toLocaleString("it-IT", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" });
const flat = (text) => text.replace(/\s+/gu, " ").replaceAll("−", "-");
const has = (text, needle, message) => assert.ok(flat(text).includes(needle), `${message}: atteso «${needle}» in «${flat(text).slice(0, 240)}»`);
const sum = (list, key) => list.reduce((total, row) => total + (row[key] ?? 0), 0);
const own = (tipo, materia, periodo, area) => {
  const ids = new Set(uffici.filter((u) => u.tipo === tipo && (!area || u.area === area)).map((u) => u.id));
  return righe[materia].filter((r) => r.periodo === periodo && ids.has(r.ufficio));
};
/** Pending cases on closed ones, times the days of the period. */
const giorni = (rows, periodo) => (sum(rows, "pendenti") / sum(rows, "definiti")) * giorniDi[periodo];
const riga = (id, materia, periodo) => righe[materia].filter((r) => r.ufficio === id && r.periodo === periodo);
const classifica = (tipo, materia, periodo) => own(tipo, materia, periodo).filter((r) => r.definiti > 0).sort((a, b) => giorni([b], periodo) - giorni([a], periodo));
const nome = (id) => uffici.find((u) => u.id === id).nome;
const ownError = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const simulatedError = (failure) => ownError(failure) || /503|tribunali\/uffici/u.test(failure);
const hydrated = (page, selector) => page.waitForFunction((s) => {
  const el = document.querySelector(s);
  return Boolean(el && Object.keys(el).some((key) => key.startsWith("__reactProps")));
}, {}, selector);
async function assertLayout(page, where) {
  const state = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    escaping: [...document.querySelectorAll("main *")].filter((el) => {
      // The row of links to the sections scrolls sideways on a phone.
      if (el.closest(".table-scroll, .sr-only, nav")) return false;
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && (box.right > innerWidth + 1 || box.left < -1);
    }).map((el) => `${el.tagName}.${String(el.getAttribute("class")).slice(0, 40)}`).slice(0, 5),
    h1: document.querySelectorAll("h1").length,
    text: document.querySelector("main").innerText,
  }));
  assert.ok(state.overflow <= 1, `${where}: overflow orizzontale di ${state.overflow}px`);
  assert.deepEqual(state.escaping, [], `${where}: elementi fuori dallo schermo`);
  assert.equal(state.h1, 1, `${where}: un solo h1`);
  assert.doesNotMatch(state.text, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, `${where}: valore non formattato`);
}

try {
  for (const width of [390, 1280]) {
    await runScenario(browser, {
      suite: "tribunali", label: `Tribunali ${width}px`, pathname: PAGE, width, expectedFailure: simulatedError,
      async validate(page) {
        const text = (selector) => page.$eval(selector, (el) => el.innerText);
        const choose = (group, name) => page.$$eval(`[role=group][aria-label="${group}"] button`, (buttons, wanted) => buttons.find((b) => b.textContent === wanted).click(), name);
        const until = (selector, needle) => page.waitForFunction((s, n) => document.querySelector(s)?.innerText.replace(/\s+/gu, " ").replaceAll("−", "-").includes(n), {}, selector, needle);
        await assertLayout(page, `pagina ${width}px`);

        // National figures.
        for (const materia of ["civile", "penale"]) {
          has(await text(`[data-stat=${materia}]`), `${it(giorni(own("tribunale", materia, "2025"), "2025"))} giorni`, `giorni ${materia}`);
          for (const tipo of ["tribunale", "appello"]) for (const p of ["2019", "2025", "2026-S1"]) {
            has(await text(`[data-grado=${tipo}-${materia}]`), it(giorni(own(tipo, materia, p), p)), `${tipo} ${materia} ${p}`);
          }
        }
        has(await text("[data-stat=aperte]"), it(sum(own("tribunale", "civile", "2026-S1"), "pendenti")), "cause aperte");
        has(await text("[data-stat=vecchie]"), it(sum(own("tribunale", "civile", "2026-S1"), "arretrato")), "arretrato");
        for (const area of new Set(uffici.map((u) => u.area).filter(Boolean))) for (const p of ["2019", "2025", "2026-S1"]) {
          has(await text(`[data-area="${area}"]`), it(giorni(own("tribunale", "civile", p, area), p)), `${area} ${p}`);
        }
        const smaltite = (r) => 100 * (1 - r.residui2026 / r.obiettivo2026);
        const sotto = own("tribunale", "civile", "2026-S1").filter((r) => smaltite(r) < 90).sort((a, b) => smaltite(a) - smaltite(b));
        has(await text("#vecchie"), `${sotto.length} tribunali`, "uffici sotto il 90%");
        has(await text("#vecchie"), `${nome(sotto[0].ufficio)} ${it(smaltite(sotto[0]), 1)}%`, "quota più bassa");
        const italia = table(data.durataEffettiva).find((r) => r.livello === "Italia" && r.tipo === "tribunale" && r.materia === "Civile ordinario");
        has(await text("#durata"), `${it(italia.giorni.at(-1))} giorni`, "durata effettiva");

        // List: slowest first, one circle for each court.
        const esplora = "[data-esplora]";
        await hydrated(page, `${esplora} button`);
        const lenti = classifica("tribunale", "civile", "2025");
        const mostrati = () => page.$$eval("[data-riga]", (els) => els.map((el) => el.dataset.riga));
        assert.deepEqual(await mostrati(), lenti.slice(0, 10).map((r) => r.ufficio));
        assert.equal((await page.$$("[data-ufficio]")).length, uffici.filter((u) => u.tipo === "tribunale").length);

        // The other sheets are asked for once, when an office is opened, and a failure can be retried.
        let requests = 0, fail = true;
        await page.setRequestInterception(true);
        page.on("request", (request) => {
          if (request.isInterceptResolutionHandled()) return;
          if (!request.url().endsWith(`${PAGE}/uffici`)) return void request.continue();
          requests += 1;
          if (fail) request.respond({ status: 503, contentType: "application/json", body: "{}" });
          else request.continue();
        });
        assert.equal(requests, 0, "le schede non vanno chieste senza un'azione");
        // Search from the keyboard: the first result opens with Enter.
        await page.focus(`${esplora} input[type=search]`);
        await page.keyboard.type("venez");
        await page.keyboard.press("Enter");
        const venezia = uffici.find((u) => u.nome === "Venezia" && u.tipo === "tribunale").id;
        await page.waitForSelector(`[data-scheda="${venezia}"]`);
        has(await text("[data-giorni]"), `${it(giorni(riga(venezia, "civile", "2025"), "2025"))} giorni`, "Venezia");
        assert.ok(page.url().endsWith(`?ufficio=${venezia}`), page.url());
        await until(esplora, "Riprova");
        fail = false;
        await page.$$eval(`${esplora} button`, (buttons) => buttons.find((b) => b.textContent === "Riprova").click());
        await until("[data-scheda]", it(riga(venezia, "civile", "2026-S1")[0].arretrato));
        const done = requests;

        // The choices move sheet, map and list together.
        await choose("Materia", "Penale");
        await until("[data-giorni]", `${it(giorni(riga(venezia, "penale", "2025"), "2025"))} giorni`);
        assert.deepEqual(await mostrati(), classifica("tribunale", "penale", "2025").slice(0, 10).map((r) => r.ufficio));
        await choose("Periodo", "Gennaio-giugno 2026");
        await until("[data-giorni]", `${it(giorni(riga(venezia, "penale", "2026-S1"), "2026-S1"))} giorni`);
        await choose("Tipo di ufficio", "Corti d'appello");
        const corte = uffici.find((u) => u.nome === "Venezia" && u.tipo === "appello").id;
        await page.waitForSelector(`[data-scheda="${corte}"]`);
        await until("[data-giorni]", `${it(giorni(riga(corte, "penale", "2026-S1"), "2026-S1"))} giorni`);
        await choose("Tipo di ufficio", "Tribunali");
        await choose("Materia", "Civile");
        await choose("Periodo", "2025");
        await choose("Che cosa mostra la mappa", "Cambio dal 2019");
        await page.waitForSelector('[data-ufficio][data-lettura="cambio"]');
        await until("[data-confronto]", `${it(100 * (giorni(riga(venezia, "civile", "2025"), "2025") / giorni(riga(venezia, "civile", "2019"), "2019") - 1), 1)}%`);

        // A click on the map opens the nearest court.
        const cagliari = uffici.find((u) => u.nome === "Cagliari" && u.tipo === "tribunale").id;
        await page.$eval(`[data-ufficio="${cagliari}"]`, (el) => el.scrollIntoView({ block: "center" }));
        await page.click(`[data-ufficio="${cagliari}"]`);
        await page.waitForSelector(`[data-scheda="${cagliari}"]`);

        // Sorted from the keyboard, fewest days first; then every court.
        await page.focus(`${esplora} thead th:nth-child(2) button`);
        await page.keyboard.press("Enter");
        await page.waitForFunction((id) => document.querySelector("[data-riga]").dataset.riga === id, {}, lenti.at(-1).ufficio);
        await page.$$eval(`${esplora} button`, (buttons) => buttons.find((b) => b.textContent.startsWith("Mostra tutti")).click());
        await page.waitForFunction((n) => document.querySelectorAll("[data-riga]").length === n, {}, lenti.length);
        await page.focus(`${esplora} input[type=search]`);
        await page.keyboard.type("zzzz");
        await until(esplora, "Nessun ufficio con questo nome");
        assert.equal(requests, done, "scelte e ricerche non devono scaricare di nuovo le schede");
        await assertLayout(page, `esplora ${width}px`);

        // A shared address opens its office.
        await page.goto(new URL(`${PAGE}?ufficio=${corte}`, baseUrl), { waitUntil: "domcontentloaded" });
        await page.waitForSelector(`[data-scheda="${corte}"]`);
        await until("[data-scheda]", it(riga(corte, "civile", "2026-S1")[0].arretrato));
        await page.screenshot({ path: `${screenshots}/tribunali-${width}.png`, fullPage: true });
      },
    });
    await runScenario(browser, {
      suite: "tribunali", label: `Ultime novità in home ${width}px`, pathname: "/", width, expectedFailure: ownError,
      async validate(page) {
        const links = await page.$$eval("[data-home-updates] a", (els) => els.map((el) => el.getAttribute("href")));
        assert.equal(links.length, 3, "tre novità");
        assert.ok(links.includes(PAGE), "manca la pagina tra le novità");
        await page.$eval("[data-home-updates]", (el) => el.scrollIntoView());
        await page.waitForFunction(() => [...document.querySelectorAll("[data-home-updates] img")].every((img) => img.complete && img.naturalWidth > 0));
        await (await page.$("[data-home-updates]")).screenshot({ path: `${screenshots}/novita-${width}.png` });
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
