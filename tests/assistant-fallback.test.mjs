import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/register-ts-alias.mjs';
const { executeByokChat } = await import('../src/lib/assistant/byok-engine.ts');
const { AiProviderError, AiTurnError } = await import('../src/lib/assistant/provider-client.ts');
const { FREE_MODEL } = await import('../src/lib/assistant/free-contracts.ts');
const { FREE_RESERVE_MODEL } = await import('../src/lib/assistant/regolo-models.ts');
const { AI_CHAT_DEADLINES } = await import('../src/lib/assistant/byok-engine.ts');

const freeConnection = { provider: 'regolo', model: FREE_MODEL, apiKey: 'test-only-shared-regolo-key' };
const personalConnection = { provider: 'openai', model: 'gpt-4.1-mini', apiKey: 'test-only-personal-key-123' };
const messages = [{ role: 'user', content: 'Quali dati avete?' }];
// A text attachment makes the answer phase run even when the plan has no dataset queries.
const withFile = [{ role: 'user', content: 'Leggi il file', attachments: [{ kind: 'text', name: 'note.txt', mime: 'text/plain', text: 'Dati di prova', note: '' }] }];
const deadlines = { planningTimeoutMs: 1000, planningHedgeMs: 10_000, firstTokenTimeoutMs: 1000, firstTokenHedgeMs: 10_000, idleTimeoutMs: 10_000 };
const planReply = (clarification = 'Quale anno?') => Response.json({ choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [{ function: { name: 'query_dvns', arguments: JSON.stringify({ queries: [], clarification }) } }] } }] });
const sse = (frames) => new Response(new ReadableStream({ start(c) { for (const frame of frames) c.enqueue(frame); c.close(); }, cancel() {} }), { headers: { 'content-type': 'text/event-stream' } });
const content = (text) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: null }] })}\n\n`);
const broken = (frames, delayMs) => new Response(new ReadableStream({ start(c) { for (const frame of frames) c.enqueue(frame); setTimeout(() => c.error(new Error('upstream reset')), delayMs); }, cancel() {} }), { headers: { 'content-type': 'text/event-stream' } });
const terminal = new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);

test('free planning recovers once on recoverable provider errors with the reserve model', async () => {
  for (const status of [500, 503, 404]) {
    const calls = [];
    const result = await executeByokChat(freeConnection, messages, { signal: new AbortController().signal, regoloFallback: true, deadlines,
      fetcher: async (url, init) => { calls.push(JSON.parse(init.body)); return calls.length === 1 ? new Response(null, { status }) : planReply(); } });
    assert.deepEqual(calls.map(call => call.model), [FREE_MODEL, FREE_RESERVE_MODEL]);
    assert.ok(calls.every(call => call.disable_fallbacks === true));
    assert.ok(calls.every(call => call.reasoning_effort === undefined || call.reasoning_effort === 'low'));
    assert.equal(result.model, FREE_RESERVE_MODEL);
    assert.equal(result.text, 'Quale anno?');
  }
});

test('free planning recovers a truncated tool-call response and keeps the raised token cap for reasoning models', async () => {
  const calls = [];
  const result = await executeByokChat(freeConnection, messages, { signal: new AbortController().signal, regoloFallback: true, deadlines,
    fetcher: async (url, init) => { calls.push(JSON.parse(init.body)); return calls.length === 1 ? Response.json({ choices: [{ finish_reason: 'length', message: { content: '' } }] }) : planReply(); } });
  assert.equal(result.model, FREE_RESERVE_MODEL);
  assert.equal(calls[0].max_tokens, 2048);
  // glm5.3 burns reasoning tokens inside max_tokens: the cap is raised for it only,
  // while the 8_000-character text limit still applies downstream.
  assert.equal(calls[1].max_tokens, 4096);
});

test('planning on definitive HTTP errors never enters the reserve', async () => {
  for (const status of [401, 402, 403, 429]) {
    let calls = 0;
    await assert.rejects(executeByokChat(freeConnection, messages, { signal: new AbortController().signal, regoloFallback: true, deadlines,
      fetcher: async () => { calls++; return new Response(null, { status }); } }), AiProviderError);
    assert.equal(calls, 1);
  }
});

test('personal mode never retries, not even on recoverable errors', async () => {
  let calls = 0;
  await assert.rejects(executeByokChat(personalConnection, messages, { signal: new AbortController().signal, deadlines,
    fetcher: async () => { calls++; return new Response(null, { status: 503 }); } }), AiProviderError);
  assert.equal(calls, 1);
});

test('abort never enters the reserve, in planning or mid-answer', async () => {
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(executeByokChat(freeConnection, messages, { signal: controller.signal, regoloFallback: true, deadlines,
    fetcher: async () => { calls++; controller.abort(); throw new TypeError('cancelled'); } }));
  assert.equal(calls, 1);

  const streamController = new AbortController();
  let streamCalls = 0;
  const chunks = [];
  const body = `data: ${JSON.stringify({ choices: [{ delta: { content: 'P' }, finish_reason: null }] })}\n\n`;
  await assert.rejects(executeByokChat(freeConnection, withFile, { signal: streamController.signal, regoloFallback: true, deadlines: { ...deadlines, firstTokenHedgeMs: 10_000 },
    onDelta: text => { chunks.push(text); streamController.abort(); },
    fetcher: async () => { streamCalls++; return streamCalls === 1 ? planReply() : new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(body)); }, cancel() {} }), { headers: { 'content-type': 'text/event-stream' } }); } }));
  assert.equal(streamCalls, 2);
  assert.deepEqual(chunks.join(''), 'P');
});

test('regolo personal glm5.2 keeps its per-model reasoning configuration through the engine', async () => {
  const bodies = [];
  const file = { kind: 'text', name: 'note.txt', mime: 'text/plain', text: 'Dati di prova', note: '' };
  const result = await executeByokChat({ provider: 'regolo', model: 'glm5.2', apiKey: 'test-only-personal-regolo-key' }, [{ role: 'user', content: 'Leggi', attachments: [file] }], {
    signal: new AbortController().signal, deadlines, fetcher: async (url, init) => {
      bodies.push(JSON.parse(init.body));
      return bodies.length === 1 ? planReply('File letto') : Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'Dati di prova.' } }] });
    },
  });
  assert.ok(bodies.every(body => body.reasoning_effort === 'none'));
  assert.ok(bodies.every(body => body.max_tokens === 2048));
  assert.equal(result.text, 'Dati di prova.');
});

test('an interrupted free stream regenerates once on the reserve with an honest reset', async () => {
  const calls = [];
  const events = [];
  const frames = (text) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: null }] })}\n\n`);
  const terminal = new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  const result = await executeByokChat(freeConnection, withFile, {
    signal: new AbortController().signal, regoloFallback: true, deadlines: { ...deadlines, firstTokenHedgeMs: 10_000, idleTimeoutMs: 300 },
    onDelta: text => events.push({ type: 'delta', text }),
    onReset: () => events.push({ type: 'reset' }),
    fetcher: async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push(body);
      if (calls.length === 1) return planReply('Primo piano');
      if (calls.length === 2) {
        // The producing stream dies mid-text after two deltas, with no terminal event.
        return new Response(new ReadableStream({ start(c) { c.enqueue(frames('Rispo')); c.enqueue(frames('sta par')); setTimeout(() => c.error(new Error('ECONNRESET')), 20); }, cancel() {} }), { headers: { 'content-type': 'text/event-stream' } });
      }
      return new Response(new ReadableStream({ start(c) { c.enqueue(frames('Nessun dato per questo piano.')); c.enqueue(terminal); c.close(); }, cancel() {} }), { headers: { 'content-type': 'text/event-stream' } });
    },
  });
  assert.deepEqual(calls.map(call => call.model), [FREE_MODEL, FREE_MODEL, FREE_RESERVE_MODEL]);
  assert.deepEqual(events, [{ type: 'delta', text: 'Rispo' }, { type: 'delta', text: 'sta par' }, { type: 'reset' }, { type: 'delta', text: 'Nessun dato per questo piano.' }]);
  assert.equal(result.model, FREE_RESERVE_MODEL);
  assert.equal(result.text, 'Nessun dato per questo piano.');
});

