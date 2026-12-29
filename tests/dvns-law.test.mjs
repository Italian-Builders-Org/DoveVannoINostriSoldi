import assert from "node:assert/strict";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  parseFinding,
  parseFindings,
  buildView,
  parseFilters,
  applyFilters,
  formatWhere,
  yearsBetween,
  parseSummary,
  publicSourceName,
  PAGE_SIZE,
  italianDate,
  atDate,
  cleanQuote,
  precisionDisplay,
  hasActiveFilters,
  percentArticle,
  errorCount,
  quoteRepeatsReference,
  parseV2Conteggi,
  buildSecondAnalysisView,
  parseDueAnalisi,
  parseEsempi,
  parseV2Segnalazione,
  V2_OUTCOMES,
  parseNormeRichiamate,
  nomeAtto,
  CATENA_SOGLIA,
} = await import("../src/lib/dvns-law.ts");

function stateRow(overrides = {}) {
  return {
    id: "E00001",
    blocco: "statale_vigente",
    categoria: "rinvio_a_norma_abrogata",
    grado: "probabile",
    ente: null,
    citante: { codice: "076U0537", tipo: "DECRETO-LEGGE", data: "1976-08-03", numero: "537", titolo: "Norme urgenti." },
    dove: "art_5",
    citazione: "Agli effetti delle disposizioni di cui all'ultimo comma dell'art. 9 ...",
    rinvio: "art. 9 del decreto del Presidente della Repubblica 29 settembre 1973, n. 600",
    bersaglio: { codice: "073U0600", titolo: "Disposizioni comuni in materia di accertamento delle imposte sui redditi." },
    nota_ufficiale: "((ARTICOLO ABROGATO DAL D.P.R. 22 LUGLIO 1998, N. 322))",
    data_rottura: "1998-07-22",
    quando: "rotto_dopo",
    link_citante: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:1976-08-03;537~art5!vig=2026-12-08",
    link_bersaglio: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.del.presidente.della.repubblica:1973-09-29;600~art9!vig=2026-12-08",
    link_abrogante: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.del.presidente.della.repubblica:1998-07-22;322",
    verifica: "online",
    testo_citante: "solo testo originale (modifiche successive non visibili)",
    data_riferimento: "2026-12-08",
    ...overrides,
  };
}

function regionalRow(overrides = {}) {
  return stateRow({
    id: "R00777",
    blocco: "regionale",
    grado: "certo",
    ente: "Lombardia",
    citante: { anno: 2007, data: "2007-12-28", fonte: "lombardia", stato: "vigente", testo: "consolidato", numero: "33" },
    dove: "art. 1, comma 1",
    testo_citante: null,
    link_citante: "http://normelombardia.consiglio.regione.lombardia.it/normelombardia/accessibile/main.aspx?view=showdoc&iddoc=lr002007122800033",
    link_bersaglio: null,
    link_abrogante: null,
    data_rottura: "2016-04-18",
    verifica: "copia_ufficiale",
    ...overrides,
  });
}

function repealedRow(overrides = {}) {
  return stateRow({
    id: "S00025",
    blocco: "statale_abrogati",
    grado: "certo",
    ente: "Stato",
    citante: { data: "1923-12-30", codice: "023U3084", abrogato_il: "2010-12-13" },
    link_citante: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:regio.decreto:1923-12-30;3084~art18!vig=2010-12-12",
    data_rottura: "2010-03-15",
    testo_citante: null,
    ...overrides,
  });
}

test("a state finding gets its act name from the Normattiva URN and Stato as entity", () => {
  const f = parseFinding(stateRow());
  assert.equal(f.entity, "Stato");
  assert.equal(f.act.label, "Decreto-legge 3 agosto 1976, n. 537");
  assert.equal(f.act.year, 1976);
  assert.equal(f.target?.label, "Decreto del Presidente della Repubblica 29 settembre 1973, n. 600");
  assert.equal(f.where, "art. 5");
  assert.equal(f.textKind, "originale");
});

