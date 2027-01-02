import { readFileSync } from "node:fs";

import type { NextConfig } from "next";

// @ts-expect-error TS5097: Node reads this file directly in the tests and needs the extension.
import { siteDataRuntimeFiles, type RegistryArtifact } from "./src/lib/site-data/files.ts";

const integratedSourceRuntimeFilesWithoutRows = [
  "data/source-ledger/release-proof.json",
  "data/source-ledger/receipt.json",
  "data/source-ledger/sources.jsonl",
  "data/source-ledger/dataset-proof.json",
  "src/data/generated/integrated/catalog.json",
  "src/data/generated/pnrr-projects-index/*.json.gz",
];

// Full rows glob for excludes (assistant/MCP must drop every shard).
const allIntegratedRowRuntimeFiles = [
  "src/data/generated/integrated/rows/*.jsonl.gz",
];

// Broad rows/* pulls ~430 MiB of medical shards and exceeds the 250 MB serverless
// cap once Fluid is off. Keep compact non-medical globs (not thousands of paths:
// Turbopack Glob::new fails on huge include lists).
const integratedRowRuntimeFiles = [
  "src/data/generated/integrated/rows/ade-*.jsonl.gz",
  "src/data/generated/integrated/rows/arera-*.jsonl.gz",
  "src/data/generated/integrated/rows/affidamenti-*.jsonl.gz",
  "src/data/generated/integrated/rows/affitti-*.jsonl.gz",
  "src/data/generated/integrated/rows/auto-*.jsonl.gz",
  "src/data/generated/integrated/rows/buchi-*.jsonl.gz",
  "src/data/generated/integrated/rows/campagne-*.jsonl.gz",
  "src/data/generated/integrated/rows/capitoli-*.jsonl.gz",
  "src/data/generated/integrated/rows/catalogo-*.jsonl.gz",
  "src/data/generated/integrated/rows/cdp-*.jsonl.gz",
  "src/data/generated/integrated/rows/cig-*.jsonl.gz",
  "src/data/generated/integrated/rows/collaboratori-*.jsonl.gz",
  "src/data/generated/integrated/rows/consip-*.jsonl.gz",
  "src/data/generated/integrated/rows/consulenze-*.jsonl.gz",
  "src/data/generated/integrated/rows/corte-*.jsonl.gz",
  "src/data/generated/integrated/rows/eurostat-*.jsonl.gz",
  "src/data/generated/integrated/rows/eventi-*.jsonl.gz",
  "src/data/generated/integrated/rows/fuori-*.jsonl.gz",
  "src/data/generated/integrated/rows/incarichi-*.jsonl.gz",
  "src/data/generated/integrated/rows/indennita-*.jsonl.gz",
  "src/data/generated/integrated/rows/indice-*.jsonl.gz",
  "src/data/generated/integrated/rows/istat-*.jsonl.gz",
  "src/data/generated/integrated/rows/mef-*.jsonl.gz",
  "src/data/generated/integrated/rows/mim-*.jsonl.gz",
  "src/data/generated/integrated/rows/missioni*.jsonl.gz",
  "src/data/generated/integrated/rows/nominativi-*.jsonl.gz",
  "src/data/generated/integrated/rows/openbdap-*.jsonl.gz",
  "src/data/generated/integrated/rows/opencup-*.jsonl.gz",
  "src/data/generated/integrated/rows/partecipate-*.jsonl.gz",
  "src/data/generated/integrated/rows/parti-*.jsonl.gz",
  "src/data/generated/integrated/rows/personale*.jsonl.gz",
  "src/data/generated/integrated/rows/pnrr-*.jsonl.gz",
  "src/data/generated/integrated/rows/problemi-*.jsonl.gz",
  "src/data/generated/integrated/rows/procurement-*.jsonl.gz",
  "src/data/generated/integrated/rows/rgs-*.jsonl.gz",
  "src/data/generated/integrated/rows/rimborsi-*.jsonl.gz",
  "src/data/generated/integrated/rows/rinnovi-*.jsonl.gz",
  "src/data/generated/integrated/rows/salute-posti-*.jsonl.gz",
  "src/data/generated/integrated/rows/segnalazioni*.jsonl.gz",
  "src/data/generated/integrated/rows/siope-*.jsonl.gz",
  "src/data/generated/integrated/rows/staff-*.jsonl.gz",
  "src/data/generated/integrated/rows/ted-*.jsonl.gz",
  "src/data/generated/integrated/rows/trasparenza-*.jsonl.gz",
  "src/data/generated/integrated/rows/url-*.jsonl.gz",
  "src/data/generated/integrated/rows/vincitori*.jsonl.gz",
];

const integratedSourceRuntimeFiles = [
  ...integratedSourceRuntimeFilesWithoutRows,
  ...integratedRowRuntimeFiles,
];

const medicalDeviceRuntimeRows = [
  "src/data/generated/integrated/rows/salute-spesa-dispositivi-*.jsonl.gz",
  "src/data/generated/integrated/rows/salute-dispositivi-bdrdm.part-*.jsonl.gz",
  "src/data/generated/integrated/rows/salute-classificazione-cnd.part-*.jsonl.gz",
];

const medicalDeviceIndexRuntimeFiles = [
  "src/data/generated/medical-device-spending-index/**/*",
];

// Chat/MCP import the integrated loader and would otherwise NFT-trace every
// row shard (~650 MiB) plus other fat indexes, blowing the 250 MB Vercel limit.
// Non-medical row bytes stay on /dati and /api/dati. Medical row shards (~430 MiB)
// stay out of every serverless function: the dispositivi UI/API uses the index.
const routesWithoutIntegratedRows = [
  "/app/api/assistant/**",
  "/app/mcp",
];

// Without Fluid Compute, classic serverless caps at 250 MB uncompressed. Keeping
// medical rows in the shared [dataset] function pushed /api/dati to ~673 MB.
const corpusRoutesWithoutMedicalDeviceRows = [
  "/app/dati/**",
  "/app/api/dati/**",
];

// Next 16.3.4 evaluates exclusions against internal `app/...` entry names.
// Anchoring here prevents `/dati` from also matching routes such as `/api/.../dati`.
const routesWithoutMedicalDeviceRows = [
  "/app/api/comuni/**",
  "/app/api/enti/**",
  "/app/api/fonti/**",
  "/app/api/governi/**",
  "/app/api/opencup/**",
  "/app/api/patrimonio/**",
  "/app/api/pnrr/**",
  "/app/appalti/**",
  "/app/comuni",
  "/app/comuni/**",
  "/app/snapshot-pages/**",
  "/app/confronti/**",
  "/app/controlli/**",
  "/app/disuguaglianza",
  "/app/analisi/**",
  "/app/enti/**",
  "/app/fonti/**",
  "/app/incarichi/**",
  "/app/mcp",
  "/app/partecipazioni",
  "/app/patrimonio",
  "/app/pnrr",
  "/app/pnrr/**",
  "/app/progetti/**",
  "/app/spese/**",
  "/app/trasparenza",
  "/app/trasparenza/**",
];

const operatorCatalogRuntimeFiles = [
  "src/data/generated/anac-operator-awards-index/meta.json",
  "src/data/generated/anac-operator-awards-index/summaries.json",
  "src/data/generated/anac-operator-awards-index/search.jsonl.gz",
  "scripts/etl/specs/anac-operator-awards-index.source.json",
];

const operatorShardRuntimeFiles = [
  "src/data/generated/anac-operator-awards-index/operators/*",
];

const occupationEntiRuntimeFiles = [
  "src/data/generated/rgs-conto-annuale-occupazione-ente-index/resolve.json",
  "src/data/generated/rgs-conto-annuale-occupazione-ente-index/by-code.json",
  "src/data/generated/rgs-conto-annuale-occupazione-ente-index/meta.json",
];

const occupationHubRuntimeFiles = [
  "src/data/generated/rgs-conto-annuale-occupazione-ente-index/summary.json",
  "src/data/generated/rgs-conto-annuale-occupazione-ente-index/search.json",
  "src/data/generated/rgs-conto-annuale-occupazione-ente-index/meta.json",
];

const occupationSummaryRuntimeFiles = [
  "src/data/generated/rgs-conto-annuale-occupazione-ente-index/summary.json",
  "src/data/generated/rgs-conto-annuale-occupazione-ente-index/meta.json",
];

const occupationDetailRuntimeFiles = [
  ...occupationSummaryRuntimeFiles,
  "src/data/generated/rgs-conto-annuale-occupazione-ente-index/shards/*",
];

