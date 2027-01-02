import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import "./helpers/register-ts-alias.mjs";

const { assertSisma2016Snapshot } = await import("../src/lib/sisma-2016-centro-italia-contract.ts");
const { selectAllIntegratedDatasetRows } = await import("../src/lib/integrated-public-view.ts");
const { sintesiTema } = await import("../src/lib/temi/index.ts");
const leggi = () => JSON.parse(readFileSync(new URL("../src/data/generated/sisma-2016-centro-italia.json", import.meta.url), "utf8"));
const celle = async (id) => (await selectAllIntegratedDatasetRows(id, undefined)).rows.map((r) => r.cells);

test("lo snapshot rispetta il contratto e rifiuta importi o conteggi che non tornano", () => {
  const snap = assertSisma2016Snapshot(leggi());
  assert.equal(snap.datasets.length, 27);
  for (const altera of [
    (s) => { s.quadro[0].importoCents = -1; },
    (s) => { s.contratti.perSettore[0].importoCents += 1; },
    (s) => { s.pubblicaMacrofasi.rinunce.interventi += 1; },
    (s) => { s.imprese.una.importoCents -= 100; },
    (s) => { delete s.avanzamento; },
    (s) => { s.schemaVersion = 1; },
  ]) {
    const copia = leggi();
    altera(copia);
    assert.throws(() => assertSisma2016Snapshot(copia), /sisma-2016-centro-italia/);
  }
});

test("i contratti dello studio si ricavano dalle righe pubblicate, un importo per CIG", async () => {
  const snap = leggi();
  const righe = await celle("sisma-2016-contratti");
  assert.equal(righe.length, snap.contratti.cig);
  assert.equal(new Set(righe.map((r) => r.CIG)).size, righe.length);
  const opere = await celle("sisma-2016-avanzamento-opere");
  for (const { nome, opere: attese } of snap.avanzamento.confronto) assert.equal(opere.filter((r) => r.Confronto === nome).length, attese, nome);
});

test("la pagina sul cratere conta ogni gara una volta e separa gli accordi quadro", async () => {
  const gare = new Map((await celle("sisma-2016-gare")).map((r) => [r.CIG, r]));
  const tema = await sintesiTema("spese/sisma-2016-cratere");
  assert.equal(tema.cifre.find((c) => c.nome === "Gare tracciate").valore, "7.326");
  const voci = tema.sezioni.find((s) => s.id === "gare").blocchi[0].voci;
  const quadro = [...gare.values()].filter((r) => /accordi quadro con pi/iu.test(r["Oggetto gara"] ?? ""));
  assert.equal(quadro.length, 24);
  const atteso = [...gare.values()].filter((r) => !quadro.includes(r)).reduce((n, r) => n + Math.round(Number(r["Importo aggiudicazione (euro)"] || 0) * 100), 0);
  assert.equal(voci.reduce((n, v) => n + v.valore, 0), atteso);
  assert.ok(atteso < 100_000_000_000);
  for (const s of tema.sezioni) for (const b of s.blocchi) if (b.tipo === "barre") assert.doesNotMatch(JSON.stringify(b), /Richiesto.*Concesso/u, "stati contabili nello stesso grafico");
});
