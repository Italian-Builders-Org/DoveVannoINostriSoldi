import assert from "node:assert/strict";
import "./helpers/register-ts-alias.mjs";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import test from "node:test";

const ARTIFACT_RELATIVE = "src/data/generated/anac-entity-procurement-page";
const SHARD_RELATIVE = `${ARTIFACT_RELATIVE}/entities`;
const loader = await import("../src/lib/data/anac-entity-procurement-page.ts");

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function fixtureRecord() {
  return {
    schemaVersion: 1,
    codiceIpa: "ENTE1",
    codiceFiscaleEnte: "12345678903",
    summary: {
      procedureCount: 1,
      awardCount: 5,
      awardValue: "1.201",
      positiveAwardCount: 2,
      awardeeCount: 2,
      awardsWithStableAwardees: 2,
      awardsWithoutStableAwardees: 3,
      singleOperatorAwards: 1,
      multipartOrAmbiguousAwards: 2,
      attributedAwardValue: "1.2",
      unattributedAwardValue: "0.001",
    },
    operators: [
      { ref: "op-000001", name: "Operatore Uno", nameVariants: 0, awardCount: 2, attributedAwardCount: 1, attributedValue: "1.2", rankByCount: 1, rankByValue: 1 },
      { ref: "op-000002", name: "Operatore Due", nameVariants: 0, awardCount: 1, attributedAwardCount: 0, attributedValue: "0", rankByCount: 2, rankByValue: null },
    ],
    procedures: [{ cig: "CIG0000001", publishedAt: null }],
    awards: [
      { cig: "CIG0000001", awardId: "1", awardedAt: "2025-01-03", amount: "1.2", amountStatus: "positive-exact-cent", operatorRefs: ["op-000001"], attribution: "single-operator" },
      { cig: "CIG0000001", awardId: "2", awardedAt: "2025-01-04", amount: "0.001", amountStatus: "positive-subcent", operatorRefs: ["op-000001", "op-000002"], attribution: "multipart" },
      { cig: "CIG0000001", awardId: "3", awardedAt: null, amount: "0", amountStatus: "zero", operatorRefs: [], attribution: "no-awardee" },
      { cig: "CIG0000001", awardId: "4", awardedAt: null, amount: "-1", amountStatus: "negative", operatorRefs: [], attribution: "ambiguous" },
      { cig: "CIG0000001", awardId: "5", awardedAt: null, amount: null, amountStatus: "conflicting", operatorRefs: [], attribution: "no-awardee" },
    ],
  };
}

function fixtureMeta(prefix, shardBytes, shardSha256) {
  const sourceSpec = JSON.parse(readFileSync(resolve("scripts/etl/specs/anac-entity-procurement-page.source.json"), "utf8"));
  const parentSpec = JSON.parse(readFileSync(resolve("scripts/etl/specs/anac-entity-procurement.source.json"), "utf8"));
  const sourceSpecBytes = readFileSync(resolve("scripts/etl/specs/anac-entity-procurement-page.source.json"));
  const parentSpecBytes = readFileSync(resolve("scripts/etl/specs/anac-entity-procurement.source.json"));
  const sourceHash = digest(sourceSpecBytes);
  const parentHash = digest(parentSpecBytes);
  const awardsSpecBytes = readFileSync(resolve("scripts/etl/specs/anac-awardees.source.json"));
  const awardsSpec = JSON.parse(awardsSpecBytes.toString("utf8"));
  const parentInput = (key) => ({
    ...awardsSpec.inputs[key],
    assetObservedAt: null,
    parentSpecPath: "scripts/etl/specs/anac-awardees.source.json",
    parentSpecSha256: digest(awardsSpecBytes),
    parentInputKey: key,
    license: parentSpec.inputs[key].license,
  });
  return {
    schemaVersion: 1,
    dataset: "anac-entity-procurement-page",
    distributionKind: "sharded-public-profile",
    observedAt: sourceSpec.observedAt,
    generatedAt: "2026-08-31T15:00:00Z",
    scope: sourceSpec.scope,
    contract: sourceSpec.contract,
    privacy: sourceSpec.privacy,
    provenance: {
      sourceSpec: { path: "scripts/etl/specs/anac-entity-procurement-page.source.json", sha256: sourceHash },
      parentSourceSpec: { path: "scripts/etl/specs/anac-entity-procurement.source.json", sha256: parentHash },
      anacCatalogObservedAt: parentSpec.catalogObservedAt ?? null,
      anacCatalogMetadataModifiedAt: parentSpec.catalogMetadataModifiedAt ?? null,
      anacAssetObservedAt: {
        cig: parentSpec.inputs.cig.map((entry) => entry.assetObservedAt),
        stations: parentSpec.inputs.stations.assetObservedAt,
      },
      ipa: sourceSpec.ipa,
      awards: parentInput("awards"),
      awardees: parentInput("awardees"),
    },
    coverage: {
      ipaRows: 1,
      ipaRowsWithUniqueValidTaxCode: 1,
      ipaAmbiguousTaxCodes: 0,
      ipaCodes: 1,
      ipaRowsWithMissingOrInvalidTaxCode: 0,
      resolvedAnacEntityTaxCodes: 1,
      linkedEntityProfiles: 1,
      resolvedAnacEntityTaxCodesWithoutIpa: 0,
      awardeeRows: {
        rawRows: 3,
        ineligibleKeyRows: 0,
        knownKeyRows: 3,
        eligibleKeyRows: 3,
        outOfCohortRows: 0,
        resolvedRows: 3,
        unresolvedRows: 0,
      },
    },
    totals: { entities: 1, procedures: 1, awards: 5, operators: 2, awardeeRelations: 3, positiveAwards: 2, awardValue: "1.201", attributedAwardValue: "1.2", unattributedAwardValue: "0.001" },
    shards: Array.from({ length: 256 }, (_, index) => {
      const id = index.toString(16).padStart(2, "0");
      return { id, path: `${SHARD_RELATIVE}/${id}.jsonl.gz`, bytes: id === prefix ? shardBytes : 20, sha256: id === prefix ? shardSha256 : "d".repeat(64), entities: id === prefix ? 1 : 0 };
    }),
    sourceSpecSha256: sourceHash,
    limitations: [
      "CIG, aggiudicazioni, aggiudicatari, stazioni e IPA sono snapshot cross-temporali",
      "la copertura nazionale corrente non e dichiarata",
      "il valore e importo di aggiudicazione dichiarato, non pagamento",
      "gli award multi-operatore o con identita irrisolte restano nel totale ente ma non nel ranking per valore",
      "ranking e drill-down sono descrittivi e non indicano illeciti",
    ],
  };
}

