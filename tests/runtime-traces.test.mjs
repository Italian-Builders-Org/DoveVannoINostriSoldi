import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import test from "node:test";
import {
  SIOPE_ROW_RUNTIME_MAX_BYTES,
  assertSiopeRuntimeTraceBudget,
  checkTrace,
} from "../scripts/ci/check-runtime-traces.mjs";
import nextConfig from "../next.config.ts";

const require = createRequire(import.meta.url);
const picomatch = require("next/dist/compiled/picomatch");
const childcare = "src/data/generated/pnrr-childcare.data.json";
const entityChildcareRoutes = [
  ["enti/[codice]/page.js.nft.json", true],
  ["api/enti/[codice]/route.js.nft.json", true],
  ["enti/page.js.nft.json", false],
  ["enti/[codice]/appalti/page.js.nft.json", false],
  ["enti/[codice]/appalti/confronti/page.js.nft.json", false],
  ["snapshot-pages/enti/[codice]/[view]/page.js.nft.json", false],
  ["api/enti/route.js.nft.json", false],
  ["api/enti/[codice]/struttura/route.js.nft.json", false],
];

function matchingRuntimeFile(patterns, route, file) {
  // Same route names and matcher options used by installed collect-build-traces.
  return Object.entries(patterns).some(([key, files]) =>
    picomatch(key, { dot: true, contains: true })(`/app/${route}`)
    && picomatch(files, { dot: true })(file));
}

function explicitRuntimeFile(route, file) {
  return matchingRuntimeFile(nextConfig.outputFileTracingIncludes, route, file)
    && !matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, file);
}

test("chunk digest ships only with the SQL corpus build, including mixed backend profiles", async () => {
  const keys = ["DVNS_DATA_BACKEND", "DVNS_HEAVY_DATA_BACKEND", "DVNS_DATABASE_URL", "DVNS_ARCHIVE_PUBLISHABLE_KEY", "DVNS_ARCHIVE_EMAIL", "DVNS_ARCHIVE_PASSWORD"];
  const previous = keys.map((key) => process.env[key]);
  try {
    for (const corpus of ["filesystem", "supabase"]) {
      for (const archive of ["filesystem", "supabase"]) {
        Object.assign(process.env, {
          DVNS_DATA_BACKEND: corpus, DVNS_HEAVY_DATA_BACKEND: archive,
          DVNS_DATABASE_URL: "postgresql://placeholder",
          DVNS_ARCHIVE_PUBLISHABLE_KEY: "sb_publishable_placeholder",
          DVNS_ARCHIVE_EMAIL: "fixture@example.invalid", DVNS_ARCHIVE_PASSWORD: "placeholder",
        });
        const { default: config } = await import(`../next.config.ts?digest-${corpus}-${archive}`);
        const siopeRow = "src/data/generated/integrated/rows/siope-uscite-asl.part-00000.jsonl.gz";
        assert.equal(
          matchingRuntimeFile(config.outputFileTracingIncludes, "api/mcp", siopeRow)
            && !matchingRuntimeFile(config.outputFileTracingExcludes, "api/mcp", siopeRow),
          corpus === "filesystem",
          `${corpus}/${archive}: SIOPE rows`,
        );
        for (const route of ["api/mcp", "appalti/operatori/[ref]", "enti/[codice]", "api/dispositivi", "api/dati/[dataset]"]) {
          assert.equal(matchingRuntimeFile(config.outputFileTracingExcludes, route, "src/data/supabase-chunk-digests.json"), corpus === "filesystem", `${corpus}/${archive}: ${route}`);
        }
      }
    }
  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    });
  }
});

function fixture(t, files, route = "enti/page.js.nft.json") {
  const root = mkdtempSync(join(tmpdir(), "dvns-runtime-trace-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const manifest = join(root, ".next/server/app", route);
  mkdirSync(dirname(manifest), { recursive: true });
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), "bytes");
  }
  writeFileSync(manifest, JSON.stringify({ version: 1, files: files.map((file) => relative(dirname(manifest), join(root, file))) }));
  return { root, manifest };
}

test("runtime package guard requires dynamically opened artifacts", (t) => {
  const artifact = "src/data/generated/anac-entity-procurement-page/entities/ab.jsonl.gz";
  const { root, manifest } = fixture(t, [artifact]);
  assert.deepEqual(checkTrace(root, manifest, [artifact]), { files: 1, bytes: 5 });
  assert.throws(() => checkTrace(root, manifest, [artifact.replace("ab", "cd")]), /omits runtime files/);
});

