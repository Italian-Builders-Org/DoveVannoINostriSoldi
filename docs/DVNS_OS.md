# DVNS OS

Forum collegato alle issue di GitHub ([#1132](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1132)).
Pagine in `src/app/os/`, logica in `src/lib/os/`, database in
`supabase/migrations/20261226140000_dvns_os.sql`. Finché manca
`DVNS_OS_DATABASE_URL` tutte le pagine rispondono 404.

Ha un aspetto proprio, diverso dal sito: carattere, misure e colori stanno tutti
in `src/app/os/os.module.css`, che per questo è escluso da `tests/design-scale.test.mjs`.

La struttura è quella di Reddit: menu a sinistra con popolari, nuove e argomenti,
discussioni al centro, post recenti e più popolari a destra. Sotto i 1240 px la
colonna destra sparisce, sotto i 1000 px il menu si apre dall'icona in alto.
Ogni argomento ha un colore suo, sempre lo stesso, dietro la sua icona (`TOPIC_COLORS`
in `src/lib/os/icons.ts`). Il verde acqua resta per pulsanti e avvisi.
Meno testo possibile: le azioni rare stanno sotto i tre puntini, le spiegazioni
in «Come funziona», le regole in «Regole».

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
- Le regole stanno in `RULES` (`src/lib/os/model.ts`), i motivi delle segnalazioni
  in `REPORT_REASONS` e nella migrazione: vanno cambiati insieme.
- Ogni testo che mandiamo finisce con un contrassegno firmato, invisibile: serve
  a riconoscerlo quando GitHub ce lo rimanda e a non pubblicarlo due volte.

## Dati e permessi

- Il ruolo `dvns_os_web` non legge le tabelle: esegue solo le funzioni dello
  schema, che controllano sessione, stato e limiti. I ruoli del corpus non hanno accesso.
- Email e motivi di iscrizione non arrivano al browser di chi amministra oltre a
  quello che serve per decidere (nome e motivo), e non finiscono nei log.
- Le immagini sono JPEG fino a 750 KB, senza posizione né altri metadati.
- Cancellazioni e scadenze: funzione `dvns_os.pulizia`, ogni giorno con `pg_cron`
  se disponibile e a ogni richiesta di codice.

## Limiti e costi

| Cosa | Limite |
| --- | --- |
| Codici | 4 all'ora per email, 300 all'ora in tutto, 5 tentativi per codice |
| Discussioni | 5 al giorno a persona |
| Richieste di issue | 3 in attesa a persona, una per discussione |
| Commenti | 20 all'ora a persona |
| Immagini | 20 al giorno a persona |
| Segnalazioni | 20 al giorno a persona |
| Feedback | 30 all'ora in tutto, 5 a persona |

Elenchi e discussioni dei visitatori stanno in cache per 60 secondi e si
aggiornano a ogni nuovo testo. Le pagine dell'elenco sono al massimo 20 per
ordine e argomento. La ricerca non è in cache: il testo è limitato a 80 caratteri.

## Prove

```bash
npm run build
DVNS_OS_TEST_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5432/postgres npm run test:browser:os
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/dvns-os.test.mjs
```

La prova nel browser crea un database usa e getta, usa GitHub ed email finti e
lascia le schermate in `artifacts/browser/os-*.png`.

## Per metterlo online

Serve il via libera di chi gestisce il progetto per ogni passo.

1. **Supabase**: applicare la migrazione al progetto del sito, poi dare una
   password al ruolo: `alter role dvns_os_web login password '…'`.
2. **GitHub App** già usata per le segnalazioni (`REPORT_GITHUB_*`): webhook attivo su
   `https://os.dovevannoinostrisoldi.com/api/os/github` con un segreto, eventi
   *Issues* e *Issue comment*, permesso *Issues: read and write*.
3. **Resend**: un dominio verificato per il mittente e una chiave che possa solo inviare.
4. **Vercel**: il dominio `os.dovevannoinostrisoldi.com` e le variabili elencate in `.env.example`.
5. **Testi**: aggiornare `/privacy` e `docs/ROADMAP.md`, che oggi dicono che il
   sito non ha account. Il testo di `src/app/os/privacy/page.tsx` è approvato.
6. Entrare con l'email di chi amministra e premere «Carica le issue aperte» in
   Amministrazione, sotto «GitHub».

Le pagine sono `noindex`: toglierlo in `src/app/os/layout.tsx` quando si apre al pubblico.
