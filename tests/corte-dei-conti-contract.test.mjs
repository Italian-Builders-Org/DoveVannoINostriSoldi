import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  buildSummary,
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
    { pqmPct: 99.44, comuniDistinct: 4485, righeComune: 9952, righeComuneMatched: 9917 },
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
});

test("parseDeliberaRow rifiuta permalink mancante", () => {
  assert.equal(parseDeliberaRow({ doc_key: "x", tipo_code: "PRSE", anno: 2024 }), null);
});