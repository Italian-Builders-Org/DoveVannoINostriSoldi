import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const { buildInputFromParams, SCENARIO_PRESETS, BASI_COSTO_ABOLIZIONE, curvaSaldo } = await import(
  "../src/lib/simulatori/superbollo-scenarios.ts"
);
const { simulaSuperbollo, costoStaticoDaQuota } = await import("../src/lib/simulatori/superbollo-engine.ts");

// I cursori della pagina si muovono solo tra valoreMin e valoreMax dello snapshot. Lo snapshot
// generato non è versionato (vive in dvns_snapshots), quindi la CI legge una copia versionata
// dei soli parametri; il test sotto la confronta con lo snapshot quando questo esiste in locale.
const FIXTURE_URL = new URL("./fixtures/simulatori-superbollo/parametri.json", import.meta.url);
const SNAPSHOT_URL = new URL("../src/data/generated/simulatori-superbollo.json", import.meta.url);
const parametri = JSON.parse(readFileSync(FIXTURE_URL, "utf8")).parametri;

test("la fixture dei parametri coincide con lo snapshot locale", { skip: !existsSync(SNAPSHOT_URL) && "snapshot locale assente" }, () => {
  const snapshot = JSON.parse(readFileSync(SNAPSHOT_URL, "utf8"));
  assert.deepEqual(parametri, snapshot.parametri, "rigenera tests/fixtures/simulatori-superbollo/parametri.json");
});
const byKey = new Map(parametri.map((p) => [p.chiave, p]));

// Stesso elenco dei cursori mostrati per ogni scenario in SuperbolloClient.
const CONTROLLI = {
  sconto_185_200: ["elasticita", "quota_iva_aggiuntiva", "auto_estero_recuperate", "kw_auto_tipo_banda", "prezzo_banda_185_200", "orizzonte_anni"],
  abolizione: ["elasticita", "quota_iva_aggiuntiva", "auto_estero_recuperate", "kw_auto_tipo", "prezzo_tassate_proxy", "orizzonte_anni"],
  abolizione_recupero_estero: ["auto_estero_esempio", "kw_esempio_estero", "prezzo_esempio_estero", "orizzonte_anni"],
};

function livelli(chiave) {
  const p = byKey.get(chiave);
  assert.ok(p, `parametro ${chiave} assente dallo snapshot`);
  assert.ok(Number.isFinite(p.valoreMin) && Number.isFinite(p.valoreMax), `${chiave} senza intervallo`);
  return [...new Set([p.valoreMin, p.valoreDefault, p.valoreMax])];
}

function* combinazioni(chiavi) {
  if (chiavi.length === 0) {
    yield {};
    return;
  }
  const [prima, ...resto] = chiavi;
  for (const v of livelli(prima)) for (const altre of combinazioni(resto)) yield { [prima]: v, ...altre };
}

function simula(preset, base, valori) {
  return simulaSuperbollo(buildInputFromParams(parametri, { ...preset, override: valori }, base));
}

function controllaInvarianti(out, contesto) {
  const numeri = [
    out.costoStatoMln,
    out.autoAggiuntiveAnno,
    out.autoDaElasticita,
    out.autoDaEstero,
    out.saldoStatoMln,
    out.saldoPubblicoMln,
    ...Object.values(out.gettitoIndottoMln),
    ...Object.values(out.valorePerAuto).flatMap((v) => Object.values(v)),
  ];
  for (const n of numeri) assert.ok(Number.isFinite(n), `valore non finito ${n} in ${contesto}`);
  assert.ok(out.costoStatoMln >= 0, `costo negativo in ${contesto}`);
  assert.ok(out.autoAggiuntiveAnno >= 0, `auto in più negative in ${contesto}`);
  for (const [ente, v] of Object.entries(out.gettitoIndottoMln)) assert.ok(v >= 0, `entrate ${ente} negative in ${contesto}`);
  // Regioni e Province possono solo aggiungere entrate a quelle dello Stato.
  assert.ok(out.saldoPubblicoMln >= out.saldoStatoMln - 1e-9, `saldo pubblico sotto quello dello Stato in ${contesto}`);
  for (const [canale, p] of Object.entries(out.pareggio)) {
    for (const [chi, auto] of Object.entries(p)) {
      if (auto === null) continue;
      assert.ok(Number.isFinite(auto) && auto >= 0, `pareggio ${canale}/${chi} non valido (${auto}) in ${contesto}`);
    }
    if (p.stato !== null && p.pubblico !== null) {
      assert.ok(p.pubblico <= p.stato + 1e-9, `con Regioni e Province servono più auto che per il solo Stato in ${contesto}`);
    }
  }
}

