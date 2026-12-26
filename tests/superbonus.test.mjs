import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertSuperbonusSnapshot, regionRows, typeRows, nationalChange, latest, monthlySeries, fraudShares } = await import("../src/lib/superbonus.ts");

const SHA = "b".repeat(64);
const type = (buildings, cents) => ({ buildings, investmentCents: cents, admittedCents: cents, concludedCents: cents });

function area(name, scale, population) {
  return {
    name,
    buildings: 10 * scale,
    investmentCents: 1000 * scale,
    admittedCents: 1000 * scale,
    concludedCents: 1000 * scale,
    deductionsCents: 1100 * scale,
    types: { condomini: type(2 * scale, 700 * scale), unifamiliari: type(5 * scale, 200 * scale), indipendenti: type(3 * scale, 100 * scale), a9: type(0, 0) },
    ...(population ? { population } : {}),
  };
}

function report(date, scale) {
  return { date, national: area("Dato Nazionale", 3 * scale), regions: [area("Abruzzo", scale, 100), area("Basilicata", 2 * scale, 400)] };
}

function point(r) {
  const totals = ({ buildings, investmentCents, admittedCents, concludedCents, deductionsCents }) => ({ buildings, investmentCents, admittedCents, concludedCents, deductionsCents });
  return { date: r.date, national: totals(r.national), regions: Object.fromEntries(r.regions.map((g) => [g.name, { deductionsCents: g.deductionsCents, buildings: g.buildings }])) };
}

const BN = 100_000_000_000;
function frauds() {
  const doc = (date) => ({ date, label: "Agenzia delle Entrate", url: "https://www.agenziaentrate.gov.it/portale/documents/x.pdf", sha256: SHA, bytes: 1 });
  return {
    irregular: {
      ...doc("2023-03-02"),
      totalCents: 9 * BN,
      seizedCents: 3.7 * BN,
      suspendedCents: 2.1 * BN,
      investigatingCents: 3.2 * BN,
      shares: [
        { kind: "facciate", label: "Bonus facciate", pct: 58 },
        { kind: "ecobonus", label: "Ecobonus ordinario", pct: 23 },
        { kind: "sismabonus", label: "Sismabonus ordinario", pct: 8 },
        { kind: "superbonus", label: "Superbonus", pct: 5 },
        { kind: "locazioni", label: "Bonus locazioni", pct: 5 },
        { kind: "ristrutturazione", label: "Ristrutturazione", pct: 1 },
      ],
    },
    blocked: { ...doc("2025-10-29"), fromYear: 2021, toYear: 2025, communicationsMillions: 9, atLeastCents: 7.8 * BN },
  };
}

function snapshot() {
  return {
    schemaVersion: 1,
    datasetId: "superbonus",
    version: "2026.1",
    observedAt: "2026-12-18",
    reports: [report("2025-12-31", 1), report("2026-10-31", 2)],
    series: [point(report("2025-12-31", 1)), point(report("2026-05-31", 1)), point(report("2026-10-31", 2))],
    frauds: frauds(),
    population: { label: "ISTAT", referenceDate: "2023-12-31", url: "https://www.istat.it/x.pdf", sha256: SHA, total: 500 },
    sources: {
      page: "https://www.efficienzaenergetica.enea.it/detrazioni-fiscali/superbonus.html",
      owner: "ENEA",
      reports: [
        { date: "2025-12-31", label: "31 dicembre 2025", url: "https://www.efficienzaenergetica.enea.it/images/a.pdf", sha256: SHA, bytes: 1 },
        { date: "2026-05-31", label: "31 maggio 2026", url: "https://www.efficienzaenergetica.enea.it/images/m.pdf", sha256: SHA, bytes: 1 },
        { date: "2026-10-31", label: "31 ottobre 2026", url: "https://www.efficienzaenergetica.enea.it/images/b.pdf", sha256: SHA, bytes: 1 },
      ],
    },
  };
}

test("a coherent snapshot is accepted and regions are ranked by deductions per resident", () => {
  const data = assertSuperbonusSnapshot(snapshot());
  assert.equal(latest(data).date, "2026-10-31");
  const rows = regionRows(data);
  // Abruzzo: 2200 cents over 100 residents = 0.22 euro; Basilicata: 4400 cents over 400 = 0.11 euro.
  assert.deepEqual(rows.map((row) => row.name), ["Abruzzo", "Basilicata"]);
  assert.equal(rows[0].deductionsPerResidentEur, 0.22);
  assert.equal(rows[0].widthPct, 100);
  assert.equal(rows[1].widthPct, 50);
  assert.equal(rows[0].deductionsChangeCents, 1100);
});

test("building types carry their share of buildings and of investment", () => {
  const rows = typeRows(assertSuperbonusSnapshot(snapshot()));
  const condomini = rows.find((row) => row.kind === "condomini");
  assert.equal(condomini.buildingsPct, 20);
  assert.equal(condomini.investmentPct, 70);
  assert.equal(condomini.averageEur, 3.5);
  assert.equal(rows.find((row) => row.kind === "a9").averageEur, null);
});

