import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  readFileSync,
  readdirSync,
} from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";
import { INTEGRATED_CORPUS_CONTRACT, siopeProjectionMeasurements } from "../src/lib/integrated-source-contract.ts";


const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const specPath = path.join(
  repositoryRoot,
  "scripts/etl/specs/integrated-curated-datasets.source.json",
);
const catalogPath = path.join(repositoryRoot, "src/data/generated/integrated/catalog.json");
const rowsDirectory = path.join(repositoryRoot, "src/data/generated/integrated/rows");
const receiptsDirectory = path.join(repositoryRoot, "data/source-ledger/datasets");
const proofPath = path.join(repositoryRoot, "data/source-ledger/dataset-proof.json");
const rowChunkRows = 1_000;
const rowChunkMaxRawBytes = 2 * 1024 * 1024;

function rowChunkName(datasetId, ordinal) {
  return `${datasetId}.part-${String(ordinal).padStart(5, "0")}.jsonl.gz`;
}

const mandatoryDatasetIds = [
  "pnrr-progetti",
  "ted-avvisi-italia-2026-08",
  "ted-bandi-aperti-italia-2026-10",
  "consip-bandi-gare-programma-2026",
  "affidamenti-diretti",
  "affitti-immobili",
  "auto-welfare",
  "benchmark-consulenze",
  "benchmark-contratti",
  "benchmark-istituzioni",
  "buchi-organico",
  "buchi-trasparenza",
  "c8-a",
  "c8-b",
  "c8-c",
  "c8-d",
  "campagne-pubblicita",
  "capitoli-consulenze",
  "capitoli-consulenze-copertura",
  "cataloghi-url-supplementari",
  "catalogo-url-trasparenza",
  "cdp-compensi-sedi",
  "cig-aggiudicatari-extra",
  "cig-autorita",
  "cig-ministeri",
  "collaboratori-extra",
  "collaboratori-frammenti",
  "comparazione-ue",
  "comparazione-ue-staff-funzioni",
  "consip-contratti-riconciliati",
  "consip-ranking",
  "consip-snapshot-strutturati",
  "consip-winners-2024",
  "consip-winners-2025",
  "consip-winners-2026",
  "consulenze-legali",
  "consulenze-pnrr",
  "corte-conti",
  "cv-incarichi",
  "eventi-convegni",
  "fuori-consip",
  "gruppi-vincitori",
  "incarichi-nominativi-buchi-copertura",
  "incarichi-nominativi-buchi-riga",
  "incarichi-nominativi-shard",
  "indennita-organi",
  "indice-enti",
  "istat-economia-non-osservata-componenti",
  "istat-economia-sommersa-branche",
  "istat-economia-non-osservata-territori",
  "mef-patrimonio-beni-2023",
  "mef-patrimonio-contratti-2023",
  "mef-patrimonio-adempimento-2023",
  "mef-patrimonio-fabbricati-fermi-2023",
  "missioni",
  "missioni-cdp",
  "missioni-cdp-buchi",
  "mim-scuole-statali-comuni",
  "nominativi-incarichi",
  "openbdap-capitoli-2024-2026",
  "openbdap-consulenze-ce",
  "openbdap-personale-piani-gestione",
  "opencup-census-window",
  "opencup-metadati",
  "opencup-progetti-bulk",
  "opencup-soggetti",
  "opencup-trend-area-soggetto",
  "partecipate-at-focus",
  "partecipate-statali-focus",
  "partecipate-statali-perimetro",
  "parti-atti",
  "personale",
  "problemi-trasparenza",
  "procurement-affidamenti-c1-extra",
  "procurement-atti-mimit",
  "procurement-difesa-direzioni",
  "procurement-difesa-procedimenti",
  "procurement-indici-mimit",
  "procurement-mimit-dork",
  "procurement-partecipate",
  "rgs-conto-annuale-costo-2020",
  "rgs-conto-annuale-occupazione-ente-2010-2024",
  "rgs-conto-annuale-occupazione-tipologia-2010-2024",
  "rgs-conto-annuale-personale-2020",
  "rgs-spesa-statale-regionalizzata-2008",
  "rgs-spesa-statale-regionalizzata-2009",
  "rgs-spesa-statale-regionalizzata-2010",
  "rgs-spesa-statale-regionalizzata-2011",
  "rgs-spesa-statale-regionalizzata-2012",
  "rgs-spesa-statale-regionalizzata-2013",
  "rgs-spesa-statale-regionalizzata-2014",
  "rgs-spesa-statale-regionalizzata-2015",
  "rgs-spesa-statale-regionalizzata-2016",
  "rgs-spesa-statale-regionalizzata-2017",
  "rgs-spesa-statale-regionalizzata-2018",
  "rgs-spesa-statale-regionalizzata-2019",
  "rgs-spesa-statale-regionalizzata-2020",
  "rgs-spesa-statale-regionalizzata-2021",
  "rgs-spesa-statale-regionalizzata-2022",
  "rgs-spesa-statale-regionalizzata-consolidata",
  "rgs-spesa-statale-regionalizzata-enti",
  "rgs-spesa-statale-regionalizzata-fondi",
  "rimborsi-spese",
  "rimborsi-spese-buchi",
  "rinnovi-proroghe",
  "istat-misura-comune-dipendenza-anziani",
  "istat-misura-comune-dipendenza-strutturale",
  "istat-misura-comune-vecchiaia",
  "salute-posti-letto-2023",
  "salute-classificazione-cnd",
  "salute-dispositivi-bdrdm",
  "salute-spesa-dispositivi-2018",
  "salute-spesa-dispositivi-2019",
  "salute-spesa-dispositivi-2020",
  "salute-spesa-dispositivi-2021",
  "segnalazioni",
  "segnalazioni-card",
  "segnalazioni-parti",
  "siope-inventario-enti",
  "siope-uscite-asl",
  "siope-uscite-citta-metropolitane",
  "siope-uscite-province",
  "siope-uscite-regioni",
  "sisma-2016-aiuti-imprese",
  "sisma-2016-avanzamento-opere",
  "sisma-2016-contratti",
  "sisma-2016-emergenza-lazio",
  "sisma-2016-fonti-contratti",
  "sisma-2016-nextappennino",
  "sisma-2016-opencoesione",
  "sisma-2016-protezione-civile",
  "sisma-2016-sospensioni",
  "sisma-2016-stati-avanzamento",
  "sisma-2016-subappalti",
  "sisma-2016-varianti",
  "sisma-2016-cup-cig",
  "sisma-2016-enti-attuatori",
  "sisma-2016-gare",
  "sisma-2016-opencup",
  "sisma-2016-ordinanze",
  "sisma-2016-pagamenti-cup",
  "sisma-2016-pnrr-cratere",
  "sisma-2016-privata-comune",
  "sisma-2016-privata-regione",
  "sisma-2016-pubblica-comune",
  "sisma-2016-pubblica-fase",
  "sisma-2016-pubblica-opere",
  "sisma-2016-pubblica-regione",
  "sisma-2016-quadro-fondi",
  "sisma-2016-riscontro-actionaid",
  "staff-funzioni",
  "trasparenza-parchi-l38",
  "url-morti",
  "vincitori",
  "vincitori-cig",
  "eurostat-disuguaglianza-redditi",
  "arera-entrate-2024-2025",
  "arera-spese-2024-2025",
  "ade-cinque-per-mille-territori-2024",
  "ade-immobili-prelievo-2015-2024",
  "ade-immobili-utilizzo-provincia-2023",
  "ade-immobili-tabelle-2026",
].sort();