function makeFixture() {
  const projectRoot = mkdtempSync(join(tmpdir(), "anac-page-test-"));
  const artifactRoot = join(projectRoot, ARTIFACT_RELATIVE);
  const entitiesRoot = join(projectRoot, SHARD_RELATIVE);
  mkdirSync(entitiesRoot, { recursive: true });
  const record = fixtureRecord();
  const prefix = digest(record.codiceIpa).slice(0, 2);
  const compressed = gzipSync(Buffer.from(JSON.stringify(record) + "\n"));
  for (let index = 0; index < 256; index += 1) {
    const id = index.toString(16).padStart(2, "0");
    const path = join(entitiesRoot, `${id}.jsonl.gz`);
    writeFileSync(path, gzipSync(Buffer.alloc(0)));
  }
  writeFileSync(join(entitiesRoot, `${prefix}.jsonl.gz`), compressed);
  writeFileSync(join(artifactRoot, "meta.json"), JSON.stringify(fixtureMeta(prefix, compressed.length, digest(compressed))) + "\n");
  return { projectRoot, record, prefix };
}

function cleanup(fixture) {
  rmSync(fixture.projectRoot, { recursive: true, force: true });
}

test("procurement subsets preserve decimal order and exact sums beyond Number precision", () => {
  const values = ["0.001", "1", "1.01", "9.1", "10", "9999999999999999.000001", "9999999999999999.000002"];
  const procedures = values.map((_, index) => ({ cig: `CIG${String(index).padStart(7, "0")}`, publishedAt: null }));
  const operators = values.map((_, index) => ({ ref: `op-${String(index).padStart(6, "0")}`, name: String(index), nameVariants: 0 }));
  const awards = values.map((amount, index) => ({
    cig: procedures[index].cig, awardId: "1", awardedAt: null, amount,
    amountStatus: (amount.split(".")[1]?.length ?? 0) > 2 ? "positive-subcent" : "positive-exact-cent",
    operatorRefs: [operators[index].ref], attribution: "single-operator",
  }));
  const profile = { codiceIpa: "ENTE1", operators, procedures, awards, meta: {} };
  const subset = loader.selectAnacEntityProcurementCigs(profile, new Set(procedures.map((row) => row.cig)));
  assert.equal(subset.summary.awardValue, "20000000000000019.111003");
  assert.deepEqual(subset.operators.map((row) => row.rankByValue), [7, 6, 5, 4, 3, 2, 1]);
  assert.equal(subset.summary.unattributedAwardValue, "0");
  const empty = loader.selectAnacEntityProcurementCigs(profile, new Set());
  assert.equal(empty.summary.awardValue, "0");
});

test("record validation rejects noncanonical amounts and negative zero", () => {
  const record = fixtureRecord();
  const prefix = digest(record.codiceIpa).slice(0, 2);
  for (const amount of ["00", "01", "1.20", "0.000", "-0", "-0.00"]) {
    const invalid = structuredClone(record);
    invalid.awards[0].amount = amount;
    assert.throws(() => loader.assertAnacEntityProcurementPageRecord(invalid, prefix), /decimale.+non (canonico|valido)/);
  }
});

test("fixture loader accepts four-way attribution, nullable dates and exact subcent sums", async () => {
  const fixture = makeFixture();
  try {
    const result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(result.status, "available");
    if (result.status === "available") {
      assert.equal(result.profile.summary.awardValue, "1.201");
      assert.equal(result.profile.procedures[0].publishedAt, null);
      assert.equal("codiceFiscaleEnte" in result.profile, false);
    }
  } finally {
    cleanup(fixture);
  }
});

test("pagination clamps an out-of-range query to the last available page", () => {
  assert.equal(loader.clampEntityProcurementPage("10000", 51, 25), 3);
  assert.equal(loader.clampEntityProcurementPage("10000", 1, 50), 1);
  assert.equal(loader.clampEntityProcurementPage("not-a-page", 0, 25), 1);
});

test("malformed entity route escapes fail closed before IPA lookup", () => {
  assert.equal(loader.decodeEntityProcurementRouteCode(" ENTE1 "), "ENTE1");
  assert.equal(loader.decodeEntityProcurementRouteCode("%E0%A4%A"), null);
  assert.equal(loader.decodeEntityProcurementRouteCode("   "), null);
});

