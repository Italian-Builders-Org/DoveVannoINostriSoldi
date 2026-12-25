import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import annualAccountJson from "@/data/generated/rgs-state-payments-2025.json";
import type { StateAdministrationSpending, StateSpendingSnapshot } from "@/lib/bdap-payments";
import {
  assertStateAnnualAccount,
  stateAdministrationFromAccount,
  stateSnapshotFromAccount,
} from "@/lib/data/state-annual-account";
import {
  assertStateSpendingSnapshotArtifact,
  stateSnapshotViewKey,
  type StateSpendingSnapshotArtifact,
} from "@/lib/data/state-spending-snapshot-artifact";
import { database, databaseConnectionUrl } from "@/lib/snapshot-database";

/**
 * Fallback for /stato while OpenBDAP is down. Same receipt-pinned pattern as
 * the other snapshots: only the receipt is versioned, the payload lives in
 * dvns_snapshots and is accepted only when bytes and SHA-256 match. Without a
 * receipt (no verified acquisition yet) the annual account answers instead.
 */
type Receipt = { codeSha: string; sourceSha256: string; sourceBytes: number };

const RECEIPT_PATH = "src/data/generated/openbdap-state-payments.receipt.json";
const PAYLOAD_PATH = "src/data/generated/openbdap-state-payments.json";

export type StateSpendingFallback = { snapshot: StateSpendingSnapshot; acquiredAt: string };

class SnapshotRejectedError extends Error {}

function assertReceipt(value: unknown): Receipt {
  const row = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  if (
    row.schemaVersion !== 1 ||
    row.documentPath !== PAYLOAD_PATH ||
    typeof row.codeSha !== "string" || !/^[0-9a-f]{40}$/u.test(row.codeSha) ||
    typeof row.sourceSha256 !== "string" || !/^[0-9a-f]{64}$/u.test(row.sourceSha256) ||
    !Number.isSafeInteger(row.sourceBytes) || (row.sourceBytes as number) <= 0
  ) {
    throw new SnapshotRejectedError("Receipt spese dello Stato non valido.");
  }
  return { codeSha: row.codeSha, sourceSha256: row.sourceSha256, sourceBytes: row.sourceBytes as number };
}

function databaseConfigured(): boolean {
  try {
    databaseConnectionUrl();
    return true;
  } catch {
    return false;
  }
}

async function readDatabasePayload(receipt: Receipt): Promise<StateSpendingSnapshotArtifact> {
  const rows = await database().begin("read only", async (tx) => {
    await tx`set local statement_timeout = '10s'`;
    await tx`set local lock_timeout = '2s'`;
    return tx<{ payload: unknown; source_sha256: string; source_bytes: number | string }[]>`
      select d.payload, f.source_sha256, f.source_bytes
      from dvns_snapshots.documents d
      join dvns_snapshots.files f using (code_sha, path)
      where d.code_sha = ${receipt.codeSha}
        and d.path = ${PAYLOAD_PATH}
      limit 1`;
  });
  const row = rows[0];
  if (!row || row.source_sha256 !== receipt.sourceSha256 || Number(row.source_bytes) !== receipt.sourceBytes) {
    throw new SnapshotRejectedError("Snapshot spese dello Stato assente o divergente dal receipt.");
  }
  return assertStateSpendingSnapshotArtifact(row.payload);
}

async function readLocalPayload(receipt: Receipt): Promise<StateSpendingSnapshotArtifact> {
  const bytes = await readFile(join(process.cwd(), PAYLOAD_PATH));
  if (bytes.length !== receipt.sourceBytes || createHash("sha256").update(bytes).digest("hex") !== receipt.sourceSha256) {
    throw new SnapshotRejectedError("Snapshot spese dello Stato locale divergente dal receipt.");
  }
  return assertStateSpendingSnapshotArtifact(JSON.parse(bytes.toString("utf8")));
}

async function resolveArtifact(): Promise<StateSpendingSnapshotArtifact | null> {
  let receipt: Receipt;
  try {
    receipt = assertReceipt(JSON.parse(await readFile(join(process.cwd(), RECEIPT_PATH), "utf8")));
  } catch (error) {
    if (error instanceof SnapshotRejectedError) console.error("stato snapshot:", error.message);
    return null;
  }
  try {
    if (databaseConfigured()) {
      try {
        return await readDatabasePayload(receipt);
      } catch (error) {
        if (error instanceof SnapshotRejectedError) throw error;
        // Connection or timeout: the receipt-pinned local file is equivalent.
      }
    }
    return await readLocalPayload(receipt);
  } catch (error) {
    console.error("stato snapshot rifiutato:", error instanceof Error ? error.message : error);
    return null;
  }
}

let cached: StateSpendingSnapshotArtifact | undefined;

const annualAccount = assertStateAnnualAccount(annualAccountJson);

/** The account covers its own year and, declared as such, a request without a period. */
const accountCovers = ({ year }: { year?: number }) => year === undefined || year === annualAccount.year;

/** Verified view for the selection, or null. A miss is not cached: the next request tries again. */
export async function loadStateSpendingFallback(selection: { year?: number }): Promise<StateSpendingFallback | null> {
  cached ??= (await resolveArtifact()) ?? undefined;
  const snapshot = cached?.views[stateSnapshotViewKey(selection)];
  if (cached && snapshot) return { snapshot, acquiredAt: cached.acquiredAt };
  return accountCovers(selection)
    ? { snapshot: stateSnapshotFromAccount(annualAccount), acquiredAt: annualAccount.source.acquiredAt }
    : null;
}

/** Missions of one administration from the annual account, or null when it does not cover the request. */
export function loadStateAdministrationFallback(
  administrationCode: string,
  selection: { year?: number },
): { data: StateAdministrationSpending; acquiredAt: string } | null {
  const data = accountCovers(selection) ? stateAdministrationFromAccount(annualAccount, administrationCode) : null;
  return data && { data, acquiredAt: annualAccount.source.acquiredAt };
}
