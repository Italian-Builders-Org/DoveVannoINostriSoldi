import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { quotaOltre130, quotaSegmenti, radiazioniEsportazione } = await import(
  "../src/lib/simulatori/superbollo-contesto.ts"
);

const riga = (metrica, anno, perimetro, valore, fonteId = "src_x") => ({
  misuraId: "superbollo", metrica, anno, perimetro, valore, unita: "veicoli", natura: "dato", fonteId, nota: null,
});

test("quotaOltre130: quota delle auto sopra 130 kW sul totale delle fasce, per anno", () => {
  const serie = [
    riga("immatricolazioni_autovetture_per_kw", 2024, "FINO A 40", 60),
    riga("immatricolazioni_autovetture_per_kw", 2024, "OLTRE 130", 40),
    riga("immatricolazioni_autovetture_per_kw", 2022, "41 - 55", 90),
    riga("immatricolazioni_autovetture_per_kw", 2022, "OLTRE 130", 10),
    riga("parco_autovetture_per_kw", 2024, "OLTRE 130", 999),
  ];
  assert.deepEqual(quotaOltre130(serie, "immatricolazioni_autovetture_per_kw"), [
    { anno: 2022, oltre: 10, totale: 100, quota: 0.1, fonteId: "src_x" },
    { anno: 2024, oltre: 40, totale: 100, quota: 0.4, fonteId: "src_x" },
  ]);
});

test("quotaOltre130: un anno senza la fascia oltre 130 kW non viene mostrato come zero", () => {
  const serie = [riga("immatricolazioni_autovetture_per_kw", 2023, "41 - 55", 100)];
  assert.deepEqual(quotaOltre130(serie, "immatricolazioni_autovetture_per_kw"), []);
});

test("quotaSegmenti: alta gamma e D-SUV divisi per il mercato totale", () => {
  const serie = [
    riga("immatricolazioni_segmento", 2025, "TOTALE MERCATO", 1000),
    riga("immatricolazioni_segmento", 2025, "SPORTIVE", 10),
    riga("immatricolazioni_segmento", 2025, "E/F-SUV", 20),
    riga("immatricolazioni_segmento", 2025, "E/F-BERLINE", 10),
    riga("immatricolazioni_segmento", 2025, "D-SUV", 80),
    riga("immatricolazioni_segmento", 2016, "SPORTIVE", 10),
  ];
  assert.deepEqual(quotaSegmenti(serie), [
    { anno: 2025, altaGamma: 0.04, dSuv: 0.08, fonteId: "src_x" },
  ]);
});

test("radiazioniEsportazione: anni in ordine con il loro valore", () => {
  const serie = [
    riga("radiazioni_per_esportazione", 2025, "tutte le potenze", 3),
    riga("radiazioni_per_esportazione", 2010, "tutte le potenze", 5),
  ];
  assert.deepEqual(radiazioniEsportazione(serie).map((r) => [r.anno, r.valore]), [[2010, 5], [2025, 3]]);
});
