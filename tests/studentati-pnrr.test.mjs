import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertStudentatiPnrr, interventionsCsv, CSV_COLUMNS, INTERVENTION_COLUMNS } = await import("../src/lib/studentati-pnrr.ts");

const row = (codice, misura, posti, stato, extra = {}) => ({
  codice, misura, nome: `Residenza ${codice}`, comune: "Bari", proCom: "072006", provincia: "Bari", regione: "Puglia", mezzogiorno: true,
  posti, stato, ente: "CAMPUS X S.R.L.", entePubblico: false, capoluogo: true, kmCapoluogo: 0, capoluogoVicino: "Bari",
  contributo: misura === "AV026" ? posti * 19966.66 : null, finanziamentoPnrr: null, pagatoPnrr: null, inRegis: false, ...extra,
});
const zeroStates = { "posti-disponibili": 0, "ultimazione-lavori": 0, "atto-obbligo": 0 };

/** A small, internally consistent snapshot: 3 interventions, 100 beds, one 12 km away. */
function snapshot() {
  const interventions = [
    row("DM481/000001", "DM481", 50, "posti-disponibili"),
    row("DM481/000002", "DM481", 30, "ultimazione-lavori", { comune: "Casamassima", capoluogo: false, kmCapoluogo: 12.3 }),
    row("AV026/000003", "AV026", 20, "atto-obbligo"),
  ];
  return {
    schemaVersion: 1, version: "2026.1", observedAt: "2026-12-07",
    portalDates: { pnrr: "2026-10-20", l338: "2026-10-20" }, regisReferenceDate: "2026-06-13",
    sources: [{ id: "mur_dm481", url: "https://www.mur.gov.it/x.pdf", sha256: "a".repeat(64), bytes: 10, owner: "MUR", title: "D.M. 481", date: "2024-02-26", license: "atto" }],
    rules: [{ id: "capoluogo-dm481", label: "D.M. 481", artefact: "mur_dm481", page: 14, quote: "capoluoghi di provincia" }],
    summary: {
      interventi: 3, posti: 100,
      stati: { "posti-disponibili": 50, "ultimazione-lavori": 30, "atto-obbligo": 20 },
      statiInterventi: { "posti-disponibili": 1, "ultimazione-lavori": 1, "atto-obbligo": 1 },
      misure: {
        DM481: { interventi: 2, posti: 80, stati: { ...zeroStates, "posti-disponibili": 50, "ultimazione-lavori": 30 } },
        AV026: { interventi: 1, posti: 20, stati: { ...zeroStates, "atto-obbligo": 20 } },
      },
      mezzogiorno: 100, regioni: { Puglia: 100 }, comuni: 2,
      sottoSoglia: { interventi: 0, posti: 0 }, dimensione: { mediana: 30, almeno200: 0, postiAlmeno200: 0 },
    },
    distance: {
      fasce: [{ da: 0, a: 0.001, interventi: 2, posti: 70, comuni: 1 }, { da: 10, a: null, interventi: 1, posti: 30, comuni: 1 }],
      nelCapoluogo: { interventi: 2, posti: 70 }, lontani: { interventi: 1, posti: 30 },
      comuniLontani: [{ comune: "Casamassima", provincia: "Bari", km: 12.3, capoluogo: "Bari", posti: 30, interventi: 1, stati: { "ultimazione-lavori": 30 } }],
    },
    territories: [{ territorio: "Bari", parti: ["Bari"], fuoriSede: 1000, offerta: 100, fabbisogno: 100, fabbisognoFormula: 100, postiPnrr: 100, coperturaPrima: 0.1, coperturaDopo: 0.2, oltre20: 0 }],
    allegatoB: { fuoriSede: 1000, offerta: 100, fabbisogno: 100, fabbisognoFormula: 100, incoerenti: [] },
    managers: { enti: 1, top10: 100, top20: 100, unIntervento: 0, postiPubblici: 0, primi: [{ nome: "CAMPUS X S.R.L.", posti: 100, interventi: 3, pubblico: false }] },
    money: {
      cdp: { interventi: 1, posti: 20, importo: 399333.2, perPosto: { "19966.66": 1 } },
      regisR107: { righe: 2, conClpDm481: 2, senzaClp: 0, finanziamentoPnrr: 1000, pagatoPnrr: 200, conPagamento: 1, conclusi: 0, clpNelPortale: 2, clpNonNelPortale: 0, portaleDm481NonInRegis: 0, dataEstrazione: "13/06/2026" },
      regisI5: { righe: 1, finanziamentoPnrr: 1000, pagatoPnrr: 0, conPagamento: 0 },
    },
    l338: { interventi: 2, senzaPosti: 1, posti: 40, stati: { completato: 40, "in-realizzazione": 0, "da-avviare": 0 }, bandi: { "I Bando": 40 }, mezzogiorno: 0, postiPubblici: 40, capoluogo: 40, lontani: 0 },
    interventions: { columns: [...INTERVENTION_COLUMNS], rows: interventions.map((x) => INTERVENTION_COLUMNS.map((c) => x[c])) },
    method: { distanza: "linea d'aria", fabbisogno: "20%", stati: "portale", enti: "nome" },
  };
}

