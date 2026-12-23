import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { buildControlliRadar, SALTI_FONTE } = await import("../src/lib/controlli-radar-anomalie.ts");

const riga = (dimensione, indicatore, periodo, categoria, valore, nota = null) => ({
  fonteId: SALTI_FONTE, indicatore, periodo, dimensione, categoria, sottocategoria: "", valore, unita: "euro", nBase: null, nota,
});
const caso = (nome, valore, anno = "2016", anni = 1) => [
  riga("salto_caso", "valore", anno, nome, valore),
  riga("salto_caso", "anno_migliore_prima", anno, nome, 0),
  riga("salto_caso", "anno_migliore_dopo", anno, nome, 500),
  riga("salto_caso", "anni_del_salto", anno, nome, anni),
  riga("salto_caso", "contratto", anno, nome, valore, "AAA1 | ENTE ALFA | 01/06/2016"),
  riga("salto_caso", "gazzetta_ue", anno, nome, valore, "1-2017"),
  riga("salto_caso", "oggetto", anno, nome, null, "Un ponte"),
  riga("salto_caso", "contesto", anno, nome, null, "Fa ponti. | https://example.org/a"),
  riga("salto_caso", "sede_lat", anno, nome, 41.87523, "Via Uno 1, Roma | via | Registro IVA europeo"),
  riga("salto_caso", "sede_lon", anno, nome, 12.48391),
  ...Array.from({ length: 20 }, (_, i) => riga("salto_caso", "storia", String(2007 + i), nome, String(2007 + i) === anno ? valore : 0)),
];
const dati = (casi) => ({
  fonti: [{ id: SALTI_FONTE }],
  domande: [],
  indicatori: [
    ...Array.from({ length: 15 }, (_, i) => String(2010 + i)).flatMap((anno) =>
      [["imprese", 5], ["covid", anno === "2020" ? 4 : 0], ["senza_confronto", 2]].map(([k, v]) =>
        riga("salto_anno", k, anno, "Tutti i fornitori", v))),
    riga("salto_settore", "imprese", "2010-2024", "Altri settori", 50),
    riga("salto_settore", "imprese", "2010-2024", "Lavori", 30),
    ...casi,
  ],
});

test("il Covid resta fuori dai totali e le parti di ogni anno sommano alle imprese", () => {
  const model = buildControlliRadar(dati([...caso("ALFA", 10e6), ...caso("BETA", 20e6)]));
  assert.deepEqual([model.totale, model.totaleSoli, model.totaleCovid], [75, 30, 4]);
  assert.deepEqual(model.settori.map((s) => s.nome), ["Lavori", "Altri settori"]);
  assert.deepEqual(model.anni.find((a) => a.anno === "2020"), { anno: "2020", covid: 4, soli: 2, conConcorrenti: 3 });
  assert.deepEqual(model.casi.map((c) => c.nome), ["BETA", "ALFA"]);
});

test("un caso porta storia, sede con precisione e dimensione solo se nota", () => {
  const [c] = buildControlliRadar(dati(caso("ALFA", 10e6))).casi;
  assert.equal(c.storia.length, 19);
  assert.deepEqual(c.storia.filter((s) => s.valore > 0), [{ anno: "2016", valore: 10e6 }]);
  assert.deepEqual(c.sede, { indirizzo: "Via Uno 1, Roma", precisione: "via", fonte: "Registro IVA europeo", lat: 41.87523, lon: 12.48391 });
  assert.equal(c.dimensione, null);
  assert.deepEqual(c.anni, ["2016"]);
  assert.deepEqual(buildControlliRadar(dati(caso("ALFA", 10e6, "2016", 2))).casi[0].anni, ["2016", "2017"]);
});

test("lo stato attuale ha una fonte e le immagini stanno in ordine di data, solo da questo sito", () => {
  const immagine = (n, nota) => ({ ...riga("salto_caso", "immagine", "2016", "ALFA", null, nota), sottocategoria: n });
  const base = caso("ALFA", 10e6);
  assert.deepEqual([buildControlliRadar(dati(base)).casi[0].oggi, buildControlliRadar(dati(base)).casi[0].immagini], [null, []]);
  const [c] = buildControlliRadar(dati([
    ...base,
    riga("salto_caso", "oggi", "2016", "ALFA", null, "Il ponte è chiuso. | https://example.org/b"),
    immagine("2", "2026-11-05 | /controlli/b.webp | Dopo"),
    immagine("1", "2024-10-29 | /controlli/a.webp | Prima"),
    immagine("3", "2026-12-05 | https://example.org/c.webp | Altrui"),
  ])).casi;
  assert.deepEqual(c.oggi, { testo: "Il ponte è chiuso.", url: "https://example.org/b" });
  assert.deepEqual(c.immagini, [
    { data: "2024-10-29", src: "/controlli/a.webp", testo: "Prima" },
    { data: "2026-11-05", src: "/controlli/b.webp", testo: "Dopo" },
  ]);
});

test("un valore mancante o una fonte assente non diventano zero", () => {
  const righe = caso("ALFA", 10e6);
  for (const via of ["anno_migliore_dopo", "anni_del_salto", "sede_lat", "gazzetta_ue", "contesto", "storia"]) {
    assert.equal(buildControlliRadar(dati(righe.filter((r) => r.indicatore !== via))), null, via);
  }
  assert.equal(buildControlliRadar({ ...dati(righe), fonti: [] }), null);
  assert.equal(buildControlliRadar(null), null);
});
