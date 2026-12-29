import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/register-ts-alias.mjs';
const { executeByokChat } = await import('../src/lib/assistant/byok-engine.ts');
const { readProviderStream } = await import('../src/lib/assistant/provider-stream.ts');
const { projectChatEvidence } = await import('../src/lib/assistant/evidence-projection.ts');
const { createFollowUpSplitter, splitFollowUps } = await import('../src/lib/assistant/follow-ups.ts');
const { isAiResponse } = await import('../src/lib/assistant/byok-contracts.ts');
const { fitChatEvidenceResults } = await import('../src/lib/assistant/evidence-budget.ts');

const connection = { provider: 'regolo', model: 'deepseek-v4.1-flash', apiKey: 'test-only-personal-regolo-key' };
const signal = () => new AbortController().signal;
const plan = (value) => Response.json({ choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [{ type: 'function', function: { name: 'query_dvns', arguments: JSON.stringify({ clarification: '', ...value }) } }] } }] });
const frame = (delta, finish = null) => `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
const stream = (...texts) => new Response(texts.map((content) => frame({ content })).join('') + frame({}, 'stop') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });

test('a complete answer survives a long private reasoning phase', async () => {
  // About 1,300 reasoning frames (330 KB) before a short answer: seen live on the public-debt question.
  const reasoning = frame({ reasoning_content: 'x', padding: 'y'.repeat(160) }).repeat(1_300);
  assert.ok(reasoning.length > 262_144);
  const deltas = [];
  const text = await readProviderStream(new Response(reasoning + frame({ content: 'Risposta.' }) + frame({}, 'stop') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } }), connection, signal(), (delta) => deltas.push(delta));
  assert.equal(text, 'Risposta.');
  assert.deepEqual(deltas, ['Risposta.']);
});

test('a stream that never ends its line stays bounded', async () => {
  const response = new Response('data: ' + 'x'.repeat(300_000), { headers: { 'content-type': 'text/event-stream' } });
  await assert.rejects(readProviderStream(response, connection, signal(), () => {}), /stream_size/);
});

test('every amount reaches the model in euros, whatever the dataset, keeping zero and missing apart', () => {
  const projected = projectChatEvidence({ dataset: 'debito_pubblico_italiano' }, {
    units: { totalCents: 'centesimi di euro' },
    latest: { totalCents: 325_284_430_000_000, changeCents: -5, previousMonthCents: null, zeroCents: 0, count: 12 },
    seriesCents: [100, null],
    note: 'totalCents è lo stock',
  });
  assert.deepEqual(projected.latest, { totalEuros: 3_252_844_300_000, changeEuros: -0.05, previousMonthEuros: null, zeroEuros: 0, count: 12 });
  assert.deepEqual(projected.seriesEuros, [1, null]);
  assert.equal(projected.units.totalEuros, 'euro');
  assert.equal(projected.note, 'totalEuros è lo stock');
  assert.ok(!JSON.stringify(projected).includes('Cents'));
});

test('a plan asking for too many rows is narrowed, not refused with a second paid call', async () => {
  const reads = []; let calls = 0;
  await executeByokChat(connection, [{ role: 'user', content: 'Pagamenti dei Comuni nel 2025' }], { signal: signal(), onDelta() {},
    queryDataset: async (query) => { reads.push(query); return { total: 1 }; },
    fetcher: async () => (++calls === 1 ? plan({ queries: [{ dataset: 'siope_comuni', year: 2025, limit: 20 }, { dataset: 'siope_asl', year: 2025, limit: 20 }] }) : stream('Ecco.')) });
  assert.equal(calls, 2);
  assert.deepEqual(reads.map((query) => query.limit), [undefined, 5]);
});

test('one failed source does not throw away the other, and the model is told what is missing', async () => {
  let calls = 0, sent = '';
  const result = await executeByokChat(connection, [{ role: 'user', content: 'Quanto pesa il debito e quanti interessi paghiamo?' }], { signal: signal(), onDelta() {},
    queryDataset: async (query) => { if (query.dataset === 'eurostat_conti_pa') throw new Error('private detail'); return { totalCents: 100 }; },
    fetcher: async (_url, init) => { calls += 1; if (calls === 1) return plan({ queries: [{ dataset: 'debito_pubblico_italiano' }, { dataset: 'eurostat_conti_pa', year: 2025 }] }); sent = JSON.parse(init.body).messages.at(-1).content; return stream('Il debito è 1 euro.'); } });
  assert.equal(result.text, 'Il debito è 1 euro.');
  assert.deepEqual(result.evidence.map((entry) => entry.dataset), ['debito_pubblico_italiano']);
  assert.match(sent, /fontiNonDisponibili/);
  assert.ok(!sent.includes('private detail'));
});

test('two sources are read at the same time', async () => {
  let running = 0, peak = 0, calls = 0;
  await executeByokChat(connection, [{ role: 'user', content: 'Confronta 2024 e 2025' }], { signal: signal(), onDelta() {},
    queryDataset: async () => { running += 1; peak = Math.max(peak, running); await new Promise((resolve) => setTimeout(resolve, 10)); running -= 1; return { total: 1 }; },
    fetcher: async () => (++calls === 1 ? plan({ queries: [{ dataset: 'siope_comuni', year: 2024 }, { dataset: 'siope_comuni', year: 2025 }] }) : stream('Ecco.')) });
  assert.equal(peak, 2);
});

test('follow-up questions never leak into the answer, however the stream is cut', () => {
  const full = 'Totale **3,1**.\n\n[[seguito]]\n- E nel 2024?\n- E in Calabria?';
  for (let size = 1; size <= full.length; size += 1) {
    let shown = '';
    const splitter = createFollowUpSplitter((text) => { shown += text; });
    for (let at = 0; at < full.length; at += size) splitter.push(full.slice(at, at + size));
    splitter.flush();
    assert.equal(shown.trimEnd(), 'Totale **3,1**.', `chunk ${size}`);
  }
  // Text that only looks like the marker is still shown.
  let shown = '';
  const splitter = createFollowUpSplitter((text) => { shown += text; });
  splitter.push('Vedi [[se'); splitter.push('i]] qui'); splitter.flush();
  assert.equal(shown, 'Vedi [[sei]] qui');
});

test('follow-ups are short, distinct, real questions', () => {
  const { text, followUps } = splitFollowUps(`Ok.\n[[Seguito]]\n1. E nel 2024?\n- E nel 2024?\n- Quanto spende Roma?\n* Vai su https://example.com?\n- Non è una domanda\n- ${'a'.repeat(200)}?\n- **E Napoli?**\n- E Torino?`, 'Quanto spende roma?');
  assert.equal(text, 'Ok.');
  assert.deepEqual(followUps, ['E nel 2024?', 'E Napoli?', 'E Torino?']);
  assert.deepEqual(splitFollowUps('Solo testo.', 'x').followUps, []);
});

