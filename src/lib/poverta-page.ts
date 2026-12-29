import "server-only";

import {
  istatPovertaData,
  istatPovertaMetadata,
  queryIstatPovertaAssoluta,
} from "@/lib/istat-poverta-snapshot";
import {
  istatPovertaRelativaData,
  istatPovertaRelativaMetadata,
} from "@/lib/istat-poverta-relativa-snapshot";
import {
  istatPovertaSogliaAssolutaData,
  istatPovertaSogliaAssolutaMetadata,
} from "@/lib/istat-poverta-soglia-assoluta-snapshot";
import {
  istatPovertaSogliaRelativaData,
  istatPovertaSogliaRelativaMetadata,
} from "@/lib/istat-poverta-soglia-relativa-snapshot";
import {
  eurostatAropeData,
  eurostatAropeMetadata,
} from "@/lib/eurostat-arope-snapshot";
import { istatPovertaRegioniData, istatPovertaRegioniMetadata } from "@/lib/istat-poverta-regioni-snapshot";
import { REGION_NAME_BY_ISTAT_CODE } from "@/lib/italy-regions";
import type { IstatPovertaData, IstatPovertaMetadata } from "@/lib/data/istat-poverta-contract";

/**
 * Vista di pagina per la povertà: aggrega, non reinventa.
 *
 * Due scelte editoriali sono codificate qui invece di essere lasciate al markup:
 *
 * - **le due famiglie restano separate**. Assoluta e relativa sono entrambe
 *   percentuali di famiglie, quindi starebbero sullo stesso asse, ma misurano cose
 *   diverse e gli insiemi non sono annidati. La vista non produce mai un totale, una
 *   differenza fra le due, né una struttura che inviti a sovrapporle;
 * - **le ripartizioni escludono i compositi**. Nord e Mezzogiorno esistono nella
 *   fonte come aggregazioni di ripartizioni che sono già in tabella: elencarli
 *   accanto alle loro parti sarebbe un doppio conteggio visivo. Vengono dichiarati,
 *   non mostrati in riga;
 * - **la soglia monetaria resta un contesto separato**. È un importo mensile in
 *   euro, non un’incidenza: non si somma né si confronta con le percentuali sopra.
 * - **AROPE resta un contesto separato**. È l’indicatore composito Europa 2030
 *   (Eurostat ilc_peps01n), non la povertà assoluta né quella relativa ISTAT.
 */

const TENTHS = 10;

/** Fixed profile with complete regional coverage in the latest absolute-threshold year. */
const THRESHOLD_HOUSEHOLD_TYPOLOGY = "40";
const THRESHOLD_MUNICIPALITY_SIZE = "INH_OTH_UN5000";
/** The two households shown on the page, both published for every region in small and medium towns. */
const PROFILI = [
  { code: THRESHOLD_HOUSEHOLD_TYPOLOGY, nome: "Una persona sola fra 30 e 59 anni" },
  { code: "70", nome: "Due adulti fra 30 e 59 anni con due figli fra 11 e 17" },
] as const;
const COMUNI = [
  { code: THRESHOLD_MUNICIPALITY_SIZE, nome: "Comuni fino a 50.000 abitanti" },
  { code: "MET_AR_INH_GE50001", nome: "Periferie metropolitane e comuni più grandi" },
  { code: "2", nome: "Centro delle aree metropolitane" },
] as const;
/** Region codes of the poverty survey, matched to the usual ISTAT ones and listed from north to south. */
const CODICI_ISTAT: Readonly<Record<string, keyof typeof REGION_NAME_BY_ISTAT_CODE>> = {
  ITC1: "01", ITC2: "02", ITC3: "07", ITC4: "03", ITDA: "04", ITD3: "05", ITD4: "06", ITD5: "08", ITE1: "09", ITE2: "10",
  ITE3: "11", ITE4: "12", ITF1: "13", ITF2: "14", ITF3: "15", ITF4: "16", ITF5: "17", ITF6: "18", ITG1: "19", ITG2: "20",
};
function regione(code: string) {
  const istat = CODICI_ISTAT[code];
  if (!istat) throw new Error(`Povertà: regione ${code} sconosciuta`);
  // Short Italian form: the bilingual names do not fit a chart row.
  return { code, istat, label: REGION_NAME_BY_ISTAT_CODE[istat].split("/")[0] };
}

