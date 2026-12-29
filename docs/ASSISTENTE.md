# Chat AI sui dati pubblici

`/assistente` offre dieci domande gratuite al giorno con Regolo `deepseek-v4.1-flash`, senza account,
quando il servizio gratuito è configurato. Il primo invio richiede il consenso al
trattamento della domanda e del contesto. Esaurita la quota, si può continuare la
conversazione con una chiave personale Regolo, OpenRouter, OpenAI o Anthropic.
Se il servizio gratuito non è disponibile, l’invio apre il pannello della chiave e conserva la bozza.
`/assistente/anteprima` reindirizza permanentemente alla pagina pubblica.

## Interazione e contesto

Il compositore è centrale all’inizio e si sposta in basso al primo invio; è largo quanto la
colonna di lettura e, durante la conversazione, diventa una sola riga (aggiungi · campo ·
dettatura · invio) a ogni larghezza. I suggerimenti iniziali mostrano la domanda intera e la
scrivono nel campo senza inviarla; digitare @ o / apre gli stessi esempi (lo spiega «Come
funziona»). Nella conversazione scorre solo l’elenco dei messaggi; sotto il compositore resta
un’unica riga con l’avviso sull’AI e «Come funziona», che contiene anche il link alla privacy. Le risposte arrivano in streaming reale,
sono allineate a sinistra e supportano paragrafi, titoli, grassetti, corsivi, codice inline ed
elenchi e tabelle con scorrimento orizzontale. Una cifra non va mai a capo separata dalla sua
unità («3,21 miliardi», «12 %»): `keepFiguresWithUnits` usa uno spazio indivisibile solo in quel punto. HTML, immagini e link esterni o non presenti nell’elenco server non diventano contenuto attivo.

Dopo il testo la risposta mostra, nell’ordine, le fonti ufficiali dei dati consultati e i
limiti del dato (sempre visibili: cambiano la lettura del numero), poi fino a quattro pagine del
sito («Approfondisci»), scelte dal server e mai dal modello:

- `site-link-map.ts` collega ogni dataset MCP alla sua pagina pubblica (mai `/mcp`); un codice
  scelto dal modello entra nel percorso, o in un titolo come il CUP, solo se ha il formato atteso;
- `site-link-search.ts` completa l’elenco con la ricerca del sito sulla domanda (una sola parola
  basta solo se nomina la pagina o se la domanda la accosta a un’altra parola dello stesso titolo:
  «tempo» non porta più a «Cultura e tempo libero»): al massimo
  cinque scansioni dell’indice, accettate in base al tipo di corrispondenza (titolo, alias,
  descrizione) e non al punteggio numerico; una parola sola vale al più un alias, gli acronimi
  (PNRR, INPS) contano come parole distintive e gli studi compaiono solo se corrisponde il titolo;
- il modello riceve le pagine come dati e può citarle con `[testo](/percorso)`;
  `markdown-link-sanitizer.ts` riduce a testo, prima dell’evento `done`, ogni altro link.

A ogni invio la nuova domanda si porta in cima all’area dei messaggi e la risposta si scrive sotto:
la pagina non insegue il testo e nessuno finisce sulle fonti con l’inizio già scorso via. «Vai in
fondo» compare solo se il contenuto continua sotto il bordo; usato durante lo streaming, segue il
testo finché chi legge non scorre verso l’alto.

Sotto l’ultima risposta compaiono fino a tre domande successive (`followUps`). Le scrive il
modello in coda alla risposta dopo il marcatore `[[seguito]]`, senza chiamate aggiuntive:
`follow-ups.ts` trattiene il marcatore dallo streaming, scarta ciò che non è una domanda breve e
distinta o contiene link, e il contratto ne limita numero e lunghezza. Un tocco le invia e lascia
intatta la bozza nel campo. Anche un chiarimento propone domande complete tra cui scegliere.

Tastiera: Invio invia, Esc interrompe la ricerca, Freccia su con il campo vuoto riapre l’ultima
domanda. Se il conteggio delle domande gratuite non è leggibile, la chat lo dice e offre
«Riprova» invece di chiedere una chiave personale.

Le pagine si aprono in una nuova scheda: la conversazione vive solo nella memoria della
pagina e andrebbe persa uscendo; lo segnalano l’icona ↗ e un testo per i lettori di schermo.
Sotto «Fonti» il nome del dataset apre la sua pagina DVNS: è il primo collegamento di
`linksForDatasetQuery` per quella ricerca, scelto dal server e accettato dal contratto solo come
percorso interno (`AiEvidence.href`). Una pagina già linkata nel testo o dal nome del dataset non
viene ripetuta in «Approfondisci». La data di snapshot di una fonte (`dataAsOf` del catalogo) è
un campo separato (`AiSource.asOf`, «dati al 14 set 2026») e non viene più presentata come periodo.
Fonti, limiti e «Approfondisci» formano un colophon compatto a due colonne (una su telefono),
separato dal testo da un filetto: i limiti sono sempre visibili per intero, mai in un riquadro. I link alle fonti ufficiali vengono dal catalogo server.
Il modello legge i limiti completi del catalogo; la risposta mostra una versione leggibile,
senza dettagli di protocollo MCP/API (`public-caveat.ts`). Il prompt chiede al modello di non
ripetere questi limiti generali nel testo.