test('the engine returns follow-ups beside the text and the wire contract bounds them', async () => {
  let calls = 0, streamed = '';
  const result = await executeByokChat(connection, [{ role: 'user', content: 'Pagamenti dei Comuni nel 2025' }], { signal: signal(), onDelta: (text) => { streamed += text; },
    queryDataset: async () => ({ total: 1 }),
    fetcher: async () => (++calls === 1 ? plan({ queries: [{ dataset: 'siope_comuni', year: 2025 }] }) : stream('Uno.', '\n\n[[segu', 'ito]]\n- E nel 2024?')) });
  assert.equal(result.text, 'Uno.'); assert.equal(streamed.trimEnd(), 'Uno.');
  assert.deepEqual(result.followUps, ['E nel 2024?']);
  assert.ok(isAiResponse(result));
  assert.ok(!isAiResponse({ ...result, followUps: ['a?', 'b?', 'c?', 'd?'] }));
  assert.ok(!isAiResponse({ ...result, followUps: ['x'.repeat(500)] }));
});

test('a clarification offers complete questions to tap', async () => {
  const result = await executeByokChat(connection, [{ role: 'user', content: 'e nel 2025?' }], { signal: signal(),
    fetcher: async () => plan({ queries: [], clarification: 'Di quale ente?', suggestions: ['Quanto ha speso Roma nel 2025?'] }) });
  assert.equal(result.text, 'Di quale ente?');
  assert.deepEqual(result.followUps, ['Quanto ha speso Roma nel 2025?']);
});

