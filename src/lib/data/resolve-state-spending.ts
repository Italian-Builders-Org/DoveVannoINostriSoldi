import "server-only";

import {
  getStateAdministrationSpending,
  getStateSpendingSnapshot,
  StateAdministrationNotFoundError,
  StatePaymentPeriodUnavailableError,
  type StateAdministrationSpending,
  type StateSpendingSnapshot,
} from "@/lib/bdap-payments";
import { administrationCodeKey } from "@/lib/data/state-administration-identities";
import { getSourcePolicy } from "@/lib/data/source-policy";
import { loadStateAdministrationFallback, loadStateSpendingFallback } from "@/lib/state-spending-snapshot-store";

type Period = { year?: number; month?: number };

/** `signal`: the caller left, so no answer is due. `budgetMs`: the source is too slow, which counts as an outage. */
type ReadOptions = { signal?: AbortSignal; budgetMs?: number };

export type ResolvedStateSpendingSnapshot = Readonly<
  | { snapshot: StateSpendingSnapshot; serveMode: "live" | "stale"; verifiedCopyAsOf: null }
  | { snapshot: StateSpendingSnapshot; serveMode: "verified-copy"; verifiedCopyAsOf: string }
>;

export type ResolvedStateAdministrationSpending = Readonly<
  | { data: StateAdministrationSpending; serveMode: "live" | "stale"; verifiedCopyAsOf: null }
  | { data: StateAdministrationSpending; serveMode: "verified-copy"; verifiedCopyAsOf: string }
>;

const STALE_MAX_MS = (getSourcePolicy("openbdap").staleAfterSeconds ?? 45 * 24 * 3_600) * 1_000;
const MAX_LAST_READS = 64;

/** Last complete live read of each view on this instance, used only when the source fails. */
class LastReads<T extends { warnings: readonly string[] }> {
  readonly #entries = new Map<string, { value: T; savedAt: number }>();

  remember(key: string, value: T): void {
    // A warning means that part of the detail was missing: keep the last complete read.
    if (value.warnings.length > 0) return;
    this.#entries.delete(key);
    this.#entries.set(key, { value, savedAt: Date.now() });
    if (this.#entries.size > MAX_LAST_READS) this.#entries.delete(this.#entries.keys().next().value!);
  }

  get(key: string): T | null {
    const entry = this.#entries.get(key);
    return entry && Date.now() - entry.savedAt <= STALE_MAX_MS ? entry.value : null;
  }
}

const lastSnapshots = new LastReads<StateSpendingSnapshot>();
const lastAdministrations = new LastReads<StateAdministrationSpending>();

const viewKey = (...parts: (string | number | undefined)[]) => JSON.stringify(parts.map((part) => part ?? null));

function readSignal({ signal, budgetMs }: ReadOptions): AbortSignal | undefined {
  if (budgetMs === undefined) return signal;
  const budget = AbortSignal.timeout(budgetMs);
  return signal ? AbortSignal.any([signal, budget]) : budget;
}

/**
 * Live OpenBDAP first, then the last complete read of the same period on this
 * instance, then the verified copy (annual and latest views only). A period OpenBDAP never published stays absent: no copy may invent it.
 */
export async function resolveStateSpendingSnapshot(
  period: Period,
  options: ReadOptions = {},
): Promise<ResolvedStateSpendingSnapshot> {
  const key = viewKey(period.year, period.month);
  try {
    const snapshot = await getStateSpendingSnapshot({ ...period, signal: readSignal(options) });
    lastSnapshots.remember(key, snapshot);
    return { snapshot, serveMode: "live", verifiedCopyAsOf: null };
  } catch (error) {
    if (options.signal?.aborted || error instanceof StatePaymentPeriodUnavailableError) throw error;
    const stale = lastSnapshots.get(key);
    if (stale) return { snapshot: stale, serveMode: "stale", verifiedCopyAsOf: null };
    const copy = period.month === undefined
      ? await loadStateSpendingFallback(period.year === undefined ? {} : { year: period.year })
      : null;
    if (!copy) throw error;
    return { snapshot: copy.snapshot, serveMode: "verified-copy", verifiedCopyAsOf: copy.acquiredAt };
  }
}

/** Same order as above; the verified copy is the annual account, by mission only. */
export async function resolveStateAdministrationSpending(
  administrationCode: string,
  period: Period,
  options: ReadOptions = {},
): Promise<ResolvedStateAdministrationSpending> {
  const key = viewKey(administrationCodeKey(administrationCode), period.year, period.month);
  try {
    const data = await getStateAdministrationSpending(administrationCode, { ...period, signal: readSignal(options) });
    lastAdministrations.remember(key, data);
    return { data, serveMode: "live", verifiedCopyAsOf: null };
  } catch (error) {
    if (
      options.signal?.aborted
      || error instanceof StateAdministrationNotFoundError
      || error instanceof StatePaymentPeriodUnavailableError
    ) throw error;
    const stale = lastAdministrations.get(key);
    if (stale) return { data: stale, serveMode: "stale", verifiedCopyAsOf: null };
    const copy = period.month === undefined
      ? loadStateAdministrationFallback(administrationCode, { year: period.year })
      : null;
    if (!copy) throw error;
    return { data: copy.data, serveMode: "verified-copy", verifiedCopyAsOf: copy.acquiredAt };
  }
}
