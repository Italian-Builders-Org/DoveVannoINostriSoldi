import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { gunzipSync } from "node:zlib";

const { HIDDEN, buildSiteDocument, jsonBytes, matcher, pageOf, redactText, RESPONSE_BYTES } = await import("../src/lib/site-data/document.ts");

/** Every single value of a document, wherever it sits, as a multiset. */
function values(input, into = new Map()) {
  const stack = [input];
  while (stack.length) {
    const value = stack.pop();
    if (typeof value === "object" && value !== null) stack.push(...(Array.isArray(value) ? value : Object.values(value)));
    else { const key = typeof value === "string" ? `s${redactText(value)}` : `${typeof value}${value}`; into.set(key, (into.get(key) ?? 0) + 1); }
  }
  return into;
}
function missing(source) {
  const document = buildSiteDocument(source), seen = values(document.root);
  for (const table of document.tables.values()) values(table.rows, seen);
  const lost = [];
  for (const [value, count] of values(source)) if ((seen.get(value) ?? 0) < count) lost.push(value.slice(0, 80));
  return lost;
}

test("nessun valore dei file pubblicati si perde e ogni riga entra in una risposta", async () => {
  const roots = ["src/data/generated", "src/content/studies", "src/content/reports", "src/data/editorial-snapshots"];
  let checked = 0;
  for (const root of roots) for (const name of await readdir(root)) {
    if (!name.endsWith(".json") || name.endsWith(".receipt.json") || name.startsWith("investigative-explorer")) continue;
    const bytes = await readFile(`${root}/${name}`);
    if (bytes.length > 5_000_000) continue;
    const source = JSON.parse(bytes.toString("utf8"));
    assert.deepEqual(missing(source), [], name);
    const document = buildSiteDocument(source);
    assert.ok(jsonBytes(document.root) <= 50_000, `${name}: documento di ${jsonBytes(document.root)} byte`);
    for (const table of document.tables.values()) {
      assert.ok(table.id.length <= 40, `${name}: ${table.id}`);
      const worst = table.rows.reduce((max, row) => Math.max(max, jsonBytes(row)), 0);
      assert.ok(worst <= RESPONSE_BYTES, `${name} ${table.path}: riga di ${worst} byte`);
    }
    checked += 1;
  }
  assert.ok(checked > 150, `${checked} file`);
});

test("un documento compresso su più righe segue le stesse regole", async () => {
  const text = gunzipSync(await readFile("src/data/generated/mop-comparable-browse.data.jsonl.gz")).toString("utf8");
  assert.deepEqual(missing(text.trim().split("\n").map((line) => JSON.parse(line))), []);
});

test("le pagine coprono tutte le righe una volta sola, anche oltre il limite di byte", () => {
  const rows = Array.from({ length: 400 }, (_, id) => ({ id, testo: "x".repeat(3_000) }));
  const seen = [];
  for (let offset = 0; offset !== null;) {
    const page = pageOf(rows, { limit: 100, offset });
    assert.ok(jsonBytes(page.rows) <= RESPONSE_BYTES + 10);
    assert.equal(page.matched, 400);
    seen.push(...page.rows.map((row) => row.id));
    offset = page.nextOffset;
  }
  assert.deepEqual(seen, rows.map((row) => row.id));
  assert.deepEqual(pageOf(rows, { limit: 5, offset: 400 }), { rows: [], matched: 400, returned: 0, offset: 400, nextOffset: null });
});

test("zero, mancante e vuoto restano distinti", () => {
  const { root } = buildSiteDocument({ zero: 0, nullo: null, vuoto: "", falso: false, elenco: [] });
  assert.deepEqual(root, { zero: 0, nullo: null, vuoto: "", falso: false, elenco: [] });
});

test("righe senza nomi prendono le colonne dichiarate", () => {
  const { root } = buildSiteDocument({ columns: ["comune", "euro"], rows: [["Bari", 10], ["Lecce", null]] });
  assert.deepEqual(root.rows, [{ comune: "Bari", euro: 10 }, { comune: "Lecce", euro: null }]);
});

test("la ricerca ignora accenti e ordine delle parole", () => {
  const match = matcher("forlì cesena");
  assert.equal(match({ nome: "Cesena e Forli'" }), true);
  assert.equal(match({ nome: "Cesena" }), false);
  assert.equal(matcher("  "), null);
});

test("codici fiscali di persone, email e IBAN escono oscurati, i codici degli enti no", () => {
  const { root } = buildSiteDocument({
    persona: "RSSMRA80A01H501U", scritto: "scrivere a mario.rossi@example.com", conto: "IT60X0542811101000000123456",
    ente: "80015010723", cig: "Z4B1234567", "RSSMRA80A01H501U": 1,
  });
  assert.deepEqual(root, { persona: HIDDEN, scritto: `scrivere a ${HIDDEN}`, conto: HIDDEN, ente: "80015010723", cig: "Z4B1234567", [HIDDEN]: 1 });
});

test("il totale dei dipendenti pubblici si legge come lo mostra la pagina", async () => {
  await import("./helpers/register-ts-alias.mjs");
  const { loadSiteDocument } = await import("../src/lib/site-data/documents.ts");
  const { getOccupazioneHubIndex } = await import("../src/lib/rgs-conto-annuale-occupazione-summary.ts");
  const { root } = await loadSiteDocument("personale-pa-nazionale", "personale-pa-nazionale");
  assert.deepEqual(root.totaleNazionale.at(-1), getOccupazioneHubIndex().nationalSeries.at(-1));
  assert.equal(root.totaleNazionale.at(-1).year, root.ultimoAnno);
  assert.match(root.sources[0].url, /^https:\/\/bdap-opendata\.rgs\.mef\.gov\.it\//);
});