test('a per-person value always comes with a population the model can cite', async () => {
  const reads = []; let calls = 0;
  const result = await executeByokChat(connection, [{ role: 'user', content: 'Quanto pesa il debito pubblico su ogni italiano?' }], { signal: signal(), onDelta() {},
    queryDataset: async (query) => { reads.push(query.dataset); return query.dataset === 'siope_comuni' ? { populationCovered: 58_963_455 } : { latest: { totalCents: 325_284_430_000_000, missingCents: null }, series: [{ totalCents: 1 }] }; },
    fetcher: async (_url, init) => { if (++calls === 1) return plan({ queries: [{ dataset: 'debito_pubblico_italiano' }], needsPopulation: true }); assert.match(init.body, /58963455/);
      // The division is the application's: the model rounded it wrong (55.150 instead of 55.167).
      const evidence = JSON.parse(JSON.parse(init.body).messages.at(-1).content.split('\n').at(-1));
      assert.deepEqual(evidence[0].euroPerAbitante, { 'latest.totalEuros': 55_167 }); return stream('Ecco.'); } });
  assert.deepEqual(reads, ['debito_pubblico_italiano', 'siope_comuni']);
  assert.equal(result.evidence.length, 2);
  // Already planned, or no room left: nothing is added.
  for (const queries of [[{ dataset: 'siope_comuni', year: 2025 }], [{ dataset: 'debito_pubblico_italiano' }, { dataset: 'eurostat_conti_pa' }]]) {
    reads.length = 0;
    await executeByokChat(connection, [{ role: 'user', content: 'Quanto a persona?' }], { signal: signal(), onDelta() {}, queryDataset: async (query) => { reads.push(query.dataset); return { total: 1 }; }, fetcher: async (_url, init) => (JSON.parse(init.body).stream ? stream('Ecco.') : plan({ queries, needsPopulation: true })) });
    assert.equal(reads.length, queries.length);
  }
});

test('a single oversized source is shortened, declaring what is left out, instead of refusing the question', () => {
  const rows = Array.from({ length: 900 }, (_, index) => ({ item: `Voce ${index}`, amountEuros: index }));
  const source = { dataset: 'parlamento_bilanci', title: 'Bilanci', sources: [] };
  const data = { totalEuros: 7, rows, nested: { months: rows.slice(0, 12) } };
  const fitted = fitChatEvidenceResults([{ query: { dataset: 'parlamento_bilanci' }, data, source }]);
  assert.equal(fitted.refused, false);
  const [entry] = fitted.results;
  assert.ok(JSON.stringify(fitted.results).length <= 24_000);
  assert.equal(entry.data.totalEuros, 7);
  // Short series stay whole; the long list says how many rows it had.
  assert.equal(entry.data.nested.months.length, 12);
  assert.ok(entry.data.rows.length >= 12 && entry.data.rows.length < 900);
  assert.equal(entry.righeOmesse.rows, 900 - entry.data.rows.length);
  assert.equal(data.rows.length, 900);
  // A source that is large without lists cannot be shortened honestly.
  assert.equal(fitChatEvidenceResults([{ query: { dataset: 'x' }, data: { text: 'a'.repeat(30_000) }, source }]).refused, true);
});

test('scaled shares and values reach the model as the number people read', () => {
  const projected = projectChatEvidence({ dataset: 'debito_pubblico_italiano' }, {
    holders: [{ shareBasisPoints: 1_887, changeBasisPoints: -5, missingBasisPoints: null }],
    units: { shareBasisPoints: 'punti base' },
    valueHundredths: 1_234, note: 'shareBasisPoints è la quota',
  });
  // 18.87% was reported as 1.9% when the model had to divide by itself.
  assert.deepEqual(projected.holders, [{ sharePercent: 18.87, changePercent: -0.05, missingPercent: null }]);
  assert.equal(projected.units.sharePercent, 'percento');
  assert.equal(projected.value, 12.34);
  assert.equal(projected.note, 'sharePercent è la quota');
});

