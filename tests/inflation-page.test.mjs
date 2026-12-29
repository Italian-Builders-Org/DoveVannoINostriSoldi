import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const docs = await readFile(new URL("../docs/DATA_SOURCES.md", import.meta.url), "utf8");
const { searchSiteDocuments } = await import("../src/lib/global-search.ts");
const { PUBLIC_INDEXABLE_PATHS } = await import("../src/lib/public-discovery.ts");
const { PRIMARY_NAV, SITE_MAP_GROUPS } = await import("../src/lib/site-navigation.ts");

test("inflation is discoverable from navigation, search, sitemap and source docs", () => {
  const economy = PRIMARY_NAV.find((section) => section.href === "/economia");
  assert.ok(economy?.children?.some((entry) => entry.href === "/inflazione" && /prezzi/i.test(entry.label)));
  assert.equal(economy?.icon, "economy");
  assert.ok(!PRIMARY_NAV.find((section) => section.href === "/spese")?.children?.some((entry) => entry.href === "/inflazione"));
  assert.ok(SITE_MAP_GROUPS.some((group) => group.title === "Economia e società" && group.links.some((entry) => entry.href === "/inflazione")));
  assert.ok(PUBLIC_INDEXABLE_PATHS.includes("/inflazione"));
  for (const query of ["inflazione", "IPCA", "HICP", "paniere"]) {
    assert.ok(searchSiteDocuments(query).some((result) => result.href === "/inflazione"), query);
  }
  assert.match(docs, /## Inflazione IPCA \/ HICP/);
  assert.match(docs, /non spesa pubblica/i);
});
