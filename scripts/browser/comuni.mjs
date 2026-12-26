// Comune dossier and comparison end to end at 320, 390 and 1280 px.
// Every scenario starts from a page with the site menu and moves to the immersive
// surface inside `validate`, as a reader does.
import assert from "node:assert/strict";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
await waitForServer(baseUrl, { readyPath: "/comuni" });
const browser = await launchBrowser();
const expectedFailure = (failure) => /googletagmanager|ERR_TUNNEL_CONNECTION_FAILED/u.test(failure);
const completed = [];

async function open(page, pathname) {
  // Not networkidle0: identical router prefetches left by an earlier page can stay pending ~30 s.
  await page.goto(new URL(pathname, page.url()).href, { waitUntil: "load" });
}

/** Rendered colour of a CSS custom property, as the browser serialises a background. */
async function tokenColor(page, token) {
  return page.evaluate((name) => {
    const probe = document.createElement("span");
    probe.style.background = `var(${name})`;
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  }, token);
}

async function assertNoOverflow(page, where) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(overflow <= 1, `${where}: overflow orizzontale di ${overflow}px`);
}

/** Controls in the immersive bar and the dossier head are 44px targets. */
async function assertTargets(page, selector, where) {
  const small = await page.$$eval(selector, (items) => items
    .filter((item) => {
      const box = item.getBoundingClientRect();
      return box.width > 0 && (box.height < 44 || box.width < 44);
    })
    .map((item) => `${item.tagName.toLowerCase()} «${(item.textContent ?? item.getAttribute("aria-label") ?? "").trim().slice(0, 24)}» ${Math.round(item.getBoundingClientRect().width)}x${Math.round(item.getBoundingClientRect().height)}`));
  assert.deepEqual(small, [], `${where}: bersagli sotto 44px`);
}

/** Radar names and values: rendered size is font size times the SVG scale. */
async function radarTextSizes(page) {
  return page.$$eval('[class*="radarAxisLabel"]', (labels) => {
    const svg = labels[0]?.closest("svg");
    if (!svg) return [];
    const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    return labels.flatMap((label) => [...label.querySelectorAll("strong, span:not([aria-hidden])")]
      .filter((node) => node.getClientRects().length > 0 && (node.textContent ?? "").trim())
      .map((node) => ({ text: (node.textContent ?? "").trim().slice(0, 20), px: parseFloat(getComputedStyle(node).fontSize) * scale })));
  });
}

