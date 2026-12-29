import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertManovraTriennio, cento, cambiamenti, datiMappa, filtraBeneficiari, confronto2026, leggiFiltri, mln, euroCent, segno } = await import("../src/lib/manovra-triennio.ts");

/** 34 missions of 10 euro each; mission 3 holds health (3.6). Of the 4 euro of repaid loans, 3 are in mission 34 and 1 in programme 3.7. */
function snapshot() {
  const missioni = Array.from({ length: 34 }, (_, i) => {
    const code = i + 1;
    const programmi = code === 3
      ? [{ code: "3.6", label: "Sanità", v: [6, 6, 6], governo: [5, 6, 6], rimborso: [0, 0, 0], page: 1, azioni: [] }, { code: "3.7", label: "Altro", v: [4, 4, 4], governo: [4, 4, 4], rimborso: [1, 1, 1], page: 1, azioni: [] }]
      : [{ code: `${code}.1`, label: `P${code}`, v: [10, 10, 10], governo: [code === 11 ? 2 : 10, 10, 10], rimborso: code === 34 ? [3, 3, 3] : [0, 0, 0], page: 1, azioni: [] }];
    return { code, label: `M${code}`, page: 1, programmi, v: [10, 10, 10], governo: [code === 11 ? 2 : code === 3 ? 9 : 10, 10, 10] };
  });
  const riga = (id, extra) => ({ id, odg: 34, pagina: 1, nome: "Comune di Forlì", tipo: "comune", categoria: "verde", provincia: "FC", regione: "08", istat: "040012", ministero: "Interno", finalita: "Parco dell’Orto", generica: false, cent: [100, null], ...extra });
  return {
    schemaVersion: 1, datasetId: "manovra-2027-2029", missioni,
    totali: {
      camera: { entrateFinali: [0, 0, 0], speseFinali: [336, 336, 336], totale: [340, 340, 340], rimborsoDebito: [4, 4, 4] },
      governo: { entrateFinali: [0, 0, 0], speseFinali: [327, 336, 336], totale: [331, 340, 340], rimborsoDebito: [4, 4, 4] },
    },
    categorieEntrate: [{ titolo: "TITOLO I", label: "TOTALE", v: [7, 7, 7], governo: [7, 7, 7] }],
    // Last year: every mission 10, but mission 11 had 30 (12 already foreseen for 2027) and mission 34 had 6 without repaid loans.
    categorieSpese: [{ titolo: "TITOLO I", label: "CONSUMI INTERMEDI", v: [336, 336, 336], governo: [327, 336, 336] }, { titolo: "TITOLO I", label: "TOTALE", v: [336, 336, 336], governo: [327, 336, 336] }],
    anno2026: {
      entrateFinali: [0, 0], speseFinali: [356, 338], rimborsoDebito: [3, 3], imposte: { "1.1.11": [5, 6] }, categorieSpese: [[356, 338], null],
      missioni: Object.fromEntries(missioni.map((m) => [String(m.code), m.code === 11 ? [30, 12] : m.code === 34 ? [6, 6] : [10, 10]])),
    },
    imposte: [{ id: "1.1.11", label: "IRPEF", governo: [7, 7, 7], camera: [7, 7, 7] }],
    ordini: [{ numero: 34, fondo: "875", righe: 3, cent: [150, 900] }],
    fondi: [{ comma: "875", pagina: 1, dotazioneCent: [1000, 1000], assegnatoCent: [150, 900] }],
    beneficiari: [riga(1), riga(2, { nome: "APS Sole", tipo: "associazione", regione: null, istat: null, categoria: "generica", finalita: "Attività proprie", generica: true, cent: [null, 900] }), riga(3, { cent: [50, null] })],
    fisco: [
      { gruppo: "piu", nome: "Azioni", testo: "Aliquota doppia", effetto: null, comma: "68", commi: ["68"], pagina: 42, paginaDossier: null },
      { gruppo: "tolte", nome: "Banche", testo: "Tre punti", effetto: null, comma: null, commi: [], pagina: null, paginaDossier: 31 },
    ],
    opzioneDonna: {
      norma: { url: "https://example.org/norma", testo: "Requisiti", osservata: "2026-12-24" }, comma: "212", pagina: 131, testo: "Nuova uscita",
      ordine: { numero: 120, firma: "Morfino", gruppo: "M5S", pagina: 267 },
      voto: { numero: 44, presenti: 264, favorevoli: 110, contrari: 146, astenuti: 8, esito: "respinto", pagina: 68, paginaElenco: 161 },
      commissione: { segnalati: 31, parere: 7, voto: 10, chiusura: 52 },
      emendamenti: [{ id: "52.039", gruppo: "PD", url: "https://example.org/52.039", segnalato: true, esito: "votato" }, { id: "47.06", gruppo: "AVS", url: "https://example.org/47.06", segnalato: false, esito: "chiusura" }],
    },
    punti: { "040012": { nome: "Forlì", provincia: "FC", regione: "08", x: 10, y: 20 } },
  };
}

