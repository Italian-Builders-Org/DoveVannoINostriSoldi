# Inventario degli snapshot pubblicati

Inventario operativo richiesto da [#189](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/189).
Non è la cadenza dichiarata dalla fonte: quella resta in
[FRESHNESS_AND_REFRESH.md](FRESHNESS_AND_REFRESH.md).
Qui si vede, per ogni artefatto committato: periodo nello snapshot,
URL ufficiale, controlli, workflow, modo di aggiornamento e rollback.

Questo file è generato da `scripts/ci/source-snapshot-inventory.py`.
Dopo una modifica al registro o a un workflow di refresh:

```bash
python3 scripts/ci/source-snapshot-inventory.py --write
```

## Criterio di completamento

Un aggiornamento nuovo deve essere rilevato, rigenerato, validato e
proposto in PR senza modifiche manuali. Un errore della fonte deve
fallire in modo visibile, senza pubblicare dati parziali. Nessun
workflow scrive su `main`.

## Riepilogo

- Artefatti nel registro: 195
- PR automatica: 11 (data bot, branch `automation/data/*`, PR)
- solo rilevamento: 3 (controlla l'upstream, non pubblica)
- invalidazione cache: 3 (invalida tag, non tocca gli snapshot)
- manuale: 178 (PR umana dopo revisione)

## Rollback per modo

- **PR automatica.** Chiudere o revertire la PR del data bot. `main` resta sull'ultimo snapshot valido. Nessun push diretto su `main`.
- **solo rilevamento.** Il job fallisce e non riscrive i file. Resta pubblicato lo snapshot già committato.
- **invalidazione cache.** Non pubblica snapshot. Se il job fallisce la cache resta quella precedente fino al prossimo tentativo.
- **manuale.** PR umana dopo revisione di hash, schema e periodo. Rollback: revert del merge.

Responsabile operativo dei refresh automatici: GitHub App data bot
(`DATA_BOT_APP_CLIENT_ID` nell'environment `source-operations`).
La revisione e il merge restano umani.

## Artefatti

| Artefatto | Periodo nello snapshot | Osservazione | URL ufficiale | Controllo DVNS | Workflow | Modo | Validazione |
|---|---|---|---|---|---|---|---|
| `siope-chunk-index` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `node scripts/ci/siope-chunk-index.mjs` |
| `medical-device-spending-index` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/medical_device_spending_index.py --check` |
| `source-health-snapshots` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `node --experimental-strip-types scripts/ci/source-health-snapshots.mjs` |
| `anac-procurement-peers` | 2025 | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/anac_procurement_peers.py --check` |
| `anac-procurement-cpv` | 2025 | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/anac_procurement_cpv.py --check` |
| `pnrr-projects-index` | 2026-06-13 | non dichiarato | https://www.italiadomani.gov.it/content/sogei-ng/it/it/catalogo-open-data/Progetti_del_PNRR.html | nessuno | nessuno | manuale | `python3 scripts/etl/pnrr_projects.py --check` |
| `pnrr-project-payments` | 2026-06-13 | non dichiarato | https://www.italiadomani.gov.it/content/sogei-ng/it/it/catalogo-open-data/pagamenti-dei-progetti-del-pnrr.html | nessuno | nessuno | manuale | `python3 scripts/etl/pnrr_payments.py --check` |
| `pnrr-sintesi` | 2026-06-13 | non dichiarato | https://www.italiadomani.gov.it/content/sogei-ng/it/it/catalogo-open-data/pagamenti-dei-progetti-del-pnrr.html | nessuno | nessuno | manuale | `python3 scripts/etl/pnrr_sintesi.py --check` |
| `anac-awardees-coverage` | 2026-01-23 | 2026-08-30T18:30:00Z | https://dati.anticorruzione.it/opendata/dataset/aggiudicatari | nessuno | nessuno | manuale | `python3 scripts/etl/anac_awardees_coverage.py --check` |
| `anac-operator-awards-index` | non dichiarato nello snapshot | 2026-09-08T10:30:00Z | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/anac_operator_awards_index.py --check` |
| `anac-operator-browse` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `node --experimental-strip-types scripts/etl/anac-operator-browse.mjs --check` |
| `anac-operator-history` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `node --experimental-strip-types scripts/etl/anac-operator-history-check.mjs` |
| `anac-cig-2007-2025` | non dichiarato nello snapshot | 2026-09-08T12:00:00Z | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/anac_operator_cig_enrich.py --check` |
| `anac-entity-procurement-coverage` | 2026-11-03T14:08:05Z | 2026-08-30T21:30:00Z | https://dati.anticorruzione.it/opendata/dataset/stazioni-appaltanti | nessuno | nessuno | manuale | `python3 scripts/etl/anac_entity_procurement_coverage.py --check` |
| `anac-entity-procurement-page` | non dichiarato nello snapshot | 2026-08-31T14:49:08Z | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/anac_entity_procurement_page.py --check` |
| `anac-entity-operator-refs` | non dichiarato nello snapshot | 2026-12-02T22:00:00Z | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/anac_entity_operator_refs.py --check` |
| `consulenti-pubblici` | 2026 | 2026-12-29T16:30:05Z | https://consulentipubblici.dfp.gov.it/progetto | `37 */6 * * *` | `.github/workflows/consulenti-refresh.yml` | PR automatica | `bash scripts/etl/consulenti_pubblici_check.sh` |
| `cpt-regional-fiscal` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | suite ETL |
| `indire-pnrr-assignments` | aggiornamento aprile 2026 | 2026-08-23 | non dichiarato nel registro | nessuno | nessuno | manuale | `python scripts/etl/indire_pnrr_assignments.py --validate-committed` |
| `inps-civil-invalidity` | non dichiarato nello snapshot | 2026-08-20T22:30:00+02:00 | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `inps-pensions-osservatorio` | non dichiarato nello snapshot | 2026-09-01T12:00:00+02:00 | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `inps-casellario-sistema` | 2023-2024 | 2026-10-09T21:15:00+02:00 | https://servizi2.inps.it/servizi/osservatoristatistici/4 | nessuno | nessuno | manuale | `python3 scripts/etl/inps_casellario_sistema_snapshot.py --check` |
| `integrated-catalog` | non dichiarato nello snapshot | 2026-09-07T21:45:00Z | non dichiarato nel registro | solo workflow_dispatch | `.github/workflows/source-refresh.yml` | invalidazione cache | suite ETL |
| `integrated-rows` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | solo workflow_dispatch | `.github/workflows/source-refresh.yml` | invalidazione cache | suite ETL |
| `mim-school-services-municipal` | non dichiarato nello snapshot | non dichiarato | https://dati.istruzione.it/opendata/opendata/catalogo/elements1/leaf?area=Scuole&datasetId=DS0400SCUANAGRAFESTAT | nessuno | nessuno | manuale | `node scripts/etl/mim_school_services_municipal_index.mjs` |
| `municipality-profile-snapshot` | non dichiarato nello snapshot | non dichiarato | https://dati.istruzione.it/opendata/opendata/catalogo/elements1/leaf?area=Scuole&datasetId=DS0400SCUANAGRAFESTAT | nessuno | nessuno | manuale | `node --experimental-strip-types scripts/ci/municipality-profile-snapshot.mjs` |
| `municipality-chunk-bounds` | non dichiarato nello snapshot | non dichiarato | https://dati.istruzione.it/opendata/opendata/catalogo/elements1/leaf?area=Scuole&datasetId=DS0400SCUANAGRAFESTAT | nessuno | nessuno | manuale | `node --experimental-strip-types scripts/ci/municipality-chunk-bounds.mjs` |
| `rgs-conto-annuale-occupazione-ente-index` | 2024 | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `node scripts/etl/rgs_conto_annuale_occupazione_ente_index.mjs` |
| `istat-municipality-geography` | 31/12/2022 | 2026-08-25T00:00:00Z | non dichiarato nel registro | nessuno | nessuno | manuale | `python scripts/etl/istat_municipality_geography.py --validate-committed` |
| `istat-sardegna-codici-2026` | 2025-08-04 | 2026-11-25 | https://www.istat.it/classificazione/codici-dei-comuni-delle-province-e-delle-regioni/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_sardegna_codici_2026.py --check` |
| `istat-population-grid-2021` | non dichiarato nello snapshot | 2026-09-26T07:15:00.000Z | https://www.istat.it/notizia/statistiche-sulla-popolazione-per-griglia-regolare/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_population_grid_2021.py --check` |
| `istat-regions-2024` | 2024 | 2026-08-22T00:00:00Z | non dichiarato nel registro | nessuno | nessuno | manuale | `python scripts/etl/istat_regions_account.py --validate-committed` |
| `mef-irpef-2024` | 2024 | non dichiarato | https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?tree=2025 | `17 6 * * 1` | `.github/workflows/mef-irpef-refresh.yml` | solo rilevamento | `python scripts/etl/mef_irpef_municipal_snapshot.py --check` |
| `mef-swiss-border-municipalities-2024` | non dichiarato nello snapshot | 2026-12-12 | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/mef_swiss_border_municipalities.py --check` |
| `mef-participations` | 2023-12-31 | 2026-08-20T10:12:54.480623Z | https://www.de.mef.gov.it/it/attivita_istituzionali/partecipazioni_pubbliche/open_data_partecipazioni/index.html | `23 5 * * *` | `.github/workflows/mef-participations-refresh.yml` | PR automatica | `python scripts/etl/mef_participations_snapshot.py --check` |
| `openbdap-budget-law` | 2017-2026 | 2026-08-28T23:26:32.000Z | https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/action/package_search?q=LBF_SPE_CRU_AMPMA_001&rows=20 | `43 6 5 * *` | `.github/workflows/budget-law-refresh.yml` | PR automatica | `node --experimental-strip-types --import ./tests/helpers/register-ts-alias.mjs scripts/etl/bdap_budget_law_snapshot.mjs --check` |
| `rgs-bilancio-in-breve` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_rgs_bilancio_in_breve_receipt` |
| `camera-emendamenti-bilancio-2027` | non dichiarato nello snapshot | non dichiarato | https://www.camera.it/leg19/126?leg=19&idDocumento=3174-bis | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_camera_emendamenti_bilancio_2027_receipt` |
| `pa-licenze-software` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_pa_licenze_software_receipt` |
| `dvns-index` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_dvns_index_receipt` |
| `exit-tax` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_exit_tax_receipt` |
| `tax-credit-natale` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_tax_credit_natale_receipt` |
| `superbonus` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_superbonus_receipt` |
| `partecipate-1072` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_partecipate_1072_sito` |
| `comuni-dissesto` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_comuni_dissesto_receipt` |
| `patrimoniale` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_patrimoniale_receipt` |
| `costo-magistratura` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_costo_magistratura_receipt` |
| `rapporti-mobilita` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_rapporti_mobilita_receipt` |
| `openbdap-defence-budget-macroaggregates` | non dichiarato nello snapshot | 2026-09-22T10:30:00.000Z | https://bdap-opendata.rgs.mef.gov.it/content/legge-di-bilancio-pubblicata-serie-storica-spese-amministrazione-missione-programma-1?metadati=showall | nessuno | nessuno | manuale | `node --experimental-strip-types --import ./tests/helpers/register-ts-alias.mjs scripts/etl/openbdap_defence_budget_macroaggregates.mjs --check` |
| `opencivitas-2022` | 2022 | 2026-08-20T12:35:16Z | https://www.opencivitas.it/portale/open-data | `23 4 * * *` | `.github/workflows/opencivitas-refresh.yml` | PR automatica | `python scripts/etl/opencivitas_snapshot.py --check` |
| `opencivitas-2015` | 2015 | 2026-09-17T10:10:34Z | https://www.opencivitas.it/it/dataset/2015-comuni-servizi-totali-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2015_snapshot.py --check` |
| `opencivitas-2016` | 2016 | 2026-09-17T13:57:07Z | https://www.opencivitas.it/it/dataset/2016-comuni-servizi-totali-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2016_snapshot.py --check` |
| `opencivitas-2017` | 2017 | 2026-09-12T17:26:20Z | https://www.opencivitas.it/it/dataset/2017-comuni-servizi-totali-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2017_snapshot.py --check` |
| `opencivitas-2018` | 2018 | 2026-09-08T05:10:58Z | https://www.opencivitas.it/it/dataset/2018-comuni-servizi-totali-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2018_snapshot.py --check` |
| `opencivitas-2022-rifiuti` | 2022 | 2026-09-19T07:06:33Z | https://www.opencivitas.it/it/dataset/2022-comuni-rifiuti-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2022_rifiuti_snapshot.py --check` |
| `opencivitas-2021-rifiuti` | 2021 | 2026-09-22T13:43:26Z | https://www.opencivitas.it/it/dataset/2021-comuni-rifiuti-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2021_rifiuti_snapshot.py --check` |
| `opencivitas-2022-viabilita` | 2022 | 2026-09-21T15:02:57Z | https://www.opencivitas.it/it/dataset/2022-comuni-viabilit%C3%A0-e-territorio-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2022_viabilita_snapshot.py --check` |
| `opencivitas-2021-viabilita` | 2021 | 2026-09-22T13:58:04Z | https://www.opencivitas.it/it/dataset/2021-comuni-viabilit%C3%A0-e-territorio-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2021_viabilita_snapshot.py --check` |
| `opencivitas-2022-sociale-asili` | 2022 | 2026-09-22T11:30:22Z | https://www.opencivitas.it/it/dataset/2022-comuni-sociale-e-asili-nido-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2022_sociale_asili_snapshot.py --check` |
| `opencivitas-2021-amministrazione` | 2021 | 2026-09-22T14:29:33Z | https://www.opencivitas.it/it/dataset/2021-comuni-amministrazione-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2021_amministrazione_snapshot.py --check` |
| `opencivitas-2022-amministrazione` | 2022 | 2026-09-22T12:56:21Z | https://www.opencivitas.it/it/dataset/2022-comuni-amministrazione-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2022_amministrazione_snapshot.py --check` |
| `opencivitas-2021-istruzione` | 2021 | 2026-09-22T17:49:25Z | https://www.opencivitas.it/it/dataset/2021-comuni-istruzione-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2021_istruzione_snapshot.py --check` |
| `opencivitas-2019` | 2019 | 2026-09-08T02:30:38Z | https://www.opencivitas.it/it/dataset/2019-comuni-servizi-totali-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2019_snapshot.py --check` |
| `opencivitas-2021` | 2021 | 2026-09-05T07:41:53Z | non dichiarato nel registro | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2021_snapshot.py --check` |
| `opencoesione` | 2026-04-30 | 2026-08-20T08:51:13+00:00 | https://opencoesione.gov.it/it/api/aggregati/ | `17 */6 * * *` | `.github/workflows/opencoesione-refresh.yml` | PR automatica | `python scripts/etl/opencoesione_snapshot.py --check` |
| `parliament` | non dichiarato nello snapshot | 2026-09-26T19:15:00.000Z | non dichiarato nel registro | `37 */6 * * *` | `.github/workflows/parliament-sources.yml` | solo rilevamento | `python scripts/etl/parliament_sources.py --check` |
| `palazzo-chigi` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `sanita` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `sanita-servizi` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `pnrr-childcare` | 2026-06-13 | 2026-08-21T12:15:00Z | https://www.italiadomani.gov.it/content/sogei-ng/it/it/catalogo-open-data.html | `37 5 * * 1` | `.github/workflows/pnrr-childcare-refresh.yml` | solo rilevamento | `python scripts/etl/pnrr_childcare_snapshot.py --check` |
| `masaf-logistica-mercati` | 2022-2026 | non dichiarato | https://www.masaf.gov.it/flex/cm/pages/ServeBLOB.php/L/IT/IDPagina/19279 | nessuno | nessuno | manuale | `python3 scripts/etl/masaf_logistica_mercati_snapshot.py --check` |
| `mop-comparable-browse` | 2026-09-04 | 2026-09-09T10:35:39Z | https://bdap-opendata.rgs.mef.gov.it/content/progetti-opere-pubbliche-mop-totale | nessuno | nessuno | manuale | `python3 scripts/etl/mop_comparable_browse.py --check` |
| `government-scorecard` | 2024 | 2026-08-29T23:11:43Z | https://economy-finance.ec.europa.eu/economic-research-and-databases/economic-databases/ameco-database/download-annual-data-set-macro-economic-database-ameco_en | `37 7 * * 2` | `.github/workflows/government-scorecard-refresh.yml` | PR automatica | `python3 scripts/ci/check-government-scorecard-artifacts.py` |
| `public-debt` | 2026-10-31 | 2026-12-19T12:28:29Z | https://www.bancaditalia.it/pubblicazioni/finanza-pubblica/index.html | `17 6 * * *` | `.github/workflows/public-debt-refresh.yml` | PR automatica | `python scripts/etl/public_debt_snapshot.py --check` |
| `rgs-consulting-payments` | non dichiarato nello snapshot | 2026-08-22T00:00:00Z | non dichiarato nel registro | nessuno | nessuno | manuale | suite ETL |
| `rgs-state-payments-2025` | 2025 | 2026-08-22T00:00:00.000Z | non dichiarato nel registro | nessuno | nessuno | manuale | `node scripts/etl/rgs_state_payments_annual.mjs --check` |
| `rgs-ministries-2025` | 2025 | 2026-08-22T00:00:00Z | non dichiarato nel registro | nessuno | nessuno | manuale | `python scripts/etl/rgs_ministries_account.py --validate-committed` |
| `rgs-state-budget-territorial-2023` | 2023 | 2026-08-22T00:00:00Z | https://bdap-opendata.rgs.mef.gov.it/content/2023-distribuzione-territoriale-della-spesa-del-bilancio-dello-stato-spesa-statale?metadati=showall | nessuno | nessuno | manuale | suite ETL |
| `siope-nonmunicipal` | 2024-2026 | 2026-09-07T00:11:56+00:00 | https://www.siope.it/documenti/siope2/open/last | `17 5 8 * *` | `.github/workflows/siope-nonmunicipal-refresh.yml` | PR automatica | `python3 scripts/etl/siope_nonmunicipal.py --check` |
| `siope-municipal` | 2026 | 2026-12-19T13:48:45+00:00 | https://www.siope.it/documenti/siope2/open/last | `29 4 * * *` | `.github/workflows/siope-refresh.yml` | PR automatica | `python scripts/etl/siope_receipts_check.py --include-expenditure` |
| `ssn-cce-2024` | 2024 | 2026-08-22T00:00:00Z | https://bdap-opendata.rgs.mef.gov.it/content/2024-modello-di-rilevazione-del-conto-economico-degli-enti-del-ssn | nessuno | nessuno | manuale | `python scripts/etl/ssn_cce_snapshot.py --check` |
| `ssn-cce-national-history` | non dichiarato nello snapshot | 2026-08-28T12:31:43.000Z | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `vive-roma-restoration` | non dichiarato nello snapshot | 2026-08-22 | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `company-atlas` | 2026-10-22 | 2026-10-22T00:00:00.000Z | https://opendata.marche.camcom.it/data/Stock-Imprese-Attive-Italia.json | `41 5 * * *` | `.github/workflows/company-atlas-refresh.yml` | PR automatica | `node scripts/etl/company_atlas_snapshot.mjs --check` |
| `istat-pensions-2012-2022` | 2012-2022 | non dichiarato | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_pensions_snapshot.py --check` |
| `consip-ordini-2024-2026` | 2024-2026 | non dichiarato | https://dati.consip.it/ | nessuno | nessuno | manuale | `python3 scripts/etl/consip_ordini_snapshot.py --check` |
| `eurostat-hicp-annuale` | 1996-2025 | 2026-11-03 | https://ec.europa.eu/eurostat/databrowser/view/prc_hicp_ainr/default/table?lang=en | nessuno | nessuno | manuale | `python3 scripts/etl/eurostat_hicp_annual_snapshot.py --check` |
| `istat-foi-annuale` | 1996-2025 | 2026-11-03 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_foi_annual_snapshot.py --check` |
| `istat-retribuzioni-contrattuali` | 2005-2025 | 2026-11-03 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_retribuzioni_contrattuali_snapshot.py --check` |
| `rgs-retribuzioni-medie` | 2007-2024 | 2026-11-04 | https://contoannuale.rgs.mef.gov.it/web/sicosito/download | nessuno | nessuno | manuale | `python3 scripts/etl/rgs_retribuzioni_medie_snapshot.py --check` |
| `eurostat-hicp-2022-2026` | 2022-01/2026-11 (totale Italia); 2026-11 (confronto e divisioni); pesi 2025-2026 | 2026-12-19 | https://ec.europa.eu/eurostat/databrowser/view/prc_hicp_minr/default/table?lang=en | nessuno | nessuno | manuale | `python3 scripts/etl/eurostat_hicp_snapshot.py --check` |
| `oecd-taxing-wages-2000-2025` | 2000-2025 (Italia AW100/AW67); 2015-2025 (confronto peer AW100) | 2026-09-11 | https://www.oecd.org/en/publications/taxing-wages-2025_b3a95829-en.html | nessuno | nessuno | manuale | `python3 scripts/etl/oecd_taxing_wages_snapshot.py --check` |
| `eurostat-gdp-2015-2026` | trimestrale Italia 2015-Q1/2026-Q2; annuale Italia 2015/2025; peer 2019-Q1/2026-Q2 | 2026-09-12 | https://ec.europa.eu/eurostat/databrowser/view/namq_10_gdp/default/table?lang=en | nessuno | nessuno | manuale | `python3 scripts/etl/eurostat_gdp_snapshot.py --check` |
| `eurostat-cofog-2014-2024` | 2014-2024 | 2026-09-11 | https://ec.europa.eu/eurostat/databrowser/view/gov_10a_exp/default/table?lang=en | nessuno | nessuno | manuale | `python3 scripts/etl/eurostat_cofog_snapshot.py --check` |
| `eurostat-gov-main-1995-2025` | 1995-2025 | 2026-12-19 | https://ec.europa.eu/eurostat/databrowser/view/gov_10a_main/default/table?lang=en | nessuno | nessuno | manuale | `python3 scripts/etl/eurostat_gov_main_snapshot.py --check` |
| `istat-cofog-1995-2023` | 1995-2023 | 2026-09-04 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_cofog_snapshot.py --check` |
| `istat-poverta-assoluta-2014-2024` | 2014-2024 | 2026-09-05 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_poverta_snapshot.py --family assoluta --check` |
| `istat-poverta-relativa-2014-2024` | 2014-2024 | 2026-09-05 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_poverta_snapshot.py --family relativa --check` |
| `istat-bes-economico-2004-2024` | 2004-2024 | 2026-09-06 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_snapshot.py --check` |
| `istat-bes-salute-2004-2024` | 2004-2024 | 2026-09-08 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_salute.py --check` |
| `istat-bes-istruzione-2004-2024` | 2004-2024 | 2026-09-08 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_istruzione.py --check` |
| `istat-bes-lavoro-2008-2024` | 2008-2024 | 2026-09-12 | https://www.istat.it/notizia/bes-dei-territori-edizione-2025/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_lavoro.py --check` |
| `istat-bes-relazioni-2011-2024` | 2011-2024 | 2026-09-13 | https://www.istat.it/notizia/bes-dei-territori-edizione-2025/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_relazioni.py --check` |
| `istat-bes-politica-2004-2024` | 2004-2024 | 2026-09-16 | https://www.istat.it/notizia/bes-dei-territori-edizione-2025/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_politica.py --check` |
| `istat-bes-sicurezza-2004-2023` | 2004-2023 | 2026-09-16 | https://www.istat.it/notizia/bes-dei-territori-edizione-2025/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_sicurezza.py --check` |
| `istat-bes-paesaggio-2004-2023` | 2004-2023 | 2026-09-16 | https://www.istat.it/notizia/bes-dei-territori-edizione-2025/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_paesaggio.py --check` |
| `istat-bes-servizi-2004-2024` | 2004-2024 | 2026-09-16 | https://www.istat.it/notizia/bes-dei-territori-edizione-2025/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_servizi.py --check` |
| `istat-bes-ambiente-2004-2023` | 2004-2023 | 2026-09-16 | https://www.istat.it/notizia/bes-dei-territori-edizione-2025/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_ambiente.py --check` |
| `istat-bes-innovazione-2004-2023` | 2004-2023 | 2026-09-17 | https://www.istat.it/notizia/bes-dei-territori-edizione-2025/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_bes_innovazione.py --check` |
| `istat-poverta-soglia-assoluta-2005-2024` | 2005-2024 | 2026-09-17 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_poverta_soglia_assoluta.py --check` |
| `istat-poverta-soglia-relativa-2014-2024` | 2014-2024 | 2026-09-21 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_poverta_soglia_relativa.py --check` |
| `istat-poverta-regioni-2014-2024` | 2014-2024 | 2026-09-23 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python scripts/etl/istat_poverta_regioni.py --check` |
| `eurostat-arope-2015-2025` | 2015-2025 | 2026-09-21 | https://ec.europa.eu/eurostat/databrowser/view/ilc_peps01n/default/table?lang=en | nessuno | nessuno | manuale | `python3 scripts/etl/eurostat_arope.py --check` |
| `istat-epea-2016-2022` | 2016-2022 | 2026-09-04 | https://esploradati.istat.it/databrowser/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_epea_snapshot.py --check` |
| `inps-naspi-2018-2022` | 2018-2022 | 2026-09-04 | https://opendata.inps.it/opendata | nessuno | nessuno | manuale | `python3 scripts/etl/inps_naspi_snapshot.py --check` |
| `rna-aiuti-stato` | 2016-12-2026-12 | 2026-12-26 | https://www.incentivitalia.gov.it/open-data/aiuti | nessuno | nessuno | manuale | `python3 scripts/etl/rna_aiuti_stato_snapshot.py --check` |
| `inps-assegno-unico-2022-2024` | 2022-2024 | 2026-09-14 | https://opendata.inps.it/opendata | nessuno | nessuno | manuale | `python3 scripts/etl/inps_assegno_unico_snapshot.py --check` |
| `inps-integrazioni-salariali-2023` | 2023-2023 | 2026-09-15 | https://opendata.inps.it/opendata | nessuno | nessuno | manuale | `python3 scripts/etl/inps_integrazioni_salariali_snapshot.py --check` |
| `inps-cig-fondi-solidarieta-2023-2024` | 2023-2024 | 2026-09-15 | https://opendata.inps.it/opendata | nessuno | nessuno | manuale | `python3 scripts/etl/inps_cig_fondi_solidarieta_snapshot.py --check` |
| `inl-vigilanza-2025` | 2025-2025 | 2026-09-15 | https://www.ispettorato.gov.it/ | nessuno | nessuno | manuale | `python3 scripts/etl/inl_vigilanza_snapshot.py --check` |
| `mef-irpef-dettaglio-2017-2025` | 2016-2024 (anni di imposta) | 2026-09-05 | https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?opendata=yes | nessuno | nessuno | manuale | `python3 scripts/etl/mef_irpef_dettaglio_snapshot.py --check` |
| `istat-enterprise-turnover` | 2024 | 2026-08-26T00:00:00+02:00 | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/istat_enterprise_turnover.py --check` |
| `education-atlas` | 2022/23-2024/25 | 2026-08-27T00:00:00+02:00 | https://dati.istruzione.it/opendata/opendata/catalogo/elements1/?area=Studenti | `17 6 * * 1` | `.github/workflows/education-atlas-refresh.yml` | PR automatica | `python3 scripts/etl/education_atlas_snapshot.py --check` |
| `source-ledger-proofs` | non dichiarato nello snapshot | 2026-09-07T21:45:00Z | non dichiarato nel registro | solo workflow_dispatch | `.github/workflows/source-refresh.yml` | invalidazione cache | suite ETL |
| `investigative-explorer-incarichi` | non dichiarato nello snapshot | 2026-08-26T21:45:23Z | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/investigative_explorer_build.py --check --output src/data/generated/investigative-explorer-incarichi.json` |
| `mef-iva-2024-2025` | 2023-2024 (anni di imposta) | 2026-09-11 | https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?tree=2025 | nessuno | nessuno | manuale | `python3 scripts/etl/mef_iva_snapshot.py --check` |
| `eu-vat-gap-italy` | 2019-2024 | 2026-09-13 | https://taxation-customs.ec.europa.eu/taxation/vat/fight-against-vat-fraud/vat-gap_en | nessuno | nessuno | manuale | `python3 scripts/etl/eu_vat_gap_italy_snapshot.py --check` |
| `istat-permessi-costruire-2015-2025` | 2015-2025 | 2026-09-22 | https://www.istat.it/tavole-di-dati/statistiche-sui-permessi-di-costruire-anno-2025/ | nessuno | nessuno | manuale | `python3 scripts/etl/istat_permessi_costruire_snapshot.py --check` |
| `mef-tax-gap-nazionale` | 2018-2022 | 2026-09-13 | https://www.mef.gov.it/documenti-pubblicazioni/rapporti-relazioni/ | nessuno | nessuno | manuale | `python3 scripts/etl/mef_tax_gap_nazionale_snapshot.py --check` |
| `eurostat-taxag-2014-2025` | 2014-2025 | 2026-09-14 | https://ec.europa.eu/eurostat/databrowser/view/gov_10a_taxag/default/table?lang=en | nessuno | nessuno | manuale | `python3 scripts/etl/eurostat_taxag_snapshot.py --check` |
| `eurostat-sha-health-2014-2025` | 2014-2025 | 2026-09-14 | https://ec.europa.eu/eurostat/databrowser/view/hlth_sha11_hf/default/table?lang=en | nessuno | nessuno | manuale | `python3 scripts/etl/eurostat_sha_health_snapshot.py --check` |
| `aifa-spesa-consumi-2022-2025` | 2022-2025 | 2026-09-16 | https://www.aifa.gov.it/spesa-e-consumo-relativi-al-flusso-della-farmaceutica-convenzionata-e-degli-acquisti-diretti | nessuno | nessuno | manuale | `python3 scripts/etl/aifa_spesa_consumi_snapshot.py --check` |
| `politici-camera-xix` | non dichiarato nello snapshot | 2026-09-17T19:07:04+00:00 | https://dati.camera.it/ | nessuno | nessuno | manuale | `python3 scripts/etl/politici_camera_xix_snapshot.py --check` |
| `politici-senato-xix` | non dichiarato nello snapshot | 2026-09-17T19:07:38+00:00 | https://dati.senato.it/DatiSenato/browse/composizione?legislatura=19&testo_generico=11 | nessuno | nessuno | manuale | `python3 scripts/etl/politici_senato_xix_snapshot.py --check` |
| `parlamento-mandati-xix` | non dichiarato nello snapshot | 2026-09-23T09:27:59+00:00 | https://dati.camera.it/ | nessuno | nessuno | manuale | `python3 scripts/etl/parlamento_mandati_xix_snapshot.py --check` |
| `governo-meloni` | non dichiarato nello snapshot | 2026-09-17T19:20:03+00:00 | https://dati.camera.it/ | nessuno | nessuno | manuale | `python3 scripts/etl/governo_meloni_snapshot.py --check` |
| `presidente-repubblica` | non dichiarato nello snapshot | 2026-09-17T19:09:42+00:00 | https://www.quirinale.it/pagine/il-presidente | nessuno | nessuno | manuale | `python3 scripts/etl/presidente_repubblica_snapshot.py --check` |
| `politici-eurodeputati-it` | non dichiarato nello snapshot | 2026-09-20T16:10:00+00:00 | https://www.europarl.europa.eu/meps/it/home | nessuno | nessuno | manuale | `python3 scripts/etl/politici_eurodeputati_it_snapshot.py --check` |
| `ritratti-liberi` | non dichiarato nello snapshot | 2026-09-17T20:12:24+00:00 | https://commons.wikimedia.org/ | nessuno | nessuno | manuale | `python3 scripts/etl/ritratti_liberi_snapshot.py --check` |
| `camera-partecipazione-voto` | non dichiarato nello snapshot | 2026-09-18T07:54:37Z | https://www.camera.it/deputati/statistiche_voto | nessuno | nessuno | manuale | `python3 scripts/etl/camera_partecipazione_voto_snapshot.py --check` |
| `camera-atti-voti-xix` | non dichiarato nello snapshot | 2026-09-22T15:11:42+00:00 | https://dati.camera.it/ | nessuno | nessuno | manuale | `python3 scripts/etl/camera_atti_voti_xix_snapshot.py --check` |
| `senato-atti-voti-xix` | non dichiarato nello snapshot | 2026-09-23T08:38:08+00:00 | https://dati.senato.it/ | nessuno | nessuno | manuale | `python3 scripts/etl/senato_atti_voti_xix_snapshot.py --check` |
| `camera-trattamento-economico` | 2005-2026 | 2026-11-02T21:58:08Z | https://www.camera.it/deputati/trattamento-economico | nessuno | nessuno | manuale | `python3 scripts/etl/camera_trattamento_economico_snapshot.py --check` |
| `parlamento-giudiziario-xix` | XIX legislatura, dal 2022-10-13 | non dichiarato | https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/555 | nessuno | nessuno | manuale | `python3 scripts/etl/parlamento_giudiziario_xix_snapshot.py --check` |
| `documenti-declassificati` | Pilota 1970-2024: Commissioni Moro e Terrorismo e stragi, atti Camera XVII, fondi Senato declassificati e guide ACS/archivi | non dichiarato | https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/799 | nessuno | nessuno | manuale | `python3 scripts/etl/documenti_declassificati_snapshot.py --check` |
| `opencivitas-2022-polizia` | 2022 | 2026-09-22T13:19:50Z | https://www.opencivitas.it/it/dataset/2022-comuni-polizia-locale-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2022_polizia_snapshot.py --check` |
| `opencivitas-2022-istruzione` | 2022 | 2026-09-22T13:37:40Z | https://www.opencivitas.it/it/dataset/2022-comuni-istruzione-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2022_istruzione_snapshot.py --check` |
| `opencivitas-2021-sociale-asili` | 2021 | 2026-09-22T14:24:12Z | https://www.opencivitas.it/it/dataset/2021-comuni-sociale-e-asili-nido-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2021_sociale_asili_snapshot.py --check` |
| `opencivitas-2021-polizia` | 2021 | 2026-09-22T17:49:27Z | https://www.opencivitas.it/it/dataset/2021-comuni-polizia-locale-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2021_polizia_snapshot.py --check` |
| `opencivitas-2019-istruzione` | 2019 | 2026-09-30T06:25:31Z | https://www.opencivitas.it/it/dataset/2019-comuni-istruzione-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2019_istruzione_snapshot.py --check` |
| `opencivitas-2019-polizia` | 2019 | 2026-09-30T06:25:32Z | https://www.opencivitas.it/it/dataset/2019-comuni-polizia-locale-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2019_polizia_snapshot.py --check` |
| `opencivitas-2019-viabilita` | 2019 | 2026-09-30T06:25:33Z | https://www.opencivitas.it/it/dataset/2019-comuni-viabilita-e-territorio-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2019_viabilita_snapshot.py --check` |
| `opencivitas-2019-rifiuti` | 2019 | 2026-09-30T06:25:34Z | https://www.opencivitas.it/it/dataset/2019-comuni-rifiuti-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2019_rifiuti_snapshot.py --check` |
| `opencivitas-2019-sociale-asili` | 2019 | 2026-09-30T06:25:35Z | https://www.opencivitas.it/it/dataset/2019-comuni-sociale-e-asili-nido-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2019_sociale_asili_snapshot.py --check` |
| `opencivitas-2019-amministrazione` | 2019 | 2026-09-30T06:25:36Z | https://www.opencivitas.it/it/dataset/2019-comuni-amministrazione-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2019_amministrazione_snapshot.py --check` |
| `opencivitas-2018-istruzione` | 2018 | 2026-09-30T07:24:59Z | https://www.opencivitas.it/it/dataset/2018-comuni-istruzione-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2018_istruzione_snapshot.py --check` |
| `opencivitas-2018-polizia` | 2018 | 2026-09-30T07:25:00Z | https://www.opencivitas.it/it/dataset/2018-comuni-polizia-locale-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2018_polizia_snapshot.py --check` |
| `opencivitas-2018-viabilita` | 2018 | 2026-09-30T07:25:02Z | https://www.opencivitas.it/it/dataset/2018-comuni-viabilita-e-territorio-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2018_viabilita_snapshot.py --check` |
| `opencivitas-2018-rifiuti` | 2018 | 2026-09-30T07:25:04Z | https://www.opencivitas.it/it/dataset/2018-comuni-rifiuti-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2018_rifiuti_snapshot.py --check` |
| `opencivitas-2018-sociale-asili` | 2018 | 2026-09-30T07:25:06Z | https://www.opencivitas.it/it/dataset/2018-comuni-sociale-e-asili-nido-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2018_sociale_asili_snapshot.py --check` |
| `opencivitas-2018-amministrazione` | 2018 | 2026-09-30T07:25:08Z | https://www.opencivitas.it/it/dataset/2018-comuni-amministrazione-indicatori-e-determinanti | nessuno | nessuno | manuale | `python scripts/etl/opencivitas_2018_amministrazione_snapshot.py --check` |
| `mantova-offices` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `arera-bilanci-source` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/arera_bilanci.py --check` |
| `ade-cinque-per-mille-source` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/ade_cinque_per_mille.py --check` |
| `ade-immobili-italia-2026` | 2023 | non dichiarato | https://www.agenziaentrate.gov.it/portale/gli-immobili-in-italia-2026 | nessuno | nessuno | manuale | `python3 scripts/etl/ade_immobili_italia_2026.py --check` |
| `comuni-map` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/comuni-map.test.mjs` |
| `ritardi-treni` | 2020-01-11-2026-07-26 | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/ritardi-treni.test.mjs` |
| `ritardi-treni-base` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/ritardi-treni.test.mjs` |
| `comuni-map-flows` | non dichiarato nello snapshot | 2026-12-19 | non dichiarato nel registro | nessuno | nessuno | manuale | `node --experimental-strip-types --import ./scripts/ci/node-test-setup.mjs --test tests/comuni-map.test.mjs` |
| `ex-ilva-stabilimento` | non dichiarato nello snapshot | non dichiarato | https://github.com/LeandroLP23/ilva-timeline | nessuno | nessuno | manuale | `python3 scripts/etl/ex_ilva_stabilimento.py --check` |
| `ex-ilva-ambiente` | non dichiarato nello snapshot | 2026-11-30 | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/ex_ilva_ambiente.py --check` |
| `ex-ilva-costi-pubblici` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_ex_ilva_receipt` |
| `manovra-2027-2029` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_manovra_triennio_receipt` |
| `manovra-2027-riepilogo` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_manovra_2027_receipt` |
| `siope-ssn-centrali` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_siope_ssn_centrali_receipt` |
| `per-mille` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_per_mille_receipt` |
| `leggi` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_leggi_receipt` |
| `bilancio-stato` | non dichiarato nello snapshot | 2026-12-06 | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/bilancio_stato.py --check` |
| `studentati-pnrr` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_studentati_pnrr_receipt` |
| `editoria-beneficiari` | non dichiarato nello snapshot | 2027-01-01 | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/editoria_beneficiari.py --check` |
| `manovra-2027-editoria` | non dichiarato nello snapshot | 2027-01-01 | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/manovra_editoria.py --check` |
| `manovra-2027-popolazione` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/manovra_popolazione.py --check` |
| `spesa-informatica` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `leggi-di-bilancio` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `capodanno-piazza-2025` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | test Node |
| `simulatori-superbollo` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_simulatori_superbollo_receipt` |
| `comuni-riscossione` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_comuni_riscossione_receipt` |
| `simulatori-spesa-alternativa` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_simulatori_spesa_alternativa_receipt` |
| `appalti-senza-gara` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_appalti_senza_gara_receipt` |
| `comuni-consumo-suolo` | non dichiarato nello snapshot | non dichiarato | https://www.istat.it/statistica-sperimentale/aggiornamento-degli-indicatori-del-sistema-informativo-a-misura-di-comune/ | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_comuni_consumo_suolo_receipt` |
| `tribunali` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_tribunali_receipt` |
| `enti-debito` | 2024-2026 | non dichiarato | https://www.siope.it/documenti/siope2/open/last | nessuno | nessuno | manuale | `python3 scripts/etl/enti_debito.py --check` |
| `bilancio-ue` | non dichiarato nello snapshot | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 -m unittest tests.etl.test_bilancio_ue_receipt` |
| `sisma-2016-centro-italia` | 2026-12-31 | non dichiarato | non dichiarato nel registro | nessuno | nessuno | manuale | `bash scripts/etl/sisma_2016_check.sh --check-corpus --check-study` |
| `deficit-prestiti` | non dichiarato nello snapshot | 2027-01-01 | non dichiarato nel registro | nessuno | nessuno | manuale | `python3 scripts/etl/deficit_prestiti.py --check` |

## Prossimo passo

Automatizzare una sola fonte ancora in modo **manuale**, usando il
publisher già gestito: branch dedicato, artefatti verificati, PR
automatica, mai push su `main`. Non aprire un workflow unico che
aggiorna tutto.
