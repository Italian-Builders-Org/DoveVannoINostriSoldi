import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

// Every page of a section ends with the same "where next" block: the other pages of that
// section, then the other sections. It is built from PRIMARY_NAV, so it never drifts from
// the header menu and the breadcrumb picker.
const { sectionContinuation, standaloneCrumb, PRIMARY_NAV } = await import("../src/lib/site-navigation.ts");

test("a section page lists its siblings, never itself, then the other sections", () => {
  const next = sectionContinuation("/debito", "");
  assert.equal(next.section.label, "Soldi");
  const hrefs = next.links.map((link) => link.href);
  assert.ok(hrefs.includes("/spese/panoramica"));
  assert.ok(hrefs.includes("/spese/sanita/storico"), "nested pages are reachable too");
  assert.ok(!hrefs.includes("/debito"), "the current page is not offered again");
  assert.equal(new Set(hrefs).size, hrefs.length, "no duplicate destinations");
  const sections = next.sections.map((section) => section.href);
  assert.ok(!sections.includes("/spese") && !sections.includes("/"), "neither the current section nor Home");
  assert.equal(sections.length, PRIMARY_NAV.filter((item) => item.href !== "/" && item.children?.length).length - 1);
});

test("a query-backed sibling is the current page only when its query is selected", () => {
  const overview = sectionContinuation("/imprese", "").links.map((link) => link.href);
  assert.ok(!overview.includes("/imprese"), "the overview is current without a metric");
  assert.ok(overview.includes("/imprese?metric=employees"));
  const employees = sectionContinuation("/imprese", "metric=employees").links.map((link) => link.href);
  assert.ok(!employees.includes("/imprese?metric=employees"));
  assert.ok(employees.includes("/imprese"));
});

test("home, search, the assistant and immersive surfaces get no block", () => {
  for (const path of ["/", "/politici", "/politici/europa", "/comuni", "/comuni/roma", "/mappe/mobilita", "/assistente", "/cerca"]) {
    assert.equal(sectionContinuation(path, ""), null, path);
  }
});

test("pages outside a section still end with every section to explore", () => {
  for (const path of ["/mcp", "/privacy"]) {
    const next = sectionContinuation(path, "");
    assert.ok(next, path);
    assert.equal(next.section, null, path);
    assert.deepEqual(next.links, [], path);
    assert.equal(next.sections.length, PRIMARY_NAV.filter((item) => item.href !== "/" && item.children?.length).length, path);
  }
});

test("a menu entry without sub-pages names its own trail instead of the generic fallback", () => {
  assert.deepEqual(standaloneCrumb("/mcp"), { label: "MCP", href: null });
});

test("every published study sits in the Studi section: the trail names it and the page ends with the other studies", () => {
  const next = sectionContinuation("/studi/patrimoniale", "");
  assert.equal(next.section.label, "Studi");
  const hrefs = next.links.map((link) => link.href);
  for (const href of ["/studi", "/studi/exit-tax", "/studi/ex-ilva", "/studi/costo-magistratura", "/studi/presenze-camera"]) assert.ok(hrefs.includes(href), href);
  assert.ok(!hrefs.includes("/studi/patrimoniale"), "the current study is not offered again");
  assert.equal(sectionContinuation("/studi", "").section.label, "Studi");
});

test("every section has its own hue from the data palette, never the action red", async () => {
  const { SECTION_HUES } = await import("../src/lib/section-hues.ts");
  const icons = PRIMARY_NAV.map((item) => item.icon);
  for (const icon of icons) {
    assert.match(SECTION_HUES[icon] ?? "", /^var\(--(series-\d|chart-category-[a-z]+|color-neutral-\d00)\)$/, icon);
  }
  const fs = await import("node:fs");
  const component = fs.readFileSync(new URL("../src/components/section-continue.tsx", import.meta.url), "utf8");
  assert.match(component, /SECTION_HUES\[/, "the closing block shows each section with its hue");
  assert.match(component, /<Icon /, "and with its icon");
  const nav = fs.readFileSync(new URL("../src/components/navigation.tsx", import.meta.url), "utf8");
  assert.match(nav, /SECTION_HUES\[item\.icon\]/, "the menu uses the same hue");
});
