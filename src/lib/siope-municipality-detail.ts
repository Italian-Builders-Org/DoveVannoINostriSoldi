import "server-only";

import { join } from "node:path";
import type { IpaEntity } from "@/lib/ipa";
import { readJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { partialMonthOf } from "@/lib/siope-calendar";
import { getSiopeMunicipalSnapshot } from "@/lib/siope-snapshot";
import {
  municipalityNameKey,
  rankPrecomputedMunicipalityMatches,
} from "@/lib/municipality-name-match";
import {
  eurosPerSquareKilometreCents,
  getMunicipalityGeographyByTaxCodeIfNameAgrees,
  type MunicipalityGeography,
} from "@/lib/municipality-geography";

const TITLE_ORDER = ["0", "1", "2", "3", "4", "5", "7"] as const;
const EXPECTED_COLUMNS = [
  "taxCode",
  "codiceIpa",
  "name",
  "province",
  "region",
  "population",
  "totalCents",
  "titleCents",
] as const;
const DETAIL_YEARS = [2026, 2025, 2024] as const;
const MAX_DETAIL_BYTES = 4 * 1024 * 1024;
const DETAIL_PATHS: Readonly<Record<number, string>> = {
  2026: join(process.cwd(), "src/data/generated/siope-municipal-detail.json"),
  2025: join(process.cwd(), "src/data/generated/siope-municipal-detail-2025.json"),
  2024: join(process.cwd(), "src/data/generated/siope-municipal-detail-2024.json"),
};

export type SiopeMunicipalityTitle = Readonly<{
  code: string;
  label: string;
  amountCents: number;
}>;

export type SiopeMunicipalityYear = Readonly<{
  year: number;
  latestMonth: number;
  completeness: "complete" | "partial";
  observedAt: string;
  hasMovements: boolean;
  totalCents: number | null;
  population: number | null;
  perCapitaCents: number | null;
  perSquareKmCents: number | null;
  geography: MunicipalityGeography | null;
  titles: readonly SiopeMunicipalityTitle[];
}>;

export type SiopeMunicipalityDetail = Readonly<{
  taxCode: string;
  codiceIpa: string | null;
  name: string;
  province: string;
  region: string | null;
  years: readonly SiopeMunicipalityYear[];
}>;

type PackedRow = readonly [
  taxCode: string,
  codiceIpa: string | null,
  name: string,
  province: string,
  region: string | null,
  population: number | null,
  totalCents: number | null,
  titleCents: readonly number[] | null,
];

type ValidatedArtifact = {
  readonly year: number;
  readonly latestMonth: number;
  readonly completeness: "complete" | "partial";
  readonly generatedAt: string;
  readonly titleLabels: Readonly<Record<string, string>>;
  readonly orderedTitleLabels: readonly string[];
  readonly rows: readonly PackedRow[];
  readonly rowsByTaxCode: Map<string, PackedRow>;
  readonly taxCodeByIpaCode: Map<string, string>;
  nameKeys: string[] | null;
};

function is11Digits(value: string): boolean {
  if (value.length !== 11) return false;
  for (let i = 0; i < 11; i += 1) {
    const c = value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function isCanonicalIpaCode(value: string): boolean {
  if (value.length === 0) return false;
  for (let i = 0; i < value.length; i += 1) {
    const c = value.charCodeAt(i);
    const ok =
      (c >= 48 && c <= 57) ||
      (c >= 65 && c <= 90) ||
      (c >= 97 && c <= 122) ||
      c === 95;
    if (!ok) return false;
  }
  return true;
}

function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${field}: oggetto atteso`);
  }
  return value as Record<string, unknown>;
}

function integer(value: unknown, field: string, minimum = 0): number {
  if (!Number.isSafeInteger(value) || (value as number) < minimum) {
    throw new Error(`${field}: intero sicuro atteso`);
  }
  return value as number;
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field}: testo atteso`);
  return value;
}

function assertStringArray(value: unknown, expected: readonly string[], field: string) {
  if (!Array.isArray(value) || value.length !== expected.length) {
    throw new Error(`${field}: elenco inatteso`);
  }
  for (let index = 0; index < expected.length; index += 1) {
    if (value[index] !== expected[index]) throw new Error(`${field}[${index}]: valore inatteso`);
  }
}

function validateArtifact(value: unknown, expectedYear: number): ValidatedArtifact {
  const artifact = object(value, `SIOPE dettaglio ${expectedYear}`);
  if (artifact.schemaVersion !== 1 || artifact.scope !== "municipality-detail") {
    throw new Error(`SIOPE dettaglio ${expectedYear}: contratto v1 atteso`);
  }
  if (artifact.year !== expectedYear) throw new Error(`SIOPE dettaglio ${expectedYear}: anno inatteso`);
  const latestMonth = integer(artifact.latestMonth, `SIOPE dettaglio ${expectedYear}.latestMonth`, 1);
  if (latestMonth > 12) throw new Error(`SIOPE dettaglio ${expectedYear}: mese oltre dicembre`);
  const generatedAt = text(artifact.generatedAt, `SIOPE dettaglio ${expectedYear}.generatedAt`);
  if (Number.isNaN(new Date(generatedAt).getTime())) throw new Error(`SIOPE dettaglio ${expectedYear}: data non valida`);
  assertStringArray(artifact.titleOrder, TITLE_ORDER, `SIOPE dettaglio ${expectedYear}.titleOrder`);
  assertStringArray(artifact.columns, EXPECTED_COLUMNS, `SIOPE dettaglio ${expectedYear}.columns`);
  const labels = object(artifact.titleLabels, `SIOPE dettaglio ${expectedYear}.titleLabels`);
  const orderedTitleLabels = new Array<string>(TITLE_ORDER.length);
  for (let i = 0; i < TITLE_ORDER.length; i += 1) {
    const code = TITLE_ORDER[i];
    orderedTitleLabels[i] = text(labels[code], `SIOPE dettaglio ${expectedYear}.titleLabels.${code}`);
  }

  const rawRows = artifact.municipalities;
  if (!Array.isArray(rawRows)) throw new Error(`SIOPE dettaglio ${expectedYear}: righe attese`);

  const rowsByTaxCode = new Map<string, PackedRow>();
  const taxCodeByIpaCode = new Map<string, string>();
  const rows = new Array<PackedRow>(rawRows.length);
  let withMovements = 0;
  let withPopulation = 0;
  let withRegion = 0;
  let withIpaIdentifier = 0;
  let totalCents = 0;

  for (let index = 0; index < rawRows.length; index += 1) {
    const raw = rawRows[index];
    if (!Array.isArray(raw) || raw.length !== EXPECTED_COLUMNS.length) {
      throw new Error(`SIOPE dettaglio ${expectedYear}.municipalities[${index}]: otto colonne attese`);
    }
    const taxCode = raw[0];
    if (typeof taxCode !== "string" || !is11Digits(taxCode) || rowsByTaxCode.has(taxCode)) {
      throw new Error(`SIOPE dettaglio ${expectedYear}: codice fiscale non valido o duplicato ${String(taxCode)}`);
    }
    const codiceIpa = raw[1];
    if (codiceIpa !== null) {
      if (
        typeof codiceIpa !== "string" ||
        !isCanonicalIpaCode(codiceIpa) ||
        taxCodeByIpaCode.has(codiceIpa)
      ) {
        throw new Error(`SIOPE dettaglio ${expectedYear}: Codice IPA non canonico o duplicato ${String(codiceIpa)}`);
      }
      taxCodeByIpaCode.set(codiceIpa, taxCode);
      withIpaIdentifier += 1;
    }
    const name = raw[2];
    if (typeof name !== "string" || name.length === 0 || !name.trim()) {
      throw new Error(`SIOPE dettaglio ${expectedYear}.municipalities[${index}].name: testo atteso`);
    }
    const province = raw[3];
    if (typeof province !== "string" || province.length === 0 || !province.trim()) {
      throw new Error(`SIOPE dettaglio ${expectedYear}.municipalities[${index}].province: testo atteso`);
    }
    const region = raw[4];
    if (region !== null) {
      if (typeof region !== "string" || region.length === 0 || !region.trim()) {
        throw new Error(`SIOPE dettaglio ${expectedYear}.municipalities[${index}].region: testo atteso`);
      }
      withRegion += 1;
    }
    const population = raw[5];
    if (population !== null) {
      if (!Number.isSafeInteger(population) || (population as number) < 2) {
        throw new Error(`SIOPE dettaglio ${expectedYear}.municipalities[${index}].population: intero sicuro atteso`);
      }
      withPopulation += 1;
    }
    const rawTotal = raw[6];
    const rawTitles = raw[7];
    if ((rawTotal === null) !== (rawTitles === null)) {
      throw new Error(`SIOPE dettaglio ${expectedYear}: totale e Titoli devono essere entrambi presenti o assenti`);
    }
    if (rawTotal !== null) {
      if (!Number.isSafeInteger(rawTotal) || (rawTotal as number) < 0) {
        throw new Error(`SIOPE dettaglio ${expectedYear}.municipalities[${index}].totalCents: intero sicuro atteso`);
      }
      if (!Array.isArray(rawTitles) || rawTitles.length !== TITLE_ORDER.length) {
        throw new Error(`SIOPE dettaglio ${expectedYear}: sette Titoli attesi per ${taxCode}`);
      }
      let titleSum = 0;
      for (let t = 0; t < TITLE_ORDER.length; t += 1) {
        const amount = rawTitles[t];
        if (!Number.isSafeInteger(amount) || (amount as number) < 0) {
          throw new Error(`SIOPE dettaglio ${expectedYear}.${taxCode}.titles[${t}]: intero sicuro atteso`);
        }
        titleSum += amount as number;
      }
      if (titleSum !== rawTotal) {
        throw new Error(`SIOPE dettaglio ${expectedYear}: Titoli non riconciliati per ${taxCode}`);
      }
      withMovements += 1;
      totalCents += rawTotal as number;
    }
    const packed = raw as unknown as PackedRow;
    rows[index] = packed;
    rowsByTaxCode.set(taxCode, packed);
  }

  const coverage = object(artifact.coverage, `SIOPE dettaglio ${expectedYear}.coverage`);
  if (
    coverage.activeMunicipalities !== rows.length ||
    coverage.withMovements !== withMovements ||
    coverage.withoutMovements !== rows.length - withMovements ||
    coverage.withPopulation !== withPopulation ||
    coverage.withRegion !== withRegion ||
    coverage.withIpaIdentifier !== withIpaIdentifier
  ) {
    throw new Error(`SIOPE dettaglio ${expectedYear}: copertura non riconciliata`);
  }
  const snapshot = getSiopeMunicipalSnapshot(expectedYear);
  if (
    snapshot.latestMonth !== latestMonth ||
    snapshot.source.observedAt !== generatedAt ||
    Math.round(snapshot.totalPaid * 100) !== totalCents
  ) {
    throw new Error(`SIOPE dettaglio ${expectedYear}: totale o periodo divergente dallo snapshot nazionale`);
  }
  const completeness = partialMonthOf(expectedYear, latestMonth, generatedAt) === null ? "complete" : "partial";
  return {
    year: expectedYear,
    latestMonth,
    completeness,
    generatedAt,
    titleLabels: labels as Record<string, string>,
    orderedTitleLabels,
    rows,
    rowsByTaxCode,
    taxCodeByIpaCode,
    nameKeys: null,
  };
}

const validatedArtifacts = new Map<number, ValidatedArtifact>();

function getArtifact(year: number): ValidatedArtifact | undefined {
  const cached = validatedArtifacts.get(year);
  if (cached) return cached;
  const filePath = DETAIL_PATHS[year];
  if (!filePath) return undefined;
  const parsed = validateArtifact(readJsonSnapshot(filePath, MAX_DETAIL_BYTES), year);
  validatedArtifacts.set(year, parsed);
  return parsed;
}

function getAllArtifacts(): readonly ValidatedArtifact[] {
  return [getArtifact(2026)!, getArtifact(2025)!, getArtifact(2024)!];
}

function getArtifactNameKeys(artifact: ValidatedArtifact): readonly string[] {
  if (artifact.nameKeys) return artifact.nameKeys;
  const rows = artifact.rows;
  const keys = new Array<string>(rows.length);
  for (let i = 0; i < rows.length; i += 1) {
    keys[i] = municipalityNameKey(rows[i][2]);
  }
  artifact.nameKeys = keys;
  return keys;
}

function buildTitles(row: PackedRow, artifact: ValidatedArtifact): SiopeMunicipalityTitle[] {
  const rawTitles = row[7];
  if (!rawTitles) return [];
  const labels = artifact.orderedTitleLabels;
  return [
    { code: "0", label: labels[0], amountCents: rawTitles[0] },
    { code: "1", label: labels[1], amountCents: rawTitles[1] },
    { code: "2", label: labels[2], amountCents: rawTitles[2] },
    { code: "3", label: labels[3], amountCents: rawTitles[3] },
    { code: "4", label: labels[4], amountCents: rawTitles[4] },
    { code: "5", label: labels[5], amountCents: rawTitles[5] },
    { code: "7", label: labels[6], amountCents: rawTitles[6] },
  ];
}

const MAX_DETAIL_CACHE_ENTRIES = 2048;
const detailCache = new Map<string, SiopeMunicipalityDetail>();

export function getSiopeMunicipalityDetail(rawTaxCode: string): SiopeMunicipalityDetail | null {
  const taxCode = rawTaxCode.trim();
  if (!is11Digits(taxCode)) return null;
  const cached = detailCache.get(taxCode);
  if (cached) return cached;

  const artifacts = getAllArtifacts();
  let identity: PackedRow | undefined;
  for (let i = 0; i < artifacts.length; i += 1) {
    const candidate = artifacts[i].rowsByTaxCode.get(taxCode);
    if (candidate !== undefined) {
      identity = candidate;
      break;
    }
  }
  if (!identity) return null;

  const years = new Array<SiopeMunicipalityYear>(artifacts.length);
  for (let i = 0; i < artifacts.length; i += 1) {
    const artifact = artifacts[i];
    const row = artifact.rowsByTaxCode.get(taxCode);
    const geography = getMunicipalityGeographyByTaxCodeIfNameAgrees(artifact.year, taxCode, identity[2]);
    if (!row) {
      years[i] = {
        year: artifact.year,
        latestMonth: artifact.latestMonth,
        completeness: artifact.completeness,
        observedAt: artifact.generatedAt,
        hasMovements: false,
        totalCents: null,
        population: null,
        perCapitaCents: null,
        perSquareKmCents: null,
        geography,
        titles: [],
      };
    } else {
      years[i] = {
        year: artifact.year,
        latestMonth: artifact.latestMonth,
        completeness: artifact.completeness,
        observedAt: artifact.generatedAt,
        hasMovements: row[6] !== null,
        totalCents: row[6],
        population: row[5],
        perCapitaCents: row[6] !== null && row[5] !== null ? Math.round(row[6] / row[5]) : null,
        perSquareKmCents: eurosPerSquareKilometreCents(
          row[6],
          geography?.surfaceSquareMetres ?? null,
        ),
        geography,
        titles: buildTitles(row, artifact),
      };
    }
  }

  const detail: SiopeMunicipalityDetail = {
    taxCode,
    codiceIpa: identity[1],
    name: identity[2],
    province: identity[3],
    region: identity[4],
    years,
  };
  if (detailCache.size >= MAX_DETAIL_CACHE_ENTRIES) {
    const oldest = detailCache.keys().next().value;
    if (oldest !== undefined) detailCache.delete(oldest);
  }
  detailCache.set(taxCode, detail);
  return detail;
}

/** Name without accents, case or the «Comune di» prefix the registry prepends. */
export const SIOPE_MUNICIPALITY_MATCH_LIMIT = 10;
/** Names of the other matches shown next to an exact Comune, so the reader can ask for one of them. */
export const SIOPE_MUNICIPALITY_OTHER_NAMES_LIMIT = 20;

export type SiopeMunicipalityMatch = Readonly<{
  taxCode: string;
  codiceIpa: string | null;
  name: string;
  province: string;
  region: string | null;
  page: `/enti/${string}` | null;
} & Omit<SiopeMunicipalityYear, "geography">>;

/**
 * One year of payments for the Comuni matching a name, a tax code or an IPA code,
 * read from the committed detail artifacts. An exact name («Roma» for Roma Capitale)
 * answers alone and the other matches are only named; without one, names starting
 * with the words come first and larger Comuni before smaller ones. An empty result
 * means no Comune matched, never a zero.
 */
const MAX_PAYMENT_SEARCH_CACHE = 128;
const paymentSearchCache = new Map<string, ReturnType<typeof computeSiopeMunicipalityPayments>>();

function computeSiopeMunicipalityPayments(
  artifact: ValidatedArtifact,
  code: string | null,
  name: string | null,
  region: string | null,
) {
  let matches: Array<{ row: PackedRow; rank: number }>;
  if (code !== null) {
    const resolvedTax = artifact.rowsByTaxCode.has(code)
      ? code
      : artifact.taxCodeByIpaCode.get(code);
    const hit = resolvedTax ? artifact.rowsByTaxCode.get(resolvedTax) : undefined;
    const candidates = hit && (region === null || hit[4] === region) ? [hit] : [];
    matches = name === null
      ? candidates.map((row) => ({ row, rank: 1 }))
      : rankPrecomputedMunicipalityMatches(
          candidates,
          candidates.map((row) => municipalityNameKey(row[2])),
          name,
          (row) => row[2],
          (row) => row[5],
        );
  } else if (name === null) {
    matches = [];
    const rows = artifact.rows;
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      if (region === null || row[4] === region) matches.push({ row, rank: 1 });
    }
  } else {
    const keys = getArtifactNameKeys(artifact);
    matches = rankPrecomputedMunicipalityMatches(
      artifact.rows,
      keys,
      name,
      (row) => row[2],
      (row) => row[5],
      region === null ? undefined : (row) => row[4] === region,
    );
  }

  const exactName = matches.length > 0 && matches[0].rank === 0;
  let shownCount: number;
  if (exactName) {
    shownCount = 0;
    while (shownCount < matches.length && matches[shownCount].rank === 0) shownCount += 1;
  } else {
    shownCount = Math.min(matches.length, SIOPE_MUNICIPALITY_MATCH_LIMIT);
  }

  const latestArtifact = shownCount > 0 ? getArtifact(2026)! : null;
  const municipalities = new Array<SiopeMunicipalityMatch>(shownCount);
  for (let i = 0; i < shownCount; i += 1) {
    const row = matches[i].row;
    // Match exact identity name used by getSiopeMunicipalityDetail (latest year with that taxCode)
    // when validating geography name agreement for perSquareKmCents.
    const identityName = latestArtifact!.rowsByTaxCode.get(row[0])?.[2] ?? row[2];
    const geography = getMunicipalityGeographyByTaxCodeIfNameAgrees(artifact.year, row[0], identityName);
    municipalities[i] = {
      taxCode: row[0],
      codiceIpa: row[1],
      name: row[2],
      province: row[3],
      region: row[4],
      page: row[1] ? `/enti/${row[1]}` : null,
      year: artifact.year,
      latestMonth: artifact.latestMonth,
      completeness: artifact.completeness,
      observedAt: artifact.generatedAt,
      hasMovements: row[6] !== null,
      totalCents: row[6],
      population: row[5],
      perCapitaCents: row[6] !== null && row[5] !== null ? Math.round(row[6] / row[5]) : null,
      perSquareKmCents: eurosPerSquareKilometreCents(
        row[6],
        geography?.surfaceSquareMetres ?? null,
      ),
      titles: buildTitles(row, artifact),
    };
  }

  const otherEnd = Math.min(matches.length, shownCount + SIOPE_MUNICIPALITY_OTHER_NAMES_LIMIT);
  const otherMatches = new Array<string>(Math.max(0, otherEnd - shownCount));
  for (let i = shownCount; i < otherEnd; i += 1) {
    otherMatches[i - shownCount] = matches[i].row[2];
  }

  return {
    municipalities,
    selection: {
      total: matches.length,
      returned: municipalities.length,
      exactName,
      truncated: matches.length > municipalities.length,
      otherMatches,
    },
  };
}