const entityProcurementRuntimeFiles = [
  "src/data/generated/anac-procurement-cpv/*.jsonl.gz",
  "src/data/generated/anac-procurement-cpv/meta.json",
  "scripts/etl/specs/anac-procurement-cpv.source.json",
  "src/data/generated/anac-entity-procurement-page/meta.json",
  "src/data/generated/anac-entity-procurement-page/entities/*.jsonl.gz",
  "scripts/etl/specs/anac-entity-procurement-page.source.json",
  "scripts/etl/specs/anac-entity-procurement.source.json",
  "scripts/etl/specs/anac-awardees.source.json",
  // Local -> national operator ref crosswalk; the loader re-hashes both metas
  // it was built from before turning an operator name into a link.
  "src/data/generated/anac-entity-operator-refs/meta.json",
  "src/data/generated/anac-entity-operator-refs/entities/*.jsonl.gz",
  "src/data/generated/anac-operator-awards-index/meta.json",
];

// Every published file the MCP may be asked for, from the same registry CI checks.
const siteDocumentRuntimeFiles = siteDataRuntimeFiles(
  (JSON.parse(readFileSync(new URL("./scripts/ci/generated-artifacts.json", import.meta.url), "utf8")) as { artifacts: RegistryArtifact[] }).artifacts,
);

const comuniAnagrafeRuntimeFiles = ["src/data/generated/comuni-anagrafe.json"];

const istatBesLavoroRuntimeFiles = [
  "src/data/generated/istat-bes-lavoro-2008-2024.data.json",
  "scripts/etl/specs/istat-bes-lavoro-2008-2024.source.json",
];

const euVatGapItalyRuntimeFiles = [
  "src/data/generated/eu-vat-gap-italy.data.json",
  "src/data/generated/eu-vat-gap-italy.meta.json",
  "scripts/etl/specs/eu-vat-gap-italy.source.json",
];

const istatBesRelazioniRuntimeFiles = [
  "src/data/generated/istat-bes-relazioni-2011-2024.data.json",
  "scripts/etl/specs/istat-bes-relazioni-2011-2024.source.json",
];

const istatBesPoliticaRuntimeFiles = [
  "src/data/generated/istat-bes-politica-2004-2024.data.json",
  "scripts/etl/specs/istat-bes-politica-2004-2024.source.json",
];

const istatBesSicurezzaRuntimeFiles = [
  "src/data/generated/istat-bes-sicurezza-2004-2023.data.json",
  "scripts/etl/specs/istat-bes-sicurezza-2004-2023.source.json",
];

const istatBesPaesaggioRuntimeFiles = [
  "src/data/generated/istat-bes-paesaggio-2004-2023.data.json",
  "scripts/etl/specs/istat-bes-paesaggio-2004-2023.source.json",
];

const istatBesServiziRuntimeFiles = [
  "src/data/generated/istat-bes-servizi-2004-2024.data.json",
  "scripts/etl/specs/istat-bes-servizi-2004-2024.source.json",
];

const istatBesAmbienteRuntimeFiles = [
  "src/data/generated/istat-bes-ambiente-2004-2023.data.json",
  "scripts/etl/specs/istat-bes-ambiente-2004-2023.source.json",
];

const istatBesInnovazioneRuntimeFiles = [
  "src/data/generated/istat-bes-innovazione-2004-2023.data.json",
  "scripts/etl/specs/istat-bes-innovazione-2004-2023.source.json",
];

const istatBesEconomicoRuntimeFiles = [
  "src/data/generated/istat-bes-economico-2004-2024.data.json",
];

const istatBesSaluteRuntimeFiles = [
  "src/data/generated/istat-bes-salute-2004-2024.data.json",
  "scripts/etl/specs/istat-bes-salute-2004-2024.source.json",
];

const istatBesIstruzioneRuntimeFiles = [
  "src/data/generated/istat-bes-istruzione-2004-2024.data.json",
  "scripts/etl/specs/istat-bes-istruzione-2004-2024.source.json",
];

const istatPovertaSogliaAssolutaRuntimeFiles = [
  "src/data/generated/istat-poverta-soglia-assoluta-2005-2024.data.json",
  "scripts/etl/specs/istat-poverta-soglia-assoluta-2005-2024.source.json",
];

const istatPovertaSogliaRelativaRuntimeFiles = [
  "src/data/generated/istat-poverta-soglia-relativa-2014-2024.data.json",
];

const istatPovertaRegioniRuntimeFiles = [
  "src/data/generated/istat-poverta-regioni-2014-2024.data.json",
];

const eurostatAropeRuntimeFiles = [
  "src/data/generated/eurostat-arope-2015-2025.data.json",
];

const childcareRuntimeFiles = [
  "src/data/generated/pnrr-childcare.index.json",
  "src/data/generated/pnrr-childcare/details/*.json.gz",
];
const childcareRuntimeExcludes = ["src/data/generated/pnrr-childcare.data.json"];
const explorerRuntimeFiles = [
  "src/data/generated/investigative-explorer-incarichi.relations.json",
  "src/data/generated/investigative-explorer-incarichi.search-index.json",
];
const explorerRuntimeExcludes = ["src/data/generated/investigative-explorer-incarichi.json"];
const pensionsRuntimeFiles = [
  "src/data/generated/istat-pensions-2012-2022.data.json",
  "src/data/generated/istat-pensions-2012-2022.meta.json",
];
const openCivitas2015RuntimeFiles = ["src/data/generated/opencivitas-2015.json"];
const openCivitas2016RuntimeFiles = ["src/data/generated/opencivitas-2016.json"];
const openCivitas2017RuntimeFiles = ["src/data/generated/opencivitas-2017.json"];
const openCivitas2018AmministrazioneRuntimeFiles = ["src/data/generated/opencivitas-2018-amministrazione.json"];
const openCivitas2018IstruzioneRuntimeFiles = ["src/data/generated/opencivitas-2018-istruzione.json"];
const openCivitas2018PoliziaRuntimeFiles = ["src/data/generated/opencivitas-2018-polizia.json"];
const openCivitas2018RifiutiRuntimeFiles = ["src/data/generated/opencivitas-2018-rifiuti.json"];
const openCivitas2018SocialeAsiliRuntimeFiles = ["src/data/generated/opencivitas-2018-sociale-asili.json"];
const openCivitas2018ViabilitaRuntimeFiles = ["src/data/generated/opencivitas-2018-viabilita.json"];
const openCivitas2019AmministrazioneRuntimeFiles = [
  "src/data/generated/opencivitas-2019-amministrazione.json",
];
const openCivitas2019IstruzioneRuntimeFiles = [
  "src/data/generated/opencivitas-2019-istruzione.json",
];
const openCivitas2019PoliziaRuntimeFiles = ["src/data/generated/opencivitas-2019-polizia.json"];
const openCivitas2019RifiutiRuntimeFiles = ["src/data/generated/opencivitas-2019-rifiuti.json"];
const openCivitas2019SocialeAsiliRuntimeFiles = [
  "src/data/generated/opencivitas-2019-sociale-asili.json",
];
const openCivitas2019ViabilitaRuntimeFiles = [
  "src/data/generated/opencivitas-2019-viabilita.json",
];
const naspiRuntimeFiles = ["src/data/generated/inps-naspi-2018-2022.data.json"];
const assegnoUnicoRuntimeFiles = ["src/data/generated/inps-assegno-unico-2022-2024.data.json"];
const integrazioniSalarialiRuntimeFiles = [
  "src/data/generated/inps-integrazioni-salariali-2023.data.json",
];
const cigFondiSolidarietaRuntimeFiles = [
  "src/data/generated/inps-cig-fondi-solidarieta-2023-2024.data.json",
];
const rnaAiutiStatoRuntimeFiles = ["src/data/generated/rna-aiuti-stato.data.json"];
const inlVigilanzaRuntimeFiles = [
  "src/data/generated/inl-vigilanza-2025.data.json",
];
const aifaSpesaConsumiRuntimeFiles = [
  "src/data/generated/aifa-spesa-consumi-2022-2025.data.json",
];
// /governi and /governi/[id] are prerendered; these routes read the page snapshot per request.
const governmentScorecardPageRuntimeFiles = [
  "src/data/generated/government-scorecard-page.json",
  "src/data/generated/government-scorecard.json",
];

