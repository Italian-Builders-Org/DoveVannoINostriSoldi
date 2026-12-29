import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { AI_MAX_EVIDENCE_CHARS } = await import("../src/lib/assistant/byok-contracts.ts");
const { projectChatEvidence } = await import("../src/lib/assistant/evidence-projection.ts");
const { inferBudgetLawMission } = await import("../src/lib/assistant/budget-law-evidence.ts");
const { fitChatEvidenceResults, chatEvidenceJson } = await import("../src/lib/assistant/evidence-budget.ts");
const { queryPublicDataset } = await import("../src/lib/mcp/datasets.ts");
const { executeByokChat } = await import("../src/lib/assistant/byok-engine.ts");

test("Legge di Bilancio evidence for istruzione stays below the chat budget", async () => {
  const query = { dataset: "openbdap_legge_bilancio_storico", years: 6 };
  const raw = await queryPublicDataset(query);
  const projected = projectChatEvidence(query, raw, "Quanto spende lo Stato per l'istruzione?");
  const size = JSON.stringify(projected).length;
  assert.ok(size < AI_MAX_EVIDENCE_CHARS * 0.25, `evidence ${size} characters`);
  assert.equal(projected.missions.length, 1);
  assert.equal(projected.missions[0], "Istruzione scolastica");
  assert.equal(projected.allocations.every((row) => row.mission === "Istruzione scolastica"), true);
});

test("inferBudgetLawMission disambiguates scuola and università", async () => {
  const raw = await queryPublicDataset({ dataset: "openbdap_legge_bilancio_storico", years: 2 });
  assert.equal(inferBudgetLawMission("Quanto spende lo Stato per l'istruzione?", raw.missions), "Istruzione scolastica");
  assert.equal(inferBudgetLawMission("Stanziamenti per l\u2019universit\u00e0", raw.missions), "Istruzione universitaria e formazione post-universitaria");
});

test("fitChatEvidenceResults drops an oversized source but keeps a smaller one", () => {
  const compact = { dataset: "siope_comuni", year: 2025 };
  const results = [
    { query: compact, data: { rows: ["x".repeat(30_000)] }, source: { dataset: "heavy", title: "Heavy", sources: [{ name: "S", url: "https://example.com/a" }] } },
    { query: compact, data: { totalPaid: 100 }, source: { dataset: "light", title: "Light", sources: [{ name: "S", url: "https://example.com/b" }] } },
  ];
  const fitted = fitChatEvidenceResults(results);
  assert.equal(fitted.refused, false);
  assert.equal(fitted.results.length, 1);
  assert.equal(fitted.results[0].source.dataset, "light");
  assert.ok(chatEvidenceJson(fitted.results).length <= AI_MAX_EVIDENCE_CHARS);
});

test("fitChatEvidenceResults refuses when every source alone exceeds the budget", () => {
  const query = { dataset: "siope_comuni", year: 2025 };
  const fitted = fitChatEvidenceResults([{
    query,
    data: { rows: ["x".repeat(30_000)] },
    source: { dataset: "only", title: "Only", sources: [{ name: "S", url: "https://example.com/a" }] },
  }]);
  assert.equal(fitted.refused, true);
  assert.deepEqual(fitted.results, []);
});

test("BYOK drops an oversized source and still calls the model with the remaining evidence", async () => {
  const connection = { provider: "openai", model: "gpt-4.1-mini", apiKey: "test-only-personal-key-123" };
  const messages = [{ role: "user", content: "Quanto spende lo Stato per l'istruzione?" }];
  const plan = JSON.stringify({
    queries: [
      { dataset: "siope_comuni", year: 2025 },
      { dataset: "openbdap_legge_bilancio_storico", years: 6, mission: "Istruzione scolastica" },
    ],
    clarification: "",
    needsReasoning: false,
  });
  let calls = 0;
  const result = await executeByokChat(connection, messages, {
    signal: new AbortController().signal,
    queryDataset: async (query) => {
      if (query.dataset === "openbdap_legge_bilancio_storico") return queryPublicDataset(query);
      return { rows: ["x".repeat(30_000)] };
    },
    fetcher: async (_url, init) => {
      const body = JSON.parse(init.body);
      if (body.tools) {
        return Response.json({ status: "completed", output: [{ type: "function_call", name: "query_dvns", arguments: plan }] });
      }
      calls += 1;
      const content = body.input.at(-1).content;
      const evidence = JSON.parse(content.slice(content.indexOf("\n") + 1));
      assert.equal(evidence.length, 1);
      assert.equal(evidence[0].query.dataset, "openbdap_legge_bilancio_storico");
      return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "Risposta con evidenza residua." }] }] });
    },
  });
  assert.equal(calls, 1);
  assert.match(result.text, /evidenza residua/);
});

test("BYOK emits a delta for refusal text when streaming callbacks are present", async () => {
  const connection = { provider: "openai", model: "gpt-4.1-mini", apiKey: "test-only-personal-key-123" };
  const messages = [{ role: "user", content: "Quanto spende?" }];
  const deltas = [];
  const result = await executeByokChat(connection, messages, {
    signal: new AbortController().signal,
    onDelta: (text) => deltas.push(text),
    queryDataset: async () => ({ rows: ["x".repeat(30_000)] }),
    fetcher: async () => Response.json({
      status: "completed",
      output: [{ type: "function_call", name: "query_dvns", arguments: JSON.stringify({ queries: [{ dataset: "siope_comuni", year: 2025 }], clarification: "" }) }],
    }),
  });
  assert.match(result.text, /troppi dati/);
  assert.equal(deltas.at(-1), result.text);
});
test("two rich sources are both kept with fewer rows, and the cut is declared", () => {
  const rows = Array.from({ length: 300 }, (_, index) => ({ nome: `Voce ${index}`, totalEuros: index * 1000 }));
  const entry = (dataset) => ({ query: { dataset }, data: { rows }, source: { dataset, title: dataset, sources: [] } });
  const fitted = fitChatEvidenceResults([entry("siope_comuni"), entry("eurostat_cofog")], 16_000);
  assert.equal(fitted.refused, false);
  assert.deepEqual(fitted.results.map((result) => result.query.dataset), ["siope_comuni", "eurostat_cofog"]);
  assert.ok(chatEvidenceJson(fitted.results).length <= 16_000);
  assert.ok(fitted.results.some((result) => result.righeOmesse?.rows > 0));
});

test('two sources slightly over the limit lose file details first, not the regions asked for', () => {
  const region = (index) => ({ name: `Regione ${index}`, valuesEuros: 'x'.repeat(380) });
  const source = (dataset) => ({ dataset, title: dataset, sources: [] });
  const regions = Array.from({ length: 21 }, (_, index) => region(index));
  const items = [
    { query: { dataset: 'openbdap_ssn_conto_economico' }, data: { regions, provenance: { sha: 'y'.repeat(3_000) } }, source: source('a') },
    { query: { dataset: 'salute_posti_letto' }, data: { rows: Array.from({ length: 5 }, (_, index) => region(index)) }, source: source('b') },
  ];
  const { results } = fitChatEvidenceResults(items, 12_500);
  assert.equal(results[0].data.regions.length, 21);
  assert.equal(results[0].data.provenance, undefined);
  // When rows must go, as many as fit stay.
  const tight = fitChatEvidenceResults(items, 10_500).results;
  assert.ok(tight[0].data.regions.length >= 15, String(tight[0].data.regions.length));
  assert.equal(tight[0].righeOmesse.regions, 21 - tight[0].data.regions.length);
});
