import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const anni = await import("../src/lib/dvns-appalti/anni.ts");
const modello = await import("../src/lib/dvns-appalti/modello.ts");
const ricerca = await import("../src/lib/dvns-appalti/ricerca.ts");
const sql = await import("../src/lib/dvns-appalti/query.ts");
const sel = await import("../src/lib/dvns-appalti/selettori.ts");
const testo = await import("../src/lib/dvns-appalti/testo.ts");
const forum = await import("../src/lib/dvns-appalti/forum.ts");
const { createAppaltiStore, AppaltiNonDisponibili } = await import("../src/lib/dvns-appalti/lettore.ts");

// Cifre inventate: servono solo a far tornare i conti.
const kpi = {
  cigs_total: 1000, cigs_ipa: 900, cigs_non_ipa: 100, cigs_awarded: 800, cigs_unawarded: 200, awards_total: 800,
  winner_links_total: 820, suppliers_total: 300, authorities_total: 50, authorities_ipa: 45,
  lot_raw_sum: 5000, lot_clean_sum: 4000, award_raw_sum: 6000, award_clean_sum: 4000, award_clean_no_aq_sum: 3500,
  aq_cigs_count: 10, aq_award_clean_sum: 500, derived_aq_cigs_count: 200, derived_aq_award_clean_sum: 2000,
  direct_cigs_count: 500, direct_award_clean_sum: 400, pnrr_cigs_count: 5, pnrr_award_clean_sum: 50, rti_cigs_count: 20,
  hard_anomaly_count: 4, hard_anomaly_raw_sum: 2000, soft_warning_count: 6,
};
const riga = (dimension, key, cigs, valore, extra = {}) => ({
  dimension, key, label: key, cigs_count: cigs, awarded_cigs_count: cigs, lot_clean: "0.00", award_raw: String(valore),
  award_clean: String(valore), award_clean_no_aq: String(valore), direct_cigs_count: 0, direct_award_clean: "0", anomaly_count: 0, ...extra,
});
const ricevuta = {
  schemaVersion: 1, dataset: "dvns-appalti-2025", generatedAt: "2026-02-01T10:00:00Z",
  cutoff: { anac_cig_2025: "2025-12-31 (12 monthly ZIP snapshots)", anac_aggiudicazioni: "2026-01-15", anac_aggiudicatari: "2026-01-23" },
  licences: { "ANAC BDNCP": "CC BY-SA 4.0", ISTAT: "CC BY 4.0" },
  privacy: { containsPersonalTaxIds: false },
  repeatedDirectSignalsTotalPairs: 12,
  files: { "contracts.jsonl.gz": { rows: 1000, sha256: "a".repeat(64), bytes: 10 } },
};
const grezzo = (over = {}) => ({
  kpi: [
    { kpi_key: "national_kpis", payload: kpi },
    { kpi_key: "reconciliation", payload: { anac_2025_cigs_primary: 1250, dvns_pilot_2025_cigs: 1000, cigs_coverage_pct: 80, cigs_gap_non_ipa_unawarded: 250 } },
    { kpi_key: "top_anomaly_examples", payload: [] },
  ],
  voci: [
    riga("sector", "SERVIZI", 600, 3000, { award_clean_no_aq: "2500" }), riga("sector", "NON_DISPONIBILE", 400, 1000),
    riga("procedure_class", "affidamento_diretto", 500, 400), riga("procedure_class", "adesione_aq", 200, 2000, { award_clean_no_aq: "1500" }),
    riga("procedure_class", "non_disponibile", 300, 1600),
    riga("cpv_division", "33", 1000, 4000, { award_clean_no_aq: "3500" }),
    riga("region", "Lazio", 1000, 4000, { award_clean_no_aq: "3500" }),
    riga("month", "2025-02", 100, 100), riga("month", "2025-01", 200, 300),
  ],
  anomalie: [{ flag: "award_lot_ratio_gt_10x", is_hard_exclusion: true, contracts_count: 4, raw_award_sum: "2000.00" }],
  ricevuta,
  ...over,
});
const contratto = (over = {}) => ({
  cig: "B000000001", published_at: "2025-03-10", pub_month: 3, object_text: "FORNITURA DI ARREDI SCOLASTICI", cpv_code: "39160000-1",
  cpv_division: "39", sector: "FORNITURE", procedure_raw: "AFFIDAMENTO DIRETTO", procedure_class: "affidamento_diretto",
  realization_raw: "CONTRATTO D'APPALTO", is_accordo_quadro: false, is_derived_from_aq: false, is_pnrr: false, state: "ATTIVO",
  authority_id: "ipa:c_x001", codice_ipa: "c_x001", region: "Lazio", lot_amount_raw: "120000.00", lot_amount_clean: "120000.00",
  has_award: true, award_id: "1", awarded_at: "2025-03-05", award_count: 1, award_amount_raw: "120000.00", award_amount_clean: "120000.00",
  attribution: "single-operator", winner_count: 1, is_rti_or_group: false, primary_supplier_ref: "op-00000001",
  is_amount_clean: true, amount_anomaly_flag: null, amount_anomaly_reason: null,
  authority_name: "Comune di Prova", supplier_name: "ARREDI ESEMPIO S.R.L.", cpv_label: "ARREDI SCOLASTICI", ...over,
});