export type PovertaSeriesPoint = Readonly<{
  year: number;
  households: number | null;
  individuals: number | null;
  /** How far below the threshold poor households spend, on average, in percent. */
  intensity: number | null;
  householdsThousands: number | null;
  individualsThousands: number | null;
}>;
export type PovertaAreaRow = Readonly<{ code: string; label: string; households: number | null; individuals: number | null; householdsThousands: number | null }>;
export type PovertaRegioniView = Readonly<{
  anni: readonly number[];
  italia: readonly (number | null)[];
  /** Household rates by year; null where ISTAT does not release the figure. */
  righe: readonly Readonly<{ code: string; istat: string; label: string; valori: readonly (number | null)[] }>[];
  source: Readonly<{ landingUrl: string; observedAt: string }>;
}>;

export type PovertaFamilyView = Readonly<{
  key: "assoluta" | "relativa";
  title: string;
  /** Definizione della fonte, non una parafrasi nostra. */
  definition: string;
  datasetId: string;
  period: IstatPovertaData["period"];
  latestYear: number;
  series: readonly PovertaSeriesPoint[];
  areas: readonly PovertaAreaRow[];
  householdMeasureLabel: string;
  individualMeasureLabel: string;
  caveats: readonly string[];
  source: Readonly<{ landingUrl: string; dataflowId: string; licenseId: string; observedAt: string }>;
}>;

export type PovertaThresholdRegionRow = Readonly<{
  code: string;
  label: string;
  /** Monthly threshold in euro cents; null stays distinct from zero. */
  valueHundredths: number | null;
}>;

export type PovertaAbsoluteThresholdView = Readonly<{
  datasetId: string;
  year: number;
  householdTypology: Readonly<{ code: string; label: string }>;
  municipalitySize: Readonly<{ code: string; label: string }>;
  regions: readonly PovertaThresholdRegionRow[];
  comuni: readonly Readonly<{ code: string; nome: string }>[];
  profili: readonly Readonly<{ code: string; nome: string; righe: readonly Readonly<{ code: string; istat: string; label: string; valori: readonly (number | null)[] }>[] }>[];
  caveats: readonly string[];
  source: Readonly<{ landingUrl: string; dataflowId: string; licenseId: string; observedAt: string }>;
}>;

export type PovertaRelativeThresholdRow = Readonly<{
  code: string;
  label: string;
  valueHundredths: number;
}>;

export type PovertaRelativeThresholdView = Readonly<{
  datasetId: string;
  year: number;
  excludedYear: number;
  excludedYearReason: string;
  rows: readonly PovertaRelativeThresholdRow[];
  /** Every published year, oldest first, with one value per household size. */
  serie: readonly Readonly<{ year: number; valori: readonly number[] }>[];
  caveats: readonly string[];
  source: Readonly<{ landingUrl: string; dataflowId: string; licenseId: string; observedAt: string }>;
}>;

export type PovertaAropeRow = Readonly<{
  year: number;
  rateTenths: number;
  personsThousands: number;
}>;

export type PovertaAropeView = Readonly<{
  datasetId: string;
  latestYear: number;
  definitionNote: string;
  rows: readonly PovertaAropeRow[];
  caveats: readonly string[];
  source: Readonly<{ landingUrl: string; dataflowId: string; licenseId: string; observedAt: string }>;
}>;

export type PovertaPageView = Readonly<{
  families: readonly PovertaFamilyView[];
  /** Ripartizioni escluse dalle tabelle perché contengono già le altre righe. */
  excludedComposites: readonly Readonly<{ code: string; label: string }>[];
  regioni: PovertaRegioniView;
  absoluteThreshold: PovertaAbsoluteThresholdView;
  relativeThreshold: PovertaRelativeThresholdView;
  arope: PovertaAropeView;
  latestYear: number;
}>;

function value(tenths: number | null): number | null {
  return tenths === null ? null : tenths / TENTHS;
}