export function findSiopeMunicipalityPayments(
  year: number,
  filters: { code?: string | null; name?: string | null; region?: string | null },
) {
  const artifact = getArtifact(year);
  if (!artifact) {
    throw new Error(`Anno SIOPE non disponibile. Anni validi: ${DETAIL_YEARS.join(", ")}.`);
  }
  const code = filters.code?.trim() || null;
  if (code !== null && !isCanonicalIpaCode(code)) {
    throw new Error("code: codice fiscale o Codice IPA non valido.");
  }
  const name = filters.name?.trim() ? municipalityNameKey(filters.name) : null;
  if (filters.name?.trim() && !name) throw new Error("query: nome del Comune non valido.");
  const region = filters.region ?? null;
  const cacheKey = `${year}\0${code ?? ""}\0${name ?? ""}\0${region ?? ""}`;
  const cached = paymentSearchCache.get(cacheKey);
  if (cached) return cached;

  const result = computeSiopeMunicipalityPayments(artifact, code, name, region);
  if (paymentSearchCache.size >= MAX_PAYMENT_SEARCH_CACHE) {
    const oldest = paymentSearchCache.keys().next().value;
    if (oldest !== undefined) paymentSearchCache.delete(oldest);
  }
  paymentSearchCache.set(cacheKey, result);
  return result;
}