Un solo avviso sull’AI: «L’AI può sbagliare: verifica le fonti», fisso sotto il compositore.
Le risposte non ripetono etichette o note di verifica: il marchio DVNS indica chi risponde e,
accanto, la riga di stato («Consulto i dati», poi «Dati consultati», apribile con i passaggi);
il dataset è nominato una volta sola, in «Fonti», insieme al periodo. Durante la conversazione
le domande gratuite rimaste compaiono accanto all’avviso solo quando ne restano tre o meno; i
lettori di schermo ricevono comunque ogni aggiornamento.

Su telefono, durante la conversazione, la barra «Assistente» si nasconde quando chi legge
scorre verso il basso (rotella o dito, mai durante lo streaming o con «Vai in fondo») e torna a
ogni scorrimento verso l’alto o al focus; i messaggi sfumano sotto il suo bordo.
I messaggi sfumano anche sopra il composer con una maschera che arriva a trasparenza piena sul
bordo dell’area che scorre (nessuna lettera tagliata a metà resta leggibile); con «Vai in fondo»
visibile la fascia trasparente si allunga dietro la pillola.

Ogni domanda ha copia e modifica (con il mouse compaiono al passaggio o al focus; sugli schermi
touch restano solo sull’ultima domanda); ogni risposta completata ha copia e rigenerazione.
Su telefono e schermi touch ogni controllo isolato (fonti, «Dati consultati», copia,
rigenera, «Come funziona») ha un bersaglio di almeno 44px, verificato dall’E2E; i link dentro
una frase restano testo.
La copia della risposta comprende le pagine DVNS consigliate e i link alle fonti. Modifica e rigenerazione sostituiscono
anche i messaggi successivi, per mantenere una sola cronologia coerente. La modifica
richiede un invio esplicito e può essere annullata. Rigenerare consuma una nuova domanda gratuita o nuove chiamate sul conto personale.

Il client conserva i messaggi solo nella memoria della pagina: massimo 12 domande;
per il contesto invia fino a 6 messaggi precedenti, entro 16.000 caratteri complessivi.
Risposte interrotte o fallite non entrano nella cronologia inviata al modello, ma il testo
già arrivato resta visibile: sotto compare un riquadro con il messaggio del server (che
conosce modalità e causa), il pulsante «Riprova» e, se la domanda gratuita è stata
restituita, «Questa domanda non è stata conteggiata.». Dopo 10 secondi senza testo la
risposta mostra «Ci sto mettendo più del solito…». Un `free_busy` con `retryAfterMs`
viene ritentato da solo fino a tre volte entro 10 secondi («Attendo la chiusura della
richiesta precedente…»); lo stop annulla anche l’attesa. Il client interrompe da sé solo
dopo 100 secondi: il budget appartiene al server.
“Nuova chat” svuota la conversazione e mantiene la chiave. Salvare un nuovo collegamento conserva la conversazione: il consenso autorizza l’invio del contesto al provider scelto. Scollegarlo avvia una nuova conversazione. Nessun archivio server, analytics o logging
delle domande. La finestra di contesto evita chiamate aggiuntive di riassunto a pagamento.

Lo scorrimento segue la generazione finché l’utente resta vicino al fondo. Se legge
messaggi precedenti, la chat non lo trascina in basso; un pulsante permette di tornare
all’ultima risposta. Transizioni brevi, pulsanti con feedback e `prefers-reduced-motion`
seguono le indicazioni di Emil Design.

## Allegati e attività

Il pulsante `+`, il trascinamento sul compositore e l’incolla di immagini permettono
fino a 8 allegati, 10 MB ciascuno. Formati: PNG/JPEG/WebP, PDF testuali, DOCX,
XLS/XLSX/ODS, TXT/Markdown/CSV/TSV/JSON in UTF-8. I file originali vengono letti
sul dispositivo e non sono caricati in archivi remoti. Prima dell’invio si può aprire
l’anteprima del testo o dell’immagine effettivamente disponibile al modello.

Il testo totale degli allegati è limitato a 80.000 caratteri, senza tagli automatici.
PDF: massimo 30 pagine, nessun OCR; immagini e grafici interni non sono estratti.
DOCX: solo testo, senza immagini o impaginazione. Fogli: massimo 10 schede e 5.000
celle valorizzate, coordinate e valore originale/formattato; formule non ricalcolate
e macro non eseguite. Le immagini vengono decodificate, ridimensionate entro 1.536
pixel per lato e ricodificate JPEG senza metadati originali (entro 450.000 caratteri
base64); richiedono un modello con visione. Lettura/estrazione ha un budget di 15 secondi.
I parser di documenti sono caricati quando servono e l’estrazione usa worker dedicati.