const expectedTotals = {
  catalogOnlyRows: 12_979_505,
  datasets: 162,
  derivedOnlyRows: 2_841,
  publicRows: INTEGRATED_CORPUS_CONTRACT.publicRows,
  sourceBytes: INTEGRATED_CORPUS_CONTRACT.sourceBytes,
  sourceRows: INTEGRATED_CORPUS_CONTRACT.sourceRows,
};

// Non-null periods are admitted only when a dedicated temporal field in the
// pinned source (anno, data, esercizio, dal/al, periodo_*, source_year or
// data_aggiornamento) or an explicit derived-dataset contract supplies the
// boundary. Narrative text and years embedded only in URLs are not used.
const expectedReferencePeriods = {
  "arera-entrate-2024-2025": "Esercizi 2024-2025; rendiconti della gestione ARERA",
  "arera-spese-2024-2025": "Esercizi 2024-2025; rendiconti della gestione ARERA",
  "ade-cinque-per-mille-territori-2024": "Anno finanziario 2024; aggregati territoriali degli enti ammessi al 5 per mille e importi erogabili",
  "ade-immobili-prelievo-2015-2024": "Prelievo fiscale sugli immobili 2015-2024 (miliardi di euro); tabella 4.4 edizione 2026",
  "ade-immobili-utilizzo-provincia-2023": "Anno d'imposta 2023; utilizzo immobiliare per provincia (sigla)",
  "ade-immobili-tabelle-2026": "Edizione 2026; celle delle tabelle API disponibili (anno d'imposta 2023)",
  "istat-economia-non-osservata-componenti": "Anni 2011-2023; valori nazionali correnti e incidenza sul PIL",
  "istat-economia-sommersa-branche": "Anni 2011-2023; incidenza nazionale per branca di attività economica",
  "istat-economia-non-osservata-territori": "Anno 2023; incidenza percentuale regionale e di ripartizione sul valore aggiunto totale",
  "mef-patrimonio-beni-2023": "Anno 2023 dichiarato dalla fonte; per gli enti che non hanno comunicato nel 2023 i dati possono risalire a comunicazioni precedenti; aggregazione DVNS per ente dichiarante",
  "mef-patrimonio-contratti-2023": "Anno 2023 dichiarato dalla fonte; per gli enti che non hanno comunicato nel 2023 i dati possono risalire a comunicazioni precedenti; aggregazione DVNS per ente dichiarante",
  "mef-patrimonio-adempimento-2023": "Adempimento per l'annualità 2023 (beni al 31/12/2023) dichiarato dalla fonte; una riga per ente, senza aggregazioni DVNS",
  "mef-patrimonio-fabbricati-fermi-2023": "Anno 2023 dichiarato dalla fonte; per gli enti che non hanno comunicato nel 2023 i dati possono risalire a comunicazioni precedenti; aggregazione DVNS per comune del bene, ente, stato d'uso e tipologia",
  "rgs-conto-annuale-costo-2020": "Anno 2020; costo del lavoro annuale",
  "rgs-conto-annuale-occupazione-ente-2010-2024": "Rilevazioni 2010-2024; personale al 31 dicembre per istituzione (tempo pieno e part time) e lavoro flessibile in unità annue",
  "rgs-conto-annuale-occupazione-tipologia-2010-2024": "Rilevazioni 2010-2024; personale al 31 dicembre per tipo di istituzione (tempo pieno e part time) e lavoro flessibile in unità annue",
  "rgs-conto-annuale-personale-2020": "Anno 2020; personale al 31 dicembre",
  "rgs-spesa-statale-regionalizzata-2008": "Esercizio finanziario 2008; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2009": "Esercizio finanziario 2009; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2010": "Esercizio finanziario 2010; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2011": "Esercizio finanziario 2011; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2012": "Esercizio finanziario 2012; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2013": "Esercizio finanziario 2013; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2014": "Esercizio finanziario 2014; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2015": "Esercizio finanziario 2015; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2016": "Esercizio finanziario 2016; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2017": "Esercizio finanziario 2017; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2018": "Esercizio finanziario 2018; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2019": "Esercizio finanziario 2019; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2020": "Esercizio finanziario 2020; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2021": "Esercizio finanziario 2021; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-2022": "Esercizio finanziario 2022; spesa del Bilancio dello Stato per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-consolidata": "Esercizi finanziari 2008-2023; spesa consolidata (Bilancio dello Stato, Enti e Fondi oggetto della pubblicazione) per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-enti": "Esercizi finanziari 2008-2023; spesa degli Enti oggetto della pubblicazione per territorio destinatario finale",
  "rgs-spesa-statale-regionalizzata-fondi": "Esercizi finanziari 2008-2023; spesa effettuata attraverso i Fondi oggetto della pubblicazione per territorio destinatario finale",
  "pnrr-progetti": "2026-06-13",
  "ted-avvisi-italia-2026-08": "Pubblicazioni TED 1–31 agosto 2026; almeno un committente con paese ITA",
  "ted-bandi-aperti-italia-2026-10": "Scadenza presentazione offerte dal 23 ottobre 2026; committenti ITA",
  "consip-bandi-gare-programma-2026": "Bandi e gare del programma · anno 2026",
  "mim-scuole-statali-comuni": "Anno scolastico 2026/27; anagrafe MIM al 1° settembre 2026; raccordo catastale/ISTAT dal rilascio MEF comunale 2024",
  "istat-misura-comune-dipendenza-anziani": "2014-2024; valori al 31 dicembre di ciascun anno; geografia al 31 dicembre 2024",
  "istat-misura-comune-dipendenza-strutturale": "2014-2024; valori al 31 dicembre di ciascun anno; geografia al 31 dicembre 2024",
  "istat-misura-comune-vecchiaia": "2014-2024; valori al 31 dicembre di ciascun anno; geografia al 31 dicembre 2024",
  "salute-posti-letto-2023": "2023-01-01",
  "salute-classificazione-cnd": "2026-09-01",
  "salute-dispositivi-bdrdm": "2026-09-14",
  "salute-spesa-dispositivi-2018": "2018",
  "salute-spesa-dispositivi-2019": "2019",
  "salute-spesa-dispositivi-2020": "2020",
  "salute-spesa-dispositivi-2021": "2021",
  "affidamenti-diretti": "2024-2026",
  "affitti-immobili": "2024-2026",
  "auto-welfare": "2024-2026",
  "campagne-pubblicita": "2024-2026",
  "capitoli-consulenze": "2024-2025",
  "cig-autorita": "2017 e 2024-2026",
  "cig-ministeri": "2024-2026",
  "collaboratori-extra": "date dichiarate negli incarichi: 2016-2029",
  "comparazione-ue": "2024-2025",
  "comparazione-ue-staff-funzioni": "2024-2026",
  "consip-contratti-riconciliati": "2024-2026",
  "consip-ranking": "2024-2026",
  "consip-snapshot-strutturati": "2024-2026",
  "consip-winners-2024": "2024",
  "consip-winners-2025": "2025",
  "consip-winners-2026": "2026",
  "consulenze-legali": "2024-2026",
  "cv-incarichi": "date dichiarate negli incarichi: 2020-2029",
  "eurostat-disuguaglianza-redditi": "EU-SILC anni di indagine 2014-2025; redditi di riferimento 2013-2024 (Italia, t-1)",
  "eventi-convegni": "2024-2026",
  "fuori-consip": "2024-2026",
  "indennita-organi": "date dichiarate nei mandati: 2020-2028",
  "indice-enti": "aggiornamenti dichiarati 2018-2026",
  "missioni": "2024-2025",
  "nominativi-incarichi": "date dichiarate negli incarichi: 2004-2030",
  "openbdap-capitoli-2024-2026": "2024-2026",
  "openbdap-consulenze-ce": "2024-2025",
  "openbdap-personale-piani-gestione": "2024-2025",
  "opencup-census-window": "2025-2026",
  personale: "2024-2025",
  "rimborsi-spese": "2024-2026",
  "rinnovi-proroghe": "date dichiarate negli atti: 2020-2029",
  "siope-inventario-enti": "2024-2026; 2026 aggiornato fino al mese disponibile nel file nazionale",
  "siope-uscite-citta-metropolitane": "2024-2026; 2026 aggiornato fino al mese disponibile nel file nazionale",
  "siope-uscite-asl": "2024-2026; 2026 aggiornato fino al mese disponibile nel file nazionale",
  "siope-uscite-province": "2024-2026; 2026 aggiornato fino al mese disponibile nel file nazionale",
  "siope-uscite-regioni": "2024-2026; 2026 aggiornato fino al mese disponibile nel file nazionale",
  "sisma-2016-aiuti-imprese": "Concessioni da luglio 2017 a dicembre 2026",
  "sisma-2016-avanzamento-opere": "Fasi al 30 aprile 2025 e al 30 aprile 2026",
  "sisma-2016-contratti": "CIG 2016-2026 collegati ai CUP delle opere; aggiornamento ANAC del 3 dicembre 2026",
  "sisma-2016-emergenza-lazio": "Spesa 2016-2019, delibera 129/2020/GEST",
  "sisma-2016-fonti-contratti": "CIG 2016-2026 collegati ai CUP delle opere; aggiornamento ANAC del 3 dicembre 2026",
  "sisma-2016-nextappennino": "Graduatorie 2023-2024",
  "sisma-2016-opencoesione": "Progetti avviati dal 24 agosto 2016; dati al 31 agosto 2026",
  "sisma-2016-protezione-civile": "Trasferimenti 2017-2024; file aggiornato al 23 giugno 2026",
  "sisma-2016-sospensioni": "CIG 2016-2026 collegati ai CUP delle opere; aggiornamento ANAC del 3 dicembre 2026",
  "sisma-2016-stati-avanzamento": "CIG 2016-2026 collegati ai CUP delle opere; aggiornamento ANAC del 3 dicembre 2026",
  "sisma-2016-subappalti": "CIG 2016-2026 collegati ai CUP delle opere; aggiornamento ANAC del 3 dicembre 2026",
  "sisma-2016-varianti": "CIG 2016-2026 collegati ai CUP delle opere; aggiornamento ANAC del 3 dicembre 2026",
  "sisma-2016-cup-cig": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-enti-attuatori": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-gare": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-opencup": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-ordinanze": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-pagamenti-cup": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-pnrr-cratere": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-privata-comune": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-privata-regione": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-pubblica-comune": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-pubblica-fase": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-pubblica-opere": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-pubblica-regione": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-quadro-fondi": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  "sisma-2016-riscontro-actionaid": "Sisma Centro Italia 2016-2026; date di taglio distinte per dataset (privata 31/05/2026, pubblica 30/04/2026, PNC 11/11/2025)",
  vincitori: "2024-2026",
};

