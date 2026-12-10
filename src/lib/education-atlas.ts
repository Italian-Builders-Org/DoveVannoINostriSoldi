import "server-only";

import { join } from "node:path";
import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import type {
  EducationAtlasAddressObservation,
  EducationAtlasPathwayCode,
  EducationAtlasPathwayObservation,
  EducationAtlasRegionalObservation,
  EducationAtlasSnapshot,
  EducationAtlasSource,
  EducationSchoolType,
} from "@/lib/education-atlas-contract";

export const EDUCATION_ATLAS_ALL = "all" as const;
export type EducationAtlasSelection = typeof EDUCATION_ATLAS_ALL;

export type EducationAtlasFilters = Readonly<{
  period?: string;
  region?: string;
  schoolType?: string;
  pathway?: string;
}>;

export type EducationAtlasPoint = Readonly<{
  code: string;
  name: string;
  value: number | null;
}>;

export type EducationAtlasPathwayPoint = Readonly<{
  code: string;
  label: string;
  value: number | null;
  maleCount: number | null;
  femaleCount: number | null;
}>;

export type EducationAtlasAddressPoint = Readonly<{
  pathwayCode: string;
  pathwayLabel: string;
  addressLabel: string;
  value: number;
  maleCount: number;
  femaleCount: number;
}>;

export type EducationAtlasTrendPoint = Readonly<{
  period: string;
  periodLabel: string;
  value: number | null;
  maleCount: number | null;
  femaleCount: number | null;
}>;

export type EducationAtlasView = Readonly<{
  period: string;
  periodLabel: string;
  region: string;
  schoolType: EducationSchoolType | EducationAtlasSelection;
  pathway: string;
  selectedRegion: EducationAtlasPoint | null;
  selectedPathwayLabel: string;
  perimeterValue: number | null;
  perimeterMaleCount: number | null;
  perimeterFemaleCount: number | null;
  nationalValue: number | null;
  regionPoints: EducationAtlasPoint[];
  ranking: EducationAtlasPoint[];
  pathwayBreakdown: EducationAtlasPathwayPoint[];
  trend: EducationAtlasTrendPoint[];
  addressRanking: EducationAtlasAddressPoint[];
  sources: EducationAtlasSource[];
  sourceFiles: EducationAtlasSnapshot["sourceFiles"];
  coverage: EducationAtlasSnapshot["coverage"];
  missingRegionNames: string[];
  matchedObservationCount: number;
}>;

export type EducationAtlasDatasetQuery = Readonly<{
  dataset?: string;
  period?: string;
  region?: string;
  schoolType?: string;
  pathway?: string;
  limit?: number;
  offset?: number;
}>;

// --------------------------------------------------------------------------- //
// Strict fail-closed snapshot validator matching education-atlas-contract.ts
// --------------------------------------------------------------------------- //

const EXPECTED_PERIODS = ["202223", "202324", "202425"] as const;
const EXPECTED_REGION_CODES = [
  "01", "02", "03", "04", "05", "06", "07", "08", "09", "10",
  "11", "12", "13", "14", "15", "16", "17", "18", "19", "20",
] as const;
const EXPECTED_OBSERVED_REGION_KEY = EXPECTED_REGION_CODES.filter((c) => c !== "02" && c !== "04").join("|");
const EXPECTED_REGION_NAMES = new Map<string, string>([
  ["01", "Piemonte"], ["02", "Valle d'Aosta"], ["03", "Lombardia"], ["04", "Trentino-Alto Adige"],
  ["05", "Veneto"], ["06", "Friuli-Venezia Giulia"], ["07", "Liguria"], ["08", "Emilia-Romagna"],
  ["09", "Toscana"], ["10", "Umbria"], ["11", "Marche"], ["12", "Lazio"],
  ["13", "Abruzzo"], ["14", "Molise"], ["15", "Campania"], ["16", "Puglia"],
  ["17", "Basilicata"], ["18", "Calabria"], ["19", "Sicilia"], ["20", "Sardegna"],
]);
const EDUCATION_PATHWAY_LABELS: Record<string, string> = {
  ARTISTICO: "Artistico",
  CLASSICO: "Classico",
  ECONOMICO: "Economico",
  EUROPEO: "Europeo",
  IEFP: "IeFP",
  "INDUSTRIA E ARTIGIANATO": "Industria e artigianato",
  INTERNAZIONALE: "Internazionale",
  LINGUISTICO: "Linguistico",
  "MUSICALE E COREUTICO": "Musicale e coreutico",
  "NUOVI PROFESSIONALI": "Nuovi professionali",
  SCIENTIFICO: "Scientifico",
  "SCIENZE UMANE": "Scienze umane",
  SERVIZI: "Servizi",
  TECNOLOGICO: "Tecnologico",
};
const EXPECTED_PATHWAY_COUNT = Object.keys(EDUCATION_PATHWAY_LABELS).length;
const EXPECTED_SOURCE_PUBLISHED_AT = new Map([
  ["students|state", "2026-02-23"],
  ["students|paritaria", "2026-02-23"],
  ["registry|state", "2026-06-18"],
  ["registry|paritaria", "2026-06-18"],
]);
const EXPECTED_SOURCE_DATA_AS_OF = new Map([
  ["202223", "2023-08-31"],
  ["202324", "2024-08-31"],
  ["202425", "2025-08-31"],
]);
const EXPECTED_SOURCE_URLS = new Map([
  ["students", "https://dati.istruzione.it/opendata/opendata/catalogo/elements1/ALUSECGRADOINDSTA20242520250831.csv"],
  ["registry", "https://dati.istruzione.it/opendata/opendata/catalogo/elements1/SCUANAGRAFESTAT20242520250831.csv"],
]);
const EXPECTED_SOURCE_LANDING_URLS = new Map([
  ["students", "https://dati.istruzione.it/opendata/opendata/catalogo/elements1/?area=Studenti"],
  ["registry", "https://dati.istruzione.it/opendata/opendata/catalogo/elements1/?area=Scuole"],
]);
const SOURCE_FILE_PERIOD_STAMPS = new Map([
  ["202223", "20222320230831"],
  ["202324", "20232420240831"],
  ["202425", "20242520250831"],
]);
const EXPECTED_SOURCE_FILE_KEYS = EXPECTED_PERIODS.flatMap((period) =>
  ["state", "paritaria"].flatMap((schoolType) =>
    ["students", "registry"].map((role) => `${period}|${schoolType}|${role}`),
  ),
).join("|");
const RE_SHA256 = /^[a-f0-9]{64}$/;