test("a ministerial decree is named from its URN, not as a generic state act", () => {
  const f = parseFinding(
    stateRow({
      citante: { codice: "003G0217" },
      link_citante: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:ministero.attivita.produttive:decreto:2003-07-03;194~art2!vig=2026-12-08",
    }),
  );
  assert.equal(f.act.label, "Decreto 3 luglio 2003, n. 194");
  assert.equal(f.act.year, 2003);
});

test("a repealed act without type in the record still gets a readable name", () => {
  const f = parseFinding(repealedRow());
  assert.equal(f.act.label, "Regio decreto 30 dicembre 1923, n. 3084");
  assert.equal(f.citingRepealedOn, "2010-12-13");
});

test("a regional finding is named as a regional law and keeps its text kind", () => {
  const f = parseFinding(regionalRow());
  assert.equal(f.act.label, "Legge regionale Lombardia 28 dicembre 2007, n. 33");
  assert.equal(f.textKind, "consolidato");
  const key = parseFinding(regionalRow({ citante: { fonte: "basilicata", testo: "originale", chiave: "2015_55" }, ente: "Basilicata" }));
  assert.equal(key.act.label, "Legge regionale Basilicata 2015, n. 55");
  const bz = parseFinding(regionalRow({ ente: "Provincia di Bolzano" }));
  assert.match(bz.act.label, /^Legge provinciale Provincia di Bolzano/u);
});

test("the contract rejects rows that would mislabel or hide a finding", () => {
  assert.throws(() => parseFinding(stateRow({ categoria: "contraddizione" })), /categoria sconosciuta/u);
  assert.throws(() => parseFinding(stateRow({ grado: null })), /grado sconosciuto/u);
  assert.throws(() => parseFinding(stateRow({ blocco: "europeo" })), /blocco sconosciuto/u);
  assert.throws(() => parseFinding(stateRow({ data_rottura: null })), /senza data di rottura/u);
  assert.throws(() => parseFinding(regionalRow({ ente: null })), /ente assente/u);
  assert.throws(() => parseFinding(regionalRow({ ente: "Stato" })), /attribuito allo Stato/u);
  assert.throws(() => parseFinding(repealedRow({ citante: { data: "1923-12-30" } })), /senza data di abrogazione/u);
  assert.throws(() => parseFinding(stateRow({ link_citante: "javascript:alert(1)" })), /protocollo/u);
  assert.throws(() => parseFinding(stateRow({ data_riferimento: null })), /riferimento/u);
  assert.throws(() => parseFindings([stateRow(), stateRow()]), /duplicato/u);
  assert.throws(() => parseFindings([]), /Nessun reperto/u);
  assert.throws(() => parseFindings([stateRow(), regionalRow({ data_riferimento: "2026-12-01" })]), /date di riferimento diverse/u);
});

test("dates read from the database as Date objects keep their calendar day", () => {
  // The database driver returns date columns as Date at UTC midnight, not as text.
  const finding = parseFinding(stateRow({ data_riferimento: new Date("2026-12-08"), data_rottura: new Date("1998-07-22") }));
  assert.equal(finding.referenceDate, "2026-12-08");
  assert.equal(parseFindings([stateRow({ data_riferimento: new Date("2026-12-08") })]).length, 1);
  assert.throws(() => parseFinding(stateRow({ data_riferimento: new Date("x") })), /data ISO/u);
  const s = parseSummary(summaryEntries, [{ ...sources[0], licenza_verificata_il: new Date("2026-12-05") }]);
  assert.equal(s.sources[0].checkedOn, "2026-12-05");
});

test("clause locations are written in Italian", () => {
  assert.equal(formatWhere("art_7__para_4"), "art. 7, comma 4");
  assert.equal(formatWhere("art_5__para_1.__point_c"), "art. 5, comma 1, lettera c");
  assert.equal(formatWhere("art_12-bis__para_2"), "art. 12-bis, comma 2");
  assert.equal(formatWhere("art. 3, comma 2"), "art. 3, comma 2");
  assert.equal(formatWhere(null), null);
});

test("years broken are counted in whole months, like the study's scripts", () => {
  assert.equal(yearsBetween("1998-07-22", "2026-12-08"), 28.4);
  assert.equal(yearsBetween("2008-08-06", "2010-12-13"), 2.3);
});

