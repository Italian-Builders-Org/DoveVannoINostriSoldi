import "server-only";

import { unstable_cache } from "next/cache.js";
import {
  getStateAdministrationSpending,
  getStateSpendingSnapshot,
  StateAdministrationNotFoundError,
  StatePaymentPeriodUnavailableError,
  type StateAdministrationSpending,
  type StateSpendingSnapshot,
} from "@/lib/bdap-payments";
import { getSourcePolicy } from "@/lib/data/source-policy";
import { stateSnapshotViewKey } from "@/lib/data/state-spending-snapshot-artifact";
import {
  ProcessTtlCache,
  readPersistentOrDirect,
  waitForCachedValue,
} from "@/lib/data/live-view-cache";
import { OpenBdapUnavailableError } from "@/lib/data/openbdap-response";
import { loadStateSpendingFallback } from "@/lib/state-spending-snapshot-store";

const openbdapPolicy = getSourcePolicy("openbdap");
const OPENBDAP_DATA_TTL_SECONDS = openbdapPolicy.dataRevalidateSeconds;
const STALE_MAX_MS = (openbdapPolicy.staleAfterSeconds ?? 45 * 24 * 3_600) * 1_000;

export type StateSpendingServeMode = "live" | "stale" | "verified-copy";

export type ResolvedStateSpendingSnapshot = Readonly<{
  snapshot: StateSpendingSnapshot;
  serveMode: StateSpendingServeMode;
  verifiedCopyAsOf: string | null;
}>;

type TimedValue<T> = Readonly<{ value: T; savedAt: number }>;

const snapshotProcessCache = new ProcessTtlCache<StateSpendingSnapshot>(OPENBDAP_DATA_TTL_SECONDS);
const administrationProcessCache = new ProcessTtlCache<StateAdministrationSpending>(
  OPENBDAP_DATA_TTL_SECONDS,
);

const lastGoodSnapshots = new Map<string, TimedValue<StateSpendingSnapshot>>();
const lastGoodAdministrations = new Map<string, TimedValue<StateAdministrationSpending>>();

function rememberSnapshot(viewKey: string, snapshot: StateSpendingSnapshot): void {
  lastGoodSnapshots.set(viewKey, { value: snapshot, savedAt: Date.now() });
}

function rememberAdministration(key: string, value: StateAdministrationSpending): void {
  lastGoodAdministrations.set(key, { value, savedAt: Date.now() });
}

function staleSnapshot(viewKey: string): StateSpendingSnapshot | null {
  const entry = lastGoodSnapshots.get(viewKey);
  if (!entry || Date.now() - entry.savedAt > STALE_MAX_MS) return null;
  return entry.value;
}

function staleAdministration(key: string): StateAdministrationSpending | null {
  const entry = lastGoodAdministrations.get(key);
  if (!entry || Date.now() - entry.savedAt > STALE_MAX_MS) return null;
  return entry.value;
}

function administrationCacheKey(
  administrationCode: string,
  period: { year?: number; month?: number },
): string {
  const year = period.year ?? "ultimo";
  const month = period.month ?? "auto";
  return `${administrationCode}:${year}:${month}`;
}

const readCachedSnapshotForView = unstable_cache(
  async (viewKey: string) => {
    const year = viewKey === "ultimo" ? undefined : Number.parseInt(viewKey.slice("anno:".length), 10);
    if (viewKey !== "ultimo" && !Number.isSafeInteger(year)) {
      throw new Error("Vista snapshot OpenBDAP non valida");
    }
    return getStateSpendingSnapshot(year === undefined ? {} : { year });
  },
  ["openbdap-state-spending-overview-v1"],
  {
    revalidate: OPENBDAP_DATA_TTL_SECONDS,
    tags: ["openbdap-state-spending"],
  },
);

async function readLiveStateSpendingSnapshot(
  selection: { year?: number },
  signal?: AbortSignal,
): Promise<StateSpendingSnapshot> {
  const viewKey = stateSnapshotViewKey(selection);
  const snapshot = await waitForCachedValue(
    readPersistentOrDirect(
      () => readCachedSnapshotForView(viewKey),
      () => snapshotProcessCache.get(() =>
        getStateSpendingSnapshot({ ...selection, signal }),
      ),
    ),
    signal,
  );
  rememberSnapshot(viewKey, snapshot);
  return snapshot;
}

/**
 * Live OpenBDAP first, then the last good answer from this instance, then the
 * receipt-pinned verified copy used by MCP. A period OpenBDAP never published
 * stays absent: no copy may invent it.
 */
export async function resolveStateSpendingSnapshot(
  selection: { year?: number },
  options: { signal?: AbortSignal } = {},
): Promise<ResolvedStateSpendingSnapshot | null> {
  const viewKey = stateSnapshotViewKey(selection);
  try {
    const snapshot = await readLiveStateSpendingSnapshot(selection, options.signal);
    return { snapshot, serveMode: "live", verifiedCopyAsOf: null };
  } catch (error) {
    if (error instanceof StatePaymentPeriodUnavailableError) throw error;
    if (options.signal?.aborted) throw error;
    if (!(error instanceof OpenBdapUnavailableError)) throw error;

    const stale = staleSnapshot(viewKey);
    if (stale) {
      return { snapshot: stale, serveMode: "stale", verifiedCopyAsOf: null };
    }

    const fallback = await loadStateSpendingFallback(selection);
    if (!fallback) return null;
    rememberSnapshot(viewKey, fallback.snapshot);
    return {
      snapshot: fallback.snapshot,
      serveMode: "verified-copy",
      verifiedCopyAsOf: fallback.acquiredAt,
    };
  }
}

export type ResolvedStateAdministrationSpending = Readonly<{
  data: StateAdministrationSpending;
  serveMode: Exclude<StateSpendingServeMode, "verified-copy">;
}>;

/**
 * Administration detail is not stored in the verified overview snapshot; when
 * OpenBDAP is down we can only reuse a recent successful live read from this
 * instance. There is no invented fallback payload.
 */
export async function resolveStateAdministrationSpending(
  administrationCode: string,
  period: { year?: number; month?: number },
  options: { signal?: AbortSignal } = {},
): Promise<ResolvedStateAdministrationSpending | null> {
  const cacheKey = administrationCacheKey(administrationCode, period);
  try {
    const data = await waitForCachedValue(
      administrationProcessCache.get(() =>
        getStateAdministrationSpending(administrationCode, { ...period, signal: options.signal }),
      ),
      options.signal,
    );
    rememberAdministration(cacheKey, data);
    return { data, serveMode: "live" };
  } catch (error) {
    if (
      error instanceof StateAdministrationNotFoundError
      || error instanceof StatePaymentPeriodUnavailableError
    ) {
      throw error;
    }
    if (options.signal?.aborted) throw error;
    if (!(error instanceof OpenBdapUnavailableError)) throw error;

    const stale = staleAdministration(cacheKey);
    if (!stale) return null;
    return { data: stale, serveMode: "stale" };
  }
}