const ROOT_KEYS = [
  "schemaVersion", "generatedAt", "verifiedAt", "observationType", "geographyLevel",
  "periods", "regions", "schoolTypes", "pathways", "sources", "sourceFiles",
  "regionalObservations", "pathwayObservations", "addressObservations", "coverage",
] as const;
const SOURCE_KEYS = [
  "id", "label", "url", "landingUrl", "publisher", "license", "licenseUrl",
  "publishedAt", "latestDataAsOf", "observedAt", "verifiedAt", "cadence",
  "coverage", "caveat",
] as const;
const SOURCE_FILE_KEYS = [
  "period", "schoolType", "role", "publishedAt", "dataAsOf",
  "url", "sha256", "bytes", "rows",
] as const;
const COVERAGE_ENTRY_KEYS = [
  "sourceRows", "matchedRows", "unmatchedRows", "schoolCount", "regionCount",
  "studentCount", "maleCount", "femaleCount", "addressCount",
] as const;
const REGIONAL_OBS_KEYS = [
  "period", "schoolType", "regionCode", "regionName",
  "studentCount", "maleCount", "femaleCount", "schoolCount",
] as const;
const PATHWAY_OBS_KEYS = [
  "period", "schoolType", "regionCode", "regionName",
  "pathwayCode", "pathwayLabel", "studentCount", "maleCount", "femaleCount",
] as const;
const ADDRESS_OBS_KEYS = [
  "period", "schoolType", "regionCode", "regionName",
  "pathwayCode", "pathwayLabel", "addressLabel",
  "studentCount", "maleCount", "femaleCount",
] as const;

function fail(message: string): never {
  throw new Error(`Education Atlas snapshot non valido: ${message}`);
}