test('a filter value the dataset does not know is corrected once with the reason it gave; an outage is not', async () => {
  const run = async (error) => {
    let calls = 0; const reads = [], systems = [];
    const result = await executeByokChat(connection, [{ role: 'user', content: 'Quante persone sono in povertà assoluta?' }], { signal: signal(), onDelta() {},
      queryDataset: async (query) => { reads.push(query); if (query.measure !== 'giusta') throw error; return { total: 1 }; },
      fetcher: async (_url, init) => { const body = JSON.parse(init.body); calls += 1; if (body.stream) return stream('Ecco.'); systems.push(body.messages[0].content); return plan({ queries: [{ dataset: 'istat_poverta_assoluta', measure: calls === 1 ? 'sbagliata' : 'giusta' }] }); } });
    return { calls, reads, systems, result };
  };
  const fixed = await run(new Error('Misura non riconosciuta: usare uno dei codici pubblicati, per esempio INCID_POVASS_FAM.'));
  assert.equal(fixed.result.text, 'Ecco.');
  assert.equal(fixed.reads.length, 2);
  assert.match(fixed.systems[1], /Misura non riconosciuta/);
  for (const error of [new TypeError('fetch failed'), new Error('Upstream HTTP 503'), new Error('ENOENT /srv/data/private.json')]) {
    const down = await run(error);
    assert.equal(down.calls, 1, error.message);
    assert.match(down.result.text, /Non riesco a ottenere dati verificabili/);
  }
});

test('a regional, local or foreign amount is never divided by the national population', async () => {
  for (const query of [{ dataset: 'openbdap_ssn_conto_economico', year: 2024, region: 'Calabria' }, { dataset: 'siope_asl', year: 2025, query: 'Bari' }, { dataset: 'eurostat_cofog', year: 2024, country: 'FR' }]) {
    let sent = ''; const reads = [];
    await executeByokChat(connection, [{ role: 'user', content: 'Quanto a persona?' }], { signal: signal(), onDelta() {},
      queryDataset: async (value) => { reads.push(value.dataset); return value.dataset === 'siope_comuni' ? { populationCovered: 58_963_455 } : { totalCents: 448_600_000_000 }; },
      fetcher: async (_url, init) => { if (!JSON.parse(init.body).stream) return plan({ queries: [query], needsPopulation: true }); sent = JSON.parse(init.body).messages.at(-1).content.split('\n').at(-1); return stream('Ecco.'); } });
    assert.deepEqual(reads, [query.dataset]);
    assert.ok(!sent.includes('euroPerAbitante'), query.dataset);
  }
});

test('a search over the site data opens the group it finds, with its own page and sources', async () => {
  const reads = [];
  const doc = { codice: 'appalti-senza-gara', titolo: 'Studio sugli appalti senza gara (/appalti/senza-gara): CIG ANAC', documento: { diretto: 161_066, sources: [{ label: 'CIG 2019-2025', url: 'https://dati.anticorruzione.it/opendata/dataset/cig-2025' }, { label: 'No', url: 'javascript:alert(1)' }] } };
  const queryDataset = async (query) => { reads.push(query); return query.code ? doc : { righe: query.query === 'appalti senza gara' ? [{ codice: 'appalti-senza-gara', titolo: doc.titolo }] : [] }; };
  let evidence;
  const result = await executeByokChat(connection, [{ role: 'user', content: 'Quanti appalti senza gara ci sono?' }], { signal: signal(), onDelta() {}, queryDataset,
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); if (!body.stream) return plan({ queries: [{ dataset: 'dati_sito', query: 'appalti senza gara' }] }); evidence = body.messages.at(-1).content; return stream('Sono 161.066.'); } });
  assert.deepEqual(reads.map(({ code }) => code), [undefined, 'appalti-senza-gara']);
  assert.match(evidence, /161066/);
  assert.deepEqual(result.evidence, [{ dataset: 'dati_sito', title: 'Studio sugli appalti senza gara', href: '/appalti/senza-gara', sources: [{ name: 'CIG 2019-2025', url: 'https://dati.anticorruzione.it/opendata/dataset/cig-2025' }] }]);
  assert.equal(result.siteLinks[0].href, '/appalti/senza-gara');
});