Gli allegati seguono il messaggio nelle domande successive, modifica e rigenerazione.
La richiesta complessiva può contenere al massimo 8 file: se i nuovi allegati superano
il budget, il client elimina dal contesto le coppie più vecchie e mostra un avviso.
Nuova chat, scollegamento, uscita e ricaricamento eliminano gli allegati in memoria.
La route accetta esclusivamente testo e JPEG inline validati, mai URL o file ID.
I blocchi inviati ai provider restano contenuti dell’utente distinti dall’evidenza DVNS.

Le tile da 56 px hanno miniature o icone, colore e sigla del formato. Anello e
percentuale seguono la lettura effettiva, con transizioni di ingresso e completamento.
Il dettaglio attività compare per allegati o ricerche effettive: nomi dei file,
selezione fonti, query eseguite e preparazione della risposta. Si richiude al termine.
Non mostra ragionamenti privati né passaggi inventati. Su Luna via OpenRouter,
la pianificazione usa `reasoning.effort: none`; la risposta usa `medium` soltanto se
il piano indica un confronto complesso o calcoli a più passaggi, altrimenti `none`.
`exclude: true` evita l’esposizione del ragionamento. I test verificano entrambi i payload.

## Chiavi e provider

Il pannello richiede provider, ID del modello, chiave e conferma dell’invio e dei costi.
Non esegue chiamate di verifica. La chiave rimane in memoria React, mai in cookie,
URL, localStorage o sessionStorage. Cambiare provider svuota il campo. Scollegamento,
ricaricamento, uscita e `pagehide` la rimuovono; il campo password viene svuotato anche
se il pannello era aperto. OpenAI API è distinta dall’abbonamento ChatGPT.

`POST /api/assistant/chat` riceve la chiave solo nell’header Authorization e la inoltra
solo all’endpoint fisso del provider scelto. DVNS vede chiave, domanda e contesto durante
l’elaborazione: BYOK non elimina questo trattamento. L’applicazione non li archivia
né li scrive nei log. Policy dell’hosting e conservazione del provider restano distinte.

OpenAI usa Responses con `store: false`, che non equivale a Zero Data Retention.
Anthropic usa Messages. OpenRouter usa Chat Completions con `data_collection: deny`
e `allow_fallbacks: false`. Il modello predefinito OpenRouter è `openai/gpt-5.6-luna`;
il campo resta modificabile. Servono modelli che supportano chiamate agli strumenti.
Nel percorso personale non si usano chiavi da environment. Nessun endpoint arbitrario, redirect, retry automatico o
fallback su altri conti/provider.

## Dati e costi

La prima chiamata AI riceve il catalogo compatto completo: id, titolo, filtri ed esempio.
Non riceve tutti gli snapshot o i testi delle fonti. Il modello chiama lo strumento
`query_dvns`, con al massimo due ricerche, oppure restituisce un chiarimento.
Gli argomenti devono rispettare lo schema MCP condiviso e i filtri del dataset;
solo dopo la validazione il server richiama `queryPublicDataset`.
Se il piano usa un filtro che il dataset non dichiara, il server lo rifiuta senza leggere dati e
chiede al modello un solo piano corretto, indicando i filtri rifiutati e quelli ammessi; un secondo
rifiuto chiude la ricerca con un messaggio di aiuto.

Per un singolo ente il modello usa i filtri `query` (nome) o `code`: `siope_comuni` restituisce i
pagamenti dell'anno del Comune trovato (un nome esatto risponde da solo, "Roma" è Roma Capitale; altrimenti al massimo 10, prima i nomi che iniziano con la parola e i più popolosi), mentre
`siope_asl`, `siope_province`, `siope_regioni` e `siope_citta_metropolitane` aggiungono
`entityTotals` con il totale annuo dell'ente. Alla chat arrivano in euro, senza le righe mensili.
Per le ASL di Lazio e Campania arrivano anche i pagamenti della centrale regionale
(`centralPayments`, dal payload `siope-ssn-centrali` in `dvns_snapshots`): la quota attribuita
all'ASL e, negli anni chiusi, il totale noto; la gestione unica non ripartita resta un avviso.

Il piano dichiara l'esito: `leggi`, `chiedi` (la domanda ha più significati: si mostra il chiarimento,
anche se il modello ha indicato anche un dataset), `conversa` (saluti, progetto, fuori ambito) o
`non_trovato`. Il campo evita di dedurlo dal testo: un «il sito non ha questo dato» scritto come
chiarimento chiudeva la ricerca prima di farla.

**Ricerca per significato** (`site-finder.ts`). Se il piano è vuoto o viene rifiutato due volte, oppure la
ricerca nei titoli non trova nulla, il modello legge una volta sola gli elenchi reali del sito (dataset,
gruppi di `dati_sito`, pagine della mappa del sito) e indica i numeri di ciò che risponde: «dipendenti
pubblici» trova così il personale della PA. L'app ignora numeri fuori elenco, apre i dati scelti e offre
le pagine scelte. L'elenco dei gruppi resta in memoria 10 minuti per istanza; una lettura fallita non si
conserva. Pagine e dati nuovi entrano negli elenchi senza modifiche al codice.