function asStrictObj(value: unknown, expectedKeys: readonly string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label}: oggetto atteso`);
  const rec = value as Record<string, unknown>;
  let count = 0;
  for (const k in rec) {
    if (Object.hasOwn(rec, k)) count += 1;
  }
  if (count !== expectedKeys.length) fail(`${label}: chiavi inattese`);
  for (let i = 0; i < expectedKeys.length; i += 1) {
    if (!Object.hasOwn(rec, expectedKeys[i]!)) fail(`${label}: chiave mancante ${expectedKeys[i]}`);
  }
  return rec;
}

function nonEmptyStr(value: unknown, label: string, maxLen = 0): string {
  if (typeof value !== "string" || value.length === 0 || (maxLen > 0 && value.length > maxLen)) {
    fail(`${label}: stringa non valida`);
  }
  return value;
}

function nonNegInt(value: unknown, label: string, min = 0): number {
  if (!Number.isSafeInteger(value) || (value as number) < min) fail(`${label}: intero >= ${min} atteso`);
  return value as number;
}

function validateEducationAtlasSnapshotFast(raw: unknown): EducationAtlasSnapshot {
  const root = asStrictObj(raw, ROOT_KEYS, "root");
  if (
    root.schemaVersion !== 1 ||
    root.observationType !== "aggregate" ||
    root.geographyLevel !== "region"
  ) {
    fail("intestazione non valida");
  }
  const generatedAt = nonEmptyStr(root.generatedAt, "generatedAt");
  const verifiedAt = nonEmptyStr(root.verifiedAt, "verifiedAt");

  if (!Array.isArray(root.periods) || root.periods.length !== 3) fail("periods");
  for (let i = 0; i < 3; i += 1) {
    const p = asStrictObj(root.periods[i], ["id", "label"], `periods[${i}]`);
    if (p.id !== EXPECTED_PERIODS[i]) fail("I periodi scolastici devono essere 2022/23, 2023/24 e 2024/25");
    nonEmptyStr(p.label, `periods[${i}].label`);
  }

  if (!Array.isArray(root.regions) || root.regions.length !== 20) fail("regions");
  for (let i = 0; i < 20; i += 1) {
    const r = asStrictObj(root.regions[i], ["code", "name"], `regions[${i}]`);
    if (r.code !== EXPECTED_REGION_CODES[i]) fail("Il catalogo deve contenere le 20 regioni attese in ordine ISTAT");
    if (r.name !== EXPECTED_REGION_NAMES.get(r.code as string)) fail("Nome Regione incoerente con il codice");
  }

  if (!Array.isArray(root.schoolTypes) || root.schoolTypes.length !== 2) fail("schoolTypes");
  for (let i = 0; i < 2; i += 1) {
    const st = asStrictObj(root.schoolTypes[i], ["code", "label"], `schoolTypes[${i}]`);
    if (st.code !== "state" && st.code !== "paritaria") fail(`schoolTypes[${i}].code`);
    nonEmptyStr(st.label, `schoolTypes[${i}].label`);
  }

  if (!Array.isArray(root.pathways) || root.pathways.length < 1) fail("pathways");
  const seenPathways = new Set<string>();
  for (let i = 0; i < root.pathways.length; i += 1) {
    const pw = asStrictObj(root.pathways[i], ["code", "label"], `pathways[${i}]`);
    const code = nonEmptyStr(pw.code, `pathways[${i}].code`);
    if (!Object.hasOwn(EDUCATION_PATHWAY_LABELS, code) || EDUCATION_PATHWAY_LABELS[code] !== pw.label) {
      fail("Etichetta percorso incoerente con la tassonomia ufficiale");
    }
    seenPathways.add(code);
  }
  if (seenPathways.size !== EXPECTED_PATHWAY_COUNT) fail("Il catalogo dei percorsi contiene codici duplicati o incompleti");

  if (!Array.isArray(root.sources) || root.sources.length !== 2) fail("sources");
  const expectedSourceIds = ["students", "registry"] as const;
  for (let i = 0; i < 2; i += 1) {
    const s = asStrictObj(root.sources[i], SOURCE_KEYS, `sources[${i}]`);
    if (s.id !== expectedSourceIds[i]) fail("Le fonti devono essere studenti e anagrafe scuole");
    nonEmptyStr(s.label, `sources[${i}].label`);
    if (s.url !== EXPECTED_SOURCE_URLS.get(s.id as string)) fail("URL principale della fonte inatteso");
    if (s.landingUrl !== EXPECTED_SOURCE_LANDING_URLS.get(s.id as string)) fail("URL catalogo della fonte inatteso");
    if (s.publisher !== "Ministero dell'Istruzione e del Merito") fail("publisher");
    if (s.license !== "IODL 2.0") fail("license");
    if (typeof s.licenseUrl !== "string" || !URL.canParse(s.licenseUrl)) fail("licenseUrl");
    if (s.observedAt !== generatedAt) fail("observedAt divergente");
    if (s.verifiedAt !== verifiedAt) fail("verifiedAt divergente");
    if (s.cadence !== "annuale") fail("cadence");
    nonEmptyStr(s.coverage, `sources[${i}].coverage`);
    nonEmptyStr(s.caveat, `sources[${i}].caveat`);
    if (i === 0 && (s.publishedAt !== "2026-02-23" || s.latestDataAsOf !== "2025-08-31")) {
      fail("Provenienza dataset studenti incoerente");
    }
    if (i === 1 && (s.publishedAt !== "2026-06-18" || s.latestDataAsOf !== "2025-08-31")) {
      fail("Provenienza anagrafe scuole incoerente");
    }
  }

  if (!Array.isArray(root.sourceFiles) || root.sourceFiles.length !== 12) fail("sourceFiles");
  const fileKeys: string[] = [];
  const fileUrls = new Set<string>();
  for (let i = 0; i < 12; i += 1) {
    const f = asStrictObj(root.sourceFiles[i], SOURCE_FILE_KEYS, `sourceFiles[${i}]`);
    const period = nonEmptyStr(f.period, `sourceFiles[${i}].period`);
    const schoolType = f.schoolType;
    const role = f.role;
    if ((schoolType !== "state" && schoolType !== "paritaria") || (role !== "students" && role !== "registry")) {
      fail(`sourceFiles[${i}]`);
    }
    const stamp = SOURCE_FILE_PERIOD_STAMPS.get(period);
    if (!stamp) fail(`sourceFiles[${i}].period`);
    const filePrefix = role === "students" ? "ALUSECGRADOIND" : "SCUANAGRAFE";
    const schoolTypeSuffix = schoolType === "state" ? (role === "registry" ? "STAT" : "STA") : "PAR";
    const expectedUrl = `https://dati.istruzione.it/opendata/opendata/catalogo/elements1/${filePrefix}${schoolTypeSuffix}${stamp}.csv`;
    if (f.url !== expectedUrl) fail("URL sorgente inatteso");
    if (f.publishedAt !== EXPECTED_SOURCE_PUBLISHED_AT.get(`${role}|${schoolType}`)) fail("publishedAt incoerente");
    if (f.dataAsOf !== EXPECTED_SOURCE_DATA_AS_OF.get(period)) fail("dataAsOf incoerente");
    if (typeof f.sha256 !== "string" || !RE_SHA256.test(f.sha256)) fail("sha256");
    nonNegInt(f.bytes, "bytes", 1);
    nonNegInt(f.rows, "rows", 1);
    fileKeys.push(`${period}|${schoolType}|${role}`);
    fileUrls.add(f.url as string);
  }
  if (fileKeys.join("|") !== EXPECTED_SOURCE_FILE_KEYS || fileUrls.size !== 12) {
    fail("Inventario sourceFiles incompleto o duplicato");
  }

  // Track totals per (period, schoolType) in a single pass over all 3 observation arrays
  const bucketKey = (p: string, st: string) => `${p}|${st}`;
  const regTotals = new Map<string, { students: number; male: number; female: number; regions: Set<string> }>();
  const pwTotals = new Map<string, number>();
  const addrTotals = new Map<string, number>();
  for (const p of EXPECTED_PERIODS) {
    for (const st of ["state", "paritaria"] as const) {
      const k = bucketKey(p, st);
      regTotals.set(k, { students: 0, male: 0, female: 0, regions: new Set() });
      pwTotals.set(k, 0);
      addrTotals.set(k, 0);
    }
  }

  if (!Array.isArray(root.regionalObservations) || root.regionalObservations.length < 1) fail("regionalObservations");
  const regKeys = new Set<string>();
  const allObservedRegions = new Set<string>();
  for (let i = 0; i < root.regionalObservations.length; i += 1) {
    const r = asStrictObj(root.regionalObservations[i], REGIONAL_OBS_KEYS, `regionalObservations[${i}]`);
    const period = nonEmptyStr(r.period, "period");
    const st = r.schoolType;
    const rc = nonEmptyStr(r.regionCode, "regionCode");
    const bk = typeof st === "string" ? regTotals.get(bucketKey(period, st)) : undefined;
    if (!bk || EXPECTED_REGION_NAMES.get(rc) !== r.regionName) fail(`regionalObservations[${i}]`);
    const sc = nonNegInt(r.studentCount, "studentCount");
    const mc = nonNegInt(r.maleCount, "maleCount");
    const fc = nonNegInt(r.femaleCount, "femaleCount");
    nonNegInt(r.schoolCount, "schoolCount");
    if (sc !== mc + fc) fail(`regionalObservations[${i}]: Totale studenti non riconciliato`);
    const key = `${period}|${st}|${rc}`;
    if (regKeys.has(key)) fail(`Osservazione regionale duplicata: ${key}`);
    regKeys.add(key);
    allObservedRegions.add(rc);
    bk.students += sc;
    bk.male += mc;
    bk.female += fc;
    bk.regions.add(rc);
  }

  if (!Array.isArray(root.pathwayObservations) || root.pathwayObservations.length < 1) fail("pathwayObservations");
  const pwKeys = new Set<string>();
  for (let i = 0; i < root.pathwayObservations.length; i += 1) {
    const r = asStrictObj(root.pathwayObservations[i], PATHWAY_OBS_KEYS, `pathwayObservations[${i}]`);
    const period = nonEmptyStr(r.period, "period");
    const st = r.schoolType;
    const rc = nonEmptyStr(r.regionCode, "regionCode");
    const pc = nonEmptyStr(r.pathwayCode, "pathwayCode");
    const bk = typeof st === "string" ? bucketKey(period, st) : "";
    if (!pwTotals.has(bk) || EXPECTED_REGION_NAMES.get(rc) !== r.regionName) fail(`pathwayObservations[${i}]`);
    if (EDUCATION_PATHWAY_LABELS[pc] !== r.pathwayLabel) fail(`pathwayObservations[${i}]: Etichetta percorso incoerente`);
    const sc = nonNegInt(r.studentCount, "studentCount");
    const mc = nonNegInt(r.maleCount, "maleCount");
    const fc = nonNegInt(r.femaleCount, "femaleCount");
    if (sc !== mc + fc) fail(`pathwayObservations[${i}]: Totale percorso non riconciliato`);
    const key = `${bk}|${rc}|${pc}`;
    if (pwKeys.has(key)) fail(`Osservazione percorso duplicata: ${key}`);
    pwKeys.add(key);
    pwTotals.set(bk, pwTotals.get(bk)! + sc);
  }

  if (!Array.isArray(root.addressObservations) || root.addressObservations.length < 1) fail("addressObservations");
  const addrKeys = new Set<string>();
  for (let i = 0; i < root.addressObservations.length; i += 1) {
    const r = asStrictObj(root.addressObservations[i], ADDRESS_OBS_KEYS, `addressObservations[${i}]`);
    const period = nonEmptyStr(r.period, "period");
    const st = r.schoolType;
    const rc = nonEmptyStr(r.regionCode, "regionCode");
    const pc = nonEmptyStr(r.pathwayCode, "pathwayCode");
    const addr = nonEmptyStr(r.addressLabel, "addressLabel", 200);
    const bk = typeof st === "string" ? bucketKey(period, st) : "";
    if (!addrTotals.has(bk) || EXPECTED_REGION_NAMES.get(rc) !== r.regionName) fail(`addressObservations[${i}]`);
    if (EDUCATION_PATHWAY_LABELS[pc] !== r.pathwayLabel) fail(`addressObservations[${i}]: Etichetta percorso incoerente`);
    const sc = nonNegInt(r.studentCount, "studentCount");
    const mc = nonNegInt(r.maleCount, "maleCount");
    const fc = nonNegInt(r.femaleCount, "femaleCount");
    if (sc !== mc + fc) fail(`addressObservations[${i}]: Totale indirizzo non riconciliato`);
    const key = `${bk}|${rc}|${pc}|${addr}`;
    if (addrKeys.has(key)) fail(`Osservazione indirizzo duplicata: ${key}`);
    addrKeys.add(key);
    addrTotals.set(bk, addrTotals.get(bk)! + sc);
  }

  const cov = asStrictObj(root.coverage, [
    "expectedRegionCount", "observedRegionCount", "missingRegionCodes",
    "byPeriodSchoolType", "joinKey", "sourceGrain",
  ], "coverage");
  if (
    cov.expectedRegionCount !== 20 ||
    cov.observedRegionCount !== 18 ||
    allObservedRegions.size !== 18 ||
    cov.joinKey !== "CODICESCUOLA" ||
    cov.sourceGrain !== "CODICESCUOLA × ANNOCORSO × TIPOPERCORSO × PERCORSO × INDIRIZZO"
  ) {
    fail("coverage header");
  }
  const expectedMissing = EXPECTED_REGION_CODES.filter((c) => !allObservedRegions.has(c)).join("|");
  if (!Array.isArray(cov.missingRegionCodes) || cov.missingRegionCodes.join("|") !== expectedMissing) {
    fail("Elenco delle Regioni mancanti incoerente");
  }
  const byPS = asStrictObj(cov.byPeriodSchoolType, EXPECTED_PERIODS, "coverage.byPeriodSchoolType");
  for (const period of EXPECTED_PERIODS) {
    const pObj = asStrictObj(byPS[period], ["state", "paritaria"], `coverage.byPeriodSchoolType.${period}`);
    for (const st of ["state", "paritaria"] as const) {
      const entry = asStrictObj(pObj[st], COVERAGE_ENTRY_KEYS, `coverage.${period}.${st}`);
      const sourceRows = nonNegInt(entry.sourceRows, "sourceRows");
      const matchedRows = nonNegInt(entry.matchedRows, "matchedRows");
      const unmatchedRows = nonNegInt(entry.unmatchedRows, "unmatchedRows");
      nonNegInt(entry.schoolCount, "schoolCount");
      const regionCount = nonNegInt(entry.regionCount, "regionCount");
      const studentCount = nonNegInt(entry.studentCount, "studentCount");
      const maleCount = nonNegInt(entry.maleCount, "maleCount");
      const femaleCount = nonNegInt(entry.femaleCount, "femaleCount");
      nonNegInt(entry.addressCount, "addressCount");
      if (matchedRows !== sourceRows || unmatchedRows !== 0 || regionCount !== 18) fail(`coverage.${period}.${st}`);
      const bk = bucketKey(period, st);
      const reg = regTotals.get(bk)!;
      if (
        reg.students !== studentCount ||
        pwTotals.get(bk) !== studentCount ||
        addrTotals.get(bk) !== studentCount ||
        reg.male !== maleCount ||
        reg.female !== femaleCount
      ) {
        fail(`coverage.${period}.${st}: totali non riconciliati`);
      }
      if ([...reg.regions].sort().join("|") !== EXPECTED_OBSERVED_REGION_KEY) {
        fail(`coverage.${period}.${st}: codici Regione osservati incoerenti`);
      }
    }
  }

  return raw as EducationAtlasSnapshot;
}