test('several groups found: the planner picks one by its code; none found: the reader gets the site search', async () => {
  const groups = [{ codice: 'parlamentari-redditi', titolo: 'Redditi dichiarati dai parlamentari' }, { codice: 'eurostat-redditi', titolo: 'Disuguaglianza del reddito' }];
  const systems = [], reads = [], steps = new Map();
  const ask = (found) => executeByokChat(connection, [{ role: 'user', content: 'Quanto dichiarano i parlamentari?' }], { signal: signal(), onDelta() {}, onActivity: (step) => steps.set(step.id, step.status),
    queryDataset: async (query) => { reads.push(query); return query.code ? { codice: query.code, titolo: 'Redditi dichiarati dai parlamentari', documento: { media: 1 } } : { righe: found }; },
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); if (body.stream) return stream('Ecco.'); systems.push(body.messages[0].content); return plan({ queries: [systems.length === 1 ? { dataset: 'dati_sito', query: 'redditi parlamentari' } : { dataset: 'dati_sito', code: 'parlamentari-redditi' }] }); } });
  assert.equal((await ask(groups)).text, 'Ecco.');
  assert.match(systems[1], /parlamentari-redditi/);
  assert.equal(reads.at(-1).code, 'parlamentari-redditi');
  systems.length = reads.length = 0; steps.clear();
  const missing = await ask([]);
  assert.match(missing.text, /Non ho trovato/);
  assert.ok(reads.every((query) => !query.code));
  // A step left running would be shown as «Ricerca interrotta».
  assert.deepEqual([...new Set(steps.values())], ['done']);
});

test('an outage reported in words is not taken for a wrong filter', async () => {
  let plans = 0;
  await executeByokChat(connection, [{ role: 'user', content: 'Quanto spende il Ministero della Difesa?' }], { signal: signal(), onDelta() {},
    queryDataset: async () => { throw new Error('OpenBDAP package_search ha restituito HTML invece di JSON'); }, fetcher: async () => { plans++; return plan({ queries: [{ dataset: 'openbdap_spesa_stato', year: 2026, month: 6 }] }); } });
  assert.equal(plans, 1);
});

test('one source out of two refuses a filter: the corrected plan reads both', async () => {
  let evidence;
  const queries = (query) => [{ dataset: 'openbdap_spesa_stato' }, { dataset: 'siope_asl', query }];
  const rejected = [];
  await executeByokChat(connection, [{ role: 'user', content: 'Quanto è aumentata la spesa per la difesa?' }], { signal: signal(), onDelta() {},
    queryDataset: async (query) => { if (query.query === 'Milano') throw new Error('Ente non trovato. Nomi simili: «ATS Milano».'); return { letto: query.dataset }; },
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); if (body.stream) { evidence = body.messages.at(-1).content; return stream('Ecco.'); } const refused = body.messages[0].content.split('è stato rifiutato')[1]; if (refused) rejected.push(refused); return plan({ queries: queries(refused ? 'ATS Milano' : 'Milano') }); } });
  assert.equal(rejected.length, 1);
  assert.match(rejected[0], /ATS Milano/);
  assert.match(rejected[0], /Esempio valido per siope_asl/);
  assert.match(evidence, /"letto":"openbdap_spesa_stato"/);
  assert.match(evidence, /"letto":"siope_asl"/);
});

