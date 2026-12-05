import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { database, databaseConnectionUrl } from "@/lib/snapshot-database";
import { assertMobilityReportsSnapshot, type MobilityReportsSnapshot } from "@/lib/rapporti-mobilita";

/**
 * Same pattern as the amendments and Bilancio in Breve snapshots: only the
 * receipt is versioned, the payload lives in dvns_snapshots. A
 * payload is accepted only when bytes and SHA-256 match the receipt, from the
 * database first and from the local ETL output otherwise.
 */
type Receipt = { documentPath: string; codeSha: string; sourceSha256: string; sourceBytes: number };

const RECEIPT_PATH = "src/data/generated/rapporti-mobilita.receipt.json";
const PAYLOAD_PATH = "src/data/generated/rapporti-mobilita.json";

export class MobilityReportsUnavailableError extends Error {
  constructor() {
    super("rapporti sulla mobilità non disponibile in questo ambiente.");
    this.name = "MobilityReportsUnavailableError";
  }
}

/** A payload that exists but does not match the receipt or the contract: never shown. */
class MobilityReportsInvalidError extends Error {}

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
    throw new MobilityReportsInvalidError("Receipt rapporti sulla mobilità non valido.");
  }
  return { documentPath: PAYLOAD_PATH, codeSha: row.codeSha, sourceSha256: row.sourceSha256, sourceBytes: row.sourceBytes as number };
}

function parse(payload: unknown): MobilityReportsSnapshot {
  try {
    return assertMobilityReportsSnapshot(payload);
  } catch (error) {
    throw new MobilityReportsInvalidError(error instanceof Error ? error.message : "Snapshot rapporti sulla mobilità non valido.");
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

async function readDatabasePayload(receipt: Receipt): Promise<MobilityReportsSnapshot> {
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
    throw new MobilityReportsInvalidError("Snapshot rapporti sulla mobilità assente o divergente dal receipt.");
  }
  return parse(row.payload);
}

async function readLocalPayload(receipt: Receipt): Promise<MobilityReportsSnapshot> {
  let bytes: Buffer;
  try {
    bytes = await readFile(join(process.cwd(), PAYLOAD_PATH));
  } catch {
    throw new MobilityReportsUnavailableError();
  }
  if (bytes.length !== receipt.sourceBytes || createHash("sha256").update(bytes).digest("hex") !== receipt.sourceSha256) {
    throw new MobilityReportsInvalidError("Snapshot rapporti sulla mobilità locale divergente dal receipt.");
  }
  return parse(JSON.parse(bytes.toString("utf8")));
}

async function resolveView(): Promise<MobilityReportsSnapshot> {
  try {
    const receipt = assertReceipt(JSON.parse(await readFile(join(process.cwd(), RECEIPT_PATH), "utf8")));
    if (databaseConfigured()) {
      try {
        return await readDatabasePayload(receipt);
      } catch (error) {
        if (error instanceof MobilityReportsInvalidError) throw error;
        // Connection or timeout: the receipt-pinned local file is an equivalent source.
        return await readLocalPayload(receipt);
      }
    }
    return await readLocalPayload(receipt);
  } catch (error) {
    if (error instanceof MobilityReportsUnavailableError) throw error;
    console.error("rapporti-mobilita: snapshot rifiutato", error instanceof Error ? error.message : error);
    throw new MobilityReportsUnavailableError();
  }
}

let cached: MobilityReportsSnapshot | undefined;
let inflight: Promise<MobilityReportsSnapshot> | undefined;

/** One read per instance. A failure is not cached: the next request tries again. */
export function loadMobilityReports(): Promise<MobilityReportsSnapshot> {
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
