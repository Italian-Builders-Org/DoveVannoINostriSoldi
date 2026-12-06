import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertPerMilleSnapshot, ottoBreakdown, dueBreakdown } = await import("../src/lib/per-mille.ts");

const row = (id, name, group, choices, amount, split = null) => ({
  id, name, group, choices, amount,
  expressedAmount: split ? split[0] : null,
  nonExpressedAmount: split ? split[1] : null,
});

function snapshot() {
  return {
    schemaVersion: 1, datasetId: "otto-e-due-per-mille", version: "2026.1", observedAt: "2026-12-04",
    license: { id: "CC-BY-3.0-IT", url: "https://creativecommons.org/licenses/by/3.0/it/", attribution: "MEF - Dipartimento delle Finanze" },
    otto: {
      years: [
        {
          taxYear: 2022, payoutYear: 2026, provisional: false, contributors: 2000, validChoices: 800, notExpressed: 1190, anomalies: 10, amount: 9500,
          rows: [
            row("stato", "Stato", "stato", 200, 2000, [800, 1200]),
            row("stato-calamita", "Stato - Calamità", "stato-quota", 200, null),
            row("cei-anticipo", "Chiesa Cattolica (CEI) anticipo", "cei", 560, 7000, [2800, 4200]),
            row("cei-conguaglio", "Chiesa Cattolica (CEI) conguaglio", "cei", null, 99),
            row("ucei", "Unione Comunità Ebraiche Italiane", "confessione", 40, 400, [400, 0]),
          ],
        },
        {
          taxYear: 2023, payoutYear: 2027, provisional: true, contributors: 3000, validChoices: 1300, notExpressed: 1690, anomalies: 10, amount: null,
          rows: [row("stato", "Stato", "stato", 300, null), row("cei-anticipo", "Chiesa Cattolica (CEI) anticipo", "cei", 1000, null)],
        },
      ],
      notes: ["* Per lo Stato, gli importi riportati in tabella sono quelli potenzialmente attribuibili."],
      discrepancies: [],
    },
    due: {
      years: [{
        declarationYear: 2025, incomeYear: 2024, amountLabel: "spettante", contributors: 100000, contributorsNote: null,
        total: { choices: 400, amount: 4000 },
        parties: [{ name: "Partito A", choices: 300, amount: 3001 }, { name: "Partito B", choices: 100, amount: 1000 }],
      }],
    },
    sources: [{ id: "otto", label: "Otto per mille", owner: "MEF", url: "https://www1.finanze.gov.it/x", license: "CC BY 3.0 IT" }],
  };
}

test("accepts a coherent snapshot", () => {
  assert.equal(assertPerMilleSnapshot(snapshot()).otto.years.length, 2);
});

test("8 per mille: choices exact, amounts within the declared rounding", () => {
  const choices = snapshot();
  choices.otto.years[0].rows[4].choices = 41;
  assert.throws(() => assertPerMilleSnapshot(choices), /scelte/u);
  const amounts = snapshot();
  amounts.otto.years[0].rows[4].amount = 420;
  assert.throws(() => assertPerMilleSnapshot(amounts), /importi/u);
  const contributors = snapshot();
  contributors.otto.years[0].anomalies = 11;
  assert.throws(() => assertPerMilleSnapshot(contributors), /contribuenti/u);
});

test("8 per mille: a provisional year has no amounts; a split row adds up", () => {
  const provisional = snapshot();
  provisional.otto.years[1].rows[0].amount = 5;
  assert.throws(() => assertPerMilleSnapshot(provisional), /provvisorio/u);
  const split = snapshot();
  split.otto.years[0].rows[0].nonExpressedAmount = 1100;
  assert.throws(() => assertPerMilleSnapshot(split), /espresse/u);
  const quotas = snapshot();
  quotas.otto.years[0].rows[1].choices = 199;
  assert.throws(() => assertPerMilleSnapshot(quotas), /Stato/u);
});

test("2 per mille and sources are checked too", () => {
  const due = snapshot();
  due.due.years[0].parties[1].choices = 99;
  assert.throws(() => assertPerMilleSnapshot(due), /2 per mille/u);
  const url = snapshot();
  url.sources[0].url = "http://example.com";
  assert.throws(() => assertPerMilleSnapshot(url), /https/u);
});

test("8 per mille breakdown: shares of choices and of money, State quotas apart, CEI summed", () => {
  const data = assertPerMilleSnapshot(snapshot());
  const view = ottoBreakdown(data.otto.years[0]);
  assert.deepEqual(view.rows.map((r) => r.id), ["cei", "stato", "ucei"]);
  const cei = view.rows[0];
  assert.equal(cei.amount, 7099);
  assert.equal(cei.choices, 560);
  assert.equal(Math.round(cei.shareOfChoices * 100) / 100, 70);
  assert.equal(Math.round(cei.shareOfAmount * 100) / 100, 74.73);
  assert.deepEqual(view.quotas.map((r) => r.id), ["stato-calamita"]);
  assert.equal(view.participation, 40);
  // A provisional year keeps the money unknown, not zero.
  const later = ottoBreakdown(data.otto.years[1]);
  assert.equal(later.rows[0].amount, null);
  assert.equal(later.rows[0].shareOfAmount, null);
});

test("2 per mille breakdown: parties by money with shares", () => {
  const view = dueBreakdown(assertPerMilleSnapshot(snapshot()).due.years[0]);
  assert.equal(view.parties[0].name, "Partito A");
  assert.equal(view.parties[0].shareOfChoices, 75);
  assert.equal(view.participation, 0.4);
});
