# Freshness, refresh e observability delle fonti

DoveVannoINostriSoldi non usa la parola **live** come sinonimo di polling continuo. Il dato può essere aggiornato soltanto quando la fonte ufficiale pubblica nuova informazione.

L'obiettivo operativo è diverso: **rilevare ogni nuovo rilascio ufficiale il prima possibile, conservarne la provenienza e non servire dati inventati quando l'upstream ha problemi**.

## Principi

1. La cadenza ufficiale della fonte e la frequenza con cui la controlliamo sono due concetti distinti.
2. Il discovery può essere più frequente della pubblicazione, ma non rende il dataset più recente della fonte.
3. Gli outage delle fonti non devono rendere non deterministica la CI del codice.
4. I retry sono limitati ai problemi transitori; gli errori permanenti e gli errori di schema restano visibili.
5. Ogni fetch server verso una fonte integrata deve passare progressivamente dal layer `src/lib/data/source-fetch.ts`.
6. Nessun endpoint interno di refresh accetta URL arbitrari.
7. La cache è segmentata per source tag, in modo da invalidare una fonte senza svuotare tutto il sito.

## Inventario degli snapshot

L'elenco operativo degli snapshot committati è in
[SOURCE_SNAPSHOT_INVENTORY.md](SOURCE_SNAPSHOT_INVENTORY.md): periodo nello
snapshot, URL ufficiale, controlli, workflow, modo di aggiornamento e rollback.
È generato dal registro `scripts/ci/generated-artifacts.json`. Un inventario
stale fallisce la CI.