test('a failed correction still answers from the source that replied', async () => {
  const result = await executeByokChat(connection, [{ role: 'user', content: 'Quanto è aumentata la spesa per la difesa?' }], { signal: signal(), onDelta() {},
    queryDataset: async (query) => { if (query.mission) throw new Error('Missione non disponibile.'); return { letto: 1 }; },
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); if (body.stream) return stream('Risposta parziale.'); if (body.messages[0].content.includes('è stato rifiutato')) return new Response('{}', { status: 400 }); return plan({ queries: [{ dataset: 'openbdap_spesa_stato' }, { dataset: 'openbdap_legge_bilancio_storico', mission: 'Difesa' }] }); } });
  assert.equal(result.text, 'Risposta parziale.');
});

test('a source down for the running year is read at its latest period, unless the reader named the period', async () => {
  const ask = async (content) => {
    const reads = [];
    await executeByokChat(connection, [{ role: 'user', content }], { signal: signal(), onDelta() {},
      queryDataset: async (query) => { reads.push(query.year); if (query.year === 2026) throw new Error('OpenBDAP package_search ha restituito HTML invece di JSON'); return { anno: 2025 }; },
      fetcher: async (_url, init) => JSON.parse(init.body).stream ? stream('Ecco.') : plan({ queries: [{ dataset: 'openbdap_spesa_stato', year: 2026 }] }) });
    return reads;
  };
  assert.deepEqual(await ask('Quanto spende lo Stato per l’istruzione?'), [2026, undefined]);
  assert.deepEqual(await ask('Quanto ha speso lo Stato per l’istruzione nel 2026?'), [2026]);
});

test('a single title sharing one word with the search is not opened by itself', async () => {
  const reads = [];
  const result = await executeByokChat(connection, [{ role: 'user', content: 'Quanti contributi hanno ricevuto i giornali?' }], { signal: signal(), onDelta() {},
    queryDataset: async (query) => { reads.push(query); return { righe: query.query === 'contributi' ? [{ codice: 'arera-entrate', titolo: 'ARERA, entrate e contributi' }] : [] }; },
    fetcher: async (_url, init) => { const system = JSON.parse(init.body).messages[0].content; return plan({ queries: system.includes('arera-entrate') ? [] : [{ dataset: 'dati_sito', query: 'contributi editoria' }] }); } });
  assert.ok(reads.every((query) => !query.code));
  assert.match(result.text, /Non ho trovato/);
});

/** The finder shows two numbered lists: the number of the first line that contains the text. */
const numberOf = (system, text) => Number(system.split('\n').find((line) => /^\d+ /u.test(line) && line.includes(text)).match(/^\d+/u)[0]);
const isFinder = (body) => body.messages[0].content.includes('\nPAGINE\n');
const siteIndex = (rows) => ({ totale: rows.length, righe: rows });

test('a question in other words than the titles: the data is chosen by meaning and opened', async () => {
  const reads = [];
  const result = await executeByokChat(connection, [{ role: 'user', content: 'Quanti dipendenti pubblici ci sono?' }], { signal: signal(), onDelta() {},
    queryDataset: async (query) => { reads.push(query); return query.code ? { codice: query.code, titolo: 'Conto Annuale, personale PA', documento: { addetti: 3_300_000 } } : siteIndex(query.query ? [] : [{ codice: 'conto-annuale', titolo: 'Conto Annuale, personale PA' }]); },
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); if (body.stream) return stream('Sono 3,3 milioni.');
      if (!isFinder(body)) return plan({ queries: [{ dataset: 'dati_sito', query: 'dipendenti pubblici occupati' }] });
      const system = body.messages[0].content; return plan({ dati: [numberOf(system, 'Conto Annuale, personale PA'), 99_999], pagine: [numberOf(system, 'Personale PA 2010-2024')] }); } });
  assert.equal(result.text, 'Sono 3,3 milioni.');
  assert.equal(reads.at(-1).code, 'conto-annuale');
  assert.ok(result.siteLinks.some(({ href }) => href === '/personale-pa/conto-annuale'));
});

