# Spesa per la protezione dell'ambiente

`/spese/ambiente` usa il modello delle pagine per funzione (`src/components/funzione/`),
con la serie Eurostat COFOG GF05. La sezione "Quanto spendono imprese e famiglie"
legge lo snapshot Istat EPEA; il loader `istat-epea-snapshot.ts` è lo stesso di API e MCP.

La sezione usa solo la spesa nazionale (`EPS_NEXP`) per l'Italia, a prezzi correnti,
edizione `2025M2`, anno 2022, con i totali dal 2016. Tiene separati società (`S1K`), famiglie (`S14`) e
settore pubblico insieme alle istituzioni non profit (`S13_15`). I totali sono quelli
pubblicati. EPEA e COFOG seguono regole diverse e non si sommano.

`istat-epea-view.ts` sceglie un'osservazione per cella e rifiuta duplicati, importi
incoerenti e perimetri inattesi. Un dato assente ferma la build della pagina.

- `tests/istat-epea-view.test.mjs`: valori, somma delle tre parti, null, zero e contratti negativi.
- `scripts/browser/dossier-pages.mjs`: anno scelto, voci, confronto europeo, tastiera e overflow
  a 320, 390, 768 e 1280 px.
