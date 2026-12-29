import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  validateRgsConsultingSnapshot,
} = await import("../src/lib/rgs-consulting-contract.ts");
const {
  formatRgsEuroCents,
  getRgsConsultingSourceHealth,
  queryRgsConsulting,
  rgsConsultingAdministrations,
  RgsConsultingQueryError,
  rgsConsultingSnapshot,
} = await import("../src/lib/rgs-consulting-snapshot.ts");

const { leggibile, leggiConsulenze, ministero } = await import("../src/lib/consulenze-voci.ts");

test("RGS consulting snapshot preserves exact coverage, source locks and cash reconciliation", () => {
  assert.equal(rgsConsultingSnapshot.rows.length, 268);
  assert.equal(rgsConsultingSnapshot.coverage.sourceRows, 26_226);
  assert.equal(rgsConsultingSnapshot.coverage.paidCashCents, 11_357_039_641);
  assert.equal(rgsConsultingSnapshot.coverage.zeroPaidRows, 153);
  assert.deepEqual(
    rgsConsultingSnapshot.coverage.annual.map((annual) => ({
      year: annual.year,
      rows: annual.selectedRows,
      zero: annual.zeroPaidRows,
      paid: annual.paidCashCents,
    })),
    [
      { year: 2024, rows: 132, zero: 79, paid: 5_057_491_173 },
      { year: 2025, rows: 136, zero: 74, paid: 6_299_548_468 },
    ],
  );
  assert.ok(
    rgsConsultingSnapshot.rows.every(
      (row) => row.paidCashCents === row.paidCurrentCents + row.paidResidualCents,
    ),
  );

  const health = getRgsConsultingSourceHealth();
  assert.deepEqual(health.artifact, {
    schemaVersion: 1,
    bytes: 279_635,
    sha256: "5997f6c02b1e83bd9a8ab9974b0cf0573584b48fc72b8b69633218c3df5e5650",
  });
  assert.equal(health.resources.length, 2);
  assert.deepEqual(health.resources.map((resource) => resource.year), [2024, 2025]);
  assert.ok(health.resources.every((resource) => /^[a-f0-9]{64}$/.test(resource.sourceSha256)));
  assert.ok(health.resources.every((resource) => resource.landingUrl.startsWith("https://bdap-opendata.rgs.mef.gov.it/")));
});

test("RGS consulting queries filter by exact year and administration with bounded pagination", () => {
  const administration = rgsConsultingAdministrations[0];
  const filtered = queryRgsConsulting({
    year: "2024",
    administration,
    limit: "2",
    offset: "0",
  });
  assert.equal(filtered.pagination.limit, 2);
  assert.ok(filtered.pagination.total > 0);
  assert.ok(filtered.rows.every((row) => row.year === 2024));
  assert.ok(filtered.rows.every((row) => row.administration === administration));
  assert.equal(
    filtered.totals.paidCashCents,
    rgsConsultingSnapshot.rows
      .filter((row) => row.year === 2024 && row.administration === administration)
      .reduce((sum, row) => sum + row.paidCashCents, 0),
  );

  assert.throws(
    () => queryRgsConsulting({ year: ["2024", "2025"] }),
    (error) => error instanceof RgsConsultingQueryError && /una sola volta/.test(error.message),
  );
  assert.throws(
    () => queryRgsConsulting({ year: "2026" }),
    (error) => error instanceof RgsConsultingQueryError && /non disponibile/.test(error.message),
  );
  assert.throws(
    () => queryRgsConsulting({ limit: 101 }),
    (error) => error instanceof RgsConsultingQueryError && /tra 1 e 100/.test(error.message),
  );
  assert.throws(
    () => queryRgsConsulting({ administration: "Amministrazione inventata" }),
    (error) => error instanceof RgsConsultingQueryError && /non presente/.test(error.message),
  );
});

test("zero remains observed and cannot be confused with a missing amount", () => {
  const observedZero = rgsConsultingSnapshot.rows.find((row) => row.paidCashCents === 0);
  assert.ok(observedZero);
  assert.equal(observedZero.paidCurrentCents, 0);
  assert.equal(observedZero.paidResidualCents, 0);
  assert.equal(formatRgsEuroCents(0), "0,00 €");
  assert.equal(formatRgsEuroCents(11_357_039_641), "113.570.396,41 €");

  const missingAmount = structuredClone(rgsConsultingSnapshot);
  missingAmount.rows[0].paidCashCents = null;
  assert.throws(() => validateRgsConsultingSnapshot(missingAmount));
});

test("RGS consulting contract fails closed on source, caveat and row drift", () => {
  const sourceDrift = structuredClone(rgsConsultingSnapshot);
  sourceDrift.source.resources[0].sourceSha256 = "0".repeat(64);
  assert.throws(
    () => validateRgsConsultingSnapshot(sourceDrift),
    /identità o hash delle risorse ufficiali divergenti/,
  );

  const reconciliationDrift = structuredClone(rgsConsultingSnapshot);
  reconciliationDrift.rows[0].paidCashCents += 1;
  assert.throws(
    () => validateRgsConsultingSnapshot(reconciliationDrift),
    /Pagato CS non riconciliato/,
  );

  const caveatDrift = structuredClone(rgsConsultingSnapshot);
  caveatDrift.caveats[0] = "Sono incarichi individuali.";
  assert.throws(() => validateRgsConsultingSnapshot(caveatDrift));
});

test("the page puts both years of an item side by side without losing a cent", () => {
  const d = leggiConsulenze();
  assert.deepEqual(d.totale, [5_057_491_173, 6_299_548_468]);
  assert.deepEqual(d.studi.map((v, i) => v + d.collaborazioni[i]), d.totale);
  for (const i of [0, 1]) assert.equal(d.ministeri.reduce((s, m) => s + m.pagato[i], 0), d.totale[i]);
  assert.equal(d.ministeri.length, rgsConsultingAdministrations.length);
  // 268 published amounts: an absent year stays null and never becomes a zero.
  assert.equal(d.voci.flatMap((v) => v.pagato).filter((v) => v !== null).length, 268);
  assert.equal(d.voci.flatMap((v) => v.pagato).filter((v) => v === 0).length, 153);
});

test("names in capitals become readable without changing the words", () => {
  assert.equal(leggibile("SPESE PER ATTIVITA' DI STUDIO DEL PNRR, NONCHE' DELL'OCSE."), "Spese per attività di studio del PNRR, nonché dell'OCSE");
  assert.equal(leggibile("ART. 7, CO. 6, DEL D.LGS. N. 165 DEL 2001. BORSE"), "Art. 7, co. 6, del d.lgs. n. 165 del 2001. Borse");
  assert.equal(leggibile("ALL¿USO DELLE ATTIVITA¿"), "All'uso delle attività");
  assert.equal(ministero("MINISTERO DELL'AGRICOLTURA, DELLA SOVRANITA' ALIMENTARE E DELLE FORESTE"), "Agricoltura, sovranità alimentare e foreste");
  for (const v of leggiConsulenze().voci) {
    assert.doesNotMatch(v.nome, /¿|\b(nonch|universit|attivit|capacit)\b(?![\p{L}])/u, v.id);
    assert.notEqual(v.nome, v.nome.toUpperCase(), v.id);
  }
});