const sensitiveQueryKeys = new Set([
  "access_token",
  "api_key",
  "apikey",
  "auth",
  "authorization",
  "code",
  "credential",
  "key",
  "password",
  "secret",
  "session",
  "signature",
  "sig",
  "token",
]);

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

function sha256(payload) {
  return createHash("sha256").update(payload).digest("hex");
}

function canonicalJson(value) {
  const orderKeys = (entry) => {
    if (Array.isArray(entry)) return entry.map(orderKeys);
    if (entry && typeof entry === "object") {
      return Object.fromEntries(
        Object.entries(entry)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, child]) => [key, orderKeys(child)]),
      );
    }
    return entry;
  };
  return `${JSON.stringify(orderKeys(value))}\n`;
}

function inspectionProjection(inspection) {
  if (inspection === undefined) return undefined;
  const stripPrivateNames = (entry) => {
    if (Array.isArray(entry)) return entry.map(stripPrivateNames);
    if (entry && typeof entry === "object") {
      return Object.fromEntries(
        Object.entries(entry)
          .filter(([key]) => key !== "name")
          .map(([key, child]) => [key, stripPrivateNames(child)]),
      );
    }
    return entry;
  };
  const projected = stripPrivateNames(inspection);
  projected.contractSha256 = sha256(canonicalJson(inspection));
  projected.sha256 = sha256(canonicalJson(projected));
  return projected;
}

