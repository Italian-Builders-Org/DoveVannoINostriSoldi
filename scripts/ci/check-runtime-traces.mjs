import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { registryEntries } from "../../src/lib/site-data/files.ts";

const ENTITY = "src/data/generated/anac-entity-procurement-page";
const CPV = "src/data/generated/anac-procurement-cpv";
const OPERATOR = "src/data/generated/anac-operator-awards-index";
const REFS = "src/data/generated/anac-entity-operator-refs";
const SPEC = "scripts/etl/specs";
const MEDICAL_DEVICE_ROW_PREFIXES = [
  "src/data/generated/integrated/rows/salute-spesa-dispositivi-2018.",
  "src/data/generated/integrated/rows/salute-spesa-dispositivi-2019.",
  "src/data/generated/integrated/rows/salute-spesa-dispositivi-2020.",
  "src/data/generated/integrated/rows/salute-spesa-dispositivi-2021.",
  "src/data/generated/integrated/rows/salute-dispositivi-bdrdm.",
  "src/data/generated/integrated/rows/salute-classificazione-cnd.",
];
// Medical rows are never bundled: classic serverless is 250 MB without Fluid.
// Query them via /spese/sanita/dispositivi (index), not /api/dati/[dataset].
const INTEGRATED_ROW_HOME_ROUTES = new Set([
  "api/dati/[dataset]/route.js.nft.json",
  "dati/[dataset]/page.js.nft.json",
  "snapshot-pages/dati/[dataset]/page.js.nft.json",
]);
const ROUTES_WITHOUT_INTEGRATED_ROWS = new Set([
  "api/assistant/route.js.nft.json",
  "api/assistant/chat/route.js.nft.json",
  "api/assistant/quota/route.js.nft.json",
  "api/mcp/route.js.nft.json",
  "mcp/page.js.nft.json",
]);
const SOURCE_METADATA_ROUTES = new Set([
  "fonti/catalogo/page.js.nft.json",
  "fonti/copertura/page.js.nft.json",
  "api/fonti/catalogo/route.js.nft.json",
]);
const HISTORY_ROUTES = new Set([
  "spese/sanita/storico/page.js.nft.json",
  "api/spese/sanita/storico/route.js.nft.json",
  "stato/legislature/page.js.nft.json",
  "api/spese/stato/legislature/route.js.nft.json",
]);
const CHILDCARE_NONCONSUMER_ROUTES = new Set([
  "enti/page.js.nft.json",
  "enti/[codice]/appalti/page.js.nft.json",
  "enti/[codice]/appalti/confronti/page.js.nft.json",
  "snapshot-pages/enti/[codice]/[view]/page.js.nft.json",
  "api/enti/route.js.nft.json",
  "api/enti/[codice]/struttura/route.js.nft.json",
]);

function isChildcareRuntimeArtifact(file) {
  return file === "src/data/generated/pnrr-childcare.data.json"
    || file === "src/data/generated/pnrr-childcare.index.json"
    || file.startsWith("src/data/generated/pnrr-childcare/details/");
}

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