async function dossierScenario({ width, ente, name }) {
  const label = `Comuni: scheda ${name} ${width}px`;
  await runScenario(browser, {
    suite: "comuni",
    label,
    pathname: "/territori",
    width,
    expectedFailure,
    async validate(page) {
      await open(page, `/comuni?ente=${ente}`);
      await assertNoOverflow(page, label);
      await assertTargets(page, '[data-immersive-page] > header a, [data-immersive-page] > header button, [data-immersive-page] > header summary, [class*="headActions"] a, [class*="headActions"] button', label);
      // The pinned bar takes at most two rows (brand and actions, then search), even at 320px.
      const chromeHeight = await page.$eval("[data-immersive-page] > header", (el) => el.getBoundingClientRect().height);
      assert.ok(chromeHeight <= (width <= 720 ? 120 : 72), `${label}: barra immersiva alta ${chromeHeight}px`);

      // The page's one red action is the shared primary button; search is secondary.
      assert.ok(await page.$('[class*="headActions"] a.btn.btn-primary[href^="/comuni/confronta"]'), `${label}: «Confronta» non è .btn-primary`);
      assert.ok(await page.$('form[role="search"] button.btn.btn-secondary'), `${label}: ricerca senza .btn-secondary`);
      // The page's link reset must not repaint the shared button: white text on red.
      const primaryText = await page.$eval('[class*="headActions"] a.btn-primary', (el) => getComputedStyle(el).color);
      assert.equal(primaryText, await tokenColor(page, "--color-raised"), `${label}: testo dell'azione principale ${primaryText}`);

      // Radar text never renders under 12px once the drawing is scaled.
      const sizes = await radarTextSizes(page);
      assert.ok(sizes.length >= 3, `${label}: etichette del radar assenti`);
      const tiny = sizes.filter((item) => item.px < 12);
      assert.deepEqual(tiny, [], `${label}: testo del radar sotto 12px`);

      // Payment items: series colours by position, the remainder in the context grey, never red.
      const mix = await page.$$eval('[class*="mixBar"] > span', (items) => items.map((item) => ({ tone: item.dataset.tone, color: getComputedStyle(item).backgroundColor })));
      assert.ok(mix.length >= 2, `${label}: barra delle voci vuota`);
      const accent = await tokenColor(page, "--color-accent-700");
      const accentDark = await tokenColor(page, "--color-accent-800");
      for (const segment of mix) {
        const expected = segment.tone === "other" ? await tokenColor(page, "--chart-context") : await tokenColor(page, `--series-${Number(segment.tone) + 1}`);
        assert.equal(segment.color, expected, `${label}: voce ${segment.tone} colorata ${segment.color}`);
        assert.ok(![accent, accentDark].includes(segment.color), `${label}: voce in rosso`);
      }

      // Median ring of the radar: the context role.
      const peer = await page.$eval('[class*="radarPeer"]', (el) => getComputedStyle(el).stroke).catch(() => null);
      if (peer) assert.equal(peer, await tokenColor(page, "--chart-context"), `${label}: mediana del radar fuori ruolo`);

      // Section bar: pinned under the immersive bar, with the section in view marked.
      const nav = 'nav[aria-label="Sezioni della scheda"]';
      await page.$eval("#comuni-distanza", (el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
      await page.waitForFunction((sel) => document.querySelector(`${sel} a[aria-current="true"]`)?.getAttribute("href") === "#comuni-distanza", { timeout: 5000 }, nav)
        .catch(async () => {
          const current = await page.$$eval(`${nav} a[aria-current]`, (items) => items.map((item) => item.getAttribute("href")));
          assert.fail(`${label}: sezione attiva ${JSON.stringify(current)} invece di #comuni-distanza`);
        });
      const pinned = await page.evaluate((sel) => ({
        chrome: document.querySelector("[data-immersive-page] > header").getBoundingClientRect().bottom,
        nav: document.querySelector(sel).getBoundingClientRect().top,
      }), nav);
      assert.ok(Math.abs(pinned.nav - pinned.chrome) <= 1, `${label}: barra delle sezioni a ${pinned.nav}px, barra immersiva finisce a ${pinned.chrome}px`);
      // The heading of the section reached is not hidden under the two bars.
      const headingTop = await page.$eval("#assi-title", (el) => el.getBoundingClientRect().top);
      const navBottom = await page.$eval(nav, (el) => el.getBoundingClientRect().bottom);
      assert.ok(headingTop >= navBottom - 1, `${label}: titolo sotto la barra delle sezioni (${headingTop} < ${navBottom})`);

      // Clicking a later section moves the marker and keeps it visible inside the bar on phones.
      await page.click(`${nav} a[href="#dossier-pnrr"]`);
      await page.waitForFunction((sel) => document.querySelector(`${sel} a[aria-current="true"]`)?.getAttribute("href") === "#dossier-pnrr", { timeout: 5000 }, nav)
        .catch(() => assert.fail(`${label}: PNRR non segnata come sezione attiva`));
      await new Promise((resolve) => setTimeout(resolve, 400));
      const visible = await page.$eval(nav, (bar) => {
        const link = bar.querySelector('a[aria-current="true"]').getBoundingClientRect();
        const box = bar.getBoundingClientRect();
        return link.left >= box.left - 1 && link.right <= box.right + 1;
      });
      assert.ok(visible, `${label}: sezione attiva fuori dalla barra`);
      const marker = await page.$eval(`${nav} a[aria-current="true"]`, (el) => ({ color: getComputedStyle(el).color, border: getComputedStyle(el).borderBottomColor }));
      const ink = await page.evaluate(() => getComputedStyle(document.body).color);
      assert.equal(marker.border, ink, `${label}: sezione attiva senza segno inchiostro`);
    },
  });
  completed.push(label);
}

/** WCAG 2.4.11: moving back with Shift+Tab, no control ends up entirely under the two sticky bars. */
async function focusScenario({ width, height }) {
  const label = `Comuni: focus sotto le barre ${width}x${height}`;
  await runScenario(browser, {
    suite: "comuni",
    label,
    pathname: "/territori",
    width,
    expectedFailure,
    async validate(page) {
      await page.setViewport({ width, height });
      await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
      await open(page, "/comuni?ente=c_l219");
      const controls = await page.$$eval("main a[href], main summary, main button", (items) => {
        const nav = document.querySelector('nav[aria-label="Sezioni della scheda"]');
        const after = items.filter((item) => item.getClientRects().length > 0
          && nav.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING && !nav.contains(item));
        after.at(-1).focus();
        return after.length;
      });
      assert.ok(controls >= 10, `${label}: controlli attesi nella scheda, trovati ${controls}`);
      const covered = [];
      for (let step = 1; step < controls; step += 1) {
        await page.keyboard.down("Shift");
        await page.keyboard.press("Tab");
        await page.keyboard.up("Shift");
        // Focus scrolls the page in the same frame; hit-test after the next paint.
        const hidden = await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
          const item = document.activeElement;
          const box = item.getBoundingClientRect();
          const points = [0.05, 0.5, 0.95].flatMap((x) => [0.1, 0.5, 0.9].map((y) => [box.left + box.width * x, box.top + box.height * y]));
          const seen = points.some(([x, y]) => {
            const hit = document.elementFromPoint(x, y);
            return hit && (item.contains(hit) || hit.contains(item));
          });
          resolve(seen ? null : item.textContent.trim().slice(0, 40));
        }))));
        if (hidden !== null) covered.push(hidden);
      }
      assert.deepEqual(covered, [], `${label}: focus coperto dalle barre`);
    },
  });
  completed.push(label);
}

