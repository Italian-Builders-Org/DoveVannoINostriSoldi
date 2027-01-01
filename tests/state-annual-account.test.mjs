import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";
import payload from "../src/data/generated/rgs-state-payments-2025.json" with { type: "json" };
import evidence from "../docs/pr-evidence/issue-423/manifest.json" with { type: "json" };

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
// OpenBDAP in maintenance: the real adapter, resolver and stored account answer.
const realFetch = globalThis.fetch;
test.beforeEach(() => {
  globalThis.fetch = async () => new Response("<html>manutenzione straordinaria</html>", { status: 200, headers: { "content-type": "text/html" } });
});
test.after(() => { globalThis.fetch = realFetch; });

const { resolveStateSpendingSnapshot, resolveStateAdministrationSpending } = await import("../src/lib/data/resolve-state-spending.ts");
const { assertStateAnnualAccount } = await import("../src/lib/data/state-annual-account.ts");
const { queryPublicDataset } = await import("../src/lib/mcp/datasets.ts");

const sum = (rows) => Math.round(rows.reduce((total, row) => total + row.value, 0) * 100);

test("during an outage /stato answers with the 2025 account, equal to the live series to the cent", async () => {
  for (const period of [{ year: 2025 }, {}]) {
    const { snapshot, serveMode, verifiedCopyAsOf } = await resolveStateSpendingSnapshot(period);
    assert.equal(serveMode, "verified-copy");
    assert.equal(verifiedCopyAsOf, payload.source.acquiredAt);
    assert.equal(snapshot.totalPaid, evidence.api.totalsEuro[2025]);
    assert.deepEqual([snapshot.period.year, snapshot.period.month, snapshot.period.releaseKind], [2025, null, "consuntivo"]);
    assert.deepEqual([sum(snapshot.missions), sum(snapshot.administrations)], [payload.totalPaidCents, payload.totalPaidCents]);
    assert.deepEqual([snapshot.missions.length, snapshot.administrations.length], [34, 15]);
    // What the account does not have is missing, never zero.
    assert.equal(snapshot.availability.economicCategories, "unavailable");
    assert.equal(snapshot.consistency.economicTotal, null);
    assert.ok(snapshot.administrations.every((item) => item.identity), "the codes are those of the live series");
  }
});

test("each ministry answers with its own missions; unknown codes and other periods do not", async () => {
  const names = new Set();
  for (const item of payload.administrations) {
    const { data, verifiedCopyAsOf } = await resolveStateAdministrationSpending(item.code, { year: 2025 });
    assert.equal(sum(data.missions), item.paidCents);
    assert.equal(data.administration.name, item.label);
    assert.equal(verifiedCopyAsOf, payload.source.acquiredAt);
    names.add(data.administration.name);
  }
  assert.equal(names.size, 15);
  await assert.rejects(resolveStateAdministrationSpending("99", { year: 2025 }));
  for (const period of [{ year: 2024 }, { year: 2026 }, { year: 2025, month: 3 }]) {
    await assert.rejects(resolveStateSpendingSnapshot(period));
    await assert.rejects(resolveStateAdministrationSpending("2", period));
  }
});

test("a code written with a leading zero opens the same ministry", async () => {
  for (const [written, code] of [["09", "9"], ["02", "2"], [" 012", "12"]]) {
    const { data } = await resolveStateAdministrationSpending(written, { year: 2025 });
    assert.deepEqual(data, (await resolveStateAdministrationSpending(code, { year: 2025 })).data);
  }
  for (const written of ["0", "00", "099", "9 0", ""]) {
    await assert.rejects(resolveStateAdministrationSpending(written, { year: 2025 }), undefined, written);
  }
});

test("the assistant gets the same account, dated and with its limits", async () => {
  const state = await queryPublicDataset({ dataset: "openbdap_spesa_stato", year: 2025 });
  const ministry = await queryPublicDataset({ dataset: "openbdap_amministrazione", code: "12", year: 2025 });
  for (const answer of [state, ministry]) {
    assert.equal(answer.verifiedCopyAsOf, payload.source.acquiredAt);
    assert.match(answer.warnings.join(" "), /consuntivo 2025/u);
  }
  assert.equal(ministry.administration.name, "MINISTERO DELLA DIFESA");
});

test("an altered account is refused", () => {
  assert.doesNotThrow(() => assertStateAnnualAccount(payload));
  for (const alter of [
    (copy) => { copy.administrations[0].missions[0].paidCents += 1; },
    (copy) => { copy.totalPaidCents -= 1; },
    (copy) => { copy.administrations[1].code = copy.administrations[0].code; },
    (copy) => { copy.source.csvUrl = "https://example.com/file.csv"; },
    (copy) => { copy.administrations.pop(); },
  ]) {
    const copy = structuredClone(payload);
    alter(copy);
    assert.throws(() => assertStateAnnualAccount(copy), /Consuntivo dello Stato/u);
  }
});
