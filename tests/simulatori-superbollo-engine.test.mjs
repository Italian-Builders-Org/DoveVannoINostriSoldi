import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  superbolloAuto,
  fattoreEta,
  costoStaticoDaQuota,
  simulaSuperbollo,
  ivaDaPrezzoIvato,
  REGOLA_SCONTO_200,
  REGOLA_ABOLIZIONE,
  REGOLA_ATTUALE,
  valorePerAuto,
  ipt,
  bolloRegionale,
} = await import("../src/lib/simulatori/superbollo-engine.ts");

test("superbollo per kW e fasce di eta", () => {
  assert.equal(superbolloAuto({ kw: 250, annoCostruzione: 2027, annoPagamento: 2027 }), 1300);
  assert.equal(
    superbolloAuto({ kw: 192, annoCostruzione: 2025, annoPagamento: 2027 }),
    140,
  );
  assert.equal(
    superbolloAuto({
      kw: 192,
      annoCostruzione: 2025,
      annoPagamento: 2027,
      regola: REGOLA_SCONTO_200,
    }),
    0,
  );
  assert.equal(fattoreEta(2012, 2006), 0.6);
  assert.equal(fattoreEta(2027, 2006), 0);
});

test("ricostruzione costo emendamento Sole", () => {
  const c = costoStaticoDaQuota({
    dovuto2025Mln: 381.5,
    persoMln: 75.4,
    previsione2027Mln: 310,
    incrementoBase: 0.05,
  });
  assert.ok(Math.abs(c.quota * 100 - 19.76) < 0.02);
  assert.ok(Math.abs(c.senzaIncremento - 61.2) < 0.2);
  assert.ok(Math.abs(c.conIncremento - 64.3) < 0.2);
});

test("IVA da prezzo ivato (911)", () => {
  const iva = ivaDaPrezzoIvato(180_000);
  assert.ok(Math.abs(iva - 32_459) < 2);
});

test("simulazione sconto: costo statico positivo, saldo negativo senza elasticita forte", () => {
  const out = simulaSuperbollo({
    regolaMisura: REGOLA_SCONTO_200,
    misuraPermanente: false,
    anniMisura: [0],
    orizzonteAnni: 3,
    annoInizio: 2027,
    costoStaticoMlnPerAnno: [64.3, 0, 0],
    mancatiAccertamentiMln: 5.1,
    kw: 192.5,
    prezzoIvato: 51_511,
    immatricolazioniBase: 5314,
    elasticita: 0,
    periodoDetenzioneAnni: 5,
    autoEsteroRecuperate: 0,
    quotaIvaAggiuntiva: 0,
  });
  assert.ok(Math.abs(out.costoStatoMln - 69.4) < 0.01);
  assert.equal(out.autoAggiuntiveAnno, 0);
  assert.ok(out.saldoStatoMln < 0);
  assert.ok(out.saldoPubblicoMln < 0);
});

test("abolizione: pareggio richiede migliaia di auto", () => {
  const out = simulaSuperbollo({
    regolaMisura: REGOLA_ABOLIZIONE,
    misuraPermanente: true,
    anniMisura: [0, 1, 2],
    orizzonteAnni: 3,
    annoInizio: 2027,
    costoStaticoMlnPerAnno: [310, 310, 310],
    mancatiAccertamentiMln: 0,
    kw: 250,
    prezzoIvato: 64_990,
    immatricolazioniBase: 25_070,
    elasticita: 1,
    periodoDetenzioneAnni: 5,
    autoEsteroRecuperate: 0,
    quotaIvaAggiuntiva: 0,
  });
  assert.ok(out.pareggio.italia.pubblico !== null);
  assert.ok(out.pareggio.italia.pubblico > 5000);
  assert.equal(REGOLA_ATTUALE.sogliaKw, 185);
});

