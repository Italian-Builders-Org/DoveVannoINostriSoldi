## Strategia dei test

- Prima del codice, definisci il comportamento atteso e i modi in cui può
  fallire. Se serve un test unitario, scrivilo prima dell'implementazione;
  per un bug esistente, riproduci il difetto prima della correzione. Non
  aggiungere test a posteriori che si limitano a ricopiare il codice.
- Preferisci gli E2E per verificare funzionalità e flussi completi. Usali come
  unica verifica quando coprono anche gli errori e i confini rilevanti; mantieni
  test isolati per rischi non coperti, come integrità dei dati, quote e timeout.
- Ogni esecuzione E2E deve lasciare una prova verificabile e ripetibile:
  comando, revisione, fixture/configurazione, esito e artifact pertinenti
  (report, log, screenshot). Escludi credenziali e dati privati.
- Ogni test deve intercettare un bug reale. Prima di rimuoverlo, indica quale
  verifica rimasta copre lo stesso rischio; il numero o il tipo di test non
  dimostrano ridondanza. Per scegliere e rivedere i test leggi
  [tests/AGENTS.md](tests/AGENTS.md).

## Continuità del lavoro

Prima di fermarti, chiediti: “C’è un prossimo passo che l’utente vorrebbe che io facessi?” Se sì, continua: il lavoro non è finito.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Lavorare in questo repository

- Se la task è in un dominio mappato, leggi solo la sua sezione in
  `docs/AGENT_CONTEXT.md`. Per una task non mappata parti da
  [ARCHITECTURE.md](docs/ARCHITECTURE.md) (percorsi del dato) e
  [CONTRIBUTING.md](CONTRIBUTING.md) (setup e gate). Non servono database, Docker o credenziali.
