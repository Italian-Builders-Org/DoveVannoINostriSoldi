import "server-only";

import { join } from "node:path";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";

export type MunicipalityGeography = Readonly<{
  year: number;
  referenceDate: string;
  istatCode: string;
  taxCode: string | null;
  regionCode: string;
  name: string;
  surfaceSquareMetres: number;
  surfaceSquareKilometres: number;
  residentPopulation: number | null;
  populationYear: number | null;
  densityPerSquareKilometre: number | null;
  altimetricZone: number | null;
  altimetricZoneLabel: string | null;
  altitudeMetres: number | null;
  coastal: boolean;
  island: boolean;
  degreeUrbanization: number | null;
  degreeUrbanizationLabel: string | null;
}>;

export type MunicipalityGeographySource = Readonly<{
  owner: string;
  catalogUrl: string;
  methodologyUrl: string;
  rightsNote: string;
}>;

type PackedRow = readonly [
  istatCode: string,
  taxCode: string | null,
  regionCode: string,
  name: string,
  surfaceSquareMetres: number,
  residentPopulation: number | null,
  populationYear: number | null,
  altimetricZone: number | null,
  altitudeMetres: number | null,
  coastal: boolean,
  island: boolean,
  degreeUrbanization: number | null,
];

const ALTITUDE_LABELS: Readonly<Record<number, string>> = {
  1: "Montagna interna",
  2: "Montagna litoranea",
  3: "Collina interna",
  4: "Collina litoranea",
  5: "Pianura",
};

const URBANIZATION_LABELS: Readonly<Record<number, string>> = {
  1: "Città o zona densamente popolata",
  2: "Città minore o zona a densità intermedia",
  3: "Zona rurale o scarsamente popolata",
};

const EXPECTED_COLUMNS = [
  "istatCode",
  "taxCode",
  "regionCode",
  "name",
  "surfaceSquareMetres",
  "residentPopulation",
  "populationYear",
  "altimetricZone",
  "altitudeMetres",
  "coastal",
  "island",
  "degreeUrbanization",
] as const;

const GEOGRAPHY_SNAPSHOT_PATH = join(process.cwd(), "src/data/generated/istat-municipality-geography.json");
const MAX_GEOGRAPHY_SNAPSHOT_BYTES = 8 * 1024 * 1024;