test('a topic with only a page names that page; one the site does not have is not promised', async () => {
  const ask = (choice) => executeByokChat(connection, [{ role: 'user', content: 'Quanto costa il ponte sullo Stretto?' }], { signal: signal(), onDelta() {}, queryDataset: async () => siteIndex([]),
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); return plan(isFinder(body) ? choice(body.messages[0].content) : { queries: [] }); } });
  const page = await ask((system) => ({ pagine: [numberOf(system, 'Opere pubbliche (Fondi e progetti)')] }));
  assert.match(page.text, /\[Opere pubbliche\]\(\/opere\)/);
  assert.equal(page.siteLinks[0].href, '/opere');
  const none = await ask(() => ({}));
  assert.match(none.text, /Non ho trovato/);
  assert.doesNotMatch(none.text, /li mostra|trovi i numeri/);
  assert.match(none.siteLinks[0].href, /^\/cerca\?q=/);
});

test('a dataset chosen by meaning is planned again with its filters in sight', async () => {
  const reads = []; let plans = 0;
  await executeByokChat(connection, [{ role: 'user', content: 'Quanti soldi vanno ai ricoveri?' }], { signal: signal(), onDelta() {},
    queryDataset: async (query) => { if (query.dataset === 'dati_sito') return siteIndex([]); reads.push(query); return { totale: 1 }; },
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); if (body.stream) return stream('Ecco.'); if (isFinder(body)) return plan({ dati: [numberOf(body.messages[0].content, 'Conto Economico degli enti del SSN')] });
      plans += 1; return plan({ queries: plans === 1 ? [] : [{ dataset: 'openbdap_ssn_conto_economico', year: 2024 }] }); } });
  assert.equal(plans, 2);
  assert.deepEqual(reads.map(({ dataset, year }) => [dataset, year]), [['openbdap_ssn_conto_economico', 2024]]);
});

test('the list of the site data is read once, and a failed read is not remembered', async () => {
  const { siteDataTitles } = await import('../src/lib/assistant/site-finder.ts');
  let reads = 0, down = true;
  const read = async ({ offset = 0 }) => { reads += 1; if (down) throw new Error('giù'); return { totale: 150, righe: Array.from({ length: offset ? 50 : 100 }, (_, index) => ({ codice: `c${offset + index}`, titolo: `Titolo ${offset + index}` })) }; };
  await assert.rejects(siteDataTitles(read, read, 0));
  down = false;
  assert.equal((await siteDataTitles(read, read, 1)).length, 150);
  assert.equal((await siteDataTitles(read, read, 60_000)).length, 150);
  assert.equal(reads, 3);
  await siteDataTitles(read, read, 11 * 60_000);
  assert.equal(reads, 5);
});

test('two searches that find nothing are never read as data', async () => {
  let answered = false;
  const result = await executeByokChat(connection, [{ role: 'user', content: 'È vero che spendiamo 100 miliardi per i migranti?' }], { signal: signal(), onDelta() {}, queryDataset: async () => siteIndex([]),
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); if (body.stream) { answered = true; return stream('No.'); } return plan(isFinder(body) ? {} : { queries: [{ dataset: 'dati_sito', query: 'migranti' }, { dataset: 'dati_sito', query: 'immigrazione' }] }); } });
  assert.equal(answered, false);
  assert.match(result.text, /Non ho trovato/);
});

test('a group that keeps its rows in tables brings the short ones, and a long series keeps its latest years', async () => {
  let evidence; const reads = [];
  const years = Array.from({ length: 100 }, (_, index) => ({ year: 1926 + index, averageCents: 100_000 + index, note: 'x'.repeat(400) }));
  await executeByokChat(connection, [{ role: 'user', content: 'Quanto guadagna un insegnante?' }], { signal: signal(), onDelta() {},
    queryDataset: async (query) => { reads.push(query.table); if (query.table === 'rotta') throw new Error('giù'); if (query.table) return { dati: [{ label: 'Scuola', years }] };
      return { codice: 'retribuzioni', titolo: 'Retribuzioni medie', tabelle: [{ table: 'provenance.years', righe: 18 }, { table: 'tutti', righe: 9_000 }, { table: 'groups', righe: 14 }, { table: 'rotta', righe: 3 }], documento: {} }; },
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); if (!body.stream) return plan({ queries: [{ dataset: 'dati_sito', code: 'retribuzioni' }] }); evidence = body.messages.at(-1).content.split('\n').at(-1); return stream('Ecco.'); } });
  assert.deepEqual(reads, [undefined, 'groups', 'rotta']);
  const [{ data, righeOmesse }] = JSON.parse(evidence);
  assert.equal(data.righePerTabella.groups[0].years.at(-1).year, 2025);
  assert.equal(data.righePerTabella.groups[0].years.at(-1).averageEuros, 1_000.99);
  assert.ok(Object.values(righeOmesse).some((count) => count > 0));
});