test("anni: un anno sconosciuto torna al 2025 e un anno nuovo ha indirizzi propri", () => {
  const due = [...anni.EDIZIONI, { ...anni.EDIZIONI[0], anno: 2024, schema: "dvns_appalti_2024" }];
  assert.equal(anni.leggiAnno(undefined), 2025);
  assert.equal(anni.leggiAnno("1999"), 2025);
  assert.equal(anni.leggiAnno(["2024", "2025"], due), 2025);
  assert.equal(anni.leggiAnno("2024", due), 2024);
  assert.deepEqual(anni.anniDisponibili(due), [2025, 2024]);
  assert.equal(anni.percorso(2025), "/appalti");
  assert.equal(anni.percorso(2024, "metodo"), "/appalti/anni/2024/metodo");
  assert.equal(anni.percorsoContratto("B000000001", 2024), "/appalti/contratti/B000000001?anno=2024");
  assert.throws(() => anni.edizione(2024, [{ ...due[1], schema: "x; drop table y" }]));
});

test("enti e imprese portano alle pagine che esistono già", () => {
  assert.equal(anni.percorsoEnte({ id: "ipa:c_f205", ipa: "c_f205" }), "/enti/c_f205/appalti");
  assert.equal(anni.percorsoEnte({ id: "authority-00000001", ipa: null }), "/appalti/cerca?ente=authority-00000001");
  assert.equal(anni.percorsoImpresa("op-00000001"), "/appalti/operatori/op-00000001");
  assert.equal(anni.percorsoImpresa("op-000001"), null);
});

test("quadro: legge le cifre e dichiara soldi, periodo e provenienza", () => {
  const q = modello.leggiQuadro(grezzo(), 2025);
  assert.equal(q.kpi.valore, 4000);
  assert.deepEqual(q.voci.month.map((v) => v.chiave), ["2025-01", "2025-02"]);
  assert.equal(q.soldi.natura, "aggiudicazione dichiarata");
  assert.equal(q.periodo.anno, 2025);
  assert.equal(q.provenance.aggiudicazioniAl, "2026-01-15");
  assert.equal(q.provenance.vincitoriAl, "2026-01-23");
  assert.equal(q.provenance.cigAl, "2025-12-31");
  assert.equal(q.coppieRipetute, 12);
});

