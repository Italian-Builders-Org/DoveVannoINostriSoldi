# Sisma 2016 nel Centro Italia: fonti e dataset

Riferimento per la [issue 1163](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1163).

## Dataset nel corpus integrato

| ID | Righe | Contenuto |
| --- | ---: | --- |
| `sisma-2016-quadro-fondi` | 14 | Fondi per canale e fase contabile |
| `sisma-2016-privata-regione` | 4 | Ricostruzione privata per regione, 31/05/2026 |
| `sisma-2016-privata-comune` | 429 | Ricostruzione privata per Comune, 31/05/2026 |
| `sisma-2016-pubblica-regione` | 4 | Opere pubbliche per regione, 30/04/2026 |
| `sisma-2016-pubblica-fase` | 13 | Opere pubbliche per fase |
| `sisma-2016-pubblica-comune` | 350 | Opere pubbliche per Comune |
| `sisma-2016-pubblica-opere` | 3.667 | Elenco delle opere pubbliche |
| `sisma-2016-avanzamento-opere` | 3.667 | Fase di ogni opera nel 2025 e nel 2026, con i CIG collegati |
| `sisma-2016-contratti` | 13.505 | Un contratto per CIG: importo, ribasso, date, collaudo, varianti, sospensioni |
| `sisma-2016-gare` | 8.163 | Gare e aggiudicazioni BDAP-MOP (7.326 CIG distinti) |
| `sisma-2016-varianti` | 632 | Varianti in corso d’opera |
| `sisma-2016-sospensioni` | 837 | Sospensioni e riprese dei lavori |
| `sisma-2016-stati-avanzamento` | 1.406 | Stati di avanzamento, importi progressivi |
| `sisma-2016-subappalti` | 1.445 | Subappalti autorizzati |
| `sisma-2016-fonti-contratti` | 2.580 | Fonti di finanziamento dichiarate per contratto |
| `sisma-2016-pagamenti-cup` | 2.371 | Pagamenti per CUP (847 CUP con importo) |
| `sisma-2016-opencup` | 3.458 | Schede OpenCUP (3.457 CUP distinti) |
| `sisma-2016-enti-attuatori` | 357 | Enti attuatori con codice IPA |
| `sisma-2016-cup-cig` | 14.204 | Collegamenti CUP e CIG |
| `sisma-2016-ordinanze` | 416 | Ordinanze del Commissario, senza importi |
| `sisma-2016-riscontro-actionaid` | 3.542 | Opere al 30/04/2025, riscontro ad ActionAid |
| `sisma-2016-pnrr-cratere` | 16.994 | Progetti PNRR nei Comuni del cratere |
| `sisma-2016-opencoesione` | 2.281 | Progetti OpenCoesione avviati dal 24/08/2016 |
| `sisma-2016-nextappennino` | 2.123 | Graduatorie NextAppennino |
| `sisma-2016-aiuti-imprese` | 361 | Aiuti alle imprese per misura, regione e anno |
| `sisma-2016-protezione-civile` | 276 | Trasferimenti della Protezione Civile |
| `sisma-2016-emergenza-lazio` | 17 | Spesa per l’emergenza nel Lazio 2016-2019 |

In tutto 83.116 righe in 27 dataset.

## Regole di calcolo

- Ogni importo resta nella propria fase contabile: stanziato, programmato, richiesto,
  concesso, impegnato, aggiudicato, pagato. Nessuna funzione somma fasi diverse.
- Un CIG conta una volta. `sisma-2016-gare` ripete la gara per ogni CUP collegato.
- Gli accordi quadro sono tetti di spesa: restano separati dai contratti che ne derivano.
- Restano fuori dalle somme gli importi che la colonna `Nota di controllo` segnala:
  affidamenti diretti oltre ogni soglia plausibile, schede doppie della stessa gara,
  aggiudicazioni con importi discordanti. La riga resta nel dataset.
- Un ribasso negativo o pari al 100% non entra nella mediana.
- Un termine contrattuale precedente al sisma o alla data di avvio è scartato e annotato.
- Il confronto tra le fasi del 2025 e del 2026 usa gli identificativi presenti una sola
  volta in entrambi gli elenchi. I codici provvisori (`ES_xxx`) non sono confrontabili.
- Persone fisiche, ditte individuali e studi professionali sono senza nome né codice
  fiscale, sia nei dataset sia nelle fixture.

## Studio

Pagina `/studi/sisma-2016-centro-italia`, snapshot
`src/data/generated/sisma-2016-centro-italia.json`.

## Rigenerazione

```bash
bash scripts/etl/sisma_2016_check.sh --register-corpus --publish-corpus --write-study
bash scripts/etl/sisma_2016_check.sh --check-corpus --check-study
```

I dati di partenza sono in `tests/fixtures/sisma-2016/`, con byte e SHA-256 in
`scripts/etl/specs/sisma-2016.source.json`. Il comando non usa la rete.
Lo stato di ogni fonte è in [sisma-2016-rete.md](sisma-2016-rete.md).
