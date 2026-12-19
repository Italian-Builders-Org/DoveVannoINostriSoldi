import fs from "node:fs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { PRESS_COVERAGE, PRESS_VERIFIED_AT } = await import("../src/lib/press-coverage.ts");
const { PRIMARY_NAV, SITE_MAP_GROUPS } = await import("../src/lib/site-navigation.ts");

test("press entries are newest first, unique, dated and on https", () => {
  assert.ok(PRESS_COVERAGE.length > 0);
  const urls = new Set();
  let previous = "9999-12-31";
  for (const item of PRESS_COVERAGE) {
    assert.match(item.date, /^\d{4}-\d{2}-\d{2}$/u, item.url);
    assert.ok(!Number.isNaN(Date.parse(`${item.date}T00:00:00Z`)), item.url);
    assert.ok(item.date <= PRESS_VERIFIED_AT, `${item.url} is dated after the check`);
    assert.ok(item.date <= previous, `${item.url} breaks the newest-first order`);
    previous = item.date;
    assert.equal(new URL(item.url).protocol, "https:");
    assert.ok(!urls.has(item.url), `duplicate ${item.url}`);
    urls.add(item.url);
  }
});

test("press cards stay short, neutral and never point back to the site itself", () => {
  for (const item of PRESS_COVERAGE) {
    for (const text of [item.title, item.summary, item.outlet]) assert.ok(!/—/u.test(text), `em dash in ${item.url}`);
    assert.ok(item.summary.split(/\s+/u).length <= 25, `summary too long for ${item.url}`);
    assert.ok(!/dovevannoinostrisoldi\.(com|it)$/u.test(new URL(item.url).hostname), item.url);
  }
});

test("the press page is a menu entry and sits in the site map once", async () => {
  assert.ok(PRIMARY_NAV.some((item) => item.href === "/parlano-di-noi"));
  const hits = SITE_MAP_GROUPS.flatMap((group) => group.links).filter((link) => link.href === "/parlano-di-noi");
  assert.equal(hits.length, 1);
  const page = await readFile(new URL("../src/app/parlano-di-noi/page.tsx", import.meta.url), "utf8");
  assert.match(page, /rel="noopener noreferrer"/u);
});

test("every card has a local preview image that exists and is small", async () => {
  const { PRESS_COVERAGE } = await import("../src/lib/press-coverage.ts");
  const images = PRESS_COVERAGE.map((item) => item.image);
  assert.equal(new Set(images).size, images.length, "anteprime duplicate");
  for (const image of images) {
    // Local copy: no hotlinking to publishers' CDNs, no third-party request on page load.
    assert.match(image, /^\/parlano-di-noi\/[a-z]+\.webp$/);
    const { size } = fs.statSync(new URL(`../public${image}`, import.meta.url));
    assert.ok(size > 1000 && size < 60_000, `${image}: ${size} byte`);
  }
  const page = fs.readFileSync(new URL("../src/app/parlano-di-noi/page.tsx", import.meta.url), "utf8");
  assert.match(page, /item\.image/);
});
