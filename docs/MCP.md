# Server MCP

## Scopo

Il server MCP espone i dati pubblici già disponibili nel portale attraverso un contratto unico, read-only ed estensibile. Non sostituisce provenance, metodologia o cautele: le restituisce insieme ai dati.

La prima interfaccia testuale deterministica del portale è documentata separatamente in
[ASSISTENTE.md](ASSISTENTE.md): non è un provider LLM e non inoltra prompt al server MCP.

L'endpoint Streamable HTTP canonico è `/api/mcp`. `POST /mcp` e `OPTIONS /mcp` sono alias compatibili, mentre `GET /mcp` resta la pagina di presentazione: un client configurato con il percorso breve non riceve quindi un 405. L'implementazione usa l'SDK TypeScript ufficiale e mantiene compatibilità stateless con i client MCP della generazione precedente.

Le procedure per collegare l'endpoint esistente a Manufact, ChatGPT e Claude, insieme a starter
prompt e casi di review, sono in [MCP_DISTRIBUTION.md](MCP_DISTRIBUTION.md). L'endpoint canonico non
va duplicato su un secondo runtime.

## Superficie pubblica

- Tool `list_datasets`: catalogo completo con identificativo stabile, filtri, freschezza e caveat,
  più la sezione `mobilityLiveTools` per i feed GTFS-RT della mappa mobilità.
- Tool `query_dataset`: query tipizzata; `limit` e `offset` sono accettati soltanto dagli adapter
  che li dichiarano nel catalogo, con limite massimo di 100 record per pagina.