test("quadro: dati incoerenti, licenza diversa o ricevuta di un altro anno fermano la lettura", () => {
  const con = (k) => grezzo({ kpi: [{ kpi_key: "national_kpis", payload: { ...kpi, ...k } }] });
  assert.throws(() => modello.leggiQuadro(grezzo({ kpi: [] }), 2025));
  assert.throws(() => modello.leggiQuadro(con({ cigs_unawarded: 1 }), 2025));
  assert.throws(() => modello.leggiQuadro(con({ award_clean_sum: -5 }), 2025));
  assert.throws(() => modello.leggiQuadro(con({ award_clean_sum: "abc" }), 2025));
  assert.throws(() => modello.leggiQuadro(grezzo({ voci: grezzo().voci.slice(1) }), 2025));
  assert.throws(() => modello.leggiQuadro(grezzo({ voci: [...grezzo().voci, grezzo().voci[0]] }), 2025));
  assert.throws(() => modello.leggiQuadro(grezzo({ ricevuta: { ...ricevuta, licences: { "ANAC BDNCP": "tutti i diritti riservati" } } }), 2025));
  assert.throws(() => modello.leggiQuadro(grezzo({ ricevuta: { ...ricevuta, privacy: { containsPersonalTaxIds: true } } }), 2025));
  assert.throws(() => modello.leggiQuadro(grezzo({ ricevuta: null }), 2025));
  assert.throws(() => modello.leggiQuadro(grezzo(), 2024));
});

test("quadro: le parti facoltative mancanti restano assenti, non zero", () => {
  const q = modello.leggiQuadro(grezzo({ kpi: [grezzo().kpi[0]], anomalie: [], ricevuta: { ...ricevuta, repeatedDirectSignalsTotalPairs: undefined } }), 2025);
  assert.equal(q.copertura, null);
  assert.equal(q.coppieRipetute, null);
  assert.equal(q.provenance.offertaUnicaAl, null);
  assert.deepEqual(q.esempi, []);
});

test("contratto: zero e importo mancante restano distinti", () => {
  assert.equal(modello.leggiContratto(contratto({ award_amount_clean: "0.00", award_amount_raw: "0.00" })).importo, 0);
  assert.equal(modello.leggiContratto(contratto({ award_amount_clean: null })).importo, null);
  assert.equal(modello.leggiContratto(contratto({ published_at: new Date("2025-03-10T00:00:00Z") })).pubblicato, "2025-03-10");
  assert.equal(modello.leggiContratto({ cig: "" }), null);
});

test("ricerca: i parametri non validi si ignorano e la pagina ha un tetto", () => {
  const f = ricerca.leggiFiltri({ q: "  mensa   scolastica ", tipo: "boh", settore: "navi", cpv: "3x", min: "-4", max: "abc", pagina: "9999", anomalia: "'; drop", ente: "x' or 1=1", regione: ["Lazio", "Umbria"] });
  assert.equal(f.q, "mensa scolastica");
  assert.equal(f.tipo, "contratti");
  for (const k of ["settore", "cpv", "min", "max", "anomalia", "ente", "regione"]) assert.equal(f[k], null, k);
  assert.equal(f.pagina, ricerca.PAGINE_MAX);
  assert.equal(ricerca.leggiFiltri({ q: "a".repeat(500) }).q.length, ricerca.Q_MAX);
});

test("ricerca: importi scritti all'italiana, estremi invertiti e indirizzo stabile", () => {
  const f = ricerca.leggiFiltri({ min: "1.500.000", max: "40.000", settore: "LAVORI", regione: "Valle d'Aosta" });
  assert.deepEqual([f.min, f.max], [40000, 1500000]);
  const href = ricerca.hrefRicerca(f);
  const again = ricerca.leggiFiltri(Object.fromEntries(new URL(href, "https://x.it").searchParams));
  assert.deepEqual(again, f);
  assert.equal(ricerca.hrefRicerca({}), "/appalti/cerca");
  assert.equal(ricerca.leggiFiltri({ q: "b000000001" }).cig, "B000000001");
  // Una parola di dieci lettere non è un CIG.
  assert.equal(ricerca.leggiFiltri({ q: "formazione" }).cig, null);
});

