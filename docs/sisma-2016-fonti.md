# Sisma 2016 Centro Italia — fonti e dataset DVNS

Riferimento operativo per la PR su [#1163](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1163).

## Dataset integrati (corpus)

| ID | Righe | Contenuto |
| --- | ---: | --- |
| `sisma-2016-quadro-fondi` | 13 | Sintesi per canale e stato contabile |
| `sisma-2016-privata-regione` | 4 | Privata per regione (31/05/2026) |
| `sisma-2016-privata-comune` | 429 | Privata per comune |
| `sisma-2016-pubblica-regione` | 4 | Pubblica per regione (30/04/2026) |
| `sisma-2016-pubblica-fase` | 13 | Opere per fase FA |
| `sisma-2016-pubblica-comune` | 350 | Pubblica per comune |
| `sisma-2016-pubblica-opere` | 3.667 | Singole opere pubbliche |
| `sisma-2016-gare` | 8.163 | Gare / aggiudicazioni (7.326 CIG unici) |
| `sisma-2016-pagamenti-cup` | 2.371 | Pagamenti SAL BDAP-MOP |
| `sisma-2016-opencup` | 3.458 | Schede OpenCUP |
| `sisma-2016-enti-attuatori` | 357 | Anagrafica IPA attuatori |
| `sisma-2016-cup-cig` | 14.204 | Collegamenti CUP–CIG |
| `sisma-2016-ordinanze` | 416 | Catalogo ordinanze (senza importi) |
| `sisma-2016-riscontro-actionaid` | 3.542 | Riscontro ActionAid/OpenCoesione (30/04/2025), da GitHub OnData |
| `sisma-2016-pnrr-cratere` | 16.994 | Progetti PNRR/ReGiS nel corpus nazionale localizzati nei comuni del perimetro |

**Totale righe sisma:** 53.985 (15 dataset). Acquisizioni di rete e errori: [sisma-2016-rete.md](sisma-2016-rete.md).

## Studio

Pagina: `/studi/sisma-2016-centro-italia`. Snapshot: `src/data/generated/sisma-2016-centro-italia.json`.

## Rigenerazione

```bash
DVNS_OFFLINE_GUARD=1 PYTHONPATH=scripts/etl:scripts/ci python3 scripts/etl/sisma_2016.py --publish-corpus --write-study
DVNS_OFFLINE_GUARD=1 PYTHONPATH=scripts/etl:scripts/ci python3 scripts/etl/sisma_2016.py --check-corpus --check-study
```

Fixture verificati in `tests/fixtures/sisma-2016/`.