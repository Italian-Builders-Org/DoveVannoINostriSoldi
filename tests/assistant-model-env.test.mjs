import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/register-ts-alias.mjs';
const {
  DEFAULT_FREE_MODEL,
  DEFAULT_FREE_RESERVE_MODEL,
  readAssistantModelEnv,
} = await import('../src/lib/assistant/model-env.ts');

function env(t, key, value) {
  const previous = process.env[key];
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });
}

test('assistant model env defaults when unset or blank', (t) => {
  env(t, 'ASSISTANT_FREE_MODEL', undefined);
  assert.equal(readAssistantModelEnv('ASSISTANT_FREE_MODEL', DEFAULT_FREE_MODEL), DEFAULT_FREE_MODEL);
  assert.equal(DEFAULT_FREE_MODEL, 'deepseek-v4.1-flash');
  env(t, 'ASSISTANT_FREE_MODEL', '');
  assert.equal(readAssistantModelEnv('ASSISTANT_FREE_MODEL', DEFAULT_FREE_MODEL), DEFAULT_FREE_MODEL);
  env(t, 'ASSISTANT_FREE_MODEL', '   ');
  assert.equal(readAssistantModelEnv('ASSISTANT_FREE_MODEL', DEFAULT_FREE_MODEL), DEFAULT_FREE_MODEL);
  env(t, 'ASSISTANT_FREE_FALLBACK_MODEL', undefined);
  assert.equal(readAssistantModelEnv('ASSISTANT_FREE_FALLBACK_MODEL', DEFAULT_FREE_RESERVE_MODEL), DEFAULT_FREE_RESERVE_MODEL);
  assert.equal(DEFAULT_FREE_RESERVE_MODEL, 'glm5.3');
});

test('assistant model env uses trimmed overrides', (t) => {
  env(t, 'ASSISTANT_FREE_MODEL', '  regolo/custom-primary  ');
  assert.equal(readAssistantModelEnv('ASSISTANT_FREE_MODEL', DEFAULT_FREE_MODEL), 'regolo/custom-primary');
  env(t, 'ASSISTANT_FREE_FALLBACK_MODEL', 'backup-model');
  assert.equal(readAssistantModelEnv('ASSISTANT_FREE_FALLBACK_MODEL', DEFAULT_FREE_RESERVE_MODEL), 'backup-model');
});