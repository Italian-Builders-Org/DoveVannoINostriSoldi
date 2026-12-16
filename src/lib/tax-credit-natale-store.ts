import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { database, databaseConnectionUrl } from "@/lib/snapshot-database";
import { assertTaxCreditNataleSnapshot, type TaxCreditNataleSnapshot } from "@/lib/tax-credit-natale";

/**
 * Same pattern as the amendments and Bilancio in Breve snapshots: only the
 * receipt is versioned, the payload lives in dvns_snapshots. A
 * payload is accepted only when bytes and SHA-256 match the receipt, from the
 * database first and from the local ETL output otherwise.
 */
type Receipt = { documentPath: string; codeSha: string; sourceSha256: string; sourceBytes: number };

const RECEIPT_PATH = "src/data/generated/tax-credit-natale.receipt.json";
const PAYLOAD_PATH = "src/data/generated/tax-credit-natale.json";

export class TaxCreditNataleUnavailableError extends Error {
  constructor() {
    super("studio tax credit Natale non disponibile in questo ambiente.");
    this.name = "TaxCreditNataleUnavailableError";
  }
}

/** A payload that exists but does not match the receipt or the contract: never shown. */
class TaxCreditNataleInvalidError extends Error {}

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
    throw new TaxCreditNataleInvalidError("Receipt studio tax credit Natale non valido.");
  }
  return { documentPath: PAYLOAD_PATH, codeSha: row.codeSha, sourceSha256: row.sourceSha256, sourceBytes: row.sourceBytes as number };
}

function parse(payload: unknown): TaxCreditNataleSnapshot {
  try {
    return assertTaxCreditNataleSnapshot(payload);
  } catch (error) {
    throw new TaxCreditNataleInvalidError(error instanceof Error ? error.message : "Snapshot studio tax credit Natale non valido.");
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

async function readDatabasePayload(receipt: Receipt): Promise<TaxCreditNataleSnapshot> {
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
    throw new TaxCreditNataleInvalidError("Snapshot studio tax credit Natale assente o divergente dal receipt.");
  }
  return parse(row.payload);
}

async function readLocalPayload(receipt: Receipt): Promise<TaxCreditNataleSnapshot> {
  let bytes: Buffer;
  try {
    bytes = await readFile(join(process.cwd(), PAYLOAD_PATH));
  } catch {
    throw new TaxCreditNataleUnavailableError();
  }
  if (bytes.length !== receipt.sourceBytes || createHash("sha256").update(bytes).digest("hex") !== receipt.sourceSha256) {
    throw new TaxCreditNataleInvalidError("Snapshot studio tax credit Natale locale divergente dal receipt.");
  }
  return parse(JSON.parse(bytes.toString("utf8")));
}

async function resolveView(): Promise<TaxCreditNataleSnapshot> {
  try {
    const receipt = assertReceipt(JSON.parse(await readFile(join(process.cwd(), RECEIPT_PATH), "utf8")));
    if (databaseConfigured()) {
      try {
        return await readDatabasePayload(receipt);
      } catch (error) {
        if (error instanceof TaxCreditNataleInvalidError) throw error;
        // Connection or timeout: the receipt-pinned local file is an equivalent source.
        return await readLocalPayload(receipt);
      }
    }
    return await readLocalPayload(receipt);
  } catch (error) {
    if (error instanceof TaxCreditNataleUnavailableError) throw error;
    console.error("tax-credit-natale: snapshot rifiutato", error instanceof Error ? error.message : error);
    throw new TaxCreditNataleUnavailableError();
  }
}

let cached: TaxCreditNataleSnapshot | undefined;
let inflight: Promise<TaxCreditNataleSnapshot> | undefined;

/** One read per instance. A failure is not cached: the next request tries again. */
export function loadTaxCreditNatale(): Promise<TaxCreditNataleSnapshot> {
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