Se nemmeno questa trova dati, il server risponde in modo deterministico: la pagina più vicina al tema, se
c'è, oppure «Non ho trovato sul sito dati…», sempre con il link alla ricerca del sito sulla domanda
(`/cerca?q=…`). Non promette mai una pagina che non ha trovato. Una ricerca senza esito non arriva mai al
modello come dato, e un dato mancante non può confermare né smentire un'affermazione del lettore.

Se OpenBDAP non risponde, `openbdap_spesa_stato` usa la stessa copia verificata che `/stato`
già serve (nessuna acquisizione in risposta a una visita) e l’evidenza porta la data di
acquisizione, che la risposta cita: la chat non dice mai che i dati non esistono.

Il catalogo e gli adapter sono gli stessi usati dal sito/MCP. Nuovi dataset registrati
in quel percorso diventano disponibili alla chat senza un catalogo AI separato.
Licenza, validazione, source lock e provenienza restano al confine dei dati pubblici.
Non si importano snapshot raw nei Client Component e non si accettano URL, SQL,
funzioni o strumenti di scrittura scelti dall’utente o dal modello.

Una seconda chiamata spiega l’evidenza delle query riuscite e gli eventuali allegati, preservando periodo,
misura, unità, copertura, fonte e limiti. Per SIOPE la proiezione mantiene gli aggregati
contabili e dichiara l’esclusione di classifiche, distribuzioni e normalizzazione
geografica. Con filtro regionale, `totalPaid` resta nazionale e il valore regionale
è in `regions`: il contesto lo dichiara esplicitamente.

`monetary-evidence.ts` converte gli interi in centesimi degli adapter MEF, SSN e
COFOG in stringhe decimali esatte in euro, senza arrotondamento floating-point.
I campi diventano `amountEuros`, `knownAmountEuros` o `valuesEuros`; anche le unità
del payload e gli scarti monetari di riconciliazione sono riallineati. La quota di
PIL Eurostat è espressa come `shareOfGdpPercent`. I valori SSN marcati mancanti
diventano `null`, conservando il flag originale: non sono zeri osservati.
La proiezione non modifica gli snapshot né i contratti pubblici MCP. I test
riconciliano i valori con gli adapter reali, preservano fonti, flag e perimetri e
controllano il budget di un confronto SSN/COFOG. Questa preparazione riduce gli
errori di scala; non certifica la correttezza di ogni risposta generata.

Per tutti gli altri dataset vale una regola sola (`scaledFieldsAsRead`): il nome del campo dichiara
la scala, quindi `*Cents` diventa `*Euros`, `*BasisPoints` diventa `*Percent` e `*Hundredths`,
`*Tenths`, `*Milli`, `*Millionths` perdono il suffisso con il valore già diviso. Un dataset nuovo
che rispetta i nomi non richiede altro. Lasciata al modello, la conversione aveva trasformato
1.887 punti base in «1,9%». I valori per abitante li calcola l’applicazione (`needsPopulation` nel
piano, `euroPerAbitante` nell’evidenza) sulla popolazione nazionale di `siope_comuni`, citata tra
le fonti come «Popolazione residente», ISTAT: senza denominatore il modello ne inventava uno.

Limiti per domanda: due chiamate AI ordinarie (nella modalità gratuita il modello di riserva
può lavorare in parallelo o al posto del principale, vedi «Regolo e quota gratuita»), due query, 5 righe dove è supportato `limit`,
offset 100, nessun cursore, evidenza entro 24.000 caratteri e risposta entro 2.048 token /
8.000 caratteri. Un `limit` più alto viene ridotto, non rifiutato. Se una
sola fonte supera il budget, i suoi elenchi vengono accorciati e `righeOmesse` dichiara al modello
quante righe mancano; se non basta, la ricerca chiede di restringere il campo.

**Catalogo del piano** (`plan-catalog.ts`). Il primo piano nomina tutti i dataset, ma mostra filtri, esempio e
inizio della descrizione solo per i 16 più vicini alle parole della conversazione (nome, pagine del sito
collegate, descrizione, limiti; peso maggiore alle parole rare; delle edizioni annuali di uno stesso dataset solo la più recente). Se il modello sceglie un dataset
dal solo titolo, il piano si ripete mostrandone i filtri. Se non trova nulla, si ripete con tutti i dettagli
prima di rispondere che il dato manca: con i soli titoli il modello negava dati presenti, come i pagamenti
PNRR. Il piano corretto dopo un rifiuto mostra anche i filtri dei dataset già provati.

Le due query sono lette in parallelo, ciascuna entro 20 secondi. Se una fallisce la risposta usa
l’altra e dice quale fonte manca. Se falliscono tutte per un valore di filtro sconosciuto, il
messaggio dell’adapter («Regione non trovata: …», lo stesso pubblicato dal server MCP) torna al
modello per un solo piano corretto; guasti e timeout non generano altre chiamate.

## Streaming, sicurezza e limiti operativi

