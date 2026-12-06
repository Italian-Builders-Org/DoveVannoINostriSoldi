import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import "./helpers/register-ts-alias.mjs";

const { PUBLISHED_REPORT_PATHS, assertMobilityReportsSnapshot, changeWithinRounding, findReport, formatIndicator, formatChange } = await import("../src/lib/rapporti-mobilita.ts");

function row(id, current, previous, publishedChangePct, decimals = { current: 0, previous: 0, change: 1 }) {
  const computedChangePct = Math.round((current / previous - 1) * 1000) / 10;
  return {
    id, label: id, current, previous, decimals, publishedChangePct, computedChangePct,
    changeConsistent: changeWithinRounding({ current, previous, publishedChangePct, decimals }), footnote: false,
  };
}

function snapshot() {
  return {
    schemaVersion: 1, datasetId: "rapporti-mobilita", version: "2026.1", observedAt: "2026-12-04",
    reports: [{
      id: "roma-2025", city: "Roma", title: "Rapporto Mobilità Roma 2025", editionNumber: 7, dataYear: 2024,
      publisher: "Roma Servizi per la Mobilità", publishedAt: "2025-09-23", updatedAt: "2025-10-03",
      pageUrl: "https://romamobilita.it/rapporto-annuale-mobilita-ram-2025/", rights: "r",
      pdf: { url: "https://romamobilita.it/x.pdf", sha256: "c".repeat(64), bytes: 19126900, pages: 184 },
      sections: [{ id: "05", title: "Gli effetti del traffico", anchorPage: 142 }],
      highlights: [{ id: "h", group: "genere", section: "05", label: "l", value: 93, unit: "%", valueText: "93%", page: 10, quote: "il 93% dei conducenti" }],
      tables: [{
        id: "effetti", section: "05", title: "t", pdfPage: 142, currentYear: 2024, baseYear: 2023, note: null,
        rows: [row("n-morti-totali", 134, 154, -13), row("popolazione", 2746984, 2754719, -0.17, { current: 0, previous: 0, change: 2 })],
      }],
    }],
    sources: [{ id: "ram", label: "RAM", owner: "RSM", url: "https://romamobilita.it/", license: "r" }],
  };
}

test("accepts a coherent snapshot and finds a report by id", () => {
  const data = assertMobilityReportsSnapshot(snapshot());
  assert.equal(findReport(data, "roma-2025")?.tables[0].rows[0].current, 134);
  assert.equal(findReport(data, "milano-2025"), undefined);
});

test("a computed change that does not follow from the values is refused", () => {
  const data = snapshot();
  data.reports[0].tables[0].rows[0].computedChangePct = -10;
  assert.throws(() => assertMobilityReportsSnapshot(data), /variazione ricalcolata/u);
});

test("a row flagged consistent with a published change far from the computed one is refused", () => {
  const data = snapshot();
  data.reports[0].tables[0].rows[1].changeConsistent = true;
  assert.throws(() => assertMobilityReportsSnapshot(data), /variazione pubblicata/u);
});

test("pages outside the PDF, unknown sections and non-https links are refused", () => {
  const page = snapshot();
  page.reports[0].highlights[0].page = 185;
  assert.throws(() => assertMobilityReportsSnapshot(page), /pagina/u);
  const section = snapshot();
  section.reports[0].tables[0].section = "09";
  assert.throws(() => assertMobilityReportsSnapshot(section), /sezione/u);
  const url = snapshot();
  url.reports[0].pdf.url = "http://romamobilita.it/x.pdf";
  assert.throws(() => assertMobilityReportsSnapshot(url), /https/u);
  const id = snapshot();
  id.reports[0].id = "../roma";
  assert.throws(() => assertMobilityReportsSnapshot(id), /id/u);
});

test("the rounding rule matches the ETL on the rows of the report", () => {
  const d = (current, previous, change) => ({ current, previous, change });
  // Linea C: 17,0% from the rounded values, 16,9% published: possible.
  assert.equal(changeWithinRounding({ current: 15.8, previous: 13.5, publishedChangePct: 16.9, decimals: d(1, 1, 1) }), true);
  // Population of Rome: −0,28% from the values, −0,17% published: not possible.
  assert.equal(changeWithinRounding({ current: 2746984, previous: 2754719, publishedChangePct: -0.17, decimals: d(0, 0, 2) }), false);
});

test("indicators keep the decimals printed in the report", () => {
  assert.equal(formatIndicator(2746984, 0), "2.746.984");
  assert.equal(formatIndicator(626, 1), "626,0");
  assert.equal(formatIndicator(0.773, 3), "0,773");
  assert.equal(formatChange(-13, 1), "−13,0%");
  assert.equal(formatChange(147.2, 1), "+147,2%");
  assert.equal(formatChange(0, 1), "0,0%");
});

test("the sitemap lists exactly the reports declared in the ETL spec", () => {
  const spec = JSON.parse(readFileSync(new URL("../scripts/etl/specs/rapporti-mobilita.source.json", import.meta.url), "utf8"));
  assert.deepEqual([...PUBLISHED_REPORT_PATHS], spec.reports.map((report) => `/mobilita/rapporti/${report.id}`));
});
