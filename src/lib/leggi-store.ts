import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { database, databaseConnectionUrl } from "@/lib/snapshot-database";
import { assertLeggiSnapshot, type LeggiSnapshot } from "@/lib/leggi";

/**
 * Same pattern as the amendments and Bilancio in Breve snapshots: only the
 * receipt is versioned, the payload lives in dvns_snapshots. A
 * payload is accepted only when bytes and SHA-256 match the receipt, from the
 * database first and from the local ETL output otherwise.
 */
type Receipt = { documentPath: string; codeSha: string; sourceSha256: string; sourceBytes: number };

const RECEIPT_PATH = "src/data/generated/leggi.receipt.json";
const PAYLOAD_PATH = "src/data/generated/leggi.json";

export class LeggiUnavailableError extends Error {
  constructor() {
    super("studio sulle leggi non disponibile in questo ambiente.");
    this.name = "LeggiUnavailableError";
  }
}

/** A payload that exists but does not match the receipt or the contract: never shown. */
class LeggiInvalidError extends Error {}

function assertReceipt(value: unknown): Receipt {
  const row = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  if (
    row.schemaVersion !== 1 ||
    row.documentPath !== PAYLOAD_PATH ||
    typeof row.codeSha !== "string" ||
    !/^[0-9a-f]{40}$/u.test(row.codeSha) ||
    typeof row.sourceSha256 !== "string" ||
    !/^[0-9a-f]{64}$/u.test(row.sourceSha256) ||
    !Number.isSafeInteger(row.sourceBytes) ||
    (row.sourceBytes as number) <= 0
  ) {
    throw new LeggiInvalidError("Receipt leggi non valido.");
  }
  return { documentPath: PAYLOAD_PATH, codeSha: row.codeSha, sourceSha256: row.sourceSha256, sourceBytes: row.sourceBytes as number };
}

function parse(payload: unknown): LeggiSnapshot {
  try {
    return assertLeggiSnapshot(payload);
  } catch (error) {
    throw new LeggiInvalidError(error instanceof Error ? error.message : "Snapshot leggi non valido.");
  }
}

function databaseConfigured(): boolean {
  try {
    databaseConnectionUrl();
    return true;
  } catch {
    return false;
  }
}

async function readDatabasePayload(receipt: Receipt): Promise<LeggiSnapshot> {
  const sql = database();
  const rows = await sql.begin("read only", async (tx) => {
    await tx`set local statement_timeout = '10s'`;
    await tx`set local lock_timeout = '2s'`;
    return tx<{ payload: unknown; source_sha256: string; source_bytes: number | string }[]>`
      select d.payload, f.source_sha256, f.source_bytes
      from dvns_snapshots.documents d
      join dvns_snapshots.files f using (code_sha, path)
      where d.code_sha = ${receipt.codeSha}
        and d.path = ${receipt.documentPath}
      limit 1`;
  });
  const row = rows[0];
  if (!row || row.source_sha256 !== receipt.sourceSha256 || Number(row.source_bytes) !== receipt.sourceBytes) {
    throw new LeggiInvalidError("Snapshot leggi assente o divergente dal receipt.");
  }
  return parse(row.payload);
}

async function readLocalPayload(receipt: Receipt): Promise<LeggiSnapshot> {
  let bytes: Buffer;
  try {
    bytes = await readFile(join(process.cwd(), PAYLOAD_PATH));
  } catch {
    throw new LeggiUnavailableError();
  }
  if (bytes.length !== receipt.sourceBytes || createHash("sha256").update(bytes).digest("hex") !== receipt.sourceSha256) {
    throw new LeggiInvalidError("Snapshot leggi locale divergente dal receipt.");
  }
  return parse(JSON.parse(bytes.toString("utf8")));
}

async function resolveView(): Promise<LeggiSnapshot> {
  try {
    const receipt = assertReceipt(JSON.parse(await readFile(join(process.cwd(), RECEIPT_PATH), "utf8")));
    if (databaseConfigured()) {
      try {
        return await readDatabasePayload(receipt);
      } catch (error) {
        if (error instanceof LeggiInvalidError) throw error;
        // Connection or timeout: the receipt-pinned local file is an equivalent source.
        return await readLocalPayload(receipt);
      }
    }
    return await readLocalPayload(receipt);
  } catch (error) {
    if (error instanceof LeggiUnavailableError) throw error;
    console.error("leggi: snapshot rifiutato", error instanceof Error ? error.message : error);
    throw new LeggiUnavailableError();
  }
}

let cached: LeggiSnapshot | undefined;
let inflight: Promise<LeggiSnapshot> | undefined;

/** One read per instance. A failure is not cached: the next request tries again. */
export function loadLeggi(): Promise<LeggiSnapshot> {
  if (cached) return Promise.resolve(cached);
  inflight ??= resolveView()
    .then((result) => {
      cached = result;
      return result;
    })
    .finally(() => {
      inflight = undefined;
    });
  return inflight;
}
