import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  validateRgsTerritorialSnapshot,
} = await import("../src/lib/rgs-territorial-contract.ts");
const {
  formatRgsTerritorialValue,
  getRgsTerritorialSourceHealth,
  queryRgsTerritorial,
  rgsTerritorialSnapshot,
  RgsTerritorialQueryError,
} = await import("../src/lib/rgs-territorial-snapshot.ts");

const page = fs.readFileSync(
  new URL("../src/app/spese/territoriale/page.tsx", import.meta.url),
  "utf8",
);
const {
  macroAreasPerInhabitant,
  nationalAmount,
  nationalDebtInterestCents,
  nationalMissions,
  readableLabel,
  readableTerritory,
  regionsPerInhabitant,
} = await import("../src/lib/rgs-territorial-summary.ts");

test("RGS territorial snapshot locks 20,268 measurements and its official source", () => {
  assert.equal(rgsTerritorialSnapshot.rows.length, 5_067);
  assert.equal(rgsTerritorialSnapshot.coverage.dimensionRows, 5_067);
  assert.equal(rgsTerritorialSnapshot.coverage.sourceRows, 20_268);
  assert.equal(rgsTerritorialSnapshot.dimensions.measures.length, 4);
  assert.deepEqual(
    rgsTerritorialSnapshot.coverage.byMeasure.map((measure) => measure.sourceRows),
    [5_067, 5_067, 5_067, 5_067],
  );
  assert.equal(rgsTerritorialSnapshot.coverage.zeroValues, 3_880);

  const health = getRgsTerritorialSourceHealth();
  assert.deepEqual(health.artifact, {
    schemaVersion: 1,
    bytes: 405_199,
    sha256: "e9599e06e61ed09658ba7136dd6fb1fc9f8b13f2e1998fd84b3c8b384433a01e",
  });
  assert.equal(health.source.recordId, "SRS_SPE_BIL_SPESR_001");
  assert.equal(health.source.sourceBytes, 3_933_609);
  assert.equal(
    health.source.sourceSha256,
    "bf37c613ea9d467a95618684b0cd69cf332e276792e67e6c985358173b01cf16",
  );
  assert.equal(health.source.licenseStatus, "not_declared");
});

test("territorial queries decode dimensions and never mix territory levels or measures", () => {
  const regions = queryRgsTerritorial({ level: "region", measure: "absolute", limit: 100 });
  assert.ok(regions.rows.length > 0);
  assert.ok(regions.rows.every((row) => row.level === "region"));
  assert.ok(regions.rows.every((row) => row.measureId === "absolute"));
  assert.ok(regions.rows.every((row) => !/^\d+$/.test(row.category)));
  assert.ok(regions.rows.every((row) => !/^\d+$/.test(row.mission)));
  assert.equal(Object.hasOwn(regions, "total"), false);

  const italy = queryRgsTerritorial({
    level: "national",
    territory: "ITALIA",
    measure: "gdp-share",
    limit: 100,
  });
  assert.ok(italy.rows.length > 0);
  assert.ok(italy.rows.every((row) => row.territory === "ITALIA"));
  assert.ok(italy.rows.every((row) => row.level === "national"));
  assert.ok(italy.rows.every((row) => row.measureId === "gdp-share"));

  assert.throws(
    () => queryRgsTerritorial({ level: "region", territory: "ITALIA" }),
    (error) => error instanceof RgsTerritorialQueryError && /non appartiene/.test(error.message),
  );
  assert.throws(
    () => queryRgsTerritorial({ measure: ["absolute", "gdp-share"] }),
    (error) => error instanceof RgsTerritorialQueryError && /una sola volta/.test(error.message),
  );
  assert.throws(
    () => queryRgsTerritorial({ limit: 101 }),
    (error) => error instanceof RgsTerritorialQueryError && /tra 1 e 100/.test(error.message),
  );
});

test("territorial values keep integer storage and exact scale without float", () => {
  assert.equal(formatRgsTerritorialValue(805_770, "absolute"), "8.057,70 mln €");
  assert.equal(formatRgsTerritorialValue(123, "gdp-share"), "1,23%");
  assert.equal(formatRgsTerritorialValue(0, "per-inhabitant"), "0,00 €");
  assert.equal(formatRgsTerritorialValue(83_080, "per-square-kilometre"), "830,80 €");

  const first = queryRgsTerritorial({ limit: 1 }).rows[0];
  assert.ok(Number.isSafeInteger(first.value));
  assert.equal(typeof first.formattedValue, "string");
});