const SNAPSHOT_READER_RE = /\bread(?:Cached)?JsonSnapshot(?:WithDigest)?\b/;
const SNAPSHOT_LITERAL_RE = /["'`]((?:src\/data|src\/content|scripts\/etl\/specs|data)\/[^"'`\s${}]+\.json)["'`]/g;
const JOIN_CWD_RE = /join\(\s*process\.cwd\(\)\s*,\s*([^)]+)\)/g;
const STATIC_IMPORT_RE = /(?:^|[\n;])\s*(?:import|export)\s+(?!type\b)(?:[^"'`]*?\bfrom\s+)?["']([^"']+)["']/g;
const DYNAMIC_IMPORT_RE = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
const EXPORTED_PATH_CONST_RE = /export\s+const\s+([A-Z0-9_]+)\s*=\s*["'`]((?:src\/data|src\/content|scripts\/etl\/specs|data)\/[^"'`\s${}]+\.json)["'`]/g;

function resolveLocalModule(root, fromFile, specifier) {
  let base;
  if (specifier.startsWith("@/")) {
    base = resolve(root, "src", specifier.slice(2));
  } else if (specifier.startsWith("./") || specifier.startsWith("../")) {
    base = resolve(dirname(fromFile), specifier);
  } else {
    return null;
  }
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    `${base}.mjs`,
    `${base}.js`,
    resolve(base, "index.ts"),
    resolve(base, "index.tsx"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function extractSnapshotPaths(root, source) {
  const paths = new Set();
  for (const match of source.matchAll(SNAPSHOT_LITERAL_RE)) {
    const rel = match[1];
    if (rel !== "src/data/supabase-chunk-digests.json" && existsSync(resolve(root, rel))) {
      paths.add(rel);
    }
  }
  for (const match of source.matchAll(JOIN_CWD_RE)) {
    const parts = [...match[1].matchAll(/["'`]([^"'`]+)["'`]/g)].map((part) => part[1]);
    if (parts.length >= 2 && /^(?:src|scripts|data)\//.test(parts[0])) {
      const joined = parts.join("/").replace(/\/+/g, "/");
      if (joined.endsWith(".json") && !joined.includes("${") && joined !== "src/data/supabase-chunk-digests.json" && existsSync(resolve(root, joined))) {
        paths.add(joined);
      }
    }
  }
  return paths;
}

/**
 * Derive per-route runtime JSON snapshot requirements from the static + dynamic
 * module import graph so any file switched from static JSON import to
 * read*JsonSnapshot is verified in its consuming route .nft.json manifests.
 */
export function deriveSnapshotTraceRequirements(root = process.cwd()) {
  root = resolve(root);
  const srcRoot = resolve(root, "src");
  const appRoot = resolve(root, "src/app");
  if (!existsSync(srcRoot) || !existsSync(appRoot)) return new Map();

  const sourceCache = new Map();
  const readSource = (file) => {
    let text = sourceCache.get(file);
    if (text === undefined) {
      text = readFileSync(file, "utf8");
      sourceCache.set(file, text);
    }
    return text;
  };

  const importCache = new Map();
  const getImports = (file) => {
    let resolved = importCache.get(file);
    if (resolved !== undefined) return resolved;
    const src = readSource(file);
    const specs = new Set();
    for (const match of src.matchAll(STATIC_IMPORT_RE)) specs.add(match[1]);
    for (const match of src.matchAll(DYNAMIC_IMPORT_RE)) specs.add(match[1]);
    resolved = [...specs]
      .map((spec) => resolveLocalModule(root, file, spec))
      .filter(Boolean);
    importCache.set(file, resolved);
    return resolved;
  };

  const exportedConstsCache = new Map();
  const getExportedPathConsts = (file) => {
    let map = exportedConstsCache.get(file);
    if (map !== undefined) return map;
    map = new Map();
    const src = readSource(file);
    for (const match of src.matchAll(EXPORTED_PATH_CONST_RE)) {
      const [, name, rel] = match;
      if (rel !== "src/data/supabase-chunk-digests.json" && existsSync(resolve(root, rel))) {
        map.set(name, rel);
      }
    }
    exportedConstsCache.set(file, map);
    return map;
  };

  const moduleSnapshots = new Map();
  const allSrcFiles = walk(srcRoot).filter((file) => /\.(?:ts|tsx|mts|mjs)$/.test(file));
  for (const file of allSrcFiles) {
    const rel = relative(root, file).replaceAll("\\", "/");
    if (rel === "src/lib/data/read-json-snapshot.ts") continue;
    const src = readSource(file);
    if (!SNAPSHOT_READER_RE.test(src)) continue;
    const snaps = extractSnapshotPaths(root, src);
    for (const dep of getImports(file)) {
      for (const [constName, snapPath] of getExportedPathConsts(dep)) {
        if (src.includes(constName)) snaps.add(snapPath);
      }
    }
    if (snaps.size > 0) moduleSnapshots.set(file, [...snaps]);
  }

  const routeFiles = walk(appRoot).filter((file) => /\/(?:page|route|sitemap)\.(?:ts|tsx)$/.test(file));
  const derived = new Map();
  for (const routeFile of routeFiles) {
    const visited = new Set();
    const queue = [routeFile];
    const required = new Set();
    while (queue.length > 0) {
      const current = queue.pop();
      if (visited.has(current)) continue;
      visited.add(current);
      const snaps = moduleSnapshots.get(current);
      if (snaps) {
        for (const snap of snaps) required.add(snap);
      }
      for (const next of getImports(current)) {
        if (!visited.has(next)) queue.push(next);
      }
    }
    if (required.size === 0) continue;
    const relFromApp = relative(appRoot, routeFile).replaceAll("\\", "/");
    const manifestRel = relFromApp === "sitemap.ts"
      ? "sitemap.xml/route.js.nft.json"
      : relFromApp.replace(/\.(?:ts|tsx)$/, ".js.nft.json");
    if (CHILDCARE_NONCONSUMER_ROUTES.has(manifestRel)) {
      for (const file of [...required]) {
        if (isChildcareRuntimeArtifact(file)) required.delete(file);
      }
    }
    if (required.size > 0) {
      derived.set(manifestRel, [...required].sort());
    }
  }
  return derived;
}

