import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { searchSiteDocuments } = await import("../src/lib/global-search.ts");
const { PUBLIC_INDEXABLE_PATHS } = await import("../src/lib/public-discovery.ts");
const { PRIMARY_NAV, SITE_MAP_GROUPS } = await import("../src/lib/site-navigation.ts");

test("navigation, sitemap and search expose the tax wedge page", () => {
  const economy = PRIMARY_NAV.find((section) => section.href === "/economia");
  assert.ok(economy?.children?.some((entry) => entry.href === "/cuneo-fiscale"));
  assert.equal(economy?.icon, "economy");
  assert.ok(!PRIMARY_NAV.find((section) => section.href === "/spese")?.children?.some((entry) => entry.href === "/cuneo-fiscale"));
  assert.ok(SITE_MAP_GROUPS.some((group) => group.title === "Economia e società" && group.links.some((entry) => entry.href === "/cuneo-fiscale")));
  assert.ok(PUBLIC_INDEXABLE_PATHS.includes("/cuneo-fiscale"));
  for (const query of ["cuneo fiscale", "tax wedge", "taxing wages", "oecd"]) {
    assert.ok(searchSiteDocuments(query).some((result) => result.href === "/cuneo-fiscale"), query);
  }
});