test("accepts a coherent snapshot and refuses one that does not add up", () => {
  assert.equal(assertManovraTriennio(snapshot()).missioni.length, 34);
  const broken = [
    (s) => { s.missioni[4].programmi[0].v[2] = 11; },
    (s) => { s.missioni[10].governo[0] = 3; },
    (s) => { s.totali.camera.rimborsoDebito[1] = 5; },
    // A repayment left out of its programme, or larger than the programme itself.
    (s) => { s.missioni[2].programmi[1].rimborso = [0, 0, 0]; },
    (s) => { delete s.missioni[2].programmi[0].rimborso; },
    (s) => { s.missioni[2].programmi[1].rimborso = [5, 5, 5]; s.missioni[33].programmi[0].rimborso = [-1, -1, -1]; },
    (s) => { s.imposte[0].camera[0] = 8; },
    (s) => { s.beneficiari.pop(); },
    (s) => { s.beneficiari[0].cent[0] = 101; },
    (s) => { s.beneficiari[0].categoria = "parco"; },
    (s) => { s.beneficiari[0].istat = "058091"; },
    (s) => { s.punti["040012"].regione = "09"; },
    (s) => { s.fondi[0].dotazioneCent[1] = 899; },
    (s) => { s.anno2026.missioni["5"][0] = 11; },
    (s) => { delete s.anno2026.missioni["5"]; },
    (s) => { s.anno2026.categorieSpese[0][1] = 337; },
    (s) => { delete s.anno2026.imposte["1.1.11"]; },
    // An older payload without the tax changes, a change without its paragraph, a removed proposal without its source.
    (s) => { delete s.fisco; },
    (s) => { s.fisco[0].comma = null; },
    (s) => { s.fisco[1].paginaDossier = null; },
    (s) => { s.fisco[0].gruppo = "altro"; },
    // A vote that does not add up, or that says «respinto» with a majority in favour.
    (s) => { delete s.opzioneDonna; },
    // An amendment without its outcome, or voted without having been put to the vote.
    (s) => { delete s.opzioneDonna.emendamenti[1].esito; },
    (s) => { s.opzioneDonna.emendamenti[0].segnalato = false; },
    (s) => { s.opzioneDonna.voto.contrari = 145; },
    (s) => { s.opzioneDonna.voto.favorevoli = 146; s.opzioneDonna.voto.contrari = 110; },
  ];
  for (const change of broken) {
    const copy = structuredClone(snapshot());
    change(copy);
    assert.throws(() => assertManovraTriennio(copy), /manovra 2027-2029/);
  }
});

test("2026 and 2027 are compared on the same spending: repaid loans leave the mission that holds them", () => {
  const rows = confronto2026(snapshot());
  const debt = rows.find((r) => r.id === "34");
  assert.deepEqual([debt.prima, debt.ora, debt.delta], [6, 7, 1]);
  // Regression: all the repayments were taken from mission 34, and mission 3 kept its own.
  const local = rows.find((r) => r.id === "3");
  assert.deepEqual([local.prima, local.ora, local.delta], [10, 9, -1]);
  const firms = rows.find((r) => r.id === "11");
  // 20 less than 2026, of which 18 were already written in last year's law.
  assert.deepEqual([firms.delta, firms.previsto, firms.nuovo], [-20, 12, -2]);
  assert.equal(rows.reduce((a, r) => a + r.delta, 0), 336 - 356);
  assert.equal(rows[0].id, "11");
});

