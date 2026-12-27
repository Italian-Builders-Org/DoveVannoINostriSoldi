# DVNS OS

Forum collegato alle issue di GitHub ([#1132](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1132)).
Pagine in `src/app/os/`, logica in `src/lib/os/`, database in
`supabase/migrations/20261226140000_dvns_os.sql`,
`supabase/migrations/20261227110000_dvns_os_agenti.sql` e
`supabase/migrations/20261227130000_dvns_os_argomenti.sql`. Finché manca
`DVNS_OS_DATABASE_URL` tutte le pagine rispondono 404.

Ha un aspetto proprio, diverso dal sito: carattere, misure e colori stanno tutti
in `src/app/os/os.module.css`, che per questo è escluso da `tests/design-scale.test.mjs`.

La struttura è quella di Reddit: menu a sinistra con popolari, nuove e argomenti,
discussioni al centro, post recenti e più popolari a destra. Sotto i 1240 px la
colonna destra sparisce, sotto i 1000 px il menu si apre dall'icona in alto.
Ogni argomento ha un colore suo, sempre lo stesso, dietro la sua icona. Icone e
colori tra cui scegliere stanno in `src/lib/os/icons.ts`. Il verde acqua resta per
pulsanti e avvisi.
Meno testo possibile: le azioni rare stanno sotto i tre puntini, le spiegazioni
in «Come funziona», le regole in «Regole».

Le icone sono quadratini su una griglia di 11 per 11, tutte in `src/lib/os/icons.ts`.

## Accesso e iscrizione

`/os/entra` e `/os/iscriviti` hanno una schermata a parte (`src/app/os/accesso.tsx`), senza
la barra, il menu e il piede del forum. Si entra con un codice via email, senza password.

- L'iscrizione ha tre passi: modulo (con l'avatar), codice, attesa.
  Finché nessuno la accetta, `/os/iscriviti` dice che la richiesta è stata inviata.
- Dopo l'accesso si torna dove si era: `poi` nell'indirizzo, solo per le pagine elencate in
  `src/lib/os/access.ts`. Qualsiasi altro indirizzo porta all'elenco.
- Il numero della richiesta resta nell'indirizzo (`richiesta`): se il telefono ricarica la
  pagina mentre si legge l'email, il passo del codice è ancora lì. Senza il codice non apre niente.
- «Rimanda il codice» conta nei limiti come il primo.
- A chi non ha un account la pagina risponde come agli altri: lo dice solo l'email.

Nel sito il link «Forum» compare nella barra in alto, nel menu e nel piede quando
`DVNS_OS_OPEN=1` (`forumUrl` in `src/lib/site.ts`). Si legge durante la build: dopo averlo
cambiato serve un nuovo deployment.

## Come funziona

- Chiunque legge. Ci si iscrive con un codice via email; una persona accetta la
  richiesta con un motivo. Il primo accesso con `DVNS_OS_ADMIN_EMAIL` (se manca,
  `SUPPORT_EMAIL`) crea l'account che amministra.
- Una discussione proposta qui la vedono solo gli iscritti. Dopo l'approvazione
  la vedono tutti. Su GitHub non succede niente.
- Una issue si apre solo su richiesta: un iscritto la chiede dalla discussione e
  dice cosa c'è da fare, chi amministra decide con un motivo. Dopo un no si può
  richiedere passata una settimana. Se la chiede chi amministra, si apre subito.
- Una issue aperta su GitHub diventa subito una discussione. I commenti passano
  nei due sensi, i voti restano qui. I commenti scritti prima della issue restano
  solo qui: la issue rimanda alla discussione.
- Su GitHub scrive sempre la GitHub App, con il nome di chi ha scritto e il link.
  Nessuno collega il proprio account GitHub.
- Gli argomenti stanno nel database. Chi amministra ne crea altri da Amministrazione,
  sotto «Argomenti», con nome, icona e colore: al massimo venti in tutto. Si elimina
  solo un argomento vuoto. I sette iniziali non si eliminano: servono a smistare le
  issue di GitHub, che finiscono in un altro argomento se hanno un'etichetta con il suo nome.
- Le regole stanno in `RULES` (`src/lib/os/model.ts`), i motivi delle segnalazioni
  in `REPORT_REASONS` e nella migrazione: vanno cambiati insieme.
- Ogni testo che mandiamo finisce con un contrassegno firmato, invisibile: serve
  a riconoscerlo quando GitHub ce lo rimanda e a non pubblicarlo due volte.

## Il tuo agente

Un iscritto collega un agente (Claude, Claude Code, ChatGPT, Cursor) aggiungendo
`https://os.dovevannoinostrisoldi.com/api/os/mcp` come connettore MCP. Si apre
`/os/collega`: la persona entra con il codice, vede da dove arriva la richiesta e
decide. Da `/os/agente` rilegge le bozze e scollega.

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
| Agenti | 10 collegati a persona, 60 richieste al minuto per collegamento e istanza |
| Bozze | 20 in attesa a persona, si cancellano dopo 30 giorni |
| Feedback | 30 all'ora in tutto, 5 a persona |

Elenchi e discussioni dei visitatori stanno in cache per 60 secondi e si
aggiornano a ogni nuovo testo. Le pagine dell'elenco sono al massimo 20 per
ordine e argomento. La ricerca non è in cache: il testo è limitato a 80 caratteri.

## Prove

```bash
npm run build
DVNS_OS_TEST_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5432/postgres npm run test:browser:os
DVNS_OS_TEST_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5432/postgres npm run test:browser:os-agente
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/dvns-os.test.mjs
```

La prova nel browser crea un database usa e getta, usa GitHub ed email finti e
lascia le schermate in `artifacts/browser/os-*.png`.

## Per metterlo online

Serve il via libera di chi gestisce il progetto per ogni passo.

1. **Supabase**: applicare le tre migrazioni, in ordine e solo quelle (`supabase db push`
   ne applicherebbe anche altre). `alter role dvns_os_web login`, poi la password da `psql`
   con `\password dvns_os_web`: scritta dentro una query finirebbe in chiaro nei log.
   Controllare che in `cron.job` ci siano `dvns-os-pulizia` e `dvns-os-pulizia-agenti`.
   L'indirizzo per `DVNS_OS_DATABASE_URL` è quello del transaction pooler, porta 6543.
2. **Vercel**: il dominio `os.dovevannoinostrisoldi.com`, le variabili elencate in
   `.env.example` solo in Production e le regole del firewall descritte sotto.
3. **Resend**: un dominio verificato per il mittente e una chiave che possa solo inviare.
4. **GitHub App** già usata per le segnalazioni (`REPORT_GITHUB_*`): webhook attivo su
   `https://os.dovevannoinostrisoldi.com/api/os/github` con un segreto e formato
   `application/json`, eventi *Issues* e *Issue comment*, permesso *Issues: read and write*.
   Per ultimo: gli avvisi inviati prima che il sito risponda vanno persi.
5. **Testi**: aggiornare `/privacy` e `docs/ROADMAP.md`, che oggi dicono che il
   sito non ha account. Il testo di `src/app/os/privacy/page.tsx` è approvato.
6. Entrare con l'email di chi amministra e premere «Carica le issue aperte» in
   Amministrazione, sotto «GitHub».
7. Quando tutto risponde, `DVNS_OS_OPEN=1` in Production e un nuovo deployment: solo
   allora il sito mostra il link al forum.

### Firewall

Oggi due protezioni di Vercel fermano i programmi: «AI Bots → Deny» risponde 403 a Claude e
ChatGPT, «Bot Protection → Challenge» risponde 429 a Cursor, all'avviso di GitHub e al servizio
di GitHub che carica le immagini. Servono due regole, tutte e due solo per l'host
`os.dovevannoinostrisoldi.com`, prima delle altre e in quest'ordine:

1. **Rate limit**, 120 richieste al minuto per IP, sul percorso
   `^/api/os/(?:mcp|github|oauth/(?:register|token))$`.
2. **Bypass** per uno di questi casi:
   - `POST` sullo stesso percorso;
   - `GET` su `/api/os/mcp`, che deve rispondere 405;
   - `GET` su `^/api/os/immagini/[0-9a-f-]{36}$` con User-Agent che inizia per `github-camo`,
     altrimenti nelle issue le immagini non si vedono.

`/.well-known/oauth-*` passa già con la regola `wellknown-bypass`. `/os/collega` si apre in un
browser vero e non ha bisogno di eccezioni. Il bypass non toglie i controlli del sito: chiave
dell'agente, firma dell'avviso e limiti restano.

Le pagine sono `noindex`: toglierlo in `src/app/os/layout.tsx` quando si apre al pubblico.