function repositoryRelative(filePath) {
  return path.relative(repositoryRoot, filePath).split(path.sep).join("/");
}

function sorted(values) {
  return [...values].sort();
}

const validatedPublicUrls = new Set();
const publicRowFields = new Set([
  "cells", "evidenceLabel", "id", "redactions", "sourceRow", "sourceRowSha256", "sourceUrls",
]);
const redactionFields = new Set(["field", "reason"]);

function assertExactFields(value, expected, datasetId, sourceRow, kind) {
  const keys = Object.keys(value);
  if (keys.length !== expected.size) {
    assert.fail(`${datasetId}:${sourceRow}: campi ${kind} inattesi: ${keys.join(", ")}`);
  }
  for (const key of keys) {
    if (!expected.has(key)) assert.fail(`${datasetId}:${sourceRow}: campo ${kind} inatteso: ${key}`);
  }
}

function assertPublicUrlSafe(rawUrl, context) {
  if (validatedPublicUrls.has(rawUrl)) return;
  const parsed = new URL(rawUrl);
  assert.ok(["http:", "https:"].includes(parsed.protocol), `${context}: protocollo URL`);
  assert.equal(parsed.username, "", `${context}: username nell'URL pubblico`);
  assert.equal(parsed.password, "", `${context}: password nell'URL pubblico`);
  for (const key of parsed.searchParams.keys()) {
    assert.ok(
      !sensitiveQueryKeys.has(key.toLowerCase()),
      `${context}: parametro sensibile ${key}`,
    );
  }
  // Many rows cite the same official source. Cache successful URL checks only;
  // keep the cache bounded for datasets with a distinct URL on every row.
  if (validatedPublicUrls.size < 4096) validatedPublicUrls.add(rawUrl);
}

