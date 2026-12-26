import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertComuniDissestoSnapshot, studyView, municipalityView, procedureLabel } = await import("../src/lib/comuni-dissesto.ts");

const OFFICIAL_COLUMNS = ["istat", "taxCode", "name", "sourceName", "regionCode", "province", "procedure", "years", "stage", "pact", "inhabitants", "passiveMassEuro", "istatPopulation", "sourceRef"];
const SIGNAL_COLUMNS = ["istat", "taxCode", "regionCode", "population", "peerGroup", "advances2024Cents", "advances2025Cents", "advances2026Cents", "currentRevenue2025Cents", "advanceShare2025", "advancesPerCapita2025", "yearsObserved", "yearsWithAdvances", "repaymentShare2025", "capitalPerCapita2025", "delay2024", "delay2025"];

function validationRow(id, withSignal, withIn, without, withoutIn) {
  return {
    id, label: id, withSignal, withSignalInProcedure: withIn, withSignalShare: Math.round((withIn / withSignal) * 1000) / 10,
    withoutSignal: without, withoutSignalInProcedure: withoutIn, withoutSignalShare: Math.round((withoutIn / without) * 1000) / 10,
    procedureWithData: withIn + withoutIn, intercepted: withIn, falsePositives: withSignal - withIn,
  };
}

function group(key, extra = {}) {
  return {
    key, municipalities: 0, inProcedure: 0, withData2025: 0, withAdvances2025: 0, withAdvances2025Share: null, withAdvancesThreeYears: 0,
    advances2025Cents: 0, advancesPerCapita2025: null, medianAdvanceShareUsers: null, medianRepaymentShare: null, medianCapitalPerCapita: null,
    medianDelay2025: null, usersInProcedure: 0, nonUsersInProcedure: 0, ...extra,
  };
}

function snapshot() {
  return {
    schemaVersion: 1,
    datasetId: "comuni-dissesto",
    version: "2026.1",
    reference: { procedureDate: "2025-12-31", deliberation: "15/SEZAUT/2026/FRG", meetingDate: "2026-09-24", depositDate: "2026-09-30", title: "Relazione" },
    siope: { years: { 2024: { latestMonth: 12 }, 2025: { latestMonth: 12 }, 2026: { latestMonth: 9 } }, unmatched: [{ taxCode: "1", name: "COMUNE DI SOPPRESSO", years: [2024] }], linkedByName: 1, linkedByTaxCode: 2 },
    official: {
      totals: { procedures: 3, comuni: 3, dissesti: 1, riequilibri: 1, rejectedPlans: 1, named: 2, notNamed: 1 },
      columns: OFFICIAL_COLUMNS,
      rows: [
        ["084003", "80000000001", "Aragona", null, "19", null, "D", [2018], "attiva", false, 9409, 2419767, 8700, "7"],
        ["078100", null, "Grisolia", null, "18", "CS", "R", [2024], "piano-respinto", false, 2171, 7910954, 2100, "Tabella CAL/13"],
      ],
      pacts: ["Salerno"],
      nameFixes: [],
      additions: [{ name: "Grisolia", region: "CAL", sourceRef: "Tabella CAL/13", reason: "Piano respinto" }],
      gaps: [{ region: "SIC", regionCode: "19", procedure: "D", missing: 1, reason: "Non identificabile per nome" }],
    },
    signals: {
      columns: SIGNAL_COLUMNS,
      rows: [
        ["084003", "80000000001", "19", 8700, 0, 100_00, 200_00, 0, 1000_00, 0.2, 0.02, 3, 2, 0.05, 120.5, 10.1, 20.2],
        ["078100", "80000000002", "18", 2100, 0, null, 0, null, 500_00, 0, 0, 1, 0, null, 50, null, -3],
        ["001001", "83501790014", "01", 2585, 1, 0, 0, 0, 900_00, 0, 0, 3, 0, 0.02, 300, -11.8, -9.4],
      ],
      peerGroups: [
        { id: "Sud e Isole|2", label: "Sud e Isole, 5.000-19.999 abitanti", municipalities: 2, withAdvances2025Share: 50, medianAdvanceShareUsers: 0.2, medianAdvancesPerCapitaUsers: 0.02, medianRepaymentShare: 0.05, medianCapitalPerCapita: 85.25, medianDelay2025: 8.6 },
        { id: "Nord|1", label: "Nord, 1.000-4.999 abitanti", municipalities: 1, withAdvances2025Share: 0, medianAdvanceShareUsers: null, medianAdvancesPerCapitaUsers: null, medianRepaymentShare: 0.02, medianCapitalPerCapita: 300, medianDelay2025: -9.4 },
      ],
      summary: { municipalities: 3, withData2025: 3, withAdvances2025: 1, withAdvancesThreeYears: 0, advances2025Cents: 200_00, withDelay2025: 3, officialWithoutSiope2025: 0 },
    },
    distributions: {
      byRegion: [
        group("01", { name: "Piemonte", municipalities: 1, withData2025: 1, dissesti: 0, riequilibri: 0, notNamed: 0 }),
        group("18", { name: "Calabria", municipalities: 1, inProcedure: 1, withData2025: 1, dissesti: 0, riequilibri: 1, notNamed: 0 }),
        group("19", { name: "Sicilia", municipalities: 1, inProcedure: 1, withData2025: 1, withAdvances2025: 1, dissesti: 1, riequilibri: 0, notNamed: 1 }),
      ],
      byArea: [group("Nord", { municipalities: 1 }), group("Sud e Isole", { municipalities: 2, inProcedure: 2 })],
      byPopulationBand: [group(1, { label: "1.000-4.999", municipalities: 2, inProcedure: 1 }), group(2, { label: "5.000-19.999", municipalities: 1, inProcedure: 1 })],
      advanceShareHistogram: [{ from: 0, to: 0.5, inProcedure: 1, notInProcedure: 0 }, { from: 0.5, to: null, inProcedure: 0, notInProcedure: 0 }],
    },
    validation: {
      signals: [validationRow("anticipazioni-2025", 1, 1, 2, 1)],
      byArea: { Nord: validationRow("anticipazioni-2025", 1, 0, 1, 0), Centro: validationRow("anticipazioni-2025", 1, 0, 1, 0), "Sud e Isole": validationRow("anticipazioni-2025", 1, 1, 1, 1) },
      legalParametersRecallPct: 10.7,
    },
    rules: { highAdvanceShare: 0.5 },
    sources: [{ id: "corte-conti", label: "Corte dei conti", owner: "Corte dei conti", url: "https://www.corteconti.it/", license: "Atto pubblico" }],
    provenance: { cdcRelazione2025: { path: ".cache/x.pdf", sha256: "a".repeat(64), url: "https://www.corteconti.it/" } },
  };
}

