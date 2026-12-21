import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { parseSubappaltiConcorrenza, sliceKindForId, SUBAPPALTI_FONTE_ID } = await import(
  "../src/lib/appalti-concorrenza-subappalti.ts"
);

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const raw = JSON.parse(readFileSync(join(fixtureDir, "appalti-concorrenza-subappalti-raw.json"), "utf8"));

function toIndicatore(row) {
  return {
    fonteId: row.fonte_id,
    indicatore: row.indicatore,
    periodo: row.periodo,
    dimensione: row.dimensione,
    categoria: row.categoria,
    sottocategoria: row.sottocategoria ?? "",
    valore: row.valore,
    unita: row.unita,
    nBase: row.n_base ?? null,
    nota: row.nota ?? null,
  };
}

const indicatori = raw.map(toIndicatore);

test("senza righe subappalti_confronto_gara il parser resta vuoto senza errori", () => {
  const other = indicatori.filter((row) => row.dimensione !== "subappalti_confronto_gara");
  const view = parseSubappaltiConcorrenza(other);
  assert.equal(view.disponibile, false);
  assert.equal(view.imprese.length, 0);
});

test("il parser aggrega confronto, incrocio e classifiche dalla fixture", () => {
  const view = parseSubappaltiConcorrenza(indicatori);
  assert.equal(view.disponibile, true);
  assert.equal(view.confrontoPerFetta.totale?.gareAggiudicateCon, 100);
  assert.equal(view.confrontoPerFetta.totale?.quotaUnPartecipanteSenza, 30);
  assert.equal(view.confrontoPerFetta.Lavori?.gareAggiudicateCon, 40);
  assert.equal(view.incrocio.length, 1);
  assert.equal(view.incrocio[0].id, "stessa-gara");
  assert.equal(view.incrocio[0].autorizzazioni, 482);
  assert.equal(view.imprese.length, 1);
  assert.equal(view.imprese[0].categoriaPrevalente, "OG 3");
  assert.equal(view.imprese[0].stazioniAppaltantiDistinte, 9);
  assert.equal(view.coppie[0].cfVincitore, "02581600406");
  assert.equal(view.coppie[0].stazioneAppaltantePrincipale, "COMUNE DI PROVA");
  assert.equal(view.categorieSoa[0].prevalente?.count, 40);
  assert.equal(view.stazioniAppaltanti[0].gareAggiudicate2025, 20);
});

test("sliceKindForId distingue totale, natura e fascia", () => {
  assert.equal(sliceKindForId("totale"), "totale");
  assert.equal(sliceKindForId("Lavori"), "natura");
  assert.equal(sliceKindForId("40-140 mila"), "fascia");
});

test("ignora righe di altre fonti", () => {
  const view = parseSubappaltiConcorrenza([
    ...indicatori,
    {
      fonteId: "altra_fonte",
      indicatore: "subappalti_gare_aggiudicate",
      periodo: "2025",
      dimensione: "subappalti_confronto_gara",
      categoria: "Con subappalti",
      sottocategoria: "",
      valore: 999,
      unita: "CIG",
      nBase: null,
      nota: null,
    },
  ]);
  assert.equal(view.confrontoPerFetta.totale?.gareAggiudicateCon, 100);
  assert.equal(SUBAPPALTI_FONTE_ID, "anac_od_subappalti");
});