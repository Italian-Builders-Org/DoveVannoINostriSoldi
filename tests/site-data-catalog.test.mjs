import "./helpers/register-ts-alias.mjs";

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import test from "node:test";

const { DATASET_IDS, resolveDatasetQuery } = await import("../src/lib/mcp/catalog.ts");
const { mcpQuerySchema } = await import("../src/lib/mcp/query-schema.ts");
const { siteCatalogRows, siteFileEntries } = await import("../src/lib/site-data/catalog.ts");
const { CONTENT_FOLDERS, isNotData, registryEntries, siteDataRuntimeFiles } = await import("../src/lib/site-data/files.ts");
const { ARCHIVES, STORES } = await import("../src/lib/site-data/sources.ts");
const { artifacts } = JSON.parse(readFileSync("scripts/ci/generated-artifacts.json", "utf8"));

const walk = (path) => readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
  const child = join(path, entry.name);
  return entry.isDirectory() ? walk(child) : [child.replaceAll("\\", "/")];
});

/** Registered for CI, but not data a visitor can read: why each one is absent. */
const NOT_PUBLISHED = new Map([
  ["source-ledger-proofs", "prove di integrità delle fonti, già dietro spesa_pa_dettaglio"],
  ["arera-bilanci-source", "fixture dei test; i dati sono arera-entrate e arera-spese nel corpus"],
  ["ade-cinque-per-mille-source", "fixture dei test; i dati sono nel corpus e in ade_cinque_per_mille"],
]);
/** Large archives answered by a reader of their own in site-data/archives.ts. */
const ARCHIVE_ARTIFACTS = new Set([
  "anac-entity-procurement-page", "anac-entity-operator-refs", "anac-procurement-cpv", "anac-operator-history",
  "investigative-explorer-incarichi", "comuni-map", "comuni-map-flows", "ritardi-treni", "ritardi-treni-base",
]);

test("ogni file pubblicato è raggiungibile dall'MCP o dichiara il dataset che lo serve", () => {
  const missing = artifacts.filter((artifact) => {
    if (NOT_PUBLISHED.has(artifact.id)) return false;
    if (artifact.mcp?.only) return artifact.mcp.dataset === "dati_sito" ? !ARCHIVE_ARTIFACTS.has(artifact.id) : false;
    if (registryEntries([artifact]).length > 0) return false;
    return !artifact.files.every((file) => CONTENT_FOLDERS.includes(dirname(file)));
  });
  assert.deepEqual(missing.map((artifact) => artifact.id), [], "file registrati che l'MCP non mostra: usa un formato JSON leggibile oppure indica mcp.dataset nel registro");
  for (const { id, mcp } of artifacts) if (mcp) assert.ok(DATASET_IDS.includes(mcp.dataset), `${id}: dataset ${mcp.dataset} inesistente`);
});

test("un file registrato domani compare senza altre modifiche, con lo stesso codice anche nel pacchetto online", () => {
  const added = [
    { id: "nuovo", owner: "Studio nuovo", files: ["src/data/generated/studio-nuovo-2028.receipt.json"] },
    { id: "coppia", owner: "Tabella nuova", files: ["src/data/generated/tabella-nuova.data.json", "src/data/generated/tabella-nuova.meta.json"] },
  ];
  const [receipt, table] = registryEntries(added);
  assert.deepEqual([receipt.code, receipt.kind, receipt.title], ["studio-nuovo-2028", "receipt", "Studio nuovo"]);
  assert.deepEqual([table.code, table.meta], ["tabella-nuova", "src/data/generated/tabella-nuova.meta.json"]);
  const packaged = siteDataRuntimeFiles(added);
  for (const file of added.flatMap((artifact) => artifact.files)) assert.ok(packaged.includes(file), file);
});

test("i file delle pagine fuori dal registro restano nelle cartelle lette dall'MCP", () => {
  const registered = new Set(artifacts.flatMap((artifact) => artifact.files));
  const known = (file) => registered.has(file) || isNotData(file) || CONTENT_FOLDERS.includes(dirname(file))
    // The live bus map (its timetable has no declared licence; positions have their own MCP tool), an older edition of a study, and what archives.ts reads.
    // The dictionaries of the English version hold sentences of the pages, not data.
    || file.startsWith("public/i18n/en/") || file.startsWith("public/mappe/mobilita/roma/") || file.startsWith("public/studi/dai-fondi-ai-posti/v1.2/") || file.startsWith("public/mappe/comuni/") || file.startsWith("public/mappe/treni/") || file.startsWith("public/mappe/mobilita/explorer/cities/");
  const files = [...walk("src/content"), ...walk("public"), ...readdirSync("src/data").map((name) => `src/data/${name}`), ...walk("src/data/editorial-snapshots")];
  assert.deepEqual(files.filter((file) => /\.(?:jsonl?(?:\.gz)?|csv)$/u.test(file) && !known(file)), []);
  // A report kept in two folders is listed once, so the two copies must agree.
  for (const name of readdirSync("src/content/reports")) {
    if (readdirSync("public/data/reports").includes(name)) assert.deepEqual(readFileSync(`src/content/reports/${name}`), readFileSync(`public/data/reports/${name}`), name);
  }
});

