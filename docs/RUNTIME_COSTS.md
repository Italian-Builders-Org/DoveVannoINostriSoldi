# Costi delle richieste pubbliche

Fluid Active CPU misura il lavoro delle funzioni durante le richieste. La macchina
Elastic/Enhanced riguarda le build. Eliminare deployment precedenti non riduce
la CPU della produzione né libera il disco temporaneo di una nuova build.

## Percorsi e protezioni

| Percorso | Risposta | Lavoro e limiti |
| --- | --- | --- |
| `/enti/[codice]/appalti` | Snapshot per deployment per riepilogo, operatori (conteggio e valore), procedure e aggiudicazioni senza filtri | Snapshot ANAC validati; CPV, anno, paginazione, dettaglio operatore e concentrazione restano dinamici. Ogni client condivide 30 req/min per IP su queste superfici (non solo i crawler dichiarati). |
| `/appalti/operatori/[ref]` | Snapshot per deployment per la prima pagina senza filtri | Letture degli intervalli del pack; altre pagine e filtri restano dinamici |
| `/comuni?ente=...` e radice del sottodominio Comuni | ISR 6 ore per un Comune pubblicato | Profilo finanziario; nessuna scansione di patrimonio o servizi scolastici non visualizzati |
| `/comuni?q=...` | Dinamica | Ricerca locale; nessun prefetch dei risultati o dei Comuni suggeriti |
| `/comuni/confronta?ente=...&con=...` | ISR 6 ore tramite `/snapshot-pages/comuni/confronta/[codice]` solo per `?ente=CODICE` senza altri parametri (popolata alla prima visita, come `/comuni`); `con` e filtri restano dinamici; `noindex` | Un indice per istanza dagli snapshot già nel deployment (SIOPE 2025, OpenCivitas 2022, IRPEF, ISTAT; circa 0,2 s la prima volta), poi un filtro in memoria per richiesta. Al massimo 4 Comuni e 24 token analizzati in `con`; filtri solo `1`; nessuna cache HTML per combinazioni, nessun prefetch dei link di confronto |
| `/i18n/en/[pagina].json` | File statici, al massimo 60 URL | Scaricati solo da chi sceglie l'inglese, uno o due per pagina, con cache di un anno e versione nella query. Nessuna funzione e nessuna pagina in più |
| `/comuni/mappa` e `/comuni/pagamenti` | Statiche, due URL; la vista (dato, anno, Regione, Comune) sta nella query string letta solo dal client, quindi non crea varianti in cache | Nessuna lettura per richiesta. Il client scarica file `.gz` immutabili con l'impronta nel nome da `/mappe/comuni/`: geometria, elenco, un file per dato scelto e uno per provincia aperta. Le segnalazioni aprono il programma di posta: nessuna API |
| `/comuni/dissesto` | Dinamica (`force-dynamic`), una sola URL senza parametri | Una lettura del payload da `dvns_snapshots` (circa 0,8 MB, verificato su ricevuta) per istanza; elenco, distribuzioni e validazione sono precalcolati dall'ETL. La pagina passa al client solo le circa 480 righe dell'elenco ufficiale; nessun fetch verso Corte dei conti, SIOPE o PCC a runtime, link ai Comuni senza prefetch. Lo stesso snapshot alimenta il pannello di cassa di `/comuni?ente=...` (ISR 6 ore) con una ricerca per codice fiscale in un indice per istanza. Un errore di lettura non viene memorizzato |
| `/comuni/riscossione` e `/comuni/riscossione/elenco` | Dinamiche (`force-dynamic`), due URL senza parametri | Una lettura del payload da `dvns_snapshots` (circa 2,4 MB, verificato su ricevuta) per istanza. L'HTML contiene i 25 Comuni più grandi; l'elenco completo (circa 510 KB, 195 KB compresso) è un JSON con `s-maxage` di un giorno che il browser chiede solo alla prima ricerca, filtro, ordinamento o cambio pagina. Filtri e ordine restano nel browser. Nessun fetch verso OpenBDAP a runtime, link ai Comuni senza prefetch. Un errore di lettura non viene memorizzato |
| `/imprese/aiuti-di-stato` | Statica, un solo URL | Legge in build lo snapshot aggregato del Registro Nazionale degli Aiuti di Stato (circa 610 KB) e pubblica solo HTML. Nessun fetch a runtime |
| `/api/mcp`, dataset `manovra_2027` | Dinamica, 13 tabelle; solo `contributi` è a pagine, al massimo 100 righe | Usa lo snapshot già tenuto in memoria per istanza dalle pagine della manovra (circa 570 KB), nessuna copia in più. Ogni risposta resta sotto 60 KB |
| `/api/dati-sito/documenti/[code]` e `/api/dati-sito/archivi/[code]` | Solo dal server MCP, circa 350 codici; al massimo 100 righe e 90 KB per risposta | Legge un file per richiesta e tiene in memoria fino a 40 MB di documenti per istanza. Nessuna cache condivisa: la chiave va verificata ogni volta |
| Filtri SIOPE per ente, Regione e anno (`/dati`, `/api/dati`, `/api/mcp`) | Fino a 334.000 righe per archivio | Un indice da 258 KB dice quali blocchi leggere: circa 10 invece di 335 per una Regione e un anno. Se l'archivio cambia, l'indice viene ignorato finché non si rigenera con `node scripts/ci/siope-chunk-index.mjs --write` |
| `/api/mcp`, dataset `salute_dispositivi_medici` | Una richiesta a `/api/spese/sanita/dispositivi`, al massimo 100 righe | L'indice da 138 MB resta alla pagina e alla sua API |
| `/api/imprese/aiuti-di-stato` | Dinamica, solo GET: 8 tabelle con filtri opzionali per anno, voce e forma, tutti presi da elenchi chiusi | Lo snapshot si legge dal disco una volta per istanza. Ogni risposta resta sotto 200 KB, con cache pubblica di un'ora e `stale-while-revalidate` di un giorno. Un filtro sconosciuto, ripetuto o vuoto dà 400 con `no-store` |
| `/comuni/consumo-suolo` e `/comuni/consumo-suolo/elenco` | Dinamiche (`force-dynamic`), due URL senza parametri | Una lettura del payload da `dvns_snapshots` (circa 1,2 MB, verificato su ricevuta) per istanza. L'HTML contiene i 25 Comuni più grandi; l'elenco completo (circa 545 KB prima della compressione) è un JSON con `s-maxage` di un giorno che il browser chiede solo alla prima ricerca, filtro, ordinamento o cambio pagina. Filtri e ordine restano nel browser. Nessun fetch verso ISTAT, ISPRA o OpenBDAP a runtime. Un errore di lettura non viene memorizzato |
| `/debito/enti-territoriali` | Dinamica (`force-dynamic`), un URL senza parametri per il server; `?ente=` è letto solo dal browser | Una lettura del payload da `dvns_snapshots` (circa 123 KB, verificato su ricevuta) per istanza. L'HTML contiene i dati annuali dei 127 enti: scelte, ricerca e schede restano nel browser, senza altre richieste. Nessun fetch verso SIOPE a runtime. Un errore di lettura non viene memorizzato |
| `/tribunali` e `/tribunali/uffici` | Dinamiche (`force-dynamic`), due URL senza parametri per il server; `?ufficio=` è letto solo dal browser | Una lettura del payload da `dvns_snapshots` (circa 490 KB, verificato su ricevuta) per istanza. L'HTML contiene l'elenco dei 169 uffici e una scheda; le altre schede (circa 105 KB prima della compressione) sono un JSON con `s-maxage` di un giorno che il browser chiede solo quando si apre un altro ufficio. Scelte, ricerca e ordine restano nel browser. Nessun fetch verso il Ministero a runtime. Un errore di lettura non viene memorizzato |
| `/unione-europea` | Dinamica (`force-dynamic`), un solo URL per il server; `?paese=` è letto solo dal browser | Una lettura del payload da `dvns_snapshots` (circa 780 KB, verificato su ricevuta) per istanza. L'HTML contiene le serie dei 28 Paesi; anno, misura, Paese scelto e Next Generation EU cambiano nel browser senza altre richieste. Nessun fetch verso la Commissione a runtime. Un errore di lettura non viene memorizzato |
| `/simulatori/come-si-potevano-spendere?importo=N` | Dinamica (`force-dynamic`), canonical senza parametri | Una lettura del payload da `dvns_snapshots` (circa 9 KB, verificato su ricevuta) per istanza; `importo` è letto fino a 40 caratteri e cambia solo il valore iniziale, i calcoli sono nel browser |
| `/partecipazioni/societa` | Dinamica; con parametri `noindex` e canonical senza parametri | Un parse per istanza dell'elenco versionato (circa 4 MB, verificato con SHA-256), poi un filtro in memoria e 25 righe: `q` al massimo 80 caratteri e 6 parole, regione, filtro e ordine da elenchi chiusi. Nessun fetch a runtime, nessuna cache HTML per combinazione, link senza prefetch, crawler dichiarati nel limite del proxy |
| `/partecipazioni/societa/[cf]` | Statica alla prima visita, al massimo 4.963 URL; un codice sconosciuto risponde 404 | Una ricerca per codice nello stesso elenco. Nessuna scheda prebuildata né nella sitemap |
| `/manovra/2027` e le sue pagine `/spesa`, `/cosa-cambia`, `/entrate`, `/previsioni`, `/bonus`, `/finanziamenti`, `/voci-insolite` | Dinamiche (`force-dynamic`), otto URL senza parametri | Lo stesso payload di `/studi/manovra-2027-2029`, letto una volta per istanza; panoramica e previsioni aggiungono il riepilogo del testo del Governo. Nessun fetch verso Camera o RGS a runtime, link tra le pagine senza prefetch. La mappa è solo nella panoramica |
| `/studi/manovra-2027-2029` | Dinamica (`force-dynamic`), una sola URL senza parametri | Una lettura del payload da `dvns_snapshots` (circa 0,55 MB, verificato su ricevuta) per istanza; nessun fetch verso la Camera a runtime. La mappa dei contributi, nella panoramica, riceve 20 righe regionali aggregate e 765 contributi ridotti a sei campi con testi al massimo di 110 caratteri |
| `/manovra/2027/contributi?q=...&categoria=...&regione=...&comune=...&tipo=...&odg=...&ordine=abitante&pagina=N` | Dinamica; con parametri `noindex` e canonical senza parametri | Stesso payload già in memoria: un filtro su 798 righe, 50 per pagina. `q` al massimo 80 caratteri e 6 parole; valori sconosciuti ignorati; `ordine` accetta solo `abitante`; i residenti vengono da un file versionato di 10 KB, letto una volta per istanza; la mappa è solo nella pagina senza filtri; link di paginazione senza prefetch |
| `/studi/deficit-e-prestiti` | Statica (`force-static`), una sola URL senza parametri | Calcolata al build da un JSON versionato di circa 17 KB. Anno e unità di misura cambiano nel browser; nessuna lettura, nessun fetch a runtime |
| `/studi/spesa-informatica` | Statica (`force-static`), una sola URL senza parametri | Calcolata al build da un JSON versionato di circa 100 KB. La ricerca degli enti riceve 338 righe e filtra nel browser, nessuna lettura per richiesta |
| `/studi/leggi-di-bilancio` | Statica (`force-static`), una sola URL senza parametri | Calcolata al build da un JSON versionato di circa 225 KB. La tabella interattiva riceve i 2.155 richiami in forma compatta; filtri e scelta della casella restano nel browser, nessuna lettura per richiesta |
| `/studi/societa-partecipate` | Statica (`force-static`), una sola URL senza parametri | Calcolata al build da un JSON versionato di circa 65 KB |
| `/parlamento/indennita` | Statica (`force-static`), una sola URL senza parametri | Calcolata al build da quattro snapshot piccoli (Camera, FOI, HICP, retribuzioni contrattuali); nessuna lettura per richiesta |
| `/parlamento/emendamenti?q=...&gruppo=...&esito=...&comune=1&pagina=N` | Dinamica (`force-dynamic`); con parametri `noindex` e canonical senza parametri | Una lettura del payload da `dvns_snapshots` (circa 2,9 MB, verificato su ricevuta) e una aggregazione per istanza; in memoria restano aggregati e 6.558 righe compatte. Ogni richiesta è un filtro in memoria e 25 righe: `q` al massimo 80 caratteri e 6 parole, `gruppo` ed `esito` da elenchi chiusi, valori sconosciuti ignorati. Nessun fetch verso la Camera a runtime, nessuna cache HTML per combinazione, link di pagina senza prefetch, crawler dichiarati nel limite del proxy. Un errore di lettura non viene memorizzato |
| `/appalti/licenze-software` | Dinamica (`force-dynamic`), una sola URL senza parametri | Una lettura del payload da `dvns_snapshots` (circa 23 KB, verificato su ricevuta) per istanza; nessun parametro, nessun fetch verso Consip, ANAC o SIOPE a runtime, link senza prefetch. Coperta dal limite per IP delle superfici `/appalti`. Un errore di lettura non viene memorizzato |
| `/appalti/senza-gara`, `/appalti/senza-gara/elenco` e `/appalti/senza-gara/casi` | Dinamiche (`force-dynamic`), tre URL senza parametri | Una lettura del payload da `dvns_snapshots` (circa 1,5 MB, verificato su ricevuta) per istanza. L'HTML contiene i primi 25 enti; l'elenco completo (6.740 enti, circa 475 KB prima della compressione) è un JSON con `s-maxage` di un giorno, chiesto dal browser solo alla prima ricerca, filtro, ordinamento o cambio pagina. `/casi` è il CSV dei 18.282 affidamenti sopra soglia, con la stessa cache. Nessun fetch verso ANAC o IndicePA a runtime. Un errore di lettura non viene memorizzato |
| `/pnrr/studentati` e `/pnrr/studentati/interventi.csv` | Dinamiche (`force-dynamic`), due URL senza parametri | Una lettura del payload da `dvns_snapshots` (circa 238 KB, verificato su ricevuta) per istanza; nessun fetch verso MUR, CDP, ISTAT o Italia Domani a runtime. Il CSV (952 righe) è generato dallo snapshot in memoria con `s-maxage` di un giorno. Un errore di lettura non viene memorizzato |
| `/governi/domande` | Statica (`force-static`), una sola URL senza parametri | Calcolata al build dallo snapshot della pagella per 17 governi e 7 indicatori; nessuna lettura per richiesta |
| `/api/comuni/search` | Dinamica, `no-store` | Indice dei nomi normalizzato una volta per istanza dal solo snapshot; ordinamento per pertinenza prima del limite, senza cache delle query |
| `/api/search` | Dinamica, `no-store` | Campi del catalogo e identità comunali normalizzati una volta per istanza; record IPA elaborati dalla risposta corrente, senza cache delle query |
| `/enti/[codice]` e API ente | Dinamica dove usa IPA live | Profilo completo, inclusi patrimonio e scuole; identità ufficiali riconciliate |
| `/dati/[dataset]` | Snapshot per deployment per la prima pagina senza filtri; altre query dinamiche | Stesso selettore pubblico, righe e aggregazioni validate |
| API dati e MCP | Politica del selector/trasporto esistente | Scansione limitata e cursori del rilascio; riuso bounded dei chunk già validati |
| Altre pagine ad alta cardinalità | Politica specifica della route | Crawler dichiarati coperti dal proxy; includere le nuove route nel matcher e nell'inventario |