test("attribution caveat counts no-awardee when multipart count is zero", () => {
  assert.deepEqual(
    loader.countAnacAwardAttributions([{ attribution: "no-awardee" }]),
    { singleOperator: 0, multipart: 0, ambiguous: 0, noAwardee: 1, notAttributed: 1 },
  );
});

test("loader can skip the live fiscal-code check when IPA is unreachable", async () => {
  const fixture = makeFixture();
  try {
    const skipped = await loader.loadAnacEntityProcurementPage({
      codiceIpa: fixture.record.codiceIpa,
      currentEntityCf: null,
      rootDirectory: fixture.projectRoot,
      verifyLiveFiscalCode: false,
    });
    assert.equal(skipped.status, "available");
    const enforced = await loader.loadAnacEntityProcurementPage({
      codiceIpa: fixture.record.codiceIpa,
      currentEntityCf: null,
      rootDirectory: fixture.projectRoot,
    });
    assert.equal(enforced.status, "identity_drift");
  } finally {
    cleanup(fixture);
  }
});

test("concentration withholds below 30 observations and never invents a zero HHI", () => {
  const withheld = loader.deriveAnacEntityProcurementConcentration({
    summary: {
      procedureCount: 1,
      awardCount: 5,
      awardValue: "1.201",
      positiveAwardCount: 2,
      awardeeCount: 2,
      awardsWithStableAwardees: 2,
      awardsWithoutStableAwardees: 3,
      singleOperatorAwards: 1,
      multipartOrAmbiguousAwards: 2,
      attributedAwardValue: "1.2",
      unattributedAwardValue: "0.001",
    },
    operators: [
      { ref: "op-000001", name: "Operatore Uno", nameVariants: 0, awardCount: 2, attributedAwardCount: 1, attributedValue: "1.2", rankByCount: 1, rankByValue: 1 },
      { ref: "op-000002", name: "Operatore Due", nameVariants: 0, awardCount: 1, attributedAwardCount: 0, attributedValue: "0", rankByCount: 2, rankByValue: null },
    ],
  });
  assert.equal(withheld.count.status, "withheld");
  assert.equal(withheld.value.status, "withheld");
  if (withheld.count.status === "withheld") {
    assert.equal(withheld.count.reason, "below-minimum-observations");
    assert.equal(withheld.count.observationCount, 5);
  }
  if (withheld.value.status === "withheld") {
    assert.equal(withheld.value.reason, "below-minimum-observations");
    assert.equal(withheld.value.observationCount, 1);
  }
});

test("concentration publishes exact Top 1, Top 10 and HHI on 30 equal operators", () => {
  const operators = Array.from({ length: 30 }, (_, index) => {
    const rank = index + 1;
    const ref = `op-${String(rank).padStart(6, "0")}`;
    return {
      ref,
      name: `Operatore ${String(rank).padStart(2, "0")}`,
      nameVariants: 0,
      awardCount: 1,
      attributedAwardCount: 1,
      attributedValue: "1",
      rankByCount: rank,
      rankByValue: rank,
    };
  });
  const published = loader.deriveAnacEntityProcurementConcentration({
    summary: {
      procedureCount: 30,
      awardCount: 30,
      awardValue: "30",
      positiveAwardCount: 30,
      awardeeCount: 30,
      awardsWithStableAwardees: 30,
      awardsWithoutStableAwardees: 0,
      singleOperatorAwards: 30,
      multipartOrAmbiguousAwards: 0,
      attributedAwardValue: "30",
      unattributedAwardValue: "0",
    },
    operators,
  });
  assert.equal(published.count.status, "published");
  assert.equal(published.value.status, "published");
  if (published.count.status === "published" && published.value.status === "published") {
    assert.deepEqual(published.count.top1Share, { numerator: "1", denominator: "30" });
    assert.deepEqual(published.count.top10Share, { numerator: "1", denominator: "3" });
    assert.deepEqual(published.count.hhi10000, { numerator: "1000", denominator: "3" });
    assert.equal(published.count.includedTop, 10);
    assert.equal(published.count.top1Ref, "op-000001");
    assert.deepEqual(published.value.top1Share, { numerator: "1", denominator: "30" });
    assert.deepEqual(published.value.hhi10000, { numerator: "1000", denominator: "3" });
    assert.equal(loader.formatAnacConcentrationPercent(published.count.top10Share), "33,33…%");
    assert.equal(loader.formatAnacConcentrationHhi(published.count.hhi10000), "333,33…");
    assert.equal(loader.formatAnacConcentrationPercent(published.count.top1Share), "3,33…%");
    assert.equal(loader.formatAnacConcentrationFraction(published.count.top10Share), "1/3");
    assert.equal(loader.anacConcentrationRatioIsExact(published.count.top10Share, true), false);
    assert.equal(loader.anacConcentrationFractionIsReadable(published.count.top10Share), true);
  }
});

test("concentration of a single operator is an exact monopoly HHI of 10.000", () => {
  const published = loader.deriveAnacEntityProcurementConcentration({
    summary: {
      procedureCount: 30,
      awardCount: 30,
      awardValue: "30",
      positiveAwardCount: 30,
      awardeeCount: 1,
      awardsWithStableAwardees: 30,
      awardsWithoutStableAwardees: 0,
      singleOperatorAwards: 30,
      multipartOrAmbiguousAwards: 0,
      attributedAwardValue: "30",
      unattributedAwardValue: "0",
    },
    operators: [
      { ref: "op-000001", name: "Solo", nameVariants: 0, awardCount: 30, attributedAwardCount: 30, attributedValue: "30", rankByCount: 1, rankByValue: 1 },
    ],
  });
  assert.equal(published.count.status, "published");
  if (published.count.status === "published" && published.value.status === "published") {
    assert.deepEqual(published.count.top1Share, { numerator: "1", denominator: "1" });
    assert.deepEqual(published.count.top10Share, { numerator: "1", denominator: "1" });
    assert.equal(published.count.includedTop, 1);
    assert.deepEqual(published.count.hhi10000, { numerator: "10000", denominator: "1" });
    assert.equal(loader.formatAnacConcentrationPercent(published.count.top1Share), "100%");
    assert.equal(loader.formatAnacConcentrationHhi(published.count.hhi10000), "10.000");
    assert.deepEqual(published.value.hhi10000, published.count.hhi10000);
  }
});