/** Resolve the latest committed municipal identity without request-time I/O. */
export function getSiopeMunicipalityDetailByIpaCode(rawCode: string): SiopeMunicipalityDetail | null {
  const code = rawCode.trim();
  if (!isCanonicalIpaCode(code)) return null;
  for (let i = 0; i < DETAIL_YEARS.length; i += 1) {
    const taxCode = getArtifact(DETAIL_YEARS[i])?.taxCodeByIpaCode.get(code);
    if (taxCode) return getSiopeMunicipalityDetail(taxCode);
  }
  return null;
}

export type SiopeMunicipalityPeerObservation = Readonly<{
  taxCode: string;
  name: string;
  province: string;
  region: string | null;
  totalCents: number;
  perCapitaCents: number | null;
  perSquareKmCents: number;
  /** Packed SIOPE title amounts in `TITLE_ORDER`; null when the source omits the breakdown. */
  titleCents: readonly number[] | null;
  geography: MunicipalityGeography;
}>;

export type SiopeMunicipalityPeerCoverage = Readonly<{
  activeMunicipalities: number;
  withMovements: number;
  withoutMovements: number;
  withGeography: number;
  withMovementsAndGeography: number;
  withMovementsWithoutGeography: number;
}>;

const peerCoverageCache = new Map<number, SiopeMunicipalityPeerCoverage>();