function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Snapshot geografico ISTAT non valido: ${message}`);
}

function isAsciiDigits(value: string, length: number): boolean {
  if (typeof value !== "string" || value.length !== length) return false;
  for (let i = 0; i < length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 48 || code > 57) return false;
  }
  return true;
}

type GeographyYearRecord = {
  year: number;
  referenceDate: string;
  municipalities: number;
  rows: PackedRow[];
};

type GeographySnapshot = Readonly<{
  schemaVersion: number;
  datasetId: string;
  generatedAt: string;
  source: MunicipalityGeographySource;
  columns: readonly string[];
  years: GeographyYearRecord[];
}>;

export const availableMunicipalityGeographyYears: number[] = [2022, 2023, 2024, 2025, 2026];

export const municipalityGeographySource: MunicipalityGeographySource = Object.freeze({
  owner: "Istat",
  catalogUrl: "https://situas.istat.it/web/#/territorio",
  methodologyUrl: "https://www.istat.it/classificazione/principali-statistiche-geografiche-sui-comuni/",
  rightsNote: "Fonte Istat SITUAS; verificare le condizioni di riuso indicate dal titolare.",
});

type YearIndex = {
  year: number;
  referenceDate: string;
  rows: readonly PackedRow[];
  byIstat: Map<string, PackedRow>;
  byTaxCode: Map<string, PackedRow>;
  unpackedByIstat: Map<string, MunicipalityGeography>;
  regionGeographies: Map<string, RegionGeography> | null;
};

type LoadedGeographyState = {
  snapshot: GeographySnapshot;
  yearsByNumber: Map<number, GeographyYearRecord>;
  yearIndexes: Map<number, YearIndex>;
};

let cachedState: LoadedGeographyState | null = null;

function validateAndIndexYear(year: GeographyYearRecord): YearIndex {
  invariant(year.rows.length === year.municipalities && year.rows.length > 7_800, `copertura ${year.year}`);
  const byIstat = new Map<string, PackedRow>();
  const byTaxCode = new Map<string, PackedRow>();
  const rows = year.rows;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const istatCode = row[0];
    if (!isAsciiDigits(istatCode, 6) || byIstat.has(istatCode)) {
      invariant(false, `codice ISTAT ${year.year}/${istatCode}`);
    }
    if (!Number.isSafeInteger(row[4]) || row[4] <= 0) {
      invariant(false, `superficie ${year.year}/${istatCode}`);
    }
    byIstat.set(istatCode, row);
    const taxCode = row[1];
    if (taxCode && isAsciiDigits(taxCode, 11)) {
      if (byTaxCode.has(taxCode)) {
        invariant(false, `codice fiscale duplicato ${year.year}/${taxCode}`);
      }
      byTaxCode.set(taxCode, row);
    }
  }
  return {
    year: year.year,
    referenceDate: year.referenceDate,
    rows,
    byIstat,
    byTaxCode,
    unpackedByIstat: new Map(),
    regionGeographies: null,
  };
}

function getState(): LoadedGeographyState {
  if (cachedState) return cachedState;
  const snapshot = readJsonSnapshot(
    GEOGRAPHY_SNAPSHOT_PATH,
    MAX_GEOGRAPHY_SNAPSHOT_BYTES,
  ) as GeographySnapshot;

  invariant(snapshot.schemaVersion === 1, "schemaVersion inattesa");
  invariant(snapshot.datasetId === "istat-municipality-geography", "dataset inatteso");
  invariant(
    Array.isArray(snapshot.columns) &&
      snapshot.columns.length === EXPECTED_COLUMNS.length &&
      snapshot.columns.every((column, index) => column === EXPECTED_COLUMNS[index]),
    "colonne inattese",
  );
  invariant(
    snapshot.source.owner === municipalityGeographySource.owner &&
      snapshot.source.catalogUrl === municipalityGeographySource.catalogUrl &&
      snapshot.source.methodologyUrl === municipalityGeographySource.methodologyUrl &&
      snapshot.source.rightsNote === municipalityGeographySource.rightsNote,
    "source divergente",
  );
  invariant(
    Array.isArray(snapshot.years) &&
      snapshot.years.length === availableMunicipalityGeographyYears.length &&
      snapshot.years.every((entry, idx) => entry.year === availableMunicipalityGeographyYears[idx]),
    "anni inattesi",
  );

  const yearsByNumber = new Map<number, GeographyYearRecord>();
  for (let i = 0; i < snapshot.years.length; i += 1) {
    const entry = snapshot.years[i];
    invariant(entry.rows.length === entry.municipalities && entry.rows.length > 7_800, `copertura ${entry.year}`);
    yearsByNumber.set(entry.year, entry);
  }

  cachedState = {
    snapshot,
    yearsByNumber,
    yearIndexes: new Map(),
  };
  return cachedState;
}

function getYearIndex(year: number): YearIndex | null {
  const state = getState();
  let index = state.yearIndexes.get(year);
  if (index) return index;
  const record = state.yearsByNumber.get(year);
  if (!record) return null;
  index = validateAndIndexYear(record);
  state.yearIndexes.set(year, index);
  return index;
}

function unpack(year: number, referenceDate: string, row: PackedRow): MunicipalityGeography {
  const squareKilometres = row[4] / 1_000_000;
  return {
    year,
    referenceDate,
    istatCode: row[0],
    taxCode: row[1],
    regionCode: row[2],
    name: row[3],
    surfaceSquareMetres: row[4],
    surfaceSquareKilometres: squareKilometres,
    residentPopulation: row[5],
    populationYear: row[6],
    densityPerSquareKilometre: row[5] === null ? null : row[5] / squareKilometres,
    altimetricZone: row[7],
    altimetricZoneLabel: row[7] === null ? null : ALTITUDE_LABELS[row[7]] ?? `Zona ${row[7]}`,
    altitudeMetres: row[8],
    coastal: row[9],
    island: row[10],
    degreeUrbanization: row[11],
    degreeUrbanizationLabel: row[11] === null ? null : URBANIZATION_LABELS[row[11]] ?? `Classe ${row[11]}`,
  };
}

function getUnpacked(index: YearIndex, row: PackedRow): MunicipalityGeography {
  let geo = index.unpackedByIstat.get(row[0]);
  if (!geo) {
    geo = unpack(index.year, index.referenceDate, row);
    index.unpackedByIstat.set(row[0], geo);
  }
  return geo;
}

const SIOPE_TAX_CODES: Readonly<Record<string, string>> = { "80102020619": "00150590610" };

export function getMunicipalityGeographyByIstatCode(year: number, code: string): MunicipalityGeography | null {
  const index = getYearIndex(year);
  if (!index) return null;
  const row = index.byIstat.get(code.trim());
  return row ? getUnpacked(index, row) : null;
}

export function getMunicipalityGeographyByTaxCode(year: number, taxCode: string): MunicipalityGeography | null {
  const index = getYearIndex(year);
  if (!index) return null;
  const row = index.byTaxCode.get(taxCode.trim());
  return row ? getUnpacked(index, row) : null;
}

function isPureAscii(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 127) return false;
  }
  return true;
}

function normalizeMunicipalityName(name: string): string {
  const upper = isPureAscii(name)
    ? name.toUpperCase()
    : name.normalize("NFD").replace(/\p{M}/gu, "").toLocaleUpperCase("it-IT");
  return upper
    .replace(/^COMUNE\s+(DI|DEL|DELLA|DELLO|DEI|DEGLI|DELLE)\s+/u, "")
    .replace(/\s+CAPITALE$/u, "")
    .replace(/[''`´]/g, "")
    .replace(/[^A-Z0-9/-]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function compactNormalized(normalized: string): string {
  return normalized.replace(/[ /-]/g, "");
}

function italianIstatCompactCandidates(istatName: string): string[] {
  const normalized = normalizeMunicipalityName(istatName);
  const candidates = [compactNormalized(normalized)];
  if (normalized.includes("/") || normalized.includes("-")) {
    const parts = normalized.split("/");
    for (let i = 0; i < parts.length; i += 1) {
      const trimmed = parts[i].trim();
      if (trimmed) candidates.push(compactNormalized(trimmed));
      const hyphen = trimmed.lastIndexOf("-");
      if (hyphen >= 3 && trimmed.length - hyphen - 1 >= 3) {
        candidates.push(compactNormalized(trimmed.slice(0, hyphen).trim()));
      }
    }
  }
  return candidates;
}

function siopeCompactCandidates(siopeName: string): string[] {
  const normalized = normalizeMunicipalityName(siopeName);
  const candidates = [compactNormalized(normalized)];
  if (normalized.includes(" - ")) {
    const epithet = normalized.match(/^(.*)\s-\s[A-Z0-9]+$/);
    if (epithet?.[1]) candidates.push(compactNormalized(epithet[1].trim()));
  }
  return candidates;
}

function compactedNamesAgree(left: string, right: string): boolean {
  if (left === right) return true;
  const delta = left.length - right.length;
  if (delta > 1 || delta < -1) {
    const [shorter, longer] = left.length < right.length ? [left, right] : [right, left];
    return shorter.length >= 8 && longer.startsWith(shorter);
  }
  const [a, b] = left.length <= right.length ? [left, right] : [right, left];
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a.charCodeAt(i) === b.charCodeAt(j)) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length === b.length) {
      i += 1;
      j += 1;
    } else {
      j += 1;
    }
  }
  return edits + (b.length - j) <= 1;
}

