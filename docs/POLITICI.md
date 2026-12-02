# Politici — riferimento operativo

Questo documento è il punto di ingresso operativo per `/politici`: moduli,
superfici UI/API, proxy/host, navigazione e verifiche. I dettagli dei singoli
snapshot e contratti rimandano ai documenti specialistici collegati.

## Moduli e contratti

- [src/lib/politici-repubblica.ts](../src/lib/politici-repubblica.ts): grafo
  unificato di Camera, Senato, Governo e Presidente della Repubblica; contiene
  i modelli di mappa, profilo, presenze e attività legislativa.
- [src/lib/politici-host.ts](../src/lib/politici-host.ts): host pubblico
  (`politici.dovevannoinostrisoldi.com`), header immersive e accordo con il
  proxy.
- [src/lib/politici-news.ts](../src/lib/politici-news.ts): raccolta e
  deduplicazione delle notizie per profilo.
- [src/lib/politici-education.ts](../src/lib/politici-education.ts): classificazione
  deterministica delle aree di formazione dalle note ufficiali.
- [src/lib/data/politici-repubblica-contract.ts](../src/lib/data/politici-repubblica-contract.ts):
  contratto Zod del grafo unificato.
- [src/lib/data/camera-atti-voti-contract.ts](../src/lib/data/camera-atti-voti-contract.ts)
  e [src/lib/data/senato-atti-voti-contract.ts](../src/lib/data/senato-atti-voti-contract.ts):
  contratti degli atti firmati e delle votazioni finali dei due rami.
- [scripts/etl/senato_atti_voti_xix_snapshot.py](../scripts/etl/senato_atti_voti_xix_snapshot.py):
  acquisizione ufficiale SPARQL Senato, con paginazione, lotti nominali,
  checkpoint giornaliero e pubblicazione atomica dopo riconciliazione.