// --------------------------------------------------------------------------- //
// Lazy snapshot state and compact pre-indexes
// --------------------------------------------------------------------------- //

const IT_BASE_COLLATOR = new Intl.Collator("it", { sensitivity: "base" });

type LoadedEducationAtlas = {
  snapshot: EducationAtlasSnapshot;
  periodById: Map<string, EducationAtlasSnapshot["periods"][number]>;
  regionByCode: Map<string, EducationAtlasSnapshot["regions"][number]>;
  pathwayByCode: Map<string, EducationAtlasSnapshot["pathways"][number]>;
  schoolTypeByCode: Map<string, EducationAtlasSnapshot["schoolTypes"][number]>;
  missingRegionNames: string[];
  regionalByPeriodType: Map<string, readonly EducationAtlasRegionalObservation[]>;
  pathwayByPeriodType: Map<string, readonly EducationAtlasPathwayObservation[]>;
  addressByPeriodType: Map<string, readonly EducationAtlasAddressObservation[]>;
};

let loadedAtlas: LoadedEducationAtlas | null = null;

function getLoadedAtlas(): LoadedEducationAtlas {
  if (loadedAtlas) return loadedAtlas;
  const snapshot = readCachedJsonSnapshot(
    "education-atlas-snapshot",
    join(process.cwd(), "src/data/generated/education-atlas-snapshot.json"),
    8 * 1024 * 1024,
    validateEducationAtlasSnapshotFast,
  );
  const periodById = new Map(snapshot.periods.map((period) => [period.id, period]));
  const regionByCode = new Map(snapshot.regions.map((region) => [region.code, region]));
  const pathwayByCode = new Map(snapshot.pathways.map((pathway) => [pathway.code, pathway]));
  const schoolTypeByCode = new Map(snapshot.schoolTypes.map((schoolType) => [schoolType.code, schoolType]));
  const missingRegionNames = snapshot.coverage.missingRegionCodes.map(
    (code) => regionByCode.get(code)?.name ?? code,
  );

  const groupByPeriodType = <T extends { period: string; schoolType: EducationSchoolType }>(rows: readonly T[]) => {
    const map = new Map<string, T[]>();
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i]!;
      const kExact = `${row.period}\u0000${row.schoolType}`;
      let bExact = map.get(kExact);
      if (!bExact) {
        bExact = [];
        map.set(kExact, bExact);
      }
      bExact.push(row);
      const kAll = `${row.period}\u0000all`;
      let bAll = map.get(kAll);
      if (!bAll) {
        bAll = [];
        map.set(kAll, bAll);
      }
      bAll.push(row);
    }
    return map;
  };

  loadedAtlas = {
    snapshot,
    periodById,
    regionByCode,
    pathwayByCode,
    schoolTypeByCode,
    missingRegionNames,
    regionalByPeriodType: groupByPeriodType(snapshot.regionalObservations),
    pathwayByPeriodType: groupByPeriodType(snapshot.pathwayObservations),
    addressByPeriodType: groupByPeriodType(snapshot.addressObservations),
  };
  return loadedAtlas;
}

