import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { runWithRequestBudget } = await import("../src/lib/search/request-budget.ts");
const { runWithPhaseDeadline, isPhaseTimeout } = await import("../src/lib/assistant/phase-budget.ts");
const { ProviderStreamIncomplete, readProviderStream } = await import("../src/lib/assistant/provider-stream.ts");
const { executeByokChat } = await import("../src/lib/assistant/byok-engine.ts");
const { FREE_MODEL, FREE_FALLBACK_MODEL } = await import("../src/lib/assistant/free-contracts.ts");
const { AI_FREE_PLAN_PHASE_MS } = await import("../src/lib/assistant/byok-contracts.ts");
const { POST } = await import("../src/app/api/assistant/chat/route.ts");

test("request budget releases waiter on timeout while aborting work", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let releaseMs;
  const started = Date.now();
  const pending = runWithRequestBudget(new AbortController().signal, 20, async (signal) => {
    await new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => {
        releaseMs = Date.now() - started;
        reject(signal.reason);
      }, { once: true });
    });
  });
  context.mock.timers.tick(20);
  assert.deepEqual(await pending, { timedOut: true });
  assert.ok(releaseMs !== undefined && releaseMs <= 25);
});

test("phase deadline is detectable and aborts only the wrapped call", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let parentAborted = false;
  const parent = new AbortController();
  const pending = runWithPhaseDeadline(parent.signal, 15, async (signal) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
  parent.signal.addEventListener("abort", () => { parentAborted = true; });
  context.mock.timers.tick(15);
  await assert.rejects(pending, (error) => isPhaseTimeout(error));
  assert.equal(parentAborted, false);
});

test("provider stream keeps partial text when the connection closes early", async () => {
  const connection = { provider: "regolo", model: FREE_MODEL, apiKey: "test-only-stream-key" };
  const frame = (value) => `data: ${JSON.stringify(value)}\n\n`;
  const body = frame({ choices: [{ delta: { content: "Risposta parziale" }, finish_reason: null }] });
  await assert.rejects(
    readProviderStream(new Response(body, { headers: { "content-type": "text/event-stream" } }), connection, new AbortController().signal, () => {}),
    (error) => error instanceof ProviderStreamIncomplete && error.partialText === "Risposta parziale",
  );
});

test("slow GLM planning falls back to Qwen within the phase budget", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const connection = { provider: "regolo", model: FREE_MODEL, apiKey: "test-only-fallback-key" };
  const messages = [{ role: "user", content: "Quanto hanno speso i Comuni nel 2025?" }];
  const models = [];
  const plan = () => Response.json({
    choices: [{ finish_reason: "tool_calls", message: { tool_calls: [{ function: { name: "query_dvns", arguments: JSON.stringify({ queries: [], clarification: "Quale territorio?" }) } }] } }],
  });
  const pending = executeByokChat(connection, messages, {
    signal: new AbortController().signal,
    regoloFallback: true,
    fetcher: async (_url, init) => {
      models.push(JSON.parse(init.body).model);
      if (models.length === 1) {
        return new Promise((resolve, reject) => {
          const finish = () => reject(new Error("should have aborted"));
          if (init.signal.aborted) return finish();
          init.signal.addEventListener("abort", finish, { once: true });
          setTimeout(() => resolve(plan()), AI_FREE_PLAN_PHASE_MS + 5_000);
        });
      }
      return plan();
    },
  });
  context.mock.timers.tick(AI_FREE_PLAN_PHASE_MS + 100);
  const result = await pending;
  assert.deepEqual(models, [FREE_MODEL, FREE_FALLBACK_MODEL]);
  assert.equal(result.model, FREE_FALLBACK_MODEL);
  assert.equal(result.text, "Quale territorio?");
});

test("parallel dataset reads surface a specific failure when every source is unavailable", async () => {
  const connection = { provider: "openai", model: "gpt-4.1-mini", apiKey: "test-only-personal-key-12" };
  const messages = [{ role: "user", content: "Spese stato 2025" }];
  const planBody = Response.json({
    status: "completed",
    output: [{ type: "function_call", name: "query_dvns", arguments: JSON.stringify({ queries: [{ dataset: "openbdap_spesa_stato", year: 2025 }], clarification: "" }) }],
  });
  let calls = 0;
  const result = await executeByokChat(connection, messages, {
    signal: new AbortController().signal,
    fetcher: async () => { calls++; return calls === 1 ? planBody : Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "ok" }] }] }); },
    queryDataset: async () => { throw new Error("Fonte openBDAP temporaneamente irraggiungibile"); },
  });
  assert.match(result.text, /openBDAP temporaneamente irraggiungibile/i);
  assert.ok(result.siteLinks?.length);
});