const mefIrpefRuntimeFiles = [
  "src/data/generated/mef-irpef-2024.data.json",
  "src/data/generated/mef-irpef-2024.meta.json",
  "src/data/generated/istat-municipality-geography.json",
];
const mefIrpefDettaglioRuntimeFiles = [
  "src/data/generated/mef-irpef-dettaglio-2017-2025.data.json",
  "src/data/generated/mef-irpef-dettaglio-2017-2025.meta.json",
  "scripts/etl/specs/mef-irpef-dettaglio-2017-2025.source.json",
];
const mefIvaRuntimeFiles = [
  "src/data/generated/mef-iva-2024-2025.data.json",
  "scripts/etl/specs/mef-iva-2024-2025.source.json",
];
const mefTaxGapNazionaleRuntimeFiles = ["src/data/generated/mef-tax-gap-nazionale.data.json"];
const eurostatTaxagRuntimeFiles = ["src/data/generated/eurostat-taxag-2014-2025.data.json"];
const eurostatCofogRuntimeFiles = ["src/data/generated/eurostat-cofog-2014-2024.data.json"];
const eurostatGovMainRuntimeFiles = ["src/data/generated/eurostat-gov-main-1995-2025.data.json"];
const istatCofogRuntimeFiles = ["src/data/generated/istat-cofog-1995-2023.data.json"];
const istatEpeaRuntimeFiles = ["src/data/generated/istat-epea-2016-2022.data.json"];
const istatPermessiCostruireRuntimeFiles = ["src/data/generated/istat-permessi-costruire-2015-2025.data.json"];
const istatPovertaAssolutaRuntimeFiles = ["src/data/generated/istat-poverta-assoluta-2014-2024.data.json"];
const istatPovertaRelativaRuntimeFiles = ["src/data/generated/istat-poverta-relativa-2014-2024.data.json"];
const consipOrdiniRuntimeFiles = ["src/data/generated/consip-ordini-2024-2026.data.json"];
const consulentiRegionaliRuntimeFiles = ["src/data/generated/consulenti-regionali.json"];
const cptRegionalFiscalRuntimeFiles = [
  "src/data/generated/cpt-regional-fiscal.json",
  "src/data/generated/istat-municipality-geography.json",
];
const publicDebtRuntimeFiles = ["src/data/generated/public-debt.json"];
const parliamentRuntimeFiles = ["src/data/generated/parliament-overview.json"];
const deputatiIndennitaSalariRuntimeFiles = [
  "src/data/generated/camera-trattamento-economico.json",
  "src/data/generated/istat-foi-annuale.json",
  "src/data/generated/eurostat-hicp-annuale.json",
  "src/data/generated/istat-retribuzioni-contrattuali.json",
  "src/data/generated/rgs-retribuzioni-medie.json",
];
const ssnCceRuntimeFiles = ["src/data/generated/ssn-cce-2024.json"];
const budgetLawRuntimeFiles = ["src/data/generated/openbdap-budget-law-missions.json"];
const companyAtlasRuntimeFiles = ["src/data/generated/company-atlas-snapshot.json"];
const educationAtlasRuntimeFiles = ["src/data/generated/education-atlas-snapshot.json"];
const istatTurnoverRuntimeFiles = ["src/data/generated/istat-enterprise-turnover-2024.json"];
const openCivitas2018RuntimeFiles = ["src/data/generated/opencivitas-2018.json"];
const openCivitas2019RuntimeFiles = ["src/data/generated/opencivitas-2019.json"];
const openCivitas2021RuntimeFiles = ["src/data/generated/opencivitas-2021.json"];
const openCivitas2022RuntimeFiles = ["src/data/generated/opencivitas-2022.json"];
const openCivitas2021AmministrazioneRuntimeFiles = ["src/data/generated/opencivitas-2021-amministrazione.json"];
const openCivitas2021IstruzioneRuntimeFiles = ["src/data/generated/opencivitas-2021-istruzione.json"];
const openCivitas2021PoliziaRuntimeFiles = ["src/data/generated/opencivitas-2021-polizia.json"];
const openCivitas2021RifiutiRuntimeFiles = ["src/data/generated/opencivitas-2021-rifiuti.json"];
const openCivitas2021SocialeAsiliRuntimeFiles = ["src/data/generated/opencivitas-2021-sociale-asili.json"];
const openCivitas2021ViabilitaRuntimeFiles = ["src/data/generated/opencivitas-2021-viabilita.json"];
const openCivitas2022AmministrazioneRuntimeFiles = ["src/data/generated/opencivitas-2022-amministrazione.json"];
const openCivitas2022IstruzioneRuntimeFiles = ["src/data/generated/opencivitas-2022-istruzione.json"];
const openCivitas2022PoliziaRuntimeFiles = ["src/data/generated/opencivitas-2022-polizia.json"];
const openCivitas2022RifiutiRuntimeFiles = ["src/data/generated/opencivitas-2022-rifiuti.json"];
const openCivitas2022SocialeAsiliRuntimeFiles = ["src/data/generated/opencivitas-2022-sociale-asili.json"];
const openCivitas2022ViabilitaRuntimeFiles = ["src/data/generated/opencivitas-2022-viabilita.json"];
const siopeMunicipalSummaryRuntimeFiles = [
  "src/data/generated/siope-municipal.json",
  "src/data/generated/siope-municipal-2025.json",
  "src/data/generated/siope-municipal-2024.json",
];
const siopeMunicipalRuntimeFiles = [
  ...siopeMunicipalSummaryRuntimeFiles,
  "src/data/generated/siope-municipal-detail.json",
  "src/data/generated/siope-municipal-detail-2025.json",
  "src/data/generated/siope-municipal-detail-2024.json",
  "src/data/generated/istat-municipality-geography.json",
];
const municipalityGeographyRuntimeFiles = ["src/data/generated/istat-municipality-geography.json"];
const rgsConsultingRuntimeFiles = ["src/data/generated/rgs-consulting-payments-2024-2025.json"];
const rgsMinistriesRuntimeFiles = ["src/data/generated/rgs-ministries-2025.data.json"];
const rgsTerritorialRuntimeFiles = ["src/data/generated/rgs-state-budget-territorial-2023.json"];
const istatRegionsRuntimeFiles = ["src/data/generated/istat-regions-2024.data.json"];
const masafLogisticaRuntimeFiles = ["src/data/generated/masaf-logistica-mercati.data.json"];
const indirePnrrAssignmentsRuntimeFiles = ["src/data/generated/indire-pnrr-assignments.json"];
const luminarieNataleRuntimeFiles = ["src/content/studies/luminarie-natale-2025.json"];
const manovra2027RuntimeFiles = ["src/data/generated/manovra-2027-popolazione.json", "src/data/generated/manovra-2027-2029.receipt.json"];
const manovraMcpRuntimeFiles = ["src/data/generated/manovra-2027-2029.receipt.json", "src/data/generated/manovra-2027-riepilogo.receipt.json"];
const sanitaRuntimeFiles = ["src/data/generated/sanita.json", "src/data/generated/sanita-servizi.json", "src/data/generated/trento-bolzano.json"];
const palazzoChigiRuntimeFiles = ["src/data/generated/palazzo-chigi.json", "src/data/generated/palazzo-chigi-capitoli.json"];
const spesaInformaticaRuntimeFiles = ["src/data/generated/spesa-informatica.json"];
const leggiDiBilancioRuntimeFiles = ["src/data/generated/leggi-di-bilancio.json"];
const capodannoPiazzaRuntimeFiles = ["src/data/generated/capodanno-piazza-2025.json"];
const documentiDeclassificatiRuntimeFiles = ["src/data/generated/documenti-declassificati.json"];
const adeImmobiliEditorialRuntimeFiles = ["src/data/editorial-snapshots/ade-immobili.json"];
const mantovaOfficesRuntimeFiles = ["src/data/generated/mantova-offices.json"];
const siopeReceiptsRuntimeFiles = [
  "src/data/generated/siope-municipal-receipts-2026.json",
  "src/data/generated/siope-municipal-receipts-detail-2026.json",
  "src/data/generated/siope-municipal-receipts-2025.json",
  "src/data/generated/siope-municipal-receipts-detail-2025.json",
  "src/data/generated/siope-municipal-receipts-2024.json",
  "src/data/generated/siope-municipal-receipts-detail-2024.json",
];
const siopeNonMunicipalRuntimeFiles = [
  "src/data/generated/siope-nonmunicipal-detail.json",
  "data/source-ledger/dataset-proof.json",
  "src/data/generated/integrated/catalog.json",
];
const politiciRuntimeFiles = [
  "src/data/generated/politici-camera-xix.json",
  "src/data/generated/politici-senato-xix.json",
  "src/data/generated/governo-meloni.json",
  "src/data/generated/presidente-repubblica.json",
  "src/data/generated/ritratti-liberi.json",
  "src/data/generated/camera-partecipazione-voto.json",
  "src/data/generated/camera-atti-voti-xix.json",
  "src/data/generated/senato-atti-voti-xix.json",
  "src/data/generated/parlamento-mandati-xix.json",
  "src/data/politici-confronti-curati.json",
  "src/data/generated/parlamento-giudiziario-xix.json",
];
const mcpMigratedSnapshotRuntimeFiles = [
  ...istatBesEconomicoRuntimeFiles,
  ...istatBesSaluteRuntimeFiles,
  ...istatBesIstruzioneRuntimeFiles,
  ...mefIrpefRuntimeFiles,
  ...mefIrpefDettaglioRuntimeFiles,
  ...mefIvaRuntimeFiles,
  ...mefTaxGapNazionaleRuntimeFiles,
  ...eurostatTaxagRuntimeFiles,
  ...eurostatCofogRuntimeFiles,
  ...eurostatGovMainRuntimeFiles,
  ...istatCofogRuntimeFiles,
  ...istatEpeaRuntimeFiles,
  ...istatPermessiCostruireRuntimeFiles,
  ...istatPovertaAssolutaRuntimeFiles,
  ...istatPovertaRelativaRuntimeFiles,
  ...consipOrdiniRuntimeFiles,
  ...consulentiRegionaliRuntimeFiles,
  ...cptRegionalFiscalRuntimeFiles,
  ...publicDebtRuntimeFiles,
  ...parliamentRuntimeFiles,
  ...ssnCceRuntimeFiles,
  ...budgetLawRuntimeFiles,
  ...companyAtlasRuntimeFiles,
  ...educationAtlasRuntimeFiles,
  ...istatTurnoverRuntimeFiles,
  ...openCivitas2018RuntimeFiles,
  ...openCivitas2019RuntimeFiles,
  ...openCivitas2021RuntimeFiles,
  ...openCivitas2022RuntimeFiles,
  ...openCivitas2021AmministrazioneRuntimeFiles,
  ...openCivitas2021IstruzioneRuntimeFiles,
  ...openCivitas2021PoliziaRuntimeFiles,
  ...openCivitas2021RifiutiRuntimeFiles,
  ...openCivitas2021SocialeAsiliRuntimeFiles,
  ...openCivitas2021ViabilitaRuntimeFiles,
  ...openCivitas2022AmministrazioneRuntimeFiles,
  ...openCivitas2022IstruzioneRuntimeFiles,
  ...openCivitas2022PoliziaRuntimeFiles,
  ...openCivitas2022RifiutiRuntimeFiles,
  ...openCivitas2022SocialeAsiliRuntimeFiles,
  ...openCivitas2022ViabilitaRuntimeFiles,
  ...siopeMunicipalRuntimeFiles,
  ...siopeReceiptsRuntimeFiles,
  ...siopeNonMunicipalRuntimeFiles,
];