- Dataset `dati_sito`: elenco e lettura di ogni gruppo di dati pubblicato (sezione
  [Tutti i dati del sito](#tutti-i-dati-del-sito)).
- Tool `mobilita_roma_bus_live`: posizioni live degli autobus ATAC e Roma TPL a Roma, con filtro
  opzionale `linea` e `limit`, fonte e timestamp del feed, avviso «dato live, non storico» e link
  alla pagina `/mappe/mobilita?vista=bus-live`. Collegato alla MCP App `ui://mobilita/roma-bus-live.html`.
- Le risposte dei tool sono limitate a 750.000 byte UTF-8; una query che supera il budget restituisce `response_too_large` invece di produrre un payload non delimitato.
- Resource `dvns://datasets`: copia JSON dell'array catalogo dataset (stessa forma storica).
- Resource `dvns://mobility-live-tools`: elenco JSON dei tool mobilità live e URI della MCP App associata.
- Resource `dvns://related-mcp-services`: endpoint pubblici complementari, separati dagli adapter
  DVNS e mai inoltrati automaticamente.
- Resource `ui://mobilita/roma-bus-live.html`: mappa MCP App (MapLibre 6 in bundle + stile Liberty
  OpenFreeMap) per visualizzare le posizioni restituite dal tool; i metadati `_meta.ui.csp`
  dichiarano i domini caricati dallo stile (`tiles.openfreemap.org`).
- Capability `prompts`: i cinque starter prompt della distribuzione (`docs/MCP_DISTRIBUTION.md`)
  sono esposti anche via `prompts/list` e `prompts/get`, che resta la fonte unica dei testi.

I dataset live interrogano soltanto adapter ufficiali già usati dalle API del sito. I dataset snapshot leggono gli artefatti versionati e validati dagli ETL.

Su Vercel, `spesa_pa_dettaglio` e `salute_posti_letto` riusano `/api/dati/[dataset]`
sul dominio pubblico canonico: MCP non contiene gli shard del corpus. L'API mantiene
validazione, provenance e cursori; il trasporto non accetta host del chiamante,
non inoltra credenziali, non segue redirect, non ritenta e limita tempo e byte.
Non aggiunge cache Next per ogni query: resta la cache HTTP già presente nell'API.
Anche le preview Vercel interrogano il corpus **pubblicato**; per verificare nuovi
snapshot non ancora pubblicati usare le API della preview e i gate locali.
In locale e nel self-hosting la selezione resta diretta sugli snapshot. Le query
MCP con filtri strutturati SIOPE e gli altri adapter mantengono il proprio percorso.

`anac_operatori` usa lo stesso indice storico nazionale delle pagine `/appalti/operatori` e dell'assistente BYOK. Accetta **uno solo** di `query` (denominazione, 3-120 caratteri), `code` (riferimento pubblico `op-########` dello snapshot) o `measure` (`awardCount` o `attributedValue`, classifica); senza selettore restituisce le prime posizioni per conteggio. `limit` è tra 1 e 10, predefinito 5: limita le imprese, oppure i CIG recenti nella scheda. I risultati mantengono valori decimali esatti in EUR, date di osservazione e delle fonti, copertura, hash e limiti. Non accetta anni o territori che il contratto non sa filtrare. I riferimenti operatore possono cambiare tra snapshot.

Esempi: `{"dataset":"anac_operatori","query":"autostrade","limit":5}` e `{"dataset":"anac_operatori","measure":"attributedValue","limit":5}`. Per una scheda, usare `code` con un riferimento restituito dalla ricerca. Il conteggio completo delle aggiudicazioni, il valore attribuibile all'operatore unico e il campione di CIG recenti restano distinti: aggiudicazione non significa pagamento o incasso. La chat limita ulteriormente il campione a 3 CIG e dichiara le omissioni; non mantiene un inventario separato dei dataset nel prompt.

`anac_cig_snapshot` espone la replica aggregata e verificata dei dodici file CIG 2025: copertura, hash, conteggi, procedure, fasce di importo e limiti interpretativi. Non simula una ricerca live per CIG o fornitore. `pnrr_asili` espone il verticale Italia Domani per CUP e accetta `cup`, `query`, `region`, `province`, `limit` e `offset`; restituisce sempre provenienza e avvertenza che il finanziamento non è un pagamento. `inps_invalidita_civile` espone spesa nazionale, stock e nuove pensioni regionali mantenendo distinti perimetro, unità e copertura. Non espone dati comunali o individuali. `inps_pensioni_vigenti` espone lo stock delle pensioni erogate dall'INPS al 1 gennaio 2026, la composizione per natura, categoria e gestione, e la serie dei conteggi 2012-2026. Non lo somma al Casellario ISTAT. `cpt_finanza_regionale` espone entrate, spese e saldo contabile territorializzato della PA consolidata, includendo formula, semantica del segno, popolazione, metodologia e hash delle distribuzioni. Non lo denomina residuo fiscale. `mef_irpef_comunale` restituisce Regioni, Province o Comuni paginati del rilascio 2024, mantiene espliciti segreto statistico e riga non attribuita e chiama la misura soltanto “imposta netta dichiarata”. Non la combina con CPT e non espone il file comunale completo. `opencoesione_progetti` espone anche indicatori derivati ricostruibili per tema, natura e stato; media per progetto e rapporto pagamenti/costo conservano sempre le relative cautele.

`siope_comuni` con `query` (nome del Comune) o `code` (codice fiscale o Codice IPA) restituisce soltanto i pagamenti dell'anno dei Comuni trovati, con `selection.total`. Un nome esatto risponde da solo ("Roma" è Roma Capitale) e `selection.otherMatches` nomina fino a 20 altri Comuni che contengono la parola; senza nome esatto arrivano al massimo 10 Comuni, prima i nomi che iniziano con la parola, poi i più popolosi. `siope_entrate_comuni` usa lo stesso ordine; nessun risultato non è spesa zero. `siope_asl`, `siope_province`, `siope_regioni` e `siope_citta_metropolitane` con `query` o `code` aggiungono `entityTotals`, il totale annuo dell'ente dal dettaglio pubblicato in `/enti`. Per le ASL di Lazio e Campania `entityTotals` aggiunge `centralPayments`: i pagamenti che la centrale regionale (LAZIOcrea) registra in SIOPE come ente separato per conto della singola ASL, con il totale noto degli anni chiusi, e la gestione unica regionale (SO.RE.SA., LAZIOcrea) che SIOPE non ripartisce per ASL e che resta un avviso, mai sommato.

Senza questi filtri, `siope_comuni` espone aggregati regionali completi entro il join IPA, le liste nazionali limitate
ai primi 100 Comuni per totale o pro capite e, dopo un refresh raw verificato, `distribution`: un
riepilogo senza righe comunali con quota nazionale, fasce dimensionali, regioni e quantili
nearest-rank pesati per Comune o residenti. Una query con filtro `region` non restituisce la
distribuzione nazionale: usa l'aggregato regionale in `regions` e dichiara sia il limite delle liste
parziali sia, in `queryLimitations.regionAggregateCoverage`, i Comuni e l'importo nazionale non
regionalizzabili. I quantili non vanno ricostruiti dai primi 100 e non sono classifiche di
efficienza o spreco.

`siope_entrate_comuni` espone gli **incassi di cassa** dei soli Comuni, 2024–2026, con
`year`, `region`, `code` (codice fiscale o IPA esatto), `query` (nome), `limit` e `offset`.
Usa lo stesso selettore di `/entrate` e `/api/entrate/comuni?anno=2025&regione=Lazio`:
`national` conserva il contesto nazionale in euro, `selection` somma tutti i Comuni filtrati
in centesimi e `municipalities` restituisce la pagina, non una classifica top-100.
Il campo `period` dichiara la copertura parziale (in particolare il 2026); `null` negli importi
comunali significa nessun movimento osservato, non zero. Fonti, hash e date di acquisizione
restano espliciti. L’API REST accetta `anno`, `regione`, `codice`, `q`, `limit` e `offset`:
anno predefinito 2026, massimo 100 righe, offset massimo 100.000. Parametri ignoti,
duplicati o non validi restituiscono HTTP 400, senza ripiego silenzioso sull’ultimo anno.
Non sono accertamenti né entrate di competenza, non si consolidano
trasferimenti e partite di giro, non si calcola alcun saldo di bilancio o residuo fiscale.

I dataset `siope_inventario_enti`, `siope_province`, `siope_regioni` e
`siope_citta_metropolitane` espongono rispettivamente il censimento SIOPE di tutti i tipi
di ente e i pagamenti di cassa 2024–2026 di Province, Regioni incluse le Province autonome,
e Città metropolitane. I tre perimetri contabili restano separati: Province e Città
metropolitane usano il comparto `PRO`, Regioni il comparto `REG`. I pagamenti sono righe
mensili tipizzate con centesimi interi, provenienza e join esatto codice fiscale→IPA; le
voci accettano soltanto `query`, `limit`, `offset` e `cursor`. L'inventario è census-only:
ASL e altri tipi censiti non vengono presentati come pagamenti disponibili. La copertura
2026 è quella effettivamente presente nel file nazionale e può essere parziale; assenza di
movimenti e zero osservato restano distinti. Non sono disponibili dati sanitari, aggregati
territoriali consolidati, confronti pro capite o ranking.
Per queste quattro nuove proiezioni acquisizione e pubblicazione sono manuali. La cadenza
dichiarata accanto a ogni fonte descrive il file ufficiale, non un refresh automatico del
prodotto; le informazioni di freschezza dei flussi comunali restano invariate.

`openbdap_ssn_conto_economico` restituisce il dataset snapshot OpenBDAP `spd_ssn_cce_elb_voccn_01_2024`.
Le voci `BA2080`, `BA1350`, `BA1750`, `BA0390` e `BZ9999` sono mantenute con codice e descrizione
ufficiali; gli importi sono costi di competenza economica del Conto Economico consuntivo, non
pagamenti di cassa. La risposta include aggregati nazionali, per codice geografico ufficiale e
per ente con chiave composita, oltre a provenienza, hash e copertura. La provenienza espone tre
input distinti (enti, nazionale e regionale), ciascuno con landing URL e SHA-256. `selectedAggregate`
indica esplicitamente il contesto: `national` senza filtri, `region` con il solo filtro regione e
`entity_match` quando è presente un codice ente, anche se accompagnato da una regione (in
quest'ultimo caso non viene inventato un aggregato). Il codice viene normalizzato una sola volta e
i limiti REST/MCP impediscono risposte non paginabili.
Le voci di consulenze,
collaborazioni, interinale e altre prestazioni di lavoro non vengono rinominate “gettonisti” o
“cooperative”, e il tool non produce classifiche di efficienza o giudizi sulla qualità sanitaria.

## Tutti i dati del sito

`dati_sito` legge i file del registro `scripts/ci/generated-artifacts.json`, le cartelle
di `CONTENT_FOLDERS` e le fonti di `src/lib/site-data/sources.ts`. Un file registrato
compare da solo: codice dal nome del file, titolo da `owner`, tabelle ricavate dal JSON
senza perdere valori (`src/lib/site-data/document.ts`).

- Senza `code`: elenco dei codici; `query` cerca nei titoli.
- Con `code`: documento e tabelle. Con `table`: righe, con `query`, `limit`, `offset` e `nextOffset`.
- Gli stessi codici funzionano con `spesa_pa_dettaglio` e come valore di `dataset`: i client
  che ricordano un elenco precedente arrivano comunque ai dati nuovi. Per questo `dataset` è
  testo libero nello schema MCP; l'assistente del sito mantiene l'enum.
- Nel registro `mcp.dataset` indica il dataset con filtri dedicati agli stessi dati;
  `mcp.only` esclude il file dal lettore generico quando è troppo grande o è un indice interno.
- Codici fiscali di persone, email e IBAN escono come `[oscurato]`.

I file restano in due route interne, `/api/dati-sito/documenti/[code]` e
`/api/dati-sito/archivi/[code]`: rispondono soltanto al server MCP, con una chiave
temporanea derivata da un segreto già presente nell'ambiente. Senza chiave danno 404.

`tests/site-data-catalog.test.mjs` fallisce se un file pubblicato o una lettura dal database
non è raggiungibile dall'MCP.

## Federazione senza proxy

Il servizio MCP di [Cruscotto Italia](https://cruscotto-italia.dati.gov.it/about.html#accesso-mcp),
gestito da AgID, è registrato come servizio correlato all'indirizzo:

```text
https://cruscotto-italia-mcp.agid.workers.dev/mcp
```

È utile per dati ricomposti per Comune e codice ISTAT. Non è una fonte primaria né un adapter
DVNS: il nostro server non inoltra richieste al Worker AgID, non assume la sua disponibilità e non
fonde automaticamente i suoi aggregati con i nostri. Questa separazione evita costi di proxy,
timeout concatenati, doppia cache e provenance ambigua.

Il client deve scoprire tool e versione al momento della connessione. La sequenza più economica in
token è `search_comune` → `comune_kpi`; `comune_dashboard` è riservato alle richieste che richiedono
array e serie di dettaglio. Copertura, licenza e aggiornamento restano quelli dichiarati dal
servizio e dalle singole fonti. L'implementazione è nel
[repository ufficiale AgID](https://github.com/AgID/cruscotto-italia).

## Aggiungere una fonte

I dati nuovi sono già leggibili con `dati_sito`. I passi seguenti servono solo quando
occorrono filtri dedicati.

1. Integrare e validare la fonte secondo `docs/ARCHITECTURE.md`.
2. Aggiungere un identificativo stabile a `DATASET_IDS` in `src/lib/mcp/catalog.ts`.
3. Aggiungere il descrittore a `datasetCatalog`, compresi filtri e caveat.
4. Implementare il ramo dell'adapter in `src/lib/mcp/datasets.ts`, riusando il modulo di dominio senza duplicare fetch o normalizzazione.
5. Aggiungere test offline per filtri, limiti, paginazione e semantica.
6. Verificare `tools/list` e almeno una `tools/call` sul server Next.js avviato localmente.

Un adapter non deve accettare URL arbitrari, SQL, percorsi file o nomi di funzione dal client. Gli input devono essere enum o campi di dominio con lunghezza e intervalli limitati.

## Sicurezza e privacy

- Nessun tool modifica dati o avvia refresh.
- Nessuna credenziale di ingestione passa al client.
- Il body HTTP dichiarato è limitato a 1 MB.
- Se `Origin` è presente, deve coincidere con l'origine del deployment, con un
  connector browser noto (ChatGPT/`platform.openai.com`, Claude/`console.anthropic.com`,
  Cursor) o con una voce esplicita in `MCP_ALLOWED_ORIGINS`. Senza `Origin`
  (CLI, curl, server-side) la richiesta passa il check; è per questo che un
  probe locale funziona e un connector web può ricevere `403 Origin non
  consentita` se l'origine non è in allowlist. Preferire
  `https://www.dovevannoinostrisoldi.com/api/mcp`: l'apex senza `www` risponde
  `308` e alcuni client non riprovano il `POST`.
- Le richieste browser ricevono una preflight CORS solo per origini autorizzate. La superficie HTTP pubblica è intenzionalmente stateless e limitata a `POST` e `OPTIONS`; non espone sessioni SSE tramite `GET` o `DELETE`.
- In produzione gli host pubblici ammessi vanno dichiarati, separati da virgola, in `MCP_ALLOWED_HOSTS`. Su Vercel vengono considerati anche `VERCEL_PROJECT_PRODUCTION_URL` e `VERCEL_URL`.
- Ogni dataset accetta soltanto i filtri dichiarati nel catalogo. Un filtro incompatibile produce un errore esplicito e non viene ignorato.
- Le risposte non sono memorizzate in cache condivise dal route handler MCP.
- L'autenticazione MCP non è richiesta finché la superficie resta composta esclusivamente da dati pubblici e operazioni read-only. Prima di introdurre dati privati o mutazioni occorre aggiungere OAuth 2.1 e Protected Resource Metadata.

## Limiti operativi

Le fonti live possono essere indisponibili o lente. In quel caso il tool restituisce un errore esplicito e non sostituisce il dato con valori simulati. I limiti e le date di riferimento delle singole fonti restano quelli documentati nel catalogo del portale.

Il route handler abortisce la richiesta dopo 12 secondi e dichiara `maxDuration` 15, così un client che ritenta dopo un timeout non brucia 60 secondi di compute a colpo. Gli stream `subscriptions/listen` restano aperti al massimo tre secondi dopo l'acknowledgement SSE: basta al client per registrare la notifica e libera prima la capacità della funzione. Un limitatore in memoria (30 POST al minuto per IP, solo se `X-Forwarded-For` è presente) e un bulkhead da 8 richieste frenano i burst sulla stessa istanza: non sono un tetto globale. Su Vercel è attiva una regola WAF equivalente per `POST /api/mcp` e `POST /mcp`; `HEAD` e `OPTIONS` restano esclusi per non rompere discovery e preflight. I test di carico ordinari usano concorrenza 6 e restano sotto il cap, mentre il limite esatto `30 + 1` è verificato dalla suite della route. La configurazione segue la [documentazione WAF ufficiale](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules).

### Avvisi TED con committenti in Italia

`query_dataset` con `dataset: "spesa_pa_dettaglio"`,
`code: "ted-avvisi-italia-2026-08"`, `query` e `limit` espone lo stesso
archivio mensile di `/appalti/ted` e `/api/dati/ted-avvisi-italia-2026-08`.
2.825 avvisi pubblicati ad agosto 2026; nessuna misura monetaria o join ANAC.
Fonte, data di pubblicazione per riga, acquisizione, paesi e limiti restano
nel risultato. [Contratto TED](TED_NOTICES.md).

### Catalogo nazionale PNRR

`pnrr_progetti` legge le righe integrate `pnrr-progetti`, distinte dal verticale
`pnrr_asili`. Filtri esatti per CUP, missione, componente, misura/submisura,
CF attuatore e codici territoriali, con cursor vincolato al rilascio. La stessa
vista è in `/pnrr` e `/api/pnrr/progetti`. I conteggi riguardano registrazioni
CUP/CLP/submisura; il finanziamento non è pagamento. Contratto, esempi e limiti
in [PNRR_PROJECTS.md](PNRR_PROJECTS.md).

Il Conto Annuale storico 2020 è interrogabile con `spesa_pa_dettaglio` e i codici
`rgs-conto-annuale-costo-2020` e `rgs-conto-annuale-personale-2020`.
La chiave `Codice amministrazione RGS` va associata ad `Anno`; una ricerca come
`U:11799` filtra le celle, senza eseguire join o somme.
[Perimetri e limiti](CONTO_ANNUALE.md).

### Funzioni comunali OpenCivitas

`opencivitas_funzioni` raccoglie i 24 rilasci per funzione (2018, 2019, 2021,
2022). `year` e `sector` sono obbligatori: `sector` accetta `istruzione`,
`polizia`, `viabilita`, `rifiuti`, `sociale-asili`, `amministrazione`. Serve
anche `region` o `code`. Un valore assente o non ammesso produce un errore con
l'elenco dei valori validi.

Ogni coppia legge un solo snapshot e ne conserva famiglia (`family`), lock,
esclusioni, provenance e caveat: nessuna risposta mescola annualità o funzioni.
I servizi totali restano nei dataset `opencivitas_fabbisogni*`.

Gli id precedenti `opencivitas_<funzione>_<anno>` sono alias in dismissione:
`query_dataset` li accetta e risponde come prima, ma `list_datasets`,
`/for-agents` e l'assistente non li mostrano. Le route HTTP
`/api/spese/opencivitas-<anno>-<funzione>` non cambiano.