test("runtime package guard rejects accidental repository-wide and cross-domain tracing", (t) => {
  const { root, manifest } = fixture(t, ["tests/fixtures/private.json"]);
  assert.throws(() => checkTrace(root, manifest), /traces unrelated files/);
  const other = fixture(t, ["src/data/generated/unrelated/large.json"]);
  assert.throws(() => checkTrace(other.root, other.manifest, [], ["src/data/generated/unrelated"]), /traces unrelated files/);
  const prefixed = fixture(t, ["src/data/generated/integrated/rows/salute-spesa-dispositivi-2020.part-00000.jsonl.gz"]);
  assert.throws(() => checkTrace(prefixed.root, prefixed.manifest, [], [], ["src/data/generated/integrated/rows/salute-spesa-dispositivi-"]), /traces unrelated files/);
});

test("runtime package guard fails on traced files missing from the deployment", (t) => {
  const { root, manifest } = fixture(t, ["required.json"]);
  rmSync(join(root, "required.json"));
  assert.throws(() => checkTrace(root, manifest), /ENOENT/);
});

test("SIOPE runtime routes fail before the serverless size cap", () => {
  assert.doesNotThrow(() => assertSiopeRuntimeTraceBudget("api/mcp/route.js.nft.json", SIOPE_ROW_RUNTIME_MAX_BYTES));
  assert.throws(
    () => assertSiopeRuntimeTraceBudget("api/mcp/route.js.nft.json", SIOPE_ROW_RUNTIME_MAX_BYTES + 1),
    /240 MiB/,
  );
  assert.doesNotThrow(() => assertSiopeRuntimeTraceBudget("api/dati/[dataset]/route.js.nft.json", SIOPE_ROW_RUNTIME_MAX_BYTES + 1));
});

test("entity tracing includes childcare only in its runtime consumers", () => {
  for (const [route, consumer] of entityChildcareRoutes) {
    const internalRoute = route.replace(/\/(?:page|route)\.js\.nft\.json$/, "");
    assert.equal(explicitRuntimeFile(internalRoute, childcare), consumer, route);
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, internalRoute, childcare), !consumer, route);
  }
  for (const route of ["opere", "coesione", "coesione/asili", "progetti/[cup]",
    "api/pnrr/asili", "api/assistant/chat", "api/mcp"]) {
    assert.equal(explicitRuntimeFile(route, childcare), true, route);
  }
});

test("assistant and mcp exclude unneeded integrated rows but ship indexed SIOPE shards", () => {
  const rowShard = "src/data/generated/integrated/rows/rgs-spesa-statale-regionalizzata-2019.part-00000.jsonl.gz";
  const medicalRow = "src/data/generated/integrated/rows/salute-spesa-dispositivi-2021.part-00000.jsonl.gz";
  const medicalIndex = "src/data/generated/medical-device-spending-index/meta.json";
  const operatorShard = "src/data/generated/anac-operator-awards-index/operators/00.jsonl.gz";
  const operatorBrowseShard = "src/data/generated/anac-operator-browse/attributedValue.jsonl.gz";
  for (const route of ["api/assistant/chat", "api/assistant/quota"]) {
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, rowShard), true, route);
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, medicalIndex), true, route);
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, operatorShard), true, route);
    assert.equal(explicitRuntimeFile(route, rowShard), false, route);
  }
  const siopeRow = "src/data/generated/integrated/rows/siope-uscite-asl.part-00000.jsonl.gz";
  assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, "api/mcp", rowShard), true);
  assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, "api/mcp", medicalIndex), true);
  assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, "api/mcp", operatorShard), true);
  assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, "api/mcp", operatorBrowseShard), true);
  assert.equal(explicitRuntimeFile("api/mcp", rowShard), false);
  assert.equal(explicitRuntimeFile("api/mcp", siopeRow), true);
  assert.equal(
    explicitRuntimeFile("api/mcp", "src/data/generated/integrated/rows/siope-inventario-enti.part-00000.jsonl.gz"),
    true,
  );
  assert.equal(explicitRuntimeFile("api/mcp", operatorBrowseShard), false);
  assert.equal(explicitRuntimeFile("api/assistant/chat", operatorBrowseShard), false);
  assert.equal(explicitRuntimeFile("api/assistant/chat", siopeRow), true);
  assert.equal(explicitRuntimeFile("api/assistant/chat", "data/source-ledger/dataset-proof.json"), true);
  assert.equal(explicitRuntimeFile("api/assistant/chat", "src/data/generated/siope-nonmunicipal-row-index.json"), true);
  assert.equal(explicitRuntimeFile("api/assistant/quota", siopeRow), false);
  // Turbopack keeps the trailing route entry name for the legacy assistant root.
  assert.equal(explicitRuntimeFile("api/assistant/route", siopeRow), true);
  assert.equal(explicitRuntimeFile("api/assistant", rowShard), false);
  for (const route of ["api/boards/tile-data"]) {
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, rowShard), true, route);
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, medicalIndex), true, route);
    assert.equal(explicitRuntimeFile(route, rowShard), false, route);
    assert.equal(explicitRuntimeFile(route, siopeRow), true, route);
  }
  for (const route of ["dati/[dataset]", "snapshot-pages/dati/[dataset]", "api/dati/[dataset]"]) {
    assert.equal(explicitRuntimeFile(route, rowShard), true, route);
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingIncludes, route, medicalRow), false, route);
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, medicalRow), true, route);
    assert.equal(explicitRuntimeFile(route, medicalRow), false, route);
  }
});

