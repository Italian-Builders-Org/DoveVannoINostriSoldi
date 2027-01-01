import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { queryManovra2027, MANOVRA_TABLES } = await import("../src/lib/manovra-mcp.ts");
const { queryPublicDataset } = await import("../src/lib/mcp/datasets.ts");
const { datasetCatalog } = await import("../src/lib/mcp/catalog.ts");

const t = (a, b = a, c = a) => [a, b, c];
/** 34 missions of 10 euro; mission 34 repays 4 of them, mission 11 was 2 in the Government's text. */
function fixture() {
  const missioni = Array.from({ length: 34 }, (_, i) => {
    const code = i + 1;
    const governo = t(code === 11 ? 2 : 10, 10, 10);
    return {
      code, label: `M${code}`, page: code, v: t(10), governo,
      programmi: [{ code: code === 3 ? "3.6" : `${code}.1`, label: `P${code}`, v: t(10), governo, rimborso: t(code === 34 ? 4 : 0), rimborsoPagina: null, page: code, azioni: [{ label: "Azione", v: t(10), governo }] }],
    };
  });
  const riga = (id, extra) => ({ id, odg: 34, pagina: 7, nome: "Comune di Forlì", tipo: "comune", categoria: "verde", provincia: "FC", regione: "08", istat: "040012", ministero: "Interno", finalita: "Parco dell’Orto", generica: false, cent: [150, 50], ...extra });
  return {
    schemaVersion: 1, datasetId: "manovra-2027-2029", version: "2026-12-24", observedAt: "2026-12-24",
    act: { id: "A.C. 1", title: "Bilancio", url: "https://example.org/atto", commi: 9, senato: "A.S. 2", legge: { id: "legge 1 gennaio 2000, n. 1", gazzetta: "Gazzetta Ufficiale n. 2", pubblicata: "2026-12-30", inVigore: "2027-01-01", url: "https://example.org/legge" } },
    iter: [{ date: "2026-12-22", label: "Voto finale della Camera" }, { date: null, label: "Voto del Senato" }, { date: null, label: "Pubblicazione in Gazzetta Ufficiale" }],
    missioni,
    totali: {
      camera: { entrateFinali: t(300), speseFinali: t(336), totale: t(340), rimborsoDebito: t(4) },
      governo: { entrateFinali: t(290), speseFinali: t(328, 336, 336), totale: t(332, 340, 340), rimborsoDebito: t(4) },
    },
    anno2026: { entrateFinali: [280, 281], speseFinali: [350, 338], rimborsoDebito: [5, 4], imposte: { "1.1.11": [5, 6] }, categorieSpese: [[350, 338], null], missioni: Object.fromEntries(missioni.map((m) => [m.code, [9, 8]])) },
    categorieSpese: [{ titolo: "TITOLO I", label: "INTERESSI", v: t(336), governo: t(328) }, { titolo: "TITOLO I", label: "TOTALE", v: t(336), governo: t(328) }],
    categorieEntrate: [{ titolo: "TITOLO I", label: "TOTALE", v: t(8), governo: t(7) }],
    imposte: [{ id: "1.1.11", label: "Imposta sul reddito delle persone fisiche", governo: t(7), camera: t(8) }],
    contoPa: { anni: [2025, 2026, 2027, 2028, 2029], mln: { pensioni: [1, 2, 3, 4, 5] } },
    misure: [
      { tema: "sanita", label: "Fondo sanitario", comma: "341", pagina: 180, anni: [2355, null, null], quota: null, entrata: null, nota: null, quote: "x" },
      { tema: "sanita", label: "Tariffe dei ricoveri", comma: "342", pagina: 180, anni: t(500), quota: true, entrata: null, nota: "quota già compresa nel comma 341", quote: "x" },
    ],
    bonus: [{ gruppo: "persone", nome: "Salute over 75", chi: "Chi compie 75 anni", valore: "300 €", spesa: null, nota: null, comma: "226", commi: ["226"], pagina: 135 }],
    fisco: [{ gruppo: "tolte", nome: "Banche", testo: "Tre punti", effetto: null, comma: null, commi: [], pagina: null, paginaDossier: 31 }],
    nominati: [{ nome: "Aci", scopo: "Non indicato", spesa: "10 mln nel 2027", comma: "881", commi: ["881"], pagina: 392 }],
    curiosita: [{ id: "vela", titolo: "America’s Cup", testo: "Contributi azzerati", importo: "16,2 mln", comma: "288", commi: ["288"], pagina: 156 }],
    sanitaRegioni: [{ label: "PIEMONTE", regione: "01", medici: 10, comparto: 5 }],
    opzioneDonna: { testo: "Nuova uscita", voto: { esito: "respinto" } },
    ordini: [{ numero: 34, firma: "Pella", gruppo: "FI", scheda: "https://example.org/p", fondo: "875", righe: 3, cent: [350, 150] }],
    fondi: [{ comma: "875", pagina: 390, dotazioneCent: [1000, 1000], assegnatoCent: [350, 150] }],
    beneficiari: [riga(1), riga(2, { nome: "APS Sole", tipo: "associazione", categoria: "generica", regione: null, istat: null, provincia: null, finalita: "Attività proprie", generica: true, cent: [null, 100] }), riga(3, { regione: "12", istat: "058091", provincia: "RM", nome: "Parrocchia", categoria: "chiese", cent: [200, null] })],
    punti: { "040012": { nome: "Forlì", provincia: "FC", regione: "08", x: 1, y: 2 }, "058091": { nome: "Roma", provincia: "RM", regione: "12", x: 1, y: 2 } },
    popolazione: {},
    sources: ["testo", "nota", "governo", "ordini", "stenografico", "bollettino18", "dossier", "dpfp", "bilancio2026"].map((id) => ({ id, label: id, url: `https://example.org/${id}.pdf`, sha256: "0" })),
  };
}
const quadro = { series: [
  { id: "deficit", group: "conti", label: "Deficit", unit: "pct", page: "p. 6", points: [{ year: 2027, value: -3.2, text: "-3,2" }] },
  { id: "altro", group: "bilancio", label: "Altro", unit: "mln", page: "p. 1", points: [] },
] };
const ask = (query = {}, data = fixture()) => queryManovra2027(data, query, quadro);