test("loaded profile exposes withheld concentration without changing the shard schema", async () => {
  const fixture = makeFixture();
  try {
    const result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(result.status, "available");
    if (result.status === "available") {
      assert.equal(result.profile.concentration.count.status, "withheld");
      assert.equal("codiceFiscaleEnte" in result.profile, false);
      assert.equal("concentration" in fixture.record, false);
    }
  } finally {
    cleanup(fixture);
  }
});

test("descriptor reader handles partial reads without changing the published profile", async (t) => {
  const fixture = makeFixture();
  const originalRead = fs.readSync;
  let reads = 0;
  t.mock.method(fs, "readSync", (fd, buffer, offset, length, position) => {
    reads++;
    return originalRead(fd, buffer, offset, Math.min(length, 17), position);
  });
  syncBuiltinESMExports();
  try {
    const result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(result.status, "available");
    assert.deepEqual(result.profile.summary, fixture.record.summary);
    assert.ok(reads > 10);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    cleanup(fixture);
  }
});

test("descriptor reader fails closed on an early EOF", async (t) => {
  const fixture = makeFixture();
  t.mock.method(fs, "readSync", () => 0);
  syncBuiltinESMExports();
  try {
    const result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(result.status, "unavailable");
    assert.equal(result.reason, "artifact-invalid");
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    cleanup(fixture);
  }
});

test("descriptor reader rejects a file growing after the checked read", async (t) => {
  const fixture = makeFixture();
  const originalRead = fs.readSync;
  t.mock.method(fs, "readSync", (fd, buffer, offset, length, position) => {
    const count = originalRead(fd, buffer, offset, length, position);
    fs.appendFileSync(join(fixture.projectRoot, ARTIFACT_RELATIVE, "meta.json"), " ");
    return count;
  });
  syncBuiltinESMExports();
  try {
    const result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(result.status, "unavailable");
    assert.equal(result.reason, "artifact-invalid");
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    cleanup(fixture);
  }
});

test("loader fails closed on identity drift and shard tampering", async () => {
  const fixture = makeFixture();
  try {
    const drift = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: "12345678911", rootDirectory: fixture.projectRoot });
    assert.equal(drift.status, "identity_drift");
    writeFileSync(join(fixture.projectRoot, SHARD_RELATIVE, `${fixture.prefix}.jsonl.gz`), Buffer.from("tampered"));
    const tampered = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(tampered.status, "unavailable");
    assert.equal(tampered.reason, "artifact-invalid");
  } finally {
    cleanup(fixture);
  }
});

test("loader fails closed when metadata or shard path is not a regular file", async () => {
  const metadataFixture = makeFixture();
  try {
    const metaPath = join(metadataFixture.projectRoot, ARTIFACT_RELATIVE, "meta.json");
    rmSync(metaPath);
    mkdirSync(metaPath);
    const result = await loader.loadAnacEntityProcurementPage({
      codiceIpa: metadataFixture.record.codiceIpa,
      currentEntityCf: metadataFixture.record.codiceFiscaleEnte,
      rootDirectory: metadataFixture.projectRoot,
    });
    assert.equal(result.status, "unavailable");
    assert.equal(result.reason, "artifact-invalid");
  } finally {
    cleanup(metadataFixture);
  }

  const shardFixture = makeFixture();
  try {
    const shardPath = join(shardFixture.projectRoot, SHARD_RELATIVE, `${shardFixture.prefix}.jsonl.gz`);
    rmSync(shardPath);
    mkdirSync(shardPath);
    const result = await loader.loadAnacEntityProcurementPage({
      codiceIpa: shardFixture.record.codiceIpa,
      currentEntityCf: shardFixture.record.codiceFiscaleEnte,
      rootDirectory: shardFixture.projectRoot,
    });
    assert.equal(result.status, "unavailable");
    assert.equal(result.reason, "artifact-invalid");
  } finally {
    cleanup(shardFixture);
  }
});

test("record validator rejects nested private keys and arbitrary attribution", () => {
  const fixture = fixtureRecord();
  const prefix = digest(fixture.codiceIpa).slice(0, 2);
  const privateLeak = structuredClone(fixture);
  privateLeak.operators[0].codiceFiscale = "12345678901";
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(privateLeak, prefix), /chiavi inattese/);
  const arbitraryAttribution = structuredClone(fixture);
  arbitraryAttribution.awards[0].attribution = "not-attributed";
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(arbitraryAttribution, prefix), /attribution non valido/);
});