test("runtime package guard rejects CI intake without dropping proofs or row chunks", (t) => {
  const required = ["data/source-ledger/release-proof.json", "data/source-ledger/receipt.json",
    "data/source-ledger/dataset-proof.json", "data/source-ledger/sources.jsonl",
    "src/data/generated/integrated/catalog.json",
    "src/data/generated/integrated/rows/public.part-00000.jsonl.gz"];
  const clean = fixture(t, required);
  assert.equal(checkTrace(clean.root, clean.manifest, required).files, required.length);
  rmSync(join(clean.root, required[0]));
  assert.throws(() => checkTrace(clean.root, clean.manifest, required), /ENOENT/);
  const omitted = fixture(t, required.slice(1));
  assert.throws(() => checkTrace(omitted.root, omitted.manifest, required), /omits runtime files/);
  const intake = fixture(t, [...required, "data/source-ledger/elements/part-00001.jsonl"]);
  assert.throws(() => checkTrace(intake.root, intake.manifest, required), /traces unrelated files/);
});

const occupationIndex = "src/data/generated/rgs-conto-annuale-occupazione-ente-index";
const occupationResolve = `${occupationIndex}/resolve.json`;
const occupationByCode = `${occupationIndex}/by-code.json`;
const occupationSearch = `${occupationIndex}/search.json`;
const occupationSummary = `${occupationIndex}/summary.json`;
const occupationShard = `${occupationIndex}/shards/bucket-000.json`;

test("occupation index tracing matches route consumers", () => {
  const hubRoutes = ["personale-pa/conto-annuale", "snapshot-pages/personale-pa/conto-annuale"];
  const detailRoutes = [
    "personale-pa/conto-annuale/[codice]",
    "snapshot-pages/personale-pa/conto-annuale/[codice]",
  ];
  for (const route of hubRoutes) {
    assert.equal(explicitRuntimeFile(route, occupationSummary), true, route);
    assert.equal(explicitRuntimeFile(route, occupationSearch), true, route);
    assert.equal(explicitRuntimeFile(route, occupationResolve), false, route);
    assert.equal(explicitRuntimeFile(route, occupationShard), false, route);
  }
  for (const route of detailRoutes) {
    assert.equal(explicitRuntimeFile(route, occupationSummary), true, route);
    assert.equal(explicitRuntimeFile(route, occupationShard), true, route);
    assert.equal(explicitRuntimeFile(route, occupationSearch), false, route);
    assert.equal(explicitRuntimeFile(route, occupationResolve), false, route);
    assert.equal(explicitRuntimeFile(route, occupationByCode), false, route);
  }
  const entiRoute = "enti/8000393";
  assert.equal(explicitRuntimeFile(entiRoute, occupationResolve), true);
  assert.equal(explicitRuntimeFile(entiRoute, occupationByCode), true);
  assert.equal(explicitRuntimeFile(entiRoute, occupationSummary), false);
  assert.equal(explicitRuntimeFile(entiRoute, occupationShard), false);
});

test("runtime package guard rejects childcare in nonconsumer entity routes and requires it in consumers", (t) => {
  for (const [route, consumer] of entityChildcareRoutes) {
    const { root, manifest } = fixture(t, [childcare], route);
    if (consumer) {
      assert.equal(checkTrace(root, manifest, [childcare]).files, 1, route);
      rmSync(join(root, childcare));
      assert.throws(() => checkTrace(root, manifest, [childcare]), /ENOENT/, route);
    } else {
      assert.throws(() => checkTrace(root, manifest), /traces unrelated files/, route);
    }
  }
});
