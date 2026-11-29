import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertMagistraturaSnapshot, womenShare, vacancyShare } = await import("../src/lib/costo-magistratura.ts");

function snapshot() {
  const type = (code, men, women, costMn) => ({
    code, label: code, staff: { men, women, total: men + women }, pay: { base: 138275.74, accessory: 16124.78, total: 154400.52 },
    costMn, costPerHeadEuro: 215000, series: [{ year: 2024, staff: men + women, total: 154400.52 }],
  });
  return {
    schemaVersion: 1, datasetId: "costo-magistratura", version: "2026.1", observedAt: "2026-11-29", latestYear: 2024,
    comparto: {
      staff: [{ year: 2023, total: 10797 }, { year: 2024, total: 11224 }],
      pay: [{ year: 2016, base: 121861, accessory: 16394, total: 138255 }, { year: 2024, base: 140296.26, accessory: 18028.95, total: 158325.21 }],
      cost: [{ year: 2024, gross: 1757.2, social: 528.1, other: 167.5, total: 2455.2 }],
    },
    types: [type("MGOR", 4196, 5506, 2086.2), type("ALTRI", 944, 578, 369.0)],
    posts: [
      { id: "ordinaria", label: "Ordinaria", posts: 11171, inService: 10173, reference: "2025", note: "n", source: "rendiconto" },
      { id: "militare", label: "Militare", posts: 58, inService: null, reference: "Norma", note: "n", source: "militare" },
    ],
    ordinary: { inService2024: 9685, inService2025: 10173, trainees: 716, vacancies: 998, expected2028: 10725, postsByLaw: 11196, honoraryPosts: 8667, honoraryInService: 5254 },
    claims: {
      ordinaryClaim: 146000, ordinaryOfficial: { year: 2023, total: 146439.88 }, ordinaryLatest: { year: 2024, total: 154400.52 },
      compartoClaim: 138000, compartoClosest: { year: 2016, base: 121861, accessory: 16394, total: 138255 },
      compartoLatest: { year: 2024, base: 140296.26, accessory: 18028.95, total: 158325.21 }, staffClaim: 10200, fundClaimMn: 979,
    },
    adjustment: { dpcm2021Pct: 4.85, dpcm2024Pct: 6.69, advancePct: 2.01, tarDays: 90 },
    fund: { dpbPctGdp: -0.08, litigationFundMn: 1900 },
    budget: { year: 2027, magistratesProgramme: 2339817823, chapter1400: 2193936106, chapter1400Salaries: 1647593395, corteContiTransfer: 370447659, consiglioStatoTransfer: 207314285, justiceMissionMn: 11342.7 },
    sources: [{ id: "conto", label: "Conto annuale", owner: "RGS", url: "https://contoannuale.rgs.mef.gov.it/", license: "Dati pubblici" }],
  };
}

test("accepts a coherent snapshot", () => {
  assert.equal(assertMagistraturaSnapshot(snapshot()).types[0].staff.total, 9702);
});

test("staff and cost by type must add up to the comparto totals", () => {
  const staff = snapshot();
  staff.types[1].staff = { men: 900, women: 578, total: 1478 };
  assert.throws(() => assertMagistraturaSnapshot(staff), /personale per tipo/u);
  const cost = snapshot();
  cost.types[0].costMn = 1900;
  assert.throws(() => assertMagistraturaSnapshot(cost), /costo per tipo/u);
});

test("average pay is the sum of its items; nobody serves beyond the posts by law", () => {
  const pay = snapshot();
  pay.comparto.pay[1].total = 138000;
  assert.throws(() => assertMagistraturaSnapshot(pay), /retribuzione/u);
  const posts = snapshot();
  posts.posts[0].inService = 12000;
  assert.throws(() => assertMagistraturaSnapshot(posts), /più presenti/u);
  const url = snapshot();
  url.sources[0].url = "http://example.com";
  assert.throws(() => assertMagistraturaSnapshot(url), /https/u);
});

test("shares: women among the staff, posts not covered", () => {
  assert.equal(womenShare({ women: 5506, total: 9702 }), 56.8);
  assert.equal(vacancyShare({ posts: 11171, inService: 10173 }), 8.9);
  assert.equal(vacancyShare({ posts: 58, inService: null }), null);
});