// Keep this policy observational until browser and production checks show it
// can be enforced safely. Next.js and Analytics currently need inline
// scripts/styles; switching to nonces would also make static pages dynamic.
const contentSecurityPolicyReportOnly = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://documenti.camera.it https://www.senato.it https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://www.googletagmanager.com",
  "font-src 'self'",
  // tiles.openfreemap.org: vector tiles and glyphs of the live bus map basemap.
  "connect-src 'self' https://tiles.openfreemap.org https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://www.googletagmanager.com",
  "manifest-src 'self'",
  // MapLibre decodes tiles in a same-origin module worker loaded via blob:.
  "worker-src 'self' blob:",
  "media-src 'none'",
  "frame-src 'self'",
].join("; ");

const municipalityProfileRuntimeFiles = ["src/data/generated/municipality-profile/*.json.gz"];

const supabaseBuild = process.env.DVNS_DATA_BACKEND === "supabase";
const archiveBuild = process.env.DVNS_HEAVY_DATA_BACKEND === "supabase";
const archivePayloadFiles = [
  "src/data/generated/anac-operator-history/*.jsonl.gz",
  "src/data/generated/anac-operator-history/*.pack",
  "src/data/generated/medical-device-spending-index/aggregates.json.gz",
  "src/data/generated/medical-device-spending-index/details.jsonl.gz",
];
if ((supabaseBuild || archiveBuild) && !process.env.DVNS_DATABASE_URL) {
  throw new Error("DVNS_DATABASE_URL is required for a Supabase build.");
}

if (archiveBuild && (!process.env.DVNS_ARCHIVE_PUBLISHABLE_KEY?.startsWith("sb_publishable_") ||
    !process.env.DVNS_ARCHIVE_EMAIL || !process.env.DVNS_ARCHIVE_PASSWORD)) {
  throw new Error("Scoped Supabase Storage credentials are required for the heavy archive build.");
}