test("the view separates broken references in force from those in repealed acts", () => {
  const rows = [
    stateRow(),
    stateRow({ id: "E00002", data_rottura: "2020-01-01" }),
    repealedRow(),
    regionalRow(),
    regionalRow({ id: "RR001", categoria: "parola_ripetuta", data_rottura: null }),
  ];
  const view = buildView(parseFindings(rows));
  assert.equal(view.total, 5);
  assert.deepEqual(view.byBlock, { statale_vigente: 2, statale_abrogati: 1, regionale: 2 });
  assert.equal(view.brokenInForce.statale_vigente.count, 2);
  assert.equal(view.brokenInForce.statale_vigente.max, 28.4);
  assert.equal(view.brokenBeforeRepeal.count, 1);
  assert.equal(view.brokenBeforeRepeal.median, 0.8);
  assert.deepEqual(view.brokenByDecadeRepealed, [{ decade: 2010, count: 1 }]);
  assert.deepEqual(view.regions, [{ entity: "Lombardia", references: 1, typos: 1, dates: 0, total: 2 }]);
  assert.equal(view.entities[0], "Stato");
});

test("filters accept only known values and pages are clamped", () => {
  const findings = parseFindings([stateRow(), regionalRow(), repealedRow()]);
  const view = buildView(findings);
  const unknown = parseFilters({ categoria: "x", blocco: "y", grado: "z", ente: "Atlantide", anno: "1500", pagina: "-3" }, view);
  assert.deepEqual(unknown, { categoria: null, blocco: null, grado: null, ente: null, anno: null, q: null, pagina: 1 });
  const regional = applyFilters(findings, parseFilters({ ente: "Lombardia" }, view));
  assert.deepEqual(regional.rows.map((f) => f.id), ["R00777"]);
  const search = applyFilters(findings, parseFilters({ q: "  ACCERTAMENTO  " }, view));
  assert.equal(search.total, 0, "the target title is not searched, only text shown on the row");
  const quote = applyFilters(findings, parseFilters({ q: "ultimo comma" }, view));
  assert.equal(quote.total, 3);
  const far = applyFilters(findings, parseFilters({ pagina: "99" }, view));
  assert.equal(far.page, 1);
  assert.equal(PAGE_SIZE, 25);
});

const summaryEntries = {
  copertura: {
    universo: { atti_statali_1861_2026: 200156, atti_statali_vigenti: 76921, atti_statali_abrogati: 123235 },
    analizzati: { statale_vigente: 76844, statale_abrogati: 123234, regionali_letti: 45112, regionali_raccolti: 46919 },
    quote: { tutto: 0.9693, tutto_in_vigore: 0.9540, regionale: 0.8546 },
    stima: { tutto_vigente: [8961, 17380, 32870], metodo: "intervallo di Wilson al 95%" },
  },
  riepilogo: {
    esclusi: { v1_verifica_online_non_conclusiva: 125, b1_verifica_online_non_conclusiva: 45 },
    precisione: {
      statale_vigente_rinvii: "20/20", regionali_rinvii: "46/47", blocco1: "15/15", date_impossibili: "36/36",
      parole_ripetute_statali: "20/22", ripetizioni_regionali: "23/25", termini_scaduti: "16/22",
    },
    lean: { totale: 1658, saltati: [] },
    verifiche_a_mano: { reperti_letti_in_questo_giro: 238, commi_letti_due_volte: 200 },
  },
  semplificazione: {
    rinvii_da_correggere: { statali_vigenti: 684, regionali_vigenti: 446, di_cui_salvati_da_clausola: 34, per_abrogazione: [["((ARTICOLO ABROGATO DAL D.LGS. 12 MAGGIO 2016, N. 93))", 119, ["E00028"]]] },
    articoli_con_soli_termini_scaduti: { candidati: 654, stima_veri: 556, precisione_campione: "17/20" },
    catene_di_rinvii: { diretti: { mediana: 1, p90: 5 }, entro_due_passi: { mediana: 2, p90: 14, p99: 590, quota_oltre_10: 0.126 } },
  },
  peso_burocratico: {
    avvertenza: "Stima indiretta.",
    ipotesi: "Coerente, non misurato.",
    indicatori: { rinvii_rotti_vigenti_in_materie_che_toccano_le_imprese: { totale_rinvi_vigenti: 1130, imprese_almeno_una: 371, per_area: { "fisco e tributi|statale_vigente": 61, "fisco e tributi|regionale": 13 } } },
    misure_ufficiali: [{ fonte: "Funzione pubblica", dato: "21,5 miliardi", url: "https://www.funzionepubblica.gov.it/" }],
  },
  lacune: { regionali_probabili_solo_conteggio: 750 },
};
const sources = [{ nome: "Consiglio regionale Veneto (copie Wayback)", url: "https://www.consiglioveneto.it", licenza: "Uso non commerciale", uso_commerciale_consentito: false }];

