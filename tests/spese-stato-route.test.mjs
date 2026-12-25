import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { NextRequest } from "next/server.js";
import "./helpers/register-ts-alias.mjs";

// Replace only the upstream adapter; exercise the real route and period parser.
const adapterUrl = `data:text/javascript,${encodeURIComponent(`
  export const calls = [];
  export class StatePaymentPeriodUnavailableError extends Error {}
  export class StateAdministrationNotFoundError extends Error {}
  export async function getStateAdministrationSpending() {
    throw new Error("unexpected in this test");
  }
  export async function getStateSpendingSnapshot(options) {
    calls.push(options);
    if (globalThis.__stateSpendingFailure) throw globalThis.__stateSpendingFailure;
    return { period: { year: options.year ?? 2026, month: options.month ?? 7 } };
  }
`)}`;
const resolveUrl = `data:text/javascript,${encodeURIComponent(`
  export async function resolveStateSpendingSnapshot(selection, options = {}) {
    const bdap = await import(${JSON.stringify(adapterUrl)});
    const snapshot = await bdap.getStateSpendingSnapshot({ ...selection, signal: options.signal });
    return { snapshot, serveMode: "live", verifiedCopyAsOf: null };
  }
`)}`;
const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier === "@/lib/bdap-payments"
      || specifier.endsWith("/bdap-payments.ts")
    ) {
      return { url: adapterUrl, shortCircuit: true };
    }
    if (
      specifier === "@/lib/data/resolve-state-spending"
      || specifier.endsWith("/resolve-state-spending.ts")
    ) {
      return { url: resolveUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
const { GET } = await import("../src/app/api/spese/stato/route.ts");
const { calls } = await import(adapterUrl);
test.after(() => hook.deregister());

function request(query = "") {
  return new NextRequest(`https://example.test/api/spese/stato${query}`);
}

test("state spending route ignores English parameters and forwards the Italian period", async () => {
  for (const [query, expected] of [
    ["", {}],
    ["?year=2025&month=8", {}],
    ["?anno=2025&mese=8", { year: 2025, month: 8 }],
  ]) {
    const response = await GET(request(query));
    assert.equal(response.status, 200);
    const { signal, year, month, ...rest } = calls.at(-1);
    assert.deepEqual(rest, {});
    assert.equal(year, expected.year);
    assert.equal(month, expected.month);
    assert.ok(signal instanceof AbortSignal);
    assert.deepEqual((await response.json()).period, {
      year: expected.year ?? 2026,
      month: expected.month ?? 7,
    });
  }
});

test("state spending route rejects invalid periods before contacting the source", async () => {
  const before = calls.length;
  for (const query of ["mese=8", "anno=2025x", "anno=1999", "anno=2025&mese=0", "anno=2025&mese=13"]) {
    const response = await GET(request(`?${query}`));
    assert.equal(response.status, 400, query);
    assert.equal((await response.json()).ok, false);
  }
  assert.equal(calls.length, before);
});

test("state spending route does not expose raw upstream parse errors", async () => {
  globalThis.__stateSpendingFailure = new SyntaxError(
    "Unexpected token '<', \"<!DOCTYPE \"... is not valid JSON",
  );
  try {
    const response = await GET(request("?anno=2025&mese=8"));
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.ok, false);
    assert.doesNotMatch(body.error, /Unexpected token|DOCTYPE|JSON/u);
    assert.match(body.error, /OpenBDAP/u);
  } finally {
    delete globalThis.__stateSpendingFailure;
  }
});