test("the national change compares the last report with the first", () => {
  const change = nationalChange(assertSuperbonusSnapshot(snapshot()));
  assert.equal(change.from, "2025-12-31");
  assert.equal(change.to, "2026-10-31");
  assert.equal(change.deductionsCents, 3300);
  assert.equal(change.buildings, 30);
});

test("types that do not add up to their area are refused", () => {
  const data = snapshot();
  data.reports[1].regions[0].types.unifamiliari.buildings += 1;
  assert.throws(() => assertSuperbonusSnapshot(data), /tipi di edificio/);
});

test("regions that do not add up to the national page are refused", () => {
  const data = snapshot();
  data.reports[0].regions[1].deductionsCents += 1;
  assert.throws(() => assertSuperbonusSnapshot(data), /somma delle regioni/);
});

test("a region without population or a population total that differs is refused", () => {
  const missing = snapshot();
  delete missing.reports[1].regions[0].population;
  assert.throws(() => assertSuperbonusSnapshot(missing), /popolazione/);
  const total = snapshot();
  total.population.total = 501;
  assert.throws(() => assertSuperbonusSnapshot(total), /popolazione/);
});

test("reports must come from ENEA with a SHA-256 and match the sources", () => {
  const foreign = snapshot();
  foreign.sources.reports[0].url = "https://example.com/a.pdf";
  assert.throws(() => assertSuperbonusSnapshot(foreign), /fonti/);
  const order = snapshot();
  order.reports.reverse();
  assert.throws(() => assertSuperbonusSnapshot(order), /fonti/);
});

test("concluded works above the admitted investment are refused", () => {
  const data = snapshot();
  data.reports[1].national.concludedCents = data.reports[1].national.admittedCents + 1;
  assert.throws(() => assertSuperbonusSnapshot(data));
});

test("the monthly series runs from the first report to the latest and matches them", () => {
  const data = assertSuperbonusSnapshot(snapshot());
  const series = monthlySeries(data);
  assert.deepEqual(series.map((p) => p.date), ["2025-12-31", "2026-05-31", "2026-10-31"]);
  assert.equal(series[2].deductionsCents, 6600);
});

test("a series whose regions do not add up, or that disagrees with a full report, is refused", () => {
  const sum = snapshot();
  sum.series[1].regions.Abruzzo.deductionsCents += 1;
  assert.throws(() => assertSuperbonusSnapshot(sum), /serie/);
  const ends = snapshot();
  ends.series[2].national.deductionsCents += 1;
  ends.series[2].regions.Abruzzo.deductionsCents += 1;
  assert.throws(() => assertSuperbonusSnapshot(ends), /serie/);
  const order = snapshot();
  order.series.reverse();
  assert.throws(() => assertSuperbonusSnapshot(order), /serie/);
});

test("fraud shares come from the Agenzia delle Entrate, add up to 100 and keep the published order", () => {
  const rows = fraudShares(assertSuperbonusSnapshot(snapshot()));
  assert.deepEqual(rows.map((row) => row.kind), ["facciate", "ecobonus", "sismabonus", "superbonus", "locazioni", "ristrutturazione"]);
  assert.equal(rows[0].widthPct, 100);
  assert.equal(rows.find((row) => row.kind === "superbonus").pct, 5);
});

test("fraud figures that do not add up or come from elsewhere are refused", () => {
  const total = snapshot();
  total.frauds.irregular.totalCents += 1;
  assert.throws(() => assertSuperbonusSnapshot(total), /frodi/);
  const shares = snapshot();
  shares.frauds.irregular.shares[3].pct = 6;
  assert.throws(() => assertSuperbonusSnapshot(shares), /frodi/);
  const foreign = snapshot();
  foreign.frauds.blocked.url = "https://example.com/x.pdf";
  assert.throws(() => assertSuperbonusSnapshot(foreign), /frodi/);
  const missing = snapshot();
  delete missing.frauds;
  assert.throws(() => assertSuperbonusSnapshot(missing), /frodi/);
});

test("series regions are accepted in any key order, as returned by the database", () => {
  // jsonb does not keep object key order: the production payload came back with
  // regions reordered and was refused. Only the set of regions matters.
  const reordered = snapshot();
  for (const point of reordered.series) point.regions = Object.fromEntries(Object.entries(point.regions).reverse());
  assert.doesNotThrow(() => assertSuperbonusSnapshot(reordered));
  const missing = snapshot();
  delete missing.series[1].regions.Abruzzo;
  assert.throws(() => assertSuperbonusSnapshot(missing), /serie/);
  const extra = snapshot();
  extra.series[1].regions.Atlantide = { deductionsCents: 0, buildings: 0 };
  assert.throws(() => assertSuperbonusSnapshot(extra), /serie/);
});
