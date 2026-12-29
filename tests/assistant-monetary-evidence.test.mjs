import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/register-ts-alias.mjs';
const { centsToEuroEvidence } = await import('../src/lib/assistant/monetary-evidence.ts');
const { projectChatEvidence } = await import('../src/lib/assistant/evidence-projection.ts');
const { queryPublicDataset } = await import('../src/lib/mcp/datasets.ts');
const { AI_MAX_EVIDENCE_CHARS } = await import('../src/lib/assistant/byok-contracts.ts');
const { executeByokChat } = await import('../src/lib/assistant/byok-engine.ts');

test('monetary evidence preserves exact cents, sign and safe-integer boundaries', () => {
  for (const [cents, euros] of [[0, '0.00'], [-1, '-0.01'], [101, '1.01'], [14919584274769, '149195842747.69'], [Number.MAX_SAFE_INTEGER, '90071992547409.91']]) {
    assert.equal(centsToEuroEvidence(cents), euros);
  }
  for (const invalid of [null, undefined, '100', 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => centsToEuroEvidence(invalid), /Invalid monetary evidence/);
  }
});

test('SSN projects every accounting level and represents missing entity cells as null', async () => {
  for (const filters of [{}, { region: 'Lombardia' }, { code: '729242930477377001' }]) {
    const query = { dataset: 'openbdap_ssn_conto_economico', year: 2024, limit: 5, ...filters };
    const raw = await queryPublicDataset(query);
    const before = structuredClone(raw);
    const projected = projectChatEvidence(query, raw);
    assert.equal(projected.national.valuesEuros.productionCosts, '149195842747.69');
    assert.equal(projected.national.valuesEuros.personnelCost, '40378274916.49');
    assert.equal(projected.national.values, undefined);
    assert.equal(projected.selectedAggregate.level, raw.selectedAggregate.level);
    if (filters.region) assert.equal(projected.selectedAggregate.valuesEuros.productionCosts, '24755554751.00');
    if (filters.code) assert.equal(projected.selectedAggregate.valuesEuros, null);
    for (const key of ['coverage', 'provenance', 'pagination', 'observation', 'metrics']) assert.deepEqual(projected[key], raw[key]);
    for (const [index, region] of raw.regions.entries()) {
      for (const [metric, cents] of Object.entries(region.values)) {
        assert.equal(projected.regions[index].valuesEuros[metric], centsToEuroEvidence(cents));
      }
      assert.deepEqual(projected.regions[index].detailMissing, region.detailMissing);
    }
    for (const [index, entity] of raw.entities.entries()) {
      for (const [metric, cents] of Object.entries(entity.values)) {
        assert.equal(projected.entities[index].valuesEuros[metric], entity.missing[metric] ? null : centsToEuroEvidence(cents));
      }
      assert.deepEqual(projected.entities[index].missing, entity.missing);
    }
    assert.deepEqual(raw, before);
  }
});

test('COFOG euros, GDP percentages and reconciliation units match the official adapters', async () => {
  for (const query of [
    { dataset: 'istat_cofog', year: 2023, territory: 'IT', cofog: 'G070' },
    { dataset: 'eurostat_cofog', year: 2024, country: 'IT', cofog: 'GF07' },
  ]) {
    const raw = await queryPublicDataset(query);
    const before = structuredClone(raw);
    const projected = projectChatEvidence(query, raw);
    const row = projected.observations[0];
    assert.equal(row.amountEuros, query.dataset === 'istat_cofog' ? '131751000000.00' : '146075000000.00');
    assert.equal(row.amountCents, undefined);
    if (query.dataset === 'eurostat_cofog') {
      assert.equal(row.shareOfGdpPercent, '6.60');
      assert.equal(row.shareOfGdpHundredths, undefined);
      assert.deepEqual(projected.flags, raw.flags);
    } else assert.equal(projected.measure.unit, 'EUR');
    assert.equal(projected.reconciliation.toleranceEuros, centsToEuroEvidence(raw.reconciliation.toleranceCents));
    for (const key of ['source', 'period', 'caveats']) assert.deepEqual(projected[key], raw[key]);
    assert.deepEqual(raw, before);
  }
});

test('COFOG projection preserves provisional and break flags and observed zero', async () => {
  const query = { dataset: 'eurostat_cofog', year: 2024, country: 'IT', cofog: 'GF07' };
  const raw = await queryPublicDataset(query);
  raw.observations = [
    { geo: 'IT', year: 2024, function: 'GF07', amountCents: 0, shareOfGdpHundredths: 0, flag: 'p' },
    { geo: 'IT', year: 2023, function: 'GF07', amountCents: 101, shareOfGdpHundredths: 1, flag: 'b' },
  ];
  const rows = projectChatEvidence(query, raw).observations;
  assert.equal(rows[0].amountEuros, '0.00');
  assert.equal(rows[0].flag, 'p');
  assert.equal(rows[1].amountEuros, '1.01');
  assert.equal(rows[1].shareOfGdpPercent, '0.01');
  assert.equal(rows[1].flag, 'b');
});