/** Check the emitted package, including data opened dynamically at runtime. */
export function checkTrace(root, manifest, required = [], forbidden = [], forbiddenFilePrefixes = []) {
  const trace = JSON.parse(readFileSync(manifest, "utf8"));
  if (trace.version !== 1 || !Array.isArray(trace.files)) {
    throw new Error(`Invalid runtime trace: ${manifest}`);
  }
  const paths = new Set(trace.files.map((file) => resolve(dirname(manifest), file)));
  const files = [...paths].map((file) => relative(root, file).replaceAll("\\", "/"));
  const route = relative(resolve(root, ".next/server/app"), manifest).replaceAll("\\", "/");
  // Intake is verified offline; runtime validates aggregate proofs and row chunks.
  // Childcare remains required below for the routes that publish its data.
  const unexpected = files.filter((file) => /^(tests|docs|research)\//.test(file)
    || file.startsWith("data/source-ledger/elements/")
    || file === "public/downloads/cinque-per-mille-af2024-20260617-58e5fc410ce0.zip"
    || (CHILDCARE_NONCONSUMER_ROUTES.has(route) && isChildcareRuntimeArtifact(file))
    || forbidden.some((prefix) => file.startsWith(`${prefix}/`))
    || forbiddenFilePrefixes.some((prefix) => file.startsWith(prefix)));
  if (unexpected.length) throw new Error(`${relative(root, manifest)} traces unrelated files: ${unexpected.slice(0, 5).join(", ")}`);
  const missing = required.filter((file) => !paths.has(resolve(root, file)));
  if (missing.length) throw new Error(`${relative(root, manifest)} omits runtime files: ${missing.slice(0, 5).join(", ")}`);
  // stat also fails if a trace points at an absent file; normalize before counting.
  return { files: paths.size, bytes: [...paths].reduce((sum, file) => sum + statSync(file).size, 0) };
}