test("the 100 euro cover all final spending, without repaid loans or health counted twice", () => {
  const rows = cento(snapshot());
  assert.equal(rows.reduce((a, r) => a + r.euro, 0), 336);
  assert.ok(Math.abs(rows.reduce((a, r) => a + r.su100, 0) - 100) < 1e-9);
  assert.equal(rows.find((r) => r.id === "interessi").euro, 7);
  assert.equal(rows.find((r) => r.id === "sanita").euro, 16);
  assert.equal(rows.find((r) => r.id === "territori").euro, 3);
  assert.equal(rows.at(-1).id, "altro");
});

test("changes are ranked by size and unchanged lines stay out", () => {
  assert.deepEqual(cambiamenti(snapshot(), 9).map((c) => [c.id, c.delta[0]]), [["11.1", 8], ["3.6", 1]]);
});

test("search ignores accents and apostrophes; hostile parameters mean no filter", () => {
  const data = snapshot();
  const ids = (params) => filtraBeneficiari(data, leggiFiltri(params, data)).map((b) => b.id);
  assert.deepEqual(ids({}), [2, 1, 3]);
  assert.deepEqual(ids({ q: "forli orto" }), [1, 3]);
  assert.deepEqual(ids({ regione: "nd" }), [2]);
  assert.deepEqual(ids({ categoria: "generica" }), [2]);
  assert.deepEqual(ids({ comune: "040012" }), [1, 3]);
  assert.deepEqual(ids({ regione: "99", tipo: "__proto__", odg: "1", categoria: "constructor", comune: "__proto__", pagina: "-3" }), [2, 1, 3]);
  assert.equal(leggiFiltri({ ordine: "importo; drop" }, data).ordine, "");
  assert.equal(leggiFiltri({ pagina: "-3" }, data).pagina, 1);
  assert.equal(leggiFiltri({ q: "x".repeat(500) }, data).q.length, 80);
});

test("per resident, a small Comune can pass a large one and rows without a Comune come last", () => {
  const data = snapshot();
  data.punti["001001"] = { nome: "Agliè", provincia: "TO", regione: "01", x: 1, y: 1 };
  Object.assign(data.beneficiari[2], { istat: "001001", regione: "01" });
  const ids = (ordine) => filtraBeneficiari(data, leggiFiltri({ ordine }, data), { "040012": 1000, "001001": 10 }).map((b) => b.id);
  assert.deepEqual(ids("abitante"), [3, 1, 2]);
  assert.deepEqual(ids(""), [2, 1, 3]);
});

test("the map gets every placed row, short texts, and says what it leaves out", () => {
  const data = snapshot();
  data.beneficiari[0].finalita = `${"parola ".repeat(40)}fine`;
  const { luoghi, righe, fuori } = datiMappa(data, { "040012": 50 });
  assert.deepEqual(luoghi.map((l) => [l.nome, l.abitanti]), [["Forlì", 50]]);
  assert.throws(() => datiMappa(data, {}), /residenti assenti/u);
  assert.deepEqual(righe.map((r) => [r[0], r[2]]), [[0, 1], [0, 0.5]]);
  assert.ok(righe[0][4].length <= 111 && righe[0][4].endsWith("parola…"));
  assert.deepEqual(fuori, { righe: 1, euro: 9 });
  const total = data.beneficiari.reduce((a, b) => a + (b.cent[0] ?? 0) + (b.cent[1] ?? 0), 0) / 100;
  assert.equal(righe.reduce((a, r) => a + r[2], fuori.euro), total);
});

test("numbers read as Italian amounts", () => {
  assert.equal(mln(2355), "2.355");
  assert.equal(mln(64.3), "64,3");
  assert.equal(mln(8), "8");
  assert.equal(euroCent(5450932), "54.509,32 €");
  assert.equal(segno(-622, "-622"), "−622");
});
