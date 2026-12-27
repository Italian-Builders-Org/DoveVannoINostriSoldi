import { consulentiSnapshot } from "@/lib/consulenti-snapshot";
import { anacCigSnapshot } from "@/lib/anac-cig-snapshot";
import { cptRegionalFiscalSnapshot } from "@/lib/cpt-regional-fiscal-snapshot";
import { inpsCivilInvaliditySnapshot } from "@/lib/inps-invalidity-snapshot";
import { consipOrdiniData } from "@/lib/consip-ordini-snapshot";
import { eurostatCofogData } from "@/lib/eurostat-cofog-snapshot";
import { eurostatGovMainData } from "@/lib/eurostat-gov-main-snapshot";
import { inpsNaspiData } from "@/lib/inps-naspi-snapshot";
import { inpsAssegnoUnicoData } from "@/lib/inps-assegno-unico-snapshot";
import { inpsIntegrazioniSalarialiData } from "@/lib/inps-integrazioni-salariali-snapshot";
import { inpsCigFondiSolidarietaData } from "@/lib/inps-cig-fondi-solidarieta-snapshot";
import { rnaAiutiStatoData } from "@/lib/rna-aiuti-stato-snapshot";
import { inlVigilanzaData } from "@/lib/inl-vigilanza-snapshot";
import { aifaSpesaConsumiData } from "@/lib/aifa-spesa-consumi-snapshot";
import { mefIrpefDettaglioData } from "@/lib/mef-irpef-dettaglio-snapshot";
import { mefIvaMetadata } from "@/lib/mef-iva-snapshot";
import { euVatGapItalyData } from "@/lib/eu-vat-gap-italy-snapshot";
import { istatPermessiCostruireData } from "@/lib/istat-permessi-costruire-snapshot";
import { istatCofogData } from "@/lib/istat-cofog-snapshot";
import { istatEpeaMetadata } from "@/lib/istat-epea-snapshot";
import { istatPovertaData } from "@/lib/istat-poverta-snapshot";
import { istatPovertaRelativaData } from "@/lib/istat-poverta-relativa-snapshot";
import { istatPovertaSogliaAssolutaData } from "@/lib/istat-poverta-soglia-assoluta-snapshot";
import { istatPovertaSogliaRelativaData } from "@/lib/istat-poverta-soglia-relativa-snapshot";
import { istatPovertaRegioniData } from "@/lib/istat-poverta-regioni-snapshot";
import { eurostatAropeData } from "@/lib/eurostat-arope-snapshot";
import { istatBesData } from "@/lib/istat-bes-snapshot";
import { istatPensionsSnapshot } from "@/lib/istat-pensions-snapshot";
import { mefParticipationsSnapshot } from "@/lib/mef-participations-snapshot";
import { openCivitasSnapshot } from "@/lib/opencivitas-snapshot";
import { openCoesioneSnapshot } from "@/lib/opencoesione-snapshot";
import { parliamentSnapshot } from "@/lib/parliament-snapshot";
import parliamentManifest from "@/data/generated/parliament-source-manifest.json";
import pcmMetadata from "@/data/generated/pcm-financial-2024.meta.json";
import { siopeMunicipalSnapshot } from "@/lib/siope-snapshot";
import { getSiopeMunicipalReceiptsSnapshot } from "@/lib/siope-receipts";
import { siopeReceiptsPeriod } from "@/lib/data/siope-receipts-contract";
import { MEF_IRPEF_SOURCE } from "@/lib/data/mef-irpef-source";
import { PNRR_CHILDCARE_SOURCE } from "@/lib/data/pnrr-childcare-source";
import type { SourceId } from "@/lib/data/source-policy";
import { getPublicDebtSnapshot } from "@/lib/public-debt";
import { eurostatHicpData } from "@/lib/eurostat-hicp-snapshot";
import { eurostatGdpData } from "@/lib/eurostat-gdp-snapshot";
import { mefTaxGapNazionaleData } from "@/lib/mef-tax-gap-nazionale-snapshot";
import { eurostatTaxagData } from "@/lib/eurostat-taxag-snapshot";
import { eurostatShaHealthData } from "@/lib/eurostat-sha-health-snapshot";
import { oecdTaxingWagesData } from "@/lib/oecd-taxing-wages-snapshot";
import { getGovernmentScorecardSourceSummary } from "@/lib/government-scorecard-governments";

export type SourceLatestData =
  | { kind: "date"; value: string }
  | { kind: "period"; label: string }
  | null;

function dated(value: string | null): SourceLatestData {
  return value ? { kind: "date", value } : null;
}

/* A null value means that the adapter discovers the latest release at request
   time. Annual periods remain periods: they must not be converted into an
   invented day just to reuse date formatting. */
