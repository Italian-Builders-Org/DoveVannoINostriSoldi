# Checklist: fondi nuovi delle leggi di bilancio 2008-2025

- Base: `5941e729cc60a083da32bc4816b09165fb218493`
- Issue collegata: https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1070. Riguarda solo la parte sui fondi stanziati che restano inutilizzati, quindi non la chiude
- Obiettivo: pubblicare la pagina `/studi/fondi-manovre` insieme a dati, fonti, script e limiti della ricerca
- PR concorrenti controllate il 28 dicembre 2026: 1135, 1133, 1130, 1027, 1017. Nessuna riguarda questo tema
- Lavoro vicino già unito: la #1137 (`/studi/leggi-di-bilancio`) conta i richiami tra le manovre 2017-2026. Questa ricerca segue gli importi dei fondi nuovi e non ne modifica i dati

## Comportamento atteso

- Ogni importo si ritrova nel PDF ufficiale indicato, con file e pagina
- Un capitolo condiviso ha al massimo un pagato minimo e massimo. Un trasferimento o un fondo senza capitolo non hanno un pagato attribuito al fondo
- Una cella vuota resta distinta da zero
- Ogni legame dice se è diretto o dedotto, e con quale prova
- Il controllo si ferma se cambiano fonti, somme, provenienza o tabelle del README
- La pagina legge solo lo snapshot versionato, che il lettore rifiuta se un pagato è attribuito a un fondo senza capitolo proprio
- La pagina si usa a 320, 390, 768 e 1280 px, da tastiera, in chiaro e in scuro

## Rischi

- Leggere il pagato basso come spreco o ritardo: README e pagina dicono che cosa la cifra non dimostra
- Scambiare i 160 fondi leggibili per un campione: README e pagina non danno medie generali
- Legami dedotti sbagliati: sono la maggior parte e sono segnati uno per uno
- Uso commerciale dei dati della Ragioneria: la nota di copyright chiede un permesso scritto, da valutare insieme a `COMMERCIAL.md`

## Controlli

Eseguiti in locale il 28 dicembre 2026 con Node 22.23.2 e Python 3.12.13.

- PASS: `python3 research/fondi-manovre-2008-2025/scripts/verifica.py`, anche con `--pdf` (18.737 cifre uguali) e con `--scarica` (217 PDF con lo stesso SHA-256)
- PASS: secondo lettore dei PDF, scritto a parte e non incluso qui, su tutte le 2.057 righe
- PASS: `tests/etl/test_fondi_manovre.py` (16 test) e `tests/fondi-manovre.test.mjs` (9 test)
- PASS: `npm run ci:static`, `npm run ci:action-pins`, `npm test`, `npm run test:snapshots` con `DVNS_OFFLINE_GUARD=1`
- PASS: `npm run build` e `npm run test:production`
- PASS: `scripts/browser/fondi-manovre.mjs` a 320, 390, 768 e 1280 px: overflow, console, numeri uguali allo snapshot, ricerca, filtri, tastiera, tema chiaro e scuro
- PASS: `npm run test:etl` completo con `PYTHONPATH=scripts/etl:scripts/ci`, come in CI
- PASS: `query_dataset` su `/api/mcp` in locale: 557 fondi e 63 misure del 2025 uguali allo snapshot
- PASS: `git diff --check`

Una verifica indipendente ha trovato errori corretti prima della proposta: la colonna `residui_finali` letta dalla colonna sbagliata del PDF, un capitolo condiviso segnato come leggibile, i 113 milioni del trasporto locale dati per persi e invece rimessi nello stesso anno. Preparando la pagina sono emersi altri 6 fondi del 2015-2018 segnati come leggibili e pagati, mentre i soldi erano solo trasferiti alla Presidenza del Consiglio: ora `verifica.py` rifiuta questo caso. Una seconda revisione ha corretto un fondo contato al 90% con l'89,96% pagato, 24 link doppi nella ricerca, due esempi fuorvianti e altri 5 fondi letti male: 4 solo trasferiti alla Presidenza e uno passato tra capitoli diversi. Dopo l'apertura della PR una revisione con Codex ha trovato altri errori di lettura: residui di altri capitoli contati come pagamenti del fondo (2 fondi), 3 zeri non dimostrati e il fondo per Expo 2030 segnato come passato alla Presidenza. Controllando i residui di tutti i fondi leggibili è emerso un altro caso, il fondo per gli spazi degli uffici: i 20 milioni erano passati al capitolo dell'Agenzia del Demanio. Ora `verifica.py` rifiuta i residui estranei e gli zeri non dimostrati.

## Non eseguiti

- Prova con uno screen reader: NOT RUN
- Confronto con Normattiva di tutti i commi 2008-2014: NOT RUN. Un campione di 210 commi è stato riletto alla cieca
- Adozione dei decreti attuativi delle manovre 2008-2018: NOT RUN, manca una banca dati ufficiale per quegli anni

## Non autorizzati

- Merge e deploy
- Caricamento su Supabase: NOT RUN, manca l'accesso. Lo devono fare i maintainer con le tabelle di `data/`