function buildFamily(
  key: "assoluta" | "relativa",
  title: string,
  definition: string,
  data: IstatPovertaData,
  metadata: IstatPovertaMetadata,
): PovertaFamilyView {
  const token = key === "assoluta" ? "POVASS" : "POVREL";
  const householdRate = `INCID_${token}_FAM`;
  const individualRate = `INCID_${token}_INDIV`;
  const byCell = new Map(
    data.observations.map((row) => [`${row.measure}/${row.territory}/${row.year}`, row.valueTenths]),
  );
  const latestYear = data.period.to;

  const series: PovertaSeriesPoint[] = [];
  for (let year = data.period.from; year <= data.period.to; year += 1) {
    series.push({
      year,
      households: value(byCell.get(`${householdRate}/IT/${year}`) ?? null),
      individuals: value(byCell.get(`${individualRate}/IT/${year}`) ?? null),
      intensity: value(byCell.get(`INTENS_${token}_FAM/IT/${year}`) ?? null),
      householdsThousands: value(byCell.get(`FAM_${token}_VAL/IT/${year}`) ?? null),
      individualsThousands: value(byCell.get(`INDIV_${token}_VAL/IT/${year}`) ?? null),
    });
  }

  // Solo le ripartizioni che partizionano davvero: i compositi restano fuori.
  const areas = data.territories
    .filter((territory) => territory.kind === "macro")
    .map((territory) => ({
      code: territory.code,
      label: territory.label,
      households: value(byCell.get(`${householdRate}/${territory.code}/${latestYear}`) ?? null),
      individuals: value(byCell.get(`${individualRate}/${territory.code}/${latestYear}`) ?? null),
      householdsThousands: value(byCell.get(`FAM_${token}_VAL/${territory.code}/${latestYear}`) ?? null),
    }));

  const measures = new Map(data.measures.map((measure) => [measure.code, measure.label]));
  return {
    key,
    title,
    definition,
    datasetId: data.datasetId,
    period: data.period,
    latestYear,
    series,
    areas,
    householdMeasureLabel: measures.get(householdRate) ?? householdRate,
    individualMeasureLabel: measures.get(individualRate) ?? individualRate,
    caveats: data.caveats,
    source: {
      landingUrl: metadata.source.landingUrl,
      dataflowId: metadata.source.dataflowId,
      licenseId: metadata.source.licenseId,
      observedAt: metadata.observedAt,
    },
  };
}

function buildAbsoluteThreshold(): PovertaAbsoluteThresholdView {
  const data = istatPovertaSogliaAssolutaData;
  const metadata = istatPovertaSogliaAssolutaMetadata;
  const year = data.period.to;
  const householdTypology = data.householdTypologies.find((item) => item.code === THRESHOLD_HOUSEHOLD_TYPOLOGY);
  const municipalitySize = data.municipalitySizes.find((item) => item.code === THRESHOLD_MUNICIPALITY_SIZE);
  if (!householdTypology || !municipalitySize) {
    throw new Error("Profilo di soglia assoluta non trovato nello snapshot.");
  }

  const byTerritory = new Map(
    data.observations
      .filter((row) =>
        row.year === year
        && row.householdTypology === THRESHOLD_HOUSEHOLD_TYPOLOGY
        && row.municipalitySize === THRESHOLD_MUNICIPALITY_SIZE)
      .map((row) => [row.territory, row.valueHundredths]),
  );

  const regions = data.territories
    .filter((territory) => territory.kind === "regione")
    .map((territory) => ({
      code: territory.code,
      label: territory.label,
      valueHundredths: byTerritory.has(territory.code) ? (byTerritory.get(territory.code) ?? null) : null,
    }));

  if (regions.length !== 20) {
    throw new Error("La soglia assoluta deve elencare le 20 regioni nell’ordine della fonte.");
  }
  if (regions.some((row) => row.valueHundredths === null)) {
    throw new Error("Il profilo di contesto della soglia assoluta deve avere copertura regionale completa.");
  }

  const celle = new Map(
    data.observations.filter((row) => row.year === year).map((row) => [`${row.householdTypology}/${row.municipalitySize}/${row.territory}`, row.valueHundredths]),
  );
  const profili = PROFILI.map(({ code, nome }) => ({
    code,
    nome,
    righe: Object.keys(CODICI_ISTAT).map((region) => ({ ...regione(region), valori: COMUNI.map((comune) => celle.get(`${code}/${comune.code}/${region}`) ?? null) })),
  }));
  if (profili.some((profilo) => profilo.righe.some((riga) => riga.valori[0] === null))) {
    throw new Error("Soglia assoluta: manca una regione nei comuni fino a 50.000 abitanti.");
  }

  return {
    datasetId: data.datasetId,
    year,
    comuni: COMUNI,
    profili,
    householdTypology: { code: householdTypology.code, label: householdTypology.label },
    municipalitySize: { code: municipalitySize.code, label: municipalitySize.label },
    regions,
    caveats: data.caveats,
    source: {
      landingUrl: metadata.source.landingUrl,
      dataflowId: metadata.source.dataflowId,
      licenseId: metadata.source.licenseId,
      observedAt: metadata.source.acquisitionDate,
    },
  };
}

