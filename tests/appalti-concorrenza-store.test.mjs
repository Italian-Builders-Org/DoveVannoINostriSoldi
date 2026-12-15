import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const fonte = {
  id: "fonte_test",
  nome: "Fonte di prova",
  ente: "Ente",
  url: "https://example.org",
  url_documento: null,
  licenza: "CC BY 4.0",
  licenza_url: null,
  periodo: "2026",
  copertura: "Prova",
  lacune: "Nessuna",
  consultata_il: "2026-12-15",
  caricata: true,
};

function riga(i) {
  return {
    fonte_id: "fonte_test",
    indicatore: "prova",
    periodo: "2026",
    dimensione: "riga",
    categoria: String(i),
    sottocategoria: "",
    valore: i,
    unita: "CIG",
    n_base: null,
    nota: null,
  };
}

function fixture(n) {
  const dir = mkdtempSync(join(tmpdir(), "dvns-concorrenza-"));
  writeFileSync(join(dir, "fonti.json"), JSON.stringify([fonte]));
  writeFileSync(join(dir, "indicatori.json"), JSON.stringify(Array.from({ length: n }, (_, i) => riga(i))));
  writeFileSync(
    join(dir, "domande_ricerca.json"),
    JSON.stringify([
      { id: "d1", ordine: 1, tema: "Tema", domanda: "Domanda?", dati_disponibili: "Dati", lacune: "Lacune", metodo_proposto: "Metodo" },
    ]),
  );
  return dir;
}

delete process.env.VERCEL;
const store = await import("../src/lib/appalti-concorrenza-store.ts");

test("la lettura rifiuta un insieme di indicatori oltre il limite invece di troncarlo", async () => {
  process.env.DVNS_APPALTI_CONCORRENZA_FIXTURE_DIR = fixture(store.MAX_INDICATORI + 1);
  await assert.rejects(store.loadAppaltiConcorrenza(0), store.AppaltiConcorrenzaUnavailableError);
});

test("un insieme completo sotto il limite si legge", async () => {
  process.env.DVNS_APPALTI_CONCORRENZA_FIXTURE_DIR = fixture(3);
  const data = await store.loadAppaltiConcorrenza(0);
  assert.equal(data.indicatori.length, 3);
  assert.equal(data.fonti[0].id, "fonte_test");
});

test("il limite lascia margine sopra le righe caricate oggi", () => {
  // Al 15 dicembre 2026 le righe sono 2.978: un limite di 3.000 si sarebbe esaurito al primo nuovo caricamento.
  assert.ok(store.MAX_INDICATORI >= 10_000);
});

test("una data di consultazione arrivata dal database come Date non scarta la fonte", () => {
  // In produzione il driver PostgreSQL converte le colonne DATE in oggetti Date:
  // con il controllo sulle sole stringhe tutte le fonti venivano scartate e la pagina restava vuota.
  const data = store.assembleAppaltiConcorrenza({
    fonti: [{ ...fonte, consultata_il: new Date("2026-12-15T00:00:00.000Z") }],
    indicatori: [riga(1)],
    domande: [
      { id: "d1", ordine: 1, tema: "Tema", domanda: "Domanda?", dati_disponibili: "Dati", lacune: "Lacune", metodo_proposto: "Metodo" },
    ],
  });
  assert.equal(data.fonti.length, 1);
  assert.equal(data.fonti[0].consultataIl, "2026-12-15");
});

test("una data non valida scarta la fonte invece di mostrarla", () => {
  assert.throws(
    () =>
      store.assembleAppaltiConcorrenza({
        fonti: [{ ...fonte, consultata_il: new Date("non una data") }],
        indicatori: [riga(1)],
        domande: [
          { id: "d1", ordine: 1, tema: "Tema", domanda: "Domanda?", dati_disponibili: "Dati", lacune: "Lacune", metodo_proposto: "Metodo" },
        ],
      }),
    store.AppaltiConcorrenzaUnavailableError,
  );
});
