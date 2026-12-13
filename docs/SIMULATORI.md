# Simulatori

Pagine sotto `/simulatori` per stimare l'effetto di singole misure fiscali o di spesa. Ogni numero
rimanda a una fonte o è etichettato come ipotesi. L'output è sempre scenario, non previsione.

## Architettura

| Strato | Ruolo |
| --- | --- |
| `data/simulatori/<misura>/` | CSV ufficiali e catalogo fonti, pin SHA-256 in `scripts/etl/specs/` |
| `scripts/etl/simulatori_*_build.py` | Costruisce lo snapshot JSON e il receipt |
| `scripts/etl/simulatori_supabase_import.py` | Importa in `dvns_simulatori.*` (schema privato) |
| `src/data/generated/simulatori-*.receipt.json` | Pin versionato; payload in `dvns_snapshots` o file locale |
| `src/lib/simulatori/*-engine.ts` | Motore puro, unit test |
| `src/app/simulatori/` | UI minima; grafica da rifinire separatamente |

Il simulatore [Legge di Bilancio](/spese/legge-di-bilancio) resta fuori da questo schema: usa
OpenBDAP a livello missione, non il corpus Simulatori.

## Supabase

Migrazione: `supabase/migrations/20261214120000_dvns_simulatori_private.sql`.

Tabelle: `fonti`, `misure`, `parametri`, `serie`, `scenari`, `import_receipts` nello schema
`dvns_simulatori`. RLS attiva, nessuna policy pubblica (come `dvns_corpus`).

Non eseguire `supabase db push` sull'intera cartella migrations. Applicare solo le migrazioni DVNS
documentate in [SUPABASE_CORPUS_IMPORT.md](SUPABASE_CORPUS_IMPORT.md) più questa.

Import (dopo build locale):

```sh
python3 scripts/etl/simulatori_superbollo_build.py --write --code-sha $(git rev-parse HEAD)
python3 scripts/etl/simulatori_supabase_import.py --env-file /percorso/.env.local
```

Lo snapshot JSON va anche in `dvns_snapshots.documents` con il flusso standard
(`supabase_snapshot_documents.py`).

## Aggiungere una misura

1. Aprire una issue con fonti, periodo e cosa il dato non misura.
2. Aggiungere CSV sotto `data/simulatori/<id>/` e un file `scripts/etl/specs/simulatori-<id>.source.json`
   con hash dei byte.
3. Estendere la migrazione solo se serve schema nuovo; altrimenti righe con `misura_id` distinto.
4. Implementare `*-engine.ts` puro + test Node; build Python che rispetta [DATA_IMPORT_STANDARD.md](DATA_IMPORT_STANDARD.md).
5. Pagina `/simulatori/<id>`, voce nell'indice, receipt in `generated-artifacts.json`.
6. Documentare discrepanze tra fonti in `discrepanze[]` nello snapshot, non scegliendo in silenzio.

## Lacune dati (superbollo, dicembre 2026)

- Immatricolazioni annue ufficiali **sopra 185 kW** (stima da turnover parco >130 kW).
- Relazione tecnica originale dell'emendamento (numeri ripresi da stampa).
- Serie completa capitoli 1220/1221 allineata agli articoli ruoli per tutti gli anni PDF.
- Stime indipendenti dell'IVA persa su targhe estere (oltre casi GiF e lettera filiera 2013).
- Differenza residua tra 321,8 mln (RGS cassa + ruoli 2025) e 326,2 mln (Quattroruote/MEF).

## Issue di riferimento

- [#1031](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1031)