test("accepts a coherent snapshot and reads rows by column name", () => {
  const parsed = assertComuniDissestoSnapshot(snapshot());
  assert.equal(parsed.official.rows[0].name, "Aragona");
  assert.equal(parsed.signals.rows[1].advances2024Cents, null);
  assert.equal(parsed.signals.rows[1].advances2025Cents, 0);
});

test("named Comuni plus declared gaps must give the official total", () => {
  const bad = snapshot();
  bad.official.totals.comuni = 4;
  assert.throws(() => assertComuniDissestoSnapshot(bad), /elenco ufficiale/u);
  const gaps = snapshot();
  gaps.official.gaps[0].missing = 2;
  assert.throws(() => assertComuniDissestoSnapshot(gaps), /mancanti/u);
});

test("a signal row cannot carry a name and amounts stay integers", () => {
  const named = snapshot();
  named.signals.columns = [...SIGNAL_COLUMNS.slice(0, -1), "name"];
  assert.throws(() => assertComuniDissestoSnapshot(named), /colonne/u);
  const cents = snapshot();
  cents.signals.rows[0][6] = 12.5;
  assert.throws(() => assertComuniDissestoSnapshot(cents), /centesimi/u);
  const years = snapshot();
  years.signals.rows[0][12] = 4;
  assert.throws(() => assertComuniDissestoSnapshot(years), /anni/u);
});

test("validation counts must add up: hits, misses and false positives", () => {
  const bad = snapshot();
  bad.validation.signals[0].falsePositives = 5;
  assert.throws(() => assertComuniDissestoSnapshot(bad), /validazione/u);
  const share = snapshot();
  share.validation.signals[0].withoutSignalShare = 5;
  assert.throws(() => assertComuniDissestoSnapshot(share), /validazione/u);
});

test("regional distribution must cover every Comune with signals", () => {
  const bad = snapshot();
  bad.distributions.byRegion.pop();
  assert.throws(() => assertComuniDissestoSnapshot(bad), /Regioni/u);
});

test("the study view carries no per-Comune signals and no name outside the official list", () => {
  const data = assertComuniDissestoSnapshot(snapshot());
  const view = studyView(data);
  const text = JSON.stringify(view);
  // The only Comune names in the public study are the official list (and the pact of Salerno, a public act).
  assert.equal(view.official.length, 2);
  assert.ok(!("signals" in view) || !Array.isArray(view.signals?.rows));
  assert.ok(!text.includes("83501790014"), "codes of Comuni outside the list must not reach the page");
  assert.ok(!text.includes("SOPPRESSO"));
});

test("municipality view: facts, the peer medians and the legal status only when it exists", () => {
  const data = assertComuniDissestoSnapshot(snapshot());
  const inList = municipalityView(data, "80000000001");
  assert.equal(inList.procedure.procedure, "D");
  assert.equal(inList.signals.advances2025Cents, 200_00);
  assert.equal(inList.peer.label, "Sud e Isole, 5.000-19.999 abitanti");
  const notInList = municipalityView(data, "83501790014");
  assert.equal(notInList.procedure, null);
  assert.equal(notInList.signals.yearsWithAdvances, 0);
  assert.equal(municipalityView(data, "99999999999"), null);
});

test("procedure labels use the legal words only for Comuni in the official list", () => {
  assert.equal(procedureLabel({ procedure: "D", stage: "attiva", pact: false }), "In dissesto");
  assert.equal(procedureLabel({ procedure: "R", stage: "attiva", pact: false }), "In riequilibrio");
  assert.equal(procedureLabel({ procedure: "R", stage: "piano-respinto", pact: false }), "Riequilibrio con piano respinto");
  assert.equal(procedureLabel({ procedure: "R", stage: "attiva", pact: true }), "In riequilibrio, con Patto con il Governo");
});
