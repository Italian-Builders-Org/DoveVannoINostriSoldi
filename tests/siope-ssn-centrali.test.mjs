import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/register-ts-alias.mjs';

const { assertSsnCentraliSnapshot, centralPaymentsForAsl, aslCentralSummary } = await import('../src/lib/siope-ssn-centrali.ts');

const year = (y, monthly) => ({ year: y, amountCents: monthly.length ? monthly.reduce((s, [, v]) => s + v, 0) : null, monthsObserved: monthly.map(([m]) => m), monthly: monthly.map(([month, amountCents]) => ({ month, amountCents })) });
function fixture() {
  return {
    schemaVersion: 1, datasetId: 'siope-ssn-centrali', version: 'v', observedAt: '2026-12-02', unit: 'EUR-cent',
    sources: { anagrafiche: { url: 'https://www.siope.it/x.zip', sha256: 'a'.repeat(64), bytes: 1, lastModified: '2026-11-26' } },
    centrals: [
      { centralCode: 'L11', centralName: 'LAZIO CREA SPA CENTRALE PAGAMENTI PER ASL ROMA 1', payerTaxCode: '1', role: 'attributed', codiceIpa: 'aslrm', appliesTo: [], region: null, basis: 'nome', years: [year(2025, [[1, 100], [2, 50]]), year(2026, [[1, 7]])] },
      { centralCode: 'L02', centralName: 'LAZIO CREA SPA CENTRALE PAGAMENTI PER ASL ROMA 1 - EX', payerTaxCode: '1', role: 'attributed', codiceIpa: 'aslrm', appliesTo: [], region: null, basis: 'nome', years: [year(2025, []), year(2026, [])] },
      { centralCode: 'S01', centralName: 'SO.RE.SA. GESTIONE INCASSI', payerTaxCode: '2', role: 'pooled', codiceIpa: null, appliesTo: ['as_CE'], region: 'Campania', basis: 'unica', years: [year(2025, [[3, 900]]), year(2026, [])] },
      { centralCode: 'H01', centralName: 'CENTRALE PER OSPEDALE', payerTaxCode: '1', role: 'excluded', codiceIpa: null, appliesTo: [], region: null, basis: 'ospedale', years: [year(2025, [[1, 5]]), year(2026, [])] },
    ],
    reconciliation: {
      2025: { allCents: 1055, attributedCents: 150, pooledCents: 900, excludedCents: 5 },
      2026: { allCents: 7, attributedCents: 7, pooledCents: 0, excludedCents: 0 },
    },
  };
}

test('a centre total must be rebuilt from its months', () => {
  assertSsnCentraliSnapshot(fixture());
  const broken = fixture();
  broken.centrals[0].years[0].amountCents = 151;
  assert.throws(() => assertSsnCentraliSnapshot(broken), /mesi/);
});

test('the yearly reconciliation must match the classified centres', () => {
  const broken = fixture();
  broken.reconciliation[2025].pooledCents = 899;
  assert.throws(() => assertSsnCentraliSnapshot(broken), /riconciliazione/);
});

test('a year without movements is null, never zero', () => {
  const broken = fixture();
  broken.centrals[2].years[1].amountCents = 0;
  assert.throws(() => assertSsnCentraliSnapshot(broken), /mesi/);
});

test('an ASL gets the centres named for it, and pooled management stays a separate note', () => {
  const data = assertSsnCentraliSnapshot(fixture());
  const roma = centralPaymentsForAsl(data, 'aslrm', 2025);
  assert.equal(roma.attributed.amountCents, 150);
  assert.deepEqual(roma.attributed.monthsObserved, [1, 2]);
  assert.deepEqual(roma.attributed.centrals.map((c) => c.code), ['L11']);
  assert.deepEqual(roma.pooled, []);
  const caserta = centralPaymentsForAsl(data, 'as_CE', 2025);
  assert.equal(caserta.attributed, null);
  assert.equal(caserta.pooled[0].amountCents, 900);
  assert.equal(centralPaymentsForAsl(data, 'as_CE', 2026), null, 'nessun movimento: nessuna nota');
  assert.equal(centralPaymentsForAsl(data, 'asl_ba', 2025), null);
});

test('the known total adds the centre only for closed years', () => {
  const data = assertSsnCentraliSnapshot(fixture());
  assert.equal(aslCentralSummary(data, 'aslrm', 2025, 1000).knownTotalCents, 1150);
  const open = aslCentralSummary(data, 'aslrm', 2026, 1000);
  assert.equal(open.attributedCents, 7);
  assert.equal(open.knownTotalCents, null, 'anno in corso: rilevazioni diverse, nessuna somma');
  assert.equal(aslCentralSummary(data, 'aslrm', 2025, null).knownTotalCents, null);
  assert.equal(aslCentralSummary(data, 'as_CE', 2025, 1000).knownTotalCents, null);
});

test('chat totals of an ASL carry the centre payments and the pooled note, other ASL stay unchanged', async () => {
  const { withAslCentralPayments } = await import('../src/lib/siope-ssn-centrali.ts');
  const data = assertSsnCentraliSnapshot(fixture());
  const out = withAslCentralPayments({ caveat: 'base.', entities: [
    { codiceIpa: 'aslrm', year: 2025, status: 'available', amountCents: 1000 },
    { codiceIpa: 'as_CE', year: 2025, status: 'available', amountCents: 20 },
    { codiceIpa: 'asl_ba', year: 2025, status: 'available', amountCents: 5000 },
  ] }, data);
  assert.equal(out.entities[0].centralPayments.knownTotalCents, 1150);
  assert.equal(out.entities[0].amountCents, 1000, "il totale dell'ente resta il suo");
  assert.equal(out.entities[1].centralPayments.pooled[0].amountCents, 900);
  assert.equal(out.entities[2].centralPayments, undefined);
  assert.match(out.caveat, /^base\. centralPayments/);
});