async function compareScenario({ width }) {
  const label = `Comuni: confronto ${width}px`;
  await runScenario(browser, {
    suite: "comuni",
    label,
    pathname: "/territori",
    width,
    expectedFailure,
    async validate(page) {
      await open(page, "/comuni/confronta?ente=c_l219&con=c_f205,c_a944,c_d969");
      await assertNoOverflow(page, label);
      const text = await page.$eval("main", (el) => el.innerText);
      // Thousands are always grouped, like every other number on the site.
      const ungrouped = text.match(/(?<![\d.,])\d{4,}(?:,\d+)?[\s\u00a0\u202f]?(?:€|ab\.)/gu) ?? [];
      assert.deepEqual(ungrouped, [], `${label}: cifre senza separatore delle migliaia`);
      await assertTargets(page, '[class*="rowAction"], [data-immersive-page] > header a, [data-immersive-page] > header button', label);

      // Each compared Comune keeps one series colour: badge ring, bar and strip marker agree.
      const rows = await page.$$eval('[class*="barList"] li[data-member]', (items) => items.map((item) => ({
        member: item.dataset.member,
        bar: getComputedStyle(item.querySelector('[class*="barFill"]')).backgroundColor,
        badge: getComputedStyle(item.querySelector('[class*="badge"]')).borderTopColor,
      })));
      assert.equal(rows.length, 4, `${label}: righe ${JSON.stringify(rows)}`);
      for (const row of rows) {
        const expected = await tokenColor(page, `--series-${Number(row.member) + 1}`);
        assert.equal(row.bar, expected, `${label}: barra ${row.member} ${row.bar}`);
        assert.equal(row.badge, expected, `${label}: badge ${row.member} ${row.badge}`);
      }
      const markerColors = await page.$$eval('[class*="strip"] [data-member]', (items) => items.map((item) => [item.dataset.member, getComputedStyle(item).borderTopColor]));
      for (const [member, color] of markerColors) {
        assert.equal(color, await tokenColor(page, `--series-${Number(member) + 1}`), `${label}: marcatore ${member} ${color}`);
      }
      // Composition: series colours, the residual in the context grey, no red.
      const accent = await tokenColor(page, "--color-accent-800");
      const parts = await page.$$eval('[class*="compositionLegend"] li > span', (items) => items.map((item) => getComputedStyle(item).backgroundColor));
      assert.equal(parts.length, 4);
      assert.ok(!parts.includes(accent), `${label}: composizione in rosso`);
      assert.equal(parts[3], await tokenColor(page, "--chart-context"), `${label}: «Altro» fuori dal grigio di contesto`);

      // Same left edge as the dossier at the same width.
      const compareLeft = await page.$eval("main h1", (el) => el.getBoundingClientRect().left);
      await open(page, "/comuni?ente=c_l219");
      const dossierLeft = await page.$eval("main h1", (el) => el.getBoundingClientRect().left);
      assert.ok(Math.abs(compareLeft - dossierLeft) <= 1, `${label}: margine sinistro ${compareLeft} contro ${dossierLeft} della scheda`);
    },
  });
  completed.push(label);
}

// Each scenario runs even when an earlier one fails, so one run reports every defect.
const failures = [];
const attempt = (run) => run().catch((error) => failures.push(error));
try {
  for (const width of [390, 1280, 1180]) await attempt(() => dossierScenario({ width, ente: "c_l219", name: "Torino" }));
  await attempt(() => dossierScenario({ width: 320, ente: "c_d553", name: "Moncenisio" }));
  // 320x256 is a 1280px window at 400% zoom.
  for (const [width, height] of [[1280, 900], [390, 844], [320, 256]]) await attempt(() => focusScenario({ width, height }));
  for (const width of [390, 1280]) await attempt(() => compareScenario({ width }));
  for (const failure of failures) console.error(failure.message);
  assert.equal(failures.length, 0, `${failures.length} scenari Comuni falliti`);
  console.log(`Browser comuni: ${completed.length} scenari superati.`);
} finally {
  await closeBrowser(browser);
}
