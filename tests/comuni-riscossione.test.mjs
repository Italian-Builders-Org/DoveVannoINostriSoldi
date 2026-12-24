import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { assertComuniRiscossioneSnapshot, buildComuniListRows } = await import("../src/lib/comuni-riscossione-contract.ts");

function tax(overrides = {}) {
  return {
    comuniCount: 10,
    accertato: 1000,
    riscossoComp: 800,
    riscossoRes: 50,
    riscossoTot: 850,
    nonRiscossoComp: 200,
    tassoCompPonderato: 80,
    tassoCompMediano: 82,
    p25: 70,
    p75: 90,
    iqr: 20,
    ...overrides,
  };
}

function crisisBlock(overrides = {}) {
  return {
    comuniTotali: 100,
    rendicontoPresenti: 95,
    rendicontoMancanti: 5,
    imu: tax(),
    tari: tax({ tassoCompPonderato: 60 }),
    multe: tax({ tassoCompPonderato: 45 }),
    totale3: tax({ tassoCompPonderato: 70 }),
    ...overrides,
  };
}

function snapshot() {
  return {
    schemaVersion: 1,
    datasetId: "comuni-riscossione",
    version: "2026.1",
    metadata: {
      observedAt: "2026-12-24",
      downloadedAt: "2026-12-24",
      latestYear: 2025,
      years: [2023, 2024, 2025],
      totalComuni: 1,
      coverageByYear: {},
      license: "CC BY 4.0",
      sources: [
        {
          id: "openbdap",
          label: "OpenBDAP",
          owner: "MEF-RGS",
          url: "https://openbdap.rgs.mef.gov.it/",
          license: "OpenBDAP",
        },
      ],
      methodology: "Nota di prova.",
    },
    nationalSummary: {
      latestYear: 2025,
      latest: { imu: tax(), tari: tax(), multe: tax(), totale3: tax() },
      byYear: {
        "2025": { imu: tax(), tari: tax(), multe: tax(), totale3: tax() },
      },
    },
    crisisComparison: {
      latestYear: 2025,
      latest: {
        ordinario: crisisBlock(),
        riequilibrio: crisisBlock({ comuniTotali: 12 }),
        dissesto: crisisBlock({ comuniTotali: 5, rendicontoMancanti: 2 }),
      },
      byYear: {},
      controlledByMacroArea: [],
      controlledByPopulationBand: [],
    },
    breakdowns: {
      latestYear: 2025,
      byRegion: [],
      byMacroArea: [],
      byPopulationBand: [],
      histograms: {},
    },
    anomalies: [],
    comuni: {
      latestYear: 2025,
      years: [2025],
      taxTupleFormat: ["accertato", "riscossoComp", "riscossoRes", "tassoComp"],
      columns: [
        "istat",
        "nome",
        "provincia",
        "regione",
        "macroArea",
        "popolazione",
        "fasciaPop",
        "statoCrisi",
        "imu",
        "tari",
        "multe",
        "serieImu",
        "serieTari",
        "serieMulte",
      ],
      rows: [
        [
          "001001",
          "Agliè",
          "Torino",
          "Piemonte",
          "Nord-Ovest",
          2585,
          "1.000-4.999",
          "ordinario",
          [100, 80, 10, 80],
          [50, 40, 5, 80],
          null,
          [78, 79, 80],
          [77, 78, 80],
          [null, null, null],
        ],
      ],
    },
  };
}

test("accetta uno snapshot coerente e legge il tasso dalla tupla", () => {
  const parsed = assertComuniRiscossioneSnapshot(snapshot());
  const rows = buildComuniListRows(parsed);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].imuTasso, 80);
  assert.equal(rows[0].multeTasso, null);
  assert.equal(rows[0].tariTasso, 80);
});

test("rifiuta un conteggio Comuni diverso dai metadati", () => {
  const broken = snapshot();
  broken.metadata.totalComuni = 2;
  assert.throws(() => assertComuniRiscossioneSnapshot(broken), /conteggio Comuni/);
});