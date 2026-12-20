import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  buildSummary,
  buildStudySnapshot,
  studyChartData,
  GRAVITA_LABEL,
  DATA_PATH,
  STUDY_PATH,
  parseDeliberaRow,
  parseStatsAnnoRow,
  CorteDeiContiContractError,
} = await import("../src/lib/corte-dei-conti.ts");

const annoRow = {
  anno: 2026,
  totale_record: 1544,
  totale_primarie: 1534,
  allegati: 10,
  duplicati: 0,
  prse: 1051,
  prsp: 398,
  prss: 85,
  gravita_5: 8,
  gravita_4: 746,
  gravita_3: 129,
  gravita_2: 509,
  gravita_1: 31,
  gravita_0: 111,
  critiche_g4_plus: 754,
  esiti_json: { accertamento_misure_correttive: 746 },
  criticita_json: { pnrr: 649 },
};

test("route pubbliche: archivio e studio", () => {
  assert.equal(DATA_PATH, "/corte-dei-conti");
  assert.equal(STUDY_PATH, "/studi/corte-dei-conti-bilanci-locali");
});

test("parseStatsAnnoRow accetta una riga annua verificata", () => {
  const row = parseStatsAnnoRow(annoRow);
  assert.equal(row?.anno, 2026);
  assert.equal(row?.totalePrimarie, 1534);
  assert.equal(row?.gravita[4], 746);
});

test("buildSummary somma KPI attesi sul campione", () => {
  const byAnno = [2020, 2021, 2022, 2023, 2024, 2025, 2026].map((anno) =>
    parseStatsAnnoRow({ ...annoRow, anno, totale_primarie: anno === 2026 ? 1534 : 1500 }),
  );
  assert.throws(
    () => buildSummary(byAnno.slice(0, 3), {
      pqmPct: 99,
      comuniDistinct: 1,
      righeComune: 1,
      righeComuneMatched: 1,
    }, [], [], {
      comuniUfficiali: 0,
      proceduraD: 0,
      proceduraR: 0,
      mediaPrimarieDissesto: null,
      mediaPrimarieAltri: null,
      comuniPrseEPrsp: 0,
      comuniAvvisoPrimaDissesto: 0,
      comuniPrsePrimaDissesto: 0,
    }, []),
    CorteDeiContiContractError,
  );

  const full = byAnno.map((r) => {
    assert.ok(r);
    return r;
  });
  const summary = buildSummary(
    full,
    { pqmPct: 99.41, comuniDistinct: 4485, righeComune: 9952, righeComuneMatched: 9917, comuniIstatItalia: 7896 },
    ["Comune"],
    ["Lazio"],
    {
      comuniUfficiali: 385,
      proceduraD: 144,
      proceduraR: 241,
      mediaPrimarieDissesto: 3.31,
      mediaPrimarieAltri: 2.1,
      comuniPrseEPrsp: 635,
      comuniAvvisoPrimaDissesto: 203,
      comuniPrsePrimaDissesto: 72,
    },
    [{ label: "1", count: 2113 }],
  );
  assert.equal(summary.totals.primarie, 1534 + 1500 * 6);
  assert.equal(summary.totals.comuniCoperti, 4485);
  // Il denominatore viene dalla tabella regionale, non da una costante nel codice.
  assert.equal(summary.totals.comuniIstatItalia, 7896);
  const altroDenominatore = buildSummary(
    full,
    { pqmPct: 99.41, comuniDistinct: 4485, righeComune: 9952, righeComuneMatched: 9917, comuniIstatItalia: 7900 },
    ["Comune"],
    ["Lazio"],
    summary.dissesto,
    [],
  );
  assert.equal(altroDenominatore.totals.comuniIstatItalia, 7900);

  const ente = (key, primarie, critiche, istat = key) => ({
    enteKey: `istat:${key}`,
    codiceIstat: istat,
    enteNormalizzato: `Comune ${key}`,
    enteTipo: "Comune",
    regione: "Lazio",
    sezioneRegionale: "Lazio",
    provinciaSigla: "RM",
    totalePrimarie: primarie,
    totaleRecord: primarie,
    prse: primarie,
    prsp: 0,
    prss: 0,
    criticheG4Plus: critiche,
    gravitaMax: 4,
    primoAnno: 2020,
    ultimoAnno: 2026,
    anniDistinti: 1,
    criticitaRicorrenti: [],
    inDissestoUfficiale: false,
    dissestoProcedura: null,
    dissestoAnni: [],
  });
  // 30 Comuni con 9 delibere: la classifica si ferma a 25 e dichiara i 5 pari merito esclusi.
  const enti = Array.from({ length: 30 }, (_, i) => ente(String(100000 + i), 9, i % 3));
  // Un Comune senza codice ISTAT non entra in classifica anche se ha più delibere.
  enti.push({ ...ente("x", 40, 0, null), enteKey: "comune:lazio:senza codice" });
  const study = buildStudySnapshot(summary, [], [], enti);
  assert.equal(study.topComuni.length, 25);
  assert.equal(study.topComuniPariMerito, 5);
  assert.ok(study.topComuni.every((e) => e.codiceIstat !== null));

  // I grafici client non ricevono l'elenco completo degli enti.
  const chart = studyChartData(study);
  assert.equal("enti" in chart, false);
  assert.equal("topComuni" in chart, false);
});

test("le etichette di gravità sono in parole, senza sigle g0-g5", () => {
  for (const label of Object.values(GRAVITA_LABEL)) {
    assert.doesNotMatch(label, /\bg[0-5]\b/);
    assert.match(label, /^Livello [0-5] · /);
  }
});

test("parseDeliberaRow rifiuta permalink mancante", () => {
  assert.equal(parseDeliberaRow({ doc_key: "x", tipo_code: "PRSE", anno: 2024 }), null);
});