test("every table answers, says the text is not law yet and carries its unit and sources", () => {
  for (const table of MANOVRA_TABLES) {
    const result = ask({ table });
    assert.equal(result.table, table);
    assert.match(result.stato, /non è ancora legge/iu, table);
    assert.ok(result.unita.length > 0 && result.fonti.length > 0, table);
    assert.match(result.paginaSito, /^https:\/\/www\.dovevannoinostrisoldi\.com\/(manovra|studi)\//u);
  }
  const law = fixture();
  law.iter = law.iter.map((step) => (step.label === "Voto del Senato" ? { ...step, date: "2026-12-29" } : step));
  assert.match(ask({}, law).stato, /Approvata dal Parlamento, non ancora in Gazzetta/u);
  law.iter = law.iter.map((step) => ({ ...step, date: step.date ?? "2026-12-30" }));
  assert.match(ask({}, law).stato, /^Legge pubblicata: legge 1 gennaio 2000, n\. 1, Gazzetta Ufficiale n\. 2, in vigore dal 2027-01-01\.$/u);
});

test("mission spending leaves repaid loans out, like the pages and the 2026 law", () => {
  const rows = ask({ table: "missioni" }).righe;
  assert.equal(rows.length, 34);
  const debt = rows.find((row) => row.codice === "34");
  assert.deepEqual(debt.euro, { 2026: 9, 2027: 6, 2028: 6, 2029: 6 });
  assert.equal(debt.previsto2027NellaLegge2026, 8);
  assert.deepEqual(rows.find((row) => row.codice === "11").testoGoverno, { 2027: 2, 2028: 10, 2029: 10 });
  assert.deepEqual(ask({ table: "missioni", code: "34" }).righe.map((row) => [row.codice, row.euro[2027]]), [["34.1", 6]]);
  assert.equal(ask({ table: "missioni", code: "3.6" }).righe[0].azione, "Azione");
  assert.throws(() => ask({ table: "missioni", code: "99" }), /Missione o programma/u);
});

test("a year without an amount stays null and a share of another measure says so", () => {
  const rows = ask({ table: "misure", family: "sanita" }).righe;
  assert.deepEqual(rows[0].milioni, { 2027: 2355, 2028: null, 2029: null });
  assert.match(rows[1].nota, /già compresa/u);
});

test("grants filter by region, Comune, category and text; totals follow the filter, not the page", () => {
  const all = ask({ table: "contributi", limit: 1 });
  assert.equal(all.righe.length, 1);
  assert.deepEqual(all.totale, { righe: 3, euro: { 2027: 3.5, 2028: 1.5 } });
  assert.equal(all.offsetSuccessivo, 1);
  const region = ask({ table: "contributi", region: "Emilia-Romagna" });
  assert.deepEqual(region.righe.map((row) => [row.beneficiario, row.comune, row.regione, row.euro]), [["Comune di Forlì", "Forlì", "Emilia-Romagna", { 2027: 1.5, 2028: 0.5 }]]);
  assert.equal(region.offsetSuccessivo, null);
  assert.deepEqual(ask({ table: "contributi", code: "058091" }).righe.map((row) => row.beneficiario), ["Parrocchia"]);
  assert.deepEqual(ask({ table: "contributi", query: "forli parco" }).totale.righe, 1);
  assert.equal(ask({ table: "contributi", query: "Sole" }).righe[0].euro[2027], null);
  assert.equal(ask({ table: "contributi", family: "chiese" }).totale.righe, 1);
  assert.equal(ask({ table: "contributi", offset: 3 }).righe.length, 0);
});

test("a filter the table does not use, or an unknown value, is an error and never the whole table", () => {
  assert.throws(() => ask({ table: "missioni", region: "Lazio" }), /region.*missioni/u);
  assert.throws(() => ask({ table: "bonus", limit: 3 }), /limit.*bonus/u);
  assert.throws(() => ask({ table: "tutto" }), /Tabella/u);
  assert.throws(() => ask({ table: "contributi", region: "Padania" }), /Padania/u);
  assert.throws(() => ask({ table: "contributi", code: "999999" }), /Comune/u);
  assert.throws(() => ask({ table: "misure", family: "boh" }), /family/u);
});

test("forecasts keep the State's budget out and need the October table", () => {
  const result = ask({ table: "previsioni" });
  assert.deepEqual(result.quadro.map((row) => row.voce), ["Deficit"]);
  assert.deepEqual(result.righe[0].milioni, { 2025: 1, 2026: 2, 2027: 3, 2028: 4, 2029: 5 });
  assert.match(result.nota, /ottobre 2026/u);
  assert.throws(() => queryManovra2027(fixture(), { table: "previsioni" }), /previsioni/u);
});

test("the catalogue entry points to the state of the act and the adapter rejects other filters before reading", async () => {
  const entry = datasetCatalog.find((dataset) => dataset.id === "manovra_2027");
  assert.match(entry.caveat, /legge.*Gazzetta Ufficiale/u);
  for (const table of MANOVRA_TABLES) assert.ok(entry.publicMetadata.queryNotes[0].includes(table), table);
  await assert.rejects(() => queryPublicDataset({ dataset: "manovra_2027", year: 2027 }), /Filtri non supportati/u);
});
