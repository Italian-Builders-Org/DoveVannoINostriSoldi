import assert from 'node:assert/strict';

/** Real HTTP/browser coverage shared by mandatory core and optional UI clarity. */
export async function inspectAnnouncements(page, { testTiming = true } = {}) {
  const homeUrl = new URL('/', page.url()).toString();
  const colorScheme = await page.evaluate(() => document.documentElement.dataset.theme ?? 'light');
  const active = () => page.$eval('[data-announcement] a[data-active="true"]', (node) => ({ text: node.textContent.trim(), href: node.getAttribute('href') }));
  const assertStationaryLink = async () => {
    const state = await page.$eval('[data-announcement] a[data-active="true"]', (node) => {
      const box = node.getBoundingClientRect();
      const banner = node.closest('[data-announcement]');
      const bannerBox = banner.getBoundingClientRect();
      const track = banner.querySelector('[class*="track"]');
      return {
        accessible: !node.closest('[aria-hidden="true"]') && node.tabIndex === 0,
        visible: box.width > 100 && box.height >= 44 && box.left >= -1 && box.right <= innerWidth + 1
          && box.top >= bannerBox.top - 1 && box.bottom <= bannerBox.bottom + 1,
        fullCopy: [...node.children].every((child) => {
          const copy = child.getBoundingClientRect();
          return copy.left >= box.left && copy.right <= box.right + 1
            && copy.top >= bannerBox.top && copy.bottom <= bannerBox.bottom + 1
            && child.scrollWidth <= child.clientWidth + 1;
        }),
        paused: getComputedStyle(track).animationPlayState === 'paused',
        static: banner.dataset.static === 'true',
      };
    });
    assert.deepEqual(state, { accessible: true, visible: true, fullCopy: true, paused: true, static: true }, 'Il link attivo deve essere accessibile, fermo e interamente visibile');
  };
  assert.equal((await active()).href, '/studi/2026-08');
  // While it moves, the ticker is one 44px line at every width: a wrapped
  // two-line bar made the sticky header 144px tall on a 390px phone.
  const ticker = await page.$eval('[data-announcement]', (banner) => ({
    moving: banner.dataset.static === 'false',
    height: Math.round(banner.getBoundingClientRect().height),
    tallestCopy: Math.max(...[...banner.querySelectorAll('[aria-hidden="true"] a')].map((link) => Math.round(link.getBoundingClientRect().height))),
  }));
  if (ticker.moving) assert.ok(ticker.height <= 45 && ticker.tallestCopy <= 45, `Annunci su una riga: ${JSON.stringify(ticker)}`);
  if (!testTiming) {
    await page.focus('[data-announcement] button[aria-label^="Mostra:"]');
    await page.keyboard.press('Enter');
  }
  await page.waitForFunction(() => document.querySelector('[data-announcement] a[data-active="true"]')?.getAttribute('href') === '/studi/presenze-camera', { timeout: 10_000 });
  await page.focus('[data-announcement] a[data-active="true"]');
  await page.waitForFunction(() => document.querySelector('[data-announcement]')?.dataset.static === 'true');
  await assertStationaryLink();
  const pauseButton = '[data-announcement] button[aria-pressed]';
  if (await page.$eval(pauseButton, (node) => node.getAttribute('aria-pressed')) !== 'true') {
    await page.focus(pauseButton);
    await page.keyboard.press('Enter');
  }
  // Focus and hover also stop rotation. Move both outside to test Pause itself.
  await page.focus('main a[href]');
  await page.mouse.move(page.viewport().width - 2, page.viewport().height - 2);
  const paused = await active();
  if (testTiming) await new Promise((resolve) => setTimeout(resolve, 7_200));
  assert.deepEqual(await active(), paused, 'Pausa mantiene articolo e URL');
  await page.focus('[data-announcement] button[aria-label^="Mostra:"]'); await page.keyboard.press('Enter');
  assert.equal((await active()).href, '/studi/bilancio-stato-2025');
  assert.equal(await page.$eval('[data-announcement]', (node) => node.dataset.instant), 'true');
  assert.equal(await page.$$eval('[data-announcement] a:not([tabindex="-1"])', (nodes) => nodes.length), 1);
  await assertStationaryLink();
  await page.focus('[data-announcement] a[data-active="true"]');
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2' }), page.keyboard.press('Enter')]);
  assert.equal(new URL(page.url()).pathname, '/studi/bilancio-stato-2025', 'Il nuovo rapporto si apre dal banner da tastiera');
  await page.goto(homeUrl, { waitUntil: 'networkidle2' });
  await page.emulateMediaFeatures([
    { name: 'prefers-color-scheme', value: colorScheme },
    { name: 'prefers-reduced-motion', value: 'reduce' },
  ]);
  await page.reload({ waitUntil: 'networkidle2' });
  await page.waitForFunction(() => document.querySelector('[data-announcement]')?.dataset.reducedMotion === 'true');
  const reduced = await active();
  if (testTiming) await new Promise((resolve) => setTimeout(resolve, 7_200));
  assert.deepEqual(await active(), reduced, 'Movimento ridotto ferma la rotazione');
  assert.ok(['none', 'blur(0px)'].includes(await page.$eval('[data-announcement] a[data-active="true"]', (node) => getComputedStyle(node).filter)));
  await assertStationaryLink();
  await page.focus('[data-announcement] button[aria-label^="Mostra:"]'); await page.keyboard.press('Enter');
  assert.equal((await active()).href, '/studi/presenze-camera', 'Prossimo annuncio cambia anche il link visibile con movimento ridotto');
  await assertStationaryLink();
  await page.focus('[data-announcement] a[data-active="true"]');
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle2' }), page.keyboard.press('Enter')]);
  assert.equal(new URL(page.url()).pathname, '/studi/presenze-camera', 'Il link dell’annuncio si apre da tastiera');
  await page.goto(homeUrl, { waitUntil: 'networkidle2' });
}

/**
 * The server cannot know the motion preference: the bar it renders must have the
 * height the hydrated bar keeps, or the whole sticky header jumps on first load.
 * JavaScript off shows exactly what a visitor sees before hydration; that probe page
 * stays outside the scenario diagnostics, where blocked scripts would count as errors.
 */
export async function assertAnnouncementKeepsHeight(page) {
  const homeUrl = new URL('/', page.url()).toString();
  const colorScheme = await page.evaluate(() => document.documentElement.dataset.theme ?? 'light');
  const height = (target) => target.$eval('[data-announcement]', (banner) => Math.round(banner.getBoundingClientRect().height));
  try {
    for (const motion of ['no-preference', 'reduce']) {
      const features = [
        { name: 'prefers-color-scheme', value: colorScheme },
        { name: 'prefers-reduced-motion', value: motion },
      ];
      const probe = await page.browserContext().newPage();
      let beforeHydration;
      try {
        await probe.setViewport(page.viewport());
        await probe.emulateMediaFeatures(features);
        await probe.setJavaScriptEnabled(false);
        await probe.goto(homeUrl, { waitUntil: 'load' });
        beforeHydration = await height(probe);
      } finally {
        await probe.close();
      }
      await page.emulateMediaFeatures(features);
      await page.goto(homeUrl, { waitUntil: 'load' });
      await page.waitForFunction((reduced) => document.querySelector('[data-announcement]')?.dataset.reducedMotion === reduced, {}, String(motion === 'reduce'));
      assert.equal(beforeHydration, await height(page), `Altezza degli annunci prima e dopo l'idratazione (${motion})`);
    }
  } finally {
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: colorScheme }]);
  }
}