test("the summary is read from the stored study files, not typed into the page", () => {
  const s = parseSummary(summaryEntries, sources);
  assert.equal(s.estimate.inForce.central, 17380);
  assert.equal(s.excluded.stateNotConclusive, 170);
  assert.equal(s.excluded.regionalProbableKeptAsCount, 750);
  assert.equal(s.precision.find((p) => p.key === "termini_scaduti")?.value, "16/22");
  assert.deepEqual(s.burden.businessReferences.byArea, [{ area: "fisco e tributi", state: 61, regional: 13 }]);
  assert.equal(s.sources[0].name, "Consiglio regionale Veneto (copie archiviate)");
});

test("a summary with a missing or malformed value is refused", () => {
  assert.throws(() => parseSummary({ ...summaryEntries, lacune: {} }, sources), /lacune/u);
  const badEstimate = structuredClone(summaryEntries);
  badEstimate.copertura.stima.tutto_vigente = [20000, 17380, 32870];
  assert.throws(() => parseSummary(badEstimate, sources), /non è ordinato/u);
  assert.throws(() => parseSummary(summaryEntries, []), /nessuna fonte/u);
});

test("public source names say what the source is, not how it was reached", () => {
  assert.equal(publicSourceName("Consiglio regionale Calabria, API BDF"), "Consiglio regionale Calabria");
  assert.equal(publicSourceName("Regione Sardegna, leggiregionali API"), "Regione Sardegna, leggiregionali");
  assert.equal(publicSourceName("Demetra, Assemblea legislativa Emilia-Romagna (NIR XML)"), "Demetra, Assemblea legislativa Emilia-Romagna");
});

test("dates read as Italian prose: 1° for the first of the month, elided article before 8 and 11", () => {
  assert.equal(italianDate("2027-01-01"), "1° gennaio 2027");
  assert.equal(atDate("2026-12-08"), "all'8 dicembre 2026");
  assert.equal(atDate("2026-12-11"), "all'11 dicembre 2026");
  assert.equal(atDate("2026-12-09"), "al 9 dicembre 2026");
});

test("quotes drop control characters left by old encodings and keep everything else", () => {
  const f = parseFinding(stateRow({ citazione: "tra il 1\u009b gennaio 1988 e la la data" }));
  assert.equal(f.quote, "tra il 1 gennaio 1988 e la la data");
  assert.equal(cleanQuote(null), null);
});

test("a precision card never headlines the best of several samples", () => {
  assert.deepEqual(precisionDisplay("20/22"), { figure: "20 su 22", note: null });
  assert.deepEqual(precisionDisplay("46/47 (campioni di 30 e 20), certo_storico 7/8 letti tutti"), {
    figure: "46 su 47",
    note: "46 su 47 (campioni di 30 e 20), casi storici certi 7 su 8 letti tutti",
  });
  assert.equal(precisionDisplay("20/20 articolo abrogato (testi consolidati), 11/12 e 9/10 (testi originali), 10/12 comma abrogato").figure, "4 campioni");
});

test("hasActiveFilters ignora il solo cambio di pagina", () => {
  const none = { categoria: null, blocco: null, grado: null, ente: null, anno: null, q: null, pagina: 1 };
  assert.equal(hasActiveFilters(none), false);
  assert.equal(hasActiveFilters({ ...none, pagina: 2 }), false);
  assert.equal(hasActiveFilters({ ...none, ente: "Molise" }), true);
  assert.equal(hasActiveFilters({ ...none, q: "555", pagina: 3 }), true);
});

