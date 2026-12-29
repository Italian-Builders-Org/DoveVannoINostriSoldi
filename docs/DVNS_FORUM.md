# DVNS Forum

Forum collegato alle issue di GitHub ([#1132](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1132)).
Pagine in `src/app/forum/`, logica in `src/lib/os/`, database in
`supabase/migrations/20261227131718_dvns_os.sql`,
`supabase/migrations/20261227132021_dvns_os_agenti.sql`,
`supabase/migrations/20261227132049_dvns_os_argomenti.sql`,
`supabase/migrations/20261227153119_dvns_os_telefoni.sql`,
`supabase/migrations/20261229113131_dvns_os_link.sql`,
`supabase/migrations/20261229122514_dvns_os_issue_scelte.sql` e
`supabase/migrations/20261229145149_dvns_os_categorie.sql`,
`supabase/migrations/20261229160613_dvns_os_altre_categorie.sql`. Finché manca
`DVNS_OS_DATABASE_URL` tutte le pagine rispondono 404.

Fino al 27 dicembre 2026 si chiamava DVNS OS. Il vecchio nome resta dove chi usa il forum
non lo vede: `src/lib/os/`, le variabili `DVNS_OS_*`, lo schema `dvns_os` e il suo ruolo,
già attivi in produzione.

Ha un aspetto proprio, diverso dal sito: carattere, misure e colori stanno tutti
in `src/app/forum/forum.module.css`, che per questo è escluso da `tests/design-scale.test.mjs`.

La struttura è quella di Reddit: menu a sinistra con popolari, nuove e argomenti,
discussioni al centro, post recenti e più popolari a destra. Sotto i 1240 px la
colonna destra sparisce, sotto i 1000 px il menu si apre dall'icona in alto e le
categorie stanno anche in una riga che scorre. Nel menu gli argomenti sono chiusi e si
aprono con un tocco. Quando si propone una discussione si sceglie da due menu a tendina.
La colonna destra non ripete le discussioni già al centro. Chi non ha un account trova in cima un benvenuto breve.

Le pagine si collegano così (`src/lib/os/links.ts`):

- Ogni categoria e ogni argomento porta alle pagine del sito con i dati, e quelle pagine portano
  all'argomento. Il link dal sito compare solo con `DVNS_OS_OPEN=1`. Un argomento nuovo,
  creato in Amministrazione, non ha pagine finché non lo si aggiunge a `SITE_PAGES`.
  Una discussione con più argomenti mostra al massimo quattro pagine, una per argomento a turno.
- Sotto una discussione ci sono le altre del suo argomento principale, a destra chi partecipa.
- `@nome` porta al profilo solo se quella persona è nella discussione, e non manda avvisi.
  `#numero` porta a GitHub solo nei testi scritti lì.
- Mentre si scrive un titolo compaiono le discussioni simili: al massimo tre parole
  cercate, una ricerca per parola, solo per gli iscritti, 60 in dieci minuti per IP e istanza.

Ogni argomento ha un colore suo, sempre lo stesso, dietro la sua icona. Icone e
colori tra cui scegliere stanno in `src/lib/os/icons.ts`. Il verde acqua resta per
pulsanti e avvisi.
Meno testo possibile: le azioni rare stanno sotto i tre puntini, le spiegazioni
in «Come funziona», le regole in «Regole».

Le icone sono quadratini su una griglia di 11 per 11, tutte in `src/lib/os/icons.ts`.

## Accesso e iscrizione

`/forum/entra` e `/forum/iscriviti` hanno una schermata a parte (`src/app/forum/accesso.tsx`), senza
la barra, il menu e il piede del forum. Si entra con un codice via email, senza password.

- L'iscrizione ha tre passi: modulo (con l'avatar), codice, attesa.
  Finché nessuno la accetta, `/forum/iscriviti` dice che la richiesta è stata inviata.
- Si compilano nome, email, motivo e il link a un profilo pubblico (X, LinkedIn, un sito). Il link
  serve a decidere: lo legge solo chi amministra e si cancella con la decisione. Resta, nel
  profilo, solo per chi lo sceglie nel modulo o lo aggiunge dopo. Il forum non controlla che il
  profilo sia davvero di chi lo indica.
- Dopo l'accesso si torna dove si era: `poi` nell'indirizzo, solo per le pagine elencate in
  `src/lib/os/access.ts`. Qualsiasi altro indirizzo porta all'elenco.
- Il numero della richiesta resta nell'indirizzo (`richiesta`): se il telefono ricarica la
  pagina mentre si legge l'email, il passo del codice è ancora lì. Senza il codice non apre niente.
- «Rimanda il codice» conta nei limiti come il primo.
- A chi non ha un account la pagina risponde come agli altri: lo dice solo l'email.

Nel sito il link «Forum» compare nella barra in alto, nel menu, nel piede e in una sezione
della home (`src/components/home-forum.tsx`) quando
`DVNS_OS_OPEN=1` (`forumUrl` in `src/lib/site.ts`). Si legge durante la build: dopo averlo
cambiato serve un nuovo deployment. Dal forum si torna al sito e si arriva alla newsletter
dal menu, dal piede e dalla schermata di accesso (`ProjectLinks`).

## Come funziona

- Chiunque legge. Ci si iscrive con un codice via email; una persona accetta la
  richiesta oppure la rifiuta con un motivo. Il primo accesso con `DVNS_OS_ADMIN_EMAIL` (se manca,
  `SUPPORT_EMAIL`) crea l'account che amministra.
- Una discussione proposta qui la vedono solo gli iscritti. Dopo l'approvazione
  la vedono tutti. Su GitHub non succede niente.
- Una issue si apre solo su richiesta: un iscritto la chiede dalla discussione e
  dice cosa c'è da fare, chi amministra decide con un motivo. Dopo un no si può
  richiedere passata una settimana. Se la chiede chi amministra, si apre subito.
- Il forum parte vuoto. Le issue create prima della prima iscrizione restano fuori, anche se
  qualcuno le commenta: chi amministra aggiunge quelle che vuole con il loro numero.
- Una nuova issue su GitHub diventa subito una discussione. I commenti passano
  nei due sensi, i voti restano qui. I commenti scritti prima della issue restano
  solo qui: la issue rimanda alla discussione.
- Su GitHub scrive sempre la GitHub App, con il nome di chi ha scritto e il link.
  Nessuno collega il proprio account GitHub.
- Una discussione ha da una a cinque voci, scelte da chi la scrive. Le categorie dicono
  che cosa si propone, gli argomenti di che cosa si parla. Compare nella pagina di ognuna.
  Si parte con dieci categorie e ventisei argomenti: l'elenco sta nelle ultime due migrazioni.
- Categorie e argomenti stanno nella stessa tabella, distinti da `gruppo`. Chi amministra
  ne crea altri da Amministrazione: al massimo sessanta in tutto. Si elimina solo una voce
  vuota. Le iniziali non si eliminano: quasi tutte hanno le pagine del sito e servono a
  smistare le issue di GitHub, che prendono tutte le voci con il nome di una loro etichetta
  oppure, se non ce ne sono, al massimo due in base alle parole del titolo.
- Le regole stanno in `RULES` (`src/lib/os/model.ts`), i motivi delle segnalazioni
  in `REPORT_REASONS` e nella migrazione: vanno cambiati insieme.
- Ogni testo che mandiamo finisce con un contrassegno firmato, invisibile: serve
  a riconoscerlo quando GitHub ce lo rimanda e a non pubblicarlo due volte.

## Assistente AI

Un iscritto collega un agente (Claude, Claude Code, ChatGPT, Cursor) aggiungendo
`https://forum.dovevannoinostrisoldi.com/api/forum/mcp` come connettore MCP. Si apre
`/forum/collega`: la persona entra con il codice, vede da dove arriva la richiesta e
decide. Da `/forum/agente` rilegge le bozze e scollega.

- L'agente legge ciò che legge la persona (discussioni, commenti, notifiche, bozze)
  e prepara bozze di discussioni, commenti e richieste di issue. Pubblica solo la
  persona, dal sito, con i limiti e le approvazioni di sempre. Così un testo ostile
  letto nel forum non può far uscire niente a nome di qualcuno.
- Non vota, non segnala, non amministra, nemmeno se è di chi amministra. L'elenco
  chiuso è la funzione `dvns_os.agente`; gli strumenti sono in `src/lib/os/agent-server.ts`.
- L'accesso è OAuth 2.1 con PKCE (`src/lib/os/agent-oauth.ts`). La registrazione non
  scrive niente: l'id del programma è la registrazione stessa, firmata con
  `DVNS_OS_SECRET`. Cambiarlo obbliga a ricollegare gli agenti.
- Un codice può tornare solo agli indirizzi di `destination()`: Claude, ChatGPT,
  Cursor e i programmi sullo stesso computer. Per un altro servizio si aggiunge lì.
- La chiave dura un'ora e si rinnova da sola; dopo 60 giorni senza uso il
  collegamento sparisce. Una chiave di rinnovo già sostituita, anche molte volte fa,
  se ricompare dopo due minuti lo chiude. Il limite di richieste vale per il
  collegamento: una chiave nuova non lo azzera.
- Il server MCP pubblico dei dati (`/api/mcp`) resta separato e senza account.
- La guida per collegarsi è in `src/app/forum/agente/guida.tsx`. Per Claude c'è un pulsante che apre
  il modulo [già compilato](https://claude.com/docs/connectors/building/directory-vs-custom). Per
  ChatGPT l'indirizzo si incolla [nelle impostazioni](https://developers.openai.com/api/docs/guides/custom-mcp-server).
  Gli assistenti sul computer si collegano con un messaggio in chat, perché possono cambiare da soli
  la propria configurazione. Pagine controllate il 27 dicembre 2026; quella di ChatGPT solo con la
  ricerca web. Claude e ChatGPT vanno provati con un account vero a forum aperto.

## App e notifiche sul telefono

- Il forum si installa dal browser: scheda in `public/forum/app.webmanifest`, icone in
  `public/forum/icone/`, pagina `/forum/app`. Chrome ed Edge mostrano il pulsante, su iPhone e
  iPad si passa da Condividi e le notifiche arrivano solo dall'app installata (iOS 16.4 o successivo).
- `public/forum/sw.js` mostra le notifiche e basta: non conserva pagine, quindi senza rete il
  forum non si apre.
- Ogni notifica del forum parte anche verso i dispositivi che la persona ha collegato, dopo la
  risposta alla richiesta che l'ha creata (`src/lib/os/dopo.ts`, `src/lib/os/push.ts`). Porta chi
  ha scritto e il titolo della discussione, mai il motivo di una decisione. Chi amministra
  riceve anche l'avviso di ciò che aspetta una decisione.
- Le chiavi che firmano le notifiche si ricavano da `DVNS_OS_SECRET`: cambiarlo ricollega i
  dispositivi alla visita successiva.
- Il sito chiama solo gli indirizzi di Google, Mozilla, Apple e Microsoft elencati in
  `src/lib/os/validation.ts`.
- L'indirizzo di un dispositivo si cancella quando la persona disattiva le notifiche, esce o
  cancella l'account, quando il servizio dice che non esiste più, e dopo 60 giorni senza un
  nuovo accesso. Se l'accesso scade le notifiche continuano, finché non passano quei 60 giorni.
- Se un'altra persona entra dallo stesso browser, le notifiche di prima si fermano e lei sceglie da capo.

## Dati e permessi

- Il ruolo `dvns_os_web` non legge le tabelle: esegue solo le funzioni dello
  schema, che controllano sessione, stato e limiti. I ruoli del corpus non hanno accesso.
- Email e motivi di iscrizione non arrivano al browser di chi amministra oltre a
  quello che serve per decidere (nome e motivo), e non finiscono nei log.
- Le immagini sono JPEG fino a 750 KB, senza posizione né altri metadati.
- Il registro di Amministrazione conserva decisione, motivo e data. Il nome di chi
  cancella l'account, o non viene accettato, e i titoli delle discussioni cancellate
  spariscono anche da lì.
- Cancellazioni e scadenze: funzioni `dvns_os.pulizia` e `dvns_os.pulizia_agenti`,
  ogni ora con `pg_cron` (minuti 17 e 27) se disponibile. La prima gira anche a ogni
  richiesta di codice, la seconda a ogni nuovo collegamento.
- Le query del ruolo si fermano a 8 secondi. Supabase scrive nei log quelle sopra i 10
  con i parametri, che qui sono email e testi: non alzare il limite senza cambiare quello.

## Limiti e costi

| Cosa | Limite |
| --- | --- |
| Codici | 8 in dieci minuti per IP e istanza, 4 all'ora per email, 300 all'ora in tutto, 5 tentativi per codice |
| Discussioni | 5 al giorno a persona |
| Richieste di issue | 3 in attesa a persona, una per discussione |
| Commenti | 20 all'ora a persona |
| Immagini | 20 al giorno a persona |
| Segnalazioni | 20 al giorno a persona |
| Dispositivi con le notifiche | 10 a persona, poi esce quello fermo da più tempo |
| Agenti | 10 collegati a persona, 60 richieste al minuto per collegamento e istanza |
| Bozze | 20 in attesa a persona, si cancellano dopo 30 giorni |
| Feedback | 30 all'ora in tutto, 5 a persona |

Elenchi e discussioni dei visitatori stanno in cache per 60 secondi e si
aggiornano a ogni nuovo testo. Le pagine dell'elenco sono al massimo 20 per
ordine e argomento. La ricerca non è in cache: il testo è limitato a 80 caratteri.

## Prove

```bash
DVNS_OS_OPEN=1 npm run build
DVNS_OS_TEST_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5432/postgres npm run test:browser:os
DVNS_OS_TEST_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5432/postgres npm run test:browser:os-agente
DVNS_OS_TEST_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5432/postgres npm run test:browser:os-telefono
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/dvns-os.test.mjs
```

La prova nel browser crea un database usa e getta, usa GitHub, email e notifiche finti e
lascia le schermate in `artifacts/browser/os-*.png`.

## Per metterlo online

Serve il via libera di chi gestisce il progetto per ogni passo.

1. **Supabase**: fatto, ultima modifica il 29 dicembre 2026. Le otto migrazioni, le due pulizie in `cron.job` e
   il ruolo `dvns_os_web` sono attivi. Per cambiare la password del ruolo si manda al database
   il verificatore SCRAM già calcolato, mai la password: resterebbe in chiaro nei log.
2. **Vercel**: `DVNS_OS_DATABASE_URL`, `DVNS_OS_FROM_EMAIL`, `DVNS_OS_SECRET` e
   `DVNS_OS_GITHUB_WEBHOOK_SECRET` sono in Production. Il dominio
   `forum.dovevannoinostrisoldi.com` è collegato, con il record CNAME su Namecheap. Le regole
   del firewall `dvns-os-cap` (600 richieste al minuto per IP: gli assistenti di molte persone
   arrivano dagli stessi server) e `dvns-os-bypass` valgono solo per questo host.
   Aggiungere un dominio può cambiare `VERCEL_PROJECT_PRODUCTION_URL` dal deployment dopo:
   il 27 dicembre ha fermato il server MCP dei dati. Dopo ogni dominio nuovo controllare `/api/mcp`.
3. **Resend**: fatto. Il dominio del mittente è verificato e la chiave, che può solo inviare,
   è in Production come `DVNS_OS_RESEND_API_KEY`. `RESEND_API_KEY`, già presente su Vercel, è un'altra chiave.
   Il piano gratuito si ferma a 100 email al giorno: oltre, i codici per entrare non arrivano.
4. **GitHub App** già usata per le segnalazioni (`REPORT_GITHUB_*`): webhook attivo su
   `https://forum.dovevannoinostrisoldi.com/api/forum/github` con un segreto e formato
   `application/json`, eventi *Issues* e *Issue comment*, permesso *Issues: read and write*.
   Per ultimo: gli avvisi inviati prima che il sito risponda vanno persi.
5. **Testi**: fatto. La sezione sul forum in `/privacy` compare insieme al link in home,
   quando il forum apre a tutti. Il testo di `src/app/forum/privacy/page.tsx` è stato
   approvato il 29 dicembre 2026 da chi gestisce il progetto. Resta da far controllare a chi si occupa
   di privacy, in particolare il contratto con Vercel e la verifica dell'età.
6. Entrare con l'email di chi amministra, prima di aprire a tutti: da quel momento le nuove issue
   entrano da sole. Quelle vecchie si aggiungono in Amministrazione, sotto «GitHub».
7. Quando tutto risponde, `DVNS_OS_OPEN=1` in Production e un nuovo deployment: solo
   allora il sito mostra il link al forum.

### Firewall

Oggi due protezioni di Vercel fermano i programmi: «AI Bots → Deny» risponde 403 a Claude e
ChatGPT, «Bot Protection → Challenge» risponde 429 a Cursor, all'avviso di GitHub e al servizio
di GitHub che carica le immagini. Servono due regole, tutte e due solo per l'host
`forum.dovevannoinostrisoldi.com`, prima delle altre e in quest'ordine:

1. **Rate limit**, 120 richieste al minuto per IP, sul percorso
   `^/api/forum/(?:mcp|github|oauth/(?:register|token))$`.
2. **Bypass** per uno di questi casi:
   - `POST` sullo stesso percorso;
   - `GET` su `/api/forum/mcp`, che deve rispondere 405;
   - `GET` su `^/api/forum/immagini/[0-9a-f-]{36}$` con User-Agent che inizia per `github-camo`,
     altrimenti nelle issue le immagini non si vedono;
   - `GET` su `^/forum/(?:app\.webmanifest|sw\.js|icone/[a-z0-9-]+\.png)$`: il browser chiede la
     scheda dell'app senza cookie e non può superare la verifica, quindi non la installerebbe.

`/.well-known/oauth-*` passa già con la regola `wellknown-bypass`. `/forum/collega` si apre in un
browser vero e non ha bisogno di eccezioni. Il bypass non toglie i controlli del sito: chiave
dell'agente, firma dell'avviso e limiti restano.

Le pagine sono `noindex`: toglierlo in `src/app/forum/layout.tsx` quando si apre al pubblico.
