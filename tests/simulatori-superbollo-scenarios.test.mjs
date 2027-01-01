import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { buildInputFromParams, SCENARIO_PRESETS, verificaLeggeSuperbollo, curvaSaldo } = await import(
  "../src/lib/simulatori/superbollo-scenarios.ts"
);

// Valori di default dello snapshot simulatori-superbollo-2026-12-14.
const DEFAULTS = {
  soglia_kw: 185,
  soglia_kw_emendamento_2027: 200,
  euro_per_kw: 20,
  fattore_anni_0_5: 1.0,
  fattore_anni_6_10: 0.6,
  fattore_anni_11_15: 0.3,
  fattore_anni_16_20: 0.15,
  fattore_anni_21_piu: 0.0,
  gettito_previsto_2027_mln: 310,
  gettito_dovuto_2025_mln: 381.5,
  gettito_versato_2025_mln: 283.9,
  gettito_accertato_2025_mln: 287.1,
  gettito_ruoli_2025_mln: 37.9,
  gettito_quattroruote_2025_mln: 326.2,
  veicoli_soggetti_2025: 385021,
  veicoli_banda_185_200: 81623,
  costo_emendamento_2027_mln: 64.3,
  mancati_accertamenti_mln: 5.1,
  incremento_base_2027: 0.05,
  iva_aliquota: 0.22,
  ipt_euro_per_kw: 3.51,
  ipt_fisso_fino_53kw: 150.81,
  ipt_maggiorazione: 0.3,
  bollo_euro_kw_fino_100: 2.58,
  bollo_euro_kw_oltre_100: 3.87,
  turnover_anni_130kw: 15.36,
  immatricolazioni_nuove_soggette: 25070,
  immatricolazioni_nuove_banda_185_200: 5315,
  prezzo_banda_185_200: 51511,
  prezzo_tassate_proxy: 64990,
  prezzo_alta_gamma_proxy: 107800,
  kw_auto_tipo_banda: 192.5,
  kw_auto_tipo: 250,
  elasticita: 1.0,
  periodo_detenzione_anni: 5,
  auto_estero_recuperate: 0,
  orizzonte_anni: 3,
  quota_iva_aggiuntiva: 0.0,
  kw_esempio_estero: 350,
  prezzo_esempio_estero: 180000,
  auto_estero_esempio: 1000,
};

const parametri = (override = {}) =>
  Object.entries({ ...DEFAULTS, ...override }).map(([chiave, valoreDefault]) => ({
    misuraId: "superbollo",
    chiave,
    etichetta: chiave,
    unita: null,
    valoreDefault,
    valoreMin: null,
    valoreMax: null,
    passo: null,
    natura: "ipotesi",
    fonteId: null,
    nota: null,
  }));

const preset = (id) => SCENARIO_PRESETS.find((p) => p.id === id);

test("abolizione con orizzonte 5: la misura vale in tutti e 5 gli anni", () => {
  const input = buildInputFromParams(parametri({ orizzonte_anni: 5 }), preset("abolizione"));
  assert.deepEqual(input.anniMisura, [0, 1, 2, 3, 4]);
  assert.equal(input.costoStaticoMlnPerAnno.length, 5);
});

test("sconto 185-200 con orizzonte 5: resta solo nel 2027", () => {
  const input = buildInputFromParams(parametri({ orizzonte_anni: 5 }), preset("sconto_185_200"));
  assert.deepEqual(input.anniMisura, [0]);
  assert.equal(input.misuraPermanente, false);
});

test("scenario estero: kW, prezzo e numero di auto vengono dai parametri, non da costanti", () => {
  const input = buildInputFromParams(
    parametri({ kw_esempio_estero: 400, prezzo_esempio_estero: 200_000, auto_estero_esempio: 2500, ipt_fisso_fino_53kw: 151 }),
    preset("abolizione_recupero_estero"),
  );
  assert.equal(input.kw, 400);
  assert.equal(input.prezzoIvato, 200_000);
  assert.equal(input.autoEsteroRecuperate, 2500);
  assert.equal(input.elasticita, 0);
  assert.equal(input.aliquote.iptFissoFino53Kw, 151);
});