test("percentArticle elide l'articolo davanti a otto, uno e undici", () => {
  assert.equal(percentArticle("85,5"), "l'");
  assert.equal(percentArticle("8"), "l'");
  assert.equal(percentArticle("11"), "l'");
  assert.equal(percentArticle("11,2"), "l'");
  assert.equal(percentArticle("1"), "l'");
  assert.equal(percentArticle("1,4"), "l'");
  assert.equal(percentArticle("12,5"), "il ");
  assert.equal(percentArticle("18"), "il ");
  assert.equal(percentArticle("100"), "il ");
  assert.equal(percentArticle("0,3"), "lo ");
  assert.equal(percentArticle("3,1"), "il ");
});

test("errorCount usa il singolare per un solo errore", () => {
  assert.equal(errorCount(1), "1 errore");
  assert.equal(errorCount(0), "0 errori");
  assert.equal(errorCount(1658), "1.658 errori");
  assert.equal(errorCount(1, 1658), "1 errore su 1.658");
  assert.equal(errorCount(12, 1658), "12 errori su 1.658");
});

test("quoteRepeatsReference riconosce la citazione identica al rinvio", () => {
  assert.equal(quoteRepeatsReference("art. 7 della legge 31 giugno 1912, n. 555", "art. 7 della legge 31 giugno 1912, n. 555"), true);
  assert.equal(quoteRepeatsReference("Art. 7  della legge 31 giugno 1912, n. 555.", "art. 7 della legge 31 giugno 1912, n. 555"), true);
  assert.equal(quoteRepeatsReference("ai sensi dell'art. 7 della legge 31 giugno 1912, n. 555, si applica", "art. 7 della legge 31 giugno 1912, n. 555"), false);
  assert.equal(quoteRepeatsReference(null, "art. 7"), false);
  assert.equal(quoteRepeatsReference("art. 7", null), false);
});

function sampleV2Conteggi() {
  return [
    { categoria: "rinvio_a_norma_abrogata", esito: "confermato", n: 2 },
    { categoria: "data_atto_citato_errata", esito: "confermato", n: 1 },
    { categoria: "data_atto_citato_errata", esito: "dubbio", n: 1 },
    { categoria: "rinvio_a_norma_abrogata", esito: "falso_positivo", n: 1 },
  ];
}

function sampleDueAnalisi(view, second) {
  return {
    data_riferimento: view.referenceDate,
    totale_pubblicati: view.total + second.byEsito.confermato,
    prima: {
      atti_analizzati: 100,
      pubblicati: view.total,
      certi: view.byGrade.certo,
      probabili: view.byGrade.probabile,
      per_blocco: {
        statali_vigenti: view.byBlock.statale_vigente,
        statali_abrogati: view.byBlock.statale_abrogati,
        regionali: view.byBlock.regionale,
      },
      superati_sul_vigente_11_dicembre: 0,
    },
    seconda: {
      commi_analizzati: 50,
      segnalazioni: second.totaleSegnalazioni,
      confermati: second.byEsito.confermato,
      gia_tra_i_pubblicati_della_prima: 0,
      pagine_consultate_circa: 10,
      per_esito: second.byEsito,
      falsi_positivi_da_legge_di_conversione: 1,
    },
    rinvii_statali_vigenti: { rinvii: 1, salvati_da_clausola: 0, mediana_anni: 12.7, massimo_anni: 20, oltre_10_anni: 1, metodo: "mesi interi" },
    dati: {
      repository: "https://github.com/domgag96/dvns-law",
      licenza: "CC BY 4.0",
      prima: "https://github.com/domgag96/dvns-law/blob/main/risultati/errori.csv",
      seconda: "https://github.com/domgag96/dvns-law/blob/main/contributi/analisi_parallela_v2/audit_3034_completo.tsv",
    },
    newsletter: { numero: 2, uscita: "2026-12-18", formato: "PDF" },
  };
}