export function getSiopeMunicipalityPeerCoverage(year: number): SiopeMunicipalityPeerCoverage {
  const cached = peerCoverageCache.get(year);
  if (cached) return cached;
  const artifact = getArtifact(year);
  if (!artifact) {
    return {
      activeMunicipalities: 0,
      withMovements: 0,
      withoutMovements: 0,
      withGeography: 0,
      withMovementsAndGeography: 0,
      withMovementsWithoutGeography: 0,
    };
  }

  let withMovements = 0;
  let withGeography = 0;
  let withMovementsAndGeography = 0;
  const rows = artifact.rows;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const hasMovements = row[6] !== null;
    const geography = getMunicipalityGeographyByTaxCodeIfNameAgrees(year, row[0], row[2]);
    if (hasMovements) withMovements += 1;
    if (geography !== null) {
      withGeography += 1;
      if (hasMovements && eurosPerSquareKilometreCents(row[6], geography.surfaceSquareMetres) !== null) {
        withMovementsAndGeography += 1;
      }
    }
  }
  const result: SiopeMunicipalityPeerCoverage = {
    activeMunicipalities: rows.length,
    withMovements,
    withoutMovements: rows.length - withMovements,
    withGeography,
    withMovementsAndGeography,
    withMovementsWithoutGeography: withMovements - withMovementsAndGeography,
  };
  peerCoverageCache.set(year, result);
  return result;
}

