import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertStateSpendingSnapshotArtifact, stateSnapshotViewKey } = await import(
  "../src/lib/data/state-spending-snapshot-artifact.ts"
);

const host = "https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3";
const packageId = "12345678-1234-4abc-8def-1234567890ab";

function dataset(dimension, productCode) {
  return {
    dimension,
    productCode,
    packageId,
    name: "fixture",
    title: "2025 - Pagamenti Bilancio dello Stato per Missione Consuntivo",
    notes: "",
    referenceYear: 2025,
    metadataModified: "2026-07-20T00:00:00.000000",
    csvUrl: `${host}/datastore/dump/${packageId}.csv?download=1`,
    apiUrl: `${host}/action/package_show?id=${packageId}`,
    releaseKind: "consuntivo",
    referenceMonth: null,
  };
}

function view() {
  return {
    period: { year: 2025, month: null, monthName: "", label: "Consuntivo 2025", releaseKind: "consuntivo" },
    totalPaid: 300.5,
    counts: { missions: 2, administrations: 1, economicCategories: 0 },
    missions: [
      { code: "001", label: "Missione A", value: 200.25 },
      { code: "002", label: "Missione B", value: 100.25 },
    ],
    administrations: [{ code: "020", label: "MEF", value: 300.5, identity: null }],
    economicCategories: [],
    paymentMethods: [{ code: null, label: "Ordinativi", value: 300.5 }],
    availability: { missions: "available", administrations: "available", economicCategories: "unavailable" },
    warnings: [],
    consistency: {
      missionTotal: 300.5,
      administrationTotal: 300.5,
      economicTotal: null,
      administrationDifferencePct: 0,
      economicDifferencePct: null,
    },
    sources: {
      mission: dataset("mission", "PBS_SPE_RND_MISS_001"),
      missionAdministration: dataset("missionAdministration", "PBS_SPE_RND_MISAM_001"),
      administrationEconomic: null,
    },
    observedAt: "2026-12-03T10:00:00.000Z",
  };
}

function artifact(overrides = {}) {
  return {
    schemaVersion: 1,
    acquiredAt: "2026-12-03T10:05:00.000Z",
    source: { owner: "Ragioneria Generale dello Stato", platform: "OpenBDAP", host: "bdap-opendata.rgs.mef.gov.it" },
    views: { [stateSnapshotViewKey({ year: 2025 })]: view() },
    sourceFiles: [{ url: `${host}/datastore/dump/${packageId}.csv?download=1`, sha256: "a".repeat(64), bytes: 10 }],
    ...overrides,
  };
}

test("a reconciled OpenBDAP state payments snapshot is accepted", () => {
  const parsed = assertStateSpendingSnapshotArtifact(artifact());
  assert.equal(parsed.views["anno:2025"].totalPaid, 300.5);
  assert.equal(stateSnapshotViewKey({}), "ultimo");
});

test("state payments snapshot rejects totals that do not reconcile", () => {
  const broken = view();
  broken.missions[0].value += 1;
  assert.throws(() => assertStateSpendingSnapshotArtifact(artifact({ views: { "anno:2025": broken } })), /riconcil/u);
});

test("state payments snapshot rejects sources outside OpenBDAP", () => {
  const foreign = view();
  foreign.sources.mission.csvUrl = "https://example.com/file.csv";
  assert.throws(() => assertStateSpendingSnapshotArtifact(artifact({ views: { "anno:2025": foreign } })), /fonte/u);
});

test("state payments snapshot rejects a view stored under the wrong period key", () => {
  assert.throws(() => assertStateSpendingSnapshotArtifact(artifact({ views: { "anno:2024": view() } })), /periodo/u);
});

test("state payments snapshot rejects observations after the acquisition or missing hashes", () => {
  assert.throws(() => assertStateSpendingSnapshotArtifact(artifact({ acquiredAt: "2026-12-01T00:00:00.000Z" })), /data/u);
  assert.throws(() => assertStateSpendingSnapshotArtifact(artifact({ sourceFiles: [] })), /file/u);
  assert.throws(() => assertStateSpendingSnapshotArtifact(artifact({ views: {} })), /vist/u);
});