test("due_analisi e i conteggi v2 si incrociano con i reperti", () => {
  const findings = parseFindings([stateRow(), regionalRow()]);
  const view = buildView(findings);
  const conteggi = parseV2Conteggi(sampleV2Conteggi());
  const second = buildSecondAnalysisView(conteggi);
  const due = parseDueAnalisi(sampleDueAnalisi(view, second), view, second);
  assert.equal(due.totalePubblicati, view.total + second.byEsito.confermato);
  assert.equal(due.rinviiStataliVigenti.medianaAnni, 12.7);
});

test("due_analisi viene rifiutata quando i totali non tornano", () => {
  const findings = parseFindings([stateRow()]);
  const view = buildView(findings);
  const second = buildSecondAnalysisView(parseV2Conteggi([{ categoria: "rinvio_a_norma_abrogata", esito: "confermato", n: 1 }]));
  const bad = sampleDueAnalisi(view, second);
  bad.prima.pubblicati = view.total + 1;
  assert.throws(() => parseDueAnalisi(bad, view, second), /non coincide/u);
});

test("gli esempi devono puntare a reperti o segnalazioni confermate", () => {
  const findings = parseFindings([stateRow({ id: "E00405" })]);
  const v2 = parseV2Segnalazione({
    id: "v2_test",
    categoria: "data_atto_citato_errata",
    esito: "confermato",
    atto: "Legge 1",
    citazione: "testo",
    link: "https://www.normattiva.it/esempio",
    data_riferimento: "2026-12-08",
  });
  const esempi = parseEsempi(
    [
      { analisi: "prima", id: "E00405", titolo: "Un esempio" },
      { analisi: "seconda", id: "v2_test", titolo: "Data sbagliata", dove: "art. 1", cosa_non_va: "La data non torna." },
    ],
    findings,
    [v2],
  );
  assert.equal(esempi.length, 2);
  assert.throws(() => parseEsempi([{ analisi: "prima", id: "E99999", titolo: "x" }], findings, [v2]), /assente/u);
  assert.throws(
    () => parseEsempi([{ analisi: "seconda", id: "v2_test", titolo: "x", dove: "a", cosa_non_va: "b" }], findings, [{ ...v2, esito: "dubbio" }]),
    /non confermato/u,
  );
});

test("i conteggi v2 rifiutano categorie o esiti sconosciuti", () => {
  assert.throws(() => parseV2Conteggi([{ categoria: "x", esito: "confermato", n: 1 }]), /categoria/u);
  assert.throws(() => parseV2Conteggi([{ categoria: "rinvio_a_norma_abrogata", esito: "x", n: 1 }]), /esito/u);
  assert.throws(() => parseV2Conteggi([{ categoria: "rinvio_a_norma_abrogata", esito: "confermato", n: -1 }]), /conteggio/u);
  for (const outcome of V2_OUTCOMES) {
    parseV2Conteggi([{ categoria: "parola_ripetuta", esito: outcome, n: 0 }]);
  }
});

function articoloRow(overrides = {}) {
  return {
    id: "088G0458:17",
    posizione: 1,
    atto_codice: "088G0458",
    atto: "Legge 23 agosto 1988, n. 400",
    atto_titolo: "Disciplina dell'attivita' di Governo e ordinamento della Presidenza del Consiglio dei Ministri.",
    articolo: "17",
    in_allegato: false,
    link: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:1988-08-23;400~art17!vig=2026-12-08",
    atti_legislativi_citanti: 627,
    atti_citanti: 686,
    commi_citanti: 1395,
    rinvii: 1700,
    atti_regionali_citanti: 7,
    comma_piu_citato: "3",
    comma_piu_citato_rinvii: 920,
    testo_disponibile: true,
    parole: 329,
    frasi: 12,
    commi: 7,
    gulpease: "41.3",
    frase_media: "27.4",
    frase_max: 74,
    clausole_deroga: 1,
    formule_rinvio: 2,
    rinvii_nel_testo: 0,
    profondita_rinvii: 0,
    articoli_raggiungibili: 0,
    data_riferimento: "2026-12-08",
    ...overrides,
  };
}