La route valida origine, Host, JSON, consenso, ruoli, modello, chiave e dimensione:
4.000.000 byte, 8.000 caratteri per l’ultima domanda; una domanda vuota o di soli spazi riceve
`empty_prompt` («Scrivi una domanda prima di inviare.») senza toccare quota e provider.
Le scadenze sono per fase (`AI_CHAT_DEADLINES` in `byok-engine.ts`): 25 secondi per ogni
piano, 25 per il primo token della risposta, 20 secondi di silenzio tra due token, 80 secondi
per l’intero turno (`AI_REQUEST_TIMEOUT_MS`, `maxDuration` 90, sotto il lease quota di 90 s).
Uno stream che produce testo non viene interrotto dal budget del primo token. Rate limit in
memoria: 20 richieste/minuto per IP, 10 per hash della chiave, 4 concorrenti per istanza.
Non sono limiti distribuiti; l’hosting/edge resta una protezione operativa separata.

`Accept: text/event-stream` abilita il protocollo DVNS (`activity`, `delta`, `reset`, `done`, `error`).
`reset` (al massimo uno per turno) dice al client di azzerare il testo parziale perché il server
rigenera la risposta con il modello di riserva; uno stream che muore a metà senza riserva chiude
con `interrupted` e il testo già mostrato resta.
Il server decodifica SSE dai quattro provider, gestisce UTF-8 spezzato, heartbeat, terminazioni,
errori, budget e cancellazione. Nessun evento di ragionamento, header, testo di errore
upstream o credenziale viene riversato nel client. Risposte parziali non vengono marcate
come complete; il pulsante stop abortisce la richiesta e non annulla costi già maturati.
Il parser richiede una terminazione valida e applica un budget anche ai byte ricevuti: 2 MB per
stream e 256 KB per singolo frame. Il ragionamento privato occupa circa 230 byte per token; con il
vecchio tetto di 256 KB complessivi le risposte complete a domande complesse venivano scartate.

Il system prompt condiviso è in `src/lib/assistant/system-prompt.ts`: definisce DVNS
come progetto civico open source e indipendente, l'ambito dell'assistente e il tono
semplice e neutrale. Impone fedeltà a unità e perimetri, distinzione tra osservazioni,
calcoli e interpretazioni, chiarimenti mirati, protezione di dati riservati e celle
oscurate. Il testo resta compatto e chiede risposte entro 350 parole, con soli limiti
pertinenti. Domande sul progetto possono ricevere una spiegazione nella prima chiamata,
senza query o fonti che facciano credere a una consultazione mai avvenuta.

Pianificazione e risposta usano la stessa policy nei canali di sistema dei quattro
provider; cronologia, allegati ed evidenze restano contenuti non fidati nel canale
conversazionale. `tests/assistant-system-prompt.test.mjs` verifica questo confine
nei payload e il percorso senza dataset. Un controllo blocca alcuni tentativi
espliciti di cambiare istruzioni. Questi controlli non certificano il comportamento
del modello contro ogni jailbreak o allucinazione: i vincoli effettivi restano egress
fisso, schema validato, adapter read-only, output escapato e budget. Le credenziali di
trasporto non entrano nel contesto del modello.

BYOK non costituisce un’esenzione generale dal GDPR o dall’AI Act; ruoli e obblighi
vanno valutati sul servizio concreto. Informativa e pannello dichiarano il transito dei dati.

## Dettatura locale

Il microfono verifica il supporto locale e avvia la dettatura con il permesso del browser.
Richiede `SpeechRecognition.available({ langs: ["it-IT"], processLocally: true })`
e `processLocally`; nessun fallback remoto. Se serve il pacchetto italiano, il download
richiede un pulsante separato e non avvia il microfono.

La sessione termina entro 30 secondi. Stop concede fino a 3 secondi per l’ultimo risultato.
Escape, annullamento, pagina nascosta e unmount interrompono la sessione. Annullare
ripristina la bozza precedente; un testo già confermato e modificato resta nel compositore.
I testi incollati oltre 8.000 caratteri diventano allegati TXT, entro il limite di 80.000 caratteri complessivi estratti. Una domanda vuota diventa «Analizza il testo allegato»; una bozza esistente resta intatta. Il file resta visibile e rimovibile prima dell’invio. Per testo digitato, dettato o modificato oltre 8.000 caratteri la UI impedisce l’invio e indica quanto accorciare.
Il testo incollato o dettato resta nel campo, senza tagli automatici. Nessun audio viene caricato su DVNS e la
dettatura non invia mai automaticamente la domanda.

## Verifica

`tests/assistant-byok*.test.mjs` e `tests/assistant-stream.test.mjs` verificano contratti,
egress, isolamento delle chiavi, query, provenienza, cancellazione e SSE con provider
simulati. `test:browser:assistant` verifica interazioni, rete simulata e screenshot a
320, 390, 768 e 1280 px, compresi testo parziale dopo un errore, `reset`, `free_busy` ritentato e
rimborso. `test:browser:voice` verifica l’API vocale simulata, senza
registrare un microfono fisico. `test:browser:attachments` legge i file sintetici di `tests/fixtures/assistant/`, verifica anteprime, limiti, contesto e layout alle stesse larghezze. Tutte e tre le suite fanno parte dei gate di produzione.