test("record validator rejects derived metric, amount, identity and key mutations", () => {
  const fixture = fixtureRecord();
  const prefix = digest(fixture.codiceIpa).slice(0, 2);

  const metricMutation = structuredClone(fixture);
  metricMutation.operators[0].awardCount += 1;
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(metricMutation, prefix), /metriche operatore/);

  const rankMutation = structuredClone(fixture);
  rankMutation.operators[0].rankByCount = 2;
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(rankMutation, prefix), /metriche operatore/);

  const summaryMutation = structuredClone(fixture);
  summaryMutation.summary.attributedAwardValue = "0";
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(summaryMutation, prefix), /somma importi|attribuzione valore/);

  const negativeZero = structuredClone(fixture);
  negativeZero.awards[3].amount = "-0.00";
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(negativeZero, prefix), /non canonico|negative/);

  const wrongCentStatus = structuredClone(fixture);
  wrongCentStatus.awards[1].amountStatus = "positive-exact-cent";
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(wrongCentStatus, prefix), /centesimi/);

  const nonCanonicalZero = structuredClone(fixture);
  nonCanonicalZero.awards[2].amount = "0.00";
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(nonCanonicalZero, prefix), /non canonico/);

  const placeholderCf = structuredClone(fixture);
  placeholderCf.codiceFiscaleEnte = "00000000000";
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(placeholderCf, prefix), /codice fiscale/);

  const invalidCig = structuredClone(fixture);
  invalidCig.procedures[0].cig = "CIG000000";
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(invalidCig, prefix), /CIG/);

  const invalidAwardId = structuredClone(fixture);
  invalidAwardId.awards[0].awardId = "0";
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(invalidAwardId, prefix), /awardId/);

  const invalidDate = structuredClone(fixture);
  invalidDate.awards[0].awardedAt = "2025-02-30";
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(invalidDate, prefix), /non valido/);

  const orphanOperator = structuredClone(fixture);
  orphanOperator.operators.push({
    ref: "op-000003", name: "Operatore Orfano", nameVariants: 1,
    awardCount: 0, attributedAwardCount: 0, attributedValue: "0", rankByCount: 3, rankByValue: null,
  });
  orphanOperator.summary.awardeeCount += 1;
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(orphanOperator, prefix), /senza relazione/);
});

test("loader rejects metadata semantic or provenance drift", async () => {
  const fixture = makeFixture();
  try {
    const metaPath = join(fixture.projectRoot, ARTIFACT_RELATIVE, "meta.json");
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    meta.contract.valueRanking = "all-awards";
    writeFileSync(metaPath, JSON.stringify(meta));
    const result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(result.status, "unavailable");
    assert.equal(result.reason, "artifact-invalid");
  } finally {
    cleanup(fixture);
  }
});

test("loader requires complete parent input provenance when it is emitted", async () => {
  const fixture = makeFixture();
  try {
    const metaPath = join(fixture.projectRoot, ARTIFACT_RELATIVE, "meta.json");
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    delete meta.provenance.awards.encoding;
    writeFileSync(metaPath, JSON.stringify(meta));
    const result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(result.status, "unavailable");
    assert.equal(result.reason, "artifact-invalid");
  } finally {
    cleanup(fixture);
  }
});

test("loader rejects IPA provenance wire-format drift", async () => {
  const fixture = makeFixture();
  try {
    const metaPath = join(fixture.projectRoot, ARTIFACT_RELATIVE, "meta.json");
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    meta.provenance.ipa.delimiter = ";";
    writeFileSync(metaPath, JSON.stringify(meta));
    const result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(result.status, "unavailable");
    assert.equal(result.reason, "artifact-invalid");
  } finally {
    cleanup(fixture);
  }
});

test("loader requires IPA wire-format fields", async () => {
  const fixture = makeFixture();
  try {
    const metaPath = join(fixture.projectRoot, ARTIFACT_RELATIVE, "meta.json");
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    delete meta.provenance.ipa.encoding;
    writeFileSync(metaPath, JSON.stringify(meta));
    const result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(result.status, "unavailable");
    assert.equal(result.reason, "artifact-invalid");
  } finally {
    cleanup(fixture);
  }
});

test("loader rejects coverage partition and entity-total drift", async () => {
  const fixture = makeFixture();
  try {
    const metaPath = join(fixture.projectRoot, ARTIFACT_RELATIVE, "meta.json");
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    meta.coverage.awardeeRows.outOfCohortRows = 1;
    writeFileSync(metaPath, JSON.stringify(meta));
    let result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fixture.record.codiceIpa, currentEntityCf: fixture.record.codiceFiscaleEnte, rootDirectory: fixture.projectRoot });
    assert.equal(result.status, "unavailable");
    assert.equal(result.reason, "artifact-invalid");

    const fresh = makeFixture();
    try {
      const freshMetaPath = join(fresh.projectRoot, ARTIFACT_RELATIVE, "meta.json");
      const freshMeta = JSON.parse(readFileSync(freshMetaPath, "utf8"));
      freshMeta.coverage.linkedEntityProfiles = 0;
      writeFileSync(freshMetaPath, JSON.stringify(freshMeta));
      result = await loader.loadAnacEntityProcurementPage({ codiceIpa: fresh.record.codiceIpa, currentEntityCf: fresh.record.codiceFiscaleEnte, rootDirectory: fresh.projectRoot });
      assert.equal(result.status, "unavailable");
      assert.equal(result.reason, "artifact-invalid");
    } finally {
      cleanup(fresh);
    }
  } finally {
    cleanup(fixture);
  }
});