const nextConfig: NextConfig = {
  // Bind the backend to the build when the filesystem rows are omitted.
  env: {
    ...(supabaseBuild ? { DVNS_BUILD_DATA_BACKEND: "supabase" } : {}),
    ...(archiveBuild ? { DVNS_BUILD_HEAVY_DATA_BACKEND: "supabase" } : {}),
  },
  // The local Supabase runtime has its own .next and restored generated tree.
  // Keep its module resolution inside this checkout, including node_modules.
  ...(process.env.DVNS_RUNTIME_PROJECT_ROOT
    ? { turbopack: { root: process.env.DVNS_RUNTIME_PROJECT_ROOT } }
    : {}),
  poweredByHeader: false,
  reactStrictMode: true,
  allowedDevOrigins: ["localhost", "127.0.0.1"],
  // DVNS Boards and its email login were removed: old bookmarks and shared
  // board links land on the home page instead of a 404.
  async redirects() {
    return [
      { source: "/studi/dvns-law/report", destination: "/dvns-law/errori", permanent: true },
      { source: "/studi/dvns-law", destination: "/dvns-law", permanent: true },
      { source: "/studi/dvns-law/:path*", destination: "/dvns-law/:path*", permanent: true },
      ...["/accedi/:path*", "/dashboard/:path*", "/condividi/:path*"].map((source) => ({
        source,
        destination: "/",
        permanent: true,
      })),
    ];
  },
  async headers() {
    return [
      {
        source: "/downloads/cinque-per-mille-af2024-20260617-58e5fc410ce0.zip",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // Every file of the national map carries its own hash in the name.
      {
        source: "/mappe/comuni/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/i18n/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/mappe/treni/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy-Report-Only",
            value: contentSecurityPolicyReportOnly,
          },
        ],
      },
    ];
  },
  // Element-level intake ledgers are checked offline; public MCP reads the
  // receipt, release proofs and validated row chunks, never these CI files.
  outputFileTracingExcludes: {
    "/*": [
      "data/source-ledger/elements/**/*",
      "public/downloads/cinque-per-mille-af2024-20260617-58e5fc410ce0.zip",
      ...(supabaseBuild ? allIntegratedRowRuntimeFiles : []),
      // Dynamic imports are traced too. Only SQL corpus validation reads this
      // manifest; Storage validates archive blocks against its own manifests.
      ...(!supabaseBuild ? ["src/data/supabase-chunk-digests.json"] : []),
      ...(archiveBuild ? archivePayloadFiles : []),
    ],
    // contains:true also matches descendants. !(/**) keeps each hub exact;
    // the procurement, structure and cached procurement routes do not read childcare.
    "/api/esplora": explorerRuntimeExcludes,
    "/api/dati-sito/archivi/*": explorerRuntimeExcludes,
    "/api/pnrr/asili": childcareRuntimeExcludes,
    "/coesione": childcareRuntimeExcludes,
    "/coesione/asili": childcareRuntimeExcludes,
    "/progetti/*": childcareRuntimeExcludes,
    "/app/enti!(/**)": childcareRuntimeFiles,
    "/app/api/enti!(/**)": childcareRuntimeFiles,
    "/app/enti/*/appalti/**": childcareRuntimeFiles,
    "/app/api/enti/*/struttura": childcareRuntimeFiles,
    "/app/snapshot-pages/enti/**": childcareRuntimeFiles,
    ...Object.fromEntries(
      ["/app/fonti/catalogo/**", "/app/fonti/copertura/**", "/app/api/fonti/catalogo/**"].map(
        (route) => [route, ["src/data/generated/integrated/rows/*"]],
      ),
    ),
    ...Object.fromEntries(
      routesWithoutIntegratedRows.map((route) => [
        route,
        [
          ...allIntegratedRowRuntimeFiles,
          ...medicalDeviceIndexRuntimeFiles,
          ...operatorShardRuntimeFiles,
        ],
      ]),
    ),
    "/app/api/mcp": [
      ...allIntegratedRowRuntimeFiles,
      ...medicalDeviceIndexRuntimeFiles,
      ...operatorShardRuntimeFiles,
    ],
    "/app/snapshot-pages/operatori/**": [
      "src/data/generated/anac-operator-awards-index/operators/*",
      "src/data/generated/anac-operator-awards-index/search.jsonl.gz",
      "src/data/generated/anac-operator-awards-index/summaries.json",
      "src/data/generated/anac-operator-browse/*",
    ],
    ...Object.fromEntries(
      routesWithoutMedicalDeviceRows.map((route) => [route, medicalDeviceRuntimeRows]),
    ),
    ...Object.fromEntries(
      corpusRoutesWithoutMedicalDeviceRows.map((route) => [route, medicalDeviceRuntimeRows]),
    ),
    "/appalti/operatori": ["src/data/generated/anac-operator-awards-index/operators/*"],
    "/app/appalti/operatori/*/**": [
      "src/data/generated/anac-operator-awards-index/operators/*",
      "src/data/generated/anac-operator-awards-index/search.jsonl.gz",
      "src/data/generated/anac-operator-awards-index/summaries.json",
      "src/data/generated/anac-operator-browse/*",
    ],
    "/opere": [...childcareRuntimeExcludes, "docs/**/*", "tests/**/*", "research/**/*"],
    "/personale-pa/conto-annuale/**": ["research/**/*"],
    "/app/personale-pa/conto-annuale/**": ["research/**/*"],
    "/snapshot-pages/personale-pa/conto-annuale/**": ["research/**/*"],
    "/app/personale-pa/conto-annuale/\\[codice\\]": [
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/search.json",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/resolve.json",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/by-code.json",
    ],
    "/app/snapshot-pages/personale-pa/conto-annuale/\\[codice\\]": [
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/search.json",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/resolve.json",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/by-code.json",
    ],
    "/app/personale-pa/conto-annuale!(/**)": [
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/resolve.json",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/by-code.json",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/shards/**/*",
    ],
    "/app/snapshot-pages/personale-pa/conto-annuale!(/**)": [
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/resolve.json",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/by-code.json",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/shards/**/*",
    ],
    "/enti/*": [
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/shards/**/*",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/search.json",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/summary.json",
    ],
    "/app/enti/*": [
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/shards/**/*",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/search.json",
      "src/data/generated/rgs-conto-annuale-occupazione-ente-index/summary.json",
    ],
  },
  outputFileTracingIncludes: {
    "/app/sitemap.xml!(/**)": governmentScorecardPageRuntimeFiles,
    "/snapshot-pages/enti/*/*": [...entityProcurementRuntimeFiles, ...siopeMunicipalRuntimeFiles],
    "/snapshot-pages/operatori/*": [
      archiveBuild ? "src/data/generated/anac-operator-history/manifest.json" : "src/data/generated/anac-operator-history/*",
      "src/data/generated/anac-operator-awards-index/meta.json",
      "scripts/etl/specs/anac-operator-awards-index.source.json",
      "scripts/etl/specs/anac-cig-2007-2025.source.json",
    ],
    "/api/dati-sito/documenti/*": [...siteDocumentRuntimeFiles, ...occupationSummaryRuntimeFiles],
    "/api/dati-sito/archivi/*": [
      ...entityProcurementRuntimeFiles,
      ...explorerRuntimeFiles,
      archiveBuild ? "src/data/generated/anac-operator-history/manifest.json" : "src/data/generated/anac-operator-history/*",
      "scripts/etl/specs/anac-operator-awards-index.source.json",
      "scripts/etl/specs/anac-cig-2007-2025.source.json",
      "public/mappe/comuni/**/*.json.gz",
      "public/mappe/treni/**/*.json.gz",
      "public/mappe/mobilita/explorer/cities/*.json.gz",
    ],
    "/opere": [
      "src/data/generated/mop-comparable-browse.meta.json",
      "src/data/generated/mop-comparable-browse.data.jsonl.gz",
      ...childcareRuntimeFiles,
    ],
    "/coesione": childcareRuntimeFiles,
    "/coesione/asili": childcareRuntimeFiles,
    "/app/coesione/logistica-mercati!(/**)": masafLogisticaRuntimeFiles,
    "/progetti/*": [...childcareRuntimeFiles, ...masafLogisticaRuntimeFiles],
    "/api/pnrr/asili": childcareRuntimeFiles,
    "/api/esplora": explorerRuntimeFiles,
    "/app/api/enti/\\[codice\\]!(/**)": [
      ...childcareRuntimeFiles,
      ...municipalityProfileRuntimeFiles,
      ...siopeMunicipalRuntimeFiles,
      ...mefIrpefRuntimeFiles,
      ...openCivitas2022RuntimeFiles,
    ],
    "/app/api/fonti/stato!(/**)": ssnCceRuntimeFiles,
    "/app/fonti/stato!(/**)": ssnCceRuntimeFiles,
    "/app/api/patrimonio/punti!(/**)": mefIrpefRuntimeFiles,
    "/app/patrimonio!(/**)": mefIrpefRuntimeFiles,
    "/app/api/search!(/**)": siopeMunicipalRuntimeFiles,
    "/app/cerca!(/**)": siopeMunicipalRuntimeFiles,
    "/app/dvns-index!(/**)": siopeMunicipalRuntimeFiles,
    "/app/api/spese/sanita/storico!(/**)": ssnCceRuntimeFiles,
    "/app/spese/sanita/storico!(/**)": ssnCceRuntimeFiles,
    "/app/busta-paga!(/**)": [...mefIrpefRuntimeFiles, ...budgetLawRuntimeFiles],
    "/app/controlli!(/**)": openCivitas2022RuntimeFiles,
    "/app/controlli/sintesi!(/**)": [
      ...openCivitas2022RuntimeFiles,
      ...publicDebtRuntimeFiles,
      ...rgsConsultingRuntimeFiles,
      ...ssnCceRuntimeFiles,
    ],
    "/app/debito!(/**)": publicDebtRuntimeFiles,
    "/app/partecipazioni/societa{,/**}": ["src/data/generated/partecipate-societa.json"],
    "/app/documenti!(/**)": documentiDeclassificatiRuntimeFiles,
    "/app/documenti/\\[id\\]!(/**)": documentiDeclassificatiRuntimeFiles,
    "/app/edilizia!(/**)": istatPermessiCostruireRuntimeFiles,
    "/app/entrate!(/**)": [...siopeMunicipalRuntimeFiles, ...siopeReceiptsRuntimeFiles],
    "/app/incarichi/territori!(/**)": consulentiRegionaliRuntimeFiles,
    "/app/istruzione/universita-ricerca!(/**)": [...budgetLawRuntimeFiles, ...rgsTerritorialRuntimeFiles],
    "/app/manovra!(/**)": budgetLawRuntimeFiles,
    "/app/manovra/2027{,/**}": manovra2027RuntimeFiles,
    "/app/ministeri!(/**)": rgsMinistriesRuntimeFiles,
    "/app/parlamento!(/**)": parliamentRuntimeFiles,
    "/app/parlamento/indennita!(/**)": [
      ...istatBesEconomicoRuntimeFiles,
      ...deputatiIndennitaSalariRuntimeFiles,
    ],
    "/app/pnrr/incarichi!(/**)": indirePnrrAssignmentsRuntimeFiles,
    "/app/regioni!(/**)": istatRegionsRuntimeFiles,
    "/app/spese!(/**)": siopeMunicipalSummaryRuntimeFiles,
    "/app/spese/ambiente!(/**)": istatEpeaRuntimeFiles,
    "/app/spese/consulenze!(/**)": rgsConsultingRuntimeFiles,
    "/app/spese/cultura!(/**)": [...eurostatCofogRuntimeFiles, ...budgetLawRuntimeFiles],
    "/app/spese/difesa!(/**)": [...eurostatCofogRuntimeFiles, ...budgetLawRuntimeFiles],
    "/app/spese/famiglie!(/**)": assegnoUnicoRuntimeFiles,
    "/app/spese/legge-di-bilancio!(/**)": budgetLawRuntimeFiles,
    "/app/spese/luminarie-natale!(/**)": luminarieNataleRuntimeFiles,
    "/app/studi/spesa-informatica!(/**)": spesaInformaticaRuntimeFiles,
    "/app/studi/leggi-di-bilancio!(/**)": leggiDiBilancioRuntimeFiles,
    "/app/spese/capodanno-piazza!(/**)": capodannoPiazzaRuntimeFiles,
    "/app/spese/panoramica!(/**)": [
      ...eurostatCofogRuntimeFiles,
      ...budgetLawRuntimeFiles,
      ...siopeMunicipalSummaryRuntimeFiles,
    ],
    "/app/spese/sanita!(/**)": [...eurostatCofogRuntimeFiles, ...ssnCceRuntimeFiles, ...sanitaRuntimeFiles],
    "/app/api/sanita/quadro!(/**)": sanitaRuntimeFiles,
    "/app/api/sanita/ospedali!(/**)": sanitaRuntimeFiles,
    "/app/palazzo-chigi!(/**)": palazzoChigiRuntimeFiles,
    "/app/api/palazzo-chigi!(/**)": palazzoChigiRuntimeFiles,
    "/app/api/palazzo-chigi/capitoli!(/**)": palazzoChigiRuntimeFiles,
    "/app/spese/servizi-generali!(/**)": [...eurostatCofogRuntimeFiles, ...publicDebtRuntimeFiles],
    "/app/spese/sicurezza!(/**)": eurostatCofogRuntimeFiles,
    "/app/spese/sport!(/**)": [...budgetLawRuntimeFiles, ...rgsMinistriesRuntimeFiles, ...palazzoChigiRuntimeFiles],
    "/app/spese/territoriale!(/**)": rgsTerritorialRuntimeFiles,
    "/app/studi/bilancio-stato-2025!(/**)": eurostatCofogRuntimeFiles,
    "/app/territori!(/**)": siopeMunicipalRuntimeFiles,
    "/app/territori/confronto!(/**)": [...municipalityGeographyRuntimeFiles, ...openCivitas2022RuntimeFiles],
    "/app/territori/fisco!(/**)": cptRegionalFiscalRuntimeFiles,
    "/app/territori/griglia!(/**)": municipalityGeographyRuntimeFiles,
    "/app/territori/irpef!(/**)": mefIrpefRuntimeFiles,
    "/api/lavoro/naspi": naspiRuntimeFiles,
    "/api/famiglia/assegno-unico": assegnoUnicoRuntimeFiles,
    "/api/lavoro/integrazioni-salariali": integrazioniSalarialiRuntimeFiles,
    "/api/lavoro/cig-fondi-solidarieta": cigFondiSolidarietaRuntimeFiles,
    "/api/lavoro/vigilanza-inl": inlVigilanzaRuntimeFiles,
    "/api/imprese/aiuti-di-stato": rnaAiutiStatoRuntimeFiles,
    "/api/spese/sanita/farmaci": aifaSpesaConsumiRuntimeFiles,
    "/app/governi!(/**)": governmentScorecardPageRuntimeFiles,
    "/app/governi/\\[id\\]!(/**)": governmentScorecardPageRuntimeFiles,
    "/app/governi/domande!(/**)": governmentScorecardPageRuntimeFiles,
    "/governi/confronta": governmentScorecardPageRuntimeFiles,
    "/api/governi/dati": governmentScorecardPageRuntimeFiles,
    "/api/governi/dati/\\[download\\]": governmentScorecardPageRuntimeFiles,
    "/esplora/serie": [...governmentScorecardPageRuntimeFiles, ...eurostatCofogRuntimeFiles],
    "/app/fonti!(/**)": [
      ...rnaAiutiStatoRuntimeFiles,
      ...eurostatAropeRuntimeFiles,
      ...istatPovertaRegioniRuntimeFiles,
      ...istatPovertaSogliaAssolutaRuntimeFiles,
      ...istatPovertaSogliaRelativaRuntimeFiles,
      ...mefIrpefDettaglioRuntimeFiles,
      ...mefIvaRuntimeFiles,
      ...consipOrdiniRuntimeFiles,
      ...cptRegionalFiscalRuntimeFiles,
      ...eurostatCofogRuntimeFiles,
      ...eurostatGovMainRuntimeFiles,
      ...eurostatTaxagRuntimeFiles,
      ...governmentScorecardPageRuntimeFiles,
      ...istatBesEconomicoRuntimeFiles,
      ...istatCofogRuntimeFiles,
      ...istatEpeaRuntimeFiles,
      ...istatPermessiCostruireRuntimeFiles,
      ...istatPovertaAssolutaRuntimeFiles,
      ...istatPovertaRelativaRuntimeFiles,
      ...mefTaxGapNazionaleRuntimeFiles,
      ...openCivitas2022RuntimeFiles,
      ...parliamentRuntimeFiles,
      ...publicDebtRuntimeFiles,
      ...siopeMunicipalRuntimeFiles,
      ...siopeReceiptsRuntimeFiles,
    ],
    "/fonti": [
      ...naspiRuntimeFiles,
      ...assegnoUnicoRuntimeFiles,
      ...integrazioniSalarialiRuntimeFiles,
      ...cigFondiSolidarietaRuntimeFiles,
      ...inlVigilanzaRuntimeFiles,
      ...aifaSpesaConsumiRuntimeFiles,
      ...pensionsRuntimeFiles,
    ],
    "/spese/pensioni": pensionsRuntimeFiles,
    "/api/spese/pensioni": pensionsRuntimeFiles,
    "/api/spese/opencivitas-2015": openCivitas2015RuntimeFiles,
    "/api/spese/opencivitas-2016": openCivitas2016RuntimeFiles,
    "/api/spese/opencivitas-2017": openCivitas2017RuntimeFiles,
    "/app/api/spese/opencivitas-2018!(/**|-*)": openCivitas2018RuntimeFiles,
    "/api/spese/opencivitas-2018-amministrazione": openCivitas2018AmministrazioneRuntimeFiles,
    "/api/spese/opencivitas-2018-istruzione": openCivitas2018IstruzioneRuntimeFiles,
    "/api/spese/opencivitas-2018-polizia": openCivitas2018PoliziaRuntimeFiles,
    "/api/spese/opencivitas-2018-rifiuti": openCivitas2018RifiutiRuntimeFiles,
    "/api/spese/opencivitas-2018-sociale-asili": openCivitas2018SocialeAsiliRuntimeFiles,
    "/api/spese/opencivitas-2018-viabilita": openCivitas2018ViabilitaRuntimeFiles,
    "/app/api/spese/opencivitas-2019!(/**|-*)": openCivitas2019RuntimeFiles,
    "/api/spese/opencivitas-2019-amministrazione": openCivitas2019AmministrazioneRuntimeFiles,
    "/api/spese/opencivitas-2019-istruzione": openCivitas2019IstruzioneRuntimeFiles,
    "/api/spese/opencivitas-2019-polizia": openCivitas2019PoliziaRuntimeFiles,
    "/api/spese/opencivitas-2019-rifiuti": openCivitas2019RifiutiRuntimeFiles,
    "/api/spese/opencivitas-2019-sociale-asili": openCivitas2019SocialeAsiliRuntimeFiles,
    "/api/spese/opencivitas-2019-viabilita": openCivitas2019ViabilitaRuntimeFiles,
    "/app/api/spese/opencivitas-2021!(/**|-*)": openCivitas2021RuntimeFiles,
    "/api/spese/opencivitas-2021-amministrazione": openCivitas2021AmministrazioneRuntimeFiles,
    "/api/spese/opencivitas-2021-istruzione": openCivitas2021IstruzioneRuntimeFiles,
    "/api/spese/opencivitas-2021-polizia": openCivitas2021PoliziaRuntimeFiles,
    "/api/spese/opencivitas-2021-rifiuti": openCivitas2021RifiutiRuntimeFiles,
    "/api/spese/opencivitas-2021-sociale-asili": openCivitas2021SocialeAsiliRuntimeFiles,
    "/api/spese/opencivitas-2021-viabilita": openCivitas2021ViabilitaRuntimeFiles,
    "/api/spese/opencivitas-2022-amministrazione": openCivitas2022AmministrazioneRuntimeFiles,
    "/api/spese/opencivitas-2022-istruzione": openCivitas2022IstruzioneRuntimeFiles,
    "/api/spese/opencivitas-2022-polizia": openCivitas2022PoliziaRuntimeFiles,
    "/api/spese/opencivitas-2022-rifiuti": openCivitas2022RifiutiRuntimeFiles,
    "/api/spese/opencivitas-2022-sociale-asili": openCivitas2022SocialeAsiliRuntimeFiles,
    "/api/spese/opencivitas-2022-viabilita": openCivitas2022ViabilitaRuntimeFiles,
    "/app/api/spese/comuni!(/**)": [...siopeMunicipalRuntimeFiles, ...openCivitas2022RuntimeFiles],
    "/api/spese/comuni/distribuzione": siopeMunicipalRuntimeFiles,
    "/api/spese/comuni/fabbisogni": openCivitas2022RuntimeFiles,
    "/api/entrate/comuni": [...siopeMunicipalRuntimeFiles, ...siopeReceiptsRuntimeFiles],
    "/api/controlli/spesa-comuni": openCivitas2022RuntimeFiles,
    "/api/comuni/search": siopeMunicipalRuntimeFiles,
    "/api/dvns-index/punto": siopeMunicipalRuntimeFiles,
    "/api/debito": publicDebtRuntimeFiles,
    "/api/documenti": ["src/data/generated/documenti-declassificati.json"],
    "/api/edilizia/permessi-costruire": istatPermessiCostruireRuntimeFiles,
    "/api/appalti/consip": consipOrdiniRuntimeFiles,
    "/api/finanza-pubblica/conti-pa": eurostatGovMainRuntimeFiles,
    "/api/incarichi/territori": consulentiRegionaliRuntimeFiles,
    "/api/parlamento": parliamentRuntimeFiles,
    "/api/spese/cofog": eurostatCofogRuntimeFiles,
    "/api/spese/istat-cofog": istatCofogRuntimeFiles,
    "/api/spese/istat-epea": istatEpeaRuntimeFiles,
    "/api/spese/poverta-assoluta": istatPovertaAssolutaRuntimeFiles,
    "/api/spese/poverta-relativa": istatPovertaRelativaRuntimeFiles,
    "/app/api/spese/sanita!(/**)": ssnCceRuntimeFiles,
    "/api/spese/stato/legge-bilancio": budgetLawRuntimeFiles,
    "/api/territori/bes-economico": istatBesEconomicoRuntimeFiles,
    "/api/territori/bes-salute": istatBesSaluteRuntimeFiles,
    "/api/territori/bes-istruzione": istatBesIstruzioneRuntimeFiles,
    "/api/territori/fisco": cptRegionalFiscalRuntimeFiles,
    "/app/api/territori/irpef!(/**|-*)": mefIrpefRuntimeFiles,
    "/api/territori/irpef-dettaglio": mefIrpefDettaglioRuntimeFiles,
    "/api/tributi/iva": mefIvaRuntimeFiles,
    "/api/tributi/tax-gap": mefTaxGapNazionaleRuntimeFiles,
    "/api/tributi/taxag": eurostatTaxagRuntimeFiles,
    "/api/politici/**": politiciRuntimeFiles,
    "/app/politici!(/**)": politiciRuntimeFiles,
    "/app/politici/foto/\\[id\\]!(/**)": politiciRuntimeFiles,
    "/politici/europa": ["src/data/generated/politici-eurodeputati-it.json"],
    // Exact match: the aid page and its API must not inherit the 6 MB company atlas.
    "/app/imprese!(/**)": [...companyAtlasRuntimeFiles, ...istatTurnoverRuntimeFiles],
    "/app/imprese/aiuti-di-stato!(/**)": rnaAiutiStatoRuntimeFiles,
    "/app/istruzione!(/**)": educationAtlasRuntimeFiles,

    // Hub reads summary/search via static imports; do not use a parent include here
    // or detail routes inherit search.json into their serverless bundle.
    "/appalti/operatori/\\[ref\\]": [
      archiveBuild ? "src/data/generated/anac-operator-history/manifest.json" : "src/data/generated/anac-operator-history/*",
      "src/data/generated/anac-operator-awards-index/meta.json",
      "scripts/etl/specs/anac-operator-awards-index.source.json",
      "scripts/etl/specs/anac-cig-2007-2025.source.json",
    ],
    "/enti/*": [...entityProcurementRuntimeFiles, ...occupationEntiRuntimeFiles],
    "/app/personale-pa/conto-annuale": occupationHubRuntimeFiles,
    "/app/personale-pa/conto-annuale/\\[codice\\]": occupationDetailRuntimeFiles,
    "/app/snapshot-pages/personale-pa/conto-annuale": occupationHubRuntimeFiles,
    "/app/snapshot-pages/personale-pa/conto-annuale/\\[codice\\]": occupationDetailRuntimeFiles,
    "/app/enti!(/**)": [...siopeMunicipalSummaryRuntimeFiles, ...siopeNonMunicipalRuntimeFiles],
    "/app/enti/\\[codice\\]!(/**)": [
      ...childcareRuntimeFiles,
      ...municipalityProfileRuntimeFiles,
      ...siopeMunicipalRuntimeFiles,
      ...siopeReceiptsRuntimeFiles,
      ...siopeNonMunicipalRuntimeFiles,
      ...mefIrpefRuntimeFiles,
      ...openCivitas2022RuntimeFiles,
      ...mantovaOfficesRuntimeFiles,
    ],
    // /comuni opens ANAC shards by IPA hash; without an include Vercel omits them
    // and the dossier surfaces "shard assente" for large cities such as Roma.
    "/comuni": [
      ...entityProcurementRuntimeFiles,
      ...comuniAnagrafeRuntimeFiles,
      "src/data/generated/mim-school-services-municipal.json",
      ...childcareRuntimeFiles,
    ],
    "/app/comuni": [
      ...entityProcurementRuntimeFiles,
      ...comuniAnagrafeRuntimeFiles,
      "src/data/generated/mim-school-services-municipal.json",
      ...childcareRuntimeFiles,
    ],
    "/app/comuni!(/**)": [
      ...siopeMunicipalRuntimeFiles,
      ...siopeReceiptsRuntimeFiles,
      ...mefIrpefRuntimeFiles,
      ...openCivitas2022RuntimeFiles,
    ],
    "/app/comuni/anagrafe/\\[ente\\]": [
      ...comuniAnagrafeRuntimeFiles,
      ...siopeMunicipalRuntimeFiles,
    ],
    "/app/comuni/confronta!(/**)": [
      ...comuniAnagrafeRuntimeFiles,
      ...siopeMunicipalRuntimeFiles,
      ...siopeReceiptsRuntimeFiles,
      ...mefIrpefRuntimeFiles,
      ...openCivitas2022RuntimeFiles,
      ...openCivitas2022AmministrazioneRuntimeFiles,
      ...openCivitas2022IstruzioneRuntimeFiles,
      ...openCivitas2022PoliziaRuntimeFiles,
      ...openCivitas2022RifiutiRuntimeFiles,
      ...openCivitas2022SocialeAsiliRuntimeFiles,
      ...openCivitas2022ViabilitaRuntimeFiles,
    ],
    "/app/snapshot-pages/comuni/confronta/\\[codice\\]": [
      ...comuniAnagrafeRuntimeFiles,
      ...siopeMunicipalRuntimeFiles,
      ...siopeReceiptsRuntimeFiles,
      ...mefIrpefRuntimeFiles,
      ...openCivitas2022RuntimeFiles,
      ...openCivitas2022AmministrazioneRuntimeFiles,
      ...openCivitas2022IstruzioneRuntimeFiles,
      ...openCivitas2022PoliziaRuntimeFiles,
      ...openCivitas2022RifiutiRuntimeFiles,
      ...openCivitas2022SocialeAsiliRuntimeFiles,
      ...openCivitas2022ViabilitaRuntimeFiles,
    ],
    "/snapshot-pages/comuni/*": [
      ...entityProcurementRuntimeFiles,
      "src/data/generated/mim-school-services-municipal.json",
      ...childcareRuntimeFiles,
      ...siopeMunicipalRuntimeFiles,
      ...siopeReceiptsRuntimeFiles,
      ...mefIrpefRuntimeFiles,
      ...openCivitas2022RuntimeFiles,
    ],
    "/enti/*/appalti": [...entityProcurementRuntimeFiles, ...siopeMunicipalRuntimeFiles],
    "/enti/*/appalti/confronti": [
      "src/data/generated/anac-procurement-peers/*",
      "scripts/etl/specs/anac-procurement-peers.source.json",
      "src/data/generated/anac-entity-procurement-page/meta.json",
      "src/data/generated/anac-procurement-cpv/meta.json",
      "scripts/etl/specs/anac-procurement-cpv.source.json",
      "src/data/generated/istat-municipality-geography.json",
    ],
    "/dati/\\[dataset\\]": integratedSourceRuntimeFiles,
    "/snapshot-pages/dati/*": integratedSourceRuntimeFiles,
    "/api/dati/\\[dataset\\]": integratedSourceRuntimeFiles,
    "/pnrr": integratedSourceRuntimeFilesWithoutRows,
    "/api/pnrr/progetti": integratedSourceRuntimeFilesWithoutRows,
    "/fonti/copertura": integratedSourceRuntimeFilesWithoutRows,
    "/fonti/catalogo": integratedSourceRuntimeFilesWithoutRows,
    "/api/fonti/catalogo": integratedSourceRuntimeFilesWithoutRows,
    "/api/tributi/vat-gap": euVatGapItalyRuntimeFiles,
    "/api/territori/bes-lavoro": istatBesLavoroRuntimeFiles,
    "/api/territori/bes-relazioni": istatBesRelazioniRuntimeFiles,
    "/api/territori/bes-politica": istatBesPoliticaRuntimeFiles,
    "/api/territori/bes-sicurezza": istatBesSicurezzaRuntimeFiles,
    "/api/territori/bes-paesaggio": istatBesPaesaggioRuntimeFiles,
    "/api/territori/bes-servizi": istatBesServiziRuntimeFiles,
    "/api/territori/bes-ambiente": istatBesAmbienteRuntimeFiles,
    "/api/territori/bes-innovazione": istatBesInnovazioneRuntimeFiles,
    "/api/territori/poverta-soglia-assoluta": istatPovertaSogliaAssolutaRuntimeFiles,
    "/api/territori/poverta-soglia-relativa": istatPovertaSogliaRelativaRuntimeFiles,
    "/api/territori/poverta-regioni": istatPovertaRegioniRuntimeFiles,
    "/api/spese/arope": eurostatAropeRuntimeFiles,
    "/analisi/immobili-italia-2026": [
      "src/data/generated/ade-immobili-italia-2026.data.json",
      "src/data/generated/ade-immobili-italia-2026.meta.json",
      ...adeImmobiliEditorialRuntimeFiles,
    ],
    "/poverta": [
      ...istatPovertaRegioniRuntimeFiles,
      ...istatPovertaSogliaAssolutaRuntimeFiles,
      ...istatPovertaSogliaRelativaRuntimeFiles,
      ...eurostatAropeRuntimeFiles,
    ],
    "/app/poverta!(/**)": [
      ...istatPovertaAssolutaRuntimeFiles,
      ...istatPovertaRelativaRuntimeFiles,
    ],
    "/app/api/assistant!(/**)": [
      ...istatBesLavoroRuntimeFiles,
      ...euVatGapItalyRuntimeFiles,
      ...istatBesRelazioniRuntimeFiles,
      ...istatBesPoliticaRuntimeFiles,
      ...istatBesSicurezzaRuntimeFiles,
      ...istatBesPaesaggioRuntimeFiles,
      ...istatBesServiziRuntimeFiles,
      ...istatBesAmbienteRuntimeFiles,
      ...istatBesInnovazioneRuntimeFiles,
      ...istatPovertaSogliaAssolutaRuntimeFiles,
      ...istatPovertaSogliaRelativaRuntimeFiles,
      ...istatPovertaRegioniRuntimeFiles,
      ...eurostatAropeRuntimeFiles,
      ...childcareRuntimeFiles,
      ...naspiRuntimeFiles,
      ...assegnoUnicoRuntimeFiles,
      ...integrazioniSalarialiRuntimeFiles,
      ...cigFondiSolidarietaRuntimeFiles,
      ...rnaAiutiStatoRuntimeFiles,
      ...inlVigilanzaRuntimeFiles,
      ...aifaSpesaConsumiRuntimeFiles,
      ...pensionsRuntimeFiles,
      ...openCivitas2015RuntimeFiles,
      ...openCivitas2016RuntimeFiles,
      ...openCivitas2017RuntimeFiles,
      ...openCivitas2018AmministrazioneRuntimeFiles,
      ...openCivitas2018IstruzioneRuntimeFiles,
      ...openCivitas2018PoliziaRuntimeFiles,
      ...openCivitas2018RifiutiRuntimeFiles,
      ...openCivitas2018SocialeAsiliRuntimeFiles,
      ...openCivitas2018ViabilitaRuntimeFiles,
      ...openCivitas2019AmministrazioneRuntimeFiles,
      ...openCivitas2019IstruzioneRuntimeFiles,
      ...openCivitas2019PoliziaRuntimeFiles,
      ...openCivitas2019RifiutiRuntimeFiles,
      ...openCivitas2019SocialeAsiliRuntimeFiles,
      ...openCivitas2019ViabilitaRuntimeFiles,
      ...mcpMigratedSnapshotRuntimeFiles,
    ],
    "/api/assistant/chat": [
      ...manovraMcpRuntimeFiles,
      ...istatBesLavoroRuntimeFiles,
      ...euVatGapItalyRuntimeFiles,
      ...istatBesRelazioniRuntimeFiles,
      ...istatBesPoliticaRuntimeFiles,
      ...istatBesSicurezzaRuntimeFiles,
      ...istatBesPaesaggioRuntimeFiles,
      ...istatBesServiziRuntimeFiles,
      ...istatBesAmbienteRuntimeFiles,
      ...istatBesInnovazioneRuntimeFiles,
      ...istatPovertaSogliaAssolutaRuntimeFiles,
      ...istatPovertaSogliaRelativaRuntimeFiles,
      ...istatPovertaRegioniRuntimeFiles,
      ...eurostatAropeRuntimeFiles,
      ...childcareRuntimeFiles,
      ...naspiRuntimeFiles,
      ...assegnoUnicoRuntimeFiles,
      ...integrazioniSalarialiRuntimeFiles,
      ...cigFondiSolidarietaRuntimeFiles,
      ...rnaAiutiStatoRuntimeFiles,
      ...inlVigilanzaRuntimeFiles,
      ...aifaSpesaConsumiRuntimeFiles,
      ...pensionsRuntimeFiles,
      ...openCivitas2015RuntimeFiles,
      ...openCivitas2016RuntimeFiles,
      ...openCivitas2017RuntimeFiles,
      ...openCivitas2018AmministrazioneRuntimeFiles,
      ...openCivitas2018IstruzioneRuntimeFiles,
      ...openCivitas2018PoliziaRuntimeFiles,
      ...openCivitas2018RifiutiRuntimeFiles,
      ...openCivitas2018SocialeAsiliRuntimeFiles,
      ...openCivitas2018ViabilitaRuntimeFiles,
      ...openCivitas2019AmministrazioneRuntimeFiles,
      ...openCivitas2019IstruzioneRuntimeFiles,
      ...openCivitas2019PoliziaRuntimeFiles,
      ...openCivitas2019RifiutiRuntimeFiles,
      ...openCivitas2019SocialeAsiliRuntimeFiles,
      ...openCivitas2019ViabilitaRuntimeFiles,
      ...mcpMigratedSnapshotRuntimeFiles,
    ],
    "/api/mcp": [
      ...manovraMcpRuntimeFiles,
      ...integratedSourceRuntimeFilesWithoutRows,
      ...operatorCatalogRuntimeFiles,
      ...istatBesLavoroRuntimeFiles,
      ...euVatGapItalyRuntimeFiles,
      ...istatBesRelazioniRuntimeFiles,
      ...istatBesPoliticaRuntimeFiles,
      ...istatBesSicurezzaRuntimeFiles,
      ...istatBesPaesaggioRuntimeFiles,
      ...istatBesServiziRuntimeFiles,
      ...istatBesAmbienteRuntimeFiles,
      ...istatBesInnovazioneRuntimeFiles,
      ...istatPovertaSogliaAssolutaRuntimeFiles,
      ...istatPovertaSogliaRelativaRuntimeFiles,
      ...istatPovertaRegioniRuntimeFiles,
      ...eurostatAropeRuntimeFiles,
      ...childcareRuntimeFiles,
      ...naspiRuntimeFiles,
      ...assegnoUnicoRuntimeFiles,
      ...integrazioniSalarialiRuntimeFiles,
      ...cigFondiSolidarietaRuntimeFiles,
      ...rnaAiutiStatoRuntimeFiles,
      ...inlVigilanzaRuntimeFiles,
      ...aifaSpesaConsumiRuntimeFiles,
      ...pensionsRuntimeFiles,
      ...openCivitas2015RuntimeFiles,
      ...openCivitas2016RuntimeFiles,
      ...openCivitas2017RuntimeFiles,
      ...openCivitas2018AmministrazioneRuntimeFiles,
      ...openCivitas2018IstruzioneRuntimeFiles,
      ...openCivitas2018PoliziaRuntimeFiles,
      ...openCivitas2018RifiutiRuntimeFiles,
      ...openCivitas2018SocialeAsiliRuntimeFiles,
      ...openCivitas2018ViabilitaRuntimeFiles,
      ...openCivitas2019AmministrazioneRuntimeFiles,
      ...openCivitas2019IstruzioneRuntimeFiles,
      ...openCivitas2019PoliziaRuntimeFiles,
      ...openCivitas2019RifiutiRuntimeFiles,
      ...openCivitas2019SocialeAsiliRuntimeFiles,
      ...openCivitas2019ViabilitaRuntimeFiles,
      ...mcpMigratedSnapshotRuntimeFiles,
    ],
  },
};

if (supabaseBuild) {
  for (const [route, files] of Object.entries(nextConfig.outputFileTracingIncludes ?? {})) {
    nextConfig.outputFileTracingIncludes![route] = files.filter(
      (file) => !file.startsWith("src/data/generated/integrated/rows/"),
    );
  }
}

export default nextConfig;
