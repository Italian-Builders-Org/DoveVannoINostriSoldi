import assert from 'node:assert/strict';

export async function inspectHomeStudies(page) {
  const studies = '[data-home-studies]';
  const links = `${studies} [data-home-study] a`;
  await page.waitForSelector(studies);
  const paths = await page.$$eval(links, (items) => items.map((link) => link.pathname));
  assert.equal(paths.length, 4, 'Uno studio principale e tre titoli');
  assert.equal(new Set(paths).size, 4, 'Ogni studio ha una sola destinazione');
  assert.equal(await page.$$eval(`${studies} img`, (images) => images.length), 1);
  await page.$eval(`${studies} img`, (image) => image.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForFunction((selector) => document.querySelector(selector).naturalWidth > 0, {}, `${studies} img`);
  for (const motion of ['no-preference', 'reduce']) {
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: motion }]);
    const layout = await page.$eval(studies, (section) => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      animations: section.getAnimations({ subtree: true }).filter((animation) => animation.effect.getTiming().iterations === Infinity).length,
    }));
    assert.ok(layout.overflow <= 1, 'La sezione studi allarga la pagina');
    assert.equal(layout.animations, 0, `Gli studi restano fermi con prefers-reduced-motion: ${motion}`);
  }

  await page.focus(`${studies} a[href="/studi"]`);
  for (const path of paths) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const link = document.activeElement;
      const box = link.getBoundingClientRect();
      return { path: link.pathname, visible: box.width > 0 && box.left >= 0 && box.right <= innerWidth };
    });
    assert.deepEqual(focused, { path, visible: true }, 'Ogni studio è raggiungibile da tastiera');
  }
}