// Finite, deployment-bound years from the validated JSON snapshots.
const peerObservations = new Map<number, readonly SiopeMunicipalityPeerObservation[]>();
const topPeerObservationsByPerSquareKm = new Map<number, readonly SiopeMunicipalityPeerObservation[]>();

export function getSiopeMunicipalityPeerObservations(year: number): readonly SiopeMunicipalityPeerObservation[] {
  const cached = peerObservations.get(year);
  if (cached) return cached;
  const artifact = getArtifact(year);
  if (!artifact) return [];
  const rows = artifact.rows;
  const observations: SiopeMunicipalityPeerObservation[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const total = row[6];
    if (total === null) continue;
    const geography = getMunicipalityGeographyByTaxCodeIfNameAgrees(year, row[0], row[2]);
    if (!geography) continue;
    const perSquareKmCents = eurosPerSquareKilometreCents(total, geography.surfaceSquareMetres);
    if (perSquareKmCents === null) continue;
    observations.push({
      taxCode: row[0],
      name: row[2],
      province: row[3],
      region: row[4],
      totalCents: total,
      perCapitaCents: row[5] === null ? null : Math.round(total / row[5]),
      perSquareKmCents,
      titleCents: row[7],
      geography,
    });
  }
  peerObservations.set(year, observations);
  return observations;
}