test('national SSN history keeps years and provenance while converting the same metric contract', async () => {
  const { validateSsnNationalHistorySnapshot } = await import('../src/lib/ssn-national-history.ts');
  const raw = validateSsnNationalHistorySnapshot();
  const before = structuredClone(raw);
  const projected = projectChatEvidence({ dataset: 'openbdap_ssn_storico_nazionale' }, raw);
  assert.equal(projected.years.find(row => row.year === 2024).valuesEuros.personnelCost, '40378274916.49');
  assert.deepEqual(projected.years.map(row => row.year), raw.years.map(row => row.year));
  assert.deepEqual(projected.years.map(row => row.provenance), raw.years.map(row => row.provenance));
  assert.deepEqual(projected.source, raw.source);
  assert.equal(projected.dataMode, raw.dataMode);
  assert.deepEqual(raw, before);
});

test('State aid reaches the model in euros under a euro label', async () => {
  const query = { dataset: 'rna_aiuti_stato', table: 'region', code: 'lazio', year: 2024, family: 'sovvenzione' };
  const raw = await queryPublicDataset(query);
  const projected = projectChatEvidence(query, raw);
  assert.equal(raw.unit, 'centesimi di euro');
  // Euros still labelled as cents would be read a hundred times too small.
  assert.equal(projected.unit, 'euro');
  assert.equal(projected.rows[0].elementEuros, raw.rows[0].elementCents / 100);
});

test('a real SSN and COFOG comparison fits the evidence budget without removing accounting levels', async () => {
  const queries = [
    { dataset: 'openbdap_ssn_conto_economico', year: 2024, limit: 5 },
    { dataset: 'eurostat_cofog', year: 2024, country: 'IT', cofog: 'GF07' },
  ];
  let calls = 0;
  const answer = await executeByokChat(
    { provider: 'openai', model: 'test', apiKey: 'test-only-personal-key' },
    [{ role: 'user', content: 'Confronta i costi SSN e la spesa COFOG sanità nel 2024.' }],
    { signal: new AbortController().signal, fetcher: async (_url, init) => {
      calls++;
      if (calls === 1) return Response.json({ status: 'completed', output: [{ type: 'function_call', name: 'query_dvns', arguments: JSON.stringify({ queries }) }] });
      const context = JSON.parse(init.body).input.at(-1).content;
      const evidence = context.slice(context.indexOf('\n') + 1);
      assert.ok(evidence.length <= AI_MAX_EVIDENCE_CHARS, evidence.length);
      const results = JSON.parse(evidence);
      assert.equal(results[0].data.regions.length, 21);
      assert.equal(results[0].data.national.valuesEuros.productionCosts, '149195842747.69');
      assert.equal(results[1].data.observations[0].amountEuros, '146075000000.00');
      assert.ok(results.every(result => result.source.sources.length > 0));
      return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'Perimetri contabili distinti.' }] }] });
    } },
  );
  assert.equal(calls, 2);
  assert.equal(answer.evidence.length, 2);
});

test('a single Comune and a named ASL reach the model in euros, within budget, without the national extract note', async () => {
  const query = { dataset: 'siope_comuni', year: 2025, query: 'Macerata Campania' };
  const projected = projectChatEvidence(query, await queryPublicDataset(query));
  const [comune] = projected.municipalities;
  assert.equal(comune.totalEuros, '7463403.64');
  assert.equal(comune.perCapitaEuros, centsToEuroEvidence(Math.round(746_340_364 / 10_029)));
  assert.equal(Object.hasOwn(comune, 'totalCents'), false);
  assert.ok(comune.titles.every((title) => typeof title.amountEuros === 'string' && !Object.hasOwn(title, 'amountCents')));
  assert.doesNotMatch(JSON.stringify(projected), /Estratto degli aggregati/);
  assert.ok(JSON.stringify(projected).length < AI_MAX_EVIDENCE_CHARS);
  // An unknown name keeps null and an empty list: never a zero.
  const none = projectChatEvidence({ dataset: 'siope_comuni', year: 2025, query: 'Atlantide sul Mare' }, await queryPublicDataset({ dataset: 'siope_comuni', year: 2025, query: 'Atlantide sul Mare' }));
  assert.deepEqual(none.municipalities, []);

  const aslQuery = { dataset: 'siope_asl', year: 2025, query: 'Caserta', limit: 5 };
  const asl = projectChatEvidence(aslQuery, await queryPublicDataset(aslQuery));
  const [entity] = asl.entityTotals.entities;
  assert.match(entity.amountEuros, /^\d+\.\d\d$/);
  assert.equal(Object.hasOwn(entity, 'amountCents'), false);
  // The monthly rows are not handed to the model next to the yearly total.
  assert.equal(Object.hasOwn(asl, 'rows'), false);
  assert.ok(JSON.stringify(asl).length < AI_MAX_EVIDENCE_CHARS);
});