test("quota IVA aggiuntiva e auto dall'estero dell'utente arrivano al motore", () => {
  const input = buildInputFromParams(
    parametri({ quota_iva_aggiuntiva: 0.25, auto_estero_recuperate: 300 }),
    preset("abolizione"),
    "incassato_2025",
  );
  assert.equal(input.quotaIvaAggiuntiva, 0.25);
  assert.equal(input.autoEsteroRecuperate, 300);
});

test("legge nel motore e nello snapshot coincidono; se divergono la pagina si ferma", () => {
  verificaLeggeSuperbollo(parametri());
  assert.throws(() => verificaLeggeSuperbollo(parametri({ euro_per_kw: 25 })), /euro_per_kw/);
  assert.throws(() => verificaLeggeSuperbollo(parametri({ fattore_anni_6_10: 0.5 })), /fattore_anni_6_10/);
});

test("cosaCambia: ogni scenario spiega oggi, con la misura, durata e costo", async () => {
  const { cosaCambia } = await import("../src/lib/simulatori/superbollo-scenarios.ts");
  for (const p of SCENARIO_PRESETS) {
    const righe = cosaCambia(p.id, parametri());
    assert.deepEqual(righe.map((r) => r.voce), ["Regola ordinaria", "Con questa misura", "Per quanto tempo", "Quanto costa allo Stato", "Effetti non economici"]);
    for (const r of righe) assert.ok(r.testo.length > 20, `${p.id}: ${r.voce} vuoto`);
  }
});

test("cosaCambia: i numeri seguono i parametri, non sono scritti a mano", async () => {
  const { cosaCambia } = await import("../src/lib/simulatori/superbollo-scenarios.ts");
  const testo = (id, o, base) => cosaCambia(id, parametri(o), base).map((r) => r.testo).join(" ");
  assert.match(testo("sconto_185_200"), /200 kW/);
  assert.match(testo("sconto_185_200"), /64,3 milioni/);
  assert.match(testo("sconto_185_200", { soglia_kw_emendamento_2027: 210 }), /210 kW/);
  assert.match(testo("abolizione", {}, "incassato_2025"), /283,9 milioni/);
  assert.match(testo("abolizione", {}, "incassato_2025_ruoli"), /321,8 milioni/);
  assert.match(testo("abolizione", { gettito_previsto_2027_mln: 300 }), /300 milioni/);
  assert.match(testo("abolizione_recupero_estero"), /1\.000 auto/);
});

test("abolizione: le tre basi di costo danno 310, 283,9 e 321,8 milioni l'anno", () => {
  const costo = (base) => buildInputFromParams(parametri(), preset("abolizione"), base).costoStaticoMlnPerAnno;
  assert.deepEqual(costo("previsione_2027"), [310, 310, 310]);
  assert.deepEqual(costo("incassato_2025"), [283.9, 283.9, 283.9]);
  assert.deepEqual(costo("incassato_2025_ruoli").map((v) => Math.round(v * 10) / 10), [321.8, 321.8, 321.8]);
  assert.deepEqual(costo(undefined), [310, 310, 310]);
});

test("ci sono tre scenari: sconto, abolizione, auto dall'estero", () => {
  assert.deepEqual(SCENARIO_PRESETS.map((p) => p.id), ["sconto_185_200", "abolizione", "abolizione_recupero_estero"]);
});


