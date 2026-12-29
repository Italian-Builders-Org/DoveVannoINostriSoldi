import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { searchSiteDocuments } = await import("../src/lib/global-search.ts");
const { getGdpView } = await import("../src/lib/gdp.ts");
const { PUBLIC_INDEXABLE_PATHS } = await import("../src/lib/public-discovery.ts");
const { PRIMARY_NAV, SITE_MAP_GROUPS } = await import("../src/lib/site-navigation.ts");

test("GDP page is reachable from the menu, the site map and search", () => {
  const economy = PRIMARY_NAV.find((section) => section.href === "/economia");
  assert.ok(economy?.children?.some((entry) => entry.href === "/pil"));
  assert.ok(SITE_MAP_GROUPS.some((group) => group.title === "Economia e società" && group.links.some((entry) => entry.href === "/pil")));
  assert.ok(PUBLIC_INDEXABLE_PATHS.includes("/pil"));
  for (const query of ["pil", "prodotto interno lordo", "conti nazionali"]) {
    assert.ok(searchSiteDocuments(query).some((result) => result.href === "/pil"), query);
  }
});

test("GDP view exposes latest quarter, annual series and peer comparison", () => {
  const view = getGdpView();
  assert.equal(view.latestQuarter.period, "2026-Q2");
  assert.ok(view.latestQuarter.nominalMillionEuro > 0);
  assert.ok(view.annual.some((row) => row.period === "2025"));
  assert.deepEqual(
    view.peers.map((peer) => peer.geo).sort(),
    ["DE", "ES", "FR", "IT"],
  );
  assert.equal(view.components.length, 4);
  // Every country covers the same quarters, or the small charts would line up different dates.
  const periods = view.quarterly.map((row) => row.period).filter((p) => p >= "2019-Q1");
  assert.equal(view.peerSeries[0].geo, "IT");
  for (const peer of view.peerSeries) assert.deepEqual(peer.serie.map((r) => r.period), periods, peer.geo);
  assert.deepEqual(view.peerSeries[0].serie.map((r) => r.yoyGrowth), view.quarterly.slice(-periods.length).map((r) => r.yoyGrowth));
});