Le route interne `/snapshot-pages/...` servono esclusivamente i rewrite del proxy.
Le viste predefinite usano la stessa cache; i filtri
redirigono all'URL pubblico. Anche gli alias attraversano il limite crawler.
Non pubblicare link o sitemap verso questi alias; `robots.txt` li esclude per i crawler cooperativi. I parametri ignorati dalle pagine, come quelli
di campagna, non creano nuove varianti del contenuto. Filtri effettivi ripetuti
non entrano nella cache della vista predefinita; i parametri inutilizzati non
moltiplicano le chiavi, anche se ripetuti. CPV e anno vuoti nei form equivalgono
all’assenza del filtro. Anche i singoli campi vuoti del form storico operatori
equivalgono all’assenza del filtro; campi effettivi ripetuti restano dinamici.
Il parametro `operator` filtra
solo la vista `operator`; non divide la cache delle quattro viste predefinite.
`metric` ordina soltanto `operators` e seleziona il denominatore di `concentration`.
I link non propagano questi parametri nelle viste che non li usano. Filtri CPV,
anno, dettaglio operatore, pagine successive e 50 righe conservano la risposta
dinamica; non creare cache HTML per combinazioni arbitrarie di query.

Next gestisce HTML, RSC, `Vary` e `_rsc`: non impostare indiscriminatamente
`Cache-Control: public` sulle risposte dinamiche. Non leggere cookie, header,
chiavi personali o `searchParams` della richiesta nei wrapper ISR. Gli identificativi assenti conservano lo stato pubblico dello snapshot
(200 con dato assente per Comuni/enti, 404 per operatori). Questa assenza stabile
può essere memorizzata: non equivale a un errore del lettore. Una rigenerazione
con snapshot illeggibile o non validato deve fallire, conservando la precedente
risposta valida; non renderizzare un errore temporaneo come successo. Non usare
`connection()` condizionalmente in una route ISR: causa Static to Dynamic Error.
`generateStaticParams()` restituisce `[]`: il deploy non costruisce tutte le
schede. I due wrapper ANAC leggono esclusivamente file versionati del deployment,
incluse le identità SIOPE e IPA già acquisite: `revalidate=false` evita di
rigenerare a tempo dati immutabili, secondo la [configurazione Next](https://nextjs.org/docs/app/guides/caching-without-cache-components#route-segment-config-revalidate).
Le [chiavi Vercel](https://vercel.com/docs/caching/cdn-cache/purge#cache-keys)
includono il deployment: pubblicarne uno nuovo seleziona la cache della nuova
revisione, mentre un rollback conserva quella del precedente snapshot.
La prima visita richiede ancora generazione e validazione; URL nuovi, filtri
dinamici e varianti HTML/RSC possono ancora produrre miss. Il TTL non acquisisce
nuove fonti e non corregge questi costi. Prima di cambiare la politica verificare
anche un aggiornamento dello snapshot in un nuovo deployment.

La prima pagina senza filtri di `/dati/[dataset]` usa lo stesso schema ISR,
tramite `/snapshot-pages/dati/[dataset]`. Solo i valori equivalenti alla vista
iniziale (`q`/`cursor` vuoti, `limit=50`, `offset=0`, `pagina=1`) condividono
la cache; parametri ripetuti, ricerca, altre pagine/limiti e richieste autorizzate
rimangono dinamici. I controlli sulle righe, hash e provenienza restano nel
selettore pubblico. Un nuovo deployment invalida il rendering; non parte una
nuova acquisizione. Il wrapper non precostruisce tutti i dataset durante il build.
Le sue tracce ereditano i file richiesti dalla pagina pubblica, mantenendo esclusi
i grandi shard sanitari. Il gate `runtime-cache.mjs` prova HIT, HTML/RSC,
filtri e dataset inesistenti su produzione locale. Quando aggiungi parametri alla
pagina, aggiorna l’elenco semantico nel proxy e le prove di esclusione dalla cache.

## DVNS Appalti

I dati stanno nel database e vengono letti in transazioni di sola lettura, sempre con un
`LIMIT` e un limite di tempo per istruzione. Nessun file grezzo viene letto a ogni richiesta
e nessuna visita avvia un'acquisizione.

| Percorso | Risposta | Lavoro e limiti |
| --- | --- | --- |
| `/appalti`, `/appalti/concentrazione`, `/appalti/offerta-unica`, `/appalti/importi-anomali`, `/appalti/metodo` | ISR con `revalidate` di 21.600 secondi (6 ore), un URL ciascuna, senza parametri | Riepiloghi nazionali precalcolati, tenuti anche in `unstable_cache` per 6 ore (chiave per riepilogo e anno, tag `dvns-appalti`) e nella memoria di ogni istanza. Se un aggiornamento fallisce resta l'ultima lettura valida; un errore non viene mai salvato in cache |
| `/appalti/procedure` | Statica, un URL | Il quadro delle procedure che prima stava su `/appalti`, da snapshot versionati. Nessuna lettura dal database |
| `/appalti/cerca` e `/appalti/affidamenti-ripetuti` | Dinamiche, con ricerca, filtri e pagina nell'URL. Le combinazioni non hanno un tetto; `/appalti/cerca` e le viste filtrate degli affidamenti ripetuti sono `noindex` | 20 righe per pagina, al massimo 20 pagine (250 per gli affidamenti ripetuti). Nella ricerca `statement_timeout` è di 5 secondi e le scansioni sono limitate: 1.200 righe con i filtri, 400 per la ricerca testuale, 1.000 dentro un solo ente. Per entrambe, cache LRU per istanza di 300 voci per 10 minuti; richieste uguali in corso condividono una sola lettura |
| `/appalti/contratti/[cig]` | Dinamica, una pagina per contratto (oltre un milione per anno), `noindex` e fuori da sitemap e `robots.txt` | Due letture per chiave primaria: il contratto e i suoi vincitori. Un codice con forma non valida si ferma prima del database. Nessuna pagina precostruita |
| `/appalti/anni/[anno]/[[...vista]]` | Dinamica, `noindex` e fuori da sitemap e `robots.txt` | Riservato agli anni diversi da quello corrente; oggi non ce ne sono di pubblicati. Un anno sconosciuto risponde 404 prima di leggere il database |
| Pannelli in `/appalti/operatori/[ref]` e `/enti/[codice]/appalti` | Dentro le pagine ISR già esistenti, nessun URL in più | Letture facoltative con limite di 4 secondi. Solo nella vista senza filtri. Se falliscono resta un collegamento alla ricerca, così la pagina in cache non perde l'accesso ai dati |

- I link degli elenchi non fanno prefetch.
- Senza database configurato `/appalti` mostra il quadro delle procedure.
- `/appalti/cerca` e `/appalti/contratti/` condividono con le altre superfici ANAC il limite
  del proxy: 30 richieste al minuto per IP e 600 per istanza, per ogni client. Per tornare
  indietro basta togliere le due route da `isProcurementSurface` in `src/proxy.ts`. È un
  limite per istanza e non ferma un bot distribuito; la regola WAF
  `procurement-cloud-browser-check` copre solo enti e operatori. Dopo il rilascio controllare
  invocazioni, 429 e tempi di risposta di queste route.

## OpenBDAP MOP

La vista `/opere?cup=...` prepara solo il dettaglio live richiesto. Riepiloghi,
scansione e ordinamento delle opere locali appartengono alla pagina elenco:
non eseguirli quando grafici ed elenco non vengono renderizzati. La ricerca del
CUP conserva costi, fonte e stati di errore del lookup live.

`/api/opere` conserva la cache CDN di sei ore per le risposte valide. Il campo
«finanziamenti da reperire» può contenere un saldo negativo pubblicato dalla
fonte: conservarne i centesimi e segnalare il dato da verificare, senza generare
un falso finanziamento mancante o scartare tutta la scheda. La fixture del CUP
`J84C20001920001` riproduce il precedente 502. Gli altri importi, i formati
malformati e i valori oltre gli interi sicuri restano fail-closed; non
memorizzare gli errori come risposte valide.

## Cache dei dati

La ricerca degli operatori conserva il parser e l'indice validato esistenti.
Conta tutti i risultati, ma ordina soltanto i migliori 50 al massimo; conserva
precedenza dei prefissi, conteggi, ordine italiano e stabilità delle parità.
Non conserva risultati delle query. Il confronto locale Node 24.19.0 su nove
query riduce la mediana CPU calda del batch da 869 a 151 ms, con digest
integrale invariato. Le 128 query distinte senza risultati mantengono la stessa
scansione e non trattengono heap aggiuntivo dopo GC. RSS e tempi a freddo
variano con il carico del Mac: non dimostrano un risparmio di memoria.
Riprodurre con `scripts/bench/operator-search-efficiency.mjs`, impostando
`OPERATOR_SEARCH_COMPACT=1` e passando `--expose-gc` a Node.

Il selettore storico operatori confronta importi decimali validati come
stringhe, senza conversioni BigInt ripetute, arrotondamenti o cache. Su 108
query dei sei operatori principali la mediana CPU calda passa da 1.247 a
626 ms, con gli stessi risultati. Il guadagno riguarda i filtri monetari:
lettura, validazione e rendering restano costi distinti.

I sottoinsiemi CPV/anno degli enti riusano la somma esatta degli importi,
formattando una volta per totale. La pagina non invoca il filtro CPV quando
è vuoto; il reader continua a verificare e riconciliare la classificazione.
`scripts/bench/entity-procurement-filters.mjs` confronta risultati completi,
CPU e memoria su Roma, Milano e Bologna. Queste misure locali non stimano
la riduzione della fattura: confrontare finestre complete di traffico su Vercel.

Anche l'ordinamento degli importi degli enti confronta cifre decimali canoniche
validate, conservando segni e precisione; somme e rapporti restano BigInt.
Su Node 24.19.0 il batch caldo Roma/Milano/Bologna passa da 222 a 190 ms CPU
(14,5% in meno), con risultati integrali identici. Non aggiunge cache.

Il reader storico operatori riusa il record richiesto già decodificato durante
la validazione dello shard freddo. Il riuso è locale alla chiamata: non trattiene
record dei vicini e non amplia le cache. Hash, identità dei record e schema della
scheda richiesta restano obbligatori.

I filtri del corpus integrato normalizzano query e valori attesi una volta per
richiesta. Ogni riga conserva il confronto italiano, gli stessi operatori AND/OR
e la verifica del chunk. Il cursore resta legato al filtro originale, non alla
forma normalizzata; non si conservano query o risultati in cache.

La ricerca testuale PNRR asili normalizza una volta i campi dei progetti validati,
con un indice legato alle loro referenze nel modulo dello snapshot. Non conserva
query o risultati degli utenti. Il benchmark riproducibile
`scripts/bench/pnrr-childcare-search.mjs` confronta anche Unicode, territori,
paginazione ed errori: 147 query su Node 24.19.0 passano da 705 a 44 ms CPU
calda, con digest integrale invariato e circa 1,5 MB di heap trattenuto in più.
La prima ricerca non migliora: circa 14 ms in entrambi i casi. Queste misure
riguardano la ricerca locale, non la latenza dell'intera pagina o la fattura.

La ricerca globale riusa solo i campi normalizzati del catalogo e delle identità
comunali versionate nel deployment. L'indice nasce alla prima ricerca; non cresce
con le query e non conserva testo degli utenti. I risultati vengono ricostruiti
a ogni richiesta. Le funzioni di ranking con input esterno elaborano sempre i
record ricevuti: una risposta IPA aggiornata o un alias modificato non deve
riusare campi obsoleti. Per modificare il ranking, confrontare risultati completi,
ordine, refusi, Unicode, limiti, costo freddo/caldo e memoria con `bench:runtime`.

Il profilo finanziario è condiviso con quello completo, senza inventare stati
«dato assente» per sezioni non richieste. Gli indici SIOPE sono limitati agli anni
delle fonti validate. I confronti comunali hanno una LRU da 128 elementi e 4 MiB
serializzati. I chunk integrati conservano la LRU generale da 32 elementi e 16 MiB
serializzati. I soli tre dataset MEF di beni, contratti e adempimento usano una
LRU separata da 96 elementi e 64 MiB: le scansioni degli altri dataset non
espellono il working set del patrimonio. I due budget sommano al massimo
80 MiB serializzati; questi pesi non equivalgono all'heap effettivo.

Ogni lettura di un chunk verifica ancora file regolare, dimensione e SHA-256
contro la prova del rilascio. Soltanto decompressione, parsing e validazione di
byte identici vengono riutilizzati. Non memorizzare errori, valori parziali o
promesse rifiutate. Conservare i limiti di concorrenza e l'annullamento per consumer.
Non sostituire questa verifica con una cache senza versionamento dell'intero
profilo dell'ente o del corpus.

L'indice CPV conserva fino a 256 prove di validazione completa, legate a
partizione, SHA-256 compresso, cardinalità e dimensione dichiarata. I 96 KiB
riservati alle prove sono sottratti agli 8 MiB della cache degli shard.
Una rilettura verifica ancora hash, identità, cardinalità e fingerprint del
file; byte nuovi richiedono la validazione completa di tutti i record.
Il confronto locale Node 24 su 256 shard riduce la mediana CPU calda da
820 a 492 ms, con gli stessi valori e ordine degli array. Non dimostra un
risparmio in fattura: il picco RSS del test cresce da 308 a 344 MiB e non emerge
un vantaggio affidabile a freddo. Le proprietà degli oggetti JSON possono
essere serializzate in ordine diverso dopo il riuso della prova.

## Misura locale del 30 settembre 2026

Sei dossier: Mantova, Milano, Roma, Bologna, Napoli e Firenze. Stesso Node 25.8.2,
stessi snapshot, tre passaggi nello stesso processo. Dopo il caricamento iniziale,
il batch consumava 2,8–3,4 secondi CPU; con il profilo finanziario e gli indici
riutilizzati consuma 1,7–4,8 millisecondi CPU. Il nuovo passaggio freddo consuma
466 millisecondi CPU; RSS del processo circa 430 MB.

Il confronto campo per campo conserva i valori dei sei dossier. Digest della
proiezione finanziaria prima e dopo:
`6832ab36d6a1cd2e40d1c5e62e698cf70f6fa07931a0da9a930e4134b7d16161`.
Il profilo completo delle schede enti conserva patrimonio e servizi scolastici.
Questa misura isola il calcolo locale, non descrive latenza di rete o fattura.

## Profilo completo: misura e dimensionamento

Il benchmark `scripts/bench/municipal-profiles.mjs` include anche scuole e patrimonio
nelle sei schede sopra, senza rete. Confronto finale su Node 24.19.0, stessi
snapshot, tre passaggi per processo prima e dopo. La CPU del batch caldo passa
da 5.532–6.519 ms a 52–58 ms. Il digest dell'intero profilo resta
`573f48c19c0e9de1480d3460b57a1cfccd8a817fb1a62e32fbf656aeab602482`.
RSS osservata nei passaggi caldi: 437–453 MiB prima e 557–558 MiB dopo.
Il primo passaggio, che include il caricamento iniziale, passa da circa
7.257 ms a 3.722 ms CPU: il beneficio caldo non descrive il costo di un nuovo processo.

Le prove precedenti a 32 e 48 MiB continuavano a espellere chunk utili. Il budget
dedicato al patrimonio è 96 chunk e 64 MiB serializzati, senza aumentare la
memoria configurata delle funzioni. Il peso serializzato non è un limite
all'heap totale; la RSS locale non misura la memoria della produzione.

Con `--scan`, lo stesso benchmark attraversa 120 Comuni distribuiti nel corpus,
superando il numero di elementi della cache. Il batch caldo passa da
53.646–55.021 ms a 8.604–8.786 ms CPU. RSS osservata: 457–484 MiB prima e
516–524 MiB dopo. Digest invariato:
`02736d9468943eeef7c09030484129272729c34bd2353d148c306d6ff6bbb299`.
Il confronto mostra il costo in memoria del riuso; non giustifica un aumento
illimitato della cache. I tempi variano con macchina e carico: non sono una
previsione di latenza o risparmio in fattura.

Il collegamento MIM usa ora la ricerca binaria sul codice ISTAT, ordinamento
garantito dall'ETL e verificato sull'intero dataset nel test del lookup. Legge
al massimo quattro chunk per Comune invece di cercare il codice in tutte le
celle. Restano riconciliati codice catastale, anno, schema, copertura e metadati
pubblici. Le query generiche API/MCP conservano scansione, cursori e limiti.

Il test che attraversa tutti i dataset interrogabili mantiene il suo limite
originale di 32 MiB di crescita dell'heap dopo garbage collection. Aumentare
indiscriminatamente la cache generale lo violava; la separazione per dominio
conserva il controllo senza alzarne la soglia.

Riprodurre la misura con:
`node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs scripts/bench/municipal-profiles.mjs`.
Confrontare a macchina libera e con lo stesso runtime; il primo passaggio
include il caricamento iniziale. I controlli sui byte compressi e sul loro hash
restano attivi anche a cache calda. Una scansione oltre il budget continua a
espellere gli elementi meno recenti: questa ottimizzazione non ferma un crawler
che richiede sempre dati nuovi. Il risparmio in fattura richiede il confronto
su 24 ore dopo il rilascio, non l'estrapolazione di questi tempi locali.

## Crawler e WAF

Il proxy ammette i crawler dichiarati sotto il limite esistente di 30 richieste
al minuto per IP, condiviso tra le route costose, e 600 richieste al minuto per
istanza. Il limite delle API resta separato. Le radici dei sottodomini vengono
risolte prima del controllo; gli asset sono fuori dal matcher.

Il fallback in memoria non è un limite distribuito. In Vercel verificare anche
le regole WAF prima delle funzioni. Il 30 settembre 2026 il limite già presente
per impronta JA4 è stato esteso ad Amazonbot, Bytespider e Applebot-Extended,
oltre a ClaudeBot, GPTBot, CCBot e Meta-ExternalAgent. Soglia: 30 richieste ogni
60 secondi, risposta 429. Il 1 ottobre la soglia JA4 è stata ridotta a 10/minuto
per regione e la regola per IP allineata alle stesse sette famiglie.
Queste regole limitano lo scraping dichiarato. Dal 3 ottobre 2026 si aggiunge
il ruleset gestito **AI Bots → Deny**, pubblicato su autorizzazione del
responsabile del progetto: può bloccare anche ricerca e accessi AI avviati
dall'utente. Le eccezioni dei limiter non prevalgono su questo ruleset.

Dal 16 dicembre 2026 **Bot Protection → Challenge** chiede una verifica del browser
al traffico automatico non riconosciuto. `/api/mcp` e `/mcp` hanno un'eccezione, con un
limite di richieste per IP: i client MCP non sono browser e non la supererebbero. La regola
`procurement-cloud-browser-check` applica invece **Challenge** soltanto a
GET/HEAD da ASN 45102 verso `/enti/[codice]/appalti`, `/appalti/operatori` e
`/appalti/operatori/[ref]`. Conserva eccezioni per User-Agent dichiarati di
ricerca e anteprime, senza azioni Bypass. L'ASN identifica la rete, non l'autore;
le stringhe User-Agent non sono una verifica d'identità.

Se utenti reali di quella rete non superano il checkpoint, riportare solo
questa regola a Log. Dopo ogni variazione verificare filtri, navigazione HTML/RSC,
ricerca, health e inizializzazione MCP. Il conteggio delle challenge non misura
CPU risparmiata: confrontare periodi completi con stessi ambiente, durata e fuso.
Le richieste che superano la challenge sono fatturate normalmente.
[Bot Management](https://vercel.com/docs/bot-management),
[costi WAF](https://vercel.com/docs/vercel-firewall/vercel-waf/usage-and-pricing).

Un'impronta può essere condivisa o cambiare; il limite JA4 non è un tetto globale
alla spesa. Un User-Agent è falsificabile. Non bloccare un intero ASN o tutti i
browser per una classificazione sospetta. I limiti per IP sulle route enti e
operatori rimangono quelli già attivi. Estendere una soglia stretta a tutte le
pagine può penalizzare reti condivise: richiede una revisione del perimetro.
Non abilitare una challenge globale che interrompa API o MCP. Cambiare la
politica di accesso degli agenti AI richiede una decisione esplicita del progetto.
Se serve una challenge, provarla su una route
precisa e verificare browser, lettori assistivi, crawler di ricerca e trasporti.

## Scelte operative

- Nei calcoli monetari ANAC mantenere interi `BigInt` e scala decimale fino
  alla fine della somma: formattare ogni totale parziale aumenta le conversioni.
  Non passare a `Number` né arrotondare i subcentesimi. I confronti rapidi con
  zero presuppongono il controllo del formato canonico, incluso il rifiuto dello
  zero negativo, al confine dei dati. Verificare somme e ranking oltre la
  precisione di `Number`, scale diverse, importi nulli e partizioni non attribuite.
- Riutilizzare aggregati ANAC e pack esistenti. Aggiungere nuovi duplicati solo
  dopo aver misurato un hot path ancora costoso; non perdere controlli, coorti
  o provenance per risparmiare parsing.
- Conservare Fluid Standard, regione e quote attuali finché un confronto su
  traffico e carico equivalenti non giustifica una variazione. Ridurre memoria
  o durata massima non elimina il lavoro necessario.
- Conservare le preview manuali e raggruppare modifiche compatibili in una PR.
  Il risparmio dipende dai deployment effettivamente avviati, non dal numero
  dei commit conservati su GitHub. Vedi [DEPLOYMENT_APPROVAL.md](DEPLOYMENT_APPROVAL.md).
- Il 30 settembre il progetto è stato fissato a Enhanced (8 core, 16 GB RAM,
  64 GB disco). Il pannello Elastic indicava Turbo da 30 core per la prossima build; Enhanced aveva già
  pubblicato correttamente lo stesso commit fallito su Standard. È un tetto
  alle risorse, non una percentuale di risparmio: confrontare anche la durata
  fatturata della prossima build. Nessun nuovo deployment diagnostico avviato.
- Il supporto ha confermato esaurimento del disco durante la pubblicazione su
  Standard. Non tornare a 32 GB né escludere snapshot necessari senza prova
  del packaging e del picco disco. Le dimensioni NFT non sono né il numero
  delle funzioni pubblicate né la loro dimensione fisica dopo raggruppamento.
- Conservare produzione, alias e rollback. Rivedere la retention delle preview
  separatamente: la cancellazione non risolve il costo CPU e non viene eseguita
  come parte di questa ottimizzazione. Non acquistare una VPS per correggere
  rendering ripetuti che resterebbero costosi anche altrove.

## Verifica prima di consegnare

1. Test Node mirati per routing, limiti, identità e corruzione dopo un cache hit.
2. `node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs scripts/bench/municipal-footprints.mjs`.
   Confrontare stesso Node, macchina e dati; conservare digest, CPU, RSS e fasi
   fredde/calde. Il benchmark non è una stima della fattura.
3. Gate full e controlli dei trace. Gli alias ISR devono includere gli snapshot
   necessari e non l'intero corpus integrato quando usano solo dati finanziari.
4. Il gate produzione `scripts/browser/runtime-cache.mjs` verifica HIT,
   uguaglianza delle risposte, RSC e bypass dei filtri. La cache su disco del
   server locale può ripartire come STALE senza TTL dopo un riavvio: il gate
   richiede che la rigenerazione ripristini HIT e TTL entro 5 secondi. Vercel
   usa la propria cache ISR durevole, distinta per deployment; verificarne i
   segnali CDN dopo il rilascio. Il gate salva prove in
   `artifacts/browser/runtime-cache/`. Verificare anche mobile, tablet, desktop,
   tastiera, prefetch, overflow ed errori di idratazione.
   Per i clic E2E preferire `page.locator(...).click()`: attende visibilità e
   posizione stabile del controllo anche dopo uno scroll. Conservare le
   verifiche sull'URL e sul contenuto, senza sostituirle con attese fisse.
5. Dopo il deployment verificare READY, cache CDN reale, filtri e sottodomini.
   Confrontare almeno 24 ore complete per route: invocazioni, CPU per richiesta,
   HIT/MISS, 429, errori e p95. Monitorare anche letture/scritture ISR, trasferimento
   e memoria: spostare un costo non significa eliminarlo.

Fonti: [cache CDN Next.js](https://nextjs.org/docs/app/guides/cdn-caching),
[ISR Vercel e costi](https://vercel.com/docs/incremental-static-regeneration/limits-and-pricing),
[macchine di build](https://vercel.com/docs/builds/managing-builds#build-machines).

## Osservazione produzione, 23 ottobre 2026

In circa 12 ore, Observability ha attribuito ~201k invocazioni e ~3 ore Active CPU
a `/enti/[codice]/appalti` (route dinamica), contro ~2,5k invocazioni sullo snapshot
ISR. La vista `operators&metric=value` (linkati dalla scheda ente) restava dinamica:
ora condivide uno snapshot dedicato `operators-value`. Il proxy applica inoltre il
tetto di 30 req/min per IP a ogni client sulle superfici ANAC ente/operatore, non
solo ai crawler dichiarati. Filtri CPV/anno, paginazione e dettaglio operatore
restano dinamici. Confrontare invocazioni, HIT/MISS e 429 su almeno 24 ore dopo
il deploy; il WAF resta il limite distribuito.

## Verifica del consumo residuo, 1 ottobre 2026

Nel ciclo 23 settembre–23 ottobre, al momento della verifica, DVNS totalizza
232 ore e 45 minuti Active CPU, il 99,8% della squadra. Gli altri progetti
non spiegano il consumo residuo.

La finestra produzione 30 settembre 23:14–1 ottobre 11:14 (ora italiana)
mostra circa 112 mila invocazioni e 7 ore Active CPU per gli appalti degli enti;
16 mila e un’ora per gli operatori. Sono valori arrotondati della dashboard; la finestra attraversa più revisioni
e serve a identificare le route dominanti, non a confrontare due deployment.
Nel campione consecutivo esportato delle 11:19–11:20, 59 invocazioni della stessa
produzione risultano MISS: 6 dichiarano Meta-ExternalAgent, le altre User-Agent
browser. Queste stringhe non provano l’identità dei client. I filtri effettivi e
il dettaglio operatore spiegano molti percorsi dinamici; i link propagavano anche
`operator` in viste che non lo usano. Con la correzione, 16 URL del campione
possono riusare le quattro viste già previste, senza aggiungere chiavi ISR.
Il campione non è una stima della quota su un’intera giornata.

Riprodurre il costo del percorso HTTP completo, non solo quello del loader:
server `next start`, stesso Node e corpus, campione di URL reali sanitizzato,
CPU del processo prima/dopo e profilo `--cpu-prof`; includere un secondo campione
che attraversa tutti i 256 shard, superando gli slot della cache. Distinguere
caricamento iniziale, rendering dinamico e risposta ISR calda. Confrontare i dati
nel DOM: l’HTML statico e quello in streaming possono differire nei placeholder.
Non attribuire il risparmio locale alla fattura. Prima di cambiare ancora budget
cache o hardware, misurare CPU/1.000 richieste, MISS, URL distinte, memoria,
errori e scritture ISR dopo il deployment, su finestre della stessa revisione.

### Confrontare il costo delle macchine

Alle tariffe pubblicate il 1 ottobre 2026, Elastic costa $0,0035 per CPU-minuto
e Enhanced $0,028 per minuto (8 core). A parità di durata, Enhanced costa il
doppio di Elastic a 4 core, quanto Elastic a 8 core e meno di Elastic a 30 core.
Il rapporto 8× confronta unità diverse: minuto della macchina e CPU-minuto.
Il costo effettivo dipende dai core assegnati e dai minuti fatturabili arrotondati,
che includono anche la fase dopo la build. L'ultima produzione #710 riporta
11 minuti fatturabili e 88 CPU-minuti: circa $0,308 prima di crediti e imposte.
Questo non dimostra un risparmio rispetto a una build Elastic comparabile.

Fonti: [tariffe Vercel](https://vercel.com/pricing),
[minuti fatturabili](https://vercel.com/changelog/deployments-now-show-billable-duration-and-cpu-minutes).

Le pagine di catalogo e copertura usano cataloghi e prove di rilascio, non le
righe dei dataset. Il controllo dei trace deve richiedere tutti questi metadati
ed escludere le righe solo da quelle pagine/API. Il dettaglio operatore deve
conservare tutti i pack dello storico, senza aggiungere gli indici di ricerca
dell'elenco. Gli inventari NFT sono logici: non sommarli per stimare il disco
o i byte dei pacchetti fisici raggruppati da Vercel.
