import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

// Every page of a section ends with the same "where next" block: the other pages of that
// section, then the other sections. It is built from PRIMARY_NAV, so it never drifts from
// the header menu and the breadcrumb picker.
const { sectionContinuation, PRIMARY_NAV } = await import("../src/lib/site-navigation.ts");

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

test("home, immersive surfaces and pages outside every section get no block", () => {
  for (const path of ["/", "/politici", "/politici/europa", "/comuni", "/comuni/roma", "/mappe/mobilita", "/assistente", "/cerca", "/privacy"]) {
    assert.equal(sectionContinuation(path, ""), null, path);
  }
});
