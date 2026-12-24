import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  assertComuniRiscossioneSnapshot,
  type ComuniRiscossioneSnapshot,
} from "@/lib/comuni-riscossione-contract";
import { database, databaseConnectionUrl } from "@/lib/snapshot-database";

type Receipt = {
  documentPath: string;
  codeSha: string;
  sourceSha256: string;
  sourceBytes: number;
  version: string;
};

export const RECEIPT_PATH = "src/data/generated/comuni-riscossione.receipt.json";
export const PAYLOAD_PATH = "src/data/generated/comuni-riscossione.json";

export class ComuniRiscossioneUnavailableError extends Error {
  constructor() {
    super("Dati di riscossione comunale non disponibili in questo ambiente.");
    this.name = "ComuniRiscossioneUnavailableError";
  }
}

class ComuniRiscossioneInvalidError extends Error {}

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
    (row.sourceBytes as number) <= 0 ||
    typeof row.version !== "string"
  ) {
    throw new ComuniRiscossioneInvalidError("Receipt riscossione comunale non valido.");
  }
  return {
    documentPath: PAYLOAD_PATH,
    codeSha: row.codeSha,
    sourceSha256: row.sourceSha256,
    sourceBytes: row.sourceBytes as number,
    version: row.version,
  };
}

function parse(payload: unknown): ComuniRiscossioneSnapshot {
  try {
    return assertComuniRiscossioneSnapshot(payload);
  } catch (error) {
    throw new ComuniRiscossioneInvalidError(
      error instanceof Error ? error.message : "Snapshot riscossione comunale non valido.",
    );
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

async function readDatabaseDocument(receipt: Receipt): Promise<ComuniRiscossioneSnapshot> {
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
    throw new ComuniRiscossioneInvalidError("Snapshot riscossione assente o divergente dal receipt.");
  }
  return parse(row.payload);
}

async function readLocalPayload(receipt: Receipt): Promise<ComuniRiscossioneSnapshot> {
  let bytes: Buffer;
  try {
    bytes = await readFile(join(process.cwd(), PAYLOAD_PATH));
  } catch {
    throw new ComuniRiscossioneUnavailableError();
  }
  if (bytes.length !== receipt.sourceBytes || createHash("sha256").update(bytes).digest("hex") !== receipt.sourceSha256) {
    throw new ComuniRiscossioneInvalidError("Snapshot locale divergente dal receipt.");
  }
  return parse(JSON.parse(bytes.toString("utf8")));
}

async function resolveSnapshot(): Promise<ComuniRiscossioneSnapshot> {
  const receipt = assertReceipt(JSON.parse(await readFile(join(process.cwd(), RECEIPT_PATH), "utf8")));
  if (databaseConfigured()) {
    try {
      return await readDatabaseDocument(receipt);
    } catch (error) {
      if (error instanceof ComuniRiscossioneInvalidError) throw error;
      return readLocalPayload(receipt);
    }
  }
  return readLocalPayload(receipt);
}

let cached: ComuniRiscossioneSnapshot | undefined;
let inflight: Promise<ComuniRiscossioneSnapshot> | undefined;

export function loadComuniRiscossione(): Promise<ComuniRiscossioneSnapshot> {
  if (cached) return Promise.resolve(cached);
  inflight ??= resolveSnapshot()
    .then((result) => {
      cached = result;
      return result;
    })
    .catch((error) => {
      if (error instanceof ComuniRiscossioneUnavailableError) throw error;
      console.error("comuni-riscossione: lettura rifiutata", error instanceof Error ? error.message : error);
      throw new ComuniRiscossioneUnavailableError();
    })
    .finally(() => {
      inflight = undefined;
    });
  return inflight;
}