export const educationAtlasSnapshot: EducationAtlasSnapshot = new Proxy({} as EducationAtlasSnapshot, {
  get(_target, prop, receiver) {
    return Reflect.get(getLoadedAtlas().snapshot, prop, receiver);
  },
  ownKeys() {
    return Reflect.ownKeys(getLoadedAtlas().snapshot);
  },
  getOwnPropertyDescriptor(_target, prop) {
    return Object.getOwnPropertyDescriptor(getLoadedAtlas().snapshot, prop);
  },
  has(_target, prop) {
    return prop in getLoadedAtlas().snapshot;
  },
});

function normalizePeriod(value: string | undefined): string {
  const atlas = getLoadedAtlas();
  const trimmed = value?.trim();
  return trimmed && atlas.periodById.has(trimmed) ? trimmed : atlas.snapshot.periods.at(-1)!.id;
}

function normalizeRegion(value: string | undefined): string {
  const normalized = value?.trim();
  if (!normalized || normalized.toLowerCase() === EDUCATION_ATLAS_ALL) return EDUCATION_ATLAS_ALL;
  const atlas = getLoadedAtlas();
  if (atlas.regionByCode.has(normalized)) return normalized;
  const regions = atlas.snapshot.regions;
  for (let i = 0; i < regions.length; i += 1) {
    const region = regions[i]!;
    if (IT_BASE_COLLATOR.compare(region.name, normalized) === 0) return region.code;
  }
  return EDUCATION_ATLAS_ALL;
}

