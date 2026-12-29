// Ex Ilva public money study end to end from 320 to 1280 px. Needs the receipt-pinned payload
// (dvns_snapshots or the local ETL output): like the other studies it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/studi/ex-ilva" });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
// «2,01 mld €» / «236,0 mln €» back to euro, to compare the shown totals with the rows.
const euro = (text) => {
  const n = Number(text.replace(/\./gu, "").replace(",", ".").replace(/[^\d.]/gu, ""));
  return /mld/u.test(text) ? n * 1e9 : n * 1e6;
};
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;

async function assertLayout(page, where) {
  for (const fraction of [0, 0.3, 0.6, 1]) {
    await page.evaluate((f) => window.scrollTo({ top: (document.documentElement.scrollHeight - window.innerHeight) * f, behavior: "instant" }), fraction);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const state = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      escaping: [...document.querySelectorAll("main *")].filter((el) => {
        // MapLibre places its labels inside a clipped container.
        if (el.closest(".table-scroll, [data-plant-map]")) return false;
        const box = el.getBoundingClientRect();
        return box.width && box.height && (box.right > window.innerWidth + 1 || box.left < -1);
      }).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`).slice(0, 5),
    }));
    assert.ok(state.overflow <= 1, `${where} ${fraction}: overflow orizzontale di ${state.overflow}px`);
    assert.deepEqual(state.escaping, [], `${where} ${fraction}: elementi fuori dallo schermo`);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
}

/** No word may wrap letter by letter in tables, legends or level bars. */
async function assertWholeWords(page, where) {
  await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => { d.open = true; }));
  const broken = await page.evaluate(() => {
    const out = [];
    for (const cell of document.querySelectorAll("main table th, main table td, main figure li, main [data-level-bar] span")) {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const re = /[^\s\-/]+/gu;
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
  assert.deepEqual(broken.slice(0, 10), [], `${where}: parole spezzate`);
}

/** Moves the timeline to a year with the keyboard, as a user would. */
async function goToYear(page, year) {
  await page.focus("[data-plant-slider]");
  for (let guard = 0; guard < 160; guard += 1) {
    const now = Number(await page.$eval("[data-plant-slider]", (el) => el.dataset.plantSlider));
    if (now === year) break;
    await page.keyboard.press(Math.abs(year - now) >= 10 ? (year > now ? "PageUp" : "PageDown") : year > now ? "ArrowRight" : "ArrowLeft");
    await page.waitForFunction((old) => Number(document.querySelector("[data-plant-slider]").dataset.plantSlider) !== old, {}, now);
  }
  await page.waitForSelector(`[data-plant-panel='${year}']`);
}

/** Legend swatches must stand out from the page in both themes, and the place labels must fit in the map. */
async function assertMapLegend(page, where) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const faint = await page.evaluate(() => {
      const rgb = (value) => {
        const ctx = document.createElement("canvas").getContext("2d");
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data];
      };
      const luminance = (c) => c.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
      const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
      const background = (el) => {
        for (let node = el; node; node = node.parentElement) {
          const c = rgb(getComputedStyle(node).backgroundColor);
          if (c[3] > 250) return c;
        }
        return [255, 255, 255, 255];
      };
      return [...document.querySelectorAll("[data-plant-legend] li")].filter((li) => {
        const swatch = getComputedStyle(li.querySelector("span"));
        const page = background(li);
        const edge = parseFloat(swatch.borderTopWidth) >= 1 ? contrast(rgb(swatch.borderTopColor), page) : 0;
        return Math.max(edge, contrast(rgb(swatch.backgroundColor), page)) < 3 || contrast(rgb(getComputedStyle(li).color), page) < 4.5;
      }).map((li) => li.innerText);
    });
    assert.deepEqual(faint, [], `${where}, tema ${theme}: voci di legenda poco visibili`);
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  const swatches = await page.$$eval("[data-plant-legend] li span", (els) => els.map((el) => getComputedStyle(el).backgroundColor));
  assert.ok(swatches.length >= 6 && new Set(swatches).size === swatches.length, `${where}: colori di legenda assenti o ripetuti`);
  const cut = await page.evaluate(() => {
    const map = document.querySelector("[data-plant-map]").getBoundingClientRect();
    return [...document.querySelectorAll("[data-plant-map] [data-place]")].filter((el) => {
      const box = el.getBoundingClientRect();
      return box.width > 0 && (box.left < map.left || box.right > map.right);
    }).map((el) => el.textContent);
  });
  assert.deepEqual(cut, [], `${where}: etichette tagliate dal bordo della mappa`);
}

const rowsOf = (page, level) => page.$$eval(level ? `[data-ledger-row][data-level="${level}"]` : "[data-ledger-row]", (trs) => trs.map((tr) => ({
  id: tr.getAttribute("data-ledger-row"), level: tr.getAttribute("data-level"), euro: Number(tr.querySelector("[data-euro]").getAttribute("data-euro")),
})));

try {
  for (const width of [320, 390, 768, 1280]) {
    await runScenario(browser, {
      suite: "ex-ilva",
      label: `Ex Ilva ${width}px`,
      pathname: "/studi/ex-ilva",
      width,
      expectedFailure,
      async validate(page) {
        await page.waitForSelector("[data-chart='years'] .recharts-bar-rectangle");
        await assertLayout(page, "studio ex Ilva");
        await assertWholeWords(page, "studio ex Ilva");
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /non disponibil/iu, "la pagina mostra lo stato senza dati");
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b|Infinity/u, "valore non formattato");
        for (const id of ["numeri", "livelli", "cifre", "esclusi", "metodo"]) assert.ok(await page.$(`section#${id} h2`), `manca la sezione ${id}`);

        // Totals in the hero are the sums of the rows of their own level, never of the Riva money.
        const all = await rowsOf(page);
        assert.ok(all.length >= 40, `voci: ${all.length}`);
        const sumLevel = (level) => all.filter((r) => r.level === level).reduce((a, r) => a + r.euro, 0);
        const stat = async (name) => euro(await page.$eval(`[data-stat="${name}"] dd`, (el) => el.textContent ?? ""));
        assert.ok(near(await stat("paid"), sumLevel("paid"), 5e6), "il totale versato non è la somma delle voci versate");
        assert.ok(near(await stat("repaid"), sumLevel("repaid"), 1e5), "il totale restituito non è la somma delle restituzioni");
        assert.ok(!near(await stat("paid"), sumLevel("paid") + sumLevel("riva"), 1e8), "i fondi dei Riva sono finiti nel totale pubblico");

        // Year chart: paid by default, appropriated on request; the legend follows the mode.
        const legend = () => page.$$eval("#numeri [aria-label='Legenda'] li", (lis) => lis.map((li) => li.textContent));
        assert.match((await legend()).join("|"), /Prestiti dello Stato/u);
        assert.doesNotMatch((await legend()).join("|"), /Lavoratori/u, "i lavoratori sono stanziamenti, non versamenti");
        await page.click("[data-mode='authorized']");
        await page.waitForFunction(() => [...document.querySelectorAll("#numeri [aria-label='Legenda'] li")].some((li) => /Lavoratori/u.test(li.textContent)));
        assert.equal(await page.$eval("[data-mode='authorized']", (el) => el.getAttribute("aria-pressed")), "true");
        // Keyboard: the mode buttons are reachable and work with Enter.
        await page.focus("[data-mode='paid']");
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => document.querySelector("[data-mode='paid']")?.getAttribute("aria-pressed") === "true");

        // Year panel from the select: its items and its sum match the paid rows of that year.
        await page.select("[data-year-select]", "2024");
        await page.waitForSelector("[data-year-panel='2024']");
        const panel = await page.$$eval("[data-year-item]", (lis) => lis.map((li) => li.getAttribute("data-year-item")));
        const paid2024 = all.filter((r) => r.level === "paid").map((r) => r.id).filter((id) => panel.includes(id));
        assert.deepEqual(panel.sort(), paid2024.sort(), "il pannello dell'anno non mostra le voci versate di quell'anno");
        assert.ok(panel.length >= 2, "nel 2024 ci sono almeno il prestito ponte e le garanzie");

        // Click on a bar opens its year.
        await page.select("[data-year-select]", "");
        await page.waitForFunction(() => document.querySelector("[data-year-panel]") === null);
        // A real click on the first bar (its year), as on a phone: no hover before it.
        await page.click("[data-chart='years'] path.recharts-rectangle");
        await page.waitForFunction(() => document.querySelector("[data-year-panel]") !== null);

        // Check while the year tooltip is visible. It disappears on scroll.
        const tooltip = "[data-chart='years'] .recharts-tooltip-wrapper";
        await page.waitForSelector(tooltip, { visible: true });
        const bounds = await page.$eval(tooltip, async (el) => {
          await Promise.all(el.getAnimations().map((animation) => animation.finished));
          const { left, right } = el.getBoundingClientRect();
          return { left, right, width: document.documentElement.clientWidth };
        });
        assert.ok(bounds.left >= -1 && bounds.right <= bounds.width + 1,
          `Dettaglio dell'anno fuori dallo schermo: ${JSON.stringify(bounds)}`);

        // Level bars filter the ledger; a second click clears the filter.
        await page.click("[data-level-bar='riva']");
        await page.waitForFunction(() => [...document.querySelectorAll("[data-ledger-row]")].every((tr) => tr.getAttribute("data-level") === "riva"));
        assert.equal((await rowsOf(page)).length, all.filter((r) => r.level === "riva").length);
        await page.click("[data-level-bar='riva']");
        await page.waitForFunction((n) => document.querySelectorAll("[data-ledger-row]").length === n, {}, all.length);

        // Search narrows the ledger; every item cites an https source and opens its quote.
        await page.type("[data-ledger-search]", "Invitalia");
        await page.waitForFunction((n) => document.querySelectorAll("[data-ledger-row]").length < n, {}, all.length);
        const found = await page.$$eval("[data-ledger-row]", (trs) => trs.map((tr) => tr.innerText));
        assert.ok(found.length > 0 && found.every((t) => /Invitalia/iu.test(t)), "la ricerca non filtra");
        const links = await page.$$eval("[data-ledger-row] a, #metodo a", (as) => as.map((a) => a.href));
        assert.ok(links.length > 0 && links.every((href) => href.startsWith("https://")), "fonte senza https");
        await page.click("[data-ledger-row] details summary");
        assert.equal(await page.$eval("[data-ledger-row] details", (d) => d.open), true, "il testo citato non si apre");

        // The published 2,55 billion is rebuilt from our paid total and the signed differences.
        const recon = await page.$$eval("[data-recon]", (trs) => trs.map((tr) => ({ id: tr.getAttribute("data-recon"), text: tr.querySelector("td").textContent ?? "" })));
        const signed = (t) => (t.includes("−") ? -1 : 1) * euro(t);
        const rebuilt = signed(recon[0].text) + recon.slice(1, -1).reduce((a, row) => a + signed(row.text), 0);
        assert.ok(near(rebuilt, euro(recon.at(-1).text), 1e7), `riconciliazione non coerente: ${rebuilt}`);
        assert.ok(near(signed(recon[0].text), sumLevel("paid"), 5e6), "la riconciliazione non parte dal totale versato");

        // "About 5 billion": the published direct total plus named additions, each with the reason we do not count it.
        const wide = await page.$$eval("[data-wide]", (trs) => trs.map((tr) => ({ value: tr.querySelector("td").textContent ?? "", why: tr.querySelector("td:last-child").textContent ?? "" })));
        const wideSum = wide.slice(0, -1).reduce((a, row) => a + euro(row.value), 0);
        assert.ok(near(wideSum, euro(wide.at(-1).value), 2e7), `la somma verso i 5 miliardi non torna: ${wideSum}`);
        assert.ok(near(euro(wide[0].value), euro(recon.at(-1).text), 1e7), "la seconda tabella non parte dal totale della prima");
        assert.ok(wide.slice(1, -1).every((row) => row.why.length > 40), "voce aggiunta senza motivo");

        // What we left out is listed with a reason.
        const excluded = await page.$$eval("[data-excluded]", (trs) => trs.map((tr) => tr.innerText));
        assert.ok(excluded.length >= 5 && excluded.every((t) => t.length > 60), "esclusioni senza motivo");
      },
    });
  }

  for (const width of [390, 768, 1280]) {
    await runScenario(browser, {
      suite: "ex-ilva",
      label: `Fabbrica e soldi pubblici ${width}px`,
      pathname: "/studi/ex-ilva",
      width,
      expectedFailure,
      async validate(page) {
        await page.waitForSelector("[data-plant-slider]");
        await page.$eval("[data-plant-panel]", (el) => el.scrollIntoView());
        await page.waitForSelector("[data-plant-map='ready'] canvas", { timeout: 60_000 });
        await assertMapLegend(page, `fabbrica ${width}px`);
        assert.match(await page.$eval("[data-plant-map]", (el) => el.innerText), /OpenStreetMap[\s\S]*LiDAR/u, "attribuzione delle fonti della mappa assente");

        // The panel of each year shows the rows of that year, paid and appropriated apart.
        const rows = await rowsOf(page);
        const years = await page.$$eval("[data-ledger-row]", (trs) => trs.map((tr) => [tr.getAttribute("data-ledger-row"), Number(tr.getAttribute("data-year"))]));
        const yearOf = new Map(years);
        const sum = (level, year) => rows.filter((r) => r.level === level && yearOf.get(r.id) === year).reduce((a, r) => a + r.euro, 0);
        await page.focus("[data-plant-slider]");
        await page.keyboard.press("Home");
        // From the fields to today: before 2012 the study has no amounts and says so.
        for (const [year, phase] of [[1955, "fields"], [1962, "site"], [1965, "plant"], [1995, "plant"]]) {
          await goToYear(page, year);
          assert.equal(await page.$eval("[data-phase]", (el) => el.dataset.phase), phase, `fase del ${year}`);
          assert.ok(await page.$("[data-plant-outside]"), `${year}: manca l'avviso fuori dal periodo`);
          assert.equal(await page.$("[data-plant-amount]"), null, `${year}: importi mostrati fuori dal periodo`);
        }
        await page.keyboard.press("End");
        const last = Number(await page.waitForFunction(() => document.querySelector("[data-plant-slider]").dataset.plantSlider).then((h) => h.jsonValue()));
        for (let year = 2012; year <= last; year += 1) {
          await goToYear(page, year);
          for (const level of ["paid", "authorized"]) {
            const shown = await page.$eval(`[data-plant-amount='${level}'] dd`, (el) => el.textContent ?? "");
            const expected = sum(level, year);
            if (expected === 0) assert.equal(shown, "nessuna voce", `${year} ${level}`);
            else assert.ok(near(euro(shown), expected, 1e5), `${year} ${level}: ${shown} invece di ${expected}`);
          }
          assert.match(await page.$eval("[data-plant-panel] a", (a) => a.href), /^https:/u, `${year}: gestore senza fonte`);
        }

        // Dragging is continuous: the thumb stops between two years and settles on one when released.
        await goToYear(page, 2012);
        await new Promise((resolve) => setTimeout(resolve, 400));
        const box = await page.$eval("[data-plant-slider]", (el) => { el.scrollIntoView({ block: "center" }); const b = el.getBoundingClientRect(); return { x: b.left, y: b.top + b.height / 2, w: b.width, share: el.value / el.max }; });
        const thumb = box.x + 12 + (box.w - 24) * box.share;
        await page.mouse.move(thumb, box.y);
        await page.mouse.down();
        const seen = new Set();
        for (let i = 1; i <= 24; i += 1) {
          await page.mouse.move(thumb + i * (box.w / 300), box.y);
          seen.add(await page.$eval("[data-plant-slider]", (el) => el.value));
        }
        const yearsCrossed = Number(await page.$eval("[data-plant-slider]", (el) => el.dataset.plantSlider)) - 2012;
        assert.ok(seen.size >= 12 && seen.size > yearsCrossed * 2, `cursore a scatti: ${seen.size} posizioni, ${yearsCrossed} anni`);
        const released = Number(await page.$eval("[data-plant-slider]", (el) => el.value));
        await page.mouse.up();
        await new Promise((resolve) => setTimeout(resolve, 500));
        assert.notEqual(Number(await page.$eval("[data-plant-slider]", (el) => el.value)), released, "il cursore non si assesta sull'anno");

        // Illustrative dust: it moves, follows the year, stops in 2026 and can be hidden.
        const dustAt = async (year) => {
          await goToYear(page, year);
          return Number(await page.$eval("[data-plant-dust]", (el) => el.dataset.plantDust));
        };
        const frame = () => page.$eval("[data-plant-dust]", (el) => el.toDataURL());
        await page.$eval("[data-plant-map]", (el) => el.scrollIntoView({ block: "center" }));
        const open = await dustAt(2015);
        assert.ok(open > (await dustAt(2021)) && (await dustAt(2021)) > 0, "nel 2021 il parco del carbone è ancora scoperto");
        assert.equal(await dustAt(2022), 0, "polveri da parchi coperti");
        assert.ok(Number(await page.$eval("[data-plant-dust]", (el) => el.dataset.plantSmoke)) > 0, "le coperture non fermano il fumo");
        assert.doesNotMatch(await page.$eval("[data-plant-legend]", (el) => el.innerText), /Polveri|Cumuli/u, "dal 2022 i parchi sono coperti");
        assert.equal(await dustAt(2026), 0, "nel 2026 la produzione è ferma");
        assert.equal(await dustAt(1960), 0, "nessuna polvere prima della fabbrica");
        await dustAt(2015);
        const before = await frame();
        await page.waitForFunction((old) => document.querySelector("[data-plant-dust]").toDataURL() !== old, { timeout: 5_000 }, before);
        await page.focus("[data-dust-toggle]");
        await page.keyboard.press("Enter");
        await page.waitForSelector("[data-dust-toggle][aria-pressed='false']");
        assert.equal(await page.$eval("[data-plant-dust]", (el) => el.getContext("2d").getImageData(0, 0, el.width, el.height).data.some((v) => v > 0)), false, "le polveri nascoste restano disegnate");
        await page.keyboard.press("Enter");
        await page.waitForSelector("[data-dust-toggle][aria-pressed='true']");
        assert.match(await page.$eval("[data-plant-legend]", (el) => el.innerText), /Polveri \(animazione illustrativa\)[\s\S]*Fumo|Fumo[\s\S]*Polveri \(animazione illustrativa\)/u);

        // The legend lists what is on the map in that year.
        const legend = () => page.$eval("[data-plant-legend]", (el) => el.innerText);
        for (const [year, present, absent] of [[1955, "Campagna", "Altoforni"], [1962, "cantiere", "Camini"], [1970, "Altoforni in attività", "Collinette"], [2026, "Altoforni fermi", "Altoforni in attività"]]) {
          await goToYear(page, year);
          assert.ok((await legend()).includes(present), `legenda ${year}: manca ${present}`);
          assert.ok(!(await legend()).includes(absent), `legenda ${year}: ${absent} non è sulla mappa`);
        }

        // A click explains the structure; the card does not outlive its year.
        await goToYear(page, 2015);
        await page.$eval("[data-plant-map]", (el) => el.scrollIntoView({ block: "center" }));
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        const area = await page.$eval("[data-plant-map]", (el) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
        const clickPlant = async () => {
          for (const fy of [0.5, 0.45, 0.55, 0.4, 0.6]) {
            for (const fx of [0.5, 0.4, 0.6, 0.45, 0.55]) {
              await page.mouse.click(area.x + area.w * fx, area.y + area.h * fy);
              if (await page.$("[data-plant-card]")) return page.$eval("[data-plant-card]", (el) => el.innerText);
            }
          }
          return "";
        };
        assert.match(await clickPlant(), /Fonte|Forma|Altezza|Posizione|Tracciato|Numerazione|Ricostruzione/u, "il clic non spiega l'impianto");
        await goToYear(page, 1955);
        assert.equal(await page.$("[data-plant-card]"), null, "la scheda resta aperta dopo il cambio d'anno");
        await goToYear(page, 2015);

        // Events: every year with a mark has sourced cards, the buttons reach the others, the year can be shared.
        for (const [year, count] of [[2012, 2], [2024, 3], [1970, 0]]) {
          await goToYear(page, year);
          assert.equal((await page.$$("[data-plant-event]")).length, count, `eventi del ${year}`);
        }
        await page.focus("[data-event-step='next']");
        await page.keyboard.press("Enter");
        await page.waitForSelector("[data-plant-panel='1975']");
        assert.ok(await page.$eval("[data-plant-event] a", (a) => a.href.startsWith("https:")), "evento senza fonte");
        await page.waitForFunction(() => location.hash === "#anno-1975");
        assert.ok((await legend()).includes("Parchi minerali"), "legenda 1975: mancano i parchi");
        await goToYear(page, 2021);
        assert.ok(!(await legend()).includes("Parchi minerali"), "i parchi scoperti restano in legenda dopo la copertura");
        await goToYear(page, 2015);

        // Steel, air and emissions follow the year, apart from the amounts; a year without a document is empty.
        const row = (id) => page.$eval(`[data-plant-row='${id}']`, (el) => ({ text: el.innerText, link: el.querySelector("[data-plant-value] a")?.href ?? "" }));
        await goToYear(page, 2013);
        await page.waitForSelector("[data-plant-data='2013']");
        const steel = await row("steel");
        assert.match(steel.text, /5,68 Mt \(acciaio solido\)/u);
        assert.match(steel.link, /^https:\/\/documenti\.camera\.it/u);
        assert.match((await row("pm10-machiavelli")).text, /limite 40/u, "PM10 senza limite di legge accanto");
        assert.match((await row("emission-pm10")).text, /dichiarate dal gestore/u, "emissioni senza chi le dichiara");
        await goToYear(page, 1975);
        assert.match((await row("steel")).text, /citato in una tesi/u, "fonte indiretta non dichiarata");
        for (const [year, id] of [[2015, "steel"], [2021, "steel"], [1980, "steel"], [1995, "pm10-talsano"], [2025, "emission-dioxins"]]) {
          await goToYear(page, year);
          const empty = await row(id);
          assert.match(empty.text, /nessun dato/u, `${id} ${year}: un anno senza documento deve restare vuoto`);
          assert.equal(empty.link, "");
        }
        await goToYear(page, 2014);
        assert.match((await row("pm10-machiavelli")).text, /nessun dato: 319 giorni/u, "il buco non dice perché");
        assert.doesNotMatch(await page.$eval("[data-plant-data]", (el) => el.innerText), /€|mln|mld/u, "importi mescolati alle misure");
        await page.$eval("[data-plant-row='steel']", (el) => el.scrollIntoView({ block: "center" }));
        await page.$eval("[data-plant-row='steel'] rect", (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
        await page.waitForSelector("[data-plant-panel='1965']");
        await goToYear(page, 2015);

        // Work deaths: the cases of the year with their sources, the whole list, never a total.
        const deaths = () => page.$eval("[data-plant-deaths]", (el) => el.innerText);
        await goToYear(page, 2015);
        assert.equal((await page.$$("[data-plant-deaths] > ul [data-work-death='2015']")).length, 2);
        assert.ok(await page.$$eval("[data-plant-deaths] > ul li", (els) => els.every((el) => el.querySelector("a")?.href.startsWith("https:"))), "caso senza fonte");
        assert.match(await deaths(), /non esaustivo/u);
        await goToYear(page, 1990);
        assert.match(await deaths(), /Nessun caso in elenco per il 1990: non vuol dire/u);
        await goToYear(page, 2015);

        // Two views, by keyboard.
        for (const [view, next] of [["top", "Vista 3D"], ["3d", "Vista dall'alto"]]) {
          await page.focus("[data-view-toggle]");
          await page.keyboard.press("Enter");
          await page.waitForFunction((v) => document.querySelector("[data-view]")?.dataset.view === v, { timeout: 10_000 }, view);
          assert.equal(await page.$eval("[data-view-toggle]", (el) => el.innerText.trim()), next);
        }

        // Chart, select and slider share one year.
        await page.select("[data-year-select]", "2021");
        await page.waitForSelector("[data-plant-panel='2021']");
        assert.equal(await page.$eval("[data-plant-slider]", (el) => el.dataset.plantSlider), "2021");
        await page.click("[data-chart='years'] path.recharts-rectangle");
        await page.waitForFunction(() => document.querySelector("[data-plant-panel]").dataset.plantPanel === document.querySelector("[data-year-panel]")?.dataset.yearPanel);
        await assertLayout(page, "fabbrica ex Ilva");
      },
    });
  }

  await runScenario(browser, {
    suite: "ex-ilva",
    label: "Fabbrica: polveri ferme con meno animazioni",
    pathname: "/studi/ex-ilva",
    width: 1280,
    expectedFailure,
    async validate(page) {
      await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector("[data-plant-slider]");
      await page.$eval("[data-plant-map]", (el) => el.scrollIntoView({ block: "center" }));
      await page.waitForSelector("[data-plant-map='ready']", { timeout: 60_000 });
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      const first = await page.$eval("[data-plant-dust]", (el) => el.toDataURL());
      await new Promise((resolve) => setTimeout(resolve, 1_200));
      assert.equal(await page.$eval("[data-plant-dust]", (el) => el.toDataURL()), first, "le polveri si muovono con meno animazioni");
    },
  });

  await runScenario(browser, {
    suite: "ex-ilva",
    label: "Fabbrica: il link a un anno lo riapre",
    pathname: "/studi/ex-ilva#anno-1995",
    width: 1280,
    expectedFailure,
    async validate(page) {
      await page.waitForSelector("[data-plant-panel='1995']");
      await page.evaluate(() => { location.hash = "#anno-3000"; });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForSelector("[data-plant-panel='2023']");
    },
  });

  await runScenario(browser, {
    suite: "ex-ilva",
    label: "Fabbrica: senza geometria restano i numeri",
    pathname: "/studi/ex-ilva",
    width: 1280,
    expectedFailure: (failure) => expectedFailure(failure) || /mappa ex Ilva/u.test(failure),
    async validate(page) {
      await page.waitForSelector("[data-plant-map='waiting']");
      await page.evaluate(() => {
        const original = window.fetch;
        window.fetch = (input, init) => (String(input).includes("/mappe/ilva/") ? Promise.resolve(new Response("", { status: 503 })) : original(input, init));
      });
      await page.$eval("[data-plant-panel]", (el) => el.scrollIntoView());
      await page.waitForSelector("[data-plant-map='error']");
      await page.focus("[data-plant-slider]");
      await page.keyboard.press("ArrowLeft");
      await page.waitForSelector("[data-plant-panel='2022']");
      assert.match(await page.$eval("[data-plant-amount='paid'] dd", (el) => el.textContent ?? ""), /35,0 mln/u);
    },
  });

  await runScenario(browser, {
    suite: "ex-ilva",
    label: "Studi elenca l'ex Ilva",
    pathname: "/studi",
    width: 1280,
    expectedFailure,
    async validate(page) {
      assert.ok(await page.$('#ex-ilva a[href="/studi/ex-ilva"]'), "manca la scheda dello studio in /studi");
    },
  });

  await runScenario(browser, {
    suite: "ex-ilva",
    label: "Studio: link alla mappa a schermo intero",
    pathname: "/studi/ex-ilva",
    width: 1280,
    expectedFailure,
    async validate(page) {
      const link = await page.$('a[href^="/mappe/ex-ilva#anno-"]');
      assert.ok(link, "manca il link alla mappa a schermo intero");
    },
  });

  for (const width of [390, 1280]) {
    await runScenario(browser, {
      suite: "ex-ilva",
      label: `Mappa ex Ilva immersive ${width}px`,
      pathname: "/mappe/ex-ilva",
      width,
      expectedFailure,
      async validate(page) {
        await page.waitForSelector("[data-immersive-page='ex-ilva']");
        await page.waitForSelector("[data-plant-map='ready']", { timeout: 90_000 });
        assert.ok(await page.$("[data-view-toggle]"), "manca il controllo vista dall'alto");
        const toggle = await page.$('[aria-controls="ex-ilva-timeline-body"]');
        assert.ok(toggle, "manca il pulsante Linea del tempo");
        assert.equal(await toggle.evaluate((el) => el.getAttribute("aria-expanded")), "false");
        // On desktop, moving the mouse onto the dock already opens it before a click.
        if (await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches)) {
          await toggle.hover();
        } else {
          await toggle.tap();
        }
        const expanded = '[aria-controls="ex-ilva-timeline-body"][aria-expanded="true"]';
        await page.waitForSelector(expanded);
        await toggle.focus();
        await page.keyboard.press("Enter");
        await page.waitForSelector('[aria-controls="ex-ilva-timeline-body"][aria-expanded="false"]');
        await page.keyboard.press("Enter");
        await page.waitForSelector(expanded);
        await page.waitForSelector("[data-plant-slider]", { visible: true });
        await assertLayout(page, `mappa immersive ${width}px`);
      },
    });
  }

  await runScenario(browser, {
    suite: "ex-ilva",
    label: "Mappa immersive: hash anno",
    pathname: "/mappe/ex-ilva#anno-1995",
    width: 1280,
    expectedFailure,
    async validate(page) {
      await page.waitForSelector("[data-plant-panel='1995']");
    },
  });

  for (const width of [390, 1280]) {
    await runScenario(browser, {
      suite: "ex-ilva",
      label: `Home: quattro mappe ${width}px`,
      pathname: "/",
      width,
      expectedFailure,
      async validate(page) {
        const hrefs = await page.$$eval("[data-home-map] a", (links) => links.map((a) => a.getAttribute("href")));
        assert.ok(hrefs.includes("/mappe/ex-ilva"), "manca la tessera ex Ilva in home");
        assert.equal(hrefs.length, 4, `tessere mappe: ${hrefs.length}`);
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
