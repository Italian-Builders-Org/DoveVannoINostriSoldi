import assert from 'node:assert/strict';

/**
 * The studies strip on the home page (src/components/home-studies-rail.tsx), in a
 * real browser: every card reachable once, previews loaded, nothing wider than the
 * page, and the movement stops with the button, on keyboard focus and with
 * prefers-reduced-motion.
 */
export async function inspectHomeStudiesRail(page) {
  const rail = '[data-home-studies]';
  await page.waitForSelector(rail);
  const state = await page.$eval(rail, (section) => {
    const visible = [...section.querySelectorAll('[data-home-study] a')];
    const loop = section.querySelector('ul[aria-hidden="true"]');
    return {
      cards: visible.length,
      focusable: visible.every((link) => link.tabIndex === 0),
      loopHidden: loop?.hasAttribute('inert') === true && [...loop.querySelectorAll('a')].every((link) => link.tabIndex === -1),
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      state: section.dataset.railState,
    };
  });
  assert.ok(state.cards >= 8, `Striscia degli studi: ${state.cards} schede`);
  assert.ok(state.focusable, 'Le schede visibili devono essere raggiungibili da tastiera');
  assert.ok(state.loopHidden, 'La copia che chiude il giro deve restare fuori da tastiera e lettori di schermo');
  assert.ok(state.pageOverflow <= 1, `La striscia allarga la pagina di ${state.pageOverflow}px`);
  assert.notEqual(state.state, 'static', 'La striscia deve scorrere quando il lettore non chiede meno movimento');

  await page.$eval(rail, (section) => section.scrollIntoView({ block: 'center', behavior: 'instant' }));
  // The previews in view are real images, not broken boxes. Only those: the
  // others are lazy and never start loading off screen, so decode() on them
  // waits forever (at 320px the second card is already outside the viewport).
  const previews = await page.$$eval(`${rail} [data-home-study] img`, async (images) => {
    const inView = images.filter((img) => {
      const box = img.getBoundingClientRect();
      return box.right > 0 && box.left < document.documentElement.clientWidth && box.bottom > 0 && box.top < innerHeight;
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, 10_000));
    await Promise.race([Promise.all(inView.map((img) => img.decode().catch(() => null))), timeout]);
    return { inView: inView.length, loaded: inView.filter((img) => img.complete && img.naturalWidth > 0).length };
  });
  assert.ok(previews.inView >= 1, 'Nessuna anteprima visibile nella striscia');
  assert.equal(previews.loaded, previews.inView, `Anteprime degli studi non caricate: ${previews.loaded}/${previews.inView}`);

  const viewport = `${rail} [class*="viewport"]`;
  const railState = () => page.$eval(rail, (section) => section.dataset.railState);
  const scrolled = () => page.$eval(viewport, (node) => node.scrollLeft);
  const advances = async () => { const before = await scrolled(); await new Promise((r) => setTimeout(r, 1200)); return (await scrolled()) - before; };
  await page.mouse.move(0, 0);
  assert.equal(await railState(), 'running');
  assert.ok(await advances() > 10, 'La striscia deve scorrere da sola');

  // The end of the loop joins the start: the strip never shows an empty band.
  // (A transform on one ~10.000px layer left blank, half painted areas in Safari.)
  const loopWidth = await page.$eval(rail, (section) => {
    const [first, copy] = section.querySelectorAll('ul');
    return copy.offsetLeft - first.offsetLeft;
  });
  await page.$eval(viewport, (node, x) => { node.scrollLeft = x - 40; }, loopWidth);
  // A slow frame can leave the inert copy under the pointer. Wait for the
  // actual wrap to the first card before hit-testing the visible strip.
  await page.waitForFunction(
    (selector) => document.querySelector(selector).scrollLeft < 40,
    { timeout: 6_000 },
    viewport,
  );
  const gaps = await page.$eval(viewport, (node) => {
    const box = node.getBoundingClientRect();
    const media = node.querySelector('[class*="media"]').getBoundingClientRect();
    const y = media.top + media.height / 2;
    const misses = [];
    for (let x = box.left + 8; x < Math.min(box.right, document.documentElement.clientWidth) - 8; x += 24) {
      const hit = document.elementFromPoint(x, y);
      if (!hit?.closest('li')) misses.push(Math.round(x));
    }
    return misses;
  });
  // Only the 16px gutters between cards may be empty: never a wide blank band.
  const widest = gaps.reduce((run, x, i) => (i && x - gaps[i - 1] === 24 ? [run[0] + 1, Math.max(run[1], run[0] + 1)] : [1, Math.max(run[1], 1)]), [0, 0])[1];
  assert.ok(widest <= 1, `Fascia vuota nella striscia: ${gaps.join(', ')}`);

  // WCAG 2.2.2: the button stops and restarts the movement.
  await page.click(`${rail} button[aria-pressed]`);
  assert.equal(await page.$eval(`${rail} button[aria-pressed]`, (button) => button.getAttribute('aria-pressed')), 'true');
  assert.equal(await railState(), 'paused', 'Il pulsante deve fermare la striscia');
  assert.ok(Math.abs(await advances()) <= 1, 'Ferma, la striscia non deve muoversi');
  await page.click(`${rail} button[aria-pressed]`);
  await page.mouse.move(0, 0);
  // The button keeps focus after the click: the strip must restart anyway.
  assert.equal(await railState(), 'running', 'Il pulsante deve far ripartire la striscia');
  assert.ok(await advances() > 10, 'Ripartita, la striscia deve scorrere');

  // Keyboard focus on a card stops it, so the focused card does not slide away.
  await page.focus(`${rail} a[href="/studi"]`);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.closest('[data-home-study]') !== null), true, 'Il Tab deve arrivare alla prima scheda');
  assert.equal(await railState(), 'paused', 'Il focus su una scheda deve fermare la striscia');
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  assert.equal(await railState(), 'running', 'Lasciata la scheda, la striscia deve ripartire');

  // Reduced motion: a list to scroll by hand, without the duplicate copy.
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.waitForFunction((selector) => document.querySelector(selector)?.dataset.railState === 'static', {}, rail);
  const reduced = await page.$eval(rail, (section) => ({
    loop: getComputedStyle(section.querySelector('ul[aria-hidden="true"]')).display,
    pause: getComputedStyle(section.querySelector('button[aria-pressed]')).display,
  }));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  assert.deepEqual(reduced, { loop: 'none', pause: 'none' }, 'Con meno movimento la striscia deve stare ferma');
}