for (const preset of SCENARIO_PRESETS) {
  test(`${preset.id}: invarianti su tutte le combinazioni estreme dei cursori`, () => {
    let casi = 0;
    for (const base of BASI_COSTO_ABOLIZIONE.map((b) => b.id)) {
      for (const valori of combinazioni(CONTROLLI[preset.id])) {
        controllaInvarianti(simula(preset, base, valori), `${preset.id}/${base}/${JSON.stringify(valori)}`);
        casi++;
      }
    }
    assert.ok(casi > 0);
  });

  test(`${preset.id}: il saldo non peggiora quando le ipotesi favorevoli crescono`, () => {
    const favorevoli = CONTROLLI[preset.id].filter((k) =>
      ["elasticita", "quota_iva_aggiuntiva", "auto_estero_recuperate", "auto_estero_esempio"].includes(k),
    );
    for (const chiave of favorevoli) {
      const p = byKey.get(chiave);
      for (const valori of combinazioni(CONTROLLI[preset.id].filter((k) => k !== chiave))) {
        const basso = simula(preset, "previsione_2027", { ...valori, [chiave]: p.valoreMin });
        const alto = simula(preset, "previsione_2027", { ...valori, [chiave]: p.valoreMax });
        assert.ok(alto.saldoStatoMln >= basso.saldoStatoMln - 1e-9, `${chiave} più alto peggiora il saldo: ${JSON.stringify(valori)}`);
        assert.ok(alto.saldoPubblicoMln >= basso.saldoPubblicoMln - 1e-9);
      }
    }
  });

  test(`${preset.id}: la curva del saldo ha punti finiti per ogni cursore`, () => {
    const valori = Object.fromEntries(CONTROLLI[preset.id].map((k) => [k, byKey.get(k).valoreDefault]));
    for (const chiave of CONTROLLI[preset.id]) {
      const punti = curvaSaldo(parametri, preset, valori, "previsione_2027", chiave);
      assert.ok(punti.length >= 2, `curva vuota per ${chiave}`);
      for (const pt of punti) {
        assert.ok([pt.x, pt.saldoStatoMln, pt.saldoPubblicoMln].every(Number.isFinite), `punto non finito per ${chiave}`);
      }
    }
  });
}

test("un costo nullo o negativo non chiede auto in più per il pareggio", () => {
  const preset = SCENARIO_PRESETS.find((p) => p.id === "abolizione");
  const input = buildInputFromParams(parametri, preset);
  const out = simulaSuperbollo({ ...input, costoStaticoMlnPerAnno: input.costoStaticoMlnPerAnno.map(() => -10) });
  for (const p of Object.values(out.pareggio)) {
    assert.equal(p.stato, 0);
    assert.equal(p.pubblico, 0);
  }
});

test("il motore rifiuta input non finiti o fuori dominio invece di produrre NaN", () => {
  const preset = SCENARIO_PRESETS.find((p) => p.id === "abolizione");
  const input = buildInputFromParams(parametri, preset);
  for (const guasto of [
    { kw: Number.NaN },
    { prezzoIvato: Number.POSITIVE_INFINITY },
    { elasticita: -0.5 },
    { autoEsteroRecuperate: -1 },
    { orizzonteAnni: 0 },
    { orizzonteAnni: 2.5 },
    { costoStaticoMlnPerAnno: [Number.NaN, 0, 0] },
    { immatricolazioniBase: -100 },
  ]) {
    assert.throws(() => simulaSuperbollo({ ...input, ...guasto }), RangeError, JSON.stringify(guasto));
  }
});

test("la ricostruzione del costo rifiuta un dovuto nullo invece di restituire Infinity", () => {
  assert.throws(
    () => costoStaticoDaQuota({ dovuto2025Mln: 0, persoMln: 10, previsione2027Mln: 310, incrementoBase: 0.05 }),
    RangeError,
  );
});
