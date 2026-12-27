import "./helpers/register-ts-alias.mjs";

import assert from "node:assert/strict";
import test from "node:test";

const { INTERNAL_HEADER, internalKey, isInternalRequest } = await import("../src/lib/site-data/internal-access.ts");
const documents = await import("../src/app/api/dati-sito/documenti/[code]/route.ts");
const archives = await import("../src/app/api/dati-sito/archivi/[code]/route.ts");
const { parseCsv, plain } = await import("../src/lib/site-data/documents.ts");

const ask = (route, code, params = {}, headers = { [INTERNAL_HEADER]: internalKey() }) =>
  route.GET(new Request(`http://localhost/api/dati-sito/x/${code}?${new URLSearchParams(params)}`, { headers }), { params: Promise.resolve({ code }) });

test("senza la chiave del momento i dati non escono", async () => {
  for (const headers of [{}, { [INTERNAL_HEADER]: "0".repeat(64) }, { [INTERNAL_HEADER]: internalKey(Date.now() - 60 * 60 * 1000) }]) {
    for (const [route, code] of [[documents, "indice"], [documents, "superbonus"], [archives, "mappa-comuni"]]) {
      const response = await ask(route, code, {}, headers);
      assert.equal(response.status, 404);
      assert.deepEqual(await response.json(), { error: "Pagina non trovata." });
    }
  }
  const { VERCEL } = process.env;
  try {
    // Online without a shared secret the readers stay shut, even to a local key.
    const key = internalKey();
    process.env.VERCEL = "1";
    assert.equal(internalKey(), null);
    assert.equal(isInternalRequest(new Request("http://localhost/", { headers: { [INTERNAL_HEADER]: key } })), false);
  } finally {
    if (VERCEL === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = VERCEL;
  }
});

test("indice, codice, tabella e ricerca; un codice sbagliato indica quelli vicini", async () => {
  const index = await (await ask(documents, "indice", { query: "manovra", limit: "100" })).json();
  assert.ok(index.righe.some((row) => row.codice === "manovra-2027-popolazione"));
  const whole = await ask(documents, "leggi-di-bilancio");
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("cache-control"), "private, no-store");
  const wrong = await ask(documents, "leggi-di-bilanci");
  assert.equal(wrong.status, 404);
  assert.ok((await wrong.json()).simili.includes("leggi-di-bilancio"));
  assert.equal((await ask(documents, "leggi-di-bilancio", { table: "inesistente" })).status, 400);
  assert.equal((await ask(documents, "leggi-di-bilancio", { limit: "101" })).status, 400);
});

test("CSV con virgole, virgolette e celle vuote", () => {
  assert.deepEqual(parseCsv('\ufeffnome,valore\r\n"Roma, ""capitale""",0\nMilano,\n'), [{ nome: 'Roma, "capitale"', valore: "0" }, { nome: "Milano", valore: null }]);
});

test("mappe e insiemi di una pagina non diventano oggetti vuoti", () => {
  assert.deepEqual(plain({ perAnno: new Map([[2025, { valore: 0 }]]), regioni: new Set(["Puglia"]), data: new Date(0), assente: null }),
    { perAnno: { 2025: { valore: 0 } }, regioni: ["Puglia"], data: "1970-01-01T00:00:00.000Z", assente: null });
});
