import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import test from "node:test";
import { checkTrace, deriveSnapshotTraceRequirements } from "../scripts/ci/check-runtime-traces.mjs";
import nextConfig from "../next.config.ts";

const require = createRequire(import.meta.url);
const picomatch = require("next/dist/compiled/picomatch");
const childcareIndex = "src/data/generated/pnrr-childcare.index.json";
const childcareLegacy = "src/data/generated/pnrr-childcare.data.json";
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

test("the State aid page and API trace their snapshot without the company atlas", () => {
  const aid = "src/data/generated/rna-aiuti-stato.data.json";
  const atlas = "src/data/generated/company-atlas-snapshot.json";
  for (const route of ["imprese/aiuti-di-stato", "api/imprese/aiuti-di-stato"]) {
    assert.equal(explicitRuntimeFile(route, aid), true, route);
    assert.equal(explicitRuntimeFile(route, atlas), false, route);
  }
  assert.equal(explicitRuntimeFile("imprese", atlas), true);
  for (const route of ["fonti", "api/assistant/chat", "api/mcp"]) assert.equal(explicitRuntimeFile(route, aid), true, route);
});

test("MCP and chat trace the two receipts of the 2027 budget law", () => {
  // Without a receipt the reader refuses the snapshot and the dataset answers with an error online only.
  for (const id of ["manovra-2027-2029", "manovra-2027-riepilogo"]) {
    for (const route of ["api/assistant/chat", "api/mcp"]) assert.equal(explicitRuntimeFile(route, `src/data/generated/${id}.receipt.json`), true, `${route} ${id}`);
  }
});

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

test("entity tracing includes childcare only in its runtime consumers", () => {
  for (const [route, consumer] of entityChildcareRoutes) {
    const internalRoute = route.replace(/\/(?:page|route)\.js\.nft\.json$/, "");
    assert.equal(explicitRuntimeFile(internalRoute, childcareIndex), consumer, route);
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, internalRoute, childcareIndex), !consumer, route);
  }
  const legacyExcludeRoutes = ["opere", "coesione", "coesione/asili", "progetti/[cup]", "api/pnrr/asili"];
  for (const route of ["opere", "coesione", "coesione/asili", "progetti/[cup]",
    "api/pnrr/asili", "api/assistant/chat", "api/mcp"]) {
    assert.equal(explicitRuntimeFile(route, childcareIndex), true, route);
    if (legacyExcludeRoutes.includes(route)) {
      assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, childcareLegacy), true, `${route} legacy data`);
    }
  }
});

test("esplora API traces compact explorer artifacts, not the monolithic JSON", () => {
  const relations = "src/data/generated/investigative-explorer-incarichi.relations.json";
  const index = "src/data/generated/investigative-explorer-incarichi.search-index.json";
  const monolith = "src/data/generated/investigative-explorer-incarichi.json";
  assert.equal(explicitRuntimeFile("api/esplora", relations), true);
  assert.equal(explicitRuntimeFile("api/esplora", index), true);
  assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, "api/esplora", monolith), true);
});

test("assistant and mcp exclude integrated row shards; dati keeps non-medical rows only", () => {
  const rowShard = "src/data/generated/integrated/rows/rgs-spesa-statale-regionalizzata-2019.part-00000.jsonl.gz";
  const medicalRow = "src/data/generated/integrated/rows/salute-spesa-dispositivi-2021.part-00000.jsonl.gz";
  const medicalIndex = "src/data/generated/medical-device-spending-index/meta.json";
  const operatorShard = "src/data/generated/anac-operator-awards-index/operators/00.jsonl.gz";
  for (const route of ["api/assistant/chat", "api/assistant/quota"]) {
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, rowShard), true, route);
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, medicalIndex), true, route);
    assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, route, operatorShard), true, route);
    assert.equal(explicitRuntimeFile(route, rowShard), false, route);
  }
  assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, "api/mcp", rowShard), true);
  assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, "api/mcp", medicalIndex), true);
  assert.equal(matchingRuntimeFile(nextConfig.outputFileTracingExcludes, "api/mcp", operatorShard), true);
  assert.equal(explicitRuntimeFile("api/mcp", rowShard), false);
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
    const { root, manifest } = fixture(t, [childcareIndex], route);
    if (consumer) {
      assert.equal(checkTrace(root, manifest, [childcareIndex]).files, 1, route);
      rmSync(join(root, childcareIndex));
      assert.throws(() => checkTrace(root, manifest, [childcareIndex]), /ENOENT/, route);
    } else {
      assert.throws(() => checkTrace(root, manifest), /traces unrelated files/, route);
    }
  }
});

