# Rapporti ufficiali sulla mobilità urbana

Issue #858. Pagina pubblica: `/mobilita/rapporti/[rapporto]`, oggi con il solo
`roma-2025` (Rapporto Mobilità Roma 2025, Roma Servizi per la Mobilità).

## Cosa pubblichiamo e cosa no

- Pubblichiamo singoli indicatori del rapporto, ognuno con la pagina del PDF da
  cui viene, la frase citata quando il numero è nel testo e il link al PDF
  ufficiale.
- Non ripubblichiamo il PDF né grafici, mappe o commenti: le note legali di
  romamobilita.it riservano i contenuti. Il PDF resta in `.cache/` (non
  versionato) solo per la verifica.
- Non calcoliamo classifiche o previsioni proprie. L'unico calcolo è la
  variazione percentuale tra i due anni della stessa riga, usata per
  controllare quella stampata.

## Percorso del dato

1. `scripts/etl/specs/rapporti-mobilita.source.json`: per ogni rapporto
   città, edizione, ente, date di pubblicazione e aggiornamento, URL della
   pagina e del PDF, lock del PDF (SHA-256, byte, pagine), sezioni con pagina
   di ancoraggio, frasi citate e righe delle tabelle di confronto copiate dal
   testo estratto.
2. `scripts/etl/rapporti_mobilita.py` rifiuta il build se il PDF cambia, se
   una riga (etichetta più celle) o una frase non è nel testo della pagina
   dichiarata, se il valore non è nella sua frase, o se lo stato della
   variazione pubblicata (compatibile o no con l'arrotondamento dei valori)
   non coincide con quello dichiarato nella spec.
3. Il payload `src/data/generated/rapporti-mobilita.json` va in
   `dvns_snapshots`; in Git resta il receipt con SHA-256 e byte.
4. `src/lib/rapporti-mobilita.ts` ricontrolla il payload (stessa regola di
   arrotondamento, pagine dentro il PDF, sezioni esistenti, link https);
   `src/lib/rapporti-mobilita-store.ts` legge dal database e ripiega sul file
   locale solo se identico al receipt.

Aggiornamento:

```bash
python3 scripts/etl/rapporti_mobilita.py --write --code-sha SHA
```

## Aggiungere una città

1. Scaricare il PDF dal sito dell'ente in `.cache/rapporti-mobilita/` e
   registrarne SHA-256, byte e pagine in `artefacts`.
2. Aggiungere un elemento a `reports` con un `id` nella forma
   `citta-anno-edizione` (minuscole, cifre e trattini) e le sole tabelle o
   frasi che il rapporto stampa.
3. Se una variazione stampata non è compatibile con i valori, dichiararla con
   `publishedChangeMismatch: true`: la pagina mostra entrambe le cifre.
4. Aggiungere il percorso a `PUBLISHED_REPORT_PATHS` in
   `src/lib/rapporti-mobilita.ts` (il test lo confronta con la spec) e
   rieseguire ETL, test e `scripts/browser/rapporti-mobilita.mjs`.

## Candidate

Nessuna seconda città è pubblicabile entro questa PR: per ciascuna manca una
copia sul sito istituzionale dell'ente che abbiamo potuto verificare.

| Città | Documento | Stato |
| --- | --- | --- |
| Milano | Report della Mobilità di AMAT (Agenzia Mobilità Ambiente e Territorio, Comune di Milano) | La copia trovata è ospitata da terzi; serve l'URL sul sito di AMAT o del Comune prima del lock |
| Bologna, Firenze, Torino | Nessun rapporto annuale comunale individuato | Da cercare sui siti dei Comuni e delle aziende di trasporto |
| 14 capoluoghi metropolitani | ISTAT, Mobilità sostenibile in Italia (ottobre 2026) | Fonte multi-città, non un rapporto comunale: da valutare come confronto separato |

Rapporti di associazioni (per esempio MobilitAria di Kyoto Club e CNR-IIA)
non sono fonti dell'ente e restano fuori da questo modello.