const exhaustiveLatestDataBySlug = {
  ameco: (() => {
    const source = getGovernmentScorecardSourceSummary();
    return {
      kind: "period" as const,
      label: `osservati ${source.observedThrough} · previsioni escluse ${source.forecastFrom}-${source.forecastThrough}`,
    };
  })(),
  "governi-presidenza": { kind: "period", label: "governo in carica dal 2022" },
  bancaditalia: { kind: "date", value: getPublicDebtSnapshot().stock.referenceDate },
  eurostat: { kind: "period", label: String(getPublicDebtSnapshot().annualInterest.referenceYear) },
  "eurostat-hicp": {
    kind: "period",
    label: `IPCA Italia ${eurostatHicpData.period.total.to}; divisioni e confronto ${eurostatHicpData.period.divisions}`,
  },
  "eurostat-gdp": {
    kind: "period",
    label: `PIL Italia ${eurostatGdpData.period.quarterly.from}/${eurostatGdpData.period.quarterly.to}; annuale ${eurostatGdpData.period.annual.from}-${eurostatGdpData.period.annual.to}`,
  },
  "oecd-taxing-wages": {
    kind: "period",
    label: `Taxing Wages Italia ${oecdTaxingWagesData.period.from}-${oecdTaxingWagesData.period.to}; peer ${oecdTaxingWagesData.period.peersFrom}-${oecdTaxingWagesData.period.peersTo}`,
  },
  "eurostat-cofog": {
    kind: "period",
    label: `${eurostatCofogData.period.from}-${eurostatCofogData.period.to}`,
  },
  "eurostat-gov-main": {
    kind: "period",
    label: `${eurostatGovMainData.period.from}-${eurostatGovMainData.period.to}`,
  },
  "istat-cofog": {
    kind: "period",
    label: `${istatCofogData.period.from}-${istatCofogData.period.to}`,
  },
  "istat-epea": {
    kind: "period",
    label: `${istatEpeaMetadata.referencePeriod.from}-${istatEpeaMetadata.referencePeriod.to}`,
  },
  "istat-poverta": {
    kind: "period",
    label: `${istatPovertaData.period.from}-${istatPovertaData.period.to}`,
  },
  "istat-poverta-relativa": {
    kind: "period",
    label: `${istatPovertaRelativaData.period.from}-${istatPovertaRelativaData.period.to}`,
  },
  "istat-poverta-soglia-assoluta": {
    kind: "period",
    label: `${istatPovertaSogliaAssolutaData.period.from}-${istatPovertaSogliaAssolutaData.period.to}`,
  },
  "istat-poverta-soglia-relativa": {
    kind: "period",
    label: `${istatPovertaSogliaRelativaData.period.from}-${istatPovertaSogliaRelativaData.period.to} (senza ${istatPovertaSogliaRelativaData.excludedYear})`,
  },
  "istat-poverta-regioni": {
    kind: "period",
    label: `${istatPovertaRegioniData.period.from}-${istatPovertaRegioniData.period.to}`,
  },
  "eurostat-arope": {
    kind: "period",
    label: `${eurostatAropeData.period.from}-${eurostatAropeData.period.to}`,
  },
  "istat-bes-economico": {
    kind: "period",
    label: `${istatBesData.period.from}-${istatBesData.period.to}`,
  },
  "istat-bes-salute": {
    kind: "period",
    label: "2004–2024; periodo distinto per indicatore",
  },
  "istat-bes-istruzione": {
    kind: "period",
    label: "2004–2024; periodo distinto per indicatore",
  },
  "istat-bes-lavoro": {
    kind: "period",
    label: "2008–2024; periodo distinto per indicatore",
  },
  "istat-bes-relazioni": {
    kind: "period",
    label: "2011–2024; periodo distinto per indicatore",
  },
  "istat-bes-politica": {
    kind: "period",
    label: "2004–2024; periodo distinto per indicatore",
  },
  "istat-bes-sicurezza": {
    kind: "period",
    label: "2004–2023; periodo distinto per indicatore",
  },
  "istat-bes-paesaggio": {
    kind: "period",
    label: "2004–2023; periodo distinto per indicatore",
  },
  "istat-bes-servizi": {
    kind: "period",
    label: "2004–2024; periodo distinto per indicatore",
  },
  "istat-bes-ambiente": {
    kind: "period",
    label: "2004–2023; periodo distinto per indicatore",
  },
  "istat-bes-innovazione": {
    kind: "period",
    label: "2004–2023; periodo distinto per indicatore",
  },
  "inps-naspi": {
    kind: "period",
    label: `${inpsNaspiData.period.from}-${inpsNaspiData.period.to}`,
  },
  "inps-assegno-unico": {
    kind: "period",
    label: `${inpsAssegnoUnicoData.period.from}-${inpsAssegnoUnicoData.period.to} (AUU a domanda, esclusi RdC)`,
  },
  "inps-integrazioni-salariali": {
    kind: "period",
    label: `${inpsIntegrazioniSalarialiData.period.from} (lavoratori/domande/mensilità; conteggi)`,
  },
  "inps-cig-fondi-solidarieta": {
    kind: "period",
    label: `${inpsCigFondiSolidarietaData.period.from}-${inpsCigFondiSolidarietaData.period.to} (ore autorizzate)`,
  },
  "rna-aiuti-stato": {
    kind: "period",
    label: `${rnaAiutiStatoData.period.from} / ${rnaAiutiStatoData.period.to} (ultimo mese parziale)`,
  },
  "inl-vigilanza": {
    kind: "period",
    label: `${inlVigilanzaData.period.from} (ispezioni/esiti/recuperi)`,
  },
  "aifa-spesa-consumi": {
    kind: "period",
    label: `${aifaSpesaConsumiData.period.from}-${aifaSpesaConsumiData.period.to} (spesa e confezioni)`,
  },
  "mef-irpef-dettaglio": {
    kind: "period",
    label: `${mefIrpefDettaglioData.taxPeriod.from}-${mefIrpefDettaglioData.taxPeriod.to} (anni di imposta)`,
  },
  "mef-iva": {
    kind: "period",
    label: `${mefIvaMetadata.taxPeriod.from}-${mefIvaMetadata.taxPeriod.to} (anni di imposta); dichiarazioni ${mefIvaMetadata.period.from}-${mefIvaMetadata.period.to}`,
  },
  "eu-vat-gap-italy": {
    kind: "period",
    label: `${euVatGapItalyData.period.from}-${euVatGapItalyData.period.to} (2024 stima rapida)`,
  },
  "istat-permessi-costruire-2015-2025": {
    kind: "period",
    label: `${istatPermessiCostruireData.period.from}-${istatPermessiCostruireData.period.to} (tavole a.1-a.4)`,
  },
  "mef-tax-gap-nazionale": {
    kind: "period",
    label: `${mefTaxGapNazionaleData.period.from}-${mefTaxGapNazionaleData.period.to} (2022 semi-definitivo)`,
  },
  "eurostat-taxag": {
    kind: "period",
    label: `${eurostatTaxagData.period.from}-${eurostatTaxagData.period.to}`,
  },
  "eurostat-sha-health": {
    kind: "period",
    label: `${eurostatShaHealthData.period.from}-${eurostatShaHealthData.period.to} (2025 provvisorio)`,
  },
  siope: {
    kind: "period",
    label: ([
      ["incassi", getSiopeMunicipalReceiptsSnapshot()],
      ["pagamenti", siopeMunicipalSnapshot],
    ] as const).map(([label, snapshot]) => {
      const period = siopeReceiptsPeriod(snapshot);
      return `${label} ${period.year} gennaio–${snapshot.latestMonthLabel}${period.completeness === "partial" ? " · parziale" : ""}`;
    }).join("; "),
  },
  ipa: dated(siopeMunicipalSnapshot.source.ipaLastModified),
  "ipa-struttura": null,
  openbdap: null,
  opencoesione: { kind: "date", value: openCoesioneSnapshot.referenceDate },
  opencup: null,
  [PNRR_CHILDCARE_SOURCE.id]: PNRR_CHILDCARE_SOURCE.latestData,
  opencivitas: { kind: "date", value: openCivitasSnapshot.publishedAt },
  "partecipazioni-pubbliche": { kind: "date", value: mefParticipationsSnapshot.publishedAt },
  anac: { kind: "period", label: String(anacCigSnapshot.referenceYear) },
  consulenti: { kind: "period", label: `${consulentiSnapshot.latestYear} · parziale` },
  camera: {
    kind: "period",
    label: String(
      Math.max(
        ...parliamentSnapshot.chambers
          .filter((chamber) => chamber.id === "camera")
          .flatMap((chamber) => chamber.statements.map((item) => item.year)),
      ),
    ),
  },
  senato: {
    kind: "period",
    label: String(Math.max(...parliamentManifest.senato.latestDocuments.map((item) => item.year))),
  },
  pcm: { kind: "period", label: pcmMetadata.source.referencePeriod },
  inps: {
    kind: "period",
    label: `spesa ${inpsCivilInvaliditySnapshot.spending.series.at(-1)!.year} · territori ${inpsCivilInvaliditySnapshot.regionalNewPensions.years.at(-1)} · vigenti 2026`,
  },
  cpt: { kind: "period", label: String(cptRegionalFiscalSnapshot.defaultYear) },
  istat: { kind: "date", value: "2026-08-25" },
  "istat-casellario-pensioni": {
    kind: "period",
    label: `${istatPensionsSnapshot.data.period.from}-${istatPensionsSnapshot.data.period.to}`,
  },
  consip: {
    kind: "period",
    label: `${consipOrdiniData.period.from}-${consipOrdiniData.period.to}`,
  },
  [MEF_IRPEF_SOURCE.id]: MEF_IRPEF_SOURCE.latestData,
} satisfies Readonly<Record<SourceId, SourceLatestData>>;

// Public source slugs come from content data and are intentionally typed as
// strings. Keep the construction exhaustive while exposing a safe lookup map.
export const latestDataBySlug: Readonly<Record<string, SourceLatestData>> =
  exhaustiveLatestDataBySlug;