export function checkRuntimeTraces(root = process.cwd()) {
  root = resolve(root);
  const json = (path) => JSON.parse(readFileSync(resolve(root, path), "utf8"));
  const entityFiles = [
    `${ENTITY}/meta.json`,
    ...json(`${ENTITY}/meta.json`).shards.map((shard) => shard.path),
    `${SPEC}/anac-entity-procurement-page.source.json`,
    `${SPEC}/anac-entity-procurement.source.json`,
    `${SPEC}/anac-awardees.source.json`,
  ];
  const cpvSpec = json(`${SPEC}/anac-procurement-cpv.source.json`);
  const cpvFiles = [
    `${CPV}/meta.json`, `${SPEC}/anac-procurement-cpv.source.json`,
    cpvSpec.profiles.path, cpvSpec.sourceLock.path,
    ...json(`${CPV}/meta.json`).shards.map((shard) => `${CPV}/${shard.id}.jsonl.gz`),
  ];
  const operatorMeta = json(`${OPERATOR}/meta.json`);
  const operatorCommonFiles = [
    `${OPERATOR}/meta.json`, `${OPERATOR}/search.jsonl.gz`,
    `${SPEC}/anac-operator-awards-index.source.json`,
    ...(operatorMeta.summaries ? [operatorMeta.summaries.path] : []),
  ];
  const browse = "src/data/generated/anac-operator-browse";
  const operatorBrowseFiles = [
    ...operatorCommonFiles, `${browse}/manifest.json`,
    ...Object.keys(json(`${browse}/manifest.json`).orders).map((order) => `${browse}/${order}.jsonl.gz`),
  ];
  const history = "src/data/generated/anac-operator-history";
  const historyManifest = json(`${history}/manifest.json`);
  const operatorDetailFiles = [
    `${OPERATOR}/meta.json`, `${SPEC}/anac-operator-awards-index.source.json`,
    `${SPEC}/anac-cig-2007-2025.source.json`, `${history}/manifest.json`,
    ...historyManifest.shards.map(shard => `${history}/${shard.id}.jsonl.gz`),
    ...historyManifest.packs.map(pack => `${history}/${pack.id}.pack`),
  ];
  const peers = "src/data/generated/anac-procurement-peers";
  const peerFiles = [
    `${peers}/meta.json`, `${peers}/snapshot.json.gz`, `${SPEC}/anac-procurement-peers.source.json`,
    ...Object.values(json(`${SPEC}/anac-procurement-peers.source.json`).inputs).map((entry) => entry.path),
  ];
  const occupationEntiFiles = [
    "src/data/generated/rgs-conto-annuale-occupazione-ente-index/resolve.json",
    "src/data/generated/rgs-conto-annuale-occupazione-ente-index/by-code.json",
    "src/data/generated/rgs-conto-annuale-occupazione-ente-index/meta.json",
  ];
  const occupationHubFiles = [
    "src/data/generated/rgs-conto-annuale-occupazione-ente-index/summary.json",
    "src/data/generated/rgs-conto-annuale-occupazione-ente-index/search.json",
    "src/data/generated/rgs-conto-annuale-occupazione-ente-index/meta.json",
  ];
  const occupationSummaryFiles = [
    "src/data/generated/rgs-conto-annuale-occupazione-ente-index/summary.json",
    "src/data/generated/rgs-conto-annuale-occupazione-ente-index/meta.json",
  ];
  const occupationDetailFiles = [
    ...occupationSummaryFiles,
    "src/data/generated/rgs-conto-annuale-occupazione-ente-index/shards/manifest.json",
    "src/data/generated/rgs-conto-annuale-occupazione-ente-index/shards/bucket-000.json",
  ];
  const occupationIndexRoot = "src/data/generated/rgs-conto-annuale-occupazione-ente-index";
  const occupationResolveFile = `${occupationIndexRoot}/resolve.json`;
  const occupationByCodeFile = `${occupationIndexRoot}/by-code.json`;
  const occupationSearchFile = `${occupationIndexRoot}/search.json`;
  const occupationSummaryFile = `${occupationIndexRoot}/summary.json`;
  const occupationShardsPrefix = `${occupationIndexRoot}/shards/`;
  const refsMeta = json(`${REFS}/meta.json`);
  const operatorRefsFiles = [`${REFS}/meta.json`, ...refsMeta.shards.map((shard) => shard.path), `${OPERATOR}/meta.json`];
  const comuniRuntimeFiles = [
    ...entityFiles,
    ...operatorRefsFiles,
    "src/data/generated/mim-school-services-municipal.json",
    "src/data/generated/pnrr-childcare.index.json",
  ];
  const municipalityProfileRoot = "src/data/generated/municipality-profile";
  const municipalityProfileFiles = [..."0123456789abcdef"].map((bucket) => `${municipalityProfileRoot}/${bucket}.json.gz`);
  const municipalityProfileRoutes = ["enti/[codice]/page.js.nft.json", "api/enti/[codice]/route.js.nft.json"];
  // The registry decides what the MCP reads: the same files must be packaged.
  const siteDocuments = registryEntries(json("scripts/ci/generated-artifacts.json").artifacts)
    .filter((entry) => entry.kind !== "directory").flatMap((entry) => [entry.path, ...(entry.meta ? [entry.meta] : [])]);
  const requirements = new Map([
    ["api/dati-sito/documenti/[code]/route.js.nft.json", ["scripts/ci/generated-artifacts.json", "src/data/generated/rgs-conto-annuale-occupazione-ente-index/summary.json", ...siteDocuments]],
    ["api/dati-sito/archivi/[code]/route.js.nft.json", [
      ...entityFiles, ...cpvFiles, ...operatorRefsFiles, ...operatorDetailFiles,
      "src/data/generated/investigative-explorer-incarichi.relations.json", "src/data/generated/investigative-explorer-incarichi.search-index.json",
    ]],
    ["enti/[codice]/page.js.nft.json", [...entityFiles, ...cpvFiles, ...occupationEntiFiles, ...municipalityProfileFiles]],
    [municipalityProfileRoutes[1], municipalityProfileFiles],
    ["personale-pa/conto-annuale/page.js.nft.json", occupationHubFiles],
    ["personale-pa/conto-annuale/[codice]/page.js.nft.json", occupationDetailFiles],
    ["snapshot-pages/personale-pa/conto-annuale/page.js.nft.json", occupationHubFiles],
    ["snapshot-pages/personale-pa/conto-annuale/[codice]/page.js.nft.json", occupationDetailFiles],
    ["enti/[codice]/appalti/page.js.nft.json", [...entityFiles, ...cpvFiles, ...operatorRefsFiles]],
    ["enti/[codice]/appalti/confronti/page.js.nft.json", peerFiles],
    ["appalti/operatori/page.js.nft.json", operatorBrowseFiles],
    ["appalti/operatori/[ref]/page.js.nft.json", operatorDetailFiles],
    ["snapshot-pages/operatori/[ref]/page.js.nft.json", operatorDetailFiles],
    ["snapshot-pages/enti/[codice]/[view]/page.js.nft.json", [...entityFiles, ...cpvFiles]],
    ["comuni/page.js.nft.json", comuniRuntimeFiles],
    ["snapshot-pages/comuni/[codice]/page.js.nft.json", comuniRuntimeFiles],
  ]);
  for (const route of SOURCE_METADATA_ROUTES) {
    requirements.set(route, [
      "data/source-ledger/release-proof.json", "data/source-ledger/receipt.json",
      "data/source-ledger/sources.jsonl", "data/source-ledger/dataset-proof.json",
      "src/data/generated/integrated/catalog.json",
    ]);
  }
  for (const [file, routes] of [
    ["integrated/rows/istat-economia-non-osservata-territori.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/mef-patrimonio-beni-2023.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/mef-patrimonio-contratti-2023.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/mef-patrimonio-adempimento-2023.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/mef-patrimonio-fabbricati-fermi-2023.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route", "patrimonio/page", "api/patrimonio/punti/route"]],
    ["integrated/rows/rgs-spesa-statale-regionalizzata-2013.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/rgs-spesa-statale-regionalizzata-2019.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/rgs-spesa-statale-regionalizzata-2022.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/rgs-spesa-statale-regionalizzata-consolidata.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/rgs-spesa-statale-regionalizzata-enti.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/rgs-spesa-statale-regionalizzata-fondi.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/ade-cinque-per-mille-territori-2024.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/arera-entrate-2024-2025.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/arera-spese-2024-2025.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/rgs-conto-annuale-occupazione-tipologia-2010-2024.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/rgs-conto-annuale-occupazione-ente-2010-2024.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["istat-bes-relazioni-2011-2024.data.json", ["api/territori/bes-relazioni/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-bes-politica-2004-2024.data.json", ["api/territori/bes-politica/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-bes-sicurezza-2004-2023.data.json", ["api/territori/bes-sicurezza/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-bes-paesaggio-2004-2023.data.json", ["api/territori/bes-paesaggio/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-bes-servizi-2004-2024.data.json", ["api/territori/bes-servizi/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-bes-ambiente-2004-2023.data.json", ["api/territori/bes-ambiente/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-bes-innovazione-2004-2023.data.json", ["api/territori/bes-innovazione/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-poverta-soglia-assoluta-2005-2024.data.json", ["api/territori/poverta-soglia-assoluta/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-poverta-soglia-relativa-2014-2024.data.json", ["api/territori/poverta-soglia-relativa/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-poverta-regioni-2014-2024.data.json", ["api/territori/poverta-regioni/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["eurostat-arope-2015-2025.data.json", ["api/spese/arope/route", "api/assistant/chat/route", "api/mcp/route", "poverta/page"]],
    ["integrated/rows/eurostat-disuguaglianza-redditi.part-00000.jsonl.gz", ["disuguaglianza/page", "dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/ade-immobili-utilizzo-provincia-2023.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["integrated/rows/ade-immobili-tabelle-2026.part-00000.jsonl.gz", ["dati/[dataset]/page", "api/dati/[dataset]/route"]],
    ["ade-immobili-italia-2026.data.json", ["analisi/immobili-italia-2026/page"]],
    ["ade-immobili-italia-2026.meta.json", ["analisi/immobili-italia-2026/page"]],
    ["pnrr-childcare.index.json", ["opere/page", "coesione/page", "coesione/asili/page", "progetti/[cup]/page", "enti/[codice]/page", "api/enti/[codice]/route", "api/pnrr/asili/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-pensions-2012-2022.data.json", ["spese/pensioni/page", "api/spese/pensioni/route", "fonti/page", "api/assistant/chat/route", "api/mcp/route"]],
    ["istat-pensions-2012-2022.meta.json", ["spese/pensioni/page", "api/spese/pensioni/route", "fonti/page", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2015.json", ["api/spese/opencivitas-2015/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2016.json", ["api/spese/opencivitas-2016/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2017.json", ["api/spese/opencivitas-2017/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2018-amministrazione.json", ["api/spese/opencivitas-2018-amministrazione/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2018-istruzione.json", ["api/spese/opencivitas-2018-istruzione/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2018-polizia.json", ["api/spese/opencivitas-2018-polizia/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2018-rifiuti.json", ["api/spese/opencivitas-2018-rifiuti/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2018-sociale-asili.json", ["api/spese/opencivitas-2018-sociale-asili/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2018-viabilita.json", ["api/spese/opencivitas-2018-viabilita/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2019-amministrazione.json", ["api/spese/opencivitas-2019-amministrazione/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2019-istruzione.json", ["api/spese/opencivitas-2019-istruzione/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2019-polizia.json", ["api/spese/opencivitas-2019-polizia/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2019-rifiuti.json", ["api/spese/opencivitas-2019-rifiuti/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2019-sociale-asili.json", ["api/spese/opencivitas-2019-sociale-asili/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["opencivitas-2019-viabilita.json", ["api/spese/opencivitas-2019-viabilita/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["inps-naspi-2018-2022.data.json", ["fonti/page", "api/lavoro/naspi/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["inps-assegno-unico-2022-2024.data.json", ["fonti/page", "api/famiglia/assegno-unico/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["inps-integrazioni-salariali-2023.data.json", ["fonti/page", "api/lavoro/integrazioni-salariali/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["inps-cig-fondi-solidarieta-2023-2024.data.json", ["fonti/page", "api/lavoro/cig-fondi-solidarieta/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["rna-aiuti-stato.data.json", ["fonti/page", "imprese/aiuti-di-stato/page", "api/imprese/aiuti-di-stato/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["inl-vigilanza-2025.data.json", ["fonti/page", "api/lavoro/vigilanza-inl/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["aifa-spesa-consumi-2022-2025.data.json", ["fonti/page", "api/spese/sanita/farmaci/route", "api/assistant/chat/route", "api/mcp/route"]],
    ["manovra-2027-2029.receipt.json", ["api/assistant/chat/route", "api/mcp/route"]],
    ["manovra-2027-riepilogo.receipt.json", ["api/assistant/chat/route", "api/mcp/route"]],
    ["government-scorecard-page.json", ["governi/confronta/page", "api/governi/dati/route", "api/governi/dati/[download]/route", "esplora/serie/page"]],
  ]) {
    for (const route of routes) {
      const manifest = `${route}.js.nft.json`;
      requirements.set(manifest, [...(requirements.get(manifest) ?? []), `src/data/generated/${file}`]);
    }
  }
  // The ISR wrapper reads the same corpus as the public dataset page.
  // Reuse its requirements so future datasets cannot omit the cached route.
  requirements.set("snapshot-pages/dati/[dataset]/page.js.nft.json",
    [...requirements.get("dati/[dataset]/page.js.nft.json")]);
  // Merge runtime JSON snapshots derived from the module import graph so every
  // route reading disk snapshots via read*JsonSnapshot fails build verification
  // if a file is dropped from its .nft.json trace (including sitemap.xml).
  for (const [manifestRel, files] of deriveSnapshotTraceRequirements(root)) {
    const merged = new Set([...(requirements.get(manifestRel) ?? []), ...files]);
    requirements.set(manifestRel, [...merged]);
  }
  const corpusRows = "src/data/generated/integrated/rows/";
  const supabaseBuild = process.env.DVNS_DATA_BACKEND === "supabase";
  const archiveBuild = process.env.DVNS_HEAVY_DATA_BACKEND === "supabase";
  const archivePayload = (file) => archiveBuild && (
    file.startsWith(`${history}/`) && /(?:\.jsonl\.gz|\.pack)$/.test(file)
    || /^src\/data\/generated\/medical-device-spending-index\/(?:aggregates\.json|details\.jsonl)\.gz$/.test(file)
  );
  const omitted = (file) => supabaseBuild && file.startsWith(corpusRows) || archivePayload(file);
  if (supabaseBuild || archiveBuild) {
    for (const [route, files] of requirements) {
      const kept = files.filter((file) => !omitted(file));
      if (supabaseBuild && files.some((file) => file.startsWith(corpusRows))) {
        kept.push("src/data/supabase-chunk-digests.json");
      }
      requirements.set(route, kept);
    }
    for (const manifest of walk(resolve(root, ".next")).filter((path) => path.endsWith(".nft.json"))) {
      const { files } = JSON.parse(readFileSync(manifest, "utf8"));
      if (files.some((file) => omitted(relative(root, resolve(dirname(manifest), file)).replaceAll("\\", "/")))) {
        throw new Error(`Supabase build traces omitted filesystem data: ${relative(root, manifest)}`);
      }
    }
  }
  const appRoot = resolve(root, ".next/server/app");
  const results = [];
  for (const manifest of walk(appRoot).filter((path) => path.endsWith(".nft.json"))) {
    const route = relative(appRoot, manifest).replaceAll("\\", "/");
    const entityRoute = route.startsWith("enti/") || route.startsWith("api/enti/")
      || route.startsWith("comuni/") || route.startsWith("snapshot-pages/comuni/");
    const forbidden = route.startsWith("appalti/operatori/") ? [ENTITY, CPV] : [];
    if (!municipalityProfileRoutes.includes(route) && route !== "api/dati-sito/documenti/[code]/route.js.nft.json") forbidden.push(municipalityProfileRoot);
    if (!["appalti/operatori/[ref]/page.js.nft.json", "snapshot-pages/operatori/[ref]/page.js.nft.json", "api/dati-sito/archivi/[code]/route.js.nft.json"].includes(route)) forbidden.push(history);
    if (["comuni/page.js.nft.json", "snapshot-pages/comuni/[codice]/page.js.nft.json"].includes(route)) {
      forbidden.push("src/data/generated/integrated/rows", "data/source-ledger");
    }
    if (route === "mcp/page.js.nft.json") forbidden.push(ENTITY, CPV, `${OPERATOR}/operators`, "src/data/generated/integrated/rows");
    if (ROUTES_WITHOUT_INTEGRATED_ROWS.has(route) && !INTEGRATED_ROW_HOME_ROUTES.has(route)) {
      forbidden.push("src/data/generated/integrated/rows");
    }
    if (
      route === "api/assistant/chat/route.js.nft.json"
      || route === "api/assistant/route.js.nft.json"
      || route === "api/mcp/route.js.nft.json"
    ) {
      forbidden.push(`${OPERATOR}/operators`, "src/data/generated/medical-device-spending-index");
    }
    if (route.startsWith("appalti/operatori/")) forbidden.push(`${OPERATOR}/operators`);
    if (HISTORY_ROUTES.has(route) || route === "fonti/stato/page.js.nft.json"
      || route === "api/fonti/stato/route.js.nft.json") {
      forbidden.push("data/source-ledger", "src/data/generated/integrated", OPERATOR, ENTITY, CPV);
    }
    if (SOURCE_METADATA_ROUTES.has(route)) forbidden.push("src/data/generated/integrated/rows");
    // The editorial summaries ship with the code; the raw datasets belong to the public data routes.
    if (route === "spese/sanita/page.js.nft.json" || route === "analisi/immobili-italia-2026/page.js.nft.json") {
      forbidden.push("src/data/generated/integrated/rows");
    }
    // Medical row shards are forbidden on every route, including corpus homes.
    const forbiddenFilePrefixes = [...MEDICAL_DEVICE_ROW_PREFIXES];
    // Entity routes may read only the national index meta.json, to verify the
    // crosswalk pin; operator payloads, search and summaries stay out.
    if (entityRoute) forbiddenFilePrefixes.push(`${OPERATOR}/operators`, `${OPERATOR}/search.jsonl.gz`, `${OPERATOR}/summaries.json`);
    if (["appalti/operatori/[ref]/page.js.nft.json", "snapshot-pages/operatori/[ref]/page.js.nft.json"].includes(route)) {
      forbidden.push(browse);
      forbiddenFilePrefixes.push(`${OPERATOR}/search.jsonl.gz`, `${OPERATOR}/summaries.json`);
    }
    if (
      route === "personale-pa/conto-annuale/page.js.nft.json"
      || route === "snapshot-pages/personale-pa/conto-annuale/page.js.nft.json"
    ) {
      forbiddenFilePrefixes.push(occupationResolveFile, occupationByCodeFile, occupationShardsPrefix);
    }
    if (
      route === "personale-pa/conto-annuale/[codice]/page.js.nft.json"
      || route === "snapshot-pages/personale-pa/conto-annuale/[codice]/page.js.nft.json"
    ) {
      forbiddenFilePrefixes.push(occupationResolveFile, occupationByCodeFile, occupationSearchFile);
    }
    if (route === "enti/[codice]/page.js.nft.json") {
      forbiddenFilePrefixes.push(occupationShardsPrefix, occupationSummaryFile, occupationSearchFile);
    }
    const result = { route, ...checkTrace(root, manifest, requirements.get(route), forbidden, forbiddenFilePrefixes) };
    // New data grows this route by itself: stop before the hosting limit of 250 MB does.
    if (route === "api/dati-sito/documenti/[code]/route.js.nft.json" && result.bytes > 200 * 1024 * 1024) {
      throw new Error(`${route}: ${(result.bytes / 1024 / 1024).toFixed(0)} MiB. Mark the largest artifacts "only" in the registry or give them a reader in site-data/archives.ts.`);
    }
    results.push(result);
    requirements.delete(route);
  }
  if (requirements.size) throw new Error(`Missing runtime traces: ${[...requirements.keys()].join(", ")}`);
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const results = checkRuntimeTraces();
  console.log(`Runtime traces: ${results.length} checked; required ANAC artifacts present; no tests, docs or research bundled.`);
  for (const result of results.filter(({ route }) =>
    /^(enti\/\[codice\]|appalti\/operatori|personale-pa\/conto-annuale|snapshot-pages\/personale-pa\/conto-annuale)/.test(route))) {
    console.log(`${result.route}: ${result.files} files, ${(result.bytes / 1024 / 1024).toFixed(1)} MiB`);
  }
}
