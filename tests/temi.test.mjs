import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";

import "./helpers/register-ts-alias.mjs";

const { EDITORIAL_TOPICS } = await import("../src/lib/integrated-editorial.ts");
const { selectAllIntegratedDatasetRows } = await import("../src/lib/integrated-public-view.ts");
const { TEMI, sintesiTema } = await import("../src/lib/temi/index.ts");
const { centesimi, testoPulito } = await import("../src/lib/temi/base.ts");
const { loadDatasetInsights } = await import("../src/lib/integrated-dataset-insights.ts");

const celle = async (id) => (await selectAllIntegratedDatasetRows(id, undefined)).rows.map((r) => r.cells);
const cifra = (sintesi, nome) => sintesi.cifre.find((c) => c.nome === nome)?.valore;
const voci = (sintesi, sezione) => sintesi.sezioni.find((s) => s.id === sezione).blocchi.find((b) => b.tipo === "barre").voci;
const sintesi = new Map(await Promise.all(EDITORIAL_TOPICS.map(async (t) => [`${t.section}/${t.slug}`, await sintesiTema(`${t.section}/${t.slug}`)])));

test("every topic has its charts, and the figure shown on the hubs is the one computed from the rows", () => {
  assert.deepEqual(Object.keys(TEMI).sort(), [...sintesi.keys()].sort());
  for (const topic of EDITORIAL_TOPICS) assert.equal(sintesi.get(`${topic.section}/${topic.slug}`).cifre[0].valore, topic.primaryMetric, topic.slug);
});

test("topic pages show readable text: no broken characters, source codes or empty charts", () => {
  for (const [tema, { cifre, sezioni }] of sintesi) {
    const testo = JSON.stringify([cifre, sezioni]);
    assert.doesNotMatch(testo, /[\u0080-\u009f\ufffd]|Ã|â€|undefined|NaN|\u2014/u, tema);
    assert.equal(new Set(sezioni.map((s) => s.id)).size, sezioni.length, `${tema}: ancore ripetute`);
    assert.ok(!sezioni.some((s) => ["dati", "approfondire"].includes(s.id)), `${tema}: ancora già usata dalla pagina`);
    for (const sezione of sezioni) {
      for (const blocco of sezione.blocchi) {
        if (blocco.tipo === "tabella") { assert.ok(blocco.righe.length > 0, `${tema}/${sezione.id}: ${blocco.titolo}`); continue; }
        for (const serie of blocco.tipo === "barre" ? [blocco] : blocco.serie) {
          assert.ok(serie.voci.some((v) => v.valore > 0), `${tema}/${sezione.id}: grafico vuoto`);
          assert.equal(new Set(serie.voci.map((v) => `${v.nome}|${v.nota}|${v.cifra}`)).size, serie.voci.length, `${tema}/${sezione.id}: voce ripetuta`);
          for (const v of serie.voci) assert.doesNotMatch(v.nome, /_|^\s*$/u, `${tema}/${sezione.id}: codice della fonte`);
        }
      }
      if (sezione.vedi && !sezione.vedi.href.startsWith("/dati/")) assert.ok(existsSync(`src/app${sezione.vedi.href}/page.tsx`) || sintesi.has(sezione.vedi.href.slice(1)), sezione.vedi.href);
    }
  }
});

test("a missing amount is not a zero, and broken encodings are repaired without touching sound text", () => {
  assert.equal(centesimi("0.00"), 0);
  for (const manca of [null, "", "n.d.", "n/a", "1.234,50"]) assert.equal(centesimi(manca), null);
  assert.equal(testoPulito("attivitÃ  di mobilitÃ "), "attività di mobilità");
  assert.equal(testoPulito("ai sensi dell\u0092art. 50"), "ai sensi dell’art. 50");
  assert.equal(testoPulito("dell\ufffdart. 50"), "dell’art. 50");
  assert.equal(testoPulito("Università degli Studi"), "Università degli Studi");
});

test("legal assignments leave out the bodies that have no list", async () => {
  const righe = await celle("consulenze-legali");
  const legali = sintesi.get("incarichi/consulenze-legali");
  assert.equal(righe.length, 352);
  assert.equal(cifra(legali, "Incarichi legali"), "341");
  assert.equal(cifra(legali, "Enti che li pubblicano"), "19");
});

test("PNRR contracts and ministry payments stay separate figures", async () => {
  const righe = await celle("consulenze-pnrr");
  const pnrr = sintesi.get("incarichi/pnrr");
  assert.equal(righe.length, 213);
  assert.equal(cifra(pnrr, "Incarichi con un nome"), "159");
  assert.equal(cifra(pnrr, "Valore dei contratti"), "7,5 milioni");
  assert.equal(cifra(pnrr, "Pagati dai ministeri"), "54,2 milioni");
});

test("Consip spending ceilings never enter the known value of purchases", async () => {
  const righe = await celle("auto-welfare");
  const tetti = righe.filter((r) => r.tipo === "consip_aq_massimale").reduce((n, r) => n + (centesimi(r.importo) ?? 0), 0);
  assert.ok(tetti > 2.6e11);
  assert.equal(cifra(sintesi.get("spese/auto-welfare"), "Valore conosciuto"), "15,3 milioni");
});

test("rent, travel and refunds use payments only: the 2026 forecast is out", async () => {
  const righe = await celle("affitti-immobili");
  assert.ok(righe.some((r) => r.tipo === "capitolo_openbdap" && r.anno === "2026"));
  const pagato = righe.filter((r) => r.tipo === "capitolo_openbdap" && r.anno === "2025").reduce((n, r) => n + (centesimi(r.canone_annuo_eur) ?? 0), 0);
  assert.equal(voci(sintesi.get("spese/affitti"), "ministeri").reduce((n, v) => n + v.valore, 0), pagato);
  assert.equal(cifra(sintesi.get("spese/affitti"), "Con canone e superficie"), "1");
});

test("a Consip lot repeated in several yearly files counts once", () => {
  assert.equal(cifra(sintesi.get("appalti/fornitori"), "Lotti Consip assegnati"), "466");
});

test("the pay of governing bodies is never added up across years: one person is not worth 885,000 euro", async () => {
  assert.equal((await loadDatasetInsights("indennita-organi")).capable, false);
  const vertici = voci(sintesi.get("incarichi/personale-organi"), "vertici");
  assert.equal(Math.max(...vertici.map((v) => v.valore)), 48_000_000);
});