/** Zero-alloc fast check for standard "COMUNE DI <ASCII NAME>" === "<Ascii Name>". */
function fastComuneDiAsciiMatch(siopeName: string, istatName: string): boolean {
  if (siopeName.length !== istatName.length + 10) return false;
  if (!siopeName.startsWith("COMUNE DI ")) return false;
  let hasAlphaNum = false;
  for (let i = 0; i < istatName.length; i += 1) {
    let a = siopeName.charCodeAt(i + 10);
    let b = istatName.charCodeAt(i);
    if (a > 127 || b > 127) return false;
    if (a >= 97 && a <= 122) a -= 32;
    if (b >= 97 && b <= 122) b -= 32;
    if (a !== b) return false;
    if ((a >= 65 && a <= 90) || (a >= 48 && a <= 57)) {
      hasAlphaNum = true;
    } else if (a !== 32) {
      return false;
    }
  }
  return hasAlphaNum;
}

/**
 * ISTAT SITUAS report 61 had swapped tax codes in the Fermo and Salerno
 * clusters until its 2026 correction. A tax-code hit is usable only when the SIOPE name
 * still identifies the same municipality; otherwise the join must fail closed.
 */
export function municipalityNamesAgree(siopeName: string, istatName: string): boolean {
  if (fastComuneDiAsciiMatch(siopeName, istatName)) return true;
  const istatCandidates = italianIstatCompactCandidates(istatName);
  const siopeCandidates = siopeCompactCandidates(siopeName);
  for (let i = 0; i < siopeCandidates.length; i += 1) {
    const left = siopeCandidates[i];
    if (!left) continue;
    for (let j = 0; j < istatCandidates.length; j += 1) {
      if (compactedNamesAgree(left, istatCandidates[j])) return true;
    }
  }
  return false;
}

