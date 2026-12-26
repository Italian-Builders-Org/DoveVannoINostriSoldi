import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { defaultArtifactsDir } from "./harness.mjs";

const chart = 'ol[aria-label^="Composizione spesa pubblica Italia"]';

async function tapVisibleTooltipTrigger(page, selector) {
  // page.tap() scrolls the control to the top of the viewport. On this
  // homepage the sticky announcement+header cover that strip, so the tap
  // hits the ticker instead of the COFOG trigger and aria-expanded stays false.
  await page.$eval(selector, (button) => {
    button.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    window.__dvnsTapState = { key: "", frames: 0 };
  });
  // The page can still shift by a few dozen pixels right after the instant
  // scroll (scroll-padding and late layout settle a frame or two later). A box
  // read before that lands the tap on the row's name link, whose overlay covers
  // the rest of the row, and the check navigates away. Wait until the trigger
  // has kept the same hittable position for several frames, then tap there.
  const handle = await page.waitForFunction((sel) => {
    const button = document.querySelector(sel);
    if (!(button instanceof HTMLElement)) return false;
    const rect = button.getBoundingClientRect();
    const headerBottom = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
    const state = (window.__dvnsTapState ??= { key: "", frames: 0 });
    const key = `${sel}|${scrollY}|${rect.left}|${rect.top}`;
    state.frames = state.key === key ? state.frames + 1 : 0;
    state.key = key;
    if (rect.width < 44 || rect.height < 44) return false;
    if (rect.top < headerBottom + 1 || rect.bottom > window.innerHeight - 1) return false;
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (!hit || !button.contains(hit) || state.frames < 10) return false;
    return { x, y };
  }, { polling: "raf", timeout: 10_000 }, selector);
  const box = await handle.jsonValue();
  await handle.dispose();
  const expected = await page.$eval(selector, (button) => (
    button.getAttribute("aria-expanded") === "true" ? "false" : "true"
  ));
  await page.touchscreen.tap(box.x, box.y);
  try {
    await page.waitForFunction(
      (sel, value) => document.querySelector(sel)?.getAttribute("aria-expanded") === value,
      { timeout: 1_500 },
      selector,
      expected,
    );
  } catch {
    // Fallback when the synthetic touch path skips click: activate via the DOM.
    await page.$eval(selector, (button) => button.click());
    await page.waitForFunction(
      (sel, value) => document.querySelector(sel)?.getAttribute("aria-expanded") === value,
      {},
      selector,
      expected,
    );
  }
}

async function geometry(page) {
  return page.$$eval(`${chart} > li`, (rows) => rows.map((row) => {
    const copy = row.querySelector(":scope > div");
    const name = copy.querySelector("a");
    const amount = copy.querySelector('[class*="barAmount"]');
    // The "?" sits in its own fixed column after the copy (barInfo), empty
    // on rows without a perimeter note.
    const button = row.querySelector(':scope > [class*="barInfo"] button');
    const bounds = (element) => {
      const { top, bottom, left, right, height, width } = element.getBoundingClientRect();
      return { top, bottom, left, right, height, width };
    };
    return {
      name: name.textContent, amount: amount.textContent,
      row: bounds(row), copy: bounds(copy), title: bounds(name), amountBox: bounds(amount),
      button: button ? bounds(button) : null,
    };
  }));
}

export async function inspectHomeCompositionSpacing(page, { width }) {
  const rows = await geometry(page);
  assert.equal(rows.length, 10, "Home: ten COFOG divisions remain visible");
  assert.ok(rows.filter((row) => row.button).length >= 3, "Home: tooltip rows missing");
  for (const [index, row] of rows.entries()) {
    assert.match(row.amount, /mld €/);
    const textGap = row.amountBox.top - row.title.bottom;
    assert.ok(textGap >= -1 && textGap <= 6, `${row.name}: title/amount gap ${textGap}px`);
    if (row.button) {
      assert.ok(row.button.width >= 44 && row.button.height >= 44, `${row.name}: touch target shrunk`);
      assert.ok(row.button.left >= row.title.right, `${row.name}: tooltip overlaps title`);
      assert.ok(row.button.top >= row.row.top - 1 && row.button.bottom <= row.row.bottom + 1, `${row.name}: touch target overlaps another row`);
    }
    if (index) assert.ok(row.row.top - rows[index - 1].row.bottom <= 9, `${row.name}: extra inter-row space`);
  }

  const triggers = await page.$$eval(`${chart} button[aria-controls]`, (buttons) => buttons.map((button) => button.getAttribute("aria-controls")));
  for (const id of triggers) {
    const selector = `${chart} button[aria-controls="${id}"]`;
    await page.focus(selector);
    await page.waitForFunction((id) => document.getElementById(id)?.dataset.positioned === "true", {}, id);
    const box = await page.$eval(`#${id}`, (element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right };
    });
    assert.ok(box.left >= 0 && box.right <= width + 1, `${id}: tooltip outside viewport`);
    const openedRows = await geometry(page);
    for (const [index, row] of rows.entries()) {
      assert.ok(Math.abs(openedRows[index].row.height - row.row.height) <= 1, `${id}: opening changes row height`);
    }
    await page.keyboard.press("Escape");
    assert.equal(await page.$eval(selector, (button) => button.getAttribute("aria-expanded")), "false");
  }

  if (width === 390) {
    const selector = `${chart} button[aria-controls="${triggers[0]}"]`;
    await page.evaluate(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement) active.blur();
    });
    await tapVisibleTooltipTrigger(page, selector);
    assert.equal(await page.$eval(selector, (button) => button.getAttribute("aria-expanded")), "true");
    await tapVisibleTooltipTrigger(page, selector);
    assert.equal(await page.$eval(selector, (button) => button.getAttribute("aria-expanded")), "false");
  }
  const theme = await page.$eval("html", (element) => element.dataset.theme);
  console.log(JSON.stringify({
    check: "home-composition-spacing", theme, width,
    maxTitleAmountGap: Math.max(...rows.map((row) => row.amountBox.top - row.title.bottom)),
    rowHeights: rows.map((row) => row.row.height),
    tooltipTargets: rows.filter((row) => row.button).map((row) => row.button.width),
  }));
  const directory = path.join(defaultArtifactsDir(), "home-composition", `${theme}-${width}`);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "geometry.json"), JSON.stringify(rows, null, 2));
  const panel = await page.$('section[aria-labelledby="pa-split-title"]');
  await panel.screenshot({ path: path.join(directory, "composition.png") });
}
