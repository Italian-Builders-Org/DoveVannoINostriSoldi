import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server.js";
import "./helpers/register-ts-alias.mjs";

const { GET } = await import("../src/app/api/imprese/aiuti-di-stato/route.ts");

const get = (query = "") => GET(new NextRequest(`http://localhost/api/imprese/aiuti-di-stato${query}`));

test("la route restituisce la voce, l'anno e la forma richiesti con le note e la fonte", async () => {
  const response = get("?tabella=region&anno=2024&voce=lazio&forma=sovvenzione");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "public, max-age=3600, stale-while-revalidate=86400");
  const payload = await response.json();
  assert.equal(payload.datasetId, "rna-aiuti-stato");
  assert.equal(payload.unit, "centesimi di euro");
  assert.equal(payload.rows.length, 1);
  assert.equal(payload.rows[0].key, "lazio");
  assert.ok(payload.caveats.length > 0);
  assert.equal(payload.source.landingUrl, "https://www.incentivitalia.gov.it/open-data/aiuti");
});

test("senza parametri la route restituisce i totali nazionali", async () => {
  const response = get();
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.table, "total");
  assert.ok(payload.rows.length > 0);
  assert.ok(payload.rows.every((row) => !("key" in row)));
});

test("ogni tabella intera resta sotto 200 KB", async () => {
  // This is why no filter is mandatory. A larger artifact must reopen that choice.
  for (const table of ["total", "region", "body", "measure", "sector", "size", "procedure", "company"]) {
    const response = get(`?tabella=${table}`);
    assert.equal(response.status, 200, table);
    const bytes = (await response.arrayBuffer()).byteLength;
    assert.ok(bytes < 200_000, `${table}: ${bytes} byte`);
  }
});

test("la route rifiuta parametri sbagliati, ripetuti o vuoti senza metterli in cache", async () => {
  const cases = [
    ["?anno=22", /quattro cifre/],
    ["?anno=2024x", /quattro cifre/],
    ["?anno=", /quattro cifre/],
    ["?anno=2015", /fuori dal periodo coperto/],
    ["?tabella=beneficiari", /Tabella non riconosciuta/],
    ["?tabella=", /Tabella non riconosciuta/],
    ["?tabella=region&voce=atlantide", /Voce non riconosciuta/],
    ["?tabella=region&voce=", /Voce non riconosciuta/],
    ["?voce=lazio", /richiede una tabella/],
    ["?tabella=total&voce=lazio", /richiede una tabella/],
    ["?forma=garanzia", /Forma non riconosciuta/],
    ["?regione=lazio", /sconosciuto o ripetuto/],
    ["?anno=2024&anno=2023", /sconosciuto o ripetuto/],
  ];
  for (const [query, message] of cases) {
    const response = get(query);
    assert.equal(response.status, 400, query);
    assert.equal(response.headers.get("cache-control"), "no-store", query);
    assert.match((await response.json()).error, message, query);
  }
});
