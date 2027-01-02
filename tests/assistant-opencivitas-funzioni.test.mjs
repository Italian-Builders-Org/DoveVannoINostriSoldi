import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { executeByokChat } = await import("../src/lib/assistant/byok-engine.ts");
const { queryPublicDataset } = await import("../src/lib/mcp/datasets.ts");
const connection = { provider: "openai", model: "gpt-4.1-mini", apiKey: "test-only-personal-key-123" };
const dataset = "opencivitas_funzioni";
const MILAN_POLICE = "Quanto spende il Comune di Milano per la polizia locale?";

/** The whole turn on the real snapshots: only the model is simulated, and it repeats the same plan if asked again. */
async function ask(questions, plan) {
  const reads = [], bodies = [];
  const messages = [questions].flat().map((content) => ({ role: "user", content }));
  const answer = await executeByokChat(connection, messages, {
    signal: new AbortController().signal,
    queryDataset: async (query, options) => { const data = await queryPublicDataset(query, options); reads.push({ query, data }); return data; },
    fetcher: async (_url, init) => {
      const body = JSON.parse(init.body);
      bodies.push(body);
      const output = body.tools?.length
        ? [{ type: "function_call", name: body.tools[0].name, arguments: JSON.stringify({ queries: [plan], clarification: "" }) }]
        : [{ type: "message", content: [{ type: "output_text", text: "Risposta di prova." }] }];
      return Response.json({ status: "completed", output });
    },
  });
  return { answer, reads, bodies };
}

// What a planner that follows the instructions («omit year») may send for the question that failed online.
for (const [name, plan] of Object.entries({
  "without the year": { sector: "polizia", code: "015146" },
  "without the year, with the name as code": { sector: "polizia", code: "Milano" },
  "without the year, with the name as query": { sector: "polizia", query: "Milano" },
  "without year and function": { code: "015146" },
  "with the function in the reader's words": { sector: "Polizia locale", code: "Milano" },
  "with the region in place of the Comune": { sector: "polizia", region: "Lombardia" },
  "with a year that is not published": { year: 2025, sector: "polizia", code: "015146" },
})) {
  test(`Milan's local police spending is read from the latest release: plan ${name}`, async () => {
    const { answer, reads, bodies } = await ask(MILAN_POLICE, { dataset, ...plan });
    assert.equal(reads.length, 1, answer.text);
    const { query, data } = reads[0];
    assert.deepEqual([query.year, query.sector, query.code], [2022, "polizia", "015146"]);
    assert.deepEqual(data.data.map((row) => row.name), ["MILANO"]);
    assert.equal(bodies.length, 2, "serve un secondo piano");
    assert.ok(bodies[1].input.at(-1).content.includes("\"historicalSpendingEuros\":188995484.09"), "l'importo non arriva alla risposta");
    assert.equal(answer.text, "Risposta di prova.");
    assert.equal(answer.evidence[0].dataset, dataset);
    assert.deepEqual(answer.evidence[0].sources.map((source) => source.period), ["2022"]);
  });
}

test("a year the reader names is never replaced by the latest one", async () => {
  const plan = { dataset, sector: "polizia", code: "015146" };
  const named = await ask("Quanto spendeva il Comune di Milano per la polizia locale nel 2019?", plan);
  assert.deepEqual(named.reads.map(({ data }) => data.referenceYear), [2019]);
  const followUp = await ask(["Quanto spendeva Milano per i rifiuti nel 2019?", "E per la polizia locale?"], plan);
  assert.deepEqual(followUp.reads.map(({ data }) => data.referenceYear), [2019]);
  for (const question of ["Quanto spendeva Milano per la polizia locale nel 2020?", "Quanto ha speso Milano per la polizia locale l'anno scorso?", "Polizia locale a Milano: 2019 o 2022?"]) {
    assert.deepEqual((await ask(question, plan)).reads, [], question);
    assert.deepEqual((await ask(question, { ...plan, year: 2020 })).reads, [], question);
  }
});

test("an unclear function is not guessed, and a valid one is kept", async () => {
  const code = "015146";
  assert.deepEqual((await ask("Quanto spende il Comune di Milano per scuola e rifiuti?", { dataset, code })).reads, []);
  assert.deepEqual((await ask("Quanto spende il Comune di Milano?", { dataset, code })).reads, []);
  const kept = await ask("Quanto spende il Comune di Milano per gli asili delle scuole?", { dataset, sector: "sociale-asili", code });
  assert.deepEqual(kept.reads.map(({ query }) => query.sector), ["sociale-asili"]);
  for (const [question, sector] of [
    ["Quanto spende il Comune di Milano per la raccolta dei rifiuti?", "rifiuti"],
    ["Quanto spende il Comune di Milano per le strade?", "viabilita"],
    ["Quanto spende il Comune di Milano per la scuola?", "istruzione"],
    ["Quanto spende il Comune di Milano per gli asili nido?", "sociale-asili"],
    ["Quanto spende il Comune di Milano per l'amministrazione?", "amministrazione"],
  ]) assert.deepEqual((await ask(question, { dataset, code })).reads.map(({ query }) => query.sector), [sector], question);
});

test("a region question stays regional, and an unknown Comune is not replaced", async () => {
  const region = await ask("Quanto spendono i Comuni della Lombardia per la polizia locale?", { dataset, sector: "polizia", region: "Lombardia" });
  assert.deepEqual(region.reads.map(({ query }) => [query.region, query.code, query.year]), [["Lombardia", undefined, 2022]]);
  assert.deepEqual((await ask("Quanto spende il Comune di Atlantide per la polizia locale?", { dataset, sector: "polizia", code: "Atlantide" })).reads, []);
});

test("the planner is told how to ask for one function of one Comune", async () => {
  const { bodies } = await ask(MILAN_POLICE, { dataset, sector: "polizia", code: "Milano" });
  assert.match(bodies[0].instructions, /opencivitas_funzioni con sector \(istruzione, polizia, viabilita, rifiuti, sociale-asili, amministrazione\)[^\n]*code[^\n]*year/);
});