test("curvaSaldo: il saldo per ogni valore del parametro coincide con la simulazione diretta", async () => {
  const { simulaSuperbollo } = await import("../src/lib/simulatori/superbollo-engine.ts");
  const ps = parametri().map((p) => (p.chiave === "elasticita" ? { ...p, valoreMin: 0, valoreMax: 1.8 } : p));
  const curva = curvaSaldo(ps, preset("sconto_185_200"), {}, "previsione_2027", "elasticita", 7);
  assert.equal(curva.length, 7);
  assert.equal(curva[0].x, 0);
  assert.equal(curva.at(-1).x, 1.8);
  for (const punto of curva) {
    const diretto = simulaSuperbollo(
      buildInputFromParams(ps, { ...preset("sconto_185_200"), override: { elasticita: punto.x } }),
    );
    assert.equal(punto.saldoStatoMln, diretto.saldoStatoMln);
    assert.equal(punto.saldoPubblicoMln, diretto.saldoPubblicoMln);
  }
  // Più vendite indotte non possono peggiorare il saldo.
  for (let i = 1; i < curva.length; i++) assert.ok(curva[i].saldoStatoMln >= curva[i - 1].saldoStatoMln);
});

test("curvaSaldo: senza intervallo nel parametro non inventa una scala", () => {
  assert.deepEqual(curvaSaldo(parametri(), preset("sconto_185_200"), {}, "previsione_2027", "elasticita"), []);
});

const { contoAbolizione, ipotesiAbolizione } = await import("../src/lib/simulatori/superbollo-scenarios.ts");
const conIntervalli = () =>
  parametri().map((p) => ({
    ...p,
    ...({ elasticita: { valoreMin: 0, valoreMax: 1.8 }, quota_iva_aggiuntiva: { valoreMin: 0, valoreMax: 1 }, auto_estero_recuperate: { valoreMin: 0, valoreMax: 20000 } }[p.chiave] ?? {}),
  }));

test("conto dell'abolizione: senza effetti indiretti resta solo il costo, tutto dello Stato", () => {
  const { prudente } = ipotesiAbolizione(conIntervalli(), 16000);
  const conto = contoAbolizione(conIntervalli(), prudente);
  assert.deepEqual(conto, { anni: 3, statoMln: -930, regioniMln: 0, provinceMln: 0, totaleMln: -930 });
});

test("conto dell'abolizione: l'usato che resta in Italia porta bollo e IPT, niente allo Stato", () => {
  const p = conIntervalli();
  const nulla = { elasticita: 0, quotaIva: 0, autoEstero: 0, autoUsate: 0 };
  const conto = contoAbolizione(p, { ...nulla, autoUsate: 1000 });
  // 250 kW: bollo 838,50 euro per 3+2+1 anni; IPT 3,51 x 250 x 1,3 = 1.140,75 euro per 3 annate di auto.
  assert.equal(conto.statoMln, -930);
  assert.ok(Math.abs(conto.regioniMln - (1000 * 838.5 * 6) / 1e6) < 1e-9);
  assert.ok(Math.abs(conto.provinceMln - (1000 * 1140.75 * 3) / 1e6) < 1e-9);
  // Usato ed estero si sommano, non si sovrascrivono.
  const insieme = contoAbolizione(p, { ...nulla, autoUsate: 1000, autoEstero: 1000 });
  assert.ok(Math.abs(insieme.regioniMln - 2 * conto.regioniMln) < 1e-9);
});

test("conto dell'abolizione: le ipotesi vanno dalla meno alla più favorevole e restano negli intervalli", () => {
  const p = conIntervalli();
  const i = ipotesiAbolizione(p, 16000);
  assert.deepEqual(i.ottimista, { elasticita: 1.8, quotaIva: 1, autoEstero: 20000, autoUsate: 16000 });
  assert.deepEqual(i.intermedia, { elasticita: 0.9, quotaIva: 0.5, autoEstero: 10000, autoUsate: 8000 });
  const [a, b, c] = [i.prudente, i.intermedia, i.ottimista].map((x) => contoAbolizione(p, x).totaleMln);
  assert.ok(a < b && b < c, `${a} ${b} ${c}`);
  assert.ok(c < 0, "il titolo della sezione dice che il conto resta in perdita");
  assert.throws(() => ipotesiAbolizione(p, Number.NaN), RangeError);
  assert.throws(() => ipotesiAbolizione(parametri(), 16000), /intervallo/u);
});
