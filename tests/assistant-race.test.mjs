import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/register-ts-alias.mjs';
const { raceProviderCall } = await import('../src/lib/assistant/assistant-race.ts');

const primary = { provider: 'regolo', model: 'deepseek-v4.1-flash', apiKey: 'test-only-key' };
const reserve = { provider: 'regolo', model: 'glm5.3', apiKey: 'test-only-key' };

test('an answer the primary returns but accept refuses lets the reserve answer instead of failing the turn', async () => {
  const calls = [];
  const outcome = await raceProviderCall({
    signal: new AbortController().signal, primary, reserve, hedgeMs: 10_000, timeoutMs: 10_000,
    run: async (conn) => { calls.push(conn.model); return { ok: true, conn, value: conn === primary ? '' : 'Risposta della riserva' }; },
    accept: (value) => value.length > 0,
  });
  assert.deepEqual(calls, ['deepseek-v4.1-flash', 'glm5.3']);
  assert.equal(outcome.ok, true);
  assert.equal(outcome.value, 'Risposta della riserva');
});

test('a refused primary answer does not abort a reserve that is already running', async () => {
  let reserveAborted = false;
  const outcome = await raceProviderCall({
    signal: new AbortController().signal, primary, reserve, hedgeMs: 5, timeoutMs: 10_000,
    run: (conn, signal) => new Promise((resolve) => {
      if (conn === primary) { setTimeout(() => resolve({ ok: true, conn, value: '' }), 20); return; }
      let answered = false;
      signal.addEventListener('abort', () => { if (!answered) reserveAborted = true; });
      setTimeout(() => { answered = true; resolve({ ok: true, conn, value: 'Riserva' }); }, 40);
    }),
    accept: (value) => value.length > 0,
  });
  assert.equal(reserveAborted, false);
  assert.equal(outcome.ok && outcome.value, 'Riserva');
});

test('the hedge timer never starts the reserve after the caller aborted', async () => {
  const caller = new AbortController();
  const started = [];
  const race = raceProviderCall({
    signal: caller.signal, primary, reserve, hedgeMs: 5, timeoutMs: 10_000,
    // A primary slow to notice the abort: the hedge timer fires while the race is still open.
    run: (conn) => { started.push(conn.model); return new Promise((resolve) => setTimeout(() => resolve({ ok: false, conn, error: new Error('aborted') }), 30)); },
    accept: () => true,
    onHedge: () => caller.signal.throwIfAborted(),
  });
  caller.abort(new Error('stop'));
  await assert.rejects(race);
  assert.deepEqual(started, ['deepseek-v4.1-flash']);
});