export function getMunicipalityGeographyByTaxCodeIfNameAgrees(
  year: number,
  taxCode: string,
  siopeName: string,
): MunicipalityGeography | null {
  const index = getYearIndex(year);
  if (!index) return null;
  const code = taxCode.trim();
  const row = index.byTaxCode.get(SIOPE_TAX_CODES[code] ?? code);
  if (!row || !municipalityNamesAgree(siopeName, row[3])) return null;
  return getUnpacked(index, row);
}

export function eurosPerSquareKilometreCents(
  amountCents: number | null,
  surfaceSquareMetres: number | null,
): number | null {
  if (amountCents === null || surfaceSquareMetres === null || surfaceSquareMetres <= 0) return null;
  const sign = amountCents < 0 ? -1 : 1;
  return sign * Math.floor((Math.abs(amountCents) / surfaceSquareMetres) * 1_000_000 + 0.5);
}

/**
 * Calculate one aggregate €/km² value only when every amount has a valid
 * geography denominator. A partial numerator/denominator pair is not a
 * national metric: returning null keeps the coverage boundary visible.
 */
export function aggregateEurosPerSquareKilometreCents(
  rows: ReadonlyArray<Readonly<{ amountCents: number; surfaceSquareMetres: number | null }>>,
): number | null {
  if (rows.length === 0) return null;
  let amountCents = 0;
  let surfaceSquareMetres = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (
      !Number.isSafeInteger(row.amountCents) ||
      row.surfaceSquareMetres === null ||
      !Number.isSafeInteger(row.surfaceSquareMetres) ||
      row.surfaceSquareMetres <= 0
    ) {
      return null;
    }
    amountCents += row.amountCents;
    surfaceSquareMetres += row.surfaceSquareMetres;
  }
  if (!Number.isSafeInteger(amountCents) || !Number.isSafeInteger(surfaceSquareMetres)) return null;
  return eurosPerSquareKilometreCents(amountCents, surfaceSquareMetres);
}

