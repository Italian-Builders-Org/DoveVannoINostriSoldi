// Figures the pages /edilizia, /poverta, /inflazione and /cuneo-fiscale work out from the committed snapshots.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/generated/${name}.json`, import.meta.url), "utf8"));
const { getTaxWedgeView } = await import("../src/lib/tax-wedge.ts");
const { getInflationHistory } = await import("../src/lib/inflation-annual.ts");
const { getEdiliziaView } = await import("../src/lib/edilizia-page.ts");
const { buildPovertaPageView } = await import("../src/lib/poverta-page.ts");

test("i 100 euro di costo del lavoro si dividono senza resti e tornano al cuneo pubblicato", () => {
  const view = getTaxWedgeView();
  for (const anno of view.history) {
    const { netto, imposta, contributiLavoratore, contributiDatore } = anno.su100;
    assert.ok(Math.abs(netto + imposta + contributiLavoratore + contributiDatore - 100) < 1e-9, `${anno.year}: le parti non fanno 100`);
    // The published wedge is on labour cost, the parts are published on gross pay: a wrong base shows here.
    assert.ok(Math.abs(imposta + contributiLavoratore + contributiDatore - anno.taxWedge) < 1e-5, `${anno.year}: le parti non danno il cuneo`);
    assert.ok(Math.min(netto, imposta, contributiLavoratore, contributiDatore) > 0);
  }
  for (const paese of view.peerSeries) assert.deepEqual(paese.serie.map((r) => r.year), view.peerSeries[0].serie.map((r) => r.year), paese.geo);
  const italia = view.peerSeries.find((p) => p.geo === "ITA");
  for (const r of italia.serie) assert.equal(r.taxWedge, view.history.find((h) => h.year === r.year).taxWedge);
});

test("i prezzi annuali partono dal primo anno senza inventarne il tasso", () => {
  const raw = read("eurostat-hicp-annuale").observations;
  const { anni, cento } = getInflationHistory();
  assert.equal(anni.length, raw.length);
  assert.equal(anni[0].tasso, null, "il primo anno non ha un tasso");
  for (const [i, anno] of anni.entries()) assert.equal(anno.tasso, i === 0 ? null : raw[i].annualAverageRateTenths / 10, String(anno.anno));
  for (const riga of cento) {
    const allora = raw.find((r) => r.year === riga.anno).indexTenths;
    assert.ok(Math.abs(riga.euro - (100 * raw.at(-1).indexTenths) / allora) < 1e-9, String(riga.anno));
    assert.ok(riga.anno < raw.at(-1).year, "l'ultimo anno vale sempre 100 e non dice nulla");
  }
});

test("i permessi conservano le quattro tavole e le celle non osservate restano vuote", () => {
  const { tables } = read("istat-permessi-costruire-2015-2025.data");
  const view = getEdiliziaView();
  assert.deepEqual(view.anni, tables.a1.years.map((r) => r.year));
  assert.deepEqual(view.abitazioni, tables.a1.years.map((r) => r.abitazioni.numero.value));
  assert.deepEqual(view.volumi.map((v) => v.valori.at(-1)), [
    tables.a1.years.at(-1).fabbricati.volume.value, tables.a2.years.at(-1).totaleAmpliamenti.volume.value,
    tables.a3.years.at(-1).sectors.totale.volume.value, tables.a4.years.at(-1).sectors.totale.volume.value,
  ]);
  for (const settore of view.settori) assert.deepEqual(settore.fabbricati, tables.a3.years.map((r) => r.sectors[settore.id].fabbricati.value), settore.id);
  // The four sectors make the published total: a sector read twice or dropped breaks the sum.
  for (const [i, anno] of tables.a3.years.entries()) assert.equal(view.settori.reduce((s, x) => s + x.fabbricati[i], 0), anno.sectors.totale.fabbricati.value, String(anno.year));
  const vuota = getEdiliziaView((cella, percorso) => (percorso === "a1/2016/abitazioni" ? { value: null, status: "missing" } : cella));
  assert.equal(vuota.abitazioni[1], null);
  assert.equal(vuota.superficieMedia[1], null, "una media su un dato assente deve restare assente");
});

test("la povertà regionale tiene i valori non diffusi distinti da zero", () => {
  const raw = read("istat-poverta-regioni-2014-2024.data");
  const { regioni } = buildPovertaPageView();
  assert.equal(regioni.righe.length, 20);
  assert.equal(new Set(regioni.righe.map((r) => r.istat)).size, 20);
  for (const riga of regioni.righe) {
    for (const [i, year] of regioni.anni.entries()) {
      const atteso = raw.observations.find((o) => o.measure === "households" && o.territory === riga.code && o.year === year);
      assert.equal(riga.valori[i], atteso ? atteso.valueHundredths / 100 : null, `${riga.label} ${year}`);
      assert.notEqual(riga.valori[i], 0);
    }
  }
  assert.ok(regioni.righe.find((r) => r.code === "ITC2").valori.includes(null));
  assert.deepEqual(regioni.righe.map((r) => r.code), raw.territories.filter((t) => t.kind === "region").map((t) => t.code), "ordine geografico della fonte");
});

test("le soglie regionali mostrano solo celle pubblicate per lo stesso profilo", () => {
  const raw = read("istat-poverta-soglia-assoluta-2005-2024.data");
  const { absoluteThreshold } = buildPovertaPageView();
  assert.equal(absoluteThreshold.profili.length, 2);
  for (const profilo of absoluteThreshold.profili) {
    assert.equal(profilo.righe.length, 20);
    for (const riga of profilo.righe) {
      for (const [i, comune] of absoluteThreshold.comuni.entries()) {
        const cella = raw.observations.find((o) => o.year === absoluteThreshold.year && o.territory === riga.code && o.householdTypology === profilo.code && o.municipalitySize === comune.code);
        assert.equal(riga.valori[i], cella?.valueHundredths ?? null, `${profilo.code} ${riga.code} ${comune.code}`);
      }
    }
  }
});
