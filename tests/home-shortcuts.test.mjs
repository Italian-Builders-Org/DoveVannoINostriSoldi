import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { HOME_SHORTCUTS } = await import("../src/lib/home-shortcuts.ts");
const { NAV_INNER_PAGES, PRIMARY_NAV, flattenNavLinks } = await import("../src/lib/site-navigation.ts");

test("le scorciatoie portano a pagine del menu, senza doppioni, simulatori o pagine interne", () => {
  const menu = new Set(PRIMARY_NAV.flatMap((s) => [s.href, ...flattenNavLinks(s.children ?? []).map((l) => l.href)]));
  const inner = new Set(NAV_INNER_PAGES.map((p) => p.path));
  assert.equal(new Set(HOME_SHORTCUTS.map((s) => s.href)).size, HOME_SHORTCUTS.length);
  // Eight tiles fill two rows of four, or four rows of two on phones.
  assert.equal(HOME_SHORTCUTS.length, 8);
  for (const { href } of HOME_SHORTCUTS) {
    assert.ok(menu.has(href), `${href} non è nel menu`);
    assert.ok(!href.startsWith("/simulatori") && !inner.has(href), href);
  }
});