test("next.config.ts exact includes avoid cross-route contains:true leaks and cover sitemap", () => {
  assert.equal(explicitRuntimeFile("sitemap.xml", "src/data/generated/government-scorecard.json"), true);
  assert.equal(explicitRuntimeFile("sitemap.xml", "src/data/generated/government-scorecard-page.json"), true);
  for (const route of ["appalti", "appalti/procedure", "appalti/operatori", "appalti/operatori/[ref]", "api/appalti/consip"]) {
    for (const leaked of [
      "src/data/generated/education-atlas-snapshot.json",
      "src/data/generated/company-atlas-snapshot.json",
      "src/data/generated/parliament-overview.json",
      "src/data/generated/openbdap-budget-law-missions.json",
      "src/data/generated/siope-municipal.json",
    ]) {
      assert.equal(explicitRuntimeFile(route, leaked), false, `${route} must not inherit ${leaked}`);
    }
  }
  assert.equal(explicitRuntimeFile("api/territori/irpef", "src/data/generated/mef-irpef-2024.data.json"), true);
  assert.equal(explicitRuntimeFile("api/territori/irpef-dettaglio", "src/data/generated/mef-irpef-2024.data.json"), false);
  assert.equal(explicitRuntimeFile("api/spese/opencivitas-2019", "src/data/generated/opencivitas-2019.json"), true);
  assert.equal(explicitRuntimeFile("api/spese/opencivitas-2019-amministrazione", "src/data/generated/opencivitas-2019.json"), false);
  assert.equal(explicitRuntimeFile("api/spese/opencivitas-2021", "src/data/generated/opencivitas-2021.json"), true);
  assert.equal(explicitRuntimeFile("api/spese/opencivitas-2021-amministrazione", "src/data/generated/opencivitas-2021.json"), false);
  assert.equal(explicitRuntimeFile("istruzione", "src/data/generated/education-atlas-snapshot.json"), true);
  assert.equal(explicitRuntimeFile("istruzione/universita-ricerca", "src/data/generated/education-atlas-snapshot.json"), false);
  assert.equal(explicitRuntimeFile("poverta", "src/data/generated/istat-poverta-assoluta-2014-2024.data.json"), true);
  assert.equal(explicitRuntimeFile("api/territori/poverta-regioni", "src/data/generated/istat-poverta-assoluta-2014-2024.data.json"), false);
});

test("deriveSnapshotTraceRequirements resolves transitive disk snapshots including sitemap", (t) => {
  const realDerived = deriveSnapshotTraceRequirements(process.cwd());
  assert.ok(realDerived.size >= 50, `expected >= 50 routes, got ${realDerived.size}`);
  assert.deepEqual(realDerived.get("sitemap.xml/route.js.nft.json"), [
    "src/data/generated/government-scorecard-page.json",
    "src/data/generated/government-scorecard.json",
  ]);
  // Synthetic repo verifying both literal paths and imported contract path constants.
  const root = mkdtempSync(join(tmpdir(), "dvns-derive-trace-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (rel, content) => {
    const full = join(root, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  };
  write("src/data/generated/alpha.json", "{}");
  write("src/data/generated/beta.json", "{}");
  write("src/lib/contract.ts", 'export const BETA_PATH = "src/data/generated/beta.json";\n');
  write("src/lib/loader.ts", 'import { BETA_PATH } from "./contract";\nexport function load() { readCachedJsonSnapshot("k", "src/data/generated/alpha.json", 10, (x) => x); readJsonSnapshot(BETA_PATH, 10); }\n');
  write("src/app/demo/page.tsx", 'import { load } from "@/lib/loader";\nexport default function Page() { return load(); }\n');
  const derived = deriveSnapshotTraceRequirements(root);
  assert.deepEqual(derived.get("demo/page.js.nft.json"), [
    "src/data/generated/alpha.json",
    "src/data/generated/beta.json",
  ]);
});