test("registered real artifact is present and loadable when the registry claims it", async () => {
  const registry = JSON.parse(readFileSync(resolve("scripts/ci/generated-artifacts.json"), "utf8"));
  const registered = registry.artifacts.some((entry) => entry.id === "anac-entity-procurement-page");
  const metaFile = resolve(ARTIFACT_RELATIVE, "meta.json");
  assert.equal(existsSync(metaFile), registered, "artifact registrato ma meta.json assente");
  if (!registered) return;
  const meta = JSON.parse(readFileSync(metaFile, "utf8"));
  const descriptor = meta.shards.find((item) => item.entities > 0);
  assert.ok(descriptor, "artifact registrato senza profili");
  const line = gunzipSync(readFileSync(resolve(descriptor.path))).toString("utf8").split("\n").find(Boolean);
  assert.ok(line);
  const profile = JSON.parse(line);
  const result = await loader.loadAnacEntityProcurementPage({ codiceIpa: profile.codiceIpa, currentEntityCf: profile.codiceFiscaleEnte });
  assert.equal(result.status, "available");
});

test("every published entity opens: one bad total must not take down the rest of its shard", async () => {
  const failures = [];
  let entities = 0;
  for (let index = 0; index < 256; index += 1) {
    const file = join(process.cwd(), SHARD_RELATIVE, `${index.toString(16).padStart(2, "0")}.jsonl.gz`);
    // The first entity makes the loader validate its whole shard.
    const codes = gunzipSync(readFileSync(file)).toString("utf8").split("\n").filter(Boolean)
      .map((line) => /"codiceIpa":"([^"]+)"/u.exec(line)[1]);
    entities += codes.length;
    if (codes.length === 0) continue;
    const state = await loader.loadAnacEntityProcurementPage({ codiceIpa: codes[0], currentEntityCf: null, verifyLiveFiscalCode: false });
    if (state.status !== "available") failures.push(`${file.slice(-11, -9)}: ${codes.length} enti, ${state.message}`);
  }
  assert.deepEqual(failures, []);
  assert.equal(entities, 23_737);
});

test("UI keeps scope, rankings, official CIG links and concentration without later indicators", () => {
  const section = readFileSync(new URL("../src/app/enti/[codice]/entity-procurement-section.tsx", import.meta.url), "utf8");
  const detail = readFileSync(new URL("../src/app/enti/[codice]/appalti/page.tsx", import.meta.url), "utf8");
  assert.match(section, /Ranking per numero di aggiudicazioni/);
  assert.match(section, /Ranking per valore attribuibile/);
  assert.match(section, /view=procedures/);
  assert.match(section, /view=awards/);
  assert.match(section, /view=operators/);
  assert.match(section, /Operatori economici identificati/);
  assert.match(section, /multipartiti o ambigui/);
  assert.match(section, /senza aggiudicatario pubblicato/);
  assert.match(section, /dataset/);
  assert.match(section, /asset verificato/);
  assert.match(section, /assetBytes/);
  assert.match(section, /assetSha256/);
  assert.match(section, /nameVariants > 1/);
  assert.match(section, /snapshot cross-temporale/);
  assert.match(section, /Concentrazione degli aggiudicatari/);
  assert.match(section, /Quota Top 1/);
  assert.match(section, /HHI \(0-10\.000\)/);
  assert.match(section, /non indicano illecito/);
  assert.match(section, /Non sono un confronto con enti simili/);
  assert.match(section, /troncato verso zero/);
  assert.match(detail, /dettaglio_cig/);
  assert.match(detail, /positive-exact-cent/);
  assert.match(detail, /nessun aggiudicatario pubblicato/);
  assert.match(detail, /Operatori economici identificati/);
  assert.match(detail, /multipartiti o ambigui/);
  assert.match(detail, /senza aggiudicatario pubblicato/);
  assert.match(detail, /Ordine della classifica aggiudicatari/);
  assert.match(detail, /aria-label="Numero di aggiudicazioni"/);
  assert.match(detail, /aria-label="Valore attribuibile"/);
  assert.match(detail, /metric: "count", pageSize: size/);
  assert.match(detail, /metric: "value", pageSize: size/);
  assert.match(detail, /Perimetro temporale/);
  assert.match(detail, /verifyLiveFiscalCode: false/);
  assert.match(detail, /Dati IPA verificati al momento dell’acquisizione/);
  assert.match(detail, /maxDuration = 15/);
  assert.doesNotMatch(detail, /getIpaEntityByCode/);
  const entityPage = readFileSync(new URL("../src/app/enti/[codice]/page.tsx", import.meta.url), "utf8");
  assert.match(entityPage, /Anagrafica IPA non disponibile/);
  assert.doesNotMatch(entityPage, /Impossibile interrogare la fonte IPA/);
  assert.match(detail, /getSiopeMunicipalityDetailByIpaCode/);
  assert.match(detail, /nameVariants > 1/);
  assert.match(detail, /EntityProcurementConcentration/);
  assert.match(`${section}\n${detail}`, /codici fiscali degli operatori/);
  assert.match(detail, /caption/);
  assert.match(detail, /scope="col"/);
  assert.doesNotMatch(`${section}\n${detail}`, /percentile|soglia applicabile/i);
});