test("ogni lettura dal database è dietro un documento registrato, un dataset o un codice del sito", () => {
  const stores = new Map([
    ["src/lib/corte-dei-conti-store.ts", "corte-dei-conti"],
    ["src/lib/dvns-law-store.ts", "dvns-law"],
    ["src/lib/appalti-concorrenza-store.ts", "appalti-concorrenza"],
    ["src/lib/parlamentari-redditi-store.ts", "parlamentari-redditi"],
    ["src/lib/data/anac-operator-history.ts", "fornitore-storico"],
  ]);
  const served = new Set([
    "src/lib/state-spending-snapshot-store.ts", "src/lib/integrated-supabase-reader.ts", "src/lib/integrated-sources.ts", "src/lib/medical-device-spending.ts",
    // Shared plumbing, and the private list of people waiting for a feature.
    "src/lib/receipt-document-store.ts", "src/lib/data/supabase-archive-range.ts", "src/lib/site-data/internal-access.ts", "src/app/api/dvns-law/lista-attesa/route.ts",
  ]);
  // Temporary deferral, for this one store only: at the owner's request the MCP server stays
  // untouched in the PR that launches DVNS Appalti, and its data will be exposed in a separate PR.
  // Remove this entry there and map the store in `stores`.
  const deferred = new Set(["src/lib/dvns-appalti-store.ts"]);
  for (const file of deferred) assert.ok(!stores.has(file) && !served.has(file), `${file}: è già nell'MCP, togli il rinvio`);
  const codes = new Set(siteCatalogRows().map((row) => row.codice));
  const receipts = new Set([...siteFileEntries().values()].filter((entry) => entry.kind === "receipt").map((entry) => entry.path.split("/").at(-1)));
  const readers = [...walk("src/lib"), ...walk("src/app")].filter((file) => /\.tsx?$/u.test(file) && /snapshot-database"|supabase-archive-range"|createReceiptDocumentStore/u.test(readFileSync(file, "utf8")));
  const missing = readers.filter((file) => {
    if (served.has(file) || deferred.has(file)) return false;
    if (stores.has(file)) return !codes.has(stores.get(file));
    if (file === "src/lib/site-data/documents.ts") return false;
    const named = readFileSync(file, "utf8").match(/[a-z0-9-]+\.receipt\.json/gu) ?? [];
    return named.length === 0 || named.some((name) => !receipts.has(name));
  });
  assert.deepEqual(missing, []);
});

test("codici unici, chiari e senza riferimenti interni", () => {
  const rows = siteCatalogRows();
  assert.equal(new Set(rows.map((row) => row.codice)).size, rows.length);
  const corpus = new Set(JSON.parse(readFileSync("src/data/generated/integrated/catalog.json", "utf8")).datasets.map((row) => row.id));
  for (const row of rows) {
    assert.match(row.codice, /^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
    assert.ok(!corpus.has(row.codice), `${row.codice}: codice già usato dal corpus`);
    assert.ok(!DATASET_IDS.includes(row.codice.replaceAll("-", "_")) || row.dataset || siteFileEntries().get(row.codice)?.path.startsWith("src/data/editorial-snapshots/"), `${row.codice}: stesso nome di un dataset`);
    assert.doesNotMatch(JSON.stringify(row), /supabase|trustModel|scripts\/|src\//iu);
  }
  assert.ok(ARCHIVES.length + STORES.length < rows.length);
  // The reader opens each file on request: none may be a surprise in memory.
  for (const entry of siteFileEntries().values()) {
    if (entry.kind === "directory") continue;
    assert.ok(statSync(entry.path).size < 24 * 1024 * 1024, relative(".", entry.path));
  }
});

test("un client con l'elenco vecchio arriva ai dati nuovi", () => {
  // Claude and ChatGPT validate against a remembered schema: the id is free text.
  const parsed = mcpQuerySchema.parse({ dataset: "dataset-aggiunto-domani", limit: 5 });
  assert.deepEqual(resolveDatasetQuery(parsed), { dataset: "dati_sito", code: "dataset-aggiunto-domani", limit: 5 });
  assert.deepEqual(resolveDatasetQuery({ dataset: "siope_comuni", query: "Roma" }), { dataset: "siope_comuni", query: "Roma" });
  assert.throws(() => resolveDatasetQuery({ dataset: "inesistente", code: "x" }), /dati_sito/u);
  assert.throws(() => mcpQuerySchema.parse({ dataset: "x", sconosciuto: 1 }));
});
