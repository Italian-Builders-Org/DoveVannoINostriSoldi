#!/usr/bin/env node
// Verified copy of the /stato views, served only while OpenBDAP is down.
//
// Runs the same getStateSpendingSnapshot used by the page against live
// OpenBDAP, records URL, bytes and SHA-256 of every file read, validates the
// result with the fail-closed contract, and writes the payload (gitignored,
// imported into dvns_snapshots) plus the committed receipt.
//
//   node --experimental-strip-types --import ./tests/helpers/register-ts-alias.mjs \
//     scripts/etl/openbdap_state_payments_snapshot.mjs --write --code-sha SHA [--year 2025]
//   ... --check   validates the local payload against the receipt

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { getStateSpendingSnapshot } from "../../src/lib/bdap-payments.ts";
import {
  assertStateSpendingSnapshotArtifact,
  stateSnapshotViewKey,
} from "../../src/lib/data/state-spending-snapshot-artifact.ts";

const PAYLOAD_PATH = "src/data/generated/openbdap-state-payments.json";
const RECEIPT_PATH = "src/data/generated/openbdap-state-payments.receipt.json";
const OPENBDAP_HOST = "bdap-opendata.rgs.mef.gov.it";

function valueAfter(flag) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

if (process.argv.includes("--check")) {
  const receipt = JSON.parse(readFileSync(resolve(RECEIPT_PATH), "utf8"));
  const bytes = readFileSync(resolve(PAYLOAD_PATH));
  if (bytes.length !== receipt.sourceBytes || sha256(bytes) !== receipt.sourceSha256) {
    throw new Error("Payload spese dello Stato divergente dal receipt");
  }
  assertStateSpendingSnapshotArtifact(JSON.parse(bytes.toString("utf8")));
  console.log(`Snapshot spese dello Stato valido: ${PAYLOAD_PATH}`);
  process.exit(0);
}

const codeSha = valueAfter("--code-sha");
if (!process.argv.includes("--write") || !codeSha || !/^[0-9a-f]{40}$/u.test(codeSha)) {
  throw new Error("Uso: --write --code-sha SHA40 [--year YYYY ...], oppure --check");
}
const years = process.argv
  .flatMap((arg, index) => (process.argv[index - 1] === "--year" ? [Number(arg)] : []));
if (years.some((year) => !Number.isSafeInteger(year))) throw new Error("--year non valido");

// Every OpenBDAP response is hashed as read, so the receipt names the exact
// files behind the published totals.
const sourceFiles = new Map();
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const response = await originalFetch(input, init);
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname !== OPENBDAP_HOST) return response;
  const bytes = Buffer.from(await response.arrayBuffer());
  sourceFiles.set(url.href, { url: url.href, sha256: sha256(bytes), bytes: bytes.length });
  return new Response(bytes, { status: response.status, statusText: response.statusText, headers: response.headers });
};

const views = {};
for (const selection of [{}, ...years.map((year) => ({ year }))]) {
  views[stateSnapshotViewKey(selection)] = await getStateSpendingSnapshot(selection);
}
globalThis.fetch = originalFetch;

const artifact = assertStateSpendingSnapshotArtifact({
  schemaVersion: 1,
  acquiredAt: new Date().toISOString(),
  source: { owner: "Ragioneria Generale dello Stato", platform: "OpenBDAP", host: OPENBDAP_HOST },
  views,
  sourceFiles: [...sourceFiles.values()].filter((file) => file.bytes > 0).sort((a, b) => a.url.localeCompare(b.url)),
});
const payload = Buffer.from(`${JSON.stringify(artifact)}\n`, "utf8");
writeFileSync(resolve(PAYLOAD_PATH), payload);
writeFileSync(resolve(RECEIPT_PATH), `${JSON.stringify({
  schemaVersion: 1,
  documentPath: PAYLOAD_PATH,
  codeSha,
  sourceSha256: sha256(payload),
  sourceBytes: payload.length,
  version: `openbdap-state-payments-${artifact.acquiredAt.slice(0, 10)}`,
}, null, 2)}\n`);
console.log(`Viste: ${Object.keys(views).join(", ")}; file sorgente: ${sourceFiles.size}; ${payload.length} byte`);