function normalizeSchoolType(value: string | undefined): EducationSchoolType | EducationAtlasSelection {
  const normalized = value?.trim().toLowerCase();
  if (!normalized || normalized === EDUCATION_ATLAS_ALL || normalized === "tutte") return EDUCATION_ATLAS_ALL;
  if (normalized === "statale" || normalized === "statali") return "state";
  if (getLoadedAtlas().schoolTypeByCode.has(normalized as EducationSchoolType)) return normalized as EducationSchoolType;
  return EDUCATION_ATLAS_ALL;
}

function normalizePathway(value: string | undefined): EducationAtlasPathwayCode | EducationAtlasSelection {
  const normalized = value?.trim();
  if (!normalized || normalized.toLowerCase() === EDUCATION_ATLAS_ALL) return EDUCATION_ATLAS_ALL;
  const atlas = getLoadedAtlas();
  const upper = normalized.toUpperCase();
  if (atlas.pathwayByCode.has(upper)) return upper as EducationAtlasPathwayCode;
  const pathways = atlas.snapshot.pathways;
  for (let i = 0; i < pathways.length; i += 1) {
    const pathway = pathways[i]!;
    if (IT_BASE_COLLATOR.compare(pathway.label, normalized) === 0) return pathway.code;
  }
  return EDUCATION_ATLAS_ALL;
}

export function normalizeEducationAtlasFilters(filters: EducationAtlasFilters = {}) {
  const period = normalizePeriod(filters.period);
  const region = normalizeRegion(filters.region);
  const schoolType = normalizeSchoolType(filters.schoolType);
  const pathway = normalizePathway(filters.pathway);
  return { period, region, schoolType, pathway } as const;
}

function selectedSchoolTypes(schoolType: EducationSchoolType | EducationAtlasSelection): EducationSchoolType[] {
  return schoolType === EDUCATION_ATLAS_ALL ? ["state", "paritaria"] : [schoolType];
}

function periodLabel(period: string): string {
  return getLoadedAtlas().periodById.get(period)?.label ?? period;
}

function pathwayLabel(pathway: EducationAtlasPathwayCode | EducationAtlasSelection): string {
  if (pathway === EDUCATION_ATLAS_ALL) return "Tutti i percorsi";
  return getLoadedAtlas().pathwayByCode.get(pathway)?.label ?? pathway;
}

const MAX_VIEW_CACHE = 512;
const viewCache = new Map<string, EducationAtlasView>();

