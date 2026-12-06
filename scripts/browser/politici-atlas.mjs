import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { atlasTargets, clickText, hoverSeat, waitForAtlas } from "./politici-atlas-driver.mjs";
import "../ci/register-source-alias.mjs";
const {
  getRepubblicaGroupTimeline,
  getRepubblicaMap,
  getRepubblicaLegislativeActs,
  getRepubblicaLegislativeSources,
} = await import("../../src/lib/politici-repubblica.ts");
const { addDays, changeDates, compositionAt, groupCountsAt, sharedTimelineRange } = await import("../../src/lib/politici-group-timeline.ts");
const { getPresenceDistribution } = await import("../../src/lib/politici-presenze.ts");
const { filterPresenceRows, histogram, summarize, tailRows } = await import("../../src/lib/politici-presenze-stats.ts");
import { closeBrowser, defaultArtifactsDir, defaultBaseUrl, launchBrowser, waitForServer } from "./harness.mjs";

// Run against the real Next server. Only the final failure scenario intercepts API
// responses; the main scenarios reconcile the actual published roster and profile API.
const map = getRepubblicaMap();
const legislativeSources = getRepubblicaLegislativeSources();
const targets = atlasTargets(
  process.env.DVNS_POLITICI_URL ?? new URL("/politici", defaultBaseUrl()).href,
  process.env.DVNS_POLITICI_ALIAS_URL,
  "politici.dovevannoinostrisoldi.com",
);
const urls = targets.urls;
const output = path.join(defaultArtifactsDir(), "politici-atlas");
await mkdir(output, { recursive: true });
const results = [];
const browser = await launchBrowser({ extraArgs: targets.extraArgs });

async function noOverflow(page) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true, "Overflow orizzontale del documento");
}

async function scenario(label, url, width, validate) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  const consoleMessages = [];
  const hydrationWarnings = [];
  let phase = "navigation";
  let serverHtml = "";
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  page.on("console", (message) => {
    if (message.type() !== "error" && message.type() !== "warn") return;
    const text = message.text();
    consoleMessages.push({ type: message.type(), text, location: message.location() });
    if (/hydrat|server rendered|validateDOMNesting|cannot be a descendant/i.test(text)) hydrationWarnings.push(text);
  });
  await page.setViewport({ width, height: 900, deviceScaleFactor: 1, hasTouch: width < 900, isMobile: width < 900 });
  page.setDefaultTimeout(15_000);
  try {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 });
    assert.ok(response?.ok(), `Pagina: HTTP ${response?.status()}`);
    serverHtml = await response.text();
    phase = "hydration";
    await waitForAtlas(page);
    assert.deepEqual(errors, [], "Errori JavaScript prima delle interazioni");
    assert.deepEqual(hydrationWarnings, [], "Errori di idratazione prima delle interazioni");
    phase = "interactions";
    await validate(page);
    await noOverflow(page);
    assert.deepEqual(errors, [], "Errori JavaScript");
    assert.deepEqual(hydrationWarnings, [], "Errori di idratazione");
    await page.screenshot({ path: path.join(output, `${label}.png`), fullPage: false });
    results.push({ label, status: "pass", url, width });
    console.log(`PASS ${label}`);
  } catch (error) {
    await page.screenshot({ path: path.join(output, `${label}-failure.png`), fullPage: false }).catch(() => {});
    const clientHtml = await page.content().catch(() => "");
    await writeFile(path.join(output, `${label}-server.html`), serverHtml);
    await writeFile(path.join(output, `${label}-client.html`), clientHtml);
    await writeFile(path.join(output, `${label}-console.json`), JSON.stringify(consoleMessages, null, 2));
    results.push({ label, status: "fail", url, width, phase, error: String(error), pageErrors: errors, hydrationWarnings });
    console.error(`FAIL ${label}: ${error}`);
  } finally { await context.close(); }
}