test("ANAC tables and pagination expose 44px keyboard/touch targets", () => {
  const sectionCss = readFileSync(new URL("../src/app/enti/[codice]/entity-procurement.module.css", import.meta.url), "utf8");
  const detailCss = readFileSync(new URL("../src/app/enti/[codice]/appalti/appalti.module.css", import.meta.url), "utf8");
  assert.match(detailCss, /\.pageSize a\s*\{[\s\S]*?min-width:\s*44px[\s\S]*?min-height:\s*44px[\s\S]*?padding:\s*8px 10px/);
  assert.match(detailCss, /\.page :global\(\.table-scroll\) td a,\s*\.page :global\(\.table-scroll\) th a\s*\{[\s\S]*?min-width:\s*44px[\s\S]*?min-height:\s*44px/);
  assert.match(sectionCss, /\.ranking td a,\s*\.ranking th a\s*\{[\s\S]*?min-width:\s*44px[\s\S]*?min-height:\s*44px/);
  assert.match(sectionCss, /\.concentrationStats dd a\s*\{[\s\S]*?min-width:\s*44px[\s\S]*?min-height:\s*44px/);
});

test("exact summary amounts wrap inside both KPI grids", () => {
  const sectionCss = readFileSync(new URL("../src/app/enti/[codice]/entity-procurement.module.css", import.meta.url), "utf8");
  const detailCss = readFileSync(new URL("../src/app/enti/[codice]/appalti/appalti.module.css", import.meta.url), "utf8");
  assert.match(detailCss, /\.summaryGrid a\s*\{[\s\S]*?min-width:\s*0/);
  assert.match(detailCss, /\.summaryGrid strong,\s*\.operatorFacts strong\s*\{[\s\S]*?min-width:\s*0[\s\S]*?max-width:\s*100%[\s\S]*?overflow-wrap:\s*anywhere/);
  assert.match(sectionCss, /\.summary\s*>\s*div\s*\{\s*min-width:\s*0/);
  assert.match(sectionCss, /\.summary :global\(\.stat-value\)\s*\{[\s\S]*?width:\s*100%[\s\S]*?min-width:\s*0[\s\S]*?max-width:\s*100%[\s\S]*?overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(sectionCss, /\.summary \.stat-value\s*\{/);
});

test("Next tracing carries the page and both parent source specs", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  assert.match(config, /scripts\/etl\/specs\/anac-entity-procurement-page\.source\.json/);
  assert.match(config, /scripts\/etl\/specs\/anac-entity-procurement\.source\.json/);
  assert.match(config, /scripts\/etl\/specs\/anac-awardees\.source\.json/);
});

test("loader refuses shard paths that leave the entities directory, for the path itself", async () => {
  // Il percorso degli shard viene dal meta: una risalita con ../ o una cartella sorella che
  // condivide il prefisso (entities-evil) devono essere rifiutate. Il messaggio conta: un
  // rifiuto per un digest caduto prima non proverebbe che il controllo sul percorso morde.
  for (const hostile of [
    `${SHARD_RELATIVE}/../../../../../package.json`,
    `${ARTIFACT_RELATIVE}/entities-evil/00.jsonl.gz`,
  ]) {
    const fixture = makeFixture();
    try {
      const metaPath = join(fixture.projectRoot, ARTIFACT_RELATIVE, "meta.json");
      const meta = JSON.parse(readFileSync(metaPath, "utf8"));
      const target = meta.shards.find((shard) => shard.path.endsWith(`/${fixture.prefix}.jsonl.gz`));
      target.path = hostile.replace("00.jsonl.gz", `${fixture.prefix}.jsonl.gz`);
      writeFileSync(metaPath, JSON.stringify(meta) + "\n");
      const result = await loader.loadAnacEntityProcurementPage({
        codiceIpa: fixture.record.codiceIpa,
        currentEntityCf: fixture.record.codiceFiscaleEnte,
        rootDirectory: fixture.projectRoot,
      });
      assert.equal(result.status, "unavailable", hostile);
      assert.equal(result.reason, "artifact-invalid", hostile);
      assert.match(result.message, /path shard/, `${hostile}: ${result.message}`);
    } finally {
      cleanup(fixture);
    }
  }
});

test("record dates preserve the ISO calendar boundary, including leap centuries and year zero", () => {
  const record = fixtureRecord();
  const prefix = digest(record.codiceIpa).slice(0, 2);
  const accepted = ["0000-02-29", "0099-12-31", "1900-02-28", "2000-02-29", "2024-02-29", "2025-04-30", "9999-12-31"];
  const rejected = ["1900-02-29", "2100-02-29", "2025-02-29", "2025-04-31", "2025-00-01", "2025-13-01", "2025-01-00", "2025-01-32", "2025-1-01", "2025-01-01\n", "2025-01-01T00:00:00Z"];
  for (const date of accepted) {
    record.awards[0].awardedAt = date;
    assert.doesNotThrow(() => loader.assertAnacEntityProcurementPageRecord(record, prefix), date);
  }
  for (const date of rejected) {
    record.awards[0].awardedAt = date;
    assert.throws(() => loader.assertAnacEntityProcurementPageRecord(record, prefix), /non valido/, date);
  }
});

test("record keys are order independent but cannot be replaced by inherited or hidden fields", () => {
  const record = fixtureRecord();
  const prefix = digest(record.codiceIpa).slice(0, 2);
  assert.doesNotThrow(() => loader.assertAnacEntityProcurementPageRecord(Object.fromEntries(Object.entries(record).reverse()), prefix));
  const inherited = Object.assign(Object.create({ codiceIpa: record.codiceIpa }), record);
  delete inherited.codiceIpa;
  inherited.unexpected = true;
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(inherited, prefix), /chiavi inattese/);
  const hidden = { ...record, unexpected: true };
  Object.defineProperty(hidden, "codiceIpa", { enumerable: false });
  assert.throws(() => loader.assertAnacEntityProcurementPageRecord(hidden, prefix), /chiavi inattese/);
});

test("entity record cache survives shard churn and rejects changed files", async () => {
  const fixtures = Array.from({ length: 10 }, makeFixture);
  const load = (f) => loader.loadAnacEntityProcurementPage({ codiceIpa: f.record.codiceIpa, currentEntityCf: f.record.codiceFiscaleEnte, rootDirectory: f.projectRoot });
  try {
    const first = await load(fixtures[0]);
    assert.equal(first.status, "available");
    for (const f of fixtures.slice(1)) assert.equal((await load(f)).status, "available");
    const warm = await load(fixtures[0]);
    assert.equal(warm.status, "available");
    assert.strictEqual(warm.profile.awards, first.profile.awards, "retain the requested record, not all expanded neighbours");
    const path = join(fixtures[0].projectRoot, SHARD_RELATIVE, `${fixtures[0].prefix}.jsonl.gz`);
    const original = readFileSync(path);
    const damaged = Buffer.from(original); damaged[damaged.length - 1] ^= 1;
    writeFileSync(path, damaged);
    assert.equal((await load(fixtures[0])).status, "unavailable");
    writeFileSync(path, original);
    assert.equal((await load(fixtures[0])).status, "available", "failures must not poison a repaired snapshot");
  } finally {
    for (const f of fixtures) cleanup(f);
  }
});

test("shard Uint32Array offsets round-trip accurately past 32 MiB with odd byte lengths", async (t) => {
  const recA = fixtureRecord();
  const prefix = digest(recA.codiceIpa).slice(0, 2);
  const siblings = [];
  for (let n = 2; siblings.length < 2 && n < 20_000; n += 1) {
    const code = `ENTE${n}`;
    if (digest(code).slice(0, 2) === prefix) siblings.push(code);
  }
  assert.equal(siblings.length, 2, "must find two sibling IPA codes in the same shard");
  const padRec = { ...fixtureRecord(), codiceIpa: siblings[0] };
  const targetRec = { ...fixtureRecord(), codiceIpa: siblings[1] };

  // Pad line 0 past 2^25 (32 MiB) so subsequent records start beyond 32 MiB where
  // 2^28-stride float packing lost low bits of odd byteLen.
  const padJson = JSON.stringify(padRec);
  const padLine = `${padJson}${" ".repeat(34 * 1024 * 1024 + 3)}`;
  const ensureOddLine = (rec) => {
    const json = JSON.stringify(rec);
    return Buffer.byteLength(json, "utf8") % 2 === 1 ? json : `${json} `;
  };
  const lineA = ensureOddLine(recA);
  const lineTarget = ensureOddLine(targetRec);
  assert.ok(Buffer.byteLength(padLine, "utf8") > 2 ** 25);
  assert.equal(Buffer.byteLength(lineA, "utf8") % 2, 1);
  assert.equal(Buffer.byteLength(lineTarget, "utf8") % 2, 1);

  const rawShard = Buffer.from(`${padLine}\n${lineA}\n${lineTarget}\n`, "utf8");
  const compressed = gzipSync(rawShard);
  const projectRoot = mkdtempSync(join(tmpdir(), "anac-page-32mib-"));
  t.after(() => rmSync(projectRoot, { recursive: true, force: true }));
  const artifactRoot = join(projectRoot, ARTIFACT_RELATIVE);
  const entitiesRoot = join(projectRoot, SHARD_RELATIVE);
  mkdirSync(entitiesRoot, { recursive: true });
  for (let index = 0; index < 256; index += 1) {
    const id = index.toString(16).padStart(2, "0");
    writeFileSync(join(entitiesRoot, `${id}.jsonl.gz`), gzipSync(Buffer.alloc(0)));
  }
  writeFileSync(join(entitiesRoot, `${prefix}.jsonl.gz`), compressed);

  const meta = fixtureMeta(prefix, compressed.length, digest(compressed));
  meta.coverage.ipaRows = 3;
  meta.coverage.ipaRowsWithUniqueValidTaxCode = 3;
  meta.coverage.ipaCodes = 3;
  meta.coverage.resolvedAnacEntityTaxCodes = 3;
  meta.coverage.linkedEntityProfiles = 3;
  meta.coverage.awardeeRows.rawRows = 9;
  meta.coverage.awardeeRows.knownKeyRows = 9;
  meta.coverage.awardeeRows.eligibleKeyRows = 9;
  meta.coverage.awardeeRows.resolvedRows = 9;
  meta.totals = {
    entities: 3,
    procedures: 3,
    awards: 15,
    operators: 6,
    awardeeRelations: 9,
    positiveAwards: 6,
    awardValue: "3.603",
    attributedAwardValue: "3.6",
    unattributedAwardValue: "0.003",
  };
  const shardEntry = meta.shards.find((s) => s.id === prefix);
  shardEntry.entities = 3;
  writeFileSync(join(artifactRoot, "meta.json"), JSON.stringify(meta) + "\n");

  // First load populates validatedIndexes; second load reads directly from Uint32Array starts/lengths past 32 MiB.
  const first = await loader.loadAnacEntityProcurementPage({
    codiceIpa: recA.codiceIpa,
    currentEntityCf: recA.codiceFiscaleEnte,
    rootDirectory: projectRoot,
  });
  assert.equal(first.status, "available");
  assert.equal(first.profile.codiceIpa, recA.codiceIpa);

  const second = await loader.loadAnacEntityProcurementPage({
    codiceIpa: targetRec.codiceIpa,
    currentEntityCf: targetRec.codiceFiscaleEnte,
    rootDirectory: projectRoot,
  });
  assert.equal(second.status, "available");
  assert.equal(second.profile.codiceIpa, targetRec.codiceIpa);
  assert.equal(second.profile.summary.awardValue, "1.201");
});
