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
  });
  assert.ok(Math.abs(out.costoStaticoMln - 69.4) < 0.01);
  assert.equal(out.autoAggiuntiveAnno, 0);
  assert.ok(out.saldoNettoMln < 0);
});

test("abolizione: pareggio richiede migliaia di auto", () => {
  const out = simulaSuperbollo({
    regolaMisura: REGOLA_ABOLIZIONE,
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
  });
  assert.ok(out.pareggioAutoAnno !== null);
  assert.ok(out.pareggioAutoAnno > 5000);
  assert.equal(REGOLA_ATTUALE.sogliaKw, 185);
});