# Dati ufficiali: Società partecipate pubbliche (Issue #1072)

Questo pacchetto raccoglie i dati ufficiali, verificati e tracciabili relativi all'universo delle società e degli organismi partecipati dalle pubbliche amministrazioni italiane, con un affondo su 15 grandi partecipate analizzate direttamente dai PDF dei bilanci approvati e delle relative Note Integrative.

Ogni numero contenuto nei file JSON e CSV deriva esclusivamente da file ufficiali scaricati e letti alla data del 22 dicembre 2026. I campi non presenti o non verificabili con certezza nei documenti sono lasciati a `null`.

---

## Struttura dei file

- `manifest_fonti.json`: Elenco completo delle 115 fonti ufficiali (URL canonico, titolare, licenza, periodo di riferimento, data di accesso, SHA256 e caveat).
- `mef_partecipazioni_summary.json`: Statistiche aggregate e classifiche estratte dagli Open Data ufficiali del MEF (Dipartimento dell'Economia, rilevazione al 31/12/2023).
- `mef_perdite_ricorrenti_2019_2023.json`: Le 196 società in perdita in almeno 4 esercizi su 5 (2019-2023), con risultati annuali e pagamenti dichiarati dagli enti. Il perimetro riproduce esattamente la Tabella III.7 del Rapporto MEF (2.833 società, 26.491 partecipazioni).
- `corte_conti_referto.json`: Macro-indicatori estratti dall'ultimo referto organico della Corte dei conti sugli organismi partecipati (Sezione delle Autonomie, Delibera n. 10/SEZAUT/2024/FRG del 30 maggio 2024), ciascuno con riferimento esatto a tabella e pagina.
- `schede_note_integrative.json`: 15 schede strutturate estratte dai bilanci ufficiali (2023–2025) e dalle Note Integrative/Note esplicative, con sezione `provenance` completa (URL PDF, SHA256, pagine di riferimento e citazione testuale).
- `schede_note_integrative.csv`: Versione tabellare piatta delle 15 schede per consultazione rapida.
- `anac_consulenze_contratti.csv.gz` e `anac_consulenze_sintesi.json`: contratti di consulenza delle società a controllo pubblico non quotate (2019-2025) e relativi totali.
- `contenzioso_consulenze_bilanci.json`: 22 voci su fondi per cause, spese legali e consulenze in 9 dei 15 bilanci, con pagina e riga del documento.
- `gran_sasso_acqua_2020_2025.json` e `gran_sasso_acqua_incarichi.json`: sei bilanci consecutivi e tutti gli incarichi pubblicati da una delle società con perdite e pagamenti ricorrenti.
- `corte_conti_delibere_societa.json`: sette delibere delle Sezioni regionali su società del dataset, con citazione testuale.
- `scripts/`: Script Python usati per l'aggregazione MEF, l'ispezione dei PDF e la generazione dei dataset.

---

## Controllo indipendente del 22 dicembre 2026

- Riscaricati 13 dei 16 PDF (12 bilanci e il referto della Corte): SHA256 identico al manifest.
- Nei 12 bilanci, 110 importi su 115 compaiono alla lettera nel PDF. Quattro sono somme di voci presenti (ATM contributi, TPER debiti, Alia ricavi 2024 e 2023); per il quinto (Start Romagna, contributi) sono state ritrovate le due componenti.
- Il controllo prova che l'importo esiste nel documento, non che ogni voce sia classificata allo stesso modo tra società.
- **Da riverificare**: GTT, AVM e ATAM. I tre siti non hanno restituito il PDF durante il controllo, quindi le schede restano quelle della prima estrazione.
- Correzioni: patrimonio netto ABC 250,789 mln € (era il saldo dell'anno prima); codice fiscale AVM 03096680271 come nel censimento MEF; note su coperture perdite di ATAC e AMTAB e sul rischio aiuti di Stato di Abbanoa.
- Escluso da totali e classifiche MEF il valore della produzione 2023 di Curia Mercatorum (622 mld € alla fonte contro circa 0,57 mln € nel 2022). Il totale passa da 798,2 a 175,8 mld €.

**Limiti di confronto**: le schede mescolano anni (2023-2025), bilanci separati e consolidati, principi OIC e IFRS. Per ATM, TPER, Alia e SMAT `debiti_totali_eur` è il totale passività. Non usarle per una classifica diretta. Un fondo svalutazione è una stima di perdita, non un credito già perso.

---

## I tre pilastri di fonte

### 1. Open Data MEF: Censimento Partecipazioni Pubbliche (al 31/12/2023)
- **Fonte**: Ministero dell'Economia e delle Finanze, Dipartimento dell'Economia (licenza CC BY 4.0 IT).
- **Perimetro**: 53.656 righe di partecipazioni dichiarate da **8.360 amministrazioni socie uniche** in **7.979 organismi partecipati unici** (752.776 addetti dichiarati).
- **Dati chiave**:
  - Su 6.270 organismi con contabilità economico-patrimoniale (CO.E.P.) valorizzata, **1.404 chiudono in perdita (22,39%)** per **-1,71 miliardi €** di perdite complessive (4.401 in utile per +6,60 mld €, 465 con risultato zero, di cui 68 con risultato, produzione e patrimonio tutti a zero: probabile dato non comunicato, non un pareggio).
  - **1.581 società attive hanno zero addetti** e **1.100 società attive hanno più amministratori che dipendenti**.
  - **263 organismi** risultano in perdita per 3 anni consecutivi (2021–2023) e **290** in perdita per almeno 4 esercizi su 5 (2019–2023) su tutti gli organismi. Il dato ufficiale MEF, su un perimetro di società più stretto, è **196** su 2.833.
  - Oneri complessivi impegnati dalle PA verso le partecipate nel 2023: **21,45 miliardi €** (17,78 mld € pagati in conto competenza e 3,20 mld € in conto residui).
- **Caveat**: il CSV nazionale include sia partecipazioni locali sia grandi partecipate statali e quotate; nell'aggregazione per codice fiscale unico sono stati filtrati i valori nulli/zero lasciati vuoti da singoli soci minoritari. Per l'analisi editoriale delle società locali conviene usare le classifiche `top_25_perdite_non_quotate_2023` e `top_25_valore_produzione_non_quotate_2023`.

### 2. Corte dei conti: Relazione 2024 sugli organismi partecipati
- **Fonte**: Corte dei conti, Sezione delle Autonomie, *Gli organismi partecipati dagli enti territoriali e sanitari – Relazione 2024*, Deliberazione n. **10/SEZAUT/2024/FRG** del 30 maggio 2024 (370 pagine; dati 2019–2021 estratti dalla banca dati DT-MEF nel marzo 2024). È l'ultimo referto organico pubblicato dalla Sezione delle Autonomie sul tema al 22 dicembre 2026.
- **Dati chiave**:
  - **6.558 organismi censiti** dagli enti territoriali nel 2021 (4.255 società e 2.303 enti non societari; 5.353 attivi), più 129 degli enti sanitari; 632 Comuni su 7.904 (8%) risultano inadempienti alla rilevazione (Tab. 3/EETT, p. 202).
  - **Perdite societarie 2021**: 467 società a controllo pubblico in perdita per **-649,5 mln €** (perdita media 1,39 mln €, Tab. 14/EETT) e 363 non controllate in perdita per **-430,1 mln €** (Tab. 17/EETT). Tra le sole controllate in perdita, quelle di servizi strumentali perdono il **60,35%** del proprio valore della produzione (Tab. 15/EETT).
  - **Erogazioni dagli enti territoriali**: impegni saliti da 24,70 mld € (2019) a **25,96 mld € (2021)** (pagamenti 25,66 mld €), di cui 11,74 mld € per contratti di servizio, 13,65 mld € per trasferimenti/garanzie/altre spese, 194,6 mln € per aumenti di capitale non da ripiano perdite e 363,8 mln € per acquisizioni di quote (Tab. 34–35/EETT). Gli accantonamenti medi annui al fondo perdite partecipate per le controllate sono 263,4 mln € (Tab. 16/EETT).
  - **Crediti e debiti incrociati**: nelle società a controllo pubblico i crediti verso gli enti soci valgono **5,73 mld € (32,0% dei crediti totali)**, con un picco del **61,4% nel Lazio** (Tab. 13/EETT); sull'intero universo degli organismi partecipati i crediti verso gli enti soci arrivano a **7,98 mld €** e i debiti a **6,49 mld €** (Tab. 33/EETT).
  - **Affidamenti diretti vs gare**: su **18.821 affidamenti** nel 2021 (18,38 mld €), il **93,8% delle procedure (17.662)** e il **91,6% del valore (16,83 mld €)** avvengono tramite affidamento diretto/in house; solo il **5,1% delle procedure** (7,3% del valore, 1,34 mld €) passa da gara competitiva (Tab. 40/EETT).
  - **Criticità TUSP (art. 20)**: **936 società su 4.094 (22,86%)** presentano almeno una causa di razionalizzazione obbligatoria, tra cui 800 società senza dipendenti o con più amministratori che dipendenti (27,6%), 526 con fatturato medio sotto 500mila euro (21,6%) e 198 in perdita in almeno 4 anni su 5 (Tab. 20–23/EETT).

### 3. Bilanci ufficiali e Note Integrative: Perimetro di 15 grandi partecipate
Sono stati scaricati e analizzati 15 bilanci approvati (esercizi 2023–2025) distribuiti tra Nord, Centro, Sud e Isole su tre settori chiave: trasporto pubblico locale (10), servizio idrico integrato (3) e igiene urbana/rifiuti (2).

| Società | Area | Settore | Anno | Valore prod. / Ricavi | Utile / Perdita | Patrimonio netto | Debiti / Passività | Segnale chiave in Nota Integrativa |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| **ATAC S.p.A.** | Roma (Lazio) | TPL | 2024 | 955,8 mln € | +0,96 mln € | 511,9 mln € | 600,4 mln € | 276,3 mln € crediti netti v/Roma Capitale + **164,8 mln €** fondo svalutazione crediti verso lo stesso socio; 59,1% ricavi da CdS |
| **Gruppo ATM** | Milano (Lombardia) | TPL | 2025 | 1.335,9 mln € | +13,20 mln € | 1.195,4 mln € | 1.206,8 mln € | Benchmark solido (utile raddoppiato, 134,2 mln € da Copenaghen), ma 66,8% dei ricavi da contratti di servizio |
| **GTT S.p.A.** | Torino (Piemonte) | TPL | 2025 | 459,0 mln € | +15,04 mln € | 51,9 mln € | 421,3 mln € | Leva elevata (debiti > 8x patrimonio netto); sezioni dedicate alla continuità aziendale e art. 2446 c.c. |
| **TPER S.p.A.** | Bologna (Emilia-R.) | TPL | 2025 | 309,3 mln € | +11,16 mln € | 207,2 mln € | 334,6 mln € | Benchmark affidatario tramite gara, utile consolidato costante |
| **AMIU Genova** | Genova (Liguria) | Rifiuti | 2024 | 197,4 mln € | +0,03 mln € | 19,5 mln € | 98,2 mln € | Fondi rischi e oneri per **66,3 mln €** (3,4x il PN); pareggio sostenuto dal rilascio di 2,2 mln € di fondo svalutazione crediti |
| **AMT Genova** | Genova (Liguria) | TPL | 2023 | 246,8 mln € | +0,27 mln € | 31,0 mln € | 316,3 mln € | Debiti > 10x patrimonio netto; 48,4% del valore produzione da contributi c/esercizio (119,6 mln €) |
| **AVM S.p.A.** | Venezia (Veneto) | TPL | 2024 | 310,7 mln € | +1,94 mln € | 96,9 mln € | 274,5 mln € | Crediti v/controllanti saliti a 76,3 mln € (consolidato); fondi rischi quasi raddoppiati (17,3 mln €); fideiussione Comune |
| **Alia Servizi Ambientali** | Firenze (Toscana) | Rifiuti | 2024 | 575,2 mln € | +26,81 mln € | 1.016,7 mln € | 605,9 mln € | Multiutility patrimonializzata (PN > 1 mld €), crediti commerciali saliti a 177,1 mln € e accantonamenti svalutazione +44% |
| **Abbanoa S.p.A.** | Nuoro (Sardegna) | Idrico | 2024 | 342,6 mln € | +2,66 mln € | 340,3 mln € | 639,1 mln € | **518,6 mln € di fondo svalutazione crediti clienti** (+45 mln € in un anno); 97,2 mln € fondi rischi; 80,1 mln € debiti v/controllanti |
| **AMTAB S.p.A.** | Bari (Puglia) | TPL | 2023 | 59,7 mln € | +5,28 mln € | 10,1 mln € | 8,2 mln € | Ritorno in utile dopo -3,45 mln € nel 2022 grazie all'adeguamento ISTAT da 5,3 mln € sul CdS in house; fondi rischi 6,9 mln € |
| **Gruppo SMAT** | Torino (Piemonte) | Idrico | 2025 | 693,9 mln € | +50,68 mln € | 832,2 mln € | 988,0 mln € | Benchmark idrico virtuoso: utile +55%, fondo svalutazione crediti sceso da 85,0 a 48,9 mln € |
| **ATAM S.p.A.** | Reggio Calabria | TPL | 2024 | 21,2 mln € | +0,18 mln € | 1,2 mln € | 14,9 mln € | Patrimonializzazione fragile (debiti 12,4x PN), **6,46 mln € di debiti tributari** (4,28 mln € oltre 12 mesi) |
| **ABC Napoli** | Napoli (Campania) | Idrico | 2023 | 125,7 mln € | +0,96 mln € | 250,8 mln € | 271,8 mln € | **303,5 mln € di fondo svalutazione** su 495,7 mln € di crediti clienti lordi (61,2%); 73,6 mln € crediti netti v/Comune di Napoli |
| **Start Romagna** | Rimini (Emilia-R.) | TPL | 2025 | 102,6 mln € | +0,09 mln € | 30,6 mln € | 42,7 mln € | Conti ordinati senza partite anomale verso soci, ma 62,7% del valore produzione da CdS e contributi |
| **Trentino Trasporti** | Trento (P.A. Trento) | TPL | 2025 | 133,5 mln € | +0,01 mln € | 72,1 mln € | 124,6 mln € | **86,4% del valore produzione da contributi c/esercizio** (115,3 mln €; biglietti 14,9 mln €); 82,7% crediti verso PA Trento (109,3 mln €) |

---

## Consulenze e contenzioso

### Contratti di consulenza (ANAC, 2019-2025)
- **11.022 contratti per 502,2 mln €** aggiudicati da 1.129 delle 2.999 società a controllo pubblico non quotate. I totali sono ricontati dalle righe pubblicate in `tests/etl/test_partecipate_1072_sito.py`.
- Prima versione corretta: 82 contratti non erano consulenze (conciliazioni dell'Acquirente Unico, lavoro temporaneo, call center) e sono ora nella categoria `altro_servizio`, fuori dai totali.
- Gestionale 198,6 mln € (2.745 contratti), legale 173,4 (5.726), fiscale e contabile 94,9 (1.979), revisione e audit 35,3 (572).
- Affidamento diretto: 9.378 contratti su 11.022, 328,4 mln €.
- Le 196 società con perdite ricorrenti: 282 contratti, 15,0 mln €, di cui 7,2 della sola Pedemontana.

**Come leggere questi numeri**
- Il CSV contiene 23 contratti in più del totale (11.045 per 503,3 mln €): sono di ABC Napoli, TPER e degli aeroporti di Ancona e Parma, presenti tra le schede o le perdite ricorrenti ma non a controllo pubblico secondo il MEF.
- È il valore **aggiudicato**, non quanto è stato pagato.
- **Non confrontare gli anni prima e dopo il 2024**: solo dal 2024 la banca dati include in modo esteso i contratti sotto 40.000 €. Il salto da 623 a 3.383 contratti non è un aumento della spesa.
- La categoria viene dal codice CPV scelto dalla stazione appaltante, che può sbagliare.
- Fuori dai totali, ma visibili nel file: contratti senza aggiudicazione pubblicata (3.735), accordi quadro (385), importi mancanti (23) o anomali (14), trasformazione digitale, recupero crediti, sicurezza.
- Possibili doppioni alla fonte: 195 gruppi di righe identiche tranne il CIG, 4,4 mln €. Non rimossi, perché possono essere lotti veri.
- Le persone fisiche sono contate ma non nominate, anche quando hanno una partita IVA: un nome compare solo se ha una forma collettiva (società, studio associato). Gli oggetti dei contratti citano spesso avvocati e parti in causa: 11.575 su 16.514 sono omessi. Il CIG permette comunque la verifica alla fonte.
- **Gli incarichi a persone** (art. 15-bis d.lgs. 33/2013) non stanno in ANAC né in PerlaPA: tra 12.871 enti dichiaranti in PerlaPA 2019-2026 nessuna società controllata è stata trovata per denominazione esatta. Si trovano solo sui siti delle singole società.

### Contenzioso e consulenze nei bilanci
Voci lette nei PDF e ritrovate sulla stessa riga insieme alla loro etichetta. Non sono confrontabili tra società. Mancano AMTAB e SMAT (voci non separate) e GTT, AVM e ATAM (PDF non riverificati).

### Corte dei conti
- **AMT Genova**: la delibera 65/2026/PRSE accerta la crisi, il bilancio 2024 non approvato e la composizione negoziata. La scheda AMT di questo dataset si ferma al 2023, quando il bilancio era in utile: **non va presentata come situazione attuale**.
- **Giulianova Patrimonio**: richiamo sul divieto di soccorso finanziario nel 2022, equilibrio ancora da ripristinare nel 2026.
- **Cogesa**: tre delibere, una con trasmissione alla Procura contabile per gli interessi di mora addebitati al Comune di Corfinio.

### Gran Sasso Acqua
In perdita dal 2019 al 2022, in utile dal 2023 (+2,1 mln € nel 2025). I soci non hanno versato nulla a copertura: le perdite le ha assorbite il patrimonio. Comparire nell'elenco delle perdite ricorrenti non basta per parlare di società tenuta in vita con denaro pubblico.

**Incarichi pubblicati** (2020-2026): 344 schede, che contengono 69 ripetizioni; restano **275 incarichi per 661.101,52 €** dichiarati. Legale e contenzioso 110 incarichi e 434.341,52 €; recupero crediti 144 e 7.200 €; comunicazione 9 e 60.000 €; altro 12 e 159.560 €. Conteggio rifatto con un secondo programma: identico.
- In 305 schede su 344 il campo "Importo Compenso" è zero mentre "Compenso Fisso" è compilato: leggerlo come gratuito sarebbe un errore.
- La somma è un minimo: molti incarichi di recupero crediti prevedono 50 € più una percentuale sul recuperato, e altri rinviano ai parametri forensi (D.M. 55/2014).

### Non raccolto
Degli altri otto casi non è stato possibile leggere i bilanci: i siti non rispondono, rifiutano l'accesso automatico (Catanzaro Servizi, Cogesa) o elencano documenti che poi non si aprono (Giulianova Patrimonio). I rifiuti non sono stati aggirati.

## Pagine del sito
`scripts/etl/partecipate_1072_sito.py --mef CARTELLA_CSV_MEF` scrive i due file letti dal sito: `partecipate-studio.json` (studio `/studi/societa-partecipate`) e `partecipate-societa.json` (ricerca e schede `/partecipazioni/societa`, 4.963 società).

## Caricamento su Supabase
Schema privato `dvns_partecipate` (migrazione `20261222084432_dvns_partecipate.sql`), popolato con `scripts/etl/partecipate_1072_load.py`. Il file SQL prodotto è transazionale, ripetibile e annulla tutto se righe o totali non tornano.

Caricato e verificato il 22 dicembre 2026: 115 fonti, 12 documenti (compresi i due JSON del sito), 980 righe di perdite ricorrenti (2019-2023), 16.514 contratti (2019-2025). Se un file del dataset cambia, il caricamento va ripetuto.

---

## Spunti editoriali che emergono dai dati reali

1. **L'illusione dell'utile di facciata**: tutte le 15 società analizzate chiudono l'ultimo bilancio disponibile in utile, ma le Note Integrative raccontano tutt'altra storia. In molti casi il pareggio o il micro-utile nasconde **crediti svalutati per centinaia di milioni** (518,6 mln € svalutati in Abbanoa, 303,5 mln € in ABC Napoli, 164,8 mln € di crediti verso il proprio socio Roma Capitale svalutati in ATAC), **fondi rischi che superano il patrimonio netto** (AMIU Genova 66,3 mln € contro 19,5 mln € di PN) o **debiti oltre 10 volte il patrimonio netto** (AMT Genova, ATAM Reggio Calabria).
2. **La partita doppia tra ente socio e partecipata**: secondo la Corte dei conti un terzo dei crediti delle società controllate (32%, fino al 61,4% nel Lazio) è vantato verso lo stesso ente pubblico socio. Le Note Integrative lo confermano sul campo (ATAC 276,3 mln € di crediti netti e 215,8 mln € di debiti verso Roma Capitale; Trentino Trasporti 109,3 mln € di crediti verso la Provincia; ABC Napoli 73,6 mln € verso il Comune).
3. **Dipendenza strutturale dai trasferimenti e assenza di gare**: oltre 9 affidamenti su 10 (93,8% per numero, 91,6% per valore) avvengono con affidamento diretto, senza gara. Nel TPL anche i benchmark più solidi (ATM Milano 66,8%, Start Romagna 62,7%, ATAC 59,1%, Trentino Trasporti 86,4%) reggono sui corrispettivi e contributi pubblici.
4. **Il confronto diretto tra gestioni nello stesso settore**: nel servizio idrico il confronto tra **SMAT Torino** (+50,7 mln € di utile, fondo svalutazione in calo a 48,9 mln €) e **Abbanoa / ABC Napoli** (822 mln € combinati di crediti clienti svalutati) rende visibile quanto pesino riscossione e governance a parità di settore regolato.

## Note su società non incluse nel perimetro PDF
Alcune partecipate inizialmente candidate (es. AMA Roma, Cotral Lazio, ANM Napoli, EAV Campania, ASIA Napoli, MM Milano, Acquedotto Pugliese) non sono state incluse nelle 15 schede perché al 22 dicembre 2026 sui rispettivi siti istituzionali non era scaricabile direttamente un PDF completo con Nota Integrativa (solo comunicati stampa, bilanci di sostenibilità, oppure accesso non disponibile in formato PDF diretto). Per AMA Roma, comunque, il dato ufficiale MEF 2023 è presente nel pilastro 1 (perdita 2023 di -46,49 mln € su 791,9 mln € di valore della produzione, 7.259 addetti).