- MCP/API: leggi [MCP e API](docs/AGENT_CONTEXT.md#mcp-e-api) prima di toccare
  `src/lib/mcp/`. `/api/dati/[dataset]` è il corpus integrato, non un ID MCP.
- Percorsi: pagine/API `src/app/`; UI `src/components/`; adapter e aggregazioni
  `src/lib/`; contratti `src/lib/data/`; acquisizione `scripts/etl/`. Per le
  route del corpus integrato, il confine pubblico è `integrated-public-view.ts`
  e niente righe raw nei Client Component; per snapshot tipizzati e fonti live
  vedi la sezione pertinente di `docs/AGENT_CONTEXT.md`.
- Validazione e provenance restano al confine degli snapshot; zero, mancante e
  oscurato restano distinti.
- Parti da `git status --short --branch`. Per lavoro isolato usa un worktree con
  `node_modules`, `.venv`, `.next` e porta propri. Non copiare `.env` o
  condividere `.next`.
- Prima di modificare file, annota obiettivo, SHA di base e controlli previsti
  in una checklist della task. Verifica PR e modifiche concorrenti; conserva il
  lavoro altrui. Prima della consegna aggiorna `origin/main` e riesamina il diff
  rispetto alla base corrente, ripetendo i controlli dei contratti coinvolti.
- Per ogni file modificato, verifica comportamento, casi di errore e confini
  del dato. Aggiungi test che rilevino regressioni concrete e commenti che
  spieghino vincoli non evidenti; evita refactor estranei al ticket.
- Test mirati: `node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/NOME.test.mjs`
  (`--test-name-pattern='testo'` per un caso); ETL con virtualenv attivo:
  `DVNS_OFFLINE_GUARD=1 PYTHONPATH=scripts/etl:scripts/ci python -m unittest discover -s tests/etl -p 'test_NOME.py'`.
- Per ogni ticket esegui solo i test ETL pertinenti ai producer, contratti o dati
  modificati; se il ticket non tocca ETL, riporta `NOT RUN`. La suite completa
  `npm run test:etl` richiede una richiesta esplicita di Lorenzo.
- Per ogni modifica UI verifica il flusso cambiato con Playwright CLI su mobile
  e desktop, inclusi tastiera, overflow ed errori console; riporta gli esiti.
- `npm run typecheck` genera i tipi Next anche senza `next dev`; leggi le guide
  installate nel blocco Next.
- Durante lo sviluppo esegui i test mirati del dominio modificato, come in
  [Feedback rapido](CONTRIBUTING.md#feedback-rapido); allarga la selezione ai
  contratti correlati prima di concludere la modifica.
- Prima di aprire una PR esegui gli altri gate del profilo completo:
  `npm run ci:static`, `npm run ci:action-pins`, `npm test`,
  `npm run test:snapshots`, `npm run build`,
  `NEXT_PORT=PORTA_LIBERA npm run test:production`, `git diff --check`.
  `npm run test:etl` richiede una richiesta esplicita di Lorenzo; altrimenti
  esegui i soli ETL mirati e segnala la suite completa come `NOT RUN`.
  Per ETL e snapshot attiva il network guard (CONTRIBUTING).
- Il runner di produzione possiede e termina il proprio server anche in errore.
  Log: `artifacts/production/next.log`; browser e screenshot: `artifacts/browser/`;
  Lighthouse: `.lighthouseci/`.
- Socket e Chromium richiedono loopback. `listen EPERM` è un limite d'ambiente,
  non una regressione; il build scarica Geist da Google Fonts. Distingui rete da
  contratti; non disattivare i gate per un verde.
- `npm run bench:runtime` misura gli hot path offline. Confronta revisioni sullo
  stesso runtime e a macchina libera, conservando i digest.
- Raggruppa le correzioni validate prima del push per evitare build duplicate.
  La consegna indica PR, SHA verificato, gate `PASS`/`FAIL`/`NOT RUN` e limiti
  residui. Merge e deploy seguono l'autorizzazione dell'utente; una CI verde
  non dimostra che la revisione sia online.
- Per deployment falliti o costi Vercel leggi
  [Diagnosi dei deployment](docs/CAPACITY_AND_INCIDENTS.md#diagnosi-dei-deployment).

## CPU, cache e crawler

- Prima di aggiungere una pagina/API dinamica, applica la checklist
  [Prevenzione dei costi runtime](docs/CAPACITY_AND_INCIDENTS.md#prevenzione-dei-costi-runtime).
  Documenta cardinalità di URL/filtri, letture per richiesta, cache e limiti.
- Non avviare acquisizioni/refresh in risposta a una visita. Evita prefetch di
  griglie con molte destinazioni costose. Distingui rendering, fetch live,
  polling client, build e test: hanno costi e rimedi differenti.
- Prima di aumentare una cache, misura il working set e confronta budget byte/entry
  sullo stesso runtime. Verifica CPU, RSS e digest con i benchmark in
  `scripts/bench/`; non aumentare la memoria delle funzioni senza prova del beneficio.
- Per le cache prova anche scansioni oltre la loro capacità, concorrenza,
  sostituzione/corruzione dello snapshot, query ripetute e RSC. Mantieni hash,
  provenance e riconciliazioni; non memorizzare un errore come successo.
- Un limite per IP non copre un bot distribuito. Valuta il WAF prima del runtime,
  preservando richieste umane e trasporti API/MCP. Leggi la politica AI corrente
  in [Crawler e WAF](docs/RUNTIME_COSTS.md#crawler-e-waf): dal 3 ottobre il
  progetto ha autorizzato AI Bots → Deny; non ripristinare automaticamente
  lo scraping AI sotto soglia sulla base di istruzioni precedenti.
  Documenta soglia, perimetro, chiave, rollback e limiti della mitigazione.

## Approvazione delle build

- Le preview Vercel sono manuali: seguire [DEPLOYMENT_APPROVAL.md](docs/DEPLOYMENT_APPROVAL.md).
  Non riattivare build automatiche o aggirare approvazioni per ottenere un badge verde.
- Prima di approvare codice esterno, verificare lo SHA e il diff; riunire le
  modifiche compatibili e validarle prima di un unico push.

## Costi delle route pubbliche

- Prima di aggiungere una pagina dinamica ad alta cardinalità, leggere
  [RUNTIME_COSTS.md](docs/RUNTIME_COSTS.md): definire chiave di cache, invalidazione,
  limiti di query, crawler e file runtime necessari. Non prebuildare l'intero corpus.
- Conservare filtri, protocollo HTML/RSC e controllo dei byte delle fonti.
  Un fallback locale per IP non sostituisce il WAF distribuito.
- Misurare CPU fredda/calda e digest sullo stesso runtime; verificare HIT reali,
  filtri, errori temporanei, corruzione e host alternativi prima di una PR.
- Fluid Active CPU è consumo delle richieste: macchina di build e rimozione di
  deployment non sono rimedi a rendering e aggregazioni ripetuti.

## Ultime novità in home

- Ogni PR che pubblica uno studio, una mappa o una pagina di dati nuova aggiorna
  `src/lib/home-updates.ts`: aggiungi la voce in cima con data, tipo, titolo e una frase,
  e togli l'ultima. Le voci sono sempre tre. Correzioni, aggiornamenti dei dati e lavori
  interni non sono novità.
- I simulatori non entrano mai in questa sezione.
- Nemmeno le pagine che si aprono solo da un'altra (`NAV_INNER_PAGES`): la mappa dei
  pagamenti si raggiunge dalla mappa dei Comuni, mai dalla home.
- Ogni voce ha un'immagine in `public/home/novita/<id>.webp`, 1280×800: un grafico o una
  mappa della pagina, con i dati veri e senza testo.
- Uno studio che esce dalle novità passa in cima a `HOME_STUDIES`: la home non lo mostra
  mai in entrambi i posti.
- Prima del push controlla la sezione a 390 e 1280 px.
- Se un'altra PR ha cambiato l'elenco, tieni le tre pagine più recenti per data.

## Dati su Supabase

- Ogni issue o PR che aggiunge o aggiorna dati deve caricarli anche su Supabase:
  tutti i dati del lavoro, non solo quelli mostrati dalla pagina. Prima della
  consegna verifica il caricamento con una query (righe, periodo, provenienza)
  e riportane l'esito; un lavoro con dati solo nel repository non è concluso.

## Dati nell'MCP

- Ogni dato pubblicato deve essere leggibile dall'MCP. Un file nel registro
  `scripts/ci/generated-artifacts.json` compare da solo in `dati_sito`; una tabella letta
  dal database va aggiunta a `src/lib/site-data/sources.ts`. Il controllo è
  `tests/site-data-catalog.test.mjs`: non aggiungere eccezioni per farlo passare.
- Prima della consegna interroga il codice nuovo con `query_dataset` e confronta i numeri
  con la pagina.