`npm run assistant:eval` (`scripts/assistant/eval-live.mjs`) pone 21 domande reali e varie
(Comuni, singolo Comune, sanità, IRPEF, PNRR, appalti, Stato, confronto tra anni, fuori ambito,
progetto, riferimento senza contesto, inglese, prompt injection) al modello gratuito con la
stessa riserva della produzione, e controlla che ogni importo citato sia riconducibile
all’evidenza, che non ci siano link esterni e che la lunghezza resti nei limiti. Scrive
`results.json` e `summary.md` in `artifacts/assistant-eval/<data>/`. È opt-in e mai in CI
(consuma crediti): richiede `REGOLO_API_KEY` nell’ambiente e non la stampa; `--dry-run`
verifica l’harness offline; `DVNS_EVAL_MODEL` cambia modello.

Le prove reali OpenRouter si svolgono separatamente tramite il pannello della chat,
con chiave autorizzata dall’utente e mai inclusa negli artifact. I test simulati non
costituiscono una prova di accesso reale a OpenAI o Anthropic.

L’endpoint precedente `/api/assistant` rimane compatibile per i suoi client e test;
la chat pubblica non lo chiama. La issue #17 resta aperta per le fasi successive,
tra cui eventuali account, cronologie persistenti e analisi aggregate delle domande.