Questo risponde a [#189](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/189)
prima di automatizzare una fonte alla volta. Non sostituisce la tabella delle
cadenze qui sotto.

## Componenti

### `source-policy.ts`

È il registro operativo delle sorgenti. Per ogni fonte dichiara:

- proprietario;
- URL ufficiale;
- cadenza pubblicata o natura periodica;
- frequenza di discovery;
- durata cache dei dati;
- soglia di stale soltanto quando ha senso assegnarla;
- timeout;
- numero massimo di retry;
- cache tag.

Questa è configurazione di dominio, non configurazione della UI.

### `source-fetch.ts`

È l'unico fetch layer generico per gli upstream ufficiali.

Garantisce:

- allowlist per host e HTTPS;
- richieste read-only (`GET` / `HEAD`);
- User-Agent identificabile;
- timeout per sorgente;
- retry limitato su `408`, `425`, `429` e `5xx` transitori;
- cache/revalidation Next.js;
- tag per sorgente;
- nessun parsing o recupero silenzioso degli errori di schema.

La validazione semantica resta responsabilità dell'adapter specifico.

### `/api/fonti/stato`

Espone observability separata dal dato economico. Per ora esegue probe reali soltanto sugli adapter attivi e maturi. Una fonte mappata ma non ancora integrata viene indicata come **non ancora sondata**, non come online/offline per supposizione.

### Calendario dei documenti programmatici

`/fonti/calendario` registra le principali pubblicazioni annuali del ciclo di
bilancio con stato, data o finestra attesa, periodo di riferimento, URL
ufficiale e `observedAt`. Il registro è curato e versionato: una finestra
abituale non viene trasformata automaticamente in una scadenza o in un ritardo.

La disponibilità documentale resta separata dall'integrazione dei dati. Il
calendario non estrae importi o previsioni dai PDF e non considera i loro
contenuti acquisiti dai dataset del sito finché non esistono un ETL, un hash e
un contratto verificato dedicati.

Questa prima superficie risponde alla
[#260](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/260).

### `/api/internal/refresh-sources`

Endpoint interno autenticato tramite `SOURCE_REFRESH_SECRET`.

Può:

- invalidare i tag di una o più fonti;
- invalidare le route che oggi usano ancora adapter precedenti al tag-based fetch layer;
- preparare il sistema al successivo accesso con semantica stale-while-revalidate.

Se il secret non è configurato l'endpoint risponde `503`: non esiste una modalità aperta di fallback.

### `.github/workflows/source-refresh.yml`

Workflow **solo manuale** per invalidare cache, non per aggiornare gli snapshot.
Richiede `REFRESH_URL` e `SOURCE_REFRESH_SECRET` nell'ambiente
`source-operations`; se mancano fallisce esplicitamente. Le cache hanno già
revalidation temporale: non ripristinare un cron orario che le svuoti anche
quando la fonte non è cambiata.

### Refresh senza intervento quotidiano

L'ambiente GitHub `source-operations` ammette soltanto la **branch `main`**,
tramite una deployment branch policy di tipo `branch` (non tag). Dal 22 settembre
2026 non richiede un reviewer prima dell'esecuzione. La credenziale esistente del
Data Bot resta nell'ambiente; non è esposta ai workflow delle PR.

Il bot acquisisce e valida i dati, quindi apre o aggiorna la propria PR su
`automation/data/*`. **Non esegue merge**. Restano i controlli obbligatori di
`main`, la risoluzione dei thread e la revisione della proposta. Il publisher
rifiuta eventi diversi da schedule/dispatch su main, file fuori allowlist,
provenienza incoerente e una base cambiata durante la generazione.

Le undici pubblicazioni automatiche già censite nell'inventario sono SIOPE
comunale e non comunale, debito, pagella governi, OpenCoesione, OpenCivitas,
Consulenti, partecipazioni MEF, atlanti Imprese e Istruzione, Legge di Bilancio.
Ogni fonte mantiene workflow, cadenza, timeout e branch propri. Questo non
trasforma i dataset manuali o i monitor di sola discovery in refresh automatici;
la #189 resta aperta per la copertura restante. Gli URL o gli anni fissati nei
contratti richiedono ancora revisione quando cambia il perimetro della fonte.

A contenuto invariato non si apre una PR né si avvia una build Vercel. Debito,
pagella e bilancio non scaricano Chromium durante l'installazione: eseguono
validator di dati, non test browser. La CI di produzione conserva il browser e
tutti i propri controlli.

Controllo operativo dalla pagina Actions: il run deve terminare con successo,
non restare `waiting`. Nel log del publisher `NO_CHANGE` indica contenuto
invariato; `CREATED` indica una nuova proposta e `ALREADY_PUBLISHED` una proposta
già gestita. Un run riuscito non significa che la produzione sia aggiornata:
servono ancora merge e deployment. La prima verifica del 22 settembre su
[OpenCoesione](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/actions/runs/35732775392)
ha concluso `NO_CHANGE` senza creare PR.

Il controllo su un aggiornamento reale Consulenti ha rilevato un difetto:
la PR #595 conteneva i dati aggiornati senza l'inventario derivato, e la CI
l'ha bloccata. Il publisher rigenera ora l'inventario prima del digest e lo
include come companion esatto, senza autorizzare altri file di documentazione.
I test coprono cambio della data osservata, assenza di cambiamenti, symlink,
file estranei e avanzamento concorrente di main.

Il nuovo digest include un file che sette vecchie branch non proteggevano.
Per non reinterpretarne la provenienza, Consulenti, partecipazioni MEF,
OpenCivitas, OpenCoesione, pagella governi, debito e SIOPE comunale passano alle
corrispondenti branch `automation/data/<nome>-v2`. Le vecchie branch restano
intatte. Imprese, Istruzione, bilancio e SIOPE non comunale includevano già
l'inventario e mantengono i propri nomi. Dopo il merge di questa modifica,
non aggiungere commit umani alla branch gestita dal bot.

Il 23 settembre i dati Consulenti sono stati integrati con #615, chiudendo le
candidate #595 e #607. Dopo la candidata #678 chiusa senza merge su
`automation/data/consulenti-v3`, Consulenti riparte da
`automation/data/consulenti-v4`: il publisher non riapre una candidata chiusa
senza merge e non modifica la vecchia branch. Gli altri nomi restano invariati.

Dopo push e aggiornamenti della PR, il publisher ripete soltanto le letture:
al massimo cinque tentativi, con 15 secondi di attesa complessiva fra le chiamate.
GitHub può mostrare temporaneamente la revisione precedente. L'esaurimento dei
tentativi o una modifica concorrente rilevata ferma la pubblicazione;
non vengono riscritti titoli o descrizioni modificati nel frattempo. La base
di generazione resta vincolata al commit e alla descrizione, mentre il tip
corrente di `main` può avanzare indipendentemente.

Per sospendere una fonte disabilitare il suo workflow; per ripristinare il
controllo preventivo reimpostare il reviewer richiesto nell'ambiente, conservando
la restrizione a main. Non cancellare credenziali, artifact o branch del bot.
Un run fallito lascia disponibile lo snapshot già pubblicato e va diagnosticato
prima di un nuovo tentativo.

### Watchdog dei refresh

`.github/workflows/refresh-watchdog.yml` gira ogni giorno su `main` (#803, punto
A.2) ed esegue `scripts/ci/refresh-watchdog.mjs`. Per ogni `*-refresh.yml` con
una pianificazione legge lo stato del workflow e l'ultimo run riuscito su `main`,
di qualunque evento.

| Stato | Quando | Allarme |
| --- | --- | --- |
| `ok` | ultimo successo entro la soglia | no |
| `fermo` | workflow attivo senza successi oltre la soglia, oppure disattivato da GitHub (per inattività o fork) | sì |
| `mai-riuscito` | workflow attivo senza alcun run riuscito su `main` | sì |
| `sospeso` | workflow disattivato a mano: è la sospensione descritta sopra | no |

La soglia è di tre intervalli del cron più frequente, mai meno di 7 giorni:
7 giorni per i refresh ogni 6 ore e giornalieri, 21 per i settimanali, 93 per i
mensili. Con almeno un allarme il watchdog apre una sola issue, la aggiorna
quando cambia il quadro e la chiude con un commento quando tutti i refresh
attivi tornano a riuscire. Riconosce la propria issue dall'autore
`github-actions[bot]` e dal marcatore `<!-- refresh-watchdog -->`.

Il job usa soltanto il proprio `GITHUB_TOKEN` con `actions: read` e
`issues: write`: niente ambiente `source-operations` né credenziali del Data Bot.
Un cron di forma non prevista, un workflow assente dall'API o un errore HTTP
fanno fallire il run invece di produrre un quadro incompleto. Il riepilogo
compare anche nel summary del run.

La sezione «Copertura degli snapshot» del riepilogo conta i workflow
sospesi manualmente e affianca allo stato di ciascun workflow il periodo
e la data di osservazione di ogni artefatto, letti dall'[inventario del
commit](SOURCE_SNAPSHOT_INVENTORY.md). Il collegamento usa il percorso
esatto del workflow. Un artefatto senza data mantiene il valore dichiarato
nell'inventario. Un workflow senza corrispondenza mostra «assente in
inventario». La data di un run riuscito non sostituisce l'osservazione:
un controllo può riuscire senza trovare dati nuovi. Questa sezione
compare anche in `--dry-run` e non modifica le issue del watchdog.
Se il file non è leggibile, il watchdog gestisce comunque gli allarmi e
segnala nel riepilogo che i metadati non sono disponibili.

Prova in sola lettura, senza scritture su GitHub (in locale dietro un proxy serve
`NODE_USE_ENV_PROXY=1`):

```bash
GITHUB_REPOSITORY=Italian-Builders-Org/DoveVannoINostriSoldi node scripts/ci/refresh-watchdog.mjs --dry-run
```

### OpenCoesione snapshot versionato

OpenCoesione usa un flusso dedicato perché la dashboard deve rimanere disponibile anche durante un disservizio dell’upstream:

1. il workflow controlla l’API aggregata ufficiale ogni 6 ore con timeout e retry limitati;
2. schema, domini, interi monetari e riconciliazioni vengono ricalcolati prima della scrittura;
3. su errore transitorio viene mantenuto l’ultimo snapshot valido e il degrado resta visibile nei log;
4. il file viene committato soltanto quando cambia il payload normalizzato, esclusi i timestamp di osservazione;
5. l’API normalizzata usa cache CDN di 6 ore e stale-while-revalidate di 7 giorni.

La cadenza dichiarata dalla fonte resta bimestrale prevista. `/api/fonti/stato` classifica la freshness dalla data del rilascio ma non ripete il probe di rete: la reachability è controllata dal workflow dedicato.

### Italia Domani PNRR asili

Il verticale PNRR usa uno snapshot di quattro CSV ufficiali bloccati con SHA-256. La CI valida offline artefatto, metadati, copertura e join. Ogni lunedì il workflow `pnrr-childcare-refresh.yml` scarica in streaming i quattro asset e confronta hash e dimensione; una variazione apre un errore revisionabile e non aggiorna automaticamente i dati pubblicati. La rigenerazione manuale produce un artefatto candidato, mai un commit automatico.

La data di freshness è la `Data di Estrazione` comune ai quattro file, non il giorno in cui GitHub Actions li ha ricontrollati. Non viene assegnata una soglia “stale” inventata perché Italia Domani non dichiara nel contratto una periodicità garantita.

### Consulenti Pubblici

Il workflow controlla ogni 6 ore l'endpoint ufficiale usato dal portale. Gli importi vengono salvati in centesimi interi e l'anno corrente resta indicato come parziale. Se il contenuto non cambia, il timestamp di osservazione non produce un nuovo commit.

### OpenCivitas

Il rilascio comunale 2022 viene verificato ogni giorno sulle URL `/portale/`. L'ETL controlla i metadati degli indicatori, il join sul codice ISTAT, gli importi, i livelli dei servizi e gli avvisi della fonte prima di scrivere lo snapshot. La discovery delle annualità non si ferma alla prima pagina Liferay (spesso senza servizi totali): prova anche `delta=50` e l'indice di ricerca ufficiale.

Il server OpenCivitas non invia al momento il certificato intermedio della propria catena TLS. La verifica resta attiva: l'ETL aggiunge il solo certificato pubblico intermedio verificato e documentato in `scripts/etl/certs/README.md`. Non usa `--insecure`, proxy o fonti alternative.

Una nuova annualità non viene accettata alla cieca. Il workflow la rileva e si ferma con un errore esplicito, lasciando disponibile l'ultimo snapshot valido. Il portale espone già i servizi totali 2023 (`…/portale/w/2023-comuni-servizi-totali-indicatori-e-determinanti-1`); finché schema, definizioni e copertura non sono convalidati, il refresh resta bloccato sul 2022.

### OpenBDAP MOP

La ricerca delle opere pubbliche non dipende da alias OData scritti a mano. Il connettore controlla metadati e schema, ricava gli alias tecnici ufficiali e si ferma se una colonna richiesta cambia nome, significato o tipo.

Il refresh manuale può invalidare il tag OpenBDAP e la route `/api/opere`. La revalidation temporale resta attiva; al successivo accesso previsto vengono ricontrollati metadati e schema; i dati di una singola ricerca CUP hanno cache di 6 ore e possono essere serviti per altre 24 ore mentre avviene la riconvalida. La risposta espone separatamente data della fonte e momento del controllo della piattaforma.

### OpenBDAP pagamenti Stato — verifica del ripristino

Dopo un disservizio del dump CSV («Cannot convert data to csv») o un timeout dell'host,
controllare prima la fonte e poi la produzione:

```bash
# Dump CSV atteso: intestazioni testuali, non JSON Dataset Error
curl -sS 'https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/datastore/dump/<package-uuid>.csv?download=1' | head

# Produzione: ultimo rilascio disponibile (nessun filtro)
curl -sS 'https://www.dovevannoinostrisoldi.com/api/spese/stato'

# Produzione: periodo specifico — usare i nomi italiani anno/mese, non year/month
curl -sS 'https://www.dovevannoinostrisoldi.com/api/spese/stato?anno=2025&mese=8'
```

`year` e `month` non sono parametri riconosciuti: se presenti soli, la route restituisce
l'ultimo rilascio pubblicato (comportamento atteso, non un bug del filtro). Per scegliere
un mese contabile usare sempre `anno` e, se serve, `mese` (1–12).

### MEF IRPEF comunale

Il dataset è annuale e snapshot-managed. La pubblicazione della fonte, l'anno
d'imposta, l'anno delle dichiarazioni e il momento di osservazione restano
campi distinti. Il workflow dedicato può rilevare una nuova risorsa, ma non
aggiorna automaticamente URL, hash, schema o licenza nel source lock.

La CI ordinaria esegue soltanto il controllo offline sugli artefatti versionati.
Una nuova release viene rigenerata manualmente dopo la revisione del manifest;
se download, member ZIP, header, copertura o riconciliazioni divergono, i due
output precedenti restano invariati.

### Parlamento

Il monitor controlla ogni 6 ore i registri ufficiali di Camera e Senato. La validazione offline dello snapshot e del manifesto resta sempre obbligatoria. Un nuovo documento, un formato cambiato o un errore HTTP permanente interrompono il workflow e richiedono una revisione.

Timeout, errori di rete, risposte `408`, `425`, `429` e alcuni errori `5xx` vengono ritentati. I siti parlamentari possono inoltre rispondere con `403` ai runner automatici o restituire temporaneamente un CSV con campi indispensabili vuoti: in questi casi il controllo viene segnato come non riuscito e genera un avviso, ma non invalida l'ultimo snapshot verificato. Il monitor non completa i campi usando il manifesto e non registra un falso successo. Un valore presente ma malformato, un documento rimosso o un cambio di struttura restano invece errori bloccanti. Il timestamp pubblico non viene aggiornato durante questi fallimenti.

### Debito pubblico

Il workflow giornaliero scarica quattro cubi BDS della Banca d'Italia e il
dataset annuale Eurostat, quindi valida schema, serie, interi monetari e
riconciliazioni prima della scrittura atomica. Gli hash e le dimensioni dei file
grezzi vengono sempre ricalcolati e verificati durante il download.

La Banca d'Italia rigenera il contenitore ZIP a ogni richiesta: timestamp e hash
del trasporto possono quindi cambiare anche quando i CSV normalizzati sono
identici. Queste sole differenze non riscrivono lo snapshot e non producono un
commit. Hash, dimensioni e data di acquisizione già versionati vengono sostituiti
soltanto quando cambia il contenuto normalizzato o la versione upstream; una
variazione semantica continua a richiedere l'intera validazione.

### Pagella politico-economica dei governi

Il workflow `government-scorecard-refresh.yml` controlla ogni martedì AMECO e
le undici query Eurostat della pagina. È discovery settimanale: non trasforma una
serie annuale o trimestrale in un dato settimanale.

AMECO determina il voto soltanto fino all'ultimo anno comune osservato; le sue
previsioni restano escluse. Eurostat aggiorna i grafici secondo la cadenza della
singola serie. Ogni punto mantiene il proprio periodo e lo stato pubblicato
(`observed`, `provisional` o `estimated`). Un cambiamento genera una PR dati
separata dopo i controlli su filtri, paesi, periodi, unità, hash,
riconciliazioni e contratto runtime. Un errore di rete o di schema conserva
l'ultimo snapshot valido.

Il contesto documentato non viene estratto automaticamente dalle notizie: è
revisionato almeno ogni tre mesi, dopo eventi economici rilevanti e al cambio
di governo. La procedura completa è in
[PAGELLA_POLITICO_ECONOMICA.md](PAGELLA_POLITICO_ECONOMICA.md).

## Policy iniziali

| Fonte | Cadenza sorgente | Discovery DoveVannoINostriSoldi | Dati |
| --- | --- | ---: | ---: |
| IPA Enti | giornaliera | 1 h | 1 h |
| OpenBDAP · Pagamenti Stato e opere MOP | mensile + consuntivo annuale per i pagamenti; data propria per MOP | 1 h · invalidazione, metadati entro 2 h | 6 h |
| ANAC open dataset | mensile | 6 h | 24 h |
| OpenCoesione | bimestrale prevista | 6 h · workflow snapshot | 6 h · cache API |
| OpenCivitas | irregolare | 24 h · workflow snapshot | 24 h · cache API |
| MEF IRPEF comunale | annuale | 24 h · discovery snapshot | snapshot versionato |
| MIM · Atlante Istruzione | annuale; URL fissati per 2022/23–2024/25 | lunedì 06:17 UTC · verifica dei file registrati | snapshot versionato solo se cambiano i file |
| ReGiS | periodica | — | — |
| Art. 4-bis | dipende dall'ente | — | — |
| Consulenti Pubblici | dipende dall'ente | 6 h | 6 h |
| Camera dei deputati | su pubblicazione | 6 h | 12 h |
| Senato della Repubblica | su pubblicazione | 6 h | 12 h |
| Banca d'Italia · debito pubblico | mensile, circa 45 giorni di ritardo | controllo giornaliero 06:17 UTC | snapshot versionato; stale oltre 75 giorni |
| Eurostat · interessi e spesa totale | annuale | controllo giornaliero 06:17 UTC | snapshot versionato; warning oltre 540 giorni |
| AMECO + Eurostat · pagella governi | da mensile ad annuale, secondo la serie | controllo settimanale martedì 07:37 UTC | snapshot versionato; pubblicazione tramite PR |


I tempi di ANAC (6 h / 24 h) coincidono con `discoveryRevalidateSeconds` e
`dataRevalidateSeconds` in `src/lib/data/source-policy.ts`. ReGiS e Art. 4-bis
non hanno una voce in quel registro: i trattini indicano che non esiste una
policy di revalidazione runtime, non un intervallo operativo da seguire.

Camera ha un riepilogo strutturato con data del documento. Senato resta documentale: i nuovi atti vengono collegati, ma i valori non sono pubblicati finché non superano una normalizzazione verificabile.

## CI vs source health

La CI ordinaria verifica esclusivamente proprietà del repository:

```text
install → lint/test/ETL → typecheck → Impeccable → build
        → HTTP/MCP smoke + load → Browser responsive → Lighthouse lab (proxy CWV)
```

Browser e Lighthouse interrogano esclusivamente il build locale prodotto dal job; il report
Lighthouse resta un artefatto della CI e non sostituisce dati real-user. La pipeline non deve
fallire perché MEF, RGS, AgID o ANAC sono momentaneamente offline.

Le verifiche live appartengono invece a:

```text
source refresh → source probe → alert/observability
snapshot refresh → validazione → commit → deploy
```

Questo rende distinguibili un bug introdotto nel codice e un problema di disponibilità esterno.

## Strategia di migrazione

Gli adapter vengono migrati uno alla volta al source fetch layer.

Stato attuale:

- IPA Data API: migrata;
- IPA aggregazioni SQL: migrate;
- OpenBDAP: pagamenti con revalidation temporale; opere MOP sul source fetch layer con tag, schema verificato e ricerca CUP;
- OpenCoesione: snapshot ETL versionato attivo; freshness applicativa esposta, reachability demandata al workflow dedicato;
- Consulenti Pubblici: snapshot ETL versionato attivo; anno corrente esplicitamente parziale;
- OpenCivitas: snapshot comunale 2022 attivo; nuove annualità ammesse dopo convalida del contratto;
- Camera: consuntivo 2025 e bilancio 2026 separati per significato contabile;
- Senato: documenti ufficiali collegati, valori strutturati ancora sospesi;
- altre fonti: useranno direttamente il nuovo contratto quando verranno implementate.
- Debito pubblico: quattro ZIP BDS e una risposta JSON-stat Eurostat sono scaricati soltanto dal workflow dedicato; schema, serie, hash e riconciliazioni devono passare prima della sostituzione atomica dello snapshot.

Non riscriviamo tutti gli adapter contemporaneamente soltanto per uniformità estetica: ogni migrazione deve mantenere gli stessi risultati e passare lint, typecheck, design gate e build.

## Atlante Imprese: branch di pubblicazione

Il publisher usa `automation/data/company-atlas-v2` per il candidato che include
snapshot, metadati e inventario. Il precedente branch
`automation/data/company-atlas` resta conservato con la PR #383 chiusa: il suo
snapshot è incluso senza modifiche nella PR #384, ma il digest di provenienza
precedente copriva soltanto lo snapshot e non è riutilizzabile per il nuovo insieme
di file. La separazione dei branch conserva la verifica rigorosa dei digest.

Entrambi i nomi ricadono nelle protezioni `automation/data/**`: soltanto il Data
Bot può gestirli. Il workflow e le credenziali nell'ambiente `source-operations` restano gli
stessi; l'ambiente segue la policy automatica descritta sopra. I refresh futuri operano esclusivamente sul branch v2; non occorre
cancellare, aggiornare o riaprire il candidato storico.

## Atlante Istruzione MIM: verifica dei file fissati

Il workflow `education-atlas-refresh.yml` controlla ogni lunedì i dodici CSV
ufficiali MIM già registrati per gli anni scolastici 2022/23–2024/25. È una
verifica dei file e della loro trasformazione aggregata, non una promessa di
scoperta automatica della prossima annualità: gli URL, i periodi e le date di
pubblicazione restano fissati nel generatore e richiedono una revisione quando
il MIM pubblica un nuovo ciclo.

Le ricevute conservano URL, byte, SHA-256, righe, data di riferimento e data di
pubblicazione della fonte. Se i file non cambiano, il generatore lascia invariati
snapshot e manifest, quindi il publisher non apre una PR solo per il passaggio
del tempo. Quando una risposta cambia, la nuova osservazione usa il timestamp
corrente del controllo e deve superare lo stesso contratto offline prima di
entrare nella PR del data bot. Il prodotto resta aggregato per Regione, tipo di
scuola, percorso e indirizzo: non pubblica identificativi o indirizzi delle
singole scuole.

## Pagella dei governi: ciclo di aggiornamento

Il workflow settimanale `government-scorecard-refresh.yml` usa
`government_scorecard_refresh.py` e il publisher dati comune. Controlla tutte
le serie più spesso del minimo semestrale, conserva le ricevute immutate e
non produce un candidato per il solo passaggio del tempo. La revisione del
contesto scade dopo tre mesi di calendario e diventa obbligatoria al cambio di
governo: una ricevuta lega data, catalogo e cronologia. La scadenza o un drift
di identità delle fonti blocca la pubblicazione mantenendo l'ultimo rilascio
valido; le nuove pubblicazioni Eurostat arrivano invece da sole alla PR dati,
mentre un nuovo AMECO resta in attesa di revisione senza fermare i grafici.

Il manutentore fonti segue errori di acquisizione e contratti; il manutentore
editoriale revisiona contesto e giuramenti. Il workflow non sostituisce queste
responsabilità. La [procedura della Pagella](PAGELLA_POLITICO_ECONOMICA.md#aggiornamento-manuale-e-errori)
descrive osservazione senza write, approvazione degli hash, cambio di vintage,
aggiornamento del registro e rollback. Le date della fonte, dell'acquisizione,
del polling e della revisione editoriale restano distinte.

## Legge di Bilancio: refresh dello snapshot

La #189 aggiunge `budget-law-refresh.yml`: controllo mensile il giorno 5 alle
06:43 UTC, più avvio manuale. È la frequenza del controllo DVNS, non una
promessa di rilascio mensile RGS. Il workflow legge soltanto il prodotto
OpenBDAP `LBF_SPE_CRU_AMPMA_001`, passando da `source-fetch.ts` con allowlist,
timeout e limiti di byte. Non usa il fallback del sito per dichiarare riuscito
un aggiornamento.

Il candidato conserva gli anni dal 2017 e tutte le missioni dello snapshot
pubblicato. Può accettare un nuovo anno consecutivo e revisioni degli importi;
cambiamenti di identità, licenza, schema, tassonomia o copertura richiedono
revisione manuale. Le righe precedenti al 2017 non entrano nella vista
comparabile. Il dato resta lo stanziamento di competenza CP A1, in euro:
non si somma a cassa, A2/A3 o ad altre misure.

La trasformazione pura è condivisa con il runtime; il contratto verifica
snapshot e source lock, hash dei byte ufficiali, matrice anno/missione e
totali. A fonte invariata non cambiano i file né la data di acquisizione.
L’inventario generato espone periodo e osservazione anche quando sono annidati
nella serie o nei metadati della fonte.

Il publisher esistente può proporre, per questa sola fonte, tre percorsi:
`src/data/generated/openbdap-budget-law-missions.json`,
`scripts/etl/specs/openbdap-budget-law-missions.source.json` e
`docs/SOURCE_SNAPSHOT_INVENTORY.md`. Il lock e l’inventario sono eccezioni
esatte all’allowlist degli artifact generati: non consentono modifiche a
codice, altri lock o altri documenti. Restano il digest dei file, i trailer
del bot, la validazione offline e la gestione della branch dedicata
`automation/data/budget-law`. La PR è revisionabile; nessun merge automatico.

Quando il CSV AMPMA cambia hash, aggiornare anche lo snapshot derivato
`openbdap-defence-budget-macroaggregates` (macroaggregati della sola missione
Difesa, incluso INVESTIMENTI) con lo stesso digest e i totali di missione
riconciliati. Non ha workflow dedicato: refresh manuale sulla stessa fonte.

Setup: environment `source-operations`, `DATA_BOT_APP_CLIENT_ID` e
`DATA_BOT_APP_PRIVATE_KEY`, già usati dagli altri refresh. Un errore upstream,
un contratto non rispettato o credenziali assenti fanno fallire il job;
lo snapshot pubblicato resta quello precedente. Per il rollback, chiudere
la proposta o revertire il relativo merge.

Comandi locali dalla root con Node 22 e dipendenze installate:

```bash
node --experimental-strip-types --import ./tests/helpers/register-ts-alias.mjs scripts/etl/bdap_budget_law_refresh.mjs
python3 scripts/ci/source-snapshot-inventory.py --write
node --experimental-strip-types --import ./tests/helpers/register-ts-alias.mjs scripts/etl/bdap_budget_law_snapshot.mjs --check
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/bdap-legge-bilancio.test.mjs tests/bdap-budget-law-refresh.test.mjs
```

Il primo comando contatta la fonte ufficiale e scrive soltanto un candidato
locale se cambia. Nessun comando locale qui pubblica una PR o avvia un merge.

## SIOPE non comunale: una fonte, una proposta

`siope-nonmunicipal-refresh.yml` configura il controllo mensile del giorno 8 alle
05:17 UTC per ASL, Province, Regioni e Città metropolitane, annualità 2024–2026.
Owner `metaforismo`, ambiente protetto `source-operations`, branch del data bot
`automation/data/siope-nonmunicipal`. L'acquisizione limitata degli input ufficiali
precede receipt, proiezioni, riconciliazioni e PR; a byte invariati non cambia nulla.
Il refresh comunale mantiene workflow e perimetro propri.

La configurazione non è attestazione di esecuzione schedulata né aggiornamento della
produzione. Tutti gli artifact correlati devono superare i contratti offline e la
review prima del merge; nessun push diretto su main o nuovo segreto. Limiti di rete,
allowlist, conteggi variabili dei soli dataset SIOPE e rollback sono documentati in
[SIOPE_NON_MUNICIPAL.md](SIOPE_NON_MUNICIPAL.md#refresh-mensile-tramite-data-bot).
Refs #189: questa slice non chiude l'epica della freschezza.