export function populationBand(population: number | null): string | null {
  if (population === null) return null;
  if (population < 1_000) return "Meno di 1.000 abitanti";
  if (population < 5_000) return "1.000–4.999 abitanti";
  if (population < 20_000) return "5.000–19.999 abitanti";
  if (population < 50_000) return "20.000–49.999 abitanti";
  if (population < 100_000) return "50.000–99.999 abitanti";
  if (population < 250_000) return "100.000–249.999 abitanti";
  if (population < 500_000) return "250.000–499.999 abitanti";
  return "500.000 abitanti o più";
}

export function surfaceBand(surfaceSquareMetres: number): string {
  const km2 = surfaceSquareMetres / 1_000_000;
  if (km2 < 10) return "Meno di 10 km²";
  if (km2 < 50) return "10–49,99 km²";
  if (km2 < 200) return "50–199,99 km²";
  if (km2 < 500) return "200–499,99 km²";
  return "500 km² o più";
}

export type RegionGeography = Readonly<{
  year: number;
  regionCode: string;
  municipalities: number;
  surfaceSquareMetres: number;
  surfaceSquareKilometres: number;
  residentPopulation: number;
  densityPerSquareKilometre: number;
  coastalMunicipalities: number;
  islandMunicipalities: number;
}>;

function buildRegionGeographies(index: YearIndex): Map<string, RegionGeography> {
  type Acc = {
    municipalities: number;
    surfaceSquareMetres: number;
    residentPopulation: number;
    coastalMunicipalities: number;
    islandMunicipalities: number;
  };
  const accs = new Map<string, Acc>();
  const add = (key: string, row: PackedRow) => {
    let acc = accs.get(key);
    if (!acc) {
      acc = {
        municipalities: 0,
        surfaceSquareMetres: 0,
        residentPopulation: 0,
        coastalMunicipalities: 0,
        islandMunicipalities: 0,
      };
      accs.set(key, acc);
    }
    acc.municipalities += 1;
    acc.surfaceSquareMetres += row[4];
    acc.residentPopulation += row[5] ?? 0;
    if (row[9]) acc.coastalMunicipalities += 1;
    if (row[10]) acc.islandMunicipalities += 1;
  };
  const rows = index.rows;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    add(row[2], row);
    const istat = row[0];
    if (istat.startsWith("022")) add("21", row);
    else if (istat.startsWith("021")) add("22", row);
  }
  const result = new Map<string, RegionGeography>();
  for (const [regionCode, acc] of accs) {
    const surfaceSquareKilometres = acc.surfaceSquareMetres / 1_000_000;
    result.set(regionCode, Object.freeze({
      year: index.year,
      regionCode,
      municipalities: acc.municipalities,
      surfaceSquareMetres: acc.surfaceSquareMetres,
      surfaceSquareKilometres,
      residentPopulation: acc.residentPopulation,
      densityPerSquareKilometre: acc.residentPopulation / surfaceSquareKilometres,
      coastalMunicipalities: acc.coastalMunicipalities,
      islandMunicipalities: acc.islandMunicipalities,
    }));
  }
  return result;
}

export function getRegionGeography(year: number, regionCode: string): RegionGeography | null {
  const index = getYearIndex(year);
  if (!index) return null;
  let regions = index.regionGeographies;
  if (!regions) {
    regions = buildRegionGeographies(index);
    index.regionGeographies = regions;
  }
  return regions.get(regionCode) ?? null;
}

export function municipalityGeographyRows(year: number): readonly MunicipalityGeography[] {
  const index = getYearIndex(year);
  if (!index) return [];
  const rows = index.rows;
  const out = new Array<MunicipalityGeography>(rows.length);
  for (let i = 0; i < rows.length; i += 1) {
    out[i] = getUnpacked(index, rows[i]);
  }
  return out;
}