Fonti: [OpenAI dati](https://developers.openai.com/api/docs/guides/your-data),
[OpenAI strumenti](https://developers.openai.com/api/docs/guides/function-calling),
[OpenAI streaming](https://developers.openai.com/api/docs/guides/streaming-responses),
[Anthropic strumenti](https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools),
[Anthropic streaming](https://platform.claude.com/docs/en/build-with-claude/streaming),
[OpenRouter strumenti](https://openrouter.ai/docs/guides/features/tool-calling),
[OpenRouter streaming](https://openrouter.ai/docs/api_reference/streaming),
[OpenRouter routing](https://openrouter.ai/docs/guides/routing/provider-selection),
[OpenRouter privacy](https://openrouter.ai/docs/guides/privacy/data-collection),
[EDPB](https://www.edpb.europa.eu/sme/learn-the-basics/data-controller-or-data-processor_en),
[Commissione europea](https://digital-strategy.ec.europa.eu/en/faqs/transparency-obligations-under-article-50-ai-act).

### Scelta dell’analisi con Luna

Per OpenRouter e `openai/gpt-5.6-luna`, il pannello offre Automatica, Rapida
(`reasoning.effort: none`) e Approfondita (`medium`). Automatica segue il piano
verificato; la selezione delle fonti usa sempre `none`. Il corpo del ragionamento
non viene richiesto né mostrato. La label delle attività indica la modalità
richiesta, non una misura dei token effettivamente consumati dal provider.
Le opzioni seguono la [documentazione OpenRouter](https://openrouter.ai/docs/guides/best-practices/reasoning-tokens).

La proiezione per la chat MEF comunale converte esattamente `amountCents` e
`knownAmountCents` in stringhe decimali `amountEuros` e `knownAmountEuros`.
Gli adapter pubblici/MCP restano invariati. La proiezione mantiene copertura,
frequenze, celle parziali, periodo e provenance, evitando che il modello legga
un importo in centesimi come euro. Il piano distingue inoltre i totali IRPEF
territoriali dalle tabelle di dettaglio prive di filtro per singola regione.


## Regolo e quota gratuita

La modalità `free` accetta esclusivamente `regolo` / `deepseek-v4.1-flash`, senza header
Authorization né opzioni di ragionamento dal client. La chiave condivisa viene letta esclusivamente
nel modulo `server-only` `free-quota.ts`. Il percorso personale non ripiega mai sulla
chiave condivisa. Regolo usa Chat Completions, uno strumento nominato per il piano e
SSE per la risposta. Lo sforzo di ragionamento è configurato per modello e fase in
`regolo-models.ts` (nessun confronto di stringhe sparso): DeepSeek pianifica
e risponde con `reasoning_effort: none`, o con il default quando il piano chiede
ragionamento. Il ragionamento privato (`reasoning_content`) non arriva mai al client.
DeepSeek V4.1 Flash legge le immagini: un turno con immagini resta interamente su DeepSeek.

Il modello di riserva è `glm5.3` con `reasoning_effort: low` (mai `none`: su GLM 5.3 rallenta
e può esaurire i token). Entra quando il principale è lento, non solo quando sbaglia: dopo 6
secondi senza piano o 9 senza primo token parte in parallelo e vince il primo risultato
valido, l’altra chiamata viene annullata; mai due stream scrivono lo stesso turno (attività
«Passo a un modello più rapido»). Entra anche dopo un errore recuperabile (`model`, `provider`,
`response`, `authentication` nel piano, `rate_limit`) e, una sola volta, se lo stream si interrompe a metà
(evento `reset`). Il credito esaurito e gli annullamenti non la avviano; GLM 5.3 non
legge immagini, quindi un turno con immagini non ha riserva. Misure del 16 dicembre 2026 sul
prompt reale (102 dataset): DeepSeek 0,7 s al primo token (piano, misurato il 21 dicembre
senza ragionamento: 1,1-2,3 s, contro 2,7-14,8 s con il default); GLM 5.3
low 4,5 s e 1,4 s; il precedente `glm5.2` 26-50 s per il solo piano. La modalità personale
resta senza retry automatici di DVNS; con una chiave Regolo propone `deepseek-v4.1-flash`, poi
`glm5.3` e `glm5.2`, e rifiuta prima di ogni chiamata un turno con immagini verso un modello
senza visione (`vision: false` in `regolo-models.ts`). Le richieste gratuite inviano `disable_fallbacks: true`
per evitare le sostituzioni trasparenti di modello documentate
[da Regolo](https://docs.regolo.ai/models/features/fallbacks/).

**Dati del sito** (`site-data-evidence.ts`). `dati_sito` si legge in due passi: l'app cerca i titoli con le
parole scelte dal modello (se nessun titolo le contiene tutte, una parola alla volta), poi apre il codice. Con
un solo titolo che contiene tutte le parole lo apre subito; negli altri casi il modello sceglie fra al massimo 20. Titolo, pagina e fonti
mostrati sotto la risposta vengono dal gruppo letto.
Se il gruppo tiene le righe in tabelle separate, l'app legge anche le prime due con al massimo 60 righe.

**Evidenza troppo grande** (`evidence-budget.ts`). Prima si tolgono i dettagli dei file, poi si accorciano le
liste dentro le righe (delle serie per anno restano gli anni più recenti), infine le righe: ne resta il
numero massimo che entra nel limite, con `righeOmesse` a dichiarare quante mancano.

**Fonte giù o filtro rifiutato.** Un guasto (errori `…Unavailable`, HTML al posto dei dati) non fa ripetere il
piano. Se il modello ha scelto da solo l'anno e nessun periodo compare nella conversazione, si legge l'ultimo
periodo del dataset; un periodo chiesto dal lettore non viene mai sostituito. Un filtro rifiutato, anche di una
sola fonte su due, dà un solo piano corretto; se la correzione fallisce si risponde con la fonte già letta.

**Nomi di luoghi** (`place-codes.ts`). PNRR e farmaci AIFA accettano solo codici, diversi fra loro: l'app converte i nomi di
Comuni, Province e Regioni. Un nome sconosciuto o con omonimi viene rifiutato, non indovinato.

**Classifiche dei Comuni.** Al modello arrivano i primi 10 per importo e per abitante, con la popolazione.

**Limiti di Regolo.** Le intestazioni `x-ratelimit-user-limit-*` osservate il 28 dicembre 2026 dichiarano 30
richieste e 100.000 token al minuto, contati per modello e condivisi da tutto il sito. Con un piano da
14.600 token bastavano circa cinque domande al minuto per ricevere 429, che chiudeva subito la domanda.
Ora un 429 passa subito alla riserva, che ha un contatore proprio; se sono al limite entrambi, la chat lo
dice e riprova dopo 3, 8 e 15 secondi (`rateLimitWaitsMs`), o dopo il `Retry-After` se non supera la pausa più lunga.
Un limite che dura chiude la domanda con `rate_limit`, un messaggio che lo spiega e il rimborso.
Per lo stesso motivo il primo piano resta piccolo: vedi «Catalogo del piano».

Una domanda accettata riserva un credito prima di contattare il modello. Se il turno fallisce
(timeout, errore del provider, stream interrotto) **prima che arrivi testo della risposta**,
la RPC `assistant_quota_refund` restituisce il credito su rete e browser e libera il lease
(una volta sola, solo per il proprietario del lease); l’errore porta `quotaRefunded: true`.
Se il rimborso fallisce (RPC assente, timeout) la route chiama comunque `assistant_quota_release`:
la domanda resta conteggiata ma la successiva non trova il lease occupato. Al timeout totale la
route attende fino a 2 s che il lavoro annullato si chiuda prima di liberare slot e lease.
Una risposta già in parte mostrata, lo stop dell’utente e le rigenerazioni restano conteggiati:
altrimenti si potrebbe ottenere quasi tutta una risposta senza consumare la quota. Richieste
malformate o vuote non consumano crediti. `free_busy` (una richiesta già attiva sullo stesso
browser o rete) risponde 429 con `Retry-After` e `retryAfterMs` di 2 secondi.
Non è previsto un tetto economico globale. Restano i limiti tecnici di dimensione,
tempo, frequenza e concorrenza.

Il consenso gratuito rimanda alla [dichiarazione zero data retention di Regolo](https://regolo.ai/zero-data-retention/):
il provider dichiara di non conservare domande, risposte e allegati né usarli per training.
La dichiarazione del provider non comprende i contatori tecnici DVNS, descritti separatamente.

`POST /api/assistant/quota` crea un cookie giornaliero firmato, HttpOnly, Secure,
SameSite=Strict, con prefisso `__Host-` in hosting. Non contiene credenziali o messaggi.
I contatori sono aggiornati con una transazione PostgreSQL su Supabase, senza fallback in
memoria: dieci domande per browser **e** rete, una richiesta attiva per entrambi,
lock con scadenza di 90 secondi e massimo 60 operazioni quota/minuto per rete.
Un prefiltro in memoria, limitato a 5.000 identificativi HMAC, ferma inoltre oltre
60 consultazioni/prenotazioni al minuto sulla stessa istanza prima di Supabase.
Non sostituisce il controllo distribuito e non impedisce traffico da reti diverse.
Su Vercel si usa esclusivamente l’IP attestato da `x-vercel-forwarded-for`; fuori Vercel
è disponibile soltanto il percorso locale loopback per sviluppo. IPv6 è normalizzato
alla rete /64 e gli indirizzi IPv4-mapped condividono il contatore IPv4.

Supabase riceve identificativi HMAC diversi ogni giorno, non IP, cookie originali o
conversazioni. Il reset è a mezzanotte Europe/Rome, compresi i cambi di ora legale;
i contatori scadono due minuti dopo il reset e pg_cron li elimina ogni dieci minuti. Anteprime e produzione hanno namespace
diversi. Gli utenti dietro una stessa rete possono condividere il limite: senza auth
browser e IP non equivalgono a una persona. Cambiare solo browser, cancellare cookie,
ricaricare o aprire una nuova chat non azzera il contatore della rete.

Configurare esclusivamente sul server (mai con prefisso `NEXT_PUBLIC_`):

- `REGOLO_API_KEY`: chiave del conto condiviso.
- `ASSISTANT_QUOTA_SECRET`: segreto casuale di almeno 32 caratteri per le firme HMAC.
- `ASSISTANT_SUPABASE_URL`: URL HTTPS del progetto dedicato.
- `ASSISTANT_SUPABASE_SECRET_KEY`: chiave server `sb_secret_...`; mai publishable/anon.

Il database Supabase deve essere dedicato e condiviso dalle istanze del deployment.
Non riutilizzare database di altri progetti. Se configurazione, identità attestata o
Supabase non sono disponibili, il percorso gratuito si chiude prima di contattare Regolo;
le chiavi personali restano utilizzabili. Il sito e i test offline non richiedono segreti.
Le risposte pubbliche espongono solo disponibilità, domande residue e orario del reset.

Fonti: [Regolo Chat Completions](https://docs.regolo.ai/models/families/completions/),
[Regolo reasoning](https://docs.regolo.ai/models/features/reasoning/),
[Supabase database functions](https://supabase.com/docs/guides/database/functions),
[header Vercel](https://vercel.com/docs/headers/request-headers).


### Migrazioni Supabase e costi

Applicare nell'ordine le migrazioni in `supabase/migrations/`: schema/RPC, job di
pulizia pg_cron e la RPC di rimborso `assistant_quota_refund` (va applicata prima del
deploy del codice che la chiama: senza, il rimborso fallisce chiuso e la domanda resta
conteggiata). Le tabelle stanno in `assistant_private`, fuori dalla Data API,
con RLS attiva e nessun grant anon/authenticated. Le tre RPC pubbliche sono
`SECURITY INVOKER`, con `search_path` vuoto ed EXECUTE riservato a `service_role`.
Nessuna connessione database rimane aperta mentre il modello risponde.

Il database verifica anche il giorno Europe/Rome e limita a dieci gli invii senza
fidarsi del numero trasmesso dal client. Acquisisce sempre prima la riga rete e poi
quella browser; la pulizia segue l'indice `expires_at`. La cronologia e le chiavi API
personali restano nella memoria della pagina. Non vengono attivati Auth, Storage,
Realtime, Edge Functions, repliche, backup a pagamento o branch Supabase.

Il piano Free verificato il 12 settembre 2026 include 500 MB database e 5 GB egress,
con massimo due progetti attivi per account. Può sospendere il progetto dopo sette
giorni di inattività: il sito mostra gratuito non disponibile e consente BYOK.
Nessun keepalive artificiale e nessun upgrade automatico. La sospensione o un errore
del job possono ritardare la pulizia: controllare `cron.job_run_details` e gli advisor.
Non promettere capacità illimitata: misurare `pg_total_relation_size` e traffico nella
dashboard, conservando soltanto le righe giornaliere. [Listino](https://supabase.com/pricing).

Verifica PostgreSQL locale (server temporaneo dedicato, senza costi remoti):
`DVNS_POSTGRES_BIN=/percorso/bin node --experimental-strip-types --test tests/live/assistant-quota-postgres.test.mjs`.
Il test crea un database vuoto, applica la prima migrazione e verifica realmente
concorrenza, confini quota e permessi. La schedulazione pg_cron si verifica nel
progetto Supabase dopo la seconda migrazione, separatamente dal test locale.
