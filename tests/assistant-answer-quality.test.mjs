import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/register-ts-alias.mjs';
const { executeByokChat } = await import('../src/lib/assistant/byok-engine.ts');
const { readProviderStream } = await import('../src/lib/assistant/provider-stream.ts');
const { projectChatEvidence } = await import('../src/lib/assistant/evidence-projection.ts');
const { createFollowUpSplitter, splitFollowUps } = await import('../src/lib/assistant/follow-ups.ts');
const { isAiResponse } = await import('../src/lib/assistant/byok-contracts.ts');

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