- [src/lib/data/parlamento-mandati-contract.ts](../src/lib/data/parlamento-mandati-contract.ts):
  contratto delle legislature per ramo dei parlamentari in carica (#556), che
  alimenta il filtro **Legislature** e il profilo; vedi
  [PARLAMENTO_MANDATI.md](PARLAMENTO_MANDATI.md).
- [src/lib/politici-group-history.ts](../src/lib/politici-group-history.ts):
  gruppi nella XIX per persona (#556) dalle adesioni datate già negli snapshot
  Camera e Senato, senza nuovi import. Alla Camera la data finale è esclusiva,
  al Senato inclusiva e le righe dello stesso gruppo per incarichi diversi si
  uniscono (`senatoGroupSegments`, che il contratto Senato usa per rifiutare
  gruppi diversi sovrapposti o un gruppo corrente assente dallo storico). Il
  passaggio dal Misto a un gruppo nel giorno della sua prima adesione pubblicata
  è l'adesione alla costituzione, non un cambio; lasciare un gruppo esistente lo
  è sempre. La fonte non pubblica il motivo del passaggio: `ocd:motivoTermine`
  della Camera è procedurale (cessazione, dimissioni) e non viene mostrato come
  motivo.
- [src/lib/politici-group-timeline.ts](../src/lib/politici-group-timeline.ts):
  composizione dei gruppi a una data della XIX (#556), dalle stesse adesioni
  datate. Ogni periodo ha una fine esclusiva (`until`): alla Camera è la data
  pubblicata, al Senato il giorno successivo. Alla data della rilevazione la
  composizione ricostruita coincide con i gruppi correnti, e un test lo verifica.
  Le adesioni di chi non è più in carica contano nei totali ma non hanno un
  seggio. Per il Grafo la serie porta anche, per ogni membro del Governo, la
  data d'inizio del primo incarico in corso: `governo-meloni.json` elenca solo
  gli incarichi in corso, quindi un incarico precedente o chi ha lasciato il
  Governo non sono ricostruibili.
- [src/lib/parlamento-giudiziario.ts](../src/lib/parlamento-giudiziario.ts) e
  [src/lib/data/parlamento-giudiziario-contract.ts](../src/lib/data/parlamento-giudiziario-contract.ts):
  accesso e contratto dello snapshot curato dei procedimenti documentati; lo
  snapshot alimenta pagina e API, ma non è esposto come dataset MCP.

## Superfici UI e API

- [src/app/politici/page.tsx](../src/app/politici/page.tsx): pagina immersiva
  con il grafo interattivo.
- [src/app/politici/repubblica-graph.tsx](../src/app/politici/repubblica-graph.tsx)
  e [src/app/politici/repubblica-panel.tsx](../src/app/politici/repubblica-panel.tsx):
  componenti del grafo e del pannello profilo.
- [src/app/politici/foto/[id]/route.ts](../src/app/politici/foto/%5Bid%5D/route.ts):
  proxy per i ritratti ufficiali.
- [src/app/api/politici/profili/route.ts](../src/app/api/politici/profili/route.ts):
  bundle completo dei profili; il client seleziona il profilo per ID.
- [src/app/api/politici/[id]/news/route.ts](../src/app/api/politici/%5Bid%5D/news/route.ts):
  notizie per profilo.
- [src/app/api/politici/[id]/atti/route.ts](../src/app/api/politici/%5Bid%5D/atti/route.ts):
  atti firmati e votazioni finali per deputati e senatori.
- [src/app/api/politici/[id]/voti-tema/route.ts](../src/app/api/politici/%5Bid%5D/voti-tema/route.ts):
  storico di voto per tema sulla singola persona (raggruppamento per parole chiave
  nei titoli ufficiali delle votazioni finali della XIX legislatura).
- [src/app/api/politici/voti-tema/route.ts](../src/app/api/politici/voti-tema/route.ts):
  directory dello storico per tema su tutti i parlamentari (vista **Storico voti**).
- [src/app/api/politici/gruppi-nel-tempo/route.ts](../src/app/api/politici/gruppi-nel-tempo/route.ts):
  serie delle adesioni ai gruppi e delle date d'inizio degli incarichi di
  governo per il cursore temporale di emicicli e Grafo. È statica
  (`force-static`, un URL senza parametri, circa 6 KB compressi) e viene
  scaricata solo quando si apre «Nel tempo», quindi la pagina non la porta con sé.
- [src/app/api/politici/giudiziario/route.ts](../src/app/api/politici/giudiziario/route.ts):
  procedimenti documentati, copertura, cautele e fonti per persona.

## Proxy e host

Il dominio pubblico di `/politici` è `politici.dovevannoinostrisoldi.com`. Il
proxy aggiunge l'header `x-dvns-immersive: politici` solo sull'atlante
(`/politici` e sulla rewrite della root del sottodominio), in modo che il root
layout possa togliere il chrome del sito prima dell'hydration. Le sotto-route
come `/politici/europa` restano pagine scrollabili con il menu del sito.
Quando si lavora in locale, `/politici` è raggiungibile sullo stesso host di
sviluppo.

## Navigazione

- Overview del grafo: `/politici`.
- Persona: `/politici?person=<id>` dove `<id>` è `dep-<numericId>`,
  `sen-<id>` o `gov-<personaId>`. Nella scheda, la tab **Voti per tema** mostra
  lo storico delle votazioni finali raggruppate per tema (non una tassonomia
  ufficiale: match sul titolo dell’atto). I chip mostrano `voti espressi/votazioni
  in aula`; «non ha votato» resta distinto dal conteggio delle votazioni.
- Gruppo: `/politici?group=<id>`.
- Legislature: `mandato=primo-ramo|primo-parlamento|gia-parlamento` filtra
  deputati e senatori per legislature nel proprio ramo o in Parlamento; esclude
  i membri del Governo senza seggio.
- Gruppo nella XIX: `cambi=cambio|nessun-cambio` filtra chi ha cambiato gruppo
  nella legislatura secondo la regola sopra; esclude i membri del Governo senza
  seggio e, come `mandato`, non esiste nelle viste `condanne` e `storico-voti`.
  La scheda persona mostra la sequenza dei gruppi con date e fonte.
- Composizione nel tempo (#556): negli emicicli di Camera e Senato «Nel tempo»
  apre un cursore per giorno, dalla prima adesione (18/10/2022) alla rilevazione.
  `al=AAAA-MM-GG` colora ogni seggio con il gruppo di quel giorno. La
  disposizione dei seggi resta quella di oggi, le fasce dei gruppi sul bordo si
  nascondono e la legenda conta anche chi non è più in carica. Il contorno
  tratteggiato indica chi non era ancora in carica. I filtri restano sui dati
  di oggi. `al` vale solo in `vista=camera|senato|grafo` e una data non valida
  viene ignorata.
- Grafo nel tempo (#556): in `vista=grafo` lo stesso cursore ricalcola le bande
  dei gruppi nelle schede di Camera e Senato per il giorno scelto, contando
  anche chi non è più in carica, e il conteggio dei componenti di quel giorno.
  L'intervallo è quello pubblicato da entrambe le Camere. Il Governo resta
  quello di oggi: i ritratti tratteggiati sono di chi quel giorno non aveva
  ancora l'incarico attuale, che può averne avuto un altro non presente nella
  fonte. Chi ha lasciato il Governo non compare.
- Istituzione: `/politici?istituzione=<id>`.
- Condanne documentate nello snapshot curato: `/politici?vista=condanne`.
- Storico voti per tema (directory cercabile su tutti i parlamentari):
  `/politici?vista=storico-voti&tema=<id>` (filtra per nome con `q=`, ramo con
  `ramo=camera|senato`, assenze con `espressi=0`). Mostra sempre **cosa si è
  votato** (titolo atto, esito, totali d’aula) e **chi ha votato** (F/C/A nel
  perimetro filtrato); click su un parlamentare espande i suoi voti sul tema.
  «Apri scheda» apre **Voti per tema** (`scheda=temi`) restando nella vista storico.
- Un voto finale Senato può riferirsi a più disegni abbinati: compare come un
  solo evento con collegamenti a tutti gli atti ufficiali. L'iniziativa
  governativa deriva da `osr:tipoIniziativa` e i presentatori dall'etichetta
  ufficiale `osr:presentatore`, non dal comportamento di voto.
- Eurodeputati eletti in Italia (vista separata): `/politici/europa`.
- Deputato per id numerico legacy: `/politici?deputy=<numericId>`
  (risolve in `dep-<numericId>`).

## Verifiche

Lo snapshot Senato include i disegni di iniziativa senatoriale presentati al
Senato e quelli governativi con almeno una fase Senato. Il refresh usa solo GET
verso l'endpoint ufficiale; `--checkpoint` riprende risposte della stessa
giornata UTC. Prima di aggiornare i digest in
[senato-atti-voti-xix.source.json](../scripts/etl/specs/senato-atti-voti-xix.source.json),
controllare conteggi, esclusioni e semantica delle risposte. Un refresh
incompleto non sostituisce lo snapshot già verificato. Per ogni ticket eseguire
soltanto i test ETL mirati ai producer/contratti/dati cambiati; la suite ETL
completa richiede una richiesta esplicita di Lorenzo.

### Contratti e route

```bash
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/camera-atti-voti-contract.test.mjs
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/senato-atti-voti-contract.test.mjs
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/politici-atti-route.test.mjs
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/politici-voti-tema-route.test.mjs
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/parlamento-giudiziario-contract.test.mjs
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/parlamento-giudiziario-route.test.mjs
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/parlamento-giudiziario-ui.test.mjs
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/politici-news-route.test.mjs
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/politici-repubblica-contract.test.mjs
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/politici-camera-contract.test.mjs
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/parlamento-mandati-contract.test.mjs
```

### Build e contesto agenti

```bash
npm run agent-context:check
npm run agent-public:check
npm run ci:static
```

### Browser

Per modifiche al grafo, al pannello o alla navigazione: verifica 390/768/1280 px,
tastiera, focus, stati di errore/caricamento/vuoto, console e overflow. I test
Node non sostituiscono la verifica visiva del grafo interattivo.

## Cosa non misura

`/politici` mostra ruoli istituzionali ufficiali, non influenza politica o
merito. Firme, presentazione governativa e voti sono relazioni distinte: non
misurano produttività, coerenza con promesse o paternità del testo finale.
Le percentuali e le assenze seguono le regole di conteggio proprie di ciascun
ramo; l'assenza da una lista di voto non spiega il motivo. I collegamenti fra
gruppi dei due rami indicano una famiglia politica
omologa ricavata dalle denominazioni ufficiali: non implicano identità giuridica
né coordinamento. La presenza di un procedimento non equivale a colpevolezza:
assoluzioni, prescrizioni e condanne restano stati distinti, con grado e fonti
espliciti. I dati provengono dagli archivi pubblicati dalle istituzioni e portano
le loro date di osservazione. «Primo mandato» conta soltanto le legislature
repubblicane alla Camera e al Senato: non misura altri incarichi né il diritto al
vitalizio.

### Vitalizio: gap documentato (#556)

L'issue #556 chiede un filtro «ha già maturato il vitalizio / non ancora» solo se
regole e fonte ufficiale permettono di ricostruirlo in modo verificabile. Al
30/09/2026 non è così, e l'atlante non mostra il filtro.

**Cosa pubblicano le istituzioni** (verificato il 30/09/2026):

- **Regole, non posizioni individuali.** La
  [pagina sul trattamento economico della Camera](https://www.camera.it/deputati/trattamento-economico)
  descrive il regime:
  - l'assegno vitalizio è superato dal 1° gennaio 2012 e sostituito da una
    pensione contributiva;
  - per chi era in carica si applica un pro rata, cioè la quota di vitalizio
    maturata al 31/12/2011 più la quota contributiva successiva;
  - il diritto richiede almeno 5 anni effettivi di mandato e 65 anni di età,
    ridotti di un anno per ogni anno di mandato in più, fino a 60;
  - il pagamento è sospeso in caso di rielezione e di alcuni incarichi
    incompatibili.

  La [pagina del Senato](https://www.senato.it/composizione/senatori/trattamento-economico)
  ricorda la riforma del 2007, che ha portato il mandato minimo da 2 anni e
  6 mesi a 5 anni, il passaggio al contributivo del 2012 e la rideterminazione
  dei vitalizi del 16 ottobre 2018.
- **Un elenco nominativo, solo al Senato.** Il Senato pubblica gli
  [ex senatori percettori di trattamenti previdenziali](https://www.senato.it/composizione/senatori/trattamento-economico-vitalizi):
  1.223 voci, di cui 804 ex senatori con trattamento diretto e 419 deceduti con
  trattamento di reversibilità. Per ciascuno ci sono nome, date di nascita e
  morte e legislature svolte. Non ci sono importi né la distinzione fra vitalizio
  e pensione contributiva, e manca un identificativo: il collegamento con la
  mappa si potrebbe fare solo su nome e data di nascita.
  La Camera non pubblica un elenco equivalente sulle sue pagine ufficiali.
- **Nessun dato aperto.** Né `dati.camera.it` né `dati.senato.it` modellano
  trattamenti previdenziali o vitalizi: le schede delle persone riportano
  anagrafica, mandati, gruppi e incarichi.

**Perché non si ricostruisce:**

- «Ha maturato» dipende da mandati effettivi nei due rami, età e regole cambiate
  nel 2007, nel 2012 e nel 2018, oltre che da decisioni degli organi interni. Le
  Camere non pubblicano la posizione individuale: calcolarla dalle date dei
  mandati sarebbe una stima, esclusa dall'issue («nessun vitalizio calcolato a
  occhio»).
- L'elenco del Senato riguarda chi ha lasciato il Parlamento e riceve il
  trattamento. Chi siede oggi lo ha sospeso per regola. Un confronto di sola
  ricerca su cognome e data di nascita, non usato nel prodotto, non trova nessuno
  dei 603 parlamentari in carica. Le 12 date di nascita coincidenti appartengono
  a persone diverse.
- L'identità nell'atlante si unifica solo su identificativi ufficiali, mai per
  somiglianza di nome.

Il filtro diventa possibile se una delle Camere pubblica la posizione
previdenziale individuale con un identificativo ufficiale. Un eventuale uso
dell'elenco del Senato, per esempio una vista sugli ex senatori, sarebbe una
funzione diversa da proporre a parte.

La rappresentanza al Parlamento europeo resta fuori da questo atlante nazionale:
vedi issue #566. I ritratti passano dal proxy `/politici/foto`; i simboli di partito sono
copie ridimensionate dei file ufficiali in `public/politici-simboli/` (marchi di terzi esclusi
dall’AGPL, vedi `NOTICE.md` nella cartella). Entrambi senza l’optimizer `/_next/image`.
