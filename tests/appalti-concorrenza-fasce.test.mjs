import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const lib = await import("../src/lib/appalti-concorrenza.ts");
const store = await import("../src/lib/appalti-concorrenza-store.ts");

function riga({
  fonteId,
  indicatore,
  periodo,
  dimensione,
  categoria,
  sottocategoria = "",
  valore,
  unita = "CIG",
  nBase = null,
}) {
  return {
    fonteId,
    indicatore,
    periodo,
    dimensione,
    categoria,
    sottocategoria,
    valore,
    unita,
    nBase,
    nota: null,
  };
}

test("hasFasciaImportoIndicatori rileva le nuove dimensioni", () => {
  assert.equal(lib.hasFasciaImportoIndicatori([]), false);
  assert.equal(
    lib.hasFasciaImportoIndicatori([
      riga({
        fonteId: lib.ANAC_OD_PARTECIPANTI,
        indicatore: "procedure_nel_perimetro",
        periodo: "2025",
        dimensione: "fascia_importo",
        categoria: "40-140 mila",
        valore: 10,
      }),
    ]),
    true,
  );
});

test("buildFasciaImportoSezione compila tutte le fasce e tollera righe mancanti", () => {
  const rows = [
    riga({
      fonteId: lib.ANAC_OD_PARTECIPANTI,
      indicatore: "procedure_nel_perimetro",
      periodo: "2025",
      dimensione: "fascia_importo",
      categoria: "40-140 mila",
      valore: 100,
      nBase: 100,
    }),
    riga({
      fonteId: lib.ANAC_OD_PARTECIPANTI,
      indicatore: "quota_un_solo_partecipante",
      periodo: "2025",
      dimensione: "natura_fascia_importo",
      categoria: "Lavori",
      sottocategoria: "40-140 mila",
      valore: 57,
      unita: "% CIG",
      nBase: 50,
    }),
  ];
  const tutti = lib.buildFasciaImportoSezione(rows, "Tutti", "2025");
  assert.equal(tutti.fasce.length, 5);
  assert.equal(tutti.haDati, true);
  assert.equal(tutti.fasce[0].procedureNelPerimetro?.valore, 100);
  assert.equal(tutti.fasce[1].procedureNelPerimetro, null);

  const lavori = lib.buildFasciaImportoSezione(rows, "Lavori", "2025");
  assert.equal(lavori.fasce[0].quotaUnSoloPartecipante?.valore, 57);
  assert.equal(lavori.haDati, false);

  const vuoto = lib.buildFasciaImportoSezione(rows, "Servizi", "2026-Q1");
  assert.equal(vuoto.haDati, false);
  assert.equal(vuoto.fasce[4].quotaContrattiConSubappalto, null);
});

test("subappalti e varianti solo sul 2025", () => {
  const rows = [
    riga({
      fonteId: lib.ANAC_OD_SUBAPPALTI,
      indicatore: "quota_contratti_con_subappalto",
      periodo: "2025",
      dimensione: "fascia_importo",
      categoria: "1-5 mln",
      valore: 4,
      unita: "% contratti",
    }),
  ];
  const y2025 = lib.buildFasciaImportoSezione(rows, "Tutti", "2025");
  const q1 = lib.buildFasciaImportoSezione(rows, "Tutti", "2026-Q1");
  assert.ok(y2025.fasce[3].quotaContrattiConSubappalto);
  assert.equal(q1.fasce[3].quotaContrattiConSubappalto, null);
});

test("buildFasciaImportoVista restituisce null senza dimensioni fascia", () => {
  const data = {
    fonti: [],
    indicatori: [
      riga({
        fonteId: "x",
        indicatore: "prova",
        periodo: "2025",
        dimensione: "totale",
        categoria: "Tutte",
        valore: 1,
      }),
    ],
    domande: [],
  };
  assert.equal(store.buildFasciaImportoVista(data), null);
});

test("sintesiFasciaImporto con dati parziali non va in errore", () => {
  assert.equal(lib.sintesiFasciaImporto([], "2025"), null);
  const rows = [
    riga({
      fonteId: lib.ANAC_OD_PARTECIPANTI,
      indicatore: "quota_un_solo_partecipante",
      periodo: "2025",
      dimensione: "natura_fascia_importo",
      categoria: "Lavori",
      sottocategoria: "40-140 mila",
      valore: 57,
      unita: "% CIG",
    }),
    riga({
      fonteId: lib.ANAC_OD_PARTECIPANTI,
      indicatore: "quota_un_solo_partecipante",
      periodo: "2025",
      dimensione: "natura_fascia_importo",
      categoria: "Lavori",
      sottocategoria: ">= 5 mln",
      valore: 11,
      unita: "% CIG",
    }),
    riga({
      fonteId: lib.ANAC_OD_PARTECIPANTI,
      indicatore: "quota_un_solo_partecipante",
      periodo: "2025",
      dimensione: "natura_fascia_importo",
      categoria: "Forniture",
      sottocategoria: "40-140 mila",
      valore: 62,
      unita: "% CIG",
    }),
    riga({
      fonteId: lib.ANAC_OD_PARTECIPANTI,
      indicatore: "quota_un_solo_partecipante",
      periodo: "2025",
      dimensione: "natura_fascia_importo",
      categoria: "Forniture",
      sottocategoria: ">= 5 mln",
      valore: 48,
      unita: "% CIG",
    }),
  ];
  const testo = lib.sintesiFasciaImporto(rows, "2025");
  assert.ok(testo);
  assert.match(testo, /57/);
  assert.match(testo, /11/);
});