export function getEducationAtlasView(filters: EducationAtlasFilters = {}): EducationAtlasView {
  const normalized = normalizeEducationAtlasFilters(filters);
  const cacheKey = `${normalized.period}\u0000${normalized.region}\u0000${normalized.schoolType}\u0000${normalized.pathway}`;
  const cachedView = viewCache.get(cacheKey);
  if (cachedView) return cachedView;

  const atlas = getLoadedAtlas();
  const ptKey = `${normalized.period}\u0000${normalized.schoolType}`;
  const isAllPathway = normalized.pathway === EDUCATION_ATLAS_ALL;
  const isAllRegion = normalized.region === EDUCATION_ATLAS_ALL;

  // Compute regionPoints, nationalValue, perimeterValue, gender, matchedObservationCount in one pass
  const regionTotals = new Map<string, number>();
  let nationalTotal = 0;
  let nationalHas = false;
  let perimTotal = 0;
  let perimMale = 0;
  let perimFemale = 0;
  let perimCount = 0;

  if (isAllPathway) {
    const regRows = atlas.regionalByPeriodType.get(ptKey) ?? [];
    for (let i = 0; i < regRows.length; i += 1) {
      const row = regRows[i]!;
      regionTotals.set(row.regionCode, (regionTotals.get(row.regionCode) ?? 0) + row.studentCount);
      nationalTotal += row.studentCount;
      nationalHas = true;
      if (isAllRegion || row.regionCode === normalized.region) {
        perimTotal += row.studentCount;
        perimMale += row.maleCount;
        perimFemale += row.femaleCount;
        perimCount += 1;
      }
    }
  } else {
    const pwRows = atlas.pathwayByPeriodType.get(ptKey) ?? [];
    for (let i = 0; i < pwRows.length; i += 1) {
      const row = pwRows[i]!;
      if (row.pathwayCode !== normalized.pathway) continue;
      regionTotals.set(row.regionCode, (regionTotals.get(row.regionCode) ?? 0) + row.studentCount);
      nationalTotal += row.studentCount;
      nationalHas = true;
      if (isAllRegion || row.regionCode === normalized.region) {
        perimTotal += row.studentCount;
        perimMale += row.maleCount;
        perimFemale += row.femaleCount;
        perimCount += 1;
      }
    }
  }

  const regionPoints = atlas.snapshot.regions.map((region) => ({
    code: region.code,
    name: region.name,
    value: regionTotals.get(region.code) ?? null,
  }));
  const ranking = [...regionPoints].sort((left, right) => (right.value ?? -1) - (left.value ?? -1));
  const selectedRegion = isAllRegion
    ? null
    : regionPoints.find((region) => region.code === normalized.region) ?? null;

  // Pathway breakdown for (period, schoolType, region)
  const pwRowsForPeriod = atlas.pathwayByPeriodType.get(ptKey) ?? [];
  const pwAccum = new Map<string, { value: number; male: number; female: number }>();
  for (let i = 0; i < pwRowsForPeriod.length; i += 1) {
    const row = pwRowsForPeriod[i]!;
    if (!isAllRegion && row.regionCode !== normalized.region) continue;
    let acc = pwAccum.get(row.pathwayCode);
    if (!acc) {
      acc = { value: 0, male: 0, female: 0 };
      pwAccum.set(row.pathwayCode, acc);
    }
    acc.value += row.studentCount;
    acc.male += row.maleCount;
    acc.female += row.femaleCount;
  }
  const pathwayBreakdown: EducationAtlasPathwayPoint[] = [];
  for (let i = 0; i < atlas.snapshot.pathways.length; i += 1) {
    const pathway = atlas.snapshot.pathways[i]!;
    const acc = pwAccum.get(pathway.code);
    if (!acc) continue;
    pathwayBreakdown.push({
      code: pathway.code,
      label: pathway.label,
      value: acc.value,
      maleCount: acc.male,
      femaleCount: acc.female,
    });
  }
  pathwayBreakdown.sort((left, right) => (right.value ?? -1) - (left.value ?? -1));

  // Trend across all 3 periods
  const trend: EducationAtlasTrendPoint[] = atlas.snapshot.periods.map((period) => {
    const pKey = `${period.id}\u0000${normalized.schoolType}`;
    let total = 0;
    let male = 0;
    let female = 0;
    let has = false;
    if (isAllPathway) {
      const rows = atlas.regionalByPeriodType.get(pKey) ?? [];
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i]!;
        if (!isAllRegion && row.regionCode !== normalized.region) continue;
        total += row.studentCount;
        male += row.maleCount;
        female += row.femaleCount;
        has = true;
      }
    } else {
      const rows = atlas.pathwayByPeriodType.get(pKey) ?? [];
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i]!;
        if ((!isAllRegion && row.regionCode !== normalized.region) || row.pathwayCode !== normalized.pathway) continue;
        total += row.studentCount;
        male += row.maleCount;
        female += row.femaleCount;
        has = true;
      }
    }
    return {
      period: period.id,
      periodLabel: period.label,
      value: has ? total : null,
      maleCount: has ? male : null,
      femaleCount: has ? female : null,
    };
  });

  // Address ranking for (period, schoolType, region, pathway)
  const addrBuckets = new Map<string, { pathwayCode: string; pathwayLabel: string; addressLabel: string; value: number; maleCount: number; femaleCount: number }>();
  const addrRows = atlas.addressByPeriodType.get(ptKey) ?? [];
  for (let i = 0; i < addrRows.length; i += 1) {
    const row = addrRows[i]!;
    if ((!isAllRegion && row.regionCode !== normalized.region) || (!isAllPathway && row.pathwayCode !== normalized.pathway)) {
      continue;
    }
    const key = `${row.pathwayCode}|${row.addressLabel}`;
    const current = addrBuckets.get(key);
    if (current) {
      current.value += row.studentCount;
      current.maleCount += row.maleCount;
      current.femaleCount += row.femaleCount;
    } else {
      addrBuckets.set(key, {
        pathwayCode: row.pathwayCode,
        pathwayLabel: row.pathwayLabel,
        addressLabel: row.addressLabel,
        value: row.studentCount,
        maleCount: row.maleCount,
        femaleCount: row.femaleCount,
      });
    }
  }
  const addressRanking = [...addrBuckets.values()].sort((left, right) => right.value - left.value).slice(0, 14);

  const view: EducationAtlasView = {
    period: normalized.period,
    periodLabel: periodLabel(normalized.period),
    region: normalized.region,
    schoolType: normalized.schoolType,
    pathway: normalized.pathway,
    selectedRegion,
    selectedPathwayLabel: pathwayLabel(normalized.pathway),
    perimeterValue: perimCount > 0 ? perimTotal : null,
    perimeterMaleCount: perimCount > 0 ? perimMale : null,
    perimeterFemaleCount: perimCount > 0 ? perimFemale : null,
    nationalValue: nationalHas ? nationalTotal : null,
    regionPoints,
    ranking,
    pathwayBreakdown,
    trend,
    addressRanking,
    sources: atlas.snapshot.sources,
    sourceFiles: atlas.snapshot.sourceFiles,
    coverage: atlas.snapshot.coverage,
    missingRegionNames: atlas.missingRegionNames,
    matchedObservationCount: perimCount,
  };

  if (viewCache.size >= MAX_VIEW_CACHE) {
    const oldest = viewCache.keys().next().value;
    if (oldest !== undefined) viewCache.delete(oldest);
  }
  viewCache.set(cacheKey, view);
  return view;
}