try {
  for (const [siteIndex, url] of urls.entries()) {
    const parsed = new URL(url);
    assert.ok(["http:", "https:"].includes(parsed.protocol));
    if (url !== targets.localAlias) await waitForServer(parsed.origin, { readyPath: parsed.pathname });
    for (const width of [320, 390, 768, 1280, 1920]) {
      await scenario(`site-${siteIndex}-${width}`, url, width, async (page) => {
        await page.click('[data-scope-button="camera"]');
        await page.waitForSelector('[data-chamber="camera"]');
        assert.equal(await page.$$eval("[data-seat-person]", (items) => items.length), map.coverage.deputies);
        assert.equal(await page.$$eval('[data-seat-person][tabindex="0"]', (items) => items.length), 1);
        const before = page.url();
        await page.click('[data-scope-button="senato"]');
        await page.waitForSelector('[data-chamber="senato"]');
        assert.equal(await page.$$eval("[data-seat-person]", (items) => items.length), map.coverage.senators);
        await page.evaluate(() => history.back());
        await page.waitForSelector('[data-chamber="camera"]');
        assert.equal(page.url(), before, "Cronologia e selezione non sincronizzate");
        assert.equal(new URL(page.url()).origin, parsed.origin);
        assert.equal(new URL(page.url()).pathname, parsed.pathname);

        const person = map.people.find((item) => item.chamberId === "camera");
        await page.type('input[role="combobox"]', person.name);
        await page.waitForSelector('[role="listbox"] [role="option"]', { visible: true });
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
        await page.waitForSelector(`[data-profile-id="${person.id}"]`);
        await page.waitForSelector('[aria-label="Curriculum istituzionale"]');
        assert.equal(new URL(page.url()).searchParams.get("person"), person.id);
        if (width < 900) {
          await page.waitForSelector("dialog[open]");
          for (let step = 0; step < 20; step++) {
            await page.keyboard.press("Tab");
            assert.equal(await page.evaluate(() => document.querySelector("dialog[open]").contains(document.activeElement)), true);
          }
          await page.keyboard.press("Escape");
          await page.waitForFunction(() => !document.querySelector("dialog[open]"));
        }
        await clickText(page, "Elenco");
        await page.waitForSelector("[data-person-row]");
        await page.type('input[role="combobox"]', "zzzznessunapersona987654");
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => document.body.textContent.includes("Nessuna persona corrisponde ai filtri"));
        await page.click('[aria-label="Cancella ricerca"]');
        await clickText(page, "Mappa");
        await page.waitForSelector('[data-chamber="camera"]');
        await page.click('[aria-label="Ingrandisci mappa"]');
        await noOverflow(page);
        await page.click('[aria-label="Ripristina ingrandimento"]');

        await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
        assert.equal(await page.$eval("[data-seat-person]", (element) => getComputedStyle(element).transitionDuration), "0s");
        const toggle = await page.$('[aria-label="Passa al tema scuro"]');
        if (toggle) await toggle.click();
        assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
      });
    }
  }

  // Phone bar and tabs: 44px icon targets, the seat key visible, the active scope in view and
  // the edge fade only where tabs are still hidden (it used to stay on at the end of the row).
  for (const width of [320, 390]) {
    await scenario(`phone-bar-and-scope-tabs-${width}`, `${urls[0]}?vista=condanne`, width, async (page) => {
      const tabs = 'nav[aria-label="Istituzione"]';
      const geometry = () => page.$eval(tabs, (nav) => {
        const active = nav.querySelector('[aria-current="page"]').getBoundingClientRect();
        const box = nav.getBoundingClientRect();
        return { fade: nav.dataset.fade, inView: active.left >= box.left - 1 && active.right <= box.right + 1, atEnd: nav.scrollLeft >= nav.scrollWidth - nav.clientWidth - 1 };
      });
      const deep = await geometry();
      assert.equal(deep.inView, true, "La scheda attiva aperta da link resta fuori vista");
      await page.$eval(tabs, (nav) => { nav.scrollLeft = nav.scrollWidth; });
      await page.waitForFunction((selector) => !document.querySelector(selector).dataset.fade.includes("end"), {}, tabs);
      assert.match((await geometry()).fade, /start/);
      await page.$eval(tabs, (nav) => { nav.scrollLeft = 0; });
      await page.waitForFunction((selector) => document.querySelector(selector).dataset.fade === "end", {}, tabs);
      await page.click('[data-scope-button="camera"]');
      await page.waitForSelector('[data-chamber="camera"]');
      assert.equal((await geometry()).inView, true);
      const sizes = await page.$$eval('[data-immersive-page="politici"] header :is(a, button, summary)', (items) => items
        .filter((item) => item.checkVisibility() && !item.closest("details:not([open]) > :not(summary)"))
        .map((item) => `${item.textContent.trim() || item.getAttribute("aria-label")}:${Math.round(Math.min(item.getBoundingClientRect().width, item.getBoundingClientRect().height))}`));
      assert.ok(sizes.length >= 3, "Controlli della barra non trovati");
      assert.ok(sizes.every((size) => Number(size.split(":").at(-1)) >= 44), `Bersagli sotto 44px nella barra: ${sizes}`);
      const dot = await page.$eval('[class*="previewDot"]', (element) => ({ display: getComputedStyle(element).display, radius: getComputedStyle(element).borderRadius }));
      assert.notEqual(dot.display, "none", "La legenda del seggio sparisce su telefono");
      assert.equal(dot.radius, "50%");
    });
  }

  const legislators = ["camera", "senato"].map((chamberId) => map.people.find((item) => {
    if (item.chamberId !== chamberId) return false;
    const acts = getRepubblicaLegislativeActs(item.id);
    return (acts?.firstSigned.length ?? 0) > 0 && (acts?.voted.length ?? 0) > 0;
  }));
  assert.ok(legislators.every(Boolean), "Serve un parlamentare con firme e voti per ogni ramo");
  for (const legislator of legislators) for (const width of [390, 1280]) {
    await scenario(`legislative-acts-${legislator.chamberId}-${width}`, urls[0], width, async (page) => {
      await page.type('input[role="combobox"]', legislator.name);
      await page.waitForSelector('[role="listbox"] [role="option"]', { visible: true });
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await page.waitForSelector(`[data-profile-id="${legislator.id}"]`);
      await clickText(page, "Atti e voti");
      await page.waitForSelector(`[data-legislative-person="${legislator.id}"]`);
      const acts = getRepubblicaLegislativeActs(legislator.id);
      assert.equal(await page.$eval('[aria-label="Vista degli atti"] button[aria-pressed="true"]', (element) => element.textContent), "Votazioni finali");
      assert.equal(await page.$$eval("[data-act-id]", (elements) => elements.length), Math.min(8, acts.voted.length));
      assert.equal(await page.$eval("[data-act-id]", (element) => element.dataset.actId), acts.voted[0].id);
      if (legislator.chamberId === "senato") {
        const excluded = legislativeSources.senato.coverage.finalVotesExcluded.toLocaleString("it-IT");
        assert.equal(await page.$eval('[data-legislative-chamber="senato"]', (element, expected) => element.textContent.includes(`${expected} votazioni osservate su altri atti sono escluse`), excluded), true);
      }
      await page.click("[data-act-id] > summary");
      await page.waitForSelector("[data-act-id][open]");
      await page.type('[aria-label="Votazioni finali e proposte di legge"] input[type="search"]', "zzznontrovato98765");
      await page.waitForFunction(() => document.body.textContent.includes("Nessun atto corrisponde ai filtri"));
      await page.evaluate(() => [...document.querySelectorAll("button")].find((button) => button.textContent.includes("Azzera ricerca negli atti")).click());
      await clickText(page, "Prima firma");
      assert.equal(await page.$$eval("[data-act-id]", (elements) => elements.length), Math.min(8, acts.firstSigned.length));
      await clickText(page, "Cofirme");
      assert.equal(await page.$$eval("[data-act-id]", (elements) => elements.length), Math.min(8, acts.coSigned.length));
    });
  }
  await scenario("rail-preview-and-persistence", urls[0], 1280, async (page) => {
    const selector = '[role="separator"][aria-label="Larghezza della scheda"]';
    await page.waitForSelector(selector);
    const initial = Number(await page.$eval(selector, (element) => element.getAttribute("aria-valuenow")));
    await page.focus(selector);
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction((selector, expected) => Number(document.querySelector(selector).getAttribute("aria-valuenow")) === expected, {}, selector, initial + 16);
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForAtlas(page);
    await page.waitForFunction((selector, expected) => Number(document.querySelector(selector)?.getAttribute("aria-valuenow")) === expected, {}, selector, initial + 16);
    const box = await (await page.$(selector)).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 48, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    assert.equal(Number(await page.$eval(selector, (element) => element.getAttribute("aria-valuenow"))), initial + 64);
    await page.focus(selector);
    await page.keyboard.press("End");
    await noOverflow(page);
    await page.click('[data-scope-button="camera"]');
    await hoverSeat(page);
    await page.waitForSelector('[role="tooltip"]');
    assert.equal(await page.$eval('[role="tooltip"]', (element) => { const box = element.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight; }), true);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector('[role="tooltip"]'));
    await page.focus(selector);
    await page.keyboard.press("Home");
    await noOverflow(page);
  });
  // Time slider (#556): every seat must carry the group family of the chosen day,
  // computed here from the same published series the page downloads.
  const timeline = getRepubblicaGroupTimeline();
  const familyOf = (series) => new Map(series.groups.map((group) => [group.id, group.family]));
  const expectedSeats = (chamber, date) => {
    const series = timeline[chamber];
    const families = familyOf(series);
    const composition = compositionAt(series, date);
    return Object.fromEntries([...composition.byPerson].map(([personId, groupId]) =>
      [personId, groupId === null ? "absent" : families.get(groupId)]));
  };
  const renderedSeats = (page) => page.$$eval("[data-seat-person]", (seats) => Object.fromEntries(seats.map((seat) =>
    [seat.dataset.seatPerson, seat.dataset.absent === "true" ? "absent" : seat.dataset.family])));
  const dateIn = (page) => page.evaluate(() => new URL(location.href).searchParams.get("al"));
  // A day on which some sitting senator was in another group and some had not yet taken the seat.
  const pastDay = (chamber) => changeDates(timeline[chamber]).find((date) => {
    const seats = Object.values(expectedSeats(chamber, date));
    const today = expectedSeats(chamber, timeline[chamber].lastDate);
    return seats.includes("absent") && Object.entries(expectedSeats(chamber, date)).some(([id, family]) => family !== "absent" && family !== today[id]);
  });
  for (const width of [390, 1280]) {
    await scenario(`group-timeline-camera-${width}`, `${urls[0]}?vista=camera`, width, async (page) => {
      const series = timeline.camera;
      assert.equal(await page.$('[aria-label^="Composizione"], input[type="range"]'), null, "Il cursore non deve apparire prima dell’apertura");
      const today = await renderedSeats(page);
      assert.deepEqual(today, expectedSeats("camera", series.lastDate), "Colori di oggi diversi dalla serie all’ultima rilevazione");
      await clickText(page, "Nel tempo");
      await page.waitForSelector('input[type="range"]');
      assert.equal(await dateIn(page), null, "Aprire il cursore non cambia la data");
      await clickText(page, "← Cambio precedente");
      const changes = changeDates(series);
      const previous = changes.filter((date) => date < series.lastDate).at(-1);
      await page.waitForFunction((date) => new URL(location.href).searchParams.get("al") === date, {}, previous);
      assert.deepEqual(await renderedSeats(page), expectedSeats("camera", previous));
      assert.equal(await page.$$eval('svg [aria-hidden="true"] path[data-family]', (paths) => paths.length), 0, "Le fasce di oggi restano visibili su un giorno passato");
      await page.focus('input[type="range"]');
      await page.keyboard.press("ArrowLeft");
      const dayBefore = addDays(previous, -1);
      await page.waitForFunction((date) => new URL(location.href).searchParams.get("al") === date, {}, dayBefore);
      assert.deepEqual(await renderedSeats(page), expectedSeats("camera", dayBefore));
      const legend = await page.$$eval('[aria-label="Seleziona un gruppo parlamentare"] strong', (items) => items.reduce((total, item) => total + Number(item.textContent), 0));
      const composition = compositionAt(series, dayBefore);
      assert.equal(legend, [...composition.counts.values()].reduce((total, count) => total + count, 0), "La legenda deve contare anche chi non è più in carica");
      await clickText(page, "Torna a oggi");
      await page.waitForFunction(() => !new URL(location.href).searchParams.has("al"));
      assert.deepEqual(await renderedSeats(page), today);
    });
    const senatoDay = pastDay("senato");
    assert.ok(senatoDay, "Serve un giorno del Senato con cambi e subentri");
    await scenario(`group-timeline-senato-deep-link-${width}`, `${urls[0]}?vista=senato&al=${senatoDay}`, width, async (page) => {
      await page.waitForSelector('input[type="range"]');
      await page.waitForFunction(() => document.querySelector("[data-seat-person][data-absent]"));
      assert.deepEqual(await renderedSeats(page), expectedSeats("senato", senatoDay));
      const absent = await page.$eval('[data-seat-person][data-absent="true"]', (seat) => seat.getAttribute("aria-label"));
      assert.match(absent, /non ancora in carica (al |all')/u);
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('[role="note"]')].some((note) => note.textContent.includes("Filtri e ricerca usano i dati di oggi") && note.textContent.includes("pubblicate dal Senato"))), true);
    });
  }
  // Grafo (#556): both chamber cards follow the series; government portraits whose current role starts later are dashed.
  const grafoBands = (page) => page.$$eval("[data-chamber] path[data-group-id]", (paths) => paths.map((path) =>
    `${path.closest("[data-chamber]").dataset.chamber}:${path.dataset.groupId}:${path.dataset.seats}`).sort());
  const expectedBands = (date) => ["camera", "senato"].flatMap((chamber) =>
    groupCountsAt(timeline[chamber], date).filter((item) => item.count > 0).map((item) => `${chamber}:${item.groupId}:${item.count}`)).sort();
  const todayBands = ["camera", "senato"].flatMap((chamber) => map.groups
    .filter((group) => group.chamberId === chamber)
    .map((group) => [group.id, map.people.filter((person) => person.chamberId === chamber && person.groupId === group.id).length])
    .filter(([, count]) => count > 0)
    .map(([groupId, count]) => `${chamber}:${groupId}:${count}`)).sort();
  const laterRoles = (page) => page.$$eval('[data-graph-person][data-role-later="true"]', (items) => items.map((item) => item.dataset.graphPerson).sort());
  const grafoRange = sharedTimelineRange(timeline);
  // The day before the last government appointment: someone's current role had not started, and groups had moved.
  const lastAppointment = timeline.government.members.map((member) => member.since).sort().at(-1);
  const grafoDay = addDays(lastAppointment, -1);
  assert.ok(grafoDay > grafoRange.firstDate && grafoDay < grafoRange.lastDate, "Serve un giorno interno alla serie del Grafo");
  assert.notDeepEqual(expectedBands(grafoDay), todayBands, "Il giorno scelto deve avere una composizione diversa da oggi");
  for (const width of [390, 1280]) {
    await scenario(`group-timeline-grafo-${width}`, `${urls[0]}?vista=grafo&al=${grafoDay}`, width, async (page) => {
      await page.waitForSelector('input[type="range"]');
      await page.waitForFunction(() => document.querySelector('[data-graph-person][data-role-later="true"]'));
      assert.deepEqual(await grafoBands(page), expectedBands(grafoDay));
      const rendered = await page.$$eval("[data-graph-person]", (items) => items.map((item) => item.dataset.graphPerson));
      const expectedLater = timeline.government.members
        .filter((member) => member.since > grafoDay && rendered.includes(member.personId))
        .map((member) => member.personId).sort();
      assert.ok(expectedLater.length > 0);
      assert.deepEqual(await laterRoles(page), expectedLater);
      const label = await page.$eval('[data-role-later="true"]', (item) => item.getAttribute("aria-label"));
      assert.match(label, / dal \d{1,2} \p{L}+ \d{4}$/u, "Il ritratto tratteggiato dice da quando vale l’incarico attuale");
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('[role="note"]')].some((note) =>
        note.textContent.includes("Filtri e ricerca usano i dati di oggi") && note.textContent.includes("chi ha lasciato il Governo non compare"))), true);
      await page.focus('input[type="range"]');
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction((date) => new URL(location.href).searchParams.get("al") === date, {}, lastAppointment);
      assert.deepEqual(await grafoBands(page), expectedBands(lastAppointment));
      await clickText(page, "Torna a oggi");
      await page.waitForFunction(() => !new URL(location.href).searchParams.has("al"));
      assert.deepEqual(await grafoBands(page), todayBands);
      assert.deepEqual(await laterRoles(page), []);
    });
  }

  await scenario("group-timeline-error-retry", `${urls[0]}?vista=camera`, 390, async (page) => {
    let fail = true;
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/politici/gruppi-nel-tempo" && fail) {
        void request.respond({ status: 503, contentType: "application/json", body: "{}" });
      } else void request.continue();
    });
    const today = await renderedSeats(page);
    await clickText(page, "Nel tempo");
    await page.waitForSelector('[role="alert"]');
    assert.deepEqual(await renderedSeats(page), today, "Un errore non deve cambiare i colori");
    fail = false;
    await clickText(page, "Riprova");
    await page.waitForSelector('input[type="range"]');
  });

  // Presenze (#871): the rendered distribution reconciles with the official Camera table.
  const presences = getPresenceDistribution();
  const formatPct = (value) => `${new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value)}%`;
  const statsOf = (page) => page.$$eval("[data-presence-summary] [data-stat]", (items) => Object.fromEntries(items.map((item) => [item.dataset.stat, item.querySelector("dd").textContent])));
  const expectedStats = (rows) => {
    const summary = summarize(rows.map((row) => row.presence));
    return { mean: formatPct(summary.mean), median: formatPct(summary.median), p10: formatPct(summary.p10), p90: formatPct(summary.p90) };
  };
  for (const width of [390, 1280]) {
    await scenario(`presenze-deep-link-${width}`, `${urls[0]}?vista=presenze`, width, async (page) => {
      await page.waitForSelector("[data-presence-view]");
      assert.equal(await page.$eval('[data-scope-button="presenze"]', (button) => button.getAttribute("aria-current")), "page");
      assert.deepEqual(await statsOf(page), expectedStats(presences.rows));
      const bins = await page.$$eval("[data-bin]", (items) => items.map((item) => Number(item.dataset.count)));
      assert.deepEqual(bins, histogram(presences.rows.map((row) => row.presence), 5).map((bin) => bin.count));
      assert.equal(bins.reduce((total, count) => total + count, 0), presences.coverage.rows, "Ogni riga ufficiale è nell’istogramma");
      const markers = await page.$$eval("[data-marker] text", (items) => items.map((item) => item.textContent));
      assert.ok(markers.some((text) => text.startsWith("Media ")) && markers.some((text) => text.startsWith("Mediana ")));
      // Marker labels stay inside the drawing at every width.
      assert.equal(await page.$$eval("[data-marker] text", (items) => items.every((item) => {
        const box = item.getBoundingClientRect();
        const svg = item.ownerSVGElement.getBoundingClientRect();
        return box.left >= svg.left - 1 && box.right <= svg.right + 1;
      })), true, "Etichette di media e mediana fuori dal grafico");
      const groups = new Set(presences.rows.map((row) => row.group.id));
      assert.equal(await page.$$eval("[data-group-row]", (items) => items.length), groups.size);
      const medians = await page.$$eval("[data-group-row]", (items) => items.map((item) => Number(item.dataset.median)));
      assert.deepEqual(medians, [...medians].sort((a, b) => b - a), "Gruppi ordinati per mediana");
      assert.match(await page.$eval("[role=note]", (note) => note.textContent), /Senato/u);

      // Hover a bar: the readout names the band and its count.
      const busiest = await page.$$eval("[data-bin]", (items) => items.reduce((best, item) => Number(item.dataset.count) > Number(best.dataset.count) ? item : best).dataset.bin);
      const bar = await page.$(`[data-bin="${busiest}"] rect`);
      await bar.scrollIntoView();
      const box = await bar.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height - 4);
      const [from, to] = busiest.split("-");
      await page.waitForFunction((label) => document.querySelector("[data-presence-readout]").textContent.includes(label), {}, `da ${from} a ${to}%`);

      // A group row filters the whole view through the shared ?famiglia= state, and toggles back.
      const family = "movimento-5-stelle";
      const familyRows = filterPresenceRows(presences.rows, { family, role: "tutti", query: "" });
      await page.click(`[data-group-row="${family}"]`);
      await page.waitForFunction((value) => new URL(location.href).searchParams.get("famiglia") === value, {}, family);
      await page.waitForFunction((count) => document.querySelector("[data-presence-count]")?.dataset.presenceCount === String(count), {}, familyRows.length);
      assert.deepEqual(await statsOf(page), expectedStats(familyRows));
      assert.equal(await page.$eval(`[data-group-row="${family}"]`, (button) => button.getAttribute("aria-pressed")), "true");
      await page.click(`[data-group-row="${family}"]`);
      await page.waitForFunction(() => !new URL(location.href).searchParams.has("famiglia"));
      assert.deepEqual(await statsOf(page), expectedStats(presences.rows));

      // The tail lists everyone at or below the 10th percentile and opens a person card.
      const tail = tailRows(presences.rows);
      assert.equal(await page.$eval("#presenze-coda", (heading) => heading.parentElement.querySelector("span").textContent), String(tail.length));
      const target = tail.find((row) => row.personId);
      await page.click(`[data-tail-row="${target.personId}"]`);
      await page.waitForFunction((id) => new URL(location.href).searchParams.get("person") === id, {}, target.personId);
      assert.equal(new URL(page.url()).searchParams.get("vista"), "presenze", "La vista resta Presenze con la scheda aperta");
      await page.waitForSelector(`[data-profile-id="${target.personId}"]`);
    });
  }
  await scenario("presenze-keyboard-and-retry", `${urls[0]}?vista=camera`, 390, async (page) => {
    let failures = 0;
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (new URL(request.url()).pathname === "/api/politici/presenze" && failures === 0) {
        failures++;
        void request.respond({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false }) });
      } else void request.continue();
    });
    // Client-side switch: the table is not in the page, it loads with the view.
    await page.focus('[data-scope-button="presenze"]');
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => new URL(location.href).searchParams.get("vista") === "presenze");
    await page.waitForSelector('[data-state="error"]');
    assert.equal(failures, 1);
    await clickText(page, "Riprova");
    await page.waitForSelector("[data-presence-view]");
    assert.deepEqual(await statsOf(page), expectedStats(presences.rows));
    // Group rows and the data table are reachable from the keyboard.
    await page.focus('[data-group-row="lega"]');
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => new URL(location.href).searchParams.get("famiglia") === "lega");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !new URL(location.href).searchParams.has("famiglia"));
    await page.evaluate(() => history.back());
    await page.waitForFunction(() => new URL(location.href).searchParams.get("vista") === "camera");
    await page.waitForSelector('[data-chamber="camera"]');
  });

  const person = map.people.find((item) => item.chamberId === "camera");
  await scenario("api-errors-retry-empty", urls[0], 390, async (page) => {
    let mode = "error";
    let initialFailures = 0;
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      const pathname = new URL(request.url()).pathname;
      if (pathname === "/api/politici/profili" || /^\/api\/politici\/[^/]+\/news$/.test(pathname)) {
        const body = mode === "error" ? { ok: false, retry: false }
          : pathname.endsWith("/profili") ? { profiles: {} }
            : { ok: true, articles: [], connections: [], provider: null, observedAt: null };
        if (mode === "error") initialFailures++;
        void request.respond({ status: mode === "error" ? 503 : 200, contentType: "application/json", body: JSON.stringify(body) });
      } else void request.continue();
    });
    await page.type('input[role="combobox"]', person.name);
    await page.waitForSelector('[role="listbox"] [role="option"]', { visible: true });
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForSelector('[data-state="error"]');
    await page.waitForFunction(() => document.querySelector('[data-state="error"]'));
    const deadline = Date.now() + 5_000;
    while (initialFailures < 2 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));
    assert.ok(initialFailures >= 2, "Both profile and news failures must precede retry");
    mode = "empty";
    await clickText(page, "Riprova");
    await page.waitForFunction(() => document.body.textContent.includes("Scheda non presente nello snapshot"));
    await clickText(page, "Notizie");
    await page.waitForSelector('[data-state="error"]');
    await clickText(page, "Riprova");
    await page.waitForFunction(() => document.body.textContent.includes("Nessuna notizia"));
    assert.equal(await page.$eval("[data-profile-id]", (element) => element.dataset.profileId), person.id);
  });
} finally {
  await writeFile(path.join(output, "results.json"), JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
  await closeBrowser(browser);
}
if (results.some((item) => item.status === "fail")) process.exitCode = 1;