function buildRelativeThreshold(): PovertaRelativeThresholdView {
  const data = istatPovertaSogliaRelativaData;
  const metadata = istatPovertaSogliaRelativaMetadata;
  const year = data.period.to;
  const byComposition = new Map(
    data.observations
      .filter((row) => row.year === year)
      .map((row) => [row.householdComposition, row.valueHundredths]),
  );
  const rows = data.householdCompositions.map((composition) => {
    const value = byComposition.get(composition.code);
    if (value === undefined) {
      throw new Error(`Soglia relativa ${year}: manca l'ampiezza ${composition.code}.`);
    }
    return { code: composition.code, label: composition.label, valueHundredths: value };
  });
  if (rows.length !== 7) {
    throw new Error("La soglia relativa deve elencare le 7 ampiezze familiari pubblicate.");
  }
  return {
    datasetId: data.datasetId,
    year,
    excludedYear: data.excludedYear,
    excludedYearReason: data.excludedYearReason,
    rows,
    serie: [...new Set(data.observations.map((row) => row.year))].sort((a, b) => a - b).map((anno) => ({
      year: anno,
      valori: data.householdCompositions.map((composition) => {
        const cella = data.observations.find((row) => row.year === anno && row.householdComposition === composition.code);
        if (!cella) throw new Error(`Soglia relativa ${anno}: manca l'ampiezza ${composition.code}.`);
        return cella.valueHundredths;
      }),
    })),
    caveats: data.caveats,
    source: {
      landingUrl: metadata.source.landingUrl,
      dataflowId: metadata.source.dataflowId,
      licenseId: metadata.source.licenseId,
      observedAt: metadata.source.acquisitionDate,
    },
  };
}

function buildRegioni(): PovertaRegioniView {
  const { observations, period, territories } = istatPovertaRegioniData;
  const celle = new Map(observations.filter((row) => row.measure === "households").map((row) => [`${row.territory}/${row.year}`, row.valueHundredths / 100]));
  const anni = Array.from({ length: period.to - period.from + 1 }, (_, i) => period.from + i);
  const serie = (code: string) => anni.map((anno) => celle.get(`${code}/${anno}`) ?? null);
  return {
    anni,
    italia: serie("IT"),
    righe: territories.filter((t) => t.kind === "region").map((t) => ({ ...regione(t.code), valori: serie(t.code) })),
    source: { landingUrl: istatPovertaRegioniMetadata.source.landingUrl, observedAt: istatPovertaRegioniMetadata.source.acquisitionDate },
  };
}

function buildArope(): PovertaAropeView {
  const data = eurostatAropeData;
  const metadata = eurostatAropeMetadata;
  const rows = data.observations.map((row) => ({
    year: row.year,
    rateTenths: row.rateTenths,
    personsThousands: row.personsThousands,
  }));
  if (rows.length !== 11) {
    throw new Error("AROPE deve elencare gli 11 anni pubblicati 2015–2025.");
  }
  return {
    datasetId: data.datasetId,
    latestYear: data.period.to,
    definitionNote: data.definitionNote,
    rows,
    caveats: data.caveats,
    source: {
      landingUrl: metadata.source.landingUrl,
      dataflowId: metadata.source.dataflowId,
      licenseId: metadata.source.licenseId,
      observedAt: metadata.source.acquisitionDate,
    },
  };
}

export function buildPovertaPageView(): PovertaPageView {
  const assoluta = buildFamily(
    "assoluta",
    "Povertà assoluta",
    "Famiglie la cui spesa mensile è inferiore al valore di un paniere di beni e servizi considerati essenziali.",
    istatPovertaData,
    istatPovertaMetadata,
  );
  const relativa = buildFamily(
    "relativa",
    "Povertà relativa",
    "Famiglie la cui spesa per consumi è inferiore a una soglia calcolata sulla spesa media delle famiglie italiane.",
    istatPovertaRelativaData,
    istatPovertaRelativaMetadata,
  );

  const excludedComposites = istatPovertaData.territories
    .filter((territory) => territory.kind === "composite")
    .map((territory) => ({ code: territory.code, label: territory.label }));

  return {
    families: [assoluta, relativa],
    excludedComposites,
    regioni: buildRegioni(),
    absoluteThreshold: buildAbsoluteThreshold(),
    relativeThreshold: buildRelativeThreshold(),
    arope: buildArope(),
    latestYear: assoluta.latestYear,
  };
}

/** Riesporta la query per gli smoke test della pagina. */
export { queryIstatPovertaAssoluta };
