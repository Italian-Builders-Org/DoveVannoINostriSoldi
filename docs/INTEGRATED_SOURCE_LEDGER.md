# Registro integrato di fonti e dataset

Questo documento descrive il rilascio pubblico completo del corpus integrato.
La prova canonica è `data/source-ledger/release-proof.json`: collega ricevuta
degli elementi, catalogo delle identità di fonte e 162 ricevute dataset.

## Contratto chiuso

| Livello | Totale | Equazione |
| --- | ---: | --- |
| Elementi inventariati | 51.303 | 46.438 file regolari + 4.860 hard link + 5 link simbolici |
| Identità di fonte | 34.071 | 32.578 pubblicate + 1.493 in quarantena |
| Occorrenze di fonte | 262.618 | tutte associate a una delle 34.071 identità |
| Dataset correnti | 162 | 140 interrogabili + 19 `catalog-only` + 3 `derived-only` |
| Righe sorgente | 21.113.337 | 8.130.991 pubbliche + 12.979.505 `catalog-only` + 2.841 `derived-only` |
| Byte delle sorgenti selezionate | 4.033.501.190 | somma dei byte impegnati nelle 162 ricevute |

La quarantena del catalogo non elimina l'identità: conserva ID opaco,
classificazione, occorrenze e motivo, ma non il valore privato o non sicuro.
Le 8.130.991 righe della proiezione pubblica restano invece interrogabili anche
quando la risorsa dichiara `licenseStatus: not-declared`; questo stato è un
caveat di riuso, non un filtro di pubblicazione. Quattro insiemi Consip, che
totalizzano 1.032.426 unità sorgente, hanno licenza verificata CC BY 4.0;
3.867 righe sono interrogabili e lo snapshot strutturato restante è
`catalog-only`. Le sue
1.028.559 unità fisiche comprendono 1.028.557 record validi e 2 frammenti
malformati preservati, non trasformati in record.
Il dataset `salute-posti-letto-2023` dichiara IODL 2.0 nella scheda ministeriale.
Le tre serie `istat-misura-comune-*` conservano `not-declared` per il singolo
asset e il riferimento alle condizioni generali ISTAT. [Contratto e
riproduzione](ISTAT_MISURA_COMUNE.md): 23.688 righe comunali, 2014–2024,
proiettate dalle celle del workbook ufficiale; non sono importi monetari.
Il dataset `mim-scuole-statali-comuni` aggiunge 6.648 righe comunali alla
release precedente (87 dataset, 840.160 righe pubbliche): conteggi di codici
marcati come sedi nell'anagrafe MIM 2026/27, IODL 2.0, raccordati a ISTAT
tramite le identità MEF (CC BY 3.0 IT). [Contratto e riproduzione](MIM_SCHOOL_SERVICES.md).
Il dataset `ted-avvisi-italia-2026-08` aggiunge 2.825 avvisi TED, con almeno
un committente in Italia e pubblicazione ad agosto 2026. Riuso degli avvisi
GUUE verificato; nessuna somma o join con ANAC. [Contratto e riproduzione](TED_NOTICES.md).
Il dataset `ted-bandi-aperti-italia-2026-10` aggiunge 1.707 avvisi TED con
scadenza presentazione offerte non precedente al 23 ottobre 2026 e almeno un
committente in Italia: bandi/consultazioni, non aggiudicazioni ANAC né ordini
MePA. [Contratto e riproduzione](TED_BANDI_APERTI.md).
Il dataset `consip-bandi-gare-programma-2026` aggiunge 1.839 righe dal CSV
bandiegare2026 su dati.consip.it (CC BY 4.0): metadati di iniziative/lotti del
programma Consip, distinti dalla bacheca live MePA. [Contratto e riproduzione](TED_BANDI_APERTI.md).
Il dataset `pnrr-progetti` aggiunge 291.398 registrazioni nazionali ReGiS,
con 285.992 CUP validi distinti e localizzazioni collegate esattamente.
Finanziamenti e pagamenti restano distinti. [Contratto e riproduzione](PNRR_PROJECTS.md).
I dataset `istat-economia-non-osservata-componenti` e
`istat-economia-sommersa-branche` aggiungono 728 righe dalle Tavole 1 e 3
ISTAT, 2011-2023. Valori, percentuali e denominatori restano distinti; sono
stime di contabilità nazionale, non evasione accertata.
`istat-economia-non-osservata-territori` aggiunge 108 righe dalla Tav. 6 dei
Conti economici territoriali (anno 2023): percentuali di incidenza sul valore
aggiunto per regioni, province autonome, Italia e ripartizioni pubblicate.
[Contratto e riproduzione](ISTAT_ECONOMIA_NON_OSSERVATA.md).
`mef-patrimonio-beni-2023` e `mef-patrimonio-contratti-2023` aggiungono
161.746 righe aggregate per ente dal censimento MEF degli immobili pubblici
(rilascio 2023, Comuni ed enti ERP). Titolo, stato d'uso e tipi di detenzione
restano distinti; il canone è contrattuale. `mef-patrimonio-adempimento-2023`
aggiunge 7.977 righe, una per Comune o ente ERP del file di adempimento dello
stesso rilascio; `mef-patrimonio-fabbricati-fermi-2023` aggiunge 25.235 righe che
contano per Comune, ente, stato d'uso e tipologia 133.293 fabbricati fermi.
[Contratto e riproduzione](MEF_PATRIMONIO_IMMOBILIARE.md).
`rgs-spesa-statale-regionalizzata-2020`, `-2021` e `-2022` aggiungono 59.488
righe dal record RGS `SRS_SPE_BIL_SPESR_001`, un dataset per esercizio: spesa
del Bilancio dello Stato per territorio destinatario, con Italia, ripartizioni
e Regioni come livelli sovrapposti da non sommare. Ogni anno riconcilia il
totale nazionale con Regioni e ripartizioni entro un milione di euro.
Gli esercizi dal 2008 al 2013 aggiungono altre 122.400 righe della stessa serie,
un dataset per anno (`rgs-spesa-statale-regionalizzata-2008` … `-2013`), con un
proprio lock e gli stessi controlli.
Gli esercizi dal 2014 al 2019 completano la serie con altre 116.804 righe
(`rgs-spesa-statale-regionalizzata-2014` … `-2019`).
[Contratto e riproduzione](DATA_SOURCES.md#spesa-del-bilancio-dello-stato-per-territorio-destinatario-2008-2022).
`rgs-spesa-statale-regionalizzata-consolidata`, `-enti` e `-fondi` aggiungono
4.992 righe, 1.664 per serie, dalle serie RGS `SRS_SPE_PAR_SPESR_001`,
`SRS_SPE_PAR_SPENT_001` e `SRS_SPE_PAR_SPFON_001`: un dataset per serie con gli
esercizi dal 2008 al 2023. La spesa consolidata è Bilancio dello Stato + Enti +
Fondi oggetto della pubblicazione, quote regionalizzate; l'ETL lo verifica per
ogni anno e territorio entro 0,15 milioni e si ferma se l'identità non torna.
[Contratto e riproduzione](DATA_SOURCES.md#spesa-statale-consolidata-enti-e-fondi-per-territorio-2008-2023).
`rgs-conto-annuale-occupazione-tipologia-2010-2024` aggiunge 575 righe dal
Conto Annuale RGS su OpenBDAP (serie `PCA_OCC_DIP_TENT_001`, CC BY 3.0): una
riga per anno e tipo di istituzione, con il personale al 31 dicembre e il
lavoro flessibile in unità annue, da non sommare fra loro. Sul 2020 l'ETL
ricalcola i totali dal file per ente e li riscontra con lo snapshot DFP;
si ferma se compare uno scarto non dichiarato.
[Contratto e riproduzione](CONTO_ANNUALE.md#occupazione-per-tipo-di-istituzione-2010-2024).
`rgs-conto-annuale-occupazione-ente-2010-2024` aggiunge 153.121 righe dalla
serie per ente della stessa rilevazione (`PCA_OCC_DIP_ENTE_001`, CC BY 3.0):
una riga per anno e istituzione. Per ogni anno l'ETL somma le righe per tipo e
si ferma se non ridanno la serie per tipo; i 15 CSV originali non sono
versionati e sono vincolati per byte e SHA-256.
[Contratto e riproduzione](CONTO_ANNUALE.md#occupazione-per-istituzione-2010-2024).
Il catalogo pubblico delle fonti occupa 9.286.646 byte e ha SHA-256
`bd28e08c84f5f99f127a7e350b0268314c90f9290881803140f20d6c2662448f`.

## Tutti i dataset

`Righe/unità` è il conteggio canonico della sorgente selezionata. Coincide con i
record strutturati salvo i casi dichiarati che preservano frammenti fisici.
`Pubbliche` indica le righe interrogabili. `Fonti` conta le righe con almeno un
collegamento puntuale pubblicabile. Gli stati e le etichette sono riportati con i valori canonici
usati dalle API. Il catalogo conserva anche titolare, periodo, date disponibili,
ultimo controllo, frequenza e portali canonici. Dove questi metadati non sono
presenti, lo stato resta esplicitamente non disponibile; la ricevuta del dataset
fornisce comunque un percorso di provenienza verificabile.

| ID | Titolo | Dominio | Righe/unità | Pubbliche | Fonti | Stato | Evidenza | Licenza |
| --- | --- | --- | ---: | ---: | ---: | --- | --- | --- |
| `ade-cinque-per-mille-territori-2024` | 5 per mille AF 2024 · territorio degli enti | public-revenue | 22 | 22 | 22 | rows | documented-fact | verified-open-cad-art52-cc-by-4.0 |
| `ade-immobili-prelievo-2015-2024` | AdE · prelievo fiscale sugli immobili 2015-2024 | public-revenue | 180 | 180 | 180 | rows | documented-fact | verified-open-cc-by-3.0-it |
| `ade-immobili-tabelle-2026` | AdE · tabelle «Immobili in Italia 2026» (API) | territory | 3.033 | 3.033 | 3.033 | rows | documented-fact | verified-open-cc-by-3.0-it |
| `ade-immobili-utilizzo-provincia-2023` | AdE · utilizzo immobiliare per provincia 2023 | territory | 16.632 | 16.632 | 16.632 | rows | documented-fact | verified-open-cc-by-3.0-it |
| `affidamenti-diretti` | Affidamenti diretti | procurement | 6.506 | 6.506 | 6.501 | rows | documented-fact | not-declared |
| `affitti-immobili` | Affitti e immobili | operations | 1.172 | 1.172 | 1.169 | rows | documented-fact | not-declared |
| `arera-entrate-2024-2025` | ARERA · entrate e contributi 2024-2025 | public-revenue | 54 | 54 | 54 | rows | documented-fact | verified-open-cc-by-sa-4.0 |
| `arera-spese-2024-2025` | ARERA · spese per titolo 2024-2025 | operations | 6 | 6 | 6 | rows | documented-fact | verified-open-cc-by-sa-4.0 |
| `auto-welfare` | Auto e welfare | operations | 153 | 153 | 128 | rows | documented-fact | not-declared |
| `benchmark-consulenze` | Benchmark consulenze | benchmarks | 56 | 0 | 52 | catalog-only | needs-explanation | not-declared |
| `benchmark-contratti` | Benchmark contratti | benchmarks | 11 | 0 | 11 | catalog-only | needs-explanation | not-declared |
| `benchmark-istituzioni` | Benchmark istituzionali | benchmarks | 23 | 0 | 23 | catalog-only | needs-explanation | not-declared |
| `buchi-organico` | Documenti sull'organico non reperiti | transparency | 850 | 850 | 850 | rows | missing-data | not-declared |
| `buchi-trasparenza` | Buchi di trasparenza rilevati | transparency | 258 | 258 | 246 | rows | missing-data | not-declared |
| `c8-a` | Working set C8 A | candidate-batches | 1.835 | 0 | 1.835 | catalog-only | needs-explanation | not-declared |
| `c8-b` | Working set C8 B | candidate-batches | 492 | 0 | 492 | catalog-only | needs-explanation | not-declared |
| `c8-c` | Working set C8 C | candidate-batches | 508 | 0 | 508 | catalog-only | needs-explanation | not-declared |
| `c8-d` | Working set C8 D | candidate-batches | 309 | 0 | 309 | catalog-only | needs-explanation | not-declared |
| `campagne-pubblicita` | Campagne e pubblicità | operations | 94 | 94 | 94 | rows | documented-fact | not-declared |
| `capitoli-consulenze` | Capitoli per consulenze | consultancies | 224 | 224 | 224 | rows | documented-fact | not-declared |
| `capitoli-consulenze-copertura` | Copertura dei capitoli consulenze | transparency | 42 | 42 | 42 | rows | missing-data | not-declared |
| `cataloghi-url-supplementari` | Cataloghi URL supplementari | sources | 109 | 0 | 0 | catalog-only | documented-fact | not-declared |
| `catalogo-url-trasparenza` | Catalogo URL Amministrazione Trasparente | sources | 1.240 | 1.240 | 1.239 | source-index | documented-fact | not-declared |
| `cdp-compensi-sedi` | Compensi e sedi CDP | operations | 57 | 57 | 57 | rows | documented-fact | not-declared |
| `cig-aggiudicatari-extra` | CIG e aggiudicatari: lotti supplementari | procurement | 2.391 | 2.391 | 2.390 | rows | documented-fact | not-declared |
| `cig-autorita` | CIG di autorità | procurement | 1.047 | 1.047 | 1.047 | rows | documented-fact | not-declared |
| `cig-ministeri` | CIG di ministeri e Presidenza | procurement | 14.824 | 14.824 | 14.823 | rows | documented-fact | not-declared |
| `collaboratori-extra` | Collaboratori aggiuntivi | consultancies | 137 | 137 | 137 | rows | documented-fact | not-declared |
| `collaboratori-frammenti` | Frammenti collaboratori supplementari | appointments | 626 | 0 | 626 | catalog-only | documented-fact | not-declared |
| `comparazione-ue` | Confronti UE sul personale | personnel | 127 | 0 | 125 | catalog-only | needs-explanation | not-declared |
| `comparazione-ue-staff-funzioni` | Confronti UE per funzione | personnel | 26 | 0 | 26 | catalog-only | needs-explanation | not-declared |
| `consip-bandi-gare-programma-2026` | Bandi e gare Consip · programma · 2026 | procurement | 1.839 | 1.839 | 1.839 | rows | documented-fact | verified-open-cc-by-4.0 |
| `consip-contratti-riconciliati` | Contratti Consip riconciliati | procurement | 3.669 | 3.669 | 0 | rows | documented-fact | not-declared |
| `consip-ranking` | Ranking derivato Consip | procurement | 1 | 0 | 0 | derived-only | needs-explanation | not-declared |
| `consip-snapshot-strutturati` | Snapshot strutturati Consip | procurement | 1.028.559 | 0 | 0 | catalog-only | documented-fact | verified-open-cc-by-4.0 |
| `consip-winners-2024` | Aggiudicatari Consip 2024 | procurement | 389 | 389 | 0 | rows | documented-fact | verified-open-cc-by-4.0 |
| `consip-winners-2025` | Aggiudicatari Consip 2025 | procurement | 1.884 | 1.884 | 0 | rows | documented-fact | verified-open-cc-by-4.0 |
| `consip-winners-2026` | Aggiudicatari Consip 2026 | procurement | 1.594 | 1.594 | 0 | rows | documented-fact | verified-open-cc-by-4.0 |
| `consulenze-legali` | Consulenze legali | consultancies | 352 | 352 | 352 | rows | documented-fact | not-declared |
| `consulenze-pnrr` | Consulenze PNRR | consultancies | 213 | 213 | 213 | rows | documented-fact | not-declared |
| `corte-conti` | Atti della Corte dei conti | oversight | 93 | 93 | 93 | rows | documented-fact | not-declared |
| `cv-incarichi` | CV e incarichi | consultancies | 139 | 0 | 119 | catalog-only | needs-explanation | not-declared |
| `eurostat-disuguaglianza-redditi` | Disuguaglianza del reddito · Italia · EU-SILC 2014-2025 | social-conditions | 24 | 24 | 24 | rows | documented-fact | verified-open-eu-reuse |
| `eventi-convegni` | Eventi e convegni | operations | 109 | 109 | 109 | rows | documented-fact | not-declared |
| `fuori-consip` | Contratti da rendere comparabili | procurement | 207 | 207 | 206 | rows | needs-explanation | not-declared |
| `gruppi-vincitori` | Gruppi e fornitori | procurement | 27 | 0 | 17 | catalog-only | needs-explanation | not-declared |
| `incarichi-nominativi-buchi-copertura` | Incarichi: sezioni non reperite | transparency | 5 | 5 | 5 | rows | missing-data | not-declared |
| `incarichi-nominativi-buchi-riga` | Incarichi: righe con copertura incompleta | transparency | 1.186 | 1.186 | 1.185 | rows | missing-data | not-declared |
| `incarichi-nominativi-shard` | Incarichi nominativi: fonti estese | appointments | 39.685 | 39.685 | 39.685 | rows | documented-fact | not-declared |
| `indennita-organi` | Indennità degli organi | personnel | 131 | 131 | 131 | rows | documented-fact | not-declared |
| `indice-enti` | Indice degli enti | entities | 170 | 170 | 12 | source-index | documented-fact | not-declared |
| `istat-economia-non-osservata-componenti` | ISTAT · economia non osservata · componenti nazionali | benchmarks | 104 | 104 | 104 | rows | documented-fact | verified-open-cc-by-4.0 |
| `istat-economia-non-osservata-territori` | ISTAT · economia non osservata · incidenza territoriale 2023 | benchmarks | 108 | 108 | 108 | rows | documented-fact | verified-open-cc-by-4.0 |
| `istat-economia-sommersa-branche` | ISTAT · economia sommersa · incidenza per branca | benchmarks | 624 | 624 | 624 | rows | documented-fact | verified-open-cc-by-4.0 |
| `istat-misura-comune-dipendenza-anziani` | A misura di Comune · Indice di dipendenza anziani | demography | 7.896 | 7.896 | 0 | rows | documented-fact | not-declared |
| `istat-misura-comune-dipendenza-strutturale` | A misura di Comune · Indice di dipendenza strutturale | demography | 7.896 | 7.896 | 0 | rows | documented-fact | not-declared |
| `istat-misura-comune-vecchiaia` | A misura di Comune · Indice di vecchiaia | demography | 7.896 | 7.896 | 0 | rows | documented-fact | not-declared |
| `mef-patrimonio-adempimento-2023` | MEF · adempimento 2023 del censimento immobili · Comuni ed enti ERP | entities | 7.977 | 7.977 | 7.977 | rows | documented-fact | verified-open-cc-by-4.0 |
| `mef-patrimonio-beni-2023` | MEF · patrimonio immobiliare dei Comuni e degli enti ERP · beni per stato d'uso 2023 | entities | 140.712 | 140.712 | 140.712 | rows | documented-fact | verified-open-cc-by-4.0 |
| `mef-patrimonio-contratti-2023` | MEF · beni di Comuni ed enti ERP dati a terzi · contratti e canoni dichiarati 2023 | entities | 21.034 | 21.034 | 21.034 | rows | documented-fact | verified-open-cc-by-4.0 |
| `mef-patrimonio-fabbricati-fermi-2023` | MEF · fabbricati fermi per Comune del censimento immobili 2023 · Comuni ed enti ERP | entities | 25.235 | 25.235 | 25.235 | rows | documented-fact | verified-open-cc-by-4.0 |
| `mim-scuole-statali-comuni` | Scuole statali · sedi per Comune | education | 6.648 | 6.648 | 0 | rows | documented-fact | verified-open-iodl-2.0 |
| `missioni` | Capitoli per missioni e trasferte | operations | 618 | 618 | 618 | rows | documented-fact | not-declared |
| `missioni-cdp` | Missioni degli organi di Cassa Depositi e Prestiti | operations | 6 | 6 | 6 | rows | documented-fact | not-declared |
| `missioni-cdp-buchi` | Missioni CDP: documenti mancanti | transparency | 8 | 8 | 7 | rows | missing-data | not-declared |
| `nominativi-incarichi` | Incarichi nominativi | consultancies | 1.633 | 1.633 | 1.633 | rows | documented-fact | not-declared |
| `openbdap-capitoli-2024-2026` | Capitoli OpenBDAP 2024–2026 | state-accounts | 17.792 | 17.792 | 17.792 | rows | documented-fact | not-declared |
| `openbdap-consulenze-ce` | Consulenze OpenBDAP per categoria economica | appointments | 605 | 605 | 605 | rows | documented-fact | not-declared |
| `openbdap-personale-piani-gestione` | Personale OpenBDAP per piano di gestione | personnel | 5.556 | 5.556 | 5.556 | rows | documented-fact | not-declared |
| `opencup-census-window` | Finestra di riconciliazione CUP | projects | 5 | 0 | 5 | catalog-only | needs-explanation | not-declared |
| `opencup-metadati` | Metadati OpenCUP | sources | 91 | 0 | 0 | catalog-only | documented-fact | not-declared |
| `opencup-progetti-bulk` | Progetti OpenCUP: archivio bulk | projects | 11.942.784 | 0 | 0 | catalog-only | documented-fact | not-declared |
| `opencup-soggetti` | Soggetti titolari OpenCUP | projects | 54.323 | 54.323 | 0 | rows | documented-fact | not-declared |
| `opencup-trend-area-soggetto` | Trend OpenCUP per area e soggetto | projects | 984 | 0 | 0 | catalog-only | documented-fact | not-declared |
| `partecipate-at-focus` | Partecipate: ingressi Amministrazione Trasparente | transparency | 32 | 32 | 31 | source-index | documented-fact | not-declared |
| `partecipate-statali-focus` | Partecipate statali: focus | participations | 155 | 155 | 155 | rows | documented-fact | not-declared |
| `partecipate-statali-perimetro` | Partecipate statali: perimetro arricchito | participations | 28 | 0 | 28 | derived-only | documented-fact | not-declared |
| `parti-atti` | Soggetti negli atti | evidence | 159.493 | 159.493 | 159.493 | rows | documented-fact | not-declared |
| `personale` | Personale degli enti | personnel | 247 | 247 | 245 | rows | documented-fact | not-declared |
| `pnrr-progetti` | PNRR · catalogo nazionale dei progetti · 13 giugno 2026 | cohesion | 291.398 | 291.398 | 291.398 | rows | documented-fact | verified-open-cc-by-4.0 |
| `problemi-trasparenza` | Documenti e sezioni non reperiti | transparency | 291 | 291 | 287 | rows | missing-data | not-declared |
| `procurement-affidamenti-c1-extra` | Affidamenti diretti C1 supplementari | procurement | 185 | 185 | 185 | rows | documented-fact | not-declared |
| `procurement-atti-mimit` | Atti di acquisto MIMIT | procurement | 5.789 | 5.789 | 5.789 | rows | documented-fact | not-declared |
| `procurement-difesa-direzioni` | Procedure delle direzioni della Difesa | procurement | 122 | 122 | 122 | rows | documented-fact | not-declared |
| `procurement-difesa-procedimenti` | Procedimenti TERRARM | procurement | 27 | 27 | 27 | rows | documented-fact | not-declared |
| `procurement-indici-mimit` | Indice laterale bandi MIMIT | procurement | 2.794 | 0 | 2.794 | catalog-only | documented-fact | not-declared |
| `procurement-mimit-dork` | Atti MIMIT supplementari | procurement | 27 | 27 | 27 | rows | documented-fact | not-declared |
| `procurement-partecipate` | Affidamenti delle partecipate | procurement | 11.115 | 11.115 | 11.115 | rows | documented-fact | not-declared |
| `rgs-conto-annuale-costo-2020` | Conto Annuale · costo del lavoro PA · 2020 | personnel | 244.566 | 244.566 | 244.566 | rows | documented-fact | verified-open-cc-by-4.0 |
| `rgs-conto-annuale-occupazione-ente-2010-2024` | Conto Annuale · occupazione per istituzione · 2010-2024 | personnel | 153.121 | 153.121 | 153.121 | rows | documented-fact | verified-open-cc-by-3.0 |
| `rgs-conto-annuale-occupazione-tipologia-2010-2024` | Conto Annuale · occupazione per tipo di istituzione · 2010-2024 | personnel | 575 | 575 | 575 | rows | documented-fact | verified-open-cc-by-3.0 |
| `rgs-conto-annuale-personale-2020` | Conto Annuale · personale PA · 2020 | personnel | 101.546 | 101.546 | 101.546 | rows | documented-fact | verified-open-cc-by-4.0 |
| `rgs-spesa-statale-regionalizzata-2008` | RGS · spesa statale regionalizzata 2008 | state-accounts | 20.352 | 20.352 | 20.352 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2009` | RGS · spesa statale regionalizzata 2009 | state-accounts | 20.400 | 20.400 | 20.400 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2010` | RGS · spesa statale regionalizzata 2010 | state-accounts | 20.296 | 20.296 | 20.296 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2011` | RGS · spesa statale regionalizzata 2011 | state-accounts | 20.712 | 20.712 | 20.712 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2012` | RGS · spesa statale regionalizzata 2012 | state-accounts | 20.248 | 20.248 | 20.248 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2013` | RGS · spesa statale regionalizzata 2013 | state-accounts | 20.392 | 20.392 | 20.392 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2014` | RGS · spesa statale regionalizzata 2014 | state-accounts | 20.168 | 20.168 | 20.168 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2015` | RGS · spesa statale regionalizzata 2015 | state-accounts | 20.356 | 20.356 | 20.356 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2016` | RGS · spesa statale regionalizzata 2016 | state-accounts | 20.428 | 20.428 | 20.428 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2017` | RGS · spesa statale regionalizzata 2017 | state-accounts | 18.816 | 18.816 | 18.816 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2018` | RGS · spesa statale regionalizzata 2018 | state-accounts | 18.328 | 18.328 | 18.328 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2019` | RGS · spesa statale regionalizzata 2019 | state-accounts | 18.708 | 18.708 | 18.708 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2020` | RGS · spesa statale regionalizzata 2020 | state-accounts | 19.356 | 19.356 | 19.356 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2021` | RGS · spesa statale regionalizzata 2021 | state-accounts | 19.872 | 19.872 | 19.872 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-2022` | RGS · spesa statale regionalizzata 2022 | state-accounts | 20.260 | 20.260 | 20.260 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-consolidata` | RGS · spesa statale regionalizzata consolidata 2008-2023 | state-accounts | 1.664 | 1.664 | 1.664 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-enti` | RGS · spesa regionalizzata degli enti 2008-2023 | state-accounts | 1.664 | 1.664 | 1.664 | rows | documented-fact | not-declared |
| `rgs-spesa-statale-regionalizzata-fondi` | RGS · spesa regionalizzata attraverso i fondi 2008-2023 | state-accounts | 1.664 | 1.664 | 1.664 | rows | documented-fact | not-declared |
| `rimborsi-spese` | Rimborsi spese | operations | 21 | 21 | 21 | rows | documented-fact | not-declared |
| `rimborsi-spese-buchi` | Rimborsi spese: copertura mancante | transparency | 14 | 14 | 11 | rows | missing-data | not-declared |
| `rinnovi-proroghe` | Rinnovi e proroghe | procurement | 440 | 440 | 440 | rows | needs-explanation | not-declared |
| `salute-classificazione-cnd` | Dispositivi medici · classificazione CND · 2026-09-01 | health | 11.115 | 11.115 | 0 | rows | documented-fact | verified-open-iodl-2.0 |
| `salute-dispositivi-bdrdm` | Dispositivi medici · anagrafica BD/RDM · 2026-09-14 | health | 2.416.708 | 2.416.708 | 0 | rows | documented-fact | verified-open-iodl-2.0 |
| `salute-posti-letto-2023` | Posti letto per Regione e disciplina · 2023 | health | 1.019 | 1.019 | 0 | rows | documented-fact | verified-open-iodl-2.0 |
| `salute-spesa-dispositivi-2018` | Dispositivi medici · spesa rilevata per azienda sanitaria · 2018 | health | 718.808 | 718.808 | 0 | rows | documented-fact | verified-open-iodl-2.0 |
| `salute-spesa-dispositivi-2019` | Dispositivi medici · spesa rilevata per azienda sanitaria · 2019 | health | 768.233 | 768.233 | 0 | rows | documented-fact | verified-open-iodl-2.0 |
| `salute-spesa-dispositivi-2020` | Dispositivi medici · spesa rilevata per azienda sanitaria · 2020 | health | 787.845 | 787.845 | 0 | rows | documented-fact | verified-open-iodl-2.0 |
| `salute-spesa-dispositivi-2021` | Dispositivi medici · spesa rilevata per azienda sanitaria · 2021 | health | 846.878 | 846.878 | 0 | rows | documented-fact | verified-open-iodl-2.0 |
| `segnalazioni` | Segnali da verificare | evidence | 168 | 168 | 168 | rows | needs-explanation | not-declared |
| `segnalazioni-card` | Righe preparatorie per schede | evidence | 2.812 | 0 | 2.812 | derived-only | needs-explanation | not-declared |
| `segnalazioni-parti` | Soggetti collegati alle segnalazioni | evidence | 164 | 164 | 0 | rows | needs-explanation | not-declared |
| `siope-inventario-enti` | SIOPE: inventario enti | public-spending | 201 | 201 | 0 | rows | documented-fact | not-declared |
| `siope-uscite-asl` | SIOPE: pagamenti delle ASL | public-spending | 334.479 | 334.479 | 0 | rows | documented-fact | not-declared |
| `siope-uscite-citta-metropolitane` | SIOPE: pagamenti delle Città metropolitane | public-spending | 56.188 | 56.188 | 0 | rows | documented-fact | not-declared |
| `siope-uscite-province` | SIOPE: pagamenti delle Province | public-spending | 270.194 | 270.194 | 0 | rows | documented-fact | not-declared |
| `siope-uscite-regioni` | SIOPE: pagamenti delle Regioni | public-spending | 150.088 | 150.088 | 0 | rows | documented-fact | not-declared |
| `sisma-2016-aiuti-imprese` | Sisma 2016 · aiuti alle imprese nel Registro nazionale | public-spending | 361 | 361 | 361 | rows | documented-fact | not-declared |
| `sisma-2016-avanzamento-opere` | Sisma 2016 · fase delle opere pubbliche, 2025 e 2026 a confronto | public-spending | 3.667 | 3.667 | 3.667 | rows | documented-fact | not-declared |
| `sisma-2016-contratti` | Sisma 2016 · contratti ANAC, una riga per CIG (2016-2026) | procurement | 13.505 | 13.505 | 13.505 | rows | documented-fact | not-declared |
| `sisma-2016-cup-cig` | Sisma 2016 · collegamenti CUP–CIG | procurement | 14.204 | 14.204 | 14.204 | rows | documented-fact | not-declared |
| `sisma-2016-emergenza-lazio` | Sisma 2016 · spesa per l'emergenza nel Lazio (2016-2019) | public-spending | 17 | 17 | 17 | rows | documented-fact | not-declared |
| `sisma-2016-enti-attuatori` | Sisma 2016 · anagrafica enti attuatori (IPA) | public-spending | 357 | 357 | 357 | rows | documented-fact | not-declared |
| `sisma-2016-fonti-contratti` | Sisma 2016 · fonti di finanziamento dichiarate nei contratti | procurement | 2.580 | 2.580 | 2.580 | rows | documented-fact | not-declared |
| `sisma-2016-gare` | Sisma 2016 · gare e aggiudicazioni BDAP-MOP / ANAC (2016-2026) | procurement | 8.163 | 8.163 | 8.163 | rows | documented-fact | not-declared |
| `sisma-2016-nextappennino` | Sisma 2016 · NextAppennino, domande nelle graduatorie | public-spending | 2.123 | 2.123 | 2.123 | rows | documented-fact | not-declared |
| `sisma-2016-opencoesione` | Sisma 2016 · progetti OpenCoesione nei Comuni del sisma | cohesion | 2.281 | 2.281 | 2.281 | rows | documented-fact | not-declared |
| `sisma-2016-opencup` | Sisma 2016 · schede OpenCUP collegate | public-spending | 3.458 | 3.458 | 3.458 | rows | documented-fact | not-declared |
| `sisma-2016-ordinanze` | Sisma 2016 · ordinanze e atti commissariali (catalogo) | public-spending | 416 | 416 | 416 | rows | documented-fact | not-declared |
| `sisma-2016-pagamenti-cup` | Sisma 2016 · pagamenti SAL BDAP-MOP per CUP (2017-2026) | public-spending | 2.371 | 2.371 | 2.371 | rows | documented-fact | not-declared |
| `sisma-2016-pnrr-cratere` | Sisma 2016 · progetti PNRR/ReGiS localizzati nei comuni del cratere | public-spending | 16.994 | 16.994 | 16.994 | rows | documented-fact | verified-open-cc-by-4.0 |
| `sisma-2016-privata-comune` | Sisma 2016 · ricostruzione privata per comune (31/05/2026) | public-spending | 429 | 429 | 429 | rows | documented-fact | not-declared |
| `sisma-2016-privata-regione` | Sisma 2016 · ricostruzione privata per regione (31/05/2026) | public-spending | 4 | 4 | 4 | rows | documented-fact | not-declared |
| `sisma-2016-protezione-civile` | Sisma 2016 · trasferimenti della Protezione Civile (2017-2024) | public-spending | 276 | 276 | 276 | rows | documented-fact | not-declared |
| `sisma-2016-pubblica-comune` | Sisma 2016 · ricostruzione pubblica per comune (30/04/2026) | public-spending | 350 | 350 | 350 | rows | documented-fact | not-declared |
| `sisma-2016-pubblica-fase` | Sisma 2016 · opere pubbliche per fase FA (30/04/2026) | public-spending | 13 | 13 | 13 | rows | documented-fact | not-declared |
| `sisma-2016-pubblica-opere` | Sisma 2016 · elenco opere pubbliche (30/04/2026) | public-spending | 3.667 | 3.667 | 3.667 | rows | documented-fact | not-declared |
| `sisma-2016-pubblica-regione` | Sisma 2016 · ricostruzione pubblica per regione (30/04/2026) | public-spending | 4 | 4 | 4 | rows | documented-fact | not-declared |
| `sisma-2016-quadro-fondi` | Sisma 2016 · quadro sintesi per canale di finanziamento | public-spending | 14 | 14 | 14 | rows | documented-fact | not-declared |
| `sisma-2016-riscontro-actionaid` | Sisma 2016 · riscontro ActionAid sulle opere pubbliche (30/04/2025) | public-spending | 3.542 | 3.542 | 3.542 | rows | documented-fact | not-declared |
| `sisma-2016-sospensioni` | Sisma 2016 · sospensioni dei lavori e dei servizi | procurement | 837 | 837 | 837 | rows | documented-fact | not-declared |
| `sisma-2016-stati-avanzamento` | Sisma 2016 · stati di avanzamento dei lavori (SAL) | procurement | 1.406 | 1.406 | 1.406 | rows | documented-fact | not-declared |
| `sisma-2016-subappalti` | Sisma 2016 · subappalti autorizzati | procurement | 1.445 | 1.445 | 1.445 | rows | documented-fact | not-declared |
| `sisma-2016-varianti` | Sisma 2016 · varianti ai contratti | procurement | 632 | 632 | 632 | rows | documented-fact | not-declared |
| `staff-funzioni` | Staff per funzione | personnel | 69 | 69 | 69 | rows | documented-fact | not-declared |
| `ted-avvisi-italia-2026-08` | Avvisi TED · committenti in Italia · agosto 2026 | procurement | 2.825 | 2.825 | 2.825 | rows | documented-fact | verified-open-eu-reuse |
| `ted-bandi-aperti-italia-2026-10` | Bandi TED aperti · committenti in Italia · ottobre 2026 | procurement | 1.707 | 1.707 | 1.707 | rows | documented-fact | verified-open-eu-reuse |
| `trasparenza-parchi-l38` | Trasparenza dei parchi nazionali | transparency | 300 | 300 | 258 | source-index | documented-fact | not-declared |
| `url-morti` | URL non raggiungibili | transparency | 98 | 98 | 98 | rows | missing-data | not-declared |
| `vincitori` | Aggregati fornitori e settori | procurement | 682 | 682 | 0 | rows | documented-fact | not-declared |
| `vincitori-cig` | Vincitori collegati ai CIG | procurement | 120 | 120 | 119 | rows | documented-fact | not-declared |

Il bulk OpenCUP contiene 11.942.784 record CSV reali. Il conteggio grezzo di
11.991.275 linee fisiche di dati è più alto di 48.491 perché alcuni campi
quotati contengono newline: quelle linee aggiuntive appartengono a record già
contati e non rappresentano altri progetti.

## Redazioni e fedeltà

La pipeline conserva le righe e distingue sempre stringa vuota, marker come
`n.d.` e zero osservato. Non promuove una data al primo gennaio a data esatta,
non somma pagamenti e previsioni e non unisce incarichi nominativi a capitoli
contabili.

Le redazioni sono parte del contratto, non modifiche silenziose. Nel rilascio
corrente le 194.304 redazioni dichiarate dalle ricevute coincidono con quelle
degli artefatti. Credenziali, cookie, sessioni, URL riservati, path locali,
riferimenti di processo e identificatori dichiarati privati vengono rimossi
prima del calcolo dell'hash pubblico della riga.

## Superfici pubbliche

- `/dati`: tutti i dataset del catalogo e i loro stati;
- `/dati/<id>` e `/api/dati/<id>`: ricerca e paginazione delle proiezioni interrogabili;
- `/fonti/copertura`: riconciliazione dei tre livelli del rilascio e metadati di
  fonte e freschezza per tutti i dataset;
- `/fonti/catalogo` e `/api/fonti/catalogo`: tutte le 34.071 identità;
- `/appalti`, `/incarichi`, `/spese`, `/controlli` e `/confronti`: anteprime
  concise di non più di tre percorsi pertinenti;
- `/appalti/dettaglio`, `/incarichi/dettaglio`, `/spese/operative` e
  `/trasparenza`: pagine-hub di espansione con tutti i percorsi del dominio e
  registro tecnico espandibile;
- 22 pagine tematiche sotto `/appalti`, `/incarichi`, `/spese`, `/controlli`,
  `/confronti` e `/trasparenza`: risultati, confini probatori, prime righe e
  collegamento al dataset completo;
- anteprime di superficie, fra cui quella di `/partecipazioni`, che mantiene
  primaria la vista nazionale MEF e conduce ai tre insiemi di approfondimento;
  pagine tematiche e anteprime rappresentano insieme ogni dataset del catalogo
  una sola volta (`tests/integrated-editorial.test.mjs`);
- MCP `spesa_pa_dettaglio`: lo stesso selettore pubblico con `code`, `query`,
  `limit` e `offset`.

Pagine, API e MCP delegano a `src/lib/integrated-public-view.ts`. Il loader
server-only verifica release, ricevute, hash, gzip canonico, schema, cardinalità
e URL prima di restituire una riga.

## Verifica riproducibile

I controlli offline non richiedono i percorsi privati:

```bash
python3 scripts/etl/source_corpus_intake.py --check
python3 scripts/etl/integrated_curated_datasets.py check
python3 scripts/etl/integrated_source_release.py --check
python3 -m unittest discover -s tests/etl
node --import ./scripts/ci/node-test-setup.mjs --test tests/integrated-curated-datasets.test.mjs \
  tests/integrated-source-public-view.test.mjs
```

Il controllo forte delle sorgenti storiche rilegge anche il contenitore con
`verify-source`; i percorsi e le mappe esatte non vengono committati. Gli import
successivi hanno source lock e comandi di riproduzione propri: le serie ISTAT
comunali sono verificabili dalle celle sorgente versionate o dall'XLSX originale;
i conteggi scolastici dalle celle MIM selezionate o dal CSV originale.
Il catalogo delle identità viene
ricostruito con una chiave HMAC
privata stabile, così gli ID pubblici sono riproducibili senza rendere
reversibili i valori in quarantena.

## Conto Annuale 2020

Le due distribuzioni DFP/RGS aggiungono 346.112 righe interrogabili, conservate
con la rispettiva granularità. Il raccordo usa anno e tipo/codice istituzione;
10.310 enti comuni non implicano coperture identiche.
[Contratto e verifiche offline](CONTO_ANNUALE.md).