const ABOLIZIONE = {
  regolaMisura: REGOLA_ABOLIZIONE,
    misuraPermanente: true,
  anniMisura: [0, 1, 2],
  orizzonteAnni: 3,
  annoInizio: 2027,
  costoStaticoMlnPerAnno: [310, 310, 310],
  mancatiAccertamentiMln: 0,
  kw: 250,
  prezzoIvato: 64_990,
  immatricolazioniBase: 25_070,
  elasticita: 1,
  periodoDetenzioneAnni: 5,
  autoEsteroRecuperate: 0,
  quotaIvaAggiuntiva: 0,
};

// Bug of the first draft: every extra car counted the full VAT on its price, as if the purchase
// would not have happened otherwise. A buyer who switches car, or registers in Italy a car bought
// abroad, owes Italian VAT anyway (DL 331/1993 art. 38 c. 3 lett. e; DPR 633/1972 art. 7-sexies).
test("abolizione: senza IVA aggiuntiva lo Stato non rientra mai", () => {
  const out = simulaSuperbollo(ABOLIZIONE);
  assert.equal(out.pareggio.italia.stato, null);
  assert.equal(out.pareggio.estero.stato, null);
  assert.ok(out.saldoStatoMln <= -930 + 1e-9);
});

test("canale estero: l'IVA non si conta nemmeno con quota IVA al 100%", () => {
  const conIva = { ...ABOLIZIONE, quotaIvaAggiuntiva: 1 };
  const estero = valorePerAuto(conIva, 0, "estero");
  const italia = valorePerAuto(conIva, 0, "italia");
  assert.equal(estero.stato, 0);
  assert.ok(Math.abs(italia.stato - ivaDaPrezzoIvato(64_990)) < 1e-6);
});

test("gettito diviso per ente: IPT alle Province, bollo alle Regioni, superbollo allo Stato", () => {
  const v = valorePerAuto({ ...ABOLIZIONE, regolaMisura: REGOLA_ATTUALE }, 0, "italia");
  assert.ok(Math.abs(v.province - ipt(250)) < 1e-9);
  assert.ok(Math.abs(v.regioni - 3 * bolloRegionale(250)) < 1e-9);
  assert.equal(v.stato, 3 * 1300);
  assert.ok(Math.abs(ipt(250) - 3.51 * 250 * 1.3) < 1e-9);
});

test("sconto 185-200 kW: poche auto in più, pareggio lontano", () => {
  const out = simulaSuperbollo({
    regolaMisura: REGOLA_SCONTO_200,
    misuraPermanente: false,
    anniMisura: [0],
    orizzonteAnni: 3,
    annoInizio: 2027,
    costoStaticoMlnPerAnno: [64.3, 0, 0],
    mancatiAccertamentiMln: 5.1,
    kw: 192.5,
    prezzoIvato: 51_511,
    immatricolazioniBase: 5315,
    elasticita: 1,
    periodoDetenzioneAnni: 5,
    autoEsteroRecuperate: 0,
    quotaIvaAggiuntiva: 0,
  });
  // A 192,5 kW lo sconto vale 7,5 kW x 20 = 150 euro, solo per il 2027: lo 0,3% del prezzo.
  // Bug della prima correzione: il risparmio era contato per tutti i 5 anni di possesso (750 euro).
  assert.ok(Math.abs(out.autoDaElasticita - (5315 * 150) / 51_511) < 1e-6);
  assert.ok(out.pareggio.italia.pubblico > 20_000);
  assert.ok(out.pareggio.italia.stato > 200_000);
  assert.ok(out.saldoStatoMln < -69);
});
test("abolizione permanente: il risparmio dell'acquirente copre tutti gli anni di possesso, anche oltre l'orizzonte", () => {
  const out = simulaSuperbollo(ABOLIZIONE);
  // 250 kW: 65 kW x 20 = 1.300 euro l'anno, 5 anni = 6.500 euro su 64.990.
  assert.ok(Math.abs(out.autoDaElasticita - (25_070 * 6500) / 64_990) < 1e-6);
  const temporanea = simulaSuperbollo({ ...ABOLIZIONE, misuraPermanente: false });
  assert.ok(Math.abs(temporanea.autoDaElasticita - (25_070 * 3900) / 64_990) < 1e-6);
});