test('a free turn without a usable reserve closes as interrupted and keeps partial text out of done', async () => {
  const file = { kind: 'image', name: 'foto.jpg', mime: 'image/jpeg', data: '/9j/AAAA', width: 10, height: 10, note: '' };
  const chunks = [];
  const calls = [];
  const frames = (text) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: null }] })}\n\n`);
  const error = await executeByokChat(freeConnection, [{ role: 'user', content: 'Che cosa mostra la foto?', attachments: [file] }], {
    signal: new AbortController().signal, regoloFallback: true, deadlines,
    onDelta: text => chunks.push(text),
    fetcher: async (url, init) => {
      calls.push(JSON.parse(init.body));
      if (calls.length === 1) return planReply('Primo piano');
      // glm5.3 has no vision: the turn with images has no reserve to regenerate with.
      return new Response(new ReadableStream({ start(c) { c.enqueue(frames('Vedo ')); setTimeout(() => c.error(new Error('reset')), 10); }, cancel() {} }), { headers: { 'content-type': 'text/event-stream' } });
    },
  }).then(() => { throw new Error('must reject'); }, error => error);
  assert.ok(error instanceof AiTurnError && error.code === 'interrupted');
  assert.deepEqual(chunks.join(''), 'Vedo ');
  assert.equal(calls.length, 2);
  // The free image turn stays on the vision model instead of being rejected.
  assert.ok(calls.every(call => call.model === FREE_MODEL));
});

test('personal mode closes as interrupted when its stream dies mid-text', async () => {
  const file = { kind: 'text', name: 'note.txt', mime: 'text/plain', text: 'Dati di prova', note: '' };
  let calls = 0;
  const chunks = [];
  const frames = (text) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: null }] })}\n\n`);
  const error = await executeByokChat({ provider: 'openrouter', model: 'test/model', apiKey: 'test-only-personal-key-123' }, [{ role: 'user', content: 'Leggi', attachments: [file] }], {
    signal: new AbortController().signal, deadlines,
    onDelta: text => chunks.push(text),
    fetcher: async () => {
      calls++;
      if (calls === 1) return planReply('');
      return new Response(new ReadableStream({ start(c) { c.enqueue(frames('Parziale ')); setTimeout(() => c.error(new Error('upstream reset')), 10); }, cancel() {} }), { headers: { 'content-type': 'text/event-stream' } });
    },
  }).then(() => { throw new Error('must reject'); }, error => error);
  assert.ok(error instanceof AiTurnError && error.code === 'interrupted');
  assert.equal(calls, 2);
  assert.deepEqual(chunks.join(''), 'Parziale ');
});

