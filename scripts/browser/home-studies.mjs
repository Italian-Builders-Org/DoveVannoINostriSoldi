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
      animation: getComputedStyle(section.querySelector('[class*="track"]')).animationName,
    };
  });
  assert.ok(state.cards >= 8, `Striscia degli studi: ${state.cards} schede`);
  assert.ok(state.focusable, 'Le schede visibili devono essere raggiungibili da tastiera');
  assert.ok(state.loopHidden, 'La copia che chiude il giro deve restare fuori da tastiera e lettori di schermo');
  assert.ok(state.pageOverflow <= 1, `La striscia allarga la pagina di ${state.pageOverflow}px`);
  assert.notEqual(state.animation, 'none', 'La striscia deve scorrere quando il lettore non chiede meno movimento');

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

  const playState = () => page.$eval(`${rail} [class*="track"]`, (track) => getComputedStyle(track).animationPlayState);
  // WCAG 2.2.2: the button stops and restarts the movement.
  await page.mouse.move(0, 0);
  await page.click(`${rail} button[aria-pressed]`);
  assert.equal(await page.$eval(`${rail} button[aria-pressed]`, (button) => button.getAttribute('aria-pressed')), 'true');
  assert.equal(await playState(), 'paused', 'Il pulsante deve fermare la striscia');
  await page.click(`${rail} button[aria-pressed]`);
  await page.mouse.move(0, 0);
  // The button keeps focus after the click: the strip must restart anyway
  // (with :focus-within it stayed frozen while "Ferma" was showing again).
  assert.equal(await playState(), 'running', 'Il pulsante deve far ripartire la striscia');

  // Keyboard focus on a card stops it, so the focused card does not slide away.
  await page.focus(`${rail} a[href="/studi"]`);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.closest('[data-home-study]') !== null), true, 'Il Tab deve arrivare alla prima scheda');
  assert.equal(await playState(), 'paused', 'Il focus su una scheda deve fermare la striscia');
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  assert.equal(await playState(), 'running', 'Lasciata la scheda, la striscia deve ripartire');

  // Reduced motion: a list to scroll by hand, without the duplicate copy.
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const reduced = await page.$eval(rail, (section) => ({
    animation: getComputedStyle(section.querySelector('[class*="track"]')).animationName,
    loop: getComputedStyle(section.querySelector('ul[aria-hidden="true"]')).display,
    pause: getComputedStyle(section.querySelector('button[aria-pressed]')).display,
  }));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  assert.deepEqual(reduced, { animation: 'none', loop: 'none', pause: 'none' }, 'Con meno movimento la striscia deve stare ferma');
}
