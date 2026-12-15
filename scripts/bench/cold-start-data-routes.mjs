#!/usr/bin/env node
/**
 * Cold-start read path for /api/esplora and /api/pnrr/asili (local Node, same artifacts as serverless).
 */
import { performance } from "node:perf_hooks";
import { statSync } from "node:fs";
import { join } from "node:path";

import "../../tests/helpers/register-ts-alias.mjs";

function bytes(path) {
  return statSync(join(process.cwd(), path)).size;
}

async function measureEsplora() {
  const files = {
    legacy: bytes("src/data/generated/investigative-explorer-incarichi.json"),
    relations: bytes("src/data/generated/investigative-explorer-incarichi.relations.json"),
    index: bytes("src/data/generated/investigative-explorer-incarichi.search-index.json"),
  };
  const mem0 = process.memoryUsage().rss;
  const t0 = performance.now();
  const { loadExplorerSearchIndex, searchExplorer } = await import(
    "../../src/lib/investigative-explorer.ts"
  );
  const idx = loadExplorerSearchIndex();
  const t1 = performance.now();
  const results = searchExplorer(idx, "ROSSI", 50);
  const t2 = performance.now();
  const mem1 = process.memoryUsage().rss;
  return {
    files,
    loadMs: +(t1 - t0).toFixed(1),
    searchMs: +(t2 - t1).toFixed(1),
    results: results.length,
    rssDeltaMb: +((mem1 - mem0) / 1048576).toFixed(1),
  };
}

async function measurePnrr() {
  const files = {
    legacy: bytes("src/data/generated/pnrr-childcare.data.json"),
    index: bytes("src/data/generated/pnrr-childcare.index.json"),
  };
  const mem0 = process.memoryUsage().rss;
  const t0 = performance.now();
  const { queryPnrrChildcare } = await import("../../src/lib/pnrr-childcare-snapshot.ts");
  const t1 = performance.now();
  const result = queryPnrrChildcare({ region: "Lazio", limit: 7 });
  const t2 = performance.now();
  const mem1 = process.memoryUsage().rss;
  return {
    files,
    loadMs: +(t1 - t0).toFixed(1),
    queryMs: +(t2 - t1).toFixed(1),
    total: result.pagination.total,
    rssDeltaMb: +((mem1 - mem0) / 1048576).toFixed(1),
  };
}

console.log(
  JSON.stringify(
    {
      node: process.version,
      esplora: await measureEsplora(),
      pnrrAsili: await measurePnrr(),
    },
    null,
    2,
  ),
);