test("query: il testo dell'utente viaggia solo nei parametri e ogni lettura ha un limite", () => {
  const e = anni.edizione(2025);
  const cattivo = "x'); drop table contracts; --";
  const casi = [
    sql.queryContratti(e, ricerca.leggiFiltri({ q: cattivo, regione: "Lazio" })),
    sql.queryContratti(e, ricerca.leggiFiltri({ q: cattivo, ente: "ipa:c_x001" })),
    sql.queryContratti(e, ricerca.leggiFiltri({ settore: "LAVORI", procedura: "procedura_aperta", min: "1000" })),
    sql.queryContratti(e, ricerca.leggiFiltri({ anomalia: "esclusi" })),
    sql.queryContratti(e, ricerca.leggiFiltri({ q: "B000000001" })),
    sql.queryImprese(e, ricerca.leggiFiltri({ q: "50%_off", tipo: "imprese" })),
    sql.queryEnti(e, ricerca.leggiFiltri({ q: cattivo, tipo: "enti" })),
    sql.queryRipetuti(e, { regione: cattivo, pagina: 2 }),
  ];
  for (const { text, params } of casi) {
    assert.ok(!text.includes("drop table"), text);
    assert.match(text, /limit/i);
    const usati = new Set([...text.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
    assert.equal(usati.size, params.length, "ogni parametro è usato");
    for (const n of usati) assert.ok(n >= 1 && n <= params.length);
  }
  assert.ok(casi[5].params.includes("%50\\%\\_off%"), "i caratteri jolly sono neutralizzati");
});

test("query: ogni filtro usa l'indice giusto", () => {
  const e = anni.edizione(2025);
  const q = (p) => sql.queryContratti(e, ricerca.leggiFiltri(p)).text;
  assert.match(q({ q: "mensa" }), /to_tsvector\('italian', coalesce\(c\.object_text, ''\)\)/);
  assert.match(q({}), /award_amount_clean is not null/);
  assert.match(q({}), /award_amount_clean desc nulls last/);
  assert.match(q({ impresa: "op-00000001" }), /primary_supplier_ref is not null/);
  assert.match(q({ anomalia: "esclusi" }), /amount_anomaly_flag is not null/);
  assert.match(q({ anomalia: "esclusi" }), /award_amount_raw as v/);
});

test("risultati: la riga in più dice solo che c'è un'altra pagina", () => {
  const righe = Array.from({ length: ricerca.PER_PAGINA + 1 }, (_, i) => contratto({ cig: `B0000000${String(i).padStart(2, "0")}` }));
  const r = ricerca.pagina(righe, 1);
  assert.equal(r.righe.length, ricerca.PER_PAGINA);
  assert.equal(r.altre, true);
  assert.equal(ricerca.pagina(righe, ricerca.PAGINE_MAX).altre, false);
});

test("sintesi: quote calcolate dai totali e divisioni per zero evitate", () => {
  const s = sel.sintesi(modello.leggiQuadro(grezzo(), 2025));
  assert.equal(s.diretti.quotaContratti, 50);
  assert.equal(s.diretti.quotaValore, 10);
  assert.equal(s.adesioni.quotaValore, 50);
  assert.equal(s.anomali.quotaValore.toFixed(1), "33.3");
  assert.equal(s.senzaDettagli, 300);
  assert.equal(sel.quota(5, 0), null);
});

test("classifiche: fuori i casi da verificare e i grandi affidamenti in house", () => {
  const grande = modello.leggiContratto(contratto({ cig: "B737822CB8", cpv_division: "33", award_amount_clean: "900", award_amount_raw: "900", amount_anomaly_flag: "large_in_house_or_concession_gt_1b" }));
  const imprese = [{ ref: "op-00000001", valore: 950 }, { ref: "op-00000002", valore: 500 }];
  const c = sel.classificaImprese(imprese, [grande], 5);
  assert.deepEqual(c.righe.map((r) => r.ref), ["op-00000002"]);
  assert.deepEqual(c.escluse.map((r) => r.ref), ["op-00000001"]);
  const voci = [{ chiave: "33", valore: 1000, contratti: 5 }, { chiave: "45", valore: 600, contratti: 5 }, { chiave: "ND", valore: 5000, contratti: 5 }];
  const ordinate = sel.primeCategorie(voci, [grande], ["B737822CB8"]);
  assert.deepEqual(ordinate.map((v) => [v.chiave, v.valore]), [["45", 600], ["33", 100]]);
});

test("composizione: le voci oltre il limite finiscono in «Altre voci» senza perdere valore", () => {
  const voci = Array.from({ length: 8 }, (_, i) => ({ chiave: String(i), nome: `v${i}`, valore: 100 - i, contratti: 1 }));
  const c = sel.composizione(voci, "valore", 4);
  assert.equal(c.length, 5);
  assert.equal(c.reduce((s, v) => s + v.misura, 0), voci.reduce((s, v) => s + v.valore, 0));
  assert.ok(Math.abs(c.reduce((s, v) => s + v.quota, 0) - 100) < 1e-9);
  assert.deepEqual(sel.composizione([], "valore", 4), []);
});

test("confronto con enti simili: servono abbastanza enti", () => {
  assert.equal(sel.confronto(0.5, { enti: 3, mediana: 0.3 }), null);
  assert.equal(sel.confronto(null, { enti: 30, mediana: 0.3 }), null);
  assert.equal(sel.confronto(0.6, { enti: 30, mediana: 0.3 }).esito, "sopra");
  assert.equal(sel.confronto(0.32, { enti: 30, mediana: 0.3 }).esito, "vicino");
  assert.equal(sel.fasciaEnte(120).da, 50);
});

test("offerta unica: indicatori mancanti non diventano zero", () => {
  const o = sel.offertaUnica([
    { indicatore: "lotti_con_una_sola_offerta", dimensione: "totale", categoria: "Tutte", sotto: "", valore: 30 },
    { indicatore: "quota_offerta_singola", dimensione: "fascia_importo", categoria: ">= 5 mln", sotto: "", valore: 50 },
    { indicatore: "quota_offerta_singola", dimensione: "fascia_importo", categoria: "40-140 mila", sotto: "", valore: 60 },
    { indicatore: "quota_offerta_singola", dimensione: "regione", categoria: "n.d.", sotto: "", valore: 60 },
  ]);
  assert.equal(o.ted.totale, 30);
  assert.equal(o.anac.totale, null);
  assert.deepEqual(o.anac.fasce.map((f) => f.valore), [60, 50]);
  assert.deepEqual(o.anac.regioni, []);
});

test("fasce vicine alla soglia: per ogni tipo di contratto conta solo la sua", () => {
  const base = { fascia40: 2, fascia140: 3, fascia150: 4 };
  assert.equal(sel.viciniAllaSoglia({ ...base, settore: "SERVIZI" }), 5);
  assert.equal(sel.viciniAllaSoglia({ ...base, settore: "LAVORI" }), 6);
});

test("frase di sintesi: chi compra, chi vince, che cosa, quanto, come e quando", () => {
  const frase = testo.fraseContratto(modello.leggiContratto(contratto()), 2025);
  assert.equal(frase, "Il Comune di Prova ha affidato ad Arredi Esempio S.r.l. una fornitura («Fornitura di arredi scolastici») per 120.000 euro, con affidamento diretto, a marzo 2025.");
});

test("frase di sintesi con dati mancanti, più vincitori o importo escluso", () => {
  const f = (over) => testo.fraseContratto(modello.leggiContratto(contratto(over)), 2025);
  const vuoto = f({ object_text: null, sector: null, procedure_class: "non_disponibile", has_award: false, awarded_at: null, award_amount_raw: null, award_amount_clean: null, primary_supplier_ref: null, supplier_name: null, winner_count: 0 });
  assert.match(vuoto, /ha avviato/);
  assert.match(vuoto, /non risulta ancora un'aggiudicazione/);
  assert.doesNotMatch(vuoto, /null|undefined|\b0 euro/);
  assert.match(f({ is_rti_or_group: true, winner_count: 3, attribution: "multipart" }), /Arredi Esempio S\.r\.l\. e ad altre 2 imprese/);
  const anomalo = f({ is_amount_clean: false, award_amount_clean: null, award_amount_raw: "9000000000", amount_anomaly_flag: "extreme_direct_award_gt_10m" });
  assert.match(anomalo, /importo dichiarato di 9 miliardi di euro/);
  assert.match(f({ is_accordo_quadro: true }), /accordo quadro/);
  assert.match(f({ authority_name: "Regione Prova" }), /^La Regione Prova/);
  assert.match(f({ authority_name: "Consip Spa" }), /^Consip Spa/);
});

test("testi leggibili: maiuscole, accenti e sigle", () => {
  assert.equal(testo.leggibile("SERVIZIO DI PULIZIA PER L'UNIVERSITA' DI ROMA - PNRR"), "Servizio di pulizia per l'università di Roma - PNRR");
  assert.equal(testo.leggibile("Testo già scritto bene"), "Testo già scritto bene");
  assert.equal(testo.nomeLeggibile("SOCIETA' IN CONTO"), "Società in Conto");
  assert.equal(testo.nomeLeggibile("Autorita' Idrica Pugliese"), "Autorità Idrica Pugliese");
  assert.equal(testo.euroBreve(224_780_000_000), "224,8 miliardi di euro");
  assert.equal(testo.euroBreve(1_000_000), "1 milione di euro");
  assert.equal(testo.ilQuanto(11), "l'11,0%");
  assert.equal(testo.ilQuanto(58.1), "il 58,1%");
  assert.equal(testo.ilQuanto(8), "l'8,0%");
});

test("nelle analisi le persone fisiche non sono nominate", () => {
  assert.equal(testo.nomePerAnalisi("AVV. MARIO ROSSI"), "Professionista o ditta individuale");
  assert.equal(testo.nomePerAnalisi("EDILIZIA DI MARIO ROSSI"), "Professionista o ditta individuale");
  assert.equal(testo.nomePerAnalisi("MARIO ROSSI"), "Professionista o ditta individuale");
  assert.equal(testo.nomePerAnalisi("ROSSI COSTRUZIONI S.R.L."), "Rossi Costruzioni S.r.l.");
  assert.equal(testo.nomePerAnalisi("COOPERATIVA SOCIALE ALFA"), "Cooperativa Sociale Alfa");
});

test("forum: spento finché non si attiva, poi porta il riferimento della pagina", () => {
  const rif = { tipo: "contratto", id: "B000000001", titolo: "Arredi", percorso: "/appalti/contratti/B000000001" };
  assert.equal(forum.linkForum(rif, {}), null);
  assert.equal(forum.linkForum(rif, { DVNS_FORUM_ENABLED: "0" }), null);
  const url = new URL(forum.linkForum(rif, { DVNS_FORUM_ENABLED: "1" }));
  assert.equal(url.origin, "https://forum.dovevannoinostrisoldi.com");
  assert.equal(url.searchParams.get("rif"), "contratto:B000000001");
  assert.match(url.searchParams.get("body"), /\/appalti\/contratti\/B000000001/);
});

function finto(risposte) {
  let chiamate = 0;
  const esegui = async (lavoro) => {
    chiamate += 1;
    return lavoro(async ({ nome }) => {
      const r = risposte[nome];
      if (r instanceof Error) throw r;
      return r ?? [];
    });
  };
  return { esegui, chiamate: () => chiamate };
}
const risposte = () => {
  const g = grezzo();
  return { kpi: g.kpi, voci: g.voci, anomalie: g.anomalie, ricevuta: [{ payload: g.ricevuta }] };
};

test("lettore: letture concorrenti e ripetute interrogano il database una volta", async () => {
  const db = finto(risposte());
  const store = createAppaltiStore(db.esegui);
  const [a, b] = await Promise.all([store.quadro(2025), store.quadro(2025)]);
  assert.equal(a, b);
  await store.quadro(2025);
  assert.equal(db.chiamate(), 1);
});

test("lettore: un errore non resta in memoria come successo e un anno ignoto non arriva al database", async () => {
  const r = { ...risposte(), kpi: new Error("giù") };
  const db = finto(r);
  let ora = 0;
  const store = createAppaltiStore(db.esegui, { now: () => ora, pausaErroreMs: 1000 });
  await assert.rejects(store.quadro(1990), AppaltiNonDisponibili);
  assert.equal(db.chiamate(), 0);
  await assert.rejects(store.quadro(2025), AppaltiNonDisponibili);
  r.kpi = risposte().kpi;
  await assert.rejects(store.quadro(2025), AppaltiNonDisponibili);
  ora = 2000;
  assert.equal((await store.quadro(2025)).kpi.contratti, 1000);
});

test("lettore: CIG malformato o assente e cache limitata", async () => {
  const db = finto({ ...risposte(), contratto: [] });
  const store = createAppaltiStore(db.esegui, { maxVoci: 2 });
  assert.equal(await store.contratto("non-un-cig", 2025), null);
  assert.equal(db.chiamate(), 0);
  assert.equal(await store.contratto("B000000001", 2025), null);
  await store.contratto("B000000002", 2025);
  await store.contratto("B000000003", 2025);
  await store.contratto("B000000001", 2025);
  assert.equal(db.chiamate(), 4);
});

test("lettore: una ricerca troppo lunga è un esito a parte", async () => {
  const lento = Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" });
  const store = createAppaltiStore(finto({ ...risposte(), contratti: lento }).esegui);
  const r = await store.cerca(ricerca.leggiFiltri({ q: "mensa" }));
  assert.equal(r.esito, "lenta");
});

test("ricerca: il totale esatto compare solo quando un riepilogo lo conosce", () => {
  const q = modello.leggiQuadro(grezzo(), 2025);
  const t = (p) => sel.totaleNoto(ricerca.leggiFiltri(p), q);
  assert.equal(t({}), 1000);
  assert.equal(t({ settore: "SERVIZI" }), 600);
  assert.equal(t({ anomalia: "award_lot_ratio_gt_10x" }), 4);
  assert.equal(t({ tipo: "imprese" }), 300);
  assert.equal(t({ settore: "SERVIZI", regione: "Lazio" }), null);
  assert.equal(t({ q: "arredi" }), null);
  assert.equal(t({ settore: "LAVORI" }), null);
  assert.equal(t({ tipo: "imprese", settore: "SERVIZI" }), null);
});

test("affidamenti ripetuti: parametri non validi non creano chiavi di cache nuove", () => {
  assert.deepEqual(ricerca.leggiRipetuti({}), {});
  assert.deepEqual(ricerca.leggiRipetuti({ ordine: "toString", settore: "X", pagina: "1", cpv: "zz" }), {});
  assert.deepEqual(ricerca.leggiRipetuti({ ordine: "vicini" }), {});
  assert.deepEqual(ricerca.leggiRipetuti({ ordine: "numero", regione: "Lazio", pagina: "9999" }), { regione: "Lazio", ordine: "numero", pagina: 250 });
  assert.equal(ricerca.hrefRipetuti(2025, { regione: "Non attribuita / Nazionale", pagina: 2 }), "/appalti/affidamenti-ripetuti?regione=nessuna&pagina=2");
});

test("anni diversi: l'ente porta alla ricerca di quell'anno e solo gli anni pubblicati hanno un percorso", () => {
  assert.equal(anni.percorsoEnte({ id: "ipa:c_f205", ipa: "c_f205" }, 2024), "/appalti/cerca?ente=ipa%3Ac_f205&anno=2024");
  assert.equal(anni.percorsoImpresa("op-00000001", 2024), "/appalti/cerca?impresa=op-00000001&anno=2024");
  assert.equal(anni.annoPubblicato("2025"), 2025);
  assert.equal(anni.annoPubblicato("2024"), null);
  assert.equal(anni.annoPubblicato("02025"), null);
});

test("frase di sintesi: una descrizione lunga lascia il posto alla categoria", () => {
  const frase = testo.fraseContratto(modello.leggiContratto(contratto({ object_text: "FORNITURA ".repeat(20) })), 2025);
  assert.match(frase, /«Arredi, elettrodomestici e prodotti per la pulizia»/);
});