export function educationAtlasPeriodOptions() {
  return getLoadedAtlas().snapshot.periods;
}

export function educationAtlasRegionOptions() {
  return getLoadedAtlas().snapshot.regions;
}

export function educationAtlasSchoolTypeOptions() {
  return getLoadedAtlas().snapshot.schoolTypes;
}

export function educationAtlasPathwayOptions() {
  return getLoadedAtlas().snapshot.pathways;
}

function filterValueIsAll(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === EDUCATION_ATLAS_ALL;
}

export function queryEducationAtlasDataset(query: EducationAtlasDatasetQuery = {}) {
  if (query.dataset && query.dataset !== "education_students_by_pathway") {
    throw new Error(`Dataset istruzione non riconosciuto: ${query.dataset}.`);
  }
  const atlas = getLoadedAtlas();
  const requestedPeriod = query.period?.trim();
  if (requestedPeriod && !atlas.periodById.has(requestedPeriod)) {
    throw new Error(`Periodo scolastico non disponibile. Periodi validi: ${atlas.snapshot.periods.map((period) => period.id).join(", ")}.`);
  }
  const regionInput = query.region?.trim();
  const region = normalizeRegion(regionInput);
  if (regionInput && !filterValueIsAll(regionInput) && region === EDUCATION_ATLAS_ALL) {
    throw new Error(`Regione non trovata nell'Atlante Istruzione: ${regionInput}.`);
  }
  const pathwayInput = query.pathway?.trim();
  const pathway = normalizePathway(pathwayInput);
  if (pathwayInput && !filterValueIsAll(pathwayInput) && pathway === EDUCATION_ATLAS_ALL) {
    throw new Error(`Percorso non trovato nell'Atlante Istruzione: ${pathwayInput}.`);
  }
  const schoolType = normalizeSchoolType(query.schoolType);
  if (query.schoolType && !filterValueIsAll(query.schoolType) && schoolType === EDUCATION_ATLAS_ALL) {
    throw new Error(`Tipo di scuola non valido: ${query.schoolType}. Valori: state, paritaria.`);
  }
  const periods = requestedPeriod ? [requestedPeriod] : atlas.snapshot.periods.map((period) => period.id);
  const types = selectedSchoolTypes(schoolType);
  const data = atlas.snapshot.pathwayObservations.filter(
    (row) => periods.includes(row.period)
      && types.includes(row.schoolType)
      && (region === EDUCATION_ATLAS_ALL || row.regionCode === region)
      && (pathway === EDUCATION_ATLAS_ALL || row.pathwayCode === pathway),
  );
  const limit = Math.min(100, Math.max(1, Math.trunc(query.limit ?? 50)));
  const offset = Math.min(100_000, Math.max(0, Math.trunc(query.offset ?? 0)));
  const items = data.slice(offset, offset + limit);
  return {
    schemaVersion: 1,
    dataset: "education_students_by_pathway",
    observationType: "aggregate",
    geographyLevel: "region",
    query: {
      period: requestedPeriod ?? EDUCATION_ATLAS_ALL,
      region,
      schoolType,
      pathway,
    },
    pagination: {
      total: data.length,
      offset,
      limit,
      returned: items.length,
      hasMore: offset + items.length < data.length,
      nextOffset: offset + items.length < data.length ? offset + items.length : null,
    },
    data: items,
    coverage: atlas.snapshot.coverage,
    sources: atlas.snapshot.sources,
    provenance: atlas.snapshot.sourceFiles,
    caveat: "Studenti aggregati per Regione, tipo di scuola, percorso e anno scolastico. Le variazioni descrivono il file osservato: non misurano qualità, esiti, domanda futura o carenze occupazionali. Le Regioni assenti dalla fonte restano n.d.; non vengono imputate.",
  };
}