test('a free answer whose planning was recovered still starts from the primary model', async () => {
  const file = { kind: 'text', name: 'note.txt', mime: 'text/plain', text: 'Dati di prova', note: '' };
  const calls = [];
  const terminal = new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  const frames = (text) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: null }] })}\n\n`);
  const result = await executeByokChat(freeConnection, [{ role: 'user', content: 'Leggi', attachments: [file] }], {
    signal: new AbortController().signal, regoloFallback: true, deadlines,
    fetcher: async (url, init) => {
      calls.push(JSON.parse(init.body));
      if (calls.length === 1) return new Response(null, { status: 503 });
      if (calls.length === 2) return planReply('Piano');
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'Dati di prova.' } }] });
    },
  });
  assert.deepEqual(calls.map(call => call.model), [FREE_MODEL, FREE_RESERVE_MODEL, FREE_MODEL]);
  assert.equal(result.model, FREE_MODEL);
  assert.equal(result.text, 'Dati di prova.');
});

// A stream that emits each frame after its own delay, then optionally the terminal event.
const timed = (steps, { end = true, signal } = {}) => new Response(new ReadableStream({
  async start(c) {
    for (const [delay, text] of steps) {
      await new Promise(resolve => setTimeout(resolve, delay));
      if (signal?.aborted) return;
      c.enqueue(content(text));
    }
    if (end) { c.enqueue(terminal); c.close(); }
  },
  cancel() {},
}), { headers: { 'content-type': 'text/event-stream' } });
const slowPlan = (ms, signal, reply) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => resolve(reply), ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); reject(new DOMException('aborted', 'AbortError')); }, { once: true });
});

test('a slow free plan is hedged on the reserve, which wins, and the slow call is cancelled', async () => {
  const calls = [];
  const result = await executeByokChat(freeConnection, messages, {
    signal: new AbortController().signal, regoloFallback: true, deadlines: { ...deadlines, planningHedgeMs: 40 },
    onActivity: () => {},
    fetcher: async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ model: body.model, signal: init.signal });
      return body.model === FREE_MODEL ? slowPlan(5_000, init.signal, planReply('dal principale')) : planReply('dalla riserva');
    },
  });
  assert.deepEqual(calls.map(call => call.model), [FREE_MODEL, FREE_RESERVE_MODEL]);
  assert.equal(result.text, 'dalla riserva');
  assert.equal(result.model, FREE_RESERVE_MODEL);
  assert.ok(calls[0].signal.aborted, 'the losing planning call is aborted');
});

test('a slow first token is hedged on the reserve; only the winner writes the turn', async () => {
  const calls = [];
  const deltas = [];
  const activities = [];
  const result = await executeByokChat(freeConnection, withFile, {
    signal: new AbortController().signal, regoloFallback: true, deadlines: { ...deadlines, firstTokenHedgeMs: 40 },
    onDelta: text => deltas.push(text),
    onActivity: activity => activities.push(activity.label),
    fetcher: async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ model: body.model, stream: body.stream, signal: init.signal });
      if (!body.stream) return planReply('');
      return body.model === FREE_MODEL ? timed([[2_000, 'tardi']], { signal: init.signal }) : timed([[0, 'Subito.']]);
    },
  });
  assert.deepEqual(calls.filter(call => call.stream).map(call => call.model), [FREE_MODEL, FREE_RESERVE_MODEL]);
  assert.deepEqual(deltas.join(''), 'Subito.');
  assert.equal(result.text, 'Subito.');
  assert.equal(result.model, FREE_RESERVE_MODEL);
  assert.ok(calls.find(call => call.stream && call.model === FREE_MODEL).signal.aborted);
  assert.ok(activities.includes('Passo a un modello più rapido'), 'the switch is shown honestly');
});

test('a live stream longer than the first-token cap is never cut while tokens keep arriving', async () => {
  const deltas = [];
  const steps = Array.from({ length: 8 }, (_, i) => [40, `p${i} `]);
  const result = await executeByokChat(freeConnection, withFile, {
    signal: new AbortController().signal, regoloFallback: true,
    deadlines: { ...deadlines, firstTokenTimeoutMs: 100, firstTokenHedgeMs: 10_000, idleTimeoutMs: 100 },
    onDelta: text => deltas.push(text),
    fetcher: async (url, init) => JSON.parse(init.body).stream ? timed(steps) : planReply(''),
  });
  // ~320 ms of streaming, three times the first-token cap, completes intact.
  assert.equal(result.text, steps.map(([, text]) => text).join('').trim());
  assert.equal(deltas.length, 8);
});

test('a stream that goes silent past the idle timeout closes as interrupted in personal mode', async () => {
  const deltas = [];
  const error = await executeByokChat({ provider: 'openrouter', model: 'test/model', apiKey: 'test-only-personal-key-123' }, withFile, {
    signal: new AbortController().signal, deadlines: { ...deadlines, idleTimeoutMs: 60 },
    onDelta: text => deltas.push(text),
    fetcher: async (url, init) => JSON.parse(init.body).stream ? timed([[0, 'Inizio '], [5_000, 'mai']], { end: false, signal: init.signal }) : planReply(''),
  }).then(() => { throw new Error('must reject'); }, error => error);
  assert.ok(error instanceof AiTurnError && error.code === 'interrupted');
  assert.deepEqual(deltas.join(''), 'Inizio ');
});