test('a named ASL is answered from the yearly totals alone, without scanning the monthly rows', async () => {
  const query = { dataset: 'siope_asl', year: 2025, query: 'Caserta' };
  const started = performance.now();
  const data = await queryPublicDataset(query, { entitySummary: true });
  const elapsed = performance.now() - started;
  assert.equal(Object.hasOwn(data, 'rows'), false);
  assert.equal(data.entityTotals.entities[0].codiceIpa, 'as_CE');
  // The monthly row search takes seconds on a cold function; the committed totals do not.
  assert.ok(elapsed < 1000, `entity summary took ${Math.round(elapsed)} ms`);
  // No entity matched: fall back to the full search instead of an empty answer.
  const fallback = await queryPublicDataset({ dataset: 'siope_asl', year: 2025, query: 'Atlantide', limit: 2 }, { entitySummary: true });
  assert.ok(Object.hasOwn(fallback, 'rows'));
});

test('the chat asks for the entity summary when it reads a named ASL', async () => {
  const seen = [];
  await executeByokChat({ provider: 'openai', model: 'gpt-4.1-mini', apiKey: 'test-only-personal-key-123' }, [{ role: 'user', content: "Quanto spende l'ASL di Caserta?" }], {
    signal: new AbortController().signal,
    queryDataset: async (query, options) => { seen.push(options); return { entityTotals: { matched: 0, entities: [], caveat: '' } }; },
    fetcher: async (url, init) => {
      const planning = JSON.parse(init.body).tool_choice;
      return Response.json({ status: 'completed', output: planning
        ? [{ type: 'function_call', name: 'query_dvns', arguments: JSON.stringify({ queries: [{ dataset: 'siope_asl', year: 2025, query: 'Caserta' }], clarification: '' }) }]
        : [{ type: 'message', content: [{ type: 'output_text', text: 'Risposta.' }] }] });
    },
  });
  assert.equal(seen[0].entitySummary, true);
});

test('payments and receipts of one city fit together in the chat evidence budget', async () => {
  const payments = { dataset: 'siope_comuni', year: 2025, query: 'Roma' };
  const receipts = { dataset: 'siope_entrate_comuni', year: 2025, query: 'Roma', limit: 5 };
  const size = JSON.stringify([
    projectChatEvidence(payments, await queryPublicDataset(payments)),
    projectChatEvidence(receipts, await queryPublicDataset(receipts)),
  ]).length;
  assert.ok(size < AI_MAX_EVIDENCE_CHARS * 0.5, `evidence ${size} characters`);
  // Receipts of a named Comune speak euros like the payments, without the national block.
  const projected = projectChatEvidence(receipts, await queryPublicDataset(receipts));
  assert.equal(projected.national, undefined);
  assert.equal(projected.municipalities[0].name, 'ROMA CAPITALE');
  assert.equal(projected.municipalities[0].totalCents, undefined);
  assert.equal(typeof projected.municipalities[0].totalEuros, 'string');
  assert.ok(projected.municipalities[0].titles.every((title) => title.amountCents === undefined && typeof title.amountEuros === 'string'));
});

test('ASL centre payments reach the chat in euros, never as cents', () => {
  const projected = projectChatEvidence({ dataset: 'siope_asl', query: 'Roma 1', year: 2024 }, {
    rows: [{ x: 1 }],
    entityTotals: { matched: 1, caveat: 'Totale annuo (amountCents, in centesimi). centralPayments: attributedCents e knownTotalCents.', entities: [{
      entityName: 'AZIENDA SANITARIA LOCALE ROMA 1', codiceIpa: 'aslrm', year: 2024, status: 'available', amountCents: 71074367700, topTitles: [],
      centralPayments: { attributedCents: 176527959354, attributedMonths: [2, 3], payer: 'LAZIO CREA', knownTotalCents: 247602327054, pooled: [{ name: 'GESTIONE', region: 'Lazio', amountCents: 57010967419, note: 'n' }] },
    }] },
  });
  const central = projected.entityTotals.entities[0].centralPayments;
  assert.equal(central.attributedEuros, '1765279593.54');
  assert.equal(central.knownTotalEuros, '2476023270.54');
  assert.equal(central.pooled[0].amountEuros, '570109674.19');
  assert.ok(!JSON.stringify(projected.entityTotals).includes('Cents'), JSON.stringify(projected.entityTotals));
});
