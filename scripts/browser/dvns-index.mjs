// DVNS Index end to end at 390, 768 and 1280 px. Needs the receipt-pinned payload
// (dvns_snapshots or the local ETL output): like /manovra it is not part of the CI gates.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/dvns-index" });
const browser = await launchBrowser();
// This environment blocks the analytics host: that request failure is not the page's.
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure)
  // The test asks for a dot that does not exist on purpose: that 404 is the expected answer.
  || /\/api\/dvns-index\/punto\?colonna=999/u.test(failure);
const number = (text) => Number(text.replace(/\./gu, "").replace(",", ".").replace(/[^\d.]/gu, ""));

/** Layout checks that a full-page screenshot can hide: run at the top and while scrolling. */
async function assertLayout(page, where) {
  for (const fraction of [0, 0.35, 0.7, 1]) {
    await page.evaluate((f) => window.scrollTo({ top: (document.documentElement.scrollHeight - window.innerHeight) * f, behavior: "instant" }), fraction);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const state = await page.evaluate(() => {
      const skip = [...document.querySelectorAll("a")].find((a) => /Salta al contenuto/u.test(a.textContent ?? ""));
      const header = document.querySelector(".site-header")?.getBoundingClientRect();
      // Check the SVG viewport and the studies strip itself. Rotated SVG groups and
      // the moving track can extend beyond their clipping boxes without page overflow.
      const escaping = [...document.querySelectorAll("main *")].filter((el) => {
        if (el.closest(".table-scroll")) return false;
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height) return false;
        if (box.right <= window.innerWidth + 1 && box.left >= -1) return false;
        if (el.ownerSVGElement && getComputedStyle(el.ownerSVGElement).overflowX !== "visible") return false;
        const viewport = el.parentElement?.closest("[data-home-studies] > div > div");
        if (viewport && getComputedStyle(viewport).overflowX === "auto" && viewport.scrollWidth > viewport.clientWidth) return false;
        const style = getComputedStyle(el);
        return style.visibility !== "hidden" && style.display !== "none";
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

try {
  // The site-wide --text-h1 scale reaches its minimum, fluid range and maximum here.
  for (const [width, titleSize] of [[390, 26], [768, 27.6], [1280, 34]]) {
    await runScenario(browser, {
      suite: "dvns-index",
      label: `DVNS Index Bologna ${width}px`,
      pathname: "/dvns-index?comune=037006",
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "scheda Bologna");
        const main = await page.$eval("main", (el) => el.innerText);
        assert.doesNotMatch(main, /non disponibil/iu, "la pagina mostra lo stato senza dati");
        assert.doesNotMatch(main, /\bNaN\b|\bundefined\b|\bnull\b/u, "valore non formattato");

        // The page title must clear the sticky header.
        const hero = await page.$eval("#dvns-index-title", (el) => ({ top: el.getBoundingClientRect().top + window.scrollY, size: parseFloat(getComputedStyle(el).fontSize) }));
        const headerBottom = await page.$eval(".site-header", (el) => el.getBoundingClientRect().bottom);
        assert.ok(hero.top >= headerBottom, "il titolo finisce sotto la barra del sito");
        assert.equal(hero.size, titleSize, `DVNS Index: atteso il titolo di pagina da ${titleSize}px a ${width}px`);

        // The card explains the score: six pillars whose points add up to it.
        const score = Number(await page.$eval("[data-score]", (el) => el.getAttribute("data-score")));
        assert.equal(score, 83.6);
        assert.equal((await page.$$("[data-pillar-card]")).length, 6);
        const guide = await page.$eval("[data-read-guide]", (el) => el.textContent ?? "");
        assert.match(guide, /70 vuol dire meglio di 70 Comuni simili su 100/u, "manca la spiegazione di come leggere i valori");
        const parts = (await page.$$eval("[data-pillar-points]", (items) => items.map((item) => item.getAttribute("data-pillar-points") ?? ""))).map(Number);
        assert.equal(parts.length, 6, `punti: ${parts}`);
        assert.ok(Math.abs(parts.reduce((sum, value) => sum + value, 0) - score) <= 0.2, `i pilastri non sommano al punteggio: ${parts}`);
        // The full explanation is one tap away, closed by default.
        const why = await page.$('[data-pillar-card="puntualita"] details');
        assert.equal(await why.evaluate((el) => el.open), false);
        await why.evaluate((el) => el.querySelector("summary").click());
        assert.equal(await why.evaluate((el) => el.open), true);
        assert.match(main, /2° su 36/u, "posizione tra le città simili");
        assert.match(await page.$eval("[data-regional-rank]", (el) => el.innerText), /In Emilia-Romagna\s+\d+° su \d+/u, "manca la posizione nella Regione");
        const facts = await page.$eval("#scheda", (el) => el.textContent ?? "");
        assert.match(facts, /Ritardo medio ponderato nel pagare le fatture/u, "manca il dato PCC");
        assert.match(facts, /Raccolta differenziata: \d+,\d% nel 2022/u, "manca il dato ISPRA");
        assert.match(await page.$eval("[data-rank-range]", (el) => el.textContent ?? ""), /con pesi diversi (tra \d+° e \d+°|sempre \d+°)/u);
        assert.ok(await page.$('#scheda a[href^="/comuni?ente="]'), "manca il link alla scheda del Comune");
        assert.ok(await page.$('#scheda a[href="/dvns-index/metodo"]'), "manca il link al metodo dalla scheda");
        // The ranking is the main action at the top; the method sits next to it and in the callout.
        const searchBottom = await page.$eval("#dvns-index-q", (el) => el.getBoundingClientRect().bottom);
        assert.ok(searchBottom <= await page.evaluate(() => window.innerHeight), "la ricerca del Comune deve essere visibile in apertura");
        const primary = await page.$eval('[data-ranking-link="hero"]', (el) => ({
          href: el.getAttribute("href"),
          background: getComputedStyle(el.querySelector("svg")).backgroundColor,
          left: el.getBoundingClientRect().left,
          height: el.getBoundingClientRect().height,
        }));
        assert.ok(primary.height >= 44, "la classifica deve essere raggiungibile al tocco");
        assert.equal(primary.href, "#regioni");
        assert.equal(primary.background, "rgb(180, 35, 50)", "il pulsante della classifica deve avere il rosso del sito");
        assert.ok(primary.left < (await page.$eval('[data-method-link="hero"]', (el) => el.getBoundingClientRect().left)) || width <= 390, "la classifica va a sinistra del metodo");
        const methodTop = await page.$eval('[data-method-link="hero"]', (el) => ({ href: el.getAttribute("href"), visible: el.getBoundingClientRect().bottom <= window.innerHeight * 1.6 && el.getBoundingClientRect().width > 0 }));
        assert.equal(methodTop.href, "/dvns-index/metodo");
        assert.ok(methodTop.visible, "il pulsante del metodo non è ben visibile in alto");
        assert.equal(await page.$eval('[data-method-link="callout"]', (el) => el.getAttribute("href")), "/dvns-index/metodo");

        // Regions: coloured map, special-statute regions hatched, a click selects, the mode changes the value.
        assert.equal((await page.$$("#regioni path[data-region]")).length, 20);
        assert.equal(await page.$eval('#regioni path[data-region="19"]', (el) => el.getAttribute("data-band")), "none");
        const lazio = await page.$('#regioni path[data-region="12"]');
        await lazio.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await lazio.click();
        await page.waitForSelector('[data-region-card="12"]');
        const typical = await page.$eval('[data-region-card="12"]', (el) => el.textContent ?? "");
        await page.$eval('[data-region-mode="weighted"]', (el) => { el.scrollIntoView({ block: "center", behavior: "instant" }); el.click(); });
        await page.waitForFunction((before) => document.querySelector('[data-region-card="12"]')?.textContent !== before, { timeout: 5000 }, typical)
          .catch(() => assert.fail("il passaggio a per abitante non cambia il valore"));
        assert.equal(await page.$eval('[data-region-mode="weighted"]', (el) => el.getAttribute("aria-pressed")), "true");
        assert.equal(await page.$eval('[data-region-card="12"] a', (el) => el.getAttribute("href")), "/dvns-index?regione=12#classifica");
        await assertLayout(page, "regioni");

        // Method summary at the bottom: closed until opened.
        assert.equal(await page.$eval("#metodo", (el) => el.open), false);
        await page.$eval("#metodo > summary", (el) => el.click());
        assert.equal(await page.$eval("#metodo", (el) => el.open), true);

        // The searched Comune is labelled on the chart.
        assert.equal(await page.$eval('[data-highlight="true"] text', (el) => el.textContent), "Bologna");

        // Tapping a dot opens its Comuni below the axis, hides the label, closes back.
        const dot = await page.$('[data-dot="30-4"]');
        await dot.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
        await dot.click();
        await page.waitForSelector("[data-dot-popover] ol li", { timeout: 15000 });
        const panel = await page.$eval("[data-dot-popover]", (el) => {
          const box = el.getBoundingClientRect();
          const axis = el.previousElementSibling?.getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, axisBottom: axis?.bottom ?? 0, rows: el.querySelectorAll("li").length, title: el.querySelector("strong")?.textContent ?? "" };
        });
        assert.ok(panel.rows >= 1 && panel.rows <= 10, `righe nel punto: ${panel.rows}`);
        assert.ok(panel.left >= 0 && panel.right <= width + 1, "l'elenco esce dallo schermo");
        assert.ok(panel.top >= panel.axisBottom, "l'elenco copre l'asse del grafico");
        assert.match(panel.title, /\d+ Comuni con punteggio/u);
        assert.equal(await page.$('[data-highlight="true"]'), null, "l'etichetta del Comune cercato resta con un altro punto aperto");
        await assertLayout(page, "punto aperto");
        await page.click("[data-dot-popover] button");
        assert.equal(await page.$("[data-dot-popover]"), null);
        assert.ok(await page.$('[data-highlight="true"]'), "l'etichetta non torna dopo la chiusura");

        // Ranking: 50 consecutive rows, each linking to its explanation.
        const ranks = await page.$$eval("[data-ranking-row] td:first-child", (cells) => cells.map((cell) => cell.textContent ?? ""));
        assert.equal(ranks.length, 50);
        assert.deepEqual(ranks.map(number), Array.from({ length: 50 }, (_, index) => index + 1));
        const ranking = await page.$eval('[aria-labelledby="classifica-tabella"]', (table) => ({
          overflow: table.scrollWidth - table.clientWidth,
          intervals: [...table.querySelectorAll("[data-ranking-row]")].every((row) => /tra .*° e .*°|sempre .*°/u.test(row.innerText)),
        }));
        assert.ok(ranking.overflow <= 1, "il Comune e la posizione con pesi diversi devono essere visibili insieme");
        assert.ok(ranking.intervals, "l'intervallo di posizione deve restare visibile anche su telefono");

        // Keyboard, from a fresh load: the skip link appears on the first Tab.
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector("#dvns-index-title");
        await page.keyboard.press("Tab");
        const skipShown = await page.evaluate(() => {
          const el = document.activeElement;
          return /Salta al contenuto/u.test(el?.textContent ?? "") && el.getBoundingClientRect().top >= 0;
        });
        assert.ok(skipShown, "il link per saltare al contenuto non compare con Tab");
        assert.equal(await page.$eval('label[for="dvns-index-q"]', (el) => el.textContent), "Cerca il tuo Comune");
      },
    });

    await runScenario(browser, {
      suite: "dvns-index",
      label: `DVNS Index ricerca e filtri ${width}px`,
      pathname: "/dvns-index",
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "pagina base");
        assert.equal(await page.$('[data-highlight="true"]'), null);
        assert.equal(await page.$('meta[name="robots"][content*="noindex"]'), null, "la pagina base non deve essere noindex");
        await page.type("#dvns-index-q", "Gubbio");
        await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), page.keyboard.press("Enter")]);
        await page.waitForSelector("#scheda-title");
        assert.equal(await page.$eval("#scheda-title", (el) => el.textContent), "Gubbio");
        assert.match(await page.$eval("#scheda", (el) => el.innerText), /84° su 314/u);
        await assertLayout(page, "scheda Gubbio");

        await page.type("#dvns-index-q", "z".repeat(60));
        await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), page.click("#dvns-index-q + button")]);
        assert.match(await page.$eval("#scheda", (el) => el.innerText), /Nessun Comune trovato/u);
        await assertLayout(page, "ricerca senza risultati al limite di caratteri");

        await page.goto(`${baseUrl}/dvns-index?regione=08&fascia=A`, { waitUntil: "domcontentloaded" });
        const rows = await page.$$eval("[data-ranking-row]", (items) => items.map((row) => ({ region: row.querySelector("[data-region-note]")?.textContent ?? "", band: row.cells[4]?.textContent ?? "", range: row.cells[5]?.textContent ?? "" })));
        assert.ok(rows.length > 0 && rows.length <= 50);
        assert.ok(rows.every((row) => row.region === "Emilia-Romagna" && row.band === "A"), "filtro regione o fascia non applicato");
        assert.ok(rows.every((row) => /tra .*° e .*°|sempre .*°/u.test(row.range)), "manca l'intervallo di posizione");
        assert.ok(await page.$('meta[name="robots"][content*="noindex"]'), "le viste filtrate devono essere noindex");
        await assertLayout(page, "classifica filtrata");

        const missing = await page.evaluate(async () => (await fetch("/api/dvns-index/punto?colonna=999&riga=0")).status);
        assert.equal(missing, 404);
      },
    });

    await runScenario(browser, {
      suite: "dvns-index",
      label: `DVNS Index dato da verificare ${width}px`,
      pathname: "/dvns-index?comune=077007",
      width,
      expectedFailure,
      async validate(page) {
        // Craco: OpenCivitas services from +373% (2021) to +50% (2022): flagged and kept out of the ranking.
        const warning = await page.$eval("[data-volatile]", (el) => el.textContent ?? "");
        assert.match(warning, /Dato da verificare/u);
        assert.match(warning, /questionari compilati dai Comuni/u);
        assert.match(warning, /non entra in classifica/u);
        assert.equal(await page.$("[data-rank-range]"), null, "un Comune fuori classifica non ha posizione");
        assert.match(await page.$eval("#scheda", (el) => el.innerText), /Punteggio indicativo/u);
        await assertLayout(page, "dato da verificare");
      },
    });

    await runScenario(browser, {
      suite: "dvns-index",
      label: `DVNS Index metodo ${width}px`,
      pathname: "/dvns-index/metodo",
      width,
      expectedFailure,
      async validate(page) {
        await assertLayout(page, "metodo");
        const headings = await page.$$eval("main h2", (items) => items.map((item) => item.textContent));
        for (const title of ["In breve", "I dati", "I sei pilastri", "Il confronto tra Comuni simili", "Punteggio, fasce e solidità", "Un esempio completo: Bologna", "Una prova esterna: i Comuni in dissesto", "Quanto fidarsi dell'indice", "Cosa l'indice non dice", "Come verificarlo"]) {
          assert.ok(headings.includes(title), `manca la sezione "${title}"`);
        }
        // The worked example adds up: six pillar points equal the published score.
        const cells = await page.$$eval("#esempio ~ div table tbody tr td:last-child, section[aria-labelledby=esempio] tbody td:last-child", (items) => items.map((item) => item.textContent ?? ""));
        const total = await page.$eval("section[aria-labelledby=esempio] tfoot strong", (el) => el.textContent ?? "");
        assert.equal(cells.length, 6);
        const trust = await page.$eval("section[aria-labelledby=fiducia]", (el) => el.innerText);
        assert.match(trust, /La Regione spiega circa il \d+% delle differenze/u);
        assert.match(trust, /Le obiezioni che restano/u);
        assert.ok(Math.abs(cells.map(number).reduce((sum, value) => sum + value, 0) - number(total)) <= 0.2, "l'esempio non somma al punteggio");
        assert.doesNotMatch(await page.$eval("main", (el) => el.innerText), /\bNaN\b|\bundefined\b|n\.d\./u);
      },
    });

    await runScenario(browser, {
      suite: "dvns-index",
      label: `DVNS Index banner e badge ${width}px`,
      pathname: "/",
      width,
      expectedFailure,
      async validate(page) {
        assert.equal(await page.$eval("[data-dvns-index-launch]", (el) => el.getAttribute("href")), "/dvns-index");
        await assertLayout(page, "home");
        await page.goto(`${baseUrl}/comuni?ente=c_a944`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector("[data-dvns-index-badge]");
        const badge = await page.$eval("[data-dvns-index-badge]", (el) => ({ href: el.getAttribute("href"), text: el.textContent ?? "" }));
        assert.equal(badge.href, "/dvns-index?comune=037006#scheda");
        assert.match(badge.text, /83,6.*17° su 6\.418.*fascia A/u);
        const colors = await page.$eval("[data-dvns-index-badge]", (el) => [...el.querySelectorAll("span, strong")].map((node) => getComputedStyle(node).color));
        assert.ok(colors.every((color) => color !== "rgb(13, 14, 16)"), "testo del badge invisibile sul fondo scuro");
      },
    });
  }
} finally {
  await closeBrowser(browser);
}
