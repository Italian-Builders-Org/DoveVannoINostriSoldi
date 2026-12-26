import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertTaxCreditNataleSnapshot, ranking, beneficiaries, boxOfficeRows, platformTitles, externalInvestors } = await import("../src/lib/tax-credit-natale.ts");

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
        release: { channel: "sala", where: "cinema", date: "2022-12-15" },
        boxOffice: { quality: "parziale", eur: 100, note: "prime tre settimane", source: { label: "MYmovies", url: "https://www.mymovies.it/a/" },
          spectators: 20, spectatorsSource: { label: "LUMIERE", url: "https://lumiere.obs.coe.int/movie/1" } },
        rows: [{ year: 2022, measure: "produzione", company: "X", companyKey: "X", amountEur: 200 }, { year: 2023, measure: "investitori esterni", company: "Y", companyKey: "Y", amountEur: 50 }] },
      { key: "B", title: "B Natale", kind: "web", creditEur: 50, years: [2023], repeated: [],
        release: { channel: "piattaforma", where: "Netflix" },
        rows: [{ year: 2023, measure: "produzione", company: "Z", companyKey: "Z", amountEur: 50 }] },
    ],
    excluded: [],
    beneficiaries: [
      { key: "X", name: "X", sector: "cinema", creditEur: 200, byMeasure: { produzione: 200 }, titles: ["A Natale"] },
      { key: "Z", name: "Z", sector: "cinema", creditEur: 50, byMeasure: { produzione: 50 }, titles: ["B Natale"] },
      { key: "Y", name: "Y", sector: "banca", creditEur: 50, byMeasure: { "investitori esterni": 50 }, titles: ["A Natale"] },
    ],
    grantzy: { url: "https://grantzy.com", titles: 2, creditEur: 300, differences: [] },
    boxOfficeSources: { lumiere: { label: "LUMIERE", url: "https://lumiere.obs.coe.int/" } },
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

test("box office ratios: a partial figure gives an upper bound, platform titles stay out", () => {
  const data = assertTaxCreditNataleSnapshot(snapshot());
  const rows = boxOfficeRows(data);
  assert.deepEqual(rows.map((row) => row.key), ["A"]);
  assert.equal(rows[0].perEuro, 2.5);
  assert.equal(rows[0].perSpectator, 12.5);
  assert.deepEqual(platformTitles(data).map((row) => row.key), ["B"]);
  assert.deepEqual(externalInvestors(data).map((row) => [row.key, row.investedEur]), [["Y", 50]]);
});

test("a box office figure without a source, or a gap with a number, is refused", () => {
  const noSource = snapshot();
  noSource.titles[0].boxOffice.source = null;
  assert.throws(() => assertTaxCreditNataleSnapshot(noSource), /incasso senza cifra o fonte/);
  const gap = snapshot();
  gap.titles[0].boxOffice.quality = "mancante";
  assert.throws(() => assertTaxCreditNataleSnapshot(gap), /mancante/);
  const cinemaWithout = snapshot();
  delete cinemaWithout.titles[0].boxOffice;
  assert.throws(() => assertTaxCreditNataleSnapshot(cinemaWithout), /senza dati sugli incassi/);
  const noCinema = snapshot();
  noCinema.titles[1].boxOffice = { quality: "niente_sala", eur: null, note: "streaming", source: null, spectators: 5, spectatorsSource: null };
  assert.throws(() => assertTaxCreditNataleSnapshot(noCinema), /senza sala/);
});

test("beneficiaries must add up and external investors need a sector", () => {
  const sums = snapshot();
  sums.beneficiaries[0].creditEur = 150;
  assert.throws(() => assertTaxCreditNataleSnapshot(sums), /beneficiari diversi dal totale/);
  const sector = snapshot();
  sector.beneficiaries[2].sector = "cinema";
  assert.throws(() => assertTaxCreditNataleSnapshot(sector), /settore/);
  const credit = snapshot();
  credit.grantzy.url = "https://example.org";
  assert.throws(() => assertTaxCreditNataleSnapshot(credit), /Grantzy/);
});
