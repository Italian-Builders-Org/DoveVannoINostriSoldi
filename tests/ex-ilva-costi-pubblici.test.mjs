import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertExIlvaSnapshot, levelItems, CATEGORY_LABELS } = await import("../src/lib/ex-ilva.ts");

const row = (id, level, category, year, euro, extra = {}) => ({
  id, level, category, year, yearLabel: year === null ? "2012-2018" : String(year), euro,
  label: id, legalBasis: "D.L.", note: "", sourceId: "s", page: "p. 1", quote: "frase", ...extra,
});

function snapshot() {
  return {
    schemaVersion: 1, datasetId: "ex-ilva-costi-pubblici", version: "2026.1", observedAt: "2026-11-30", observedYear: 2026,
    totals: { paidEuro: 700_000_000, repaidEuro: 216_000_000, authorizedEuro: 49_000_000, authorizedThroughEuro: 19_000_000, otherPublicEuro: 156_000_000 },
    byYear: [
      { year: 2015, paid: { loans: 300_000_000 }, authorized: {} },
      { year: 2021, paid: { equity: 400_000_000 }, authorized: {} },
      { year: 2026, paid: {}, authorized: { workers: 19_000_000 } },
      { year: 2027, paid: {}, authorized: { workers: 30_000_000 } },
    ],
    items: [
      row("a", "paid", "loans", 2015, 300_000_000),
      row("b", "paid", "equity", 2021, 400_000_000),
      row("r", "repaid", "loans", 2017, 216_000_000),
      row("c", "authorized", "workers", 2026, 19_000_000),
      row("d", "authorized", "workers", 2027, 30_000_000),
      row("t", "territory", "territory", null, 45_000_000),
      row("f", "otherPublic", "settlement", 2015, 156_000_000),
      row("v", "riva", "riva", 2025, 250_000_000),
    ],
    reconciliation: {
      claimLabel: "Ricostruzione", claimEuro: 1_000_000_000, baseEuro: 700_000_000,
      steps: [{ id: "x", label: "Prestito citato", euro: 300_000_000 }],
      wideClaimEuro: 2_000_000_000, wideRebuiltEuro: 1_950_000_000, wideNote: "Stime",
      wideSteps: [{ id: "cig", label: "Stima", euro: 950_000_000, why: "È una stima" }],
    },
    excluded: [{ id: "x", label: "Escluso", euro: null, reason: "Perché" }],
    sources: [{ id: "s", label: "Fonte", owner: "Camera", url: "https://www.camera.it/x.pdf", license: "Citazione" }],
    upstream: { label: "ilva-timeline", url: "https://github.com/LeandroLP23/ilva-timeline" },
  };
}

test("accepts a coherent snapshot and groups items by level", () => {
  const parsed = assertExIlvaSnapshot(snapshot());
  assert.equal(levelItems(parsed, "paid").length, 2);
  assert.equal(CATEGORY_LABELS.equity, "Capitale e finanziamenti di Invitalia");
});

test("each total is the sum of its own level only", () => {
  const paid = snapshot();
  paid.totals.paidEuro = 950_000_000; // paid + Riva: the mistake the issue warns about
  assert.throws(() => assertExIlvaSnapshot(paid), /versati/u);
  const through = snapshot();
  through.totals.authorizedThroughEuro = 49_000_000;
  assert.throws(() => assertExIlvaSnapshot(through), /stanziati/u);
});

test("the year series matches the items, year by year", () => {
  const year = snapshot();
  year.byYear[0].paid.loans = 299_000_000;
  assert.throws(() => assertExIlvaSnapshot(year), /anno 2015/u);
});

test("every item cites a declared https source and a quote", () => {
  const source = snapshot();
  source.items[0].sourceId = "missing";
  assert.throws(() => assertExIlvaSnapshot(source), /fonte/u);
  const quote = snapshot();
  quote.items[1].quote = "";
  assert.throws(() => assertExIlvaSnapshot(quote), /quote/u);
  const url = snapshot();
  url.sources[0].url = "http://www.camera.it/x.pdf";
  assert.throws(() => assertExIlvaSnapshot(url), /https/u);
});

test("unknown levels or categories and paid rows without a year are refused", () => {
  const level = snapshot();
  level.items[0].level = "estimate";
  assert.throws(() => assertExIlvaSnapshot(level), /livello/u);
  const category = snapshot();
  category.items[0].category = "gdp";
  assert.throws(() => assertExIlvaSnapshot(category), /categoria/u);
  const year = snapshot();
  year.items[0].year = null;
  assert.throws(() => assertExIlvaSnapshot(year), /anno/u);
});

test("a published total is rebuilt from our paid total and named differences", () => {
  const base = snapshot();
  base.reconciliation.baseEuro = 950_000_000; // paid plus Riva money
  assert.throws(() => assertExIlvaSnapshot(base), /riconciliazione/u);
  const steps = snapshot();
  steps.reconciliation.steps[0].euro = 200_000_000;
  assert.throws(() => assertExIlvaSnapshot(steps), /riconciliazione/u);
  const wide = snapshot();
  wide.reconciliation.wideSteps[0].euro = 100_000_000;
  assert.throws(() => assertExIlvaSnapshot(wide), /stima ampia/u);
  const why = snapshot();
  why.reconciliation.wideSteps[0].why = "";
  assert.throws(() => assertExIlvaSnapshot(why), /why/u);
});
