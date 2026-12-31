# Sisma 2016 · acquisizioni di rete (31/12/2026)

Log delle prove da Cloud Agent sul branch `cursor/sisma-2016-data-foundation-0e96`.
Header richieste: `User-Agent: DoveVannoINostriSoldi-ETL/1.0 (+https://www.dovevannoinostrisoldi.com)`.

## Acquisiti e integrati nel corpus

| Fonte | Esito | Artefatto |
|-------|--------|-----------|
| OnData / ActionAid `riscontro_action_aid.csv` (GitHub) | OK (HTTP 200) | Dataset `sisma-2016-riscontro-actionaid` (3.542 righe) |
| Italia Domani PNRR Progetti 13/06/2026 | Live **403**; slice dal corpus DVNS già fissato | Dataset `sisma-2016-pnrr-cratere` (16.994 righe, comuni ISTAT commissariale) |

Rigenerazione fixture PNRR: `python3 scripts/etl/sisma_2016_enrich.py --write-pnrr-cratere-fixture`.

## Bloccati (errore esatto)

| Fonte | URL provato | Errore |
|-------|-------------|--------|
| ANAC BDNCP CIG (filesystem CSV) | `https://dati.anticorruzione.it/opendata/download/dataset/cig/filesystem/cig_csv.zip` | `HTTPError 403: Forbidden` |
| ANAC BDNCP Aggiudicazioni | `https://dati.anticorruzione.it/opendata/download/dataset/aggiudicazioni/filesystem/aggiudicazioni_csv.zip` | `HTTPError 403: Forbidden` |
| OpenCoesione API | `https://opencoesione.gov.it/it/api/progetti/?limit=1` | `HTTPError 403: Forbidden` |
| OpenCoesione export ZIP | `https://opencoesione.gov.it/it/opendata/dataset/progetti-2021/export/zip` | `HTTPError 403: Forbidden` |
| Italia Domani PNRR CSV (live) | `https://www.italiadomani.gov.it/content/dam/sogei-ng/opendata/PNRR_Progetti.csv` | `HTTPError 403: Forbidden` |
| RNA / Incentivi Italia open data | `https://www.incentivitalia.gov.it/open-data/` | `URLError: [SSL: UNEXPECTED_EOF_WHILE_READING] EOF occurred in violation of protocol` |
| Protezione Civile (candidato) | `https://www.protezionecivile.gov.it/documents/dpc.open_data/ricostruzione_sisma.csv` | `HTTPError 404: Not Found` |

Comando ripetibile: `python3 scripts/etl/sisma_2016_enrich.py --probe-sources`.

## Ancora assente dopo questo task

- Dettaglio contratti BDNCP per i 7.326 CIG sisma (varianti, aggiudicatari estesi, date fine lavori).
- Progetti OpenCoesione filtrati sul cratere (138 codici ISTAT CIS / bulk nazionale).
- Graduatorie NextAppennino / Fondo complementare a livello di singola proposta (oltre alla sintesi CdC nel quadro fondi).
- Aiuti RNA nelle ZFU sisma.
- Serie storica spesa emergenza Protezione Civile.