function attoRow(overrides = {}) {
  return {
    atto_codice: "042U0262",
    posizione: 1,
    atto: "R.d. 16 marzo 1942, n. 262",
    atto_titolo: "Approvazione del testo del Codice civile. (042U0262)",
    link: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:regio.decreto:1942-03-16;262!vig=2026-12-08",
    atti_legislativi_citanti: 1177,
    atti_citanti: 1633,
    articoli_citati: 1296,
    testo_disponibile: false,
    parole: null,
    gulpease: null,
    frase_media: null,
    clausole_deroga: null,
    ...overrides,
  };
}

function riepilogoRows() {
  const day = "2026-12-08";
  return [
    {
      chiave: "totali",
      valore: { atti_statali_vigenti: 76844, atti_citanti: 31691, rinvii_contati_ad_articolo: 132133, articoli_citati: 32523, articoli_in_classifica: 500 },
      data_riferimento: day,
    },
    { chiave: "soglie", valore: { articoli_citati_da_almeno_n_leggi: { 10: 987 } }, data_riferimento: day },
    { chiave: "distribuzioni_classifica", valore: { gulpease: { mediana: 42.6 }, frase_media: { mediana: 46 } }, data_riferimento: day },
    { chiave: "metodo", valore: ["Contiamo i rinvii nei commi."], data_riferimento: day },
    { chiave: "limiti", valore: ["I numeri sono per difetto."], data_riferimento: day },
  ];
}

test("le norme più richiamate si leggono dalle tre viste, con i decimali arrivati come testo", () => {
  const dati = parseNormeRichiamate(
    [articoloRow(), articoloRow({ id: "x:2", posizione: 2, articoli_raggiungibili: CATENA_SOGLIA + 5 })],
    [attoRow()],
    riepilogoRows(),
  );
  assert.equal(dati.dataRiferimento, "2026-12-08");
  assert.equal(dati.totali.articoliDaAlmenoDieciLeggi, 987);
  assert.equal(dati.articoli[0].articolo, "Art. 17");
  assert.equal(dati.articoli[0].gulpease, 41.3);
  assert.equal(dati.articoli[0].nellaCatena, false);
  assert.equal(dati.articoli[1].nellaCatena, true);
  assert.equal(dati.atti[0].nomeAtto, "Codice civile");
  assert.equal(dati.atti[0].gulpease, null);
  assert.deepEqual(dati.mediane, { gulpease: 42.6, fraseMedia: 46 });
});

test("senza testo o in allegato le misure mancano invece di valere zero", () => {
  const dati = parseNormeRichiamate(
    [articoloRow({ in_allegato: true, rinvii_nel_testo: 3, articoli_raggiungibili: null }), articoloRow({ id: "y", posizione: 2, testo_disponibile: false })],
    [attoRow()],
    riepilogoRows(),
  );
  assert.equal(dati.articoli[0].rinviiNelTesto, null);
  assert.equal(dati.articoli[0].nellaCatena, null);
  assert.equal(dati.articoli[1].parole, null);
  assert.equal(dati.articoli[1].gulpease, null);
});

test("viste vuote nascondono la sezione, dati sbagliati vengono rifiutati", () => {
  assert.equal(parseNormeRichiamate([], [attoRow()], riepilogoRows()), null);
  assert.throws(() => parseNormeRichiamate([articoloRow({ link: "https://example.com/x" })], [attoRow()], riepilogoRows()), /Normattiva/);
  assert.throws(() => parseNormeRichiamate([articoloRow({ posizione: 3 })], [attoRow()], riepilogoRows()), /fuori ordine/);
  assert.throws(() => parseNormeRichiamate([articoloRow({ atti_citanti: -1 })], [attoRow()], riepilogoRows()), /conteggio/);
});

test("i codici si chiamano con il loro nome, gli altri atti con tipo, data e numero", () => {
  assert.equal(nomeAtto("R.d. 28 ottobre 1940, n. 1443", "Codice di procedura civile. (040U1443)"), "Codice di procedura civile");
  assert.equal(nomeAtto("Legge 7 agosto 1990, n. 241", "Nuove norme in materia di procedimento amministrativo."), "Legge 7 agosto 1990, n. 241");
});