const col = (name) => INTERVENTION_COLUMNS.indexOf(name);

const broken = (mutate) => {
  const s = snapshot();
  mutate(s);
  return s;
};

test("a consistent snapshot passes and keeps zero, missing and values apart", () => {
  const s = assertStudentatiPnrr(snapshot());
  assert.equal(s.summary.posti, 100);
  assert.equal(s.interventions[0].contributo, null);
  assert.equal(s.money.regisI5.pagatoPnrr, 0);
});

test("a headline that no longer matches its rows is refused", () => {
  const cases = {
    "total beds": (s) => { s.summary.posti = 101; },
    "beds by state": (s) => { s.summary.stati["posti-disponibili"] = 49; s.summary.stati["atto-obbligo"] = 21; },
    "Mezzogiorno": (s) => { s.summary.mezzogiorno = 80; },
    "Mezzogiorno derived from the region": (s) => { s.interventions.rows[0][col("regione")] = "Lombardia"; s.summary.regioni = { Puglia: 50, Lombardia: 50 }; },
    "distance bands": (s) => { s.distance.fasce[1].posti = 29; },
    "far comuni": (s) => { s.distance.lontani.posti = 31; },
    "territories": (s) => { s.territories[0].postiPnrr = 90; },
    "CDP beds": (s) => { s.money.cdp.posti = 19; },
    "paid above funded": (s) => { s.money.regisR107.pagatoPnrr = 1001; },
    "L. 338 states": (s) => { s.l338.stati.completato = 39; },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    assert.throws(() => assertStudentatiPnrr(broken(mutate)), /studentati-pnrr/u, name);
  }
});

test("a malformed intervention is refused", () => {
  const cases = {
    "unknown state": (s) => { s.interventions.rows[0][col("stato")] = "aperto"; },
    "code of the other measure": (s) => { s.interventions.rows[0][col("codice")] = "AV026/000001"; },
    "zero beds": (s) => { s.interventions.rows[0][col("posti")] = 0; },
    "capoluogo far away": (s) => { s.interventions.rows[0][col("kmCapoluogo")] = 4; },
    "CDP grant on a DM481 row": (s) => { s.interventions.rows[0][col("contributo")] = 10; },
    "duplicate code": (s) => { s.interventions.rows[1][col("codice")] = "DM481/000001"; },
    "missing column": (s) => { s.interventions.rows[0].pop(); },
    "renamed column": (s) => { s.interventions.columns[0] = "code"; },
    "negative payment": (s) => { s.interventions.rows[0][col("pagatoPnrr")] = -1; },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    assert.throws(() => assertStudentatiPnrr(broken(mutate)), /studentati-pnrr/u, name);
  }
});

test("sources must be https with a SHA-256 and rules must cite a known source", () => {
  assert.throws(() => assertStudentatiPnrr(broken((s) => { s.sources[0].url = "http://www.mur.gov.it/x.pdf"; })), /https/u);
  assert.throws(() => assertStudentatiPnrr(broken((s) => { s.sources[0].sha256 = "x"; })), /sha256/u);
  assert.throws(() => assertStudentatiPnrr(broken((s) => { s.rules[0].artefact = "altro"; })), /fonti/u);
  assert.throws(() => assertStudentatiPnrr(null), /studentati-pnrr/u);
  assert.throws(() => assertStudentatiPnrr(broken((s) => { s.schemaVersion = 2; })), /schemaVersion/u);
});

test("the CSV has one row per intervention and neutralises formulas", () => {
  const s = assertStudentatiPnrr(snapshot());
  const rows = [...s.interventions, { ...s.interventions[0], codice: "DM481/000009", nome: '=HYPERLINK("x"), "a"', ente: null }];
  const csv = interventionsCsv(rows).trimEnd().split("\n");
  assert.equal(csv[0], CSV_COLUMNS.join(","));
  assert.equal(csv.length, rows.length + 1);
  assert.match(csv.at(-1), /"'=HYPERLINK\(""x""\), ""a"""/u);
  // A missing value is an empty cell, never "null" or 0.
  assert.doesNotMatch(csv.at(-1), /null/u);
  assert.match(csv[1], /,si,0,Bari,,,/u);
});