test("free admission falls back to release when refund rpc is not deployed", async (t) => {
  const env = (key, value) => { const previous = process.env[key]; process.env[key] = value; t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; }); };
  for (const [key, value] of Object.entries({
    VERCEL: "1",
    VERCEL_ENV: "preview",
    REGOLO_API_KEY: "test-only-server-regolo-key",
    ASSISTANT_QUOTA_SECRET: "test-only-quota-secret-at-least-32-characters",
    ASSISTANT_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
    ASSISTANT_SUPABASE_SECRET_KEY: "sb_secret_test_only_database_key_123456789",
  })) env(key, value);
  let releases = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url).endsWith("/assistant_quota_refund")) return new Response("", { status: 404 });
    if (String(url).endsWith("/assistant_quota_release")) { releases += 1; return Response.json(true); }
    return Response.json([1, 1]);
  });
  const { freeQuota } = await import("../src/lib/assistant/free-quota.ts");
  const { POST: status } = await import("../src/app/api/assistant/quota/route.ts");
  const probe = new Request("https://example.test/api/assistant/quota", {
    method: "POST",
    headers: { host: "example.test", origin: "https://example.test", "content-type": "application/json", "x-vercel-forwarded-for": "192.0.2.67" },
    body: "{}",
  });
  const cookie = (await status(probe)).headers.get("set-cookie").split(";")[0];
  const request = new Request("https://example.test/api/assistant/quota", {
    method: "POST",
    headers: { host: "example.test", origin: "https://example.test", "content-type": "application/json", "x-vercel-forwarded-for": "192.0.2.67", cookie },
    body: "{}",
  });
  const admitted = await freeQuota(request, true);
  await admitted.refund();
  assert.equal(releases, 1);
});

test("free admission refunds a reserved credit after a failed turn", async (t) => {
  const env = (key, value) => { const previous = process.env[key]; process.env[key] = value; t.after(() => { if (previous === undefined) delete process.env[key]; else process.env[key] = previous; }); };
  for (const [key, value] of Object.entries({
    VERCEL: "1",
    VERCEL_ENV: "preview",
    REGOLO_API_KEY: "test-only-server-regolo-key",
    ASSISTANT_QUOTA_SECRET: "test-only-quota-secret-at-least-32-characters",
    ASSISTANT_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
    ASSISTANT_SUPABASE_SECRET_KEY: "sb_secret_test_only_database_key_123456789",
  })) env(key, value);
  let refunds = 0;
  const counts = new Map();
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const args = JSON.parse(init.body);
    const browserKey = `${args.p_scope}:${args.p_day}:browser:${args.p_browser}`;
    const networkKey = `${args.p_scope}:${args.p_day}:network:${args.p_network}`;
    if (String(url).endsWith("/assistant_quota_refund")) {
      refunds += 1;
      for (const key of [browserKey, networkKey]) counts.set(key, Math.max((counts.get(key) ?? 1) - 1, 0));
      return Response.json(true);
    }
    if (String(url).endsWith("/assistant_quota_release")) return Response.json(true);
    const used = Math.max(counts.get(browserKey) ?? 0, counts.get(networkKey) ?? 0);
    if (!args.p_reserve) return Response.json([1, used]);
    for (const key of [browserKey, networkKey]) counts.set(key, (counts.get(key) ?? 0) + 1);
    return Response.json([1, used + 1]);
  });
  const { freeQuota } = await import("../src/lib/assistant/free-quota.ts");
  const { POST: status } = await import("../src/app/api/assistant/quota/route.ts");
  const probe = new Request("https://example.test/api/assistant/quota", {
    method: "POST",
    headers: { host: "example.test", origin: "https://example.test", "content-type": "application/json", "x-vercel-forwarded-for": "192.0.2.66" },
    body: "{}",
  });
  const cookie = (await status(probe)).headers.get("set-cookie").split(";")[0];
  const request = new Request("https://example.test/api/assistant/quota", {
    method: "POST",
    headers: { host: "example.test", origin: "https://example.test", "content-type": "application/json", "x-vercel-forwarded-for": "192.0.2.66", cookie },
    body: "{}",
  });
  const admitted = await freeQuota(request, true);
  await admitted.refund();
  await admitted.refund();
  assert.equal(refunds, 1);
  assert.equal(Math.max(...[...counts.values(), 0]), 0);
});

test("chat route rejects whitespace-only questions before quota or provider egress", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; return Response.json([]); });
  const response = await POST(new Request("https://example.test/api/assistant/chat", {
    method: "POST",
    headers: { host: "example.test", origin: "https://example.test", "content-type": "application/json", authorization: "Bearer test-only-route-key-123456" },
    body: JSON.stringify({ provider: "openai", model: "gpt-4.1-mini", consent: true, messages: [{ role: "user", content: "   " }] }),
  }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).message, "Scrivi una domanda prima di inviare.");
  assert.equal(calls, 0);
});

test("truncated provider streams become completed answers with an interruption note", async () => {
  const connection = { provider: "regolo", model: FREE_MODEL, apiKey: "test-only-fallback-key" };
  const file = { kind: "text", name: "nota.txt", mime: "text/plain", text: "Evidenza", note: "" };
  const plan = () => Response.json({
    choices: [{ finish_reason: "tool_calls", message: { tool_calls: [{ function: { name: "query_dvns", arguments: JSON.stringify({ queries: [], clarification: "" }) } }] } }],
  });
  let calls = 0;
  const result = await executeByokChat(connection, [{ role: "user", content: "Riassumi", attachments: [file] }], {
    signal: new AbortController().signal,
    regoloFallback: true,
    onDelta: () => {},
    fetcher: async () => {
      calls++;
      if (calls === 1) return plan();
      return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: "Parziale" }, finish_reason: null }] })}\n\n`, { headers: { "content-type": "text/event-stream" } });
    },
  });
  assert.match(result.text, /Parziale/);
  assert.match(result.text, /interrotta dal provider/i);
});