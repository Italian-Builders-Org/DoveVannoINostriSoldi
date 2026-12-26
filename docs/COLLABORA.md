# DVNS Collabora: candidature

Prima parte della piattaforma collaborativa (issue #1132): chi vuole contribuire si candida
senza account, conferma l'email con un codice e aspetta una decisione umana. Gli account
nascono solo dopo l'accettazione e non fanno parte di questo modulo.

| Parte | File |
|---|---|
| Contratto del form | `src/lib/community/application.ts` |
| Invio e conferma | `POST /api/community/apply`, `POST /api/community/confirm` |
| Database | `src/lib/community/store.ts`, migrazione `20261226113000_dvns_collabora_candidature.sql` |
| Email con il codice | `src/lib/community/confirmation-email.ts` |

## Garanzie

- Il ruolo del sito, `dvns_collabora_web`, esegue solo le due funzioni di invio e conferma. Non
  può leggere, modificare o cancellare candidature. `anon` e `authenticated` non hanno accesso.
- Lo schema è separato dal corpus. I ruoli `dvns_vercel_*` che leggono i dati del sito non vi accedono.
- L'API non restituisce mai email o note di revisione. I log contengono solo il passaggio fallito.
- L'invio non rivela se un'email è già presente: lo scopre solo chi ha ricevuto il codice.
- `accepted`, `waitlist` e `declined` richiedono email confermata, revisore, data e un motivo di
  almeno dieci caratteri. Lo impone il database, quindi vale anche dalla dashboard di Supabase.
- Una candidatura mai confermata viene cancellata dopo 48 ore da un job orario di `pg_cron`.

## Limiti agli abusi

Campo nascosto, tempo minimo di tre secondi, 5 invii ogni dieci minuti per indirizzo e per istanza.
Nel database, validi per tutto il sito: 200 invii all'ora, 3 all'ora per email, 5 tentativi per
codice, codice valido 15 minuti. BotID va aggiunto insieme al form, perché richiede codice nel browser.

## Attivazione

1. Applicare la migrazione al progetto Supabase del sito. Crea solo lo schema `dvns_collabora` e il suo
   ruolo, attiva `pg_cron` se manca e non tocca le altre tabelle. Poi controllare che in `cron.job` ci sia `dvns-collabora-non-confermate`.
2. Abilitare il ruolo: `alter role dvns_collabora_web login password '...'`.
3. Impostare su Vercel `COLLABORA_DATABASE_URL`, `RESEND_API_KEY` e `COLLABORA_FROM_EMAIL`.
4. Pubblicare prima l'informativa privacy approvata. Il form deve inviare la data di quella versione.

## Verifica

```bash
node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/community-application.test.mjs
COLLABORA_TEST_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5999/postgres npm run test:community:db
```

Il secondo comando richiede un Postgres locale usa e getta, crea un proprio database e lo elimina.
Le email sono intercettate. Non è nella CI, che non ha un Postgres.
