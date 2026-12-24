import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  assertSimulatoriSpesaAlternativaSnapshot,
  type SimulatoriSpesaAlternativaSnapshot,
} from "@/lib/simulatori/spesa-alternativa-contract";
import { database, databaseConnectionUrl } from "@/lib/snapshot-database";

type Receipt = {
  documentPath: string;
  codeSha: string;
  sourceSha256: string;
  sourceBytes: number;
  version: string;
};

export const RECEIPT_PATH = "src/data/generated/simulatori-spesa-alternativa.receipt.json";
export const PAYLOAD_PATH = "src/data/generated/simulatori-spesa-alternativa.json";

export class SimulatoriSpesaAlternativaUnavailableError extends Error {
  constructor() {
    super("Dati del simulatore di equivalenze non disponibili in questo ambiente.");
    this.name = "SimulatoriSpesaAlternativaUnavailableError";
  }
}

class SimulatoriSpesaAlternativaInvalidError extends Error {}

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
    throw new SimulatoriSpesaAlternativaInvalidError("Receipt simulatore equivalenze non valido.");
  }
  return {
    documentPath: PAYLOAD_PATH,
    codeSha: row.codeSha,
    sourceSha256: row.sourceSha256,
    sourceBytes: row.sourceBytes as number,
    version: row.version,
  };
}

function parse(payload: unknown): SimulatoriSpesaAlternativaSnapshot {
  try {
    return assertSimulatoriSpesaAlternativaSnapshot(payload);
  } catch (error) {
    throw new SimulatoriSpesaAlternativaInvalidError(
      error instanceof Error ? error.message : "Snapshot simulatore equivalenze non valido.",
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

async function readDatabaseDocument(receipt: Receipt): Promise<SimulatoriSpesaAlternativaSnapshot> {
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
    throw new SimulatoriSpesaAlternativaInvalidError("Snapshot equivalenze assente o divergente dal receipt.");
  }
  return parse(row.payload);
}

async function readLocalPayload(receipt: Receipt): Promise<SimulatoriSpesaAlternativaSnapshot> {
  let bytes: Buffer;
  try {
    bytes = await readFile(join(process.cwd(), PAYLOAD_PATH));
  } catch {
    throw new SimulatoriSpesaAlternativaUnavailableError();
  }
  if (bytes.length !== receipt.sourceBytes || createHash("sha256").update(bytes).digest("hex") !== receipt.sourceSha256) {
    throw new SimulatoriSpesaAlternativaInvalidError("Snapshot locale divergente dal receipt.");
  }
  return parse(JSON.parse(bytes.toString("utf8")));
}

async function resolveSnapshot(): Promise<SimulatoriSpesaAlternativaSnapshot> {
  const receipt = assertReceipt(JSON.parse(await readFile(join(process.cwd(), RECEIPT_PATH), "utf8")));
  if (databaseConfigured()) {
    try {
      return await readDatabaseDocument(receipt);
    } catch (error) {
      if (error instanceof SimulatoriSpesaAlternativaInvalidError) throw error;
      return readLocalPayload(receipt);
    }
  }
  return readLocalPayload(receipt);
}

let cached: SimulatoriSpesaAlternativaSnapshot | undefined;
let inflight: Promise<SimulatoriSpesaAlternativaSnapshot> | undefined;

export function loadSimulatoriSpesaAlternativa(): Promise<SimulatoriSpesaAlternativaSnapshot> {
  if (cached) return Promise.resolve(cached);
  inflight ??= resolveSnapshot()
    .then((result) => {
      cached = result;
      return result;
    })
    .catch((error) => {
      if (error instanceof SimulatoriSpesaAlternativaUnavailableError) throw error;
      console.error("simulatori-spesa-alternativa: lettura rifiutata", error instanceof Error ? error.message : error);
      throw new SimulatoriSpesaAlternativaUnavailableError();
    })
    .finally(() => {
      inflight = undefined;
    });
  return inflight;
}