/** Pre-sorted top 100 municipalities by €/km² for a validated SIOPE year. */
export function getTopSiopeMunicipalitiesByPerSquareKm(year: number): readonly SiopeMunicipalityPeerObservation[] {
  const cached = topPeerObservationsByPerSquareKm.get(year);
  if (cached) return cached;
  const sorted = getSiopeMunicipalityPeerObservations(year)
    .slice()
    .sort((left, right) => right.perSquareKmCents - left.perSquareKmCents)
    .slice(0, 100);
  topPeerObservationsByPerSquareKm.set(year, sorted);
  return sorted;
}

export type SiopeMunicipalityCompareRow = Readonly<{
  taxCode: string;
  codiceIpa: string;
  name: string;
  province: string;
  region: string | null;
  population: number | null;
  totalCents: number;
  /** Packed SIOPE title amounts in `TITLE_ORDER` (0, 1, 2, 3, 4, 5, 7). */
  titleCents: readonly number[] | null;
}>;

const compareRows = new Map<number, ReadonlyMap<string, SiopeMunicipalityCompareRow>>();

/**
 * Validated detail rows with an unambiguous Codice IPA and observed movements,
 * keyed by tax code. Used by the peer comparison; no new reads, no I/O.
 */
export function getSiopeMunicipalityCompareRows(year: number): ReadonlyMap<string, SiopeMunicipalityCompareRow> {
  const cached = compareRows.get(year);
  if (cached) return cached;
  const artifact = getArtifact(year);
  const rows = new Map<string, SiopeMunicipalityCompareRow>();
  const sourceRows = artifact?.rows ?? [];
  for (let i = 0; i < sourceRows.length; i += 1) {
    const row = sourceRows[i];
    if (row[1] === null || row[6] === null) continue;
    rows.set(row[0], {
      taxCode: row[0],
      codiceIpa: row[1],
      name: row[2],
      province: row[3],
      region: row[4],
      population: row[5],
      totalCents: row[6],
      titleCents: row[7],
    });
  }
  compareRows.set(year, rows);
  return rows;
}

