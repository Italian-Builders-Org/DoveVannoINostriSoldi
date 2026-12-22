import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const { cercaSocieta, leggiRicerca, RICERCA_MAX, validaElenco, validaStudio, PER_PAGINA } = await import("../src/lib/partecipate.ts");
const studioRaw = JSON.parse(readFileSync("src/data/generated/partecipate-studio.json", "utf8"));
const elencoBytes = readFileSync("src/data/generated/partecipate-societa.json");
const societa = validaElenco(elencoBytes, validaStudio(studioRaw).elenco);

test("un elenco alterato o incompleto non arriva alla pagina", () => {
  const altered = Buffer.from(elencoBytes);
  altered[elencoBytes.indexOf('"n":') + 4] ^= 1;
  assert.throws(() => validaElenco(altered, studioRaw.elenco), /non corrisponde/);
  assert.equal(createHash("sha256").update(elencoBytes).digest("hex"), studioRaw.elenco.sha256);
  assert.throws(() => validaStudio({ ...studioRaw, totali: { ...studioRaw.totali, n: studioRaw.totali.n + 1 } }), /categorie/);
});

test("si trova una società con sigla, accenti, denominazione ufficiale o codice fiscale", () => {
  const first = (q) => cercaSocieta(societa, leggiRicerca({ q })).righe[0]?.cf;
  assert.equal(first("atac roma"), "06341981006");
  assert.equal(first("invitalia"), "05678721001");
  assert.equal(first("attrazione degli investimenti e lo sviluppo d'impresa"), "05678721001");
  assert.equal(first("cinecitta"), societa.find((s) => s.nome.startsWith("Cinecittà S.p.A.")).cf);
  assert.equal(first("80199230584"), "80199230584");
  assert.equal(cercaSocieta(societa, leggiRicerca({ q: "zzzz qqqq" })).totale, 0);
});

test("parametri sconosciuti, ripetuti o enormi non cambiano perimetro e non moltiplicano gli URL", () => {
  const base = leggiRicerca({});
  assert.deepEqual(leggiRicerca({ regione: "Atlantide", filtro: "x", ordina: "drop", pagina: "-3" }), base);
  assert.equal(leggiRicerca({ q: "a".repeat(5000) }).q.length, RICERCA_MAX);
  assert.deepEqual(leggiRicerca({ regione: ["Lazio", "Puglia"] }).regione, "Lazio");
  // Una pagina oltre la fine mostra l'ultima, non un elenco vuoto.
  const last = cercaSocieta(societa, leggiRicerca({ filtro: "perdita", pagina: "999" }));
  assert.equal(last.totale, 196);
  assert.equal(last.pagina, Math.ceil(196 / PER_PAGINA));
  assert.ok(last.righe.length > 0 && last.righe.every((s) => s.perditeRicorrenti >= 4));
});

test("l'ordine per consulenze mette in fondo chi non ne ha, senza trattarlo come zero dichiarato", () => {
  const { righe } = cercaSocieta(societa, leggiRicerca({ filtro: "consulenze" }));
  assert.deepEqual(righe.map((s) => s.consulenze.eur), righe.map((s) => s.consulenze.eur).sort((a, b) => b - a));
  const perdite = cercaSocieta(societa, leggiRicerca({ ordina: "risultato" })).righe;
  assert.ok(perdite.every((s) => s.risultati.at(-1) !== null));
});
