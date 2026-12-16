import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertTaxCreditNataleSnapshot, ranking, beneficiaries } = await import("../src/lib/tax-credit-natale.ts");

const SHA = "a".repeat(64);
const LIST = (year) => ({ year, url: `https://cinema.cultura.gov.it/download/${year}/`, sha256: SHA });

function snapshot() {
  return {
    schemaVersion: 1,
    datasetId: "tax-credit-natale",
    version: "2026.1",
    observedAt: "2026-12-16",
    keyword: "natale",
    repeatedEur: 0,
    totals: { creditEur: 300, titles: 2, rows: 3 },
    byKind: { cinema: { creditEur: 250, titles: 1 }, web: { creditEur: 50, titles: 1 } },
    byMeasure: { produzione: 300 },
    byYear: [{ year: 2022, creditEur: 200 }, { year: 2023, creditEur: 100 }],
    titles: [
      { key: "A", title: "A Natale", kind: "cinema", creditEur: 250, years: [2022, 2023], repeated: [],
        rows: [{ year: 2022, measure: "produzione", company: "X", amountEur: 200 }, { year: 2023, measure: "distribuzione", company: "Y", amountEur: 50 }] },
      { key: "B", title: "B Natale", kind: "web", creditEur: 50, years: [2023], repeated: [],
        rows: [{ year: 2023, measure: "produzione", company: "Z", amountEur: 50 }] },
    ],
    excluded: [],
    rates: { decree: "DM 281", amends: "DM 225", article: "Art. 13", rows: [{ who: "Indipendenti", before: 40, after: 30 }] },
    sources: { listsPage: "https://cinema.cultura.gov.it/x/", lists: [LIST(2022), LIST(2023)], decree: { url: "https://cinema.cultura.gov.it/d.pdf", sha256: SHA } },
  };
}

test("a coherent snapshot is accepted and ranked by credit", () => {
  const data = assertTaxCreditNataleSnapshot(snapshot());
  const rows = ranking(data);
  assert.deepEqual(rows.map((row) => row.key), ["A", "B"]);
  assert.equal(rows[0].widthPct, 100);
  assert.equal(rows[1].widthPct, 20);
  assert.deepEqual(beneficiaries(data.titles[0]), ["X", "Y"]);
});

test("a title whose rows do not add up is refused", () => {
  const data = snapshot();
  data.titles[0].rows[0].amountEur = 210;
  assert.throws(() => assertTaxCreditNataleSnapshot(data), /righe diverse dal totale/);
});

test("a total that does not match the titles is refused", () => {
  const data = snapshot();
  data.totals.creditEur = 400;
  assert.throws(() => assertTaxCreditNataleSnapshot(data), /totale/);
});

test("year and kind breakdowns must match the total", () => {
  const byYear = snapshot();
  byYear.byYear[1].creditEur = 10;
  assert.throws(() => assertTaxCreditNataleSnapshot(byYear), /anni/);
  const byKind = snapshot();
  byKind.byKind.web.creditEur = 5;
  assert.throws(() => assertTaxCreditNataleSnapshot(byKind), /tipi/);
});

test("a row from a year without a pinned official list is refused", () => {
  const data = snapshot();
  data.titles[1].rows[0].year = 2025;
  data.titles[1].years = [2025];
  assert.throws(() => assertTaxCreditNataleSnapshot(data), /righe/);
});

test("non official source links and rates that did not fall are refused", () => {
  const source = snapshot();
  source.sources.lists[0].url = "https://example.org/list.xlsx";
  assert.throws(() => assertTaxCreditNataleSnapshot(source), /fonti/);
  const rates = snapshot();
  rates.rates.rows[0].after = 45;
  assert.throws(() => assertTaxCreditNataleSnapshot(rates), /aliquote/);
});
