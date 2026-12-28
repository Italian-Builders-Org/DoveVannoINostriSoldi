import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/register-ts-alias.mjs';
const { executeByokChat } = await import('../src/lib/assistant/byok-engine.ts');
const { AiProviderError } = await import('../src/lib/assistant/provider-client.ts');
const { FREE_MODEL } = await import('../src/lib/assistant/free-contracts.ts');
const { FREE_RESERVE_MODEL } = await import('../src/lib/assistant/regolo-models.ts');
const { datasetCatalog } = await import('../src/lib/mcp/catalog.ts');
const { relevantDatasets } = await import('../src/lib/assistant/plan-catalog.ts');

const free = { provider: 'regolo', model: FREE_MODEL, apiKey: 'test-only-shared-regolo-key' };
const ask = (content) => [{ role: 'user', content }];
const plan = (value) => Response.json({ choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [{ type: 'function', function: { name: 'query_dvns', arguments: JSON.stringify({ queries: [], clarification: '', ...value }) } }] } }] });
const frame = (delta, finish = null) => `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
const stream = (text) => new Response(frame({ content: text }) + frame({}, 'stop') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
const limited = (headers) => new Response(null, { status: 429, headers });
const run = (fetcher, extra = {}) => executeByokChat(free, ask(extra.prompt ?? 'Quanto hanno speso i Comuni nel 2025?'), {
  signal: new AbortController().signal, regoloFallback: true, fetcher: async (url, init) => fetcher(JSON.parse(init.body)),
  queryDataset: async () => ({ totalEuro: 1 }), deadlines: { rateLimitWaitsMs: [5, 5] }, ...extra });

test('a limit on the main model moves the question to the reserve, whose limit is separate', async () => {
  const models = [];
  const result = await run((body) => { models.push(body.model); return body.model === FREE_MODEL ? limited() : body.stream ? stream('Risposta.') : plan({ queries: [{ dataset: 'siope_comuni', year: 2025 }] }); }, { onDelta() {} });
  assert.equal(result.text, 'Risposta.');
  assert.deepEqual(models, [FREE_MODEL, FREE_RESERVE_MODEL, FREE_MODEL, FREE_RESERVE_MODEL]);
});

test('with both models limited the turn waits, says so and then answers, in planning and in the answer', async () => {
  let plans = 0, answers = 0; const labels = [];
  const result = await run((body) => body.stream ? (++answers <= 2 ? limited() : stream('Risposta.')) : (++plans <= 2 ? limited() : plan({ queries: [{ dataset: 'siope_comuni', year: 2025 }] })),
    { onDelta() {}, onActivity: (item) => labels.push(item.label) });
  assert.equal(result.text, 'Risposta.');
  assert.equal(plans, 3); assert.equal(answers, 3);
  assert.equal(labels.filter((label) => /Molte richieste/.test(label)).length, 2);
});

test('a lasting limit ends as rate_limit after a bounded number of calls, and a long Retry-After is not waited for', async () => {
  let calls = 0;
  await assert.rejects(run(() => { calls++; return limited(); }), (error) => error instanceof AiProviderError && error.code === 'rate_limit');
  assert.equal(calls, 6, 'two models, first try plus two retries');
  calls = 0;
  await assert.rejects(run(() => { calls++; return limited({ 'retry-after': '3600' }); }), (error) => error.code === 'rate_limit');
  assert.equal(calls, 2);
});

test('stopping during the wait ends the turn at once', async () => {
  const controller = new AbortController(); let calls = 0;
  const work = run(() => { calls++; return limited(); }, { signal: controller.signal, deadlines: { rateLimitWaitsMs: [60_000] }, onActivity: (item) => { if (/Molte richieste/.test(item.label)) setTimeout(() => controller.abort(), 5); } });
  await assert.rejects(work); assert.equal(calls, 2);
});

test('the first plan sees every dataset but the details of the relevant ones only', async () => {
  let body;
  await run((value) => { body ??= value; return plan({ clarification: 'Quale anno?' }); }, { prompt: "Quanto spende lo Stato per l'istruzione?" });
  const system = body.messages[0].content;
  for (const { id } of datasetCatalog) assert.ok(system.includes(id), id);
  assert.ok(JSON.stringify(body).length < 30_000, `piano di ${JSON.stringify(body).length} caratteri`);
});

test('real questions find their dataset among the detailed ones', () => {
  for (const [question, id] of [
    ["Quanto spende lo Stato per l'istruzione?", 'openbdap_spesa_stato'], ['Quanto pesa il debito pubblico su ogni italiano?', 'debito_pubblico_italiano'],
    ['Quanto costano le pensioni?', 'pensioni'], ['Quanto ha speso il Comune di Milano nel 2024?', 'siope_comuni'], ['Quanti soldi del PNRR sono stati pagati?', 'pnrr'],
    ['Reddito medio a Bologna', 'mef_irpef_comunale'], ['Quanto spende la Lombardia per la sanità?', 'openbdap_ssn_conto_economico'], ['Quanta evasione IVA c’è in Italia?', 'iva'],
  ]) assert.ok([...relevantDatasets([question])].some((entry) => entry.includes(id)), `${question} → ${id}`);
});

test('a dataset chosen by title alone is planned again with its filters; an empty plan is checked against the full catalogue', async () => {
  const hidden = datasetCatalog.find(({ id }) => !relevantDatasets(['Quanto hanno speso i Comuni nel 2025?']).has(id)).id;
  const systems = [];
  await run((body) => { if (body.stream) return stream('Ok.'); systems.push(body.messages[0].content); return plan({ queries: [{ dataset: hidden }] }); }, { onDelta() {} });
  assert.equal(systems.length, 2);
  assert.ok(!systems[0].includes(`["${hidden}"`) && systems[1].includes(`["${hidden}"`));
  const empty = [];
  const result = await run((body) => { empty.push(body.messages[0].content.length); return plan({}); }, { prompt: 'Quanti gatti vivono in Italia oggi?' });
  assert.equal(empty.length, 2); assert.ok(empty[1] > empty[0] * 1.5);
  assert.match(result.text, /non consulta ancora/);
});

test('the population used as denominator is cited as population, not as municipal payments', async () => {
  const activities = [];
  const result = await run((body) => body.stream ? stream('55 euro.') : plan({ queries: [{ dataset: 'debito_pubblico_italiano' }], needsPopulation: true }),
    { prompt: 'Quanto pesa il debito su ogni italiano?', onDelta() {}, onActivity: (item) => activities.push(...(item.resources ?? [])), queryDataset: async (query) => query.dataset === 'siope_comuni' ? { populationCovered: 100 } : { totalEuro: 5500 } });
  assert.deepEqual(result.evidence.map((entry) => entry.title), [datasetCatalog.find(({ id }) => id === 'debito_pubblico_italiano').title, 'Popolazione residente']);
  assert.ok(result.evidence[1].sources.length && result.evidence[1].sources.every((source) => /ISTAT/i.test(source.name)));
  assert.equal(result.evidence[1].caveat, undefined);
  assert.ok(!activities.includes('Pagamenti dei Comuni'));
});