const grafici = {
  concentrazione_rinvii: {
    articoli_citati: 32523,
    rinvii_contati_ad_articolo: 132133,
    gruppi: [
      { gruppo: "un_per_cento", articoli: 325, rinvii: 35923 },
      { gruppo: "dieci_per_cento", articoli: 3252, rinvii: 74906 },
    ],
    curva: [
      { percento_articoli: 0, articoli: 0, rinvii: 0, percento_rinvii: 0 },
      { percento_articoli: 1, articoli: 325, rinvii: 35923, percento_rinvii: 27.19 },
      { percento_articoli: 10, articoli: 3252, rinvii: 74906, percento_rinvii: 56.69 },
      { percento_articoli: 100, articoli: 32523, rinvii: 132133, percento_rinvii: 100 },
    ],
    citati_da_una_sola_legge: { articoli: 16230 },
  },
  leggibilita: {
    classifica: { articoli: 500, con_testo: 469, gulpease_mediana: 42.6, frase_media_mediana: 46 },
    tutti_articoli_citati: { articoli: 32523, con_testo: 31006, gulpease_mediana: 43.1, frase_media_mediana: 42.7 },
    articoli_in_vigore_corpo: { articoli: 278585, gulpease_mediana: 44.4, frase_media_mediana: 35.4 },
  },
  citazioni_e_leggibilita: {
    gulpease: { n: 31006, rho: -0.014, p: 0.0126 },
    frase_media: { n: 31006, rho: 0.04, p: 1.01e-12 },
    classi_leggi_citanti: [
      { da: 1, a: 1, articoli: 15541, gulpease_q1: 40.4, gulpease_mediana: 43.2, gulpease_q3: 46.5, frase_media_mediana: 42.6 },
      { da: 100, a: null, articoli: 18, gulpease_q1: 43.3, gulpease_mediana: 44, gulpease_q3: 44.7, frase_media_mediana: 46.55 },
    ],
  },
};

test("i dati dei grafici si leggono dal riepilogo e, se mancano o non tornano, il grafico sparisce da solo", () => {
  const con = [...riepilogoRows(), ...Object.entries(grafici).map(([chiave, valore]) => ({ chiave, valore, data_riferimento: "2026-12-08" }))];
  const dati = parseNormeRichiamate([articoloRow()], [attoRow()], con);
  assert.equal(dati.concentrazione.gruppi[0].rinvii, 35923);
  assert.equal(dati.concentrazione.curva.length, 4);
  assert.equal(dati.concentrazione.curva[2].rinvii, 74906);
  assert.equal(dati.concentrazione.citatiDaUnaSolaLegge, 16230);
  assert.equal(dati.leggibilita.tuttiArticoliCitati.gulpeaseMediana, 43.1);
  assert.equal(dati.leggibilita.articoliInVigoreCorpo.fraseMediaMediana, 35.4);
  assert.equal(dati.citazioniLeggibilita.gulpease.rho, -0.014);
  assert.equal(dati.citazioniLeggibilita.classi[1].a, null);

  const senza = parseNormeRichiamate([articoloRow()], [attoRow()], riepilogoRows());
  assert.equal(senza.concentrazione, null);
  assert.equal(senza.leggibilita, null);
  assert.equal(senza.citazioniLeggibilita, null);

  const rotti = [
    ...riepilogoRows(),
    { chiave: "concentrazione_rinvii", valore: { articoli_citati: 10, rinvii_contati_ad_articolo: 100, gruppi: [{ gruppo: "primi_100", articoli: 100, rinvii: 5 }] }, data_riferimento: "2026-12-08" },
    { chiave: "leggibilita", valore: { classifica: { articoli: 500 } }, data_riferimento: "2026-12-08" },
    { chiave: "citazioni_e_leggibilita", valore: { gulpease: { n: 10, rho: 3, p: 0.5 }, classi_leggi_citanti: [{}, {}] }, data_riferimento: "2026-12-08" },
  ];
  const storti = parseNormeRichiamate([articoloRow()], [attoRow()], rotti);
  assert.equal(storti.concentrazione, null);
  assert.equal(storti.leggibilita, null);
  assert.equal(storti.citazioniLeggibilita, null);
  assert.equal(storti.articoli.length, 1);
});
