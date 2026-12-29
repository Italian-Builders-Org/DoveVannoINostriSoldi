import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

// Only the two edges are replaced (OpenBDAP and the verified copy): the resolver under test is the real one.
const bdapUrl = `data:text/javascript,${encodeURIComponent(`
  export class StatePaymentPeriodUnavailableError extends Error {}
  export class StateAdministrationNotFoundError extends Error {}
  const read = (value, options) => globalThis.__openbdap ? globalThis.__openbdap(value, options) : value;
  export const getStateSpendingSnapshot = async ({ signal, ...view } = {}) => read({ view, warnings: [], observedAt: "2026-12-20T08:00:00.000Z" }, { signal });
  export const getStateAdministrationSpending = async (code, { signal, ...view } = {}) => read({ code, view, warnings: [], observedAt: "2026-12-20T08:00:00.000Z" }, { signal });
`)}`;
const storeUrl = `data:text/javascript,${encodeURIComponent(`
  export const loadStateSpendingFallback = async (selection) => globalThis.__copy ? { snapshot: { copy: selection }, acquiredAt: globalThis.__copy } : null;
  export const loadStateAdministrationFallback = () => null;
`)}`;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (/\/bdap-payments(\.ts)?$/u.test(specifier)) return { url: bdapUrl, shortCircuit: true };
    if (/\/state-spending-snapshot-store(\.ts)?$/u.test(specifier)) return { url: storeUrl, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

const { StatePaymentPeriodUnavailableError, StateAdministrationNotFoundError } = await import(bdapUrl);
let run = 0;
const freshResolver = () => import(`../src/lib/data/resolve-state-spending.ts?run=${run += 1}`);
const COPY = "2026-12-01T09:15:00.000Z";
const down = async () => { throw new TypeError("fetch failed"); };

test.beforeEach(() => { delete globalThis.__openbdap; globalThis.__copy = COPY; });

test("each administration and period gets its own data, live and during an outage", async () => {
  const { resolveStateAdministrationSpending: resolve } = await freshResolver();
  const views = [["020", { year: 2025 }], ["070", { year: 2025 }], ["020", { year: 2024 }], ["020", { year: 2025, month: 3 }], ["020", {}]];
  for (const mode of ["live", "stale"]) {
    if (mode === "stale") globalThis.__openbdap = down;
    for (const [code, view] of views) {
      const { data, serveMode } = await resolve(code, view);
      assert.deepEqual([serveMode, data.code, data.view], [mode, code, view]);
    }
  }
  await assert.rejects(resolve("090", { year: 2025 }), /fetch failed/u);
});

test("the overview never answers one period with another", async () => {
  const { resolveStateSpendingSnapshot: resolve } = await freshResolver();
  for (const view of [{ year: 2024 }, { year: 2025 }, {}, { year: 2025, month: 3 }]) {
    assert.deepEqual((await resolve(view)).snapshot.view, view);
  }
});

test("the verified copy covers any outage and keeps its date on every visit", async () => {
  const { resolveStateSpendingSnapshot: resolve } = await freshResolver();
  globalThis.__openbdap = down;
  for (let visit = 0; visit < 3; visit += 1) {
    const { serveMode, verifiedCopyAsOf, snapshot } = await resolve({ year: 2025 });
    assert.deepEqual([serveMode, verifiedCopyAsOf, snapshot.copy], ["verified-copy", COPY, { year: 2025 }]);
  }
  // Monthly releases have no copy: the failure reaches the caller.
  await assert.rejects(resolve({ year: 2025, month: 3 }), /fetch failed/u);
  globalThis.__copy = null;
  await assert.rejects(resolve({ year: 2025 }), /fetch failed/u);
});

test("a slow source falls back to the copy, a caller that left does not", async () => {
  const { resolveStateSpendingSnapshot: resolve } = await freshResolver();
  globalThis.__openbdap = (_value, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  // AbortSignal.timeout does not keep Node alive on its own.
  const alive = setTimeout(() => {}, 5_000);
  assert.equal((await resolve({}, { budgetMs: 20 })).serveMode, "verified-copy");
  clearTimeout(alive);
  const caller = new AbortController();
  const pending = resolve({}, { signal: caller.signal, budgetMs: 5_000 });
  caller.abort(new DOMException("client disconnected", "AbortError"));
  await assert.rejects(pending, /client disconnected/u);
});

test("a missing period or administration is never replaced by older data", async () => {
  const { resolveStateSpendingSnapshot, resolveStateAdministrationSpending } = await freshResolver();
  await resolveStateSpendingSnapshot({ year: 2025 });
  await resolveStateAdministrationSpending("020", { year: 2025 });
  globalThis.__openbdap = async () => { throw new StatePaymentPeriodUnavailableError("periodo assente"); };
  await assert.rejects(resolveStateSpendingSnapshot({ year: 2025 }), /periodo assente/u);
  globalThis.__openbdap = async () => { throw new StateAdministrationNotFoundError("ente assente"); };
  await assert.rejects(resolveStateAdministrationSpending("020", { year: 2025 }), /ente assente/u);
});

test("an incomplete read does not replace the last complete one", async () => {
  const { resolveStateSpendingSnapshot: resolve } = await freshResolver();
  await resolve({ year: 2025 });
  globalThis.__openbdap = async (value) => ({ ...value, partial: true, warnings: ["dettaglio non raggiungibile"] });
  assert.equal((await resolve({ year: 2025 })).snapshot.partial, true);
  globalThis.__openbdap = down;
  const stale = await resolve({ year: 2025 });
  assert.deepEqual([stale.serveMode, stale.snapshot.partial], ["stale", undefined]);
});

test("the last reads kept in memory are bounded", async () => {
  const { resolveStateAdministrationSpending: resolve } = await freshResolver();
  for (let code = 0; code < 200; code += 1) await resolve(String(code), {});
  globalThis.__openbdap = down;
  await assert.rejects(resolve("0", {}), /fetch failed/u);
  assert.equal((await resolve("199", {})).data.code, "199");
});