let cachedPublicPaths: readonly `/enti/${string}`[] | null = null;

/**
 * Public paths of the municipal profile pages, enumerated from the committed
 * SIOPE detail snapshots without request-time I/O. The ETL publishes
 * `codiceIpa` only when the official registries map the municipality's tax
 * code to exactly one Codice IPA, so rows without an unambiguous Codice IPA
 * carry `null` and are excluded here explicitly. Every identifier used below
 * has already passed the fail-closed contract of `validateArtifact`.
 */
export function getMunicipalityEntityPublicPaths(): readonly `/enti/${string}`[] {
  if (cachedPublicPaths) return cachedPublicPaths;
  const codes = new Set<string>();
  const artifacts = getAllArtifacts();
  for (let a = 0; a < artifacts.length; a += 1) {
    const rows = artifacts[a].rows;
    for (let i = 0; i < rows.length; i += 1) {
      const code = rows[i][1];
      if (code !== null) codes.add(code);
    }
  }
  const collator = new Intl.Collator("en");
  cachedPublicPaths = [...codes]
    .sort((left, right) => collator.compare(left, right))
    .map((code) => `/enti/${encodeURIComponent(code)}` as const);
  return cachedPublicPaths;
}

let cachedSearchEntities: readonly IpaEntity[] | null = null;

/** Minimal IPA-compatible identities for offline municipal keyword search. */
export function getMunicipalitySearchEntities(): readonly IpaEntity[] {
  if (cachedSearchEntities) return cachedSearchEntities;
  const latest = getArtifact(2026)!;
  const seenIpa = new Set<string>();
  const entities: IpaEntity[] = [];
  const rows = latest.rows;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const codiceIpa = row[1];
    if (!codiceIpa || seenIpa.has(codiceIpa)) continue;
    seenIpa.add(codiceIpa);
    entities.push({
      codiceIpa,
      denominazione: row[2],
      codiceFiscale: row[0],
      tipologia: "Comune",
      codiceCategoria: null,
      codiceNatura: null,
      codiceAteco: null,
      inLiquidazione: null,
      codiceMiur: null,
      codiceIstat: null,
      acronimo: null,
      responsabile: { nome: null, cognome: null, titolo: null },
      sede: {
        codiceComuneIstat: null,
        codiceCatastaleComune: null,
        cap: null,
        indirizzo: null,
      },
      email: [],
      sitoIstituzionale: null,
      social: { facebook: null, linkedin: null, twitter: null, youtube: null },
      dataAggiornamento: null,
    });
  }
  cachedSearchEntities = entities;
  return cachedSearchEntities;
}
