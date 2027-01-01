import "server-only";

import { createHash } from "node:crypto";

import { database, databaseConnectionUrl } from "@/lib/snapshot-database";

/**
 * Reads one document of dvns_snapshots pinned by a versioned receipt, once per instance.
 * Fail-closed: bytes and SHA-256 must match the receipt and the payload must pass its contract.
 * The local file (written by the ETL, not in Git) is used only without a database or when it cannot be reached.
 */
export class DocumentUnavailableError extends Error {
  constructor(name: string) {
    super(`${name}: dati non disponibili in questo ambiente.`);
    this.name = "DocumentUnavailableError";
  }
}

class DocumentInvalidError extends Error {}

type Receipt = { documentPath: string; codeSha: string; sourceSha256: string; sourceBytes: number };

type Options<T> = {
  name: string;
  payloadPath: string;
  /** Two literal readers, so the build traces only these files. */
  readReceipt: () => Promise<string>;
  readPayload: () => Promise<Buffer>;
  parse: (payload: unknown) => T;
  /** False when the caller keeps its own copy: the payload is not held twice. */
  keep?: boolean;
};

function assertReceipt(value: unknown, payloadPath: string): Receipt {
  const row = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const { codeSha, sourceSha256, sourceBytes } = row;
  if (
    row.schemaVersion !== 1 || row.documentPath !== payloadPath || (row.version !== undefined && typeof row.version !== "string")
    || typeof codeSha !== "string" || !/^[0-9a-f]{40}$/u.test(codeSha)
    || typeof sourceSha256 !== "string" || !/^[0-9a-f]{64}$/u.test(sourceSha256)
    || !Number.isSafeInteger(sourceBytes) || (sourceBytes as number) <= 0
  ) {
    throw new DocumentInvalidError("receipt non valido");
  }
  return { documentPath: payloadPath, codeSha, sourceSha256, sourceBytes: sourceBytes as number };
}

function databaseConfigured(): boolean {
  try {
    databaseConnectionUrl();
    return true;
  } catch {
    return false;
  }
}

async function readDatabase(receipt: Receipt): Promise<unknown> {
  const rows = await database().begin("read only", async (tx) => {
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
    throw new DocumentInvalidError("documento assente o diverso dal receipt");
  }
  return row.payload;
}

export function createReceiptDocumentStore<T>({ name, payloadPath, readReceipt, readPayload, parse, keep = true }: Options<T>): () => Promise<T> {
  async function readLocal(receipt: Receipt): Promise<unknown> {
    let bytes: Buffer;
    try {
      bytes = await readPayload();
    } catch {
      throw new DocumentUnavailableError(name);
    }
    if (bytes.length !== receipt.sourceBytes || createHash("sha256").update(bytes).digest("hex") !== receipt.sourceSha256) {
      throw new DocumentInvalidError("file locale diverso dal receipt");
    }
    return JSON.parse(bytes.toString("utf8"));
  }

  async function resolve(): Promise<T> {
    const receipt = assertReceipt(JSON.parse(await readReceipt()), payloadPath);
    if (!databaseConfigured()) return parse(await readLocal(receipt));
    let payload: unknown;
    try {
      payload = await readDatabase(receipt);
    } catch (error) {
      if (error instanceof DocumentInvalidError) throw error;
      payload = await readLocal(receipt);
    }
    return parse(payload);
  }

  let cached: { value: T } | undefined;
  let inflight: Promise<T> | undefined;
  return () => {
    if (cached) return Promise.resolve(cached.value);
    // A failure is never cached: the next request tries again.
    inflight ??= resolve()
      .then((value) => {
        if (keep) cached = { value };
        return value;
      })
      .catch((error) => {
        if (error instanceof DocumentUnavailableError) throw error;
        console.error(`${name}: lettura rifiutata`, error instanceof Error ? error.message : error);
        throw new DocumentUnavailableError(name);
      })
      .finally(() => {
        inflight = undefined;
      });
    return inflight;
  };
}