function assertNoInternalProvenance(value, context) {
  const text = JSON.stringify(value);
  assert.doesNotMatch(
    text,
    /(^|[\s|;:(=["'])(?:file:\/\/)?\/(?:workspace|users|home|private\/tmp|tmp)\//i,
    `${context}: percorso macchina interno`,
  );
  assert.doesNotMatch(
    text,
    /(?:copy|ui)-[a-z]+\.(?:tsv|json|md)|(?:other[-_ ]agent|private[-_ ]batch|browser[-_ ]session|raw[-_ ]internal)/i,
    `${context}: nome di processo interno`,
  );
  assert.doesNotMatch(
    text,
    /(?<![\/\w:-])(?:dashboard|affidamenti-work|at-catalog|buchi|releases|voce-della-spesa)\//i,
    `${context}: percorso relativo del pacchetto`,
  );
  // The filename is rare in public rows; avoid prefix backtracking on every value.
  if (text.toLowerCase().includes("readme.md")) {
    assert.doesNotMatch(
      text,
      /(?<![\/\w:-])(?:[a-z0-9][a-z0-9._-]*-)?README\.md\b/i,
      `${context}: README interno`,
    );
  }
}

test("public provenance rejects internal README names while retaining official URLs", () => {
  for (const value of ["README.md", "source-README.md", "Source-ReAdMe.MD"]) {
    assert.throws(() => assertNoInternalProvenance({ note: value }, "fixture"), /README interno/);
  }
  assert.doesNotThrow(() => assertNoInternalProvenance({
    source: "https://example.gov.it/catalog/README.md",
    note: "Dato pubblico senza nomi di file interni",
  }, "fixture"));
});

test("the committed curated corpus has an exact, closed artifact and row ledger", (t) => {
  const spec = readJson(specPath);
  const siope = siopeProjectionMeasurements(readJson(path.join(repositoryRoot, "src/data/generated/siope-nonmunicipal-provenance.json")));
  for (const dataset of spec.datasets) {
    if (!Object.hasOwn(siope.projections, dataset.id)) continue;
    Object.assign(dataset.expected, siope.projections[dataset.id]);
    Object.assign(spec.sourceMetadata.overrides[dataset.id], { acquisitionDate: siope.acquisitionDate, checkedAt: siope.acquisitionDate });
  }
  const catalog = readJson(catalogPath);
  const proof = readJson(proofPath);
  const sourceMetadataFor = (datasetId) => ({
    ...spec.sourceMetadata.default,
    ...(spec.sourceMetadata.overrides[datasetId] ?? {}),
  });

  assert.deepEqual(spec.corpusContract, {
    elements: 51_303,
    hardlinks: 4_860,
    regularFiles: 46_438,
    symlinks: 5,
  });
  assert.equal(proof.complete, true);
  assert.deepEqual(proof.totals, expectedTotals);
  assert.deepEqual(catalog.totals, expectedTotals);
  assert.equal(proof.generatedAt, spec.generatedAt);
  assert.equal(catalog.generatedAt, spec.generatedAt);
  assert.equal(proof.catalogSha256, sha256(readFileSync(catalogPath)));

  const specIds = sorted(spec.datasets.map((dataset) => dataset.id));
  const catalogIds = catalog.datasets.map((dataset) => dataset.id);
  assert.deepEqual(specIds, mandatoryDatasetIds);
  assert.deepEqual(catalogIds, mandatoryDatasetIds);

  const expectedReceiptNames = sorted(specIds.map((id) => `${id}.receipt.json`));
  const expectedRowsNames = sorted(
    spec.datasets
      .filter((dataset) => ["rows", "source-index"].includes(dataset.publication))
      .flatMap((dataset) =>
        Array.from(
          { length: Math.ceil(dataset.expected.rows / rowChunkRows) },
          (_, ordinal) => rowChunkName(dataset.id, ordinal),
        ),
      ),
  );
  assert.deepEqual(sorted(readdirSync(receiptsDirectory)), expectedReceiptNames);
  assert.deepEqual(sorted(readdirSync(rowsDirectory)), expectedRowsNames);

  const expectedArtifactPaths = new Set([
    repositoryRelative(catalogPath),
    ...expectedReceiptNames.map((name) => repositoryRelative(path.join(receiptsDirectory, name))),
    ...expectedRowsNames.map((name) => repositoryRelative(path.join(rowsDirectory, name))),
  ]);
  assert.deepEqual(sorted(Object.keys(proof.artifactSha256)), sorted(expectedArtifactPaths));
  for (const [relativePath, digest] of Object.entries(proof.artifactSha256)) {
    assert.match(digest, /^[a-f0-9]{64}$/);
    assert.equal(
      sha256(readFileSync(path.join(repositoryRoot, relativePath))),
      digest,
      `${relativePath}: hash nel proof`,
    );
  }

  const catalogById = new Map(catalog.datasets.map((dataset) => [dataset.id, dataset]));
  assert.deepEqual(
    Object.fromEntries(
      catalog.datasets
        .filter((dataset) => dataset.sourceMetadata.referencePeriod !== null)
        .map((dataset) => [dataset.id, dataset.sourceMetadata.referencePeriod]),
    ),
    expectedReferencePeriods,
    "i periodi pubblicati devono restare limitati ai confini temporali documentati",
  );
  let sourceRows = 0;
  let publicRows = 0;
  let catalogOnlyRows = 0;
  let derivedOnlyRows = 0;
  let sourceBytes = 0;

  for (const dataset of spec.datasets) {
    const datasetStarted = performance.now();
    const catalogEntry = catalogById.get(dataset.id);
    assert.ok(catalogEntry, `${dataset.id}: catalog entry`);
    assert.deepEqual(
      catalogEntry,
      {
        authority: dataset.authority,
        caveats: dataset.caveats,
        domain: dataset.domain,
        evidenceLabel: dataset.evidenceLabel,
        headers: dataset.dataKind === "json-object" ? ["value"] : dataset.expected.headers,
        id: dataset.id,
        ...(dataset.inspection === undefined
          ? {}
          : { inspection: inspectionProjection(dataset.inspection) }),
        licenseStatus: dataset.licenseStatus,
        privateFields: sorted(dataset.privateFields),
        publicRows: ["rows", "source-index"].includes(dataset.publication)
          ? dataset.expected.rows
          : 0,
        publication: dataset.publication,
        receiptSha256: catalogEntry.receiptSha256,
        rows: dataset.expected.rows,
        rowsWithPublicSource: catalogEntry.rowsWithPublicSource,
        sourceMetadata: sourceMetadataFor(dataset.id),
        title: dataset.title,
      },
      `${dataset.id}: catalog metadata must be derived from the pinned spec`,
    );

    const receiptPath = path.join(receiptsDirectory, `${dataset.id}.receipt.json`);
    const receiptBytes = readFileSync(receiptPath);
    const receipt = JSON.parse(receiptBytes);
    assert.equal(catalogEntry.receiptSha256, sha256(receiptBytes));
    assert.match(catalogEntry.sourceMetadata.checkedAt, /^\d{4}-\d{2}-\d{2}$/);
    for (const url of catalogEntry.sourceMetadata.canonicalUrls) {
      assertPublicUrlSafe(url, `${dataset.id}: fonte canonica`);
    }
    assert.equal(proof.artifactSha256[repositoryRelative(receiptPath)], sha256(receiptBytes));
    assert.equal(receipt.schemaVersion, 1);
    assert.equal(receipt.datasetId, dataset.id);
    assert.equal(receipt.rowEquationClosed, true);
    const expectedReceiptSource = {
      bytes: dataset.expected.bytes,
      columns: dataset.dataKind === "json-object" ? 1 : dataset.expected.columns,
      headers: dataset.dataKind === "json-object" ? ["value"] : dataset.expected.headers,
      ...(dataset.expected.reportedColumns === undefined
        ? {}
        : { reportedColumns: dataset.expected.reportedColumns }),
      ...(dataset.expected.reportedFiles === undefined
        ? {}
        : { reportedFiles: dataset.expected.reportedFiles }),
      rows: dataset.expected.rows,
      sha256: dataset.expected.sha256,
      ...(dataset.sources
        ? {
            sourceSet: {
              files: dataset.sources.map((source, index) => ({
                bytes: source.expected.bytes,
                id: `source-${String(index + 1).padStart(4, "0")}`,
                rows: source.expected.rows,
                sha256: source.expected.sha256,
              })),
              sha256: dataset.expected.sha256,
            },
          }
        : {}),
      ...(dataset.inspection === undefined
        ? {}
        : { inspection: inspectionProjection(dataset.inspection) }),
    };
    assert.deepEqual(receipt.source, expectedReceiptSource);

    const expectedPublicRows = ["rows", "source-index"].includes(dataset.publication)
      ? dataset.expected.rows
      : 0;
    const expectedCatalogOnly = dataset.publication === "catalog-only" ? dataset.expected.rows : 0;
    const expectedDerivedOnly = dataset.publication === "derived-only" ? dataset.expected.rows : 0;
    assert.equal(receipt.publication.status, dataset.publication);
    assert.equal(receipt.publication.publicRows, expectedPublicRows);
    assert.equal(receipt.publication.catalogOnlyRows, expectedCatalogOnly);
    assert.equal(receipt.publication.derivedOnlyRows, expectedDerivedOnly);
    assert.equal(
      receipt.publication.publicRows
        + receipt.publication.catalogOnlyRows
        + receipt.publication.derivedOnlyRows,
      dataset.expected.rows,
      `${dataset.id}: closed row equation`,
    );

    sourceRows += receipt.source.rows;
    publicRows += receipt.publication.publicRows;
    catalogOnlyRows += receipt.publication.catalogOnlyRows;
    derivedOnlyRows += receipt.publication.derivedOnlyRows;
    sourceBytes += receipt.source.bytes;

    if (!["rows", "source-index"].includes(dataset.publication)) {
      assert.equal(receipt.rowsSha256, null);
      continue;
    }

    const chunkCount = Math.ceil(dataset.expected.rows / rowChunkRows);
    // Hash and validate each bounded chunk without constructing a >512 MiB string.
    const rowsHash = createHash("sha256");
    function* datasetLines() {
      for (let ordinal = 0; ordinal < chunkCount; ordinal += 1) {
        const rowsPath = path.join(rowsDirectory, rowChunkName(dataset.id, ordinal));
        const compressedRows = readFileSync(rowsPath);
        assert.deepEqual(
          [...compressedRows.subarray(0, 10)],
          [0x1f, 0x8b, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x02, 0xff],
          `${dataset.id}:${ordinal}: canonical gzip header independent of Python and host OS`,
        );
        const plainChunk = gunzipSync(compressedRows, { maxOutputLength: rowChunkMaxRawBytes });
        rowsHash.update(plainChunk);
        assert.ok(plainChunk.length > 0 && plainChunk.at(-1) === 0x0a, `${dataset.id}:${ordinal}: newline finale`);
        assert.ok(
          plainChunk.length <= rowChunkMaxRawBytes,
          `${dataset.id}:${ordinal}: chunk raw oltre 2 MiB`,
        );
        const lines = plainChunk.toString("utf8").slice(0, -1).split("\n");
        assert.equal(
          lines.length,
          Math.min(rowChunkRows, dataset.expected.rows - ordinal * rowChunkRows),
          `${dataset.id}:${ordinal}: cardinalità chunk`,
        );
        yield* lines;
      }
    }
    let sourceRow = 0;
    let rowsWithPublicSource = 0;
    let redactions = 0;
    const rowIds = new Set();
    const expectedCellFieldSet = new Set(receipt.source.headers);
    assert.equal(expectedCellFieldSet.size, receipt.source.headers.length, `${dataset.id}: header duplicati`);
    for (const line of datasetLines()) {
      const row = JSON.parse(line);
      sourceRow += 1;
      assertExactFields(row, publicRowFields, dataset.id, sourceRow, "row");
      assert.equal(row.sourceRow, sourceRow, `${dataset.id}: sourceRow ${sourceRow}`);
      assert.match(row.sourceRowSha256, /^[a-f0-9]{64}$/);
      assert.equal(
        row.id,
        `row-${sha256(`${dataset.id}:${sourceRow}:${row.sourceRowSha256}`).slice(0, 24)}`,
      );
      assert.ok(!rowIds.has(row.id), `${dataset.id}: duplicate row id ${row.id}`);
      rowIds.add(row.id);
      assert.equal(row.evidenceLabel, dataset.evidenceLabel);
      assertExactFields(row.cells, expectedCellFieldSet, dataset.id, sourceRow, "cells");
      assertNoInternalProvenance(row.cells, `${dataset.id}:${sourceRow}`);

      for (const privateField of dataset.privateFields) {
        assert.ok(
          row.cells[privateField] === null || row.cells[privateField] === "",
          `${dataset.id}:${sourceRow}: private field ${privateField}`,
        );
        if (row.cells[privateField] === null) {
          assert.ok(
            row.redactions.some(
              (redaction) => redaction.field === privateField
                && redaction.reason === "personal-identifier",
            ),
            `${dataset.id}:${sourceRow}: missing private-field redaction receipt`,
          );
        }
      }

      assert.ok(Array.isArray(row.sourceUrls), `${dataset.id}:${sourceRow}: sourceUrls non è un array`);
      for (let index = 1; index < row.sourceUrls.length; index += 1) {
        assert.ok(row.sourceUrls[index - 1] < row.sourceUrls[index], `${dataset.id}:${sourceRow}: URL duplicati o non ordinati`);
      }
      for (const sourceUrl of row.sourceUrls) {
        assertPublicUrlSafe(sourceUrl, `${dataset.id}:${sourceRow}`);
      }
      if (row.sourceUrls.length > 0) {
        rowsWithPublicSource += 1;
      }
      for (const redaction of row.redactions) {
        assertExactFields(redaction, redactionFields, dataset.id, sourceRow, "redaction");
        assert.ok(receipt.source.headers.includes(redaction.field));
        assert.ok(
          [
            "personal-identifier",
            "private-value-copy",
            "credential",
            "internal-path",
            "internal-process-name",
            "unsafe-url",
          ].includes(redaction.reason),
        );
      }
      redactions += row.redactions.length;
    }
    assert.equal(sourceRow, receipt.publication.publicRows, `${dataset.id}: cardinalità JSONL`);
    assert.equal(rowsHash.digest("hex"), receipt.rowsSha256);
    assert.equal(receipt.publication.rowsWithPublicSource, rowsWithPublicSource);
    assert.equal(receipt.publication.redactions, redactions);
    t.diagnostic(`Corpus ${dataset.id}: ${sourceRow} righe, ${((performance.now() - datasetStarted) / 1000).toFixed(2)}s`);
  }

  assert.deepEqual(
    {
      catalogOnlyRows,
      datasets: spec.datasets.length,
      derivedOnlyRows,
      publicRows,
      sourceBytes,
      sourceRows,
    },
    expectedTotals,
  );
  assert.equal(sourceRows, publicRows + catalogOnlyRows + derivedOnlyRows);
});
