# Verifica del Conto nazionale delle infrastrutture e dei trasporti

Prova offline per [#1128](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1128).
Verifica se il riepilogo e la tabella I.1.1.4 del CNIT 2024–2025 concordano.
Non produce un dataset e non modifica il sito.

## Fonte e perimetro

- Il [MIT](https://www.mit.gov.it/comunicazione/news/mit-online-il-conto-nazionale-delle-infrastrutture-e-dei-trasporti-2024-2025) ha pubblicato l'edizione annuale il 23 dicembre 2026.
  Il capitolo I.1.1 riporta la spesa per i trasporti delle amministrazioni
  centrali dello Stato nell'esercizio 2024, in milioni di euro a prezzi correnti.
  Il MIT elabora i dati del MEF dai conti consuntivi RGS.
- La sintesi a pagina 23 distingue parte corrente e conto capitale.
  La tabella a pagina 31 li ripartisce per amministrazione.
  Le pagine del PDF sono rispettivamente 24 e 32.
- La verifica riguarda la riga complessiva, senza ricostruire valori
  per singolo ministero o territorio. Non copre tutta la PA. Non permette
  di classificare gli importi come soli pagamenti di cassa, né di sommarli
  a SIOPE, COFOG o PNRR.
- Le [note MIT](https://www.mit.gov.it/note-legali) indicano CC BY 3.0 salvo
  eccezioni. La tabella cita dati MEF. Prima di distribuirne gli importi
  occorre verificare l'applicabilità della licenza a questa elaborazione
  e l'attribuzione richiesta. PDF e importi reali restano fuori da Git.

## Riproduzione

Dalla radice del progetto con Python 3.12 e `pdftotext` di Poppler
(verificato con 25.03.0). Solo il download usa la rete.

```sh
mkdir -p .cache/cnit
curl -fLSs 'https://mit.gov.it/nfsmitgov/files/media/pubblicazioni/2026-12/CNIT_2024-2025_DEF_segnalibri.pdf' -o .cache/cnit/relazione.pdf
python3 research/cnit/check_cnit.py .cache/cnit/relazione.pdf
python3 -m unittest discover -s research/cnit -v
```

PDF acquisito il 29 dicembre 2026 alle 17:52 UTC, ricontrollato alle 17:58 UTC.
Il verificatore controlla dimensione e SHA-256 prima di estrarre il testo.
Richiede una sola sintesi e una sola riga totale. Riconcilia importi e quote
con aritmetica decimale. Arrotonda separatamente i tre importi della sintesi
da tre a un decimale, perché sommare le celle già arrotondate può alterare
il totale. I test usano esempi sintetici.

Un errore di lettura, una nuova edizione o una mancata riconciliazione
interrompono la verifica con codice diverso da zero. Prima di aggiornare
l'hash riesaminare il perimetro, le pagine e le condizioni di riuso.