test('a plan that says nothing covers the question searches the whole site, whatever it writes', async () => {
  const ask = (plan1) => executeByokChat(connection, [{ role: 'user', content: 'Quanto prende un magistrato?' }], { signal: signal(), onDelta() {}, queryDataset: async () => siteIndex([]),
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); return plan(isFinder(body) ? { pagine: [numberOf(body.messages[0].content, 'Costo della magistratura')] } : { queries: [], ...plan1 }); } });
  assert.match((await ask({ esito: 'non_trovato', clarification: 'Il progetto non tratta gli stipendi dei magistrati.' })).text, /\/studi\/costo-magistratura/);
  assert.equal((await ask({ esito: 'chiedi', clarification: 'Di quale anno?' })).text, 'Di quale anno?');
  // A question to the reader wins over a dataset named next to it.
  assert.equal((await ask({ esito: 'chiedi', clarification: 'Fondi o saldo?', queries: [{ dataset: 'eurostat_conti_pa' }] })).text, 'Fondi o saldo?');
});

test('the topic written next to the State accounts does not cost a second plan', async () => {
  let plans = 0; const reads = [];
  await executeByokChat(connection, [{ role: 'user', content: 'How much does Italy spend on defence?' }], { signal: signal(), onDelta() {}, queryDataset: async (query) => { reads.push(query); return { letto: 1 }; },
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); if (body.stream) return stream('32 billion.'); plans += 1; return plan({ esito: 'leggi', queries: [{ dataset: 'openbdap_spesa_stato', query: 'Difesa' }] }); } });
  assert.equal(plans, 1);
  assert.deepEqual(reads.map(({ dataset, query }) => [dataset, query]), [['openbdap_spesa_stato', undefined]]);
});

test('a provider failure during the search by meaning is reported as such, never as «not found»', async () => {
  const ask = (finder) => executeByokChat(connection, [{ role: 'user', content: 'Quanto costa il ponte sullo Stretto?' }], { signal: signal(), onDelta() {}, queryDataset: async () => siteIndex([]),
    fetcher: async (_url, init) => isFinder(JSON.parse(init.body)) ? finder() : plan({ queries: [], esito: 'non_trovato' }) });
  await assert.rejects(ask(() => new Response('{}', { status: 429 })), { code: 'rate_limit' });
  // An unreadable choice is only an empty one.
  assert.match((await ask(() => plan({ dati: 'nessuno' }))).text, /Non ho trovato/);
});

test('two refused plans still open the data found by meaning', async () => {
  const result = await executeByokChat(connection, [{ role: 'user', content: 'Quanti dipendenti pubblici ci sono?' }], { signal: signal(), onDelta() {},
    queryDataset: async (query) => query.code ? { codice: query.code, titolo: 'Dipendenti', documento: { n: 1 } } : siteIndex([{ codice: 'dipendenti', titolo: 'Dipendenti della PA' }]),
    fetcher: async (_url, init) => { const body = JSON.parse(init.body); if (body.stream) return stream('3,4 milioni.'); return plan(isFinder(body) ? { dati: [numberOf(body.messages[0].content, 'Dipendenti della PA')] } : { queries: [{ dataset: 'siope_comuni', chamber: 'camera' }] }); } });
  assert.equal(result.text, '3,4 milioni.');
});
