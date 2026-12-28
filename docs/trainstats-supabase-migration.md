# TrainStats: piano di migrazione dati su Supabase

Questa pagina (`/mappe/ritardi-treni`) oggi legge i CSV pubblicati su GitHub Pages
(`https://drelegantia.github.io/trainstats-dashboard/data/`). Il repository DVNS non
versiona i dataset. Il file seguente descrive come spostarli su Supabase in una
fase successiva, senza cambiare il contratto pubblico della UI.

## Obiettivo

- Tenere aggiornamento giornaliero e provenance verificabile.
- Servire bundle pre-aggregati o viste SQL invece di scaricare CSV multi-megabyte a ogni filtro.
- Restare compatibili con MCP e policy DVNS (`soldi`, `periodo`, `provenance` dove applicabile).

## Tabelle proposte (schema bozza)

| Tabella | Contenuto | Note |
|--------|-----------|------|
| `trainstats_manifest` | `built_at`, `pct_misure_scartate`, `years` JSON | una riga attiva |
| `trainstats_station_dim` | `cod_stazione`, `nome`, `lat`, `lon` | da `stations_dim.csv` + `station_names.csv` |
| `trainstats_kpi_month` | grain: anno, mese, categoria | da `kpi_dettaglio_categoria` |
| `trainstats_hist_month` | grain: anno, mese, categoria, bucket | da `hist_dettaglio_categoria` |
| `trainstats_station_month` | grain: anno, mese, categoria, `cod_stazione` | da `stazioni_mese_categoria_nodo` |
| `trainstats_od_month` | grain: anno, mese, categoria, origine, destinazione | da `od_dettaglio_categoria` |

Ogni riga porta:

- `periodo` (intervallo `YYYY-MM` o data di build),
- `provenance` (URL TrainStats + hash file sorgente + commit pipeline),
- metriche numeriche come colonne tipizzate (no stringhe nel reading model pubblico).

## ETL suggerito

1. Job giornaliero (GitHub Action o script in `scripts/etl/`) che scarica `manifest.json` e confronta `built_at_utc`.
2. Import incrementale degli shard annuali toccati (stesso criterio della dashboard upstream).
3. Validazione fail-closed: header attesi, categorie note, riconciliazione somme KPI vs istogramma.
4. Caricamento su Supabase con `COPY` o `upsert` su chiavi naturali `(mese, categoria, …)`.
5. Query di verifica post-caricamento (conteggi righe, `max(mese)`, confronto KPI campione con CSV).

## API DVNS

Sostituire l’implementazione in `src/lib/trainstats/aggregate-bundle.ts` con:

- lettura SQL parametrizzata (`year`, `categoria`, `month_from`, `month_to`),
- stessa forma JSON restituita da `/api/mappe/ritardi-treni/bundle`,
- cache ISR invariata (`s-maxage=3600`).

## MCP (fase opzionale)

Aggiungere una voce in `src/lib/site-data/sources.ts` o dataset MCP dedicato solo dopo che Supabase è
source of truth e i numeri coincidono con la pagina (`query_dataset` vs UI).

## Checklist per chi prosegue (Claude)

- [ ] Credenziali Supabase dvns e migrazione SQL in `supabase/migrations/`
- [ ] Script ETL con receipt e hash nel registro artifact
- [ ] Test unitari su aggregazioni (soglia 30 corse, floor ritardo medio)
- [ ] Caricamento verificato con `execute_sql` (righe, periodo, provenance)
- [ ] Aggiornare questo documento con nomi tabella finali e URL di prova