test("national, macroarea and region reconciliations remain separate", () => {
  const reconciliation = rgsTerritorialSnapshot.reconciliation;
  assert.equal(reconciliation.nationalHundredthsMillionEur, 29_735_168);
  assert.equal(reconciliation.macroareasHundredthsMillionEur, 29_735_164);
  assert.equal(reconciliation.regionsHundredthsMillionEur, 29_735_159);
  assert.equal(reconciliation.macroareaDeltaHundredthsMillionEur, -4);
  assert.equal(reconciliation.regionDeltaHundredthsMillionEur, -9);
  assert.notEqual(
    reconciliation.nationalHundredthsMillionEur + reconciliation.macroareasHundredthsMillionEur,
    reconciliation.regionsHundredthsMillionEur,
  );
});

test("RGS territorial contract fails closed on dimensions, source, caveat and reconciliation drift", () => {
  const sourceDrift = structuredClone(rgsTerritorialSnapshot);
  sourceDrift.source.sourceSha256 = "0".repeat(64);
  assert.throws(() => validateRgsTerritorialSnapshot(sourceDrift));

  const dimensionDrift = structuredClone(rgsTerritorialSnapshot);
  dimensionDrift.rows[0].territory = 99;
  assert.throws(
    () => validateRgsTerritorialSnapshot(dimensionDrift),
    /indice territorio fuori dominio/,
  );

  const reconciliationDrift = structuredClone(rgsTerritorialSnapshot);
  reconciliationDrift.rows[0].values[0] += 1;
  assert.throws(
    () => validateRgsTerritorialSnapshot(reconciliationDrift),
    /non riconciliato|non riconciliate/,
  );

  const caveatDrift = structuredClone(rgsTerritorialSnapshot);
  caveatDrift.caveats[1] = "I livelli possono essere sommati.";
  assert.throws(() => validateRgsTerritorialSnapshot(caveatDrift));
});

test("the reading above the table adds up published rows and never mixes territory levels", () => {
  const absolute = 1_000_000;
  const reconciliation = rgsTerritorialSnapshot.reconciliation;
  assert.equal(nationalAmount().totalCents, reconciliation.nationalHundredthsMillionEur * absolute);
  const regions = regionsPerInhabitant();
  assert.equal(regions.length, 20);
  assert.equal(new Set(regions.map((region) => region.code)).size, 20);
  assert.equal(regions.reduce((sum, region) => sum + region.totalCents, 0), reconciliation.regionsHundredthsMillionEur * absolute);
  assert.ok(regions.every((region, index) => index === 0 || regions[index - 1].perInhabitantCents >= region.perInhabitantCents));
  assert.equal(macroAreasPerInhabitant().reduce((sum, area) => sum + area.totalCents, 0), reconciliation.macroareasHundredthsMillionEur * absolute);
  const missions = nationalMissions();
  assert.equal(missions.length, rgsTerritorialSnapshot.dimensions.missions.length);
  assert.equal(missions.reduce((sum, mission) => sum + mission.totalCents, 0), nationalAmount().totalCents);
  assert.equal(nationalDebtInterestCents(), 805_770 * absolute);
});

test("source labels lose codes and capitals but keep names and accents", () => {
  assert.equal(readableLabel("TITOLO II - SPESE IN CONTO CAPITALE"), "Spese in conto capitale");
  assert.equal(readableLabel("31-ACQUISIZIONI DI ATTIVITA' FINANZIARIE"), "Acquisizioni di attività finanziarie");
  assert.equal(readableLabel("004-L'Italia in Europa e nel mondo"), "L'Italia in Europa e nel mondo");
  assert.equal(readableTerritory("VALLE D'AOSTA/VALLÉE D'AOSTE"), "Valle d'Aosta");
  assert.equal(readableTerritory("NORD-OVEST"), "Nord-ovest");
});

test("RGS territorial page awaits GET filters and exposes non-additivity and denominators", () => {
  assert.match(page, /const params = await searchParams/);
  for (const name of ["livello", "territorio", "misura", "limit"]) assert.match(page, new RegExp(`name="${name}"`));
  assert.match(page, /tre modi di leggere gli stessi soldi e non vanno sommati/);
  assert.match(page, /non indica la popolazione e il PIL che ha usato/);
  assert.match(page, /escludere gli interessi sul debito/);
  for (const link of ["landingUrl", "csvUrl", "schemaUrl"]) assert.match(page, new RegExp(`source\\.${link}`));
});
