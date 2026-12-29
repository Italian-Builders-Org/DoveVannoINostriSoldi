import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import "./helpers/register-ts-alias.mjs";

const { parseSanita, perAbitante } = await import("../src/lib/sanita.ts");
const { nomeOspedale, parseSanitaServizi } = await import("../src/lib/sanita-servizi.ts");
const { getEurostatShaHealthPanel } = await import("../src/lib/eurostat-sha-health-snapshot.ts");
const { istatBesSaluteData } = await import("../src/lib/istat-bes-salute-snapshot.ts");
const { italyRegionGeometry } = await import("../src/data/generated/italy-regions.ts");
const leggi = (nome) => JSON.parse(readFileSync(new URL(`../src/data/generated/${nome}.json`, import.meta.url), "utf8"));
const originale = leggi("sanita");
const copia = () => structuredClone(originale);

test("the published snapshot keeps the figures printed in the State accounting report", () => {
  const d = parseSanita(copia());
  assert.equal(d.anni.at(-1), 2025);
  // Report n. 13, tables 1.1, 1.4 and 4.14.
  assert.equal((d.nazionale.spesa.at(-1) / 1e11).toFixed(1), "141.5");
  assert.equal(((100 * d.nazionale.spesa.at(-1)) / d.nazionale.pil.at(-1)).toFixed(2), "6.27");
  assert.equal((d.italia.risultato.at(-1) / 1e8).toFixed(0), "-3528");
  assert.equal((d.cittadini.totale.at(-1) / 1e11).toFixed(1), "49.2");
  const bolzano = d.regioni.find((r) => r.id === "ITH1");
  assert.equal(Math.round(perAbitante(bolzano.spesa.at(-1), bolzano.popolazione.at(-1))), 3316);
});

test("a changed amount, a missing territory or a missing year is refused", () => {
  const casi = [
    (d) => { d.regioni[3].spesa[9] += 1_000_000; },
    (d) => { d.regioni.pop(); },
    (d) => { d.anni[4] = 2030; },
    (d) => { d.componenti.personale[0] += 3e8; },
    (d) => { d.cittadini.voci.dentisti[9] += 1; },
    (d) => { d.regioni[0].popolazione[0] += 1; },
  ];
  for (const rompi of casi) { const d = copia(); rompi(d); assert.throws(() => parseSanita(d), /Sanità/); }
});

test("every territory has a shape on the map and an avoidable mortality value", () => {
  const province = leggi("trento-bolzano");
  const forme = new Set([...italyRegionGeometry.map((g) => g.code), "041", "042"]);
  assert.ok(province.trento.startsWith("M") && province.bolzano.startsWith("M"));
  const bes = (id) => (id === "ITH1" ? "ITD10" : id === "ITH2" ? "ITD20" : id.replace(/^ITH/u, "ITD").replace(/^ITI/u, "ITE"));
  for (const r of originale.regioni) {
    assert.ok(forme.has(r.mappa), r.nome);
    assert.ok(istatBesSaluteData.observations.some((o) => o.indicator === "01SAL020" && o.sex === "T" && o.year === 2022 && o.territory === bes(r.id) && o.valueTenths > 0), r.nome);
  }
});

test("the payers shown in the bar add up to the total health expenditure", () => {
  const righe = Object.fromEntries(getEurostatShaHealthPanel(2025).rows.map((r) => [r.scheme, r.amountCents]));
  assert.ok(Math.abs(righe.HF1 + righe.HF2 + righe.HF3 - righe.TOT_HF) <= 2e8);
});

test("the beds quoted on the page match the ministry rows", () => {
  const rows = [0, 1].flatMap((n) => gunzipSync(readFileSync(new URL(`../src/data/generated/integrated/rows/salute-posti-letto-2023.part-0000${n}.jsonl.gz`, import.meta.url)))
    .toString("utf8").trim().split("\n").map((line) => JSON.parse(line).cells));
  const somma = (campo) => rows.reduce((t, r) => t + Number(r[campo]), 0);
  assert.equal(somma("Totale posti letto"), 212_768);
  const diurni = somma("Posti letto Day Hospital") + somma("Posti letto Day Surgery");
  const pagina = readFileSync(new URL("../src/app/spese/sanita/page.tsx", import.meta.url), "utf8");
  assert.ok(pagina.includes(`${new Intl.NumberFormat("it-IT").format(diurni)} posti di day hospital`));
});

test("hospital outcomes and addiction services keep the figures of their sources", () => {
  const d = parseSanitaServizi(leggi("sanita-servizi"));
  const femore = d.indicatori.find((i) => i.id === "femore");
  assert.deepEqual([femore.casi, femore.italia.at(-1), femore.regioni.ITG2.at(-1)], [79_636, 64.47, 31.79]);
  assert.deepEqual([d.dipendenze.totale.at(-1), d.dipendenze.sostanze.COCAINA.at(-1)], [131_328, 37_083]);
  // The source writes 666 for a rate it did not compute.
  assert.ok(!JSON.stringify(d.ospedali).includes("666.0") && d.ospedali.every((o) => o.v.every((v) => !v || v[1] <= 100)));
  assert.deepEqual(new Set(Object.keys(d.dipendenze.regioni)), new Set(originale.regioni.map((r) => r.id)));
});

test("a wrong rate, a missing territory or people that do not add up are refused", () => {
  const casi = [
    (d) => { d.ospedali[0].v = [[80, 666], 0, 0, 0, 0]; },
    (d) => { delete d.indicatori[0].regioni.ITC1; },
    (d) => { d.dipendenze.sostanze.COCAINA[5] += 1; },
    (d) => { d.ospedali.push(d.ospedali[0]); },
  ];
  for (const rompi of casi) { const d = leggi("sanita-servizi"); rompi(d); assert.throws(() => parseSanitaServizi(d), /Servizi sanitari/); }
});

test("hospital names are respelled without changing any other letter", () => {
  const attesi = {
    "Presidio Ospedaliero Citta' Di Sesto San Giovanni": "Presidio Ospedaliero Città di Sesto San Giovanni", "Fondazione Irccs Ca' Granda - Ospedale Maggi": "Fondazione IRCCS Ca' Granda - Ospedale Maggi",
    "Ospedale Ostetrico Ginecologico Sant'anna": "Ospedale Ostetrico Ginecologico Sant'Anna", "Presidio Ospedliero Riunito Sede Di Cirie'": "Presidio Ospedliero Riunito Sede di Ciriè",
  };
  for (const [fonte, nome] of Object.entries(attesi)) assert.equal(nomeOspedale(fonte), nome);
  const lettere = (s) => s.normalize("NFD").replace(/[^a-z]/giu, "").toLowerCase();
  for (const o of leggi("sanita-servizi").ospedali) assert.equal(lettere(nomeOspedale(o.nome)), lettere(o.nome));
});
