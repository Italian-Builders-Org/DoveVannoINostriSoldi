import "server-only";

import { createHash } from "node:crypto";
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { gunzipSync } from "node:zlib";
import { ArtifactCache } from "@/lib/data/artifact-cache";
import {
  DEFAULT_COLLATOR,
  IT_COLLATOR,
  NS_PER_MS_BI,
  RACY_STAT_WINDOW_NS,
  ZERO_BI,
  captureStatSnapshot,
  compareCanonicalDecimals,
  decimalScale,
  deepFreeze,
  formatScaledBigInt,
  isCanonicalSignedDecimal,
  isCanonicalUnsignedDecimal,
  isImmutableProcurementProfile,
  isSignedDecimalSyntax,
  isSnapshotNonRacy,
  isUnsignedDecimalSyntax,
  isValidAwardIdFast,
  isValidCigFast,
  isValidIpaCodeFast,
  isValidIsoDate,
  isValidLocalOperatorRefFast,
  isValidPrefixHexFast,
  isValidSha256HexFast,
  markImmutableProcurementProfile,
  matchesFileStatEntry,
  matchesStatSnapshot,
  parseDecimalToBigInt,
  readFileStatEntry,
  registerFrozenProfileMetaJsonSha,
  sameFileStat,
  sha256FirstByte,
  sha256PrefixHex,
  singleFileFingerprintKey,
  statFingerprintKey,
  type FileStatEntry,
} from "@/lib/data/anac-procurement-runtime";
import type { IpaEntity } from "@/lib/ipa";

const DATASET = "anac-entity-procurement-page" as const;
const COHORT = "cig-2025-full" as const;
const SOURCE_SPEC_PATH = "scripts/etl/specs/anac-entity-procurement-page.source.json";
const PARENT_SPEC_PATH = "scripts/etl/specs/anac-entity-procurement.source.json";
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const PREFIX = /^[a-f0-9]{2}$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const ENTITY_PLACEHOLDERS = new Set([
  "", "-", "*", "N/A", "NA", "N.D.", "ND", "NULL", "NONE",
  "00000000000", "XXXXXXXXXXX", "XXXXXXXXXXXXXXXX",
]);
const CF_ODD_VALUES: Record<string, number> = {
  ...Object.fromEntries("0123456789".split("").map((char, index) => [char, [1, 0, 5, 7, 9, 13, 15, 17, 19, 21][index]])),
  ...Object.fromEntries("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((char, index) => [char, [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23][index]])),
};
const CF_EVEN_VALUES: Record<string, number> = Object.fromEntries("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((char, index) => [char, index]));
const MAX_META_BYTES = 1_000_000;
const MAX_SHARD_BYTES = 64 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;
const MAX_RECORDS_PER_SHARD = 20_000;
const MAX_OPERATORS = 10_000;
const MAX_PROCEDURES = 100_000;
const MAX_AWARDS = 250_000;
const MAX_CACHE_ENTRIES = 4;
const MAX_RECORD_CACHE_ENTRIES = 128;
// Shard line positions use Uint32Array starts/lengths so all offsets up to MAX_UNCOMPRESSED_BYTES stay exact.
const TEN_THOUSAND_BI = BigInt(10000);
const NEG_ONE_BI = BigInt(-1);
const LIMITATIONS = [
  "CIG, aggiudicazioni, aggiudicatari, stazioni e IPA sono snapshot cross-temporali",
  "la copertura nazionale corrente non e dichiarata",
  "il valore e importo di aggiudicazione dichiarato, non pagamento",
  "gli award multi-operatore o con identita irrisolte restano nel totale ente ma non nel ranking per valore",
  "ranking e drill-down sono descrittivi e non indicano illeciti",
] as const;

export type AnacAmountStatus =
  | "positive-exact-cent"
  | "positive-subcent"
  | "zero"
  | "negative"
  | "missing"
  | "invalid"
  | "conflicting";

export type AnacAwardAttribution =
  | "single-operator"
  | "multipart"
  | "ambiguous"
  | "no-awardee";

export type AnacEntityProcurementPageRecord = Readonly<{
  schemaVersion: 1;
  codiceIpa: string;
  codiceFiscaleEnte: string;
  summary: Readonly<{
    procedureCount: number;
    awardCount: number;
    awardValue: string;
    positiveAwardCount: number;
    awardeeCount: number;
    awardsWithStableAwardees: number;
    awardsWithoutStableAwardees: number;
    singleOperatorAwards: number;
    multipartOrAmbiguousAwards: number;
    attributedAwardValue: string;
    unattributedAwardValue: string;
  }>;
  operators: readonly Readonly<{
    ref: string;
    name: string;
    nameVariants: number;
    awardCount: number;
    attributedAwardCount: number;
    attributedValue: string;
    rankByCount: number;
    rankByValue: number | null;
  }>[];
  procedures: readonly Readonly<{
    cig: string;
    publishedAt: string | null;
  }>[];
  awards: readonly Readonly<{
    cig: string;
    awardId: string;
    awardedAt: string | null;
    amount: string | null;
    amountStatus: AnacAmountStatus;
    operatorRefs: readonly string[];
    attribution: AnacAwardAttribution;
  }>[];
}>;

export type AnacPageShardMeta = Readonly<{
  id: string;
  path: string;
  bytes: number;
  sha256: string;
  entities: number;
}>;

export type AnacEntityProcurementPageScope = Readonly<{
  cohort: typeof COHORT;
  publicationMonths: readonly number[];
  temporalAlignment: "cross-snapshot";
  nationalPopulationClaim: "not-asserted";
}>;

export type AnacEntityProcurementPageMeta = Readonly<{
  schemaVersion: 1;
  dataset: typeof DATASET;
  distributionKind: string;
  observedAt: string;
  generatedAt: string;
  scope: AnacEntityProcurementPageScope;
  contract: Readonly<Record<string, unknown>>;
  privacy: Readonly<Record<string, unknown>>;
  provenance: Readonly<Record<string, unknown>>;
  coverage: Readonly<Record<string, unknown>>;
  totals: Readonly<Record<string, unknown>>;
  shards: readonly AnacPageShardMeta[];
  sourceSpecSha256: string;
  limitations: readonly string[];
}>;

export type AnacEntityProcurementPageView = Readonly<{
  codiceIpa: string;
  cpvFilter?: string;
  awardYearFilter?: string;
  summary: AnacEntityProcurementPageRecord["summary"];
  operators: AnacEntityProcurementPageRecord["operators"];
  procedures: AnacEntityProcurementPageRecord["procedures"];
  awards: AnacEntityProcurementPageRecord["awards"];
  concentration: AnacEntityProcurementConcentration;
  meta: AnacEntityProcurementPageMeta;
}>;

export type AnacEntityProcurementPageState =
  | Readonly<{ status: "available"; profile: AnacEntityProcurementPageView }>
  | Readonly<{
      status: "not_found";
      reason: "entity-not-in-profile" | "no-published-profile";
      message: string;
    }>
  | Readonly<{
      status: "identity_drift";
      message: string;
    }>
  | Readonly<{
      status: "unavailable";
      reason: "artifact-missing" | "artifact-invalid";
      message: string;
    }>;

/** Decode a dynamic entity route without allowing malformed URL escapes to escape the 404 boundary. */
export function decodeEntityProcurementRouteCode(value: string): string | null {
  try {
    const decoded = decodeURIComponent(value).trim();
    return decoded || null;
  } catch {
    return null;
  }
}

/** Clamp a requested table page to the pages that actually exist. */
export function clampEntityProcurementPage(value: string, totalRows: number, pageSize: 25 | 50): number {
  const parsed = Number.parseInt(value, 10);
  const requested = Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
  const rows = Number.isSafeInteger(totalRows) && totalRows > 0 ? totalRows : 0;
  const pages = Math.max(1, Math.ceil(rows / pageSize));
  return Math.min(requested, pages);
}

export type AnacAwardAttributionCounts = Readonly<{
  singleOperator: number;
  multipart: number;
  ambiguous: number;
  noAwardee: number;
  notAttributed: number;
}>;

export const ANAC_CONCENTRATION_MIN_OBSERVATIONS = 30;
export const ANAC_CONCENTRATION_TOP_K = 10;
export const ANAC_CONCENTRATION_FORMULA = "sum-of-squared-percent-shares-0-10000" as const;
/** Raw digit budget for showing the reduced fraction in the UI; longer exact values stay truncated. */
export const ANAC_CONCENTRATION_READABLE_FRACTION_MAX_DIGITS = 18;

export type AnacConcentrationDimension = "count" | "value";
export type AnacConcentrationWithheldReason = "below-minimum-observations" | "zero-denominator";

export type AnacExactRatio = Readonly<{
  numerator: string;
  denominator: string;
}>;

export type AnacPublishedConcentration = Readonly<{
  status: "published";
  dimension: AnacConcentrationDimension;
  formula: typeof ANAC_CONCENTRATION_FORMULA;
  observationCount: number;
  minimumObservations: typeof ANAC_CONCENTRATION_MIN_OBSERVATIONS;
  operatorCount: number;
  includedTop: number;
  top1Ref: string;
  top1Name: string;
  marketTotal: string;
  top1Amount: string;
  top10Amount: string;
  top1Share: AnacExactRatio;
  top10Share: AnacExactRatio;
  hhi10000: AnacExactRatio;
}>;

export type AnacWithheldConcentration = Readonly<{
  status: "withheld";
  dimension: AnacConcentrationDimension;
  formula: typeof ANAC_CONCENTRATION_FORMULA;
  reason: AnacConcentrationWithheldReason;
  observationCount: number;
  minimumObservations: typeof ANAC_CONCENTRATION_MIN_OBSERVATIONS;
  operatorCount: number;
}>;

export type AnacConcentrationMetric = AnacPublishedConcentration | AnacWithheldConcentration;

export type AnacEntityProcurementConcentration = Readonly<{
  count: AnacConcentrationMetric;
  value: AnacConcentrationMetric;
}>;

/** Derive the public attribution caveat from the records, not copied summary counters. */
export function countAnacAwardAttributions(
  awards: readonly Pick<AnacEntityProcurementPageRecord["awards"][number], "attribution">[],
): AnacAwardAttributionCounts {
  const counts = { singleOperator: 0, multipart: 0, ambiguous: 0, noAwardee: 0 };
  for (const award of awards) {
    if (award.attribution === "single-operator") counts.singleOperator += 1;
    else if (award.attribution === "multipart") counts.multipart += 1;
    else if (award.attribution === "ambiguous") counts.ambiguous += 1;
    else if (award.attribution === "no-awardee") counts.noAwardee += 1;
  }
  return { ...counts, notAttributed: counts.multipart + counts.ambiguous + counts.noAwardee };
}

type JsonObject = Record<string, unknown>;

const EXPECTED_META_KEYS = [
  "schemaVersion",
  "dataset",
  "distributionKind",
  "observedAt",
  "generatedAt",
  "scope",
  "contract",
  "privacy",
  "provenance",
  "coverage",
  "totals",
  "shards",
  "sourceSpecSha256",
  "limitations",
] as const;
const EXPECTED_SCOPE_KEYS = [
  "cohort",
  "publicationMonths",
  "temporalAlignment",
  "nationalPopulationClaim",
] as const;
const EXPECTED_SHARD_KEYS = ["id", "path", "bytes", "sha256", "entities"] as const;
const EXPECTED_RECORD_KEYS = [
  "schemaVersion",
  "codiceIpa",
  "codiceFiscaleEnte",
  "summary",
  "operators",
  "procedures",
  "awards",
] as const;
const EXPECTED_SUMMARY_KEYS = [
  "procedureCount",
  "awardCount",
  "awardValue",
  "positiveAwardCount",
  "awardeeCount",
  "awardsWithStableAwardees",
  "awardsWithoutStableAwardees",
  "singleOperatorAwards",
  "multipartOrAmbiguousAwards",
  "attributedAwardValue",
  "unattributedAwardValue",
] as const;
const EXPECTED_OPERATOR_KEYS = [
  "ref",
  "name",
  "nameVariants",
  "awardCount",
  "attributedAwardCount",
  "attributedValue",
  "rankByCount",
  "rankByValue",
] as const;
const EXPECTED_PROCEDURE_KEYS = ["cig", "publishedAt"] as const;
const EXPECTED_AWARD_KEYS = [
  "cig",
  "awardId",
  "awardedAt",
  "amount",
  "amountStatus",
  "operatorRefs",
  "attribution",
] as const;
const EXPECTED_IPA_PROVENANCE_KEYS = [
  "datasetPageUrl", "resourcePageUrl", "resourceId", "downloadUrl", "sourceLastModified",
  "metadataModifiedAt", "assetObservedAt", "bytes", "sha256", "rows", "headers", "delimiter", "encoding", "license",
] as const;
const EXPECTED_PARENT_PROVENANCE_KEYS = [
  "datasetPageUrl", "resourcePageUrl", "resourceUrl", "resourceId", "sourceLastModified",
  "assetObservedAt", "archiveBytes", "archiveSha256", "member", "delimiter", "encoding", "headers",
  "parentSpecPath", "parentSpecSha256", "parentInputKey", "license",
] as const;

function object(value: unknown, label: string): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`ANAC entity page: ${label} non valido.`);
  }
  return value as JsonObject;
}

function exactKeys(value: JsonObject, expected: readonly string[], label: string): void {
  let count = 0;
  for (const key in value) {
    if (Object.hasOwn(value, key)) count += 1;
  }
  if (count !== expected.length) {
    throw new Error(`ANAC entity page: chiavi inattese in ${label}.`);
  }
  for (let i = 0; i < expected.length; i += 1) {
    if (!Object.prototype.propertyIsEnumerable.call(value, expected[i]!)) {
      throw new Error(`ANAC entity page: chiavi inattese in ${label}.`);
    }
  }
}

function text(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`ANAC entity page: ${label} non valido.`);
  }
  return value;
}

function normalizedText(value: string): string {
  return value.normalize("NFKC").trim().toUpperCase();
}

function validNumericTaxChecksum(value: string): boolean {
  if (!/^\d{11}$/.test(value)) return false;
  const oddIndexes = [0, 2, 4, 6, 8, 10];
  const evenIndexes = [1, 3, 5, 7, 9];
  const odd = oddIndexes.reduce((sum, index) => sum + Number(value[index]), 0);
  const even = evenIndexes.reduce((sum, index) => {
    const doubled = Number(value[index]) * 2;
    return sum + (doubled < 10 ? doubled : doubled - 9);
  }, 0);
  return (odd + even) % 10 === 0;
}

function validPersonTaxChecksum(value: string): boolean {
  if (!/^[A-Z0-9]{16}$/.test(value)) return false;
  let total = 0;
  for (let index = 0; index < 15; index += 1) {
    const character = value[index];
    if (!character) return false;
    if (index % 2 === 0) {
      total += CF_ODD_VALUES[character] ?? -100;
    } else {
      total += CF_EVEN_VALUES[character] ?? (Number.isInteger(Number(character)) ? Number(character) : -100);
    }
  }
  return total >= 0 && String.fromCharCode("A".charCodeAt(0) + (total % 26)) === value[15];
}

function validEntityCf(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const normalized = normalizedText(value);
  if (normalized !== value || ENTITY_PLACEHOLDERS.has(normalized)) return false;
  return validNumericTaxChecksum(normalized) || validPersonTaxChecksum(normalized);
}

function validCig(value: unknown): value is string {
  return isValidCigFast(value);
}

function validAwardId(value: unknown): value is string {
  return isValidAwardIdFast(value);
}

function nonNegativeInteger(value: unknown, label: string, maximum = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw new Error(`ANAC entity page: ${label} non valido.`);
  }
  return value;
}

function sha256(value: unknown, label: string): string {
  const candidate = text(value, label);
  if (!isValidSha256HexFast(candidate)) throw new Error(`ANAC entity page: SHA-256 ${label} non valido.`);
  return candidate;
}

function instant(value: unknown, label: string): string {
  const candidate = text(value, label);
  if (!INSTANT.test(candidate)) throw new Error(`ANAC entity page: ${label} non valido.`);
  const parsed = Date.parse(candidate);
  if (!Number.isFinite(parsed) || `${new Date(parsed).toISOString().slice(0, 19)}Z` !== candidate) {
    throw new Error(`ANAC entity page: ${label} non valido.`);
  }
  return candidate;
}

function date(value: unknown, label: string): string {
  const candidate = text(value, label);
  if (!isValidIsoDate(candidate)) {
    throw new Error(`ANAC entity page: ${label} non valido.`);
  }
  return candidate;
}

function nullableDate(value: unknown, label: string): string | null {
  if (value === null) return null;
  return date(value, label);
}

function decimal(value: unknown, label: string): string {
  const candidate = text(value, label);
  if (isCanonicalUnsignedDecimal(candidate)) return candidate;
  if (!isUnsignedDecimalSyntax(candidate)) throw new Error(`ANAC entity page: decimale ${label} non valido.`);
  throw new Error(`ANAC entity page: decimale ${label} non canonico.`);
}

function signedDecimal(value: unknown, label: string): string {
  const candidate = text(value, label);
  if (isCanonicalSignedDecimal(candidate)) return candidate;
  if (!isSignedDecimalSyntax(candidate)) throw new Error(`ANAC entity page: decimale ${label} non valido.`);
  throw new Error(`ANAC entity page: decimale ${label} non canonico.`);
}

function addDecimals(left: string, right: string): string {
  const leftScale = decimalScale(left);
  const rightScale = decimalScale(right);
  const scale = leftScale > rightScale ? leftScale : rightScale;
  return formatScaledBigInt(parseDecimalToBigInt(left, scale) + parseDecimalToBigInt(right, scale), scale);
}

function sumDecimals(values: readonly string[]): string {
  const len = values.length;
  if (len === 0) return "0";
  if (len === 1) return values[0]!;
  let scale = 0;
  for (let i = 0; i < len; i += 1) {
    const s = decimalScale(values[i]!);
    if (s > scale) scale = s;
  }
  let total = ZERO_BI;
  for (let i = 0; i < len; i += 1) {
    total += parseDecimalToBigInt(values[i]!, scale);
  }
  return formatScaledBigInt(total, scale);
}

function compareDecimals(left: string, right: string): number {
  return compareCanonicalDecimals(left, right);
}

function gcd(left: bigint, right: bigint): bigint {
  const zero = BigInt(0);
  let x = left < zero ? -left : left;
  let y = right < zero ? -right : right;
  while (y !== zero) {
    const remainder = x % y;
    x = y;
    y = remainder;
  }
  return x;
}

function reduceRatio(numerator: bigint, denominator: bigint): AnacExactRatio {
  const zero = BigInt(0);
  if (denominator <= zero) throw new Error("ANAC entity page: denominatore di concentrazione non valido.");
  if (numerator < zero) throw new Error("ANAC entity page: numeratore di concentrazione negativo.");
  if (numerator === zero) return { numerator: "0", denominator: "1" };
  const divisor = gcd(numerator, denominator);
  return { numerator: (numerator / divisor).toString(), denominator: (denominator / divisor).toString() };
}

function exactDecimalFromRatio(numerator: bigint, denominator: bigint): string | null {
  const reduced = reduceRatio(numerator, denominator);
  const numer = BigInt(reduced.numerator);
  const denom = BigInt(reduced.denominator);
  const zero = BigInt(0);
  const two = BigInt(2);
  const five = BigInt(5);
  const ten = BigInt(10);
  let rest = denom;
  while (rest % two === zero) rest /= two;
  while (rest % five === zero) rest /= five;
  if (rest !== BigInt(1)) return null;
  const integer = numer / denom;
  let remainder = numer % denom;
  if (remainder === zero) return integer.toString();
  const digits: string[] = [];
  while (remainder !== zero) {
    remainder *= ten;
    digits.push((remainder / denom).toString());
    remainder %= denom;
  }
  return addDecimals(`${integer.toString()}.${digits.join("")}`, "0");
}

function scaledIntegers(values: readonly string[]): { integers: bigint[]; total: bigint; scale: number } {
  const len = values.length;
  let scale = 0;
  for (let i = 0; i < len; i += 1) {
    const s = decimalScale(values[i]!);
    if (s > scale) scale = s;
  }
  const integers = new Array<bigint>(len);
  let total = ZERO_BI;
  for (let i = 0; i < len; i += 1) {
    const v = parseDecimalToBigInt(values[i]!, scale);
    integers[i] = v;
    total += v;
  }
  return { integers, total, scale };
}

export function sortOperatorsForConcentration(
  operators: AnacEntityProcurementPageRecord["operators"],
  dimension: AnacConcentrationDimension,
): AnacEntityProcurementPageRecord["operators"] {
  const filtered: AnacEntityProcurementPageRecord["operators"][number][] = [];
  for (let i = 0; i < operators.length; i += 1) {
    const op = operators[i]!;
    if (dimension === "count" || op.rankByValue !== null) filtered.push(op);
  }
  filtered.sort((left, right) => {
    const leftRank = dimension === "value" ? left.rankByValue ?? Number.MAX_SAFE_INTEGER : left.rankByCount;
    const rightRank = dimension === "value" ? right.rankByValue ?? Number.MAX_SAFE_INTEGER : right.rankByCount;
    return leftRank - rightRank || IT_COLLATOR.compare(left.name, right.name) || DEFAULT_COLLATOR.compare(left.ref, right.ref);
  });
  return filtered;
}

function withheldConcentration(
  dimension: AnacConcentrationDimension,
  reason: AnacConcentrationWithheldReason,
  observationCount: number,
  operatorCount: number,
): AnacWithheldConcentration {
  return {
    status: "withheld",
    dimension,
    formula: ANAC_CONCENTRATION_FORMULA,
    reason,
    observationCount,
    minimumObservations: ANAC_CONCENTRATION_MIN_OBSERVATIONS,
    operatorCount,
  };
}

function publishedConcentration(
  dimension: AnacConcentrationDimension,
  operators: AnacEntityProcurementPageRecord["operators"],
  weights: readonly string[],
  observationCount: number,
): AnacPublishedConcentration {
  const { integers, total, scale } = scaledIntegers(weights);
  if (total <= ZERO_BI) {
    throw new Error("ANAC entity page: mercato di concentrazione vuoto.");
  }
  const includedTop = Math.min(ANAC_CONCENTRATION_TOP_K, operators.length);
  const top1 = operators[0];
  if (!top1) throw new Error("ANAC entity page: Top 1 senza operatore.");
  const top1Integer = integers[0] ?? ZERO_BI;
  let top10Integer = ZERO_BI;
  for (let i = 0; i < includedTop; i += 1) top10Integer += integers[i]!;
  let sumSquares = ZERO_BI;
  for (let i = 0; i < integers.length; i += 1) {
    const v = integers[i]!;
    sumSquares += v * v;
  }
  const top1Amount = weights[0] ?? "0";
  const top10Amount = formatScaledBigInt(top10Integer, scale);
  return {
    status: "published",
    dimension,
    formula: ANAC_CONCENTRATION_FORMULA,
    observationCount,
    minimumObservations: ANAC_CONCENTRATION_MIN_OBSERVATIONS,
    operatorCount: operators.length,
    includedTop,
    top1Ref: top1.ref,
    top1Name: top1.name,
    marketTotal: dimension === "count" ? total.toString() : formatScaledBigInt(total, scale),
    top1Amount,
    top10Amount,
    top1Share: reduceRatio(top1Integer, total),
    top10Share: reduceRatio(top10Integer, total),
    hhi10000: reduceRatio(sumSquares * TEN_THOUSAND_BI, total * total),
  };
}

function deriveCountConcentration(
  operators: AnacEntityProcurementPageRecord["operators"],
  awardCount: number,
): AnacConcentrationMetric {
  const ranked = sortOperatorsForConcentration(operators, "count");
  if (awardCount < ANAC_CONCENTRATION_MIN_OBSERVATIONS) {
    return withheldConcentration("count", "below-minimum-observations", awardCount, ranked.length);
  }
  if (ranked.length === 0) {
    return withheldConcentration("count", "zero-denominator", awardCount, 0);
  }
  return publishedConcentration(
    "count",
    ranked,
    ranked.map((operator) => String(operator.awardCount)),
    awardCount,
  );
}

function deriveValueConcentration(
  operators: AnacEntityProcurementPageRecord["operators"],
  attributedAwardValue: string,
): AnacConcentrationMetric {
  const ranked = sortOperatorsForConcentration(operators, "value");
  const observationCount = ranked.reduce((sum, operator) => sum + operator.attributedAwardCount, 0);
  if (observationCount < ANAC_CONCENTRATION_MIN_OBSERVATIONS) {
    return withheldConcentration("value", "below-minimum-observations", observationCount, ranked.length);
  }
  const market = sumDecimals(ranked.map((operator) => operator.attributedValue));
  if (market === "0" || compareDecimals(market, attributedAwardValue) !== 0) {
    if (market === "0") return withheldConcentration("value", "zero-denominator", observationCount, ranked.length);
    throw new Error("ANAC entity page: mercato valore di concentrazione non riconciliato.");
  }
  return publishedConcentration(
    "value",
    ranked,
    ranked.map((operator) => operator.attributedValue),
    observationCount,
  );
}

/** Derive Top 1 / Top 10 shares and HHI from the already-reconciled ranking. */
export function deriveAnacEntityProcurementConcentration(
  record: Pick<AnacEntityProcurementPageRecord, "summary" | "operators">,
): AnacEntityProcurementConcentration {
  return {
    count: deriveCountConcentration(record.operators, record.summary.awardCount),
    value: deriveValueConcentration(record.operators, record.summary.attributedAwardValue),
  };
}

const EMPTY_ARRAY: readonly never[] = Object.freeze([]);
const EMPTY_SUMMARY: AnacEntityProcurementPageRecord["summary"] = Object.freeze({
  procedureCount: 0,
  awardCount: 0,
  awardValue: "0",
  positiveAwardCount: 0,
  awardeeCount: 0,
  awardsWithStableAwardees: 0,
  awardsWithoutStableAwardees: 0,
  singleOperatorAwards: 0,
  multipartOrAmbiguousAwards: 0,
  attributedAwardValue: "0",
  unattributedAwardValue: "0",
});
const EMPTY_CONCENTRATION: AnacEntityProcurementConcentration = Object.freeze({
  count: Object.freeze(withheldConcentration("count", "below-minimum-observations", 0, 0)),
  value: Object.freeze(withheldConcentration("value", "below-minimum-observations", 0, 0)),
});

const ATTR_SINGLE = 0;
const ATTR_MULTIPART = 1;
const ATTR_AMBIGUOUS = 2;
const ATTR_NO_AWARDEE = 3;

function attrToCode(attr: AnacAwardAttribution): number {
  if (attr === "single-operator") return ATTR_SINGLE;
  if (attr === "multipart") return ATTR_MULTIPART;
  if (attr === "ambiguous") return ATTR_AMBIGUOUS;
  return ATTR_NO_AWARDEE;
}

function mix32A(x: number): number {
  let h = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function mix32B(x: number): number {
  let h = Math.imul((x + 0x9e3779b9) | 0, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x165667b1);
  return (h ^ (h >>> 16)) >>> 0;
}

type CigSubsetCacheEntry = Readonly<{
  size: number;
  h2: number;
  bits: Uint32Array;
  view: AnacEntityProcurementPageView;
}>;

type ProfileIndex = {
  profile: AnacEntityProcurementPageView;
  cigToProcIdx: Map<string, number>;
  cigAwardOffsets: Int32Array;
  cigAwardIndices: Int32Array;
  opNameRank: Int32Array | null;
  filterCount: number;
  awardProcIdx: Int32Array;
  awardAttrCode: Uint8Array;
  awardIsPositive: Uint8Array;
  awardSingleOpIdx: Int32Array;
  awardOpOffsets: Int32Array;
  awardOpIndices: Int32Array;
  profileScale: number;
  awardScaledBig: bigint[];
  yearBuilt: boolean;
  awardsByYear: Map<string, Int32Array> | null;
  yearOptions: Readonly<{ years: readonly Readonly<{ year: string; awards: number }>[]; undated: number }> | null;
  emptyView: AnacEntityProcurementPageView | null;
  fullView: AnacEntityProcurementPageView | null;
  yearSubsets: Map<string, AnacEntityProcurementPageView>;
  cigSubsets: Map<number, CigSubsetCacheEntry[]>;
  cigSubsetCount: number;
};

const MAX_CIG_SUBSET_CACHE = 32;
const MAX_YEAR_SUBSET_CACHE = 16;
const profileCacheIds = new WeakMap<AnacEntityProcurementPageView, string>();
let nextProfileCacheId = 1;
const profileIndexCache = new ArtifactCache<ProfileIndex>(16, 4 * 1024 * 1024);
const inheritedOpNameRanks = new WeakMap<AnacEntityProcurementPageView, Int32Array>();

function getProfileCacheId(profile: AnacEntityProcurementPageView): string {
  let id = profileCacheIds.get(profile);
  if (id === undefined) {
    id = String(nextProfileCacheId);
    nextProfileCacheId += 1;
    profileCacheIds.set(profile, id);
  }
  return id;
}

function estimateProfileIndexWeight(idx: ProfileIndex): number {
  let bytes =
    idx.cigToProcIdx.size * 64 +
    idx.cigAwardOffsets.byteLength +
    idx.cigAwardIndices.byteLength +
    idx.awardProcIdx.byteLength +
    idx.awardAttrCode.byteLength +
    idx.awardIsPositive.byteLength +
    idx.awardSingleOpIdx.byteLength +
    idx.awardOpOffsets.byteLength +
    idx.awardOpIndices.byteLength +
    idx.awardScaledBig.length * 16 +
    2048;
  if (idx.opNameRank) bytes += idx.opNameRank.byteLength;
  return bytes;
}

// Reusable synchronous scratch buffers for subset derivation (non-reentrant, single-threaded JS).
let scratchOpStamp = new Int32Array(256);
let scratchOpGen = 0;
let scratchTouchedOps = new Int32Array(256);
let scratchOpAwardCount = new Int32Array(256);
let scratchOpAttrCount = new Int32Array(256);
let scratchOpAttrBig: bigint[] = new Array<bigint>(256).fill(ZERO_BI);
let scratchProcStamp = new Int32Array(256);
let scratchProcGen = 0;
let scratchProcIndices = new Int32Array(256);

function ensureOpScratch(opCount: number): number {
  if (scratchOpStamp.length < opCount) {
    let cap = scratchOpStamp.length;
    while (cap < opCount) cap *= 2;
    scratchOpStamp = new Int32Array(cap);
    scratchTouchedOps = new Int32Array(cap);
    scratchOpAwardCount = new Int32Array(cap);
    scratchOpAttrCount = new Int32Array(cap);
    scratchOpAttrBig = new Array<bigint>(cap).fill(ZERO_BI);
    scratchOpGen = 0;
  }
  scratchOpGen += 1;
  if (scratchOpGen === 0x7fffffff) {
    scratchOpStamp.fill(0);
    scratchOpGen = 1;
  }
  return scratchOpGen;
}

function ensureProcScratch(procCount: number): number {
  if (scratchProcStamp.length < procCount) {
    let cap = scratchProcStamp.length;
    while (cap < procCount) cap *= 2;
    scratchProcStamp = new Int32Array(cap);
    scratchProcIndices = new Int32Array(cap);
    scratchProcGen = 0;
  }
  scratchProcGen += 1;
  if (scratchProcGen === 0x7fffffff) {
    scratchProcStamp.fill(0);
    scratchProcGen = 1;
  }
  return scratchProcGen;
}

function freezeView(view: AnacEntityProcurementPageView): AnacEntityProcurementPageView {
  Object.freeze(view.procedures);
  Object.freeze(view.awards);
  Object.freeze(view.operators);
  Object.freeze(view.summary);
  Object.freeze(view.concentration);
  Object.freeze(view);
  markImmutableProcurementProfile(view);
  return view;
}

function buildProfileIndex(profile: AnacEntityProcurementPageView): ProfileIndex {
  const procedures = profile.procedures;
  const awards = profile.awards;
  const operators = profile.operators;
  const procCount = procedures.length;
  const awardCount = awards.length;
  const opCount = operators.length;

  const cigToProcIdx = new Map<string, number>();
  for (let i = 0; i < procCount; i += 1) {
    cigToProcIdx.set(procedures[i]!.cig, i);
  }

  const opRefToIdx = new Map<string, number>();
  for (let i = 0; i < opCount; i += 1) {
    opRefToIdx.set(operators[i]!.ref, i);
  }

  // Inherit precomputed collator rank if available; otherwise compute lazily only when multi-filtering or large subsets.
  const inheritedRank = inheritedOpNameRanks.get(profile);
  const opNameRank = inheritedRank && inheritedRank.length === opCount ? inheritedRank : null;

  const awardProcIdx = new Int32Array(awardCount);
  const awardAttrCode = new Uint8Array(awardCount);
  const awardIsPositive = new Uint8Array(awardCount);
  const awardSingleOpIdx = new Int32Array(awardCount);
  const awardOpOffsets = new Int32Array(awardCount + 1);
  const cigAwardCounts = new Int32Array(procCount);

  let totalOpRefs = 0;
  let profileScale = 0;
  for (let i = 0; i < awardCount; i += 1) {
    const award = awards[i]!;
    const pIdx = cigToProcIdx.get(award.cig);
    if (pIdx !== undefined) {
      awardProcIdx[i] = pIdx;
      cigAwardCounts[pIdx]! += 1;
    } else {
      awardProcIdx[i] = -1;
    }
    const attr = attrToCode(award.attribution);
    awardAttrCode[i] = attr;
    totalOpRefs += award.operatorRefs.length;
    awardOpOffsets[i + 1] = totalOpRefs;
    if (isPositiveAmountStatus(award.amountStatus)) {
      if (award.amount === null) throw new Error("Filtro ANAC con importo positivo mancante.");
      awardIsPositive[i] = 1;
      const s = decimalScale(award.amount);
      if (s > profileScale) profileScale = s;
    }
  }

  // Build CSR cig -> awards in exact profile.awards order.
  const cigAwardOffsets = new Int32Array(procCount + 1);
  let cursor = 0;
  for (let i = 0; i < procCount; i += 1) {
    cigAwardOffsets[i] = cursor;
    cursor += cigAwardCounts[i]!;
  }
  cigAwardOffsets[procCount] = cursor;
  const cigAwardIndices = new Int32Array(cursor);
  const writePos = new Int32Array(cigAwardOffsets);
  for (let i = 0; i < awardCount; i += 1) {
    const pIdx = awardProcIdx[i]!;
    if (pIdx >= 0) {
      cigAwardIndices[writePos[pIdx]!] = i;
      writePos[pIdx]! += 1;
    }
  }

  // Build CSR award -> operator indices and pre-scaled BigInt amounts.
  const awardOpIndices = new Int32Array(totalOpRefs);
  const awardScaledBig = new Array<bigint>(awardCount);
  let refPos = 0;
  for (let i = 0; i < awardCount; i += 1) {
    const award = awards[i]!;
    const refs = award.operatorRefs;
    for (let j = 0; j < refs.length; j += 1) {
      const opIdx = opRefToIdx.get(refs[j]!);
      if (opIdx === undefined) throw new Error("Filtro ANAC con operatore non riconciliato.");
      awardOpIndices[refPos] = opIdx;
      refPos += 1;
    }
    if (awardAttrCode[i] === ATTR_SINGLE) {
      const firstOp = refs.length > 0 ? opRefToIdx.get(refs[0]!) : undefined;
      awardSingleOpIdx[i] = firstOp !== undefined ? firstOp : -1;
    } else {
      awardSingleOpIdx[i] = -1;
    }
    if (awardIsPositive[i] === 1) {
      awardScaledBig[i] = parseDecimalToBigInt(award.amount!, profileScale);
    } else {
      awardScaledBig[i] = ZERO_BI;
    }
  }

  const idx: ProfileIndex = {
    profile,
    cigToProcIdx,
    cigAwardOffsets,
    cigAwardIndices,
    opNameRank,
    filterCount: 0,
    awardProcIdx,
    awardAttrCode,
    awardIsPositive,
    awardSingleOpIdx,
    awardOpOffsets,
    awardOpIndices,
    profileScale,
    awardScaledBig,
    yearBuilt: false,
    awardsByYear: null,
    yearOptions: null,
    emptyView: null,
    fullView: null,
    yearSubsets: new Map(),
    cigSubsets: new Map(),
    cigSubsetCount: 0,
  };
  profileIndexCache.set(getProfileCacheId(profile), idx, estimateProfileIndexWeight(idx));
  return idx;
}

function ensureOpNameRank(idx: ProfileIndex): Int32Array {
  if (idx.opNameRank) return idx.opNameRank;
  const operators = idx.profile.operators;
  const opCount = operators.length;
  const nameOrder = new Array<number>(opCount);
  for (let i = 0; i < opCount; i += 1) nameOrder[i] = i;
  nameOrder.sort((a, b) => {
    const left = operators[a]!;
    const right = operators[b]!;
    return IT_COLLATOR.compare(left.name, right.name) || DEFAULT_COLLATOR.compare(left.ref, right.ref);
  });
  const opNameRank = new Int32Array(opCount);
  for (let rank = 0; rank < opCount; rank += 1) {
    opNameRank[nameOrder[rank]!] = rank;
  }
  idx.opNameRank = opNameRank;
  profileIndexCache.updateBytes(getProfileCacheId(idx.profile), estimateProfileIndexWeight(idx));
  return opNameRank;
}

function getProfileIndex(profile: AnacEntityProcurementPageView): ProfileIndex {
  return profileIndexCache.get(getProfileCacheId(profile)) ?? buildProfileIndex(profile);
}

function ensureYearIndex(idx: ProfileIndex): void {
  if (idx.yearBuilt) return;
  const awards = idx.profile.awards;
  const groups = new Map<string, number[]>();
  for (let i = 0; i < awards.length; i += 1) {
    const year = awardYear(awards[i]!);
    let list = groups.get(year);
    if (!list) {
      list = [];
      groups.set(year, list);
    }
    list.push(i);
  }
  const awardsByYear = new Map<string, Int32Array>();
  const yearList: { year: string; awards: number }[] = [];
  let undated = 0;
  for (const [year, list] of groups) {
    const arr = new Int32Array(list.length);
    for (let i = 0; i < list.length; i += 1) arr[i] = list[i]!;
    awardsByYear.set(year, arr);
    if (year === "undated") {
      undated = list.length;
    } else {
      yearList.push({ year, awards: list.length });
    }
  }
  yearList.sort((a, b) => DEFAULT_COLLATOR.compare(b.year, a.year));
  idx.awardsByYear = awardsByYear;
  idx.yearOptions = { years: yearList, undated };
  idx.yearBuilt = true;
}

function fullViewForProfile(idx: ProfileIndex): AnacEntityProcurementPageView {
  if (!idx.fullView) {
    const s = idx.profile.summary;
    const canonicalSummary = Object.freeze({
      procedureCount: s.procedureCount,
      awardCount: s.awardCount,
      awardValue: s.awardValue,
      positiveAwardCount: s.positiveAwardCount,
      awardeeCount: s.awardeeCount,
      awardsWithStableAwardees: s.awardsWithStableAwardees,
      awardsWithoutStableAwardees: s.awardsWithoutStableAwardees,
      singleOperatorAwards: s.singleOperatorAwards,
      multipartOrAmbiguousAwards: s.multipartOrAmbiguousAwards,
      attributedAwardValue: s.attributedAwardValue,
      unattributedAwardValue: s.unattributedAwardValue,
    });
    const view = freezeView({ ...idx.profile, summary: canonicalSummary });
    idx.fullView = view;
    profileCacheIds.set(view, getProfileCacheId(idx.profile));
  }
  return idx.fullView;
}

function emptyViewForProfile(idx: ProfileIndex): AnacEntityProcurementPageView {
  if (!idx.emptyView) {
    idx.emptyView = freezeView({
      ...idx.profile,
      procedures: EMPTY_ARRAY,
      awards: EMPTY_ARRAY,
      operators: EMPTY_ARRAY,
      summary: EMPTY_SUMMARY,
      concentration: EMPTY_CONCENTRATION,
    });
  }
  return idx.emptyView;
}

function deriveSubsetFromIndex(
  idx: ProfileIndex,
  procedures: AnacEntityProcurementPageRecord["procedures"],
  awardIndices: readonly number[] | Int32Array,
  awardLen: number,
): AnacEntityProcurementPageView {
  const profile = idx.profile;
  if (awardLen === 0) {
    if (procedures.length === 0) return emptyViewForProfile(idx);
    return freezeView({
      ...profile,
      procedures,
      awards: EMPTY_ARRAY,
      operators: EMPTY_ARRAY,
      summary: { ...EMPTY_SUMMARY, procedureCount: procedures.length },
      concentration: EMPTY_CONCENTRATION,
    });
  }

  const baseAwards = profile.awards;
  const baseOperators = profile.operators;
  const opCount = baseOperators.length;
  const gen = ensureOpScratch(opCount);
  const opStamp = scratchOpStamp;
  const touchedOps = scratchTouchedOps;
  const opAwardCount = scratchOpAwardCount;
  const opAttrCount = scratchOpAttrCount;
  const opAttrBig = scratchOpAttrBig;

  const awardAttrCode = idx.awardAttrCode;
  const awardIsPositive = idx.awardIsPositive;
  const awardSingleOpIdx = idx.awardSingleOpIdx;
  const awardOpOffsets = idx.awardOpOffsets;
  const awardOpIndices = idx.awardOpIndices;
  const awardScaledBig = idx.awardScaledBig;
  const profileScale = idx.profileScale;

  const awards = new Array<AnacEntityProcurementPageRecord["awards"][number]>(awardLen);
  let touchedCount = 0;
  let positiveAwardCount = 0;
  let singleCount = 0;
  let multipartCount = 0;
  let ambiguousCount = 0;
  let noAwardeeCount = 0;
  let attributedTotal = ZERO_BI;
  let unattributedTotal = ZERO_BI;

  for (let i = 0; i < awardLen; i += 1) {
    const aIdx = awardIndices[i]!;
    awards[i] = baseAwards[aIdx]!;
    const attr = awardAttrCode[aIdx]!;
    if (attr === ATTR_SINGLE) singleCount += 1;
    else if (attr === ATTR_MULTIPART) multipartCount += 1;
    else if (attr === ATTR_AMBIGUOUS) ambiguousCount += 1;
    else noAwardeeCount += 1;

    const opStart = awardOpOffsets[aIdx]!;
    const opEnd = awardOpOffsets[aIdx + 1]!;
    for (let j = opStart; j < opEnd; j += 1) {
      const opIdx = awardOpIndices[j]!;
      if (opStamp[opIdx] !== gen) {
        opStamp[opIdx] = gen;
        touchedOps[touchedCount] = opIdx;
        touchedCount += 1;
        opAwardCount[opIdx] = 1;
        opAttrCount[opIdx] = 0;
        opAttrBig[opIdx] = ZERO_BI;
      } else {
        opAwardCount[opIdx]! += 1;
      }
    }

    if (awardIsPositive[aIdx] === 1) {
      positiveAwardCount += 1;
      const amt = awardScaledBig[aIdx]!;
      if (attr === ATTR_SINGLE) {
        const sOp = awardSingleOpIdx[aIdx]!;
        if (sOp < 0) throw new Error("Filtro ANAC con attribuzione non riconciliata.");
        opAttrCount[sOp]! += 1;
        opAttrBig[sOp] = opAttrBig[sOp]! + amt;
        attributedTotal += amt;
      } else {
        unattributedTotal += amt;
      }
    }
  }

  // Sort touched operator indices ascending to preserve exact profile.operators order.
  const touched = new Array<number>(touchedCount);
  let alreadyOrdered = true;
  let prevOp = -1;
  for (let i = 0; i < touchedCount; i += 1) {
    const opIdx = touchedOps[i]!;
    if (opIdx < prevOp) alreadyOrdered = false;
    prevOp = opIdx;
    touched[i] = opIdx;
  }
  if (!alreadyOrdered) touched.sort((a, b) => a - b);

  type MutableOperator = {
    ref: string;
    name: string;
    nameVariants: number;
    awardCount: number;
    attributedAwardCount: number;
    attributedValue: string;
    rankByCount: number;
    rankByValue: number | null;
  };
  idx.filterCount += 1;
  const useRank = idx.opNameRank !== null || idx.filterCount >= 2 || touchedCount * 2 >= opCount;
  const opNameRank = useRank ? ensureOpNameRank(idx) : null;
  const operators = new Array<MutableOperator>(touchedCount);
  const childOpNameRank = opNameRank ? new Int32Array(touchedCount) : null;
  const byCountIdx = new Array<number>(touchedCount);
  const byValueIdx: number[] = [];

  for (let i = 0; i < touchedCount; i += 1) {
    const opIdx = touched[i]!;
    const base = baseOperators[opIdx]!;
    const valBig = opAttrBig[opIdx]!;
    const attrVal = valBig === ZERO_BI ? "0" : formatScaledBigInt(valBig, profileScale);
    operators[i] = {
      ...base,
      awardCount: opAwardCount[opIdx]!,
      attributedAwardCount: opAttrCount[opIdx]!,
      attributedValue: attrVal,
      rankByCount: 0,
      rankByValue: null,
    };
    if (childOpNameRank && opNameRank) childOpNameRank[i] = opNameRank[opIdx]!;
    byCountIdx[i] = i;
    if (valBig !== ZERO_BI) byValueIdx.push(i);
  }

  if (opNameRank) {
    byCountIdx.sort((a, b) => {
      const oa = touched[a]!;
      const ob = touched[b]!;
      return opAwardCount[ob]! - opAwardCount[oa]! || opNameRank[oa]! - opNameRank[ob]!;
    });

    byValueIdx.sort((a, b) => {
      const oa = touched[a]!;
      const ob = touched[b]!;
      const va = opAttrBig[oa]!;
      const vb = opAttrBig[ob]!;
      return (vb > va ? 1 : vb < va ? -1 : 0) || opNameRank[oa]! - opNameRank[ob]!;
    });
  } else {
    byCountIdx.sort((a, b) => {
      const oa = touched[a]!;
      const ob = touched[b]!;
      const diff = opAwardCount[ob]! - opAwardCount[oa]!;
      if (diff !== 0) return diff;
      const la = operators[a]!;
      const lb = operators[b]!;
      return IT_COLLATOR.compare(la.name, lb.name) || DEFAULT_COLLATOR.compare(la.ref, lb.ref);
    });

    byValueIdx.sort((a, b) => {
      const oa = touched[a]!;
      const ob = touched[b]!;
      const va = opAttrBig[oa]!;
      const vb = opAttrBig[ob]!;
      if (vb !== va) return vb > va ? 1 : -1;
      const la = operators[a]!;
      const lb = operators[b]!;
      return IT_COLLATOR.compare(la.name, lb.name) || DEFAULT_COLLATOR.compare(la.ref, lb.ref);
    });
  }

  for (let i = 0; i < touchedCount; i += 1) {
    const cur = operators[byCountIdx[i]!]!;
    if (i > 0) {
      const prev = operators[byCountIdx[i - 1]!]!;
      cur.rankByCount = prev.awardCount === cur.awardCount ? prev.rankByCount : i + 1;
    } else {
      cur.rankByCount = 1;
    }
  }

  for (let i = 0; i < byValueIdx.length; i += 1) {
    const cur = operators[byValueIdx[i]!]!;
    if (i > 0) {
      const prev = operators[byValueIdx[i - 1]!]!;
      cur.rankByValue = opAttrBig[touched[byValueIdx[i - 1]!]!] === opAttrBig[touched[byValueIdx[i]!]!]
        ? prev.rankByValue
        : i + 1;
    } else {
      cur.rankByValue = 1;
    }
  }

  const attributedAwardValue = attributedTotal === ZERO_BI ? "0" : formatScaledBigInt(attributedTotal, profileScale);
  const unattributedAwardValue = unattributedTotal === ZERO_BI ? "0" : formatScaledBigInt(unattributedTotal, profileScale);
  const totalBig = attributedTotal + unattributedTotal;
  const awardValue = totalBig === ZERO_BI ? "0" : formatScaledBigInt(totalBig, profileScale);

  const summary = {
    procedureCount: procedures.length,
    awardCount: awardLen,
    awardValue,
    positiveAwardCount,
    awardeeCount: touchedCount,
    awardsWithStableAwardees: singleCount + multipartCount,
    awardsWithoutStableAwardees: ambiguousCount + noAwardeeCount,
    singleOperatorAwards: singleCount,
    multipartOrAmbiguousAwards: multipartCount + ambiguousCount,
    attributedAwardValue,
    unattributedAwardValue,
  };

  // Fused exact concentration from already-sorted byCountIdx / byValueIdx + pre-scaled BigInts.
  let countMetric: AnacConcentrationMetric;
  if (awardLen < ANAC_CONCENTRATION_MIN_OBSERVATIONS) {
    countMetric = withheldConcentration("count", "below-minimum-observations", awardLen, touchedCount);
  } else if (touchedCount === 0) {
    countMetric = withheldConcentration("count", "zero-denominator", awardLen, 0);
  } else {
    const includedTop = touchedCount < ANAC_CONCENTRATION_TOP_K ? touchedCount : ANAC_CONCENTRATION_TOP_K;
    const top1 = operators[byCountIdx[0]!]!;
    let totalCount = ZERO_BI;
    let top10Count = ZERO_BI;
    let sumSquares = ZERO_BI;
    for (let i = 0; i < touchedCount; i += 1) {
      const c = BigInt(operators[byCountIdx[i]!]!.awardCount);
      totalCount += c;
      if (i < includedTop) top10Count += c;
      sumSquares += c * c;
    }
    const top1Int = BigInt(top1.awardCount);
    countMetric = {
      status: "published",
      dimension: "count",
      formula: ANAC_CONCENTRATION_FORMULA,
      observationCount: awardLen,
      minimumObservations: ANAC_CONCENTRATION_MIN_OBSERVATIONS,
      operatorCount: touchedCount,
      includedTop,
      top1Ref: top1.ref,
      top1Name: top1.name,
      marketTotal: totalCount.toString(),
      top1Amount: String(top1.awardCount),
      top10Amount: top10Count.toString(),
      top1Share: reduceRatio(top1Int, totalCount),
      top10Share: reduceRatio(top10Count, totalCount),
      hhi10000: reduceRatio(sumSquares * TEN_THOUSAND_BI, totalCount * totalCount),
    };
  }

  let valueMetric: AnacConcentrationMetric;
  const valOpCount = byValueIdx.length;
  let valObsCount = 0;
  for (let i = 0; i < valOpCount; i += 1) {
    valObsCount += operators[byValueIdx[i]!]!.attributedAwardCount;
  }
  if (valObsCount < ANAC_CONCENTRATION_MIN_OBSERVATIONS) {
    valueMetric = withheldConcentration("value", "below-minimum-observations", valObsCount, valOpCount);
  } else if (attributedTotal === ZERO_BI || valOpCount === 0) {
    valueMetric = withheldConcentration("value", "zero-denominator", valObsCount, valOpCount);
  } else {
    const includedTop = valOpCount < ANAC_CONCENTRATION_TOP_K ? valOpCount : ANAC_CONCENTRATION_TOP_K;
    const top1 = operators[byValueIdx[0]!]!;
    const top1Big = opAttrBig[touched[byValueIdx[0]!]!]!;
    let top10Big = ZERO_BI;
    let sumSquares = ZERO_BI;
    for (let i = 0; i < valOpCount; i += 1) {
      const v = opAttrBig[touched[byValueIdx[i]!]!]!;
      if (i < includedTop) top10Big += v;
      sumSquares += v * v;
    }
    valueMetric = {
      status: "published",
      dimension: "value",
      formula: ANAC_CONCENTRATION_FORMULA,
      observationCount: valObsCount,
      minimumObservations: ANAC_CONCENTRATION_MIN_OBSERVATIONS,
      operatorCount: valOpCount,
      includedTop,
      top1Ref: top1.ref,
      top1Name: top1.name,
      marketTotal: attributedAwardValue,
      top1Amount: top1.attributedValue,
      top10Amount: formatScaledBigInt(top10Big, profileScale),
      top1Share: reduceRatio(top1Big, attributedTotal),
      top10Share: reduceRatio(top10Big, attributedTotal),
      hhi10000: reduceRatio(sumSquares * TEN_THOUSAND_BI, attributedTotal * attributedTotal),
    };
  }

  const view = freezeView({
    ...profile,
    procedures,
    awards,
    operators,
    summary,
    concentration: { count: countMetric, value: valueMetric },
  });
  if (childOpNameRank) inheritedOpNameRanks.set(view, childOpNameRank);
  return view;
}

/** Recompute the existing accounting contract after selecting whole CIGs.
 * Operator references stay stable across filters; multipart values stay unallocated.
 */
export function selectAnacEntityProcurementCigs(
  profile: AnacEntityProcurementPageView,
  selectedCigs: ReadonlySet<string>,
): AnacEntityProcurementPageView {
  if (!isImmutableProcurementProfile(profile)) {
    const procedures = profile.procedures.filter((procedure) => selectedCigs.has(procedure.cig));
    if (procedures.length !== selectedCigs.size) throw new Error("Filtro ANAC con CIG esterni al profilo.");
    const awards = profile.awards.filter((award) => selectedCigs.has(award.cig));
    return deriveProcurementSubset(profile, procedures, awards);
  }

  const idx = getProfileIndex(profile);
  const size = selectedCigs.size;
  const procCount = profile.procedures.length;
  if (size > procCount) throw new Error("Filtro ANAC con CIG esterni al profilo.");
  if (size === 0) return emptyViewForProfile(idx);

  const cigToProcIdx = idx.cigToProcIdx;
  if (size === procCount) {
    for (const cig of selectedCigs) {
      if (!cigToProcIdx.has(cig)) throw new Error("Filtro ANAC con CIG esterni al profilo.");
    }
    return fullViewForProfile(idx);
  }

  ensureProcScratch(procCount);
  const procIndices = scratchProcIndices;
  let h1 = 0;
  let h2 = 0;
  let k = 0;
  for (const cig of selectedCigs) {
    const pIdx = cigToProcIdx.get(cig);
    if (pIdx === undefined) throw new Error("Filtro ANAC con CIG esterni al profilo.");
    procIndices[k] = pIdx;
    k += 1;
    h1 = (h1 + mix32A(pIdx)) >>> 0;
    h2 = (h2 ^ mix32B(pIdx)) >>> 0;
  }

  // Exact content-verified subset lookup (immune to Set mutation and hash collision).
  const bucket = idx.cigSubsets.get(h1);
  if (bucket) {
    for (let b = 0; b < bucket.length; b += 1) {
      const entry = bucket[b]!;
      if (entry.size !== size || entry.h2 !== h2) continue;
      const bits = entry.bits;
      let match = true;
      for (let i = 0; i < size; i += 1) {
        const pIdx = procIndices[i]!;
        if ((bits[pIdx >>> 5]! & (1 << (pIdx & 31))) === 0) {
          match = false;
          break;
        }
      }
      if (match) return entry.view;
    }
  }

  // Sort selected procedure indices to preserve exact profile.procedures order.
  const sortedProcs = procIndices.subarray(0, size);
  let procsSorted = true;
  for (let i = 1; i < size; i += 1) {
    if (sortedProcs[i]! < sortedProcs[i - 1]!) {
      procsSorted = false;
      break;
    }
  }
  if (!procsSorted) sortedProcs.sort();

  const baseProcedures = profile.procedures;
  const procedures = new Array<AnacEntityProcurementPageRecord["procedures"][number]>(size);
  const cigAwardOffsets = idx.cigAwardOffsets;
  const cigAwardIndices = idx.cigAwardIndices;
  let awardTotal = 0;
  for (let i = 0; i < size; i += 1) {
    const pIdx = sortedProcs[i]!;
    procedures[i] = baseProcedures[pIdx]!;
    awardTotal += cigAwardOffsets[pIdx + 1]! - cigAwardOffsets[pIdx]!;
  }

  const selectedAwardIndices = new Int32Array(awardTotal);
  let aPos = 0;
  let awardsSorted = true;
  let prevAward = -1;
  for (let i = 0; i < size; i += 1) {
    const pIdx = sortedProcs[i]!;
    const start = cigAwardOffsets[pIdx]!;
    const end = cigAwardOffsets[pIdx + 1]!;
    for (let j = start; j < end; j += 1) {
      const aIdx = cigAwardIndices[j]!;
      if (aIdx < prevAward) awardsSorted = false;
      prevAward = aIdx;
      selectedAwardIndices[aPos] = aIdx;
      aPos += 1;
    }
  }
  if (!awardsSorted) selectedAwardIndices.sort();

  const view = deriveSubsetFromIndex(idx, procedures, selectedAwardIndices, awardTotal);

  if (idx.cigSubsetCount < MAX_CIG_SUBSET_CACHE) {
    const bits = new Uint32Array((procCount + 31) >>> 5);
    for (let i = 0; i < size; i += 1) {
      const pIdx = sortedProcs[i]!;
      bits[pIdx >>> 5]! |= 1 << (pIdx & 31);
    }
    const entry: CigSubsetCacheEntry = { size, h2, bits, view };
    if (bucket) {
      bucket.push(entry);
    } else {
      idx.cigSubsets.set(h1, [entry]);
    }
    idx.cigSubsetCount += 1;
  }

  return view;
}

export function parseAnacAwardYearFilter(value: unknown): string {
  if (value === undefined || value === "") return "";
  if (typeof value === "string") {
    if (value === "undated") return "undated";
    if (value.length === 4) {
      const c0 = value.charCodeAt(0);
      const c1 = value.charCodeAt(1);
      const c2 = value.charCodeAt(2);
      const c3 = value.charCodeAt(3);
      if (c0 >= 49 && c0 <= 57 && c1 >= 48 && c1 <= 57 && c2 >= 48 && c2 <= 57 && c3 >= 48 && c3 <= 57) {
        return value;
      }
    }
  }
  throw new Error("Anno di aggiudicazione non valido.");
}

function awardYear(award: AnacEntityProcurementPageRecord["awards"][number]): string {
  return nullableDate(award.awardedAt, "awardedAt")?.slice(0, 4) ?? "undated";
}

export function anacAwardYearOptions(profile: Pick<AnacEntityProcurementPageView, "awards">) {
  if (isImmutableProcurementProfile(profile)) {
    const idx = getProfileIndex(profile as AnacEntityProcurementPageView);
    ensureYearIndex(idx);
    const cached = idx.yearOptions!;
    return {
      years: cached.years.map((item) => ({ year: item.year, awards: item.awards })),
      undated: cached.undated,
    };
  }
  const counts = new Map<string, number>();
  for (let i = 0; i < profile.awards.length; i += 1) {
    const year = awardYear(profile.awards[i]!);
    counts.set(year, (counts.get(year) ?? 0) + 1);
  }
  const years: { year: string; awards: number }[] = [];
  for (const [year, awards] of counts) {
    if (year !== "undated") years.push({ year, awards });
  }
  years.sort((a, b) => DEFAULT_COLLATOR.compare(b.year, a.year));
  return {
    years,
    undated: counts.get("undated") ?? 0,
  };
}

/** An award-year subset of the locked CIG cohort, never a historical market. */
export function filterAnacProcurementByAwardYear(profile: AnacEntityProcurementPageView, value: unknown): AnacEntityProcurementPageView {
  const selected = parseAnacAwardYearFilter(value);
  if (!selected) return profile;
  if (!isImmutableProcurementProfile(profile)) {
    const awards = profile.awards.filter((award) => awardYear(award) === selected);
    const cigs = new Set(awards.map((award) => award.cig));
    const procedures = profile.procedures.filter((procedure) => cigs.has(procedure.cig));
    return { ...deriveProcurementSubset(profile, procedures, awards), awardYearFilter: selected };
  }

  const idx = getProfileIndex(profile);
  const cached = idx.yearSubsets.get(selected);
  if (cached) return cached;

  ensureYearIndex(idx);
  const yearAwards = idx.awardsByYear!.get(selected);
  let view: AnacEntityProcurementPageView;
  if (!yearAwards || yearAwards.length === 0) {
    view = freezeView({ ...emptyViewForProfile(idx), awardYearFilter: selected });
  } else {
    const procCount = profile.procedures.length;
    const pGen = ensureProcScratch(procCount);
    const pStamp = scratchProcStamp;
    const pList = scratchProcIndices;
    const awardProcIdx = idx.awardProcIdx;
    let pCount = 0;
    let pSorted = true;
    let prevP = -1;
    for (let i = 0; i < yearAwards.length; i += 1) {
      const pIdx = awardProcIdx[yearAwards[i]!]!;
      if (pIdx >= 0 && pStamp[pIdx] !== pGen) {
        pStamp[pIdx] = pGen;
        if (pIdx < prevP) pSorted = false;
        prevP = pIdx;
        pList[pCount] = pIdx;
        pCount += 1;
      }
    }
    const selectedProcs = pList.subarray(0, pCount);
    if (!pSorted) selectedProcs.sort();
    const baseProcedures = profile.procedures;
    const procedures = new Array<AnacEntityProcurementPageRecord["procedures"][number]>(pCount);
    for (let i = 0; i < pCount; i += 1) {
      procedures[i] = baseProcedures[selectedProcs[i]!]!;
    }
    const baseSubset = deriveSubsetFromIndex(idx, procedures, yearAwards, yearAwards.length);
    view = freezeView({ ...baseSubset, awardYearFilter: selected });
  }

  if (idx.yearSubsets.size < MAX_YEAR_SUBSET_CACHE) {
    idx.yearSubsets.set(selected, view);
  }
  return view;
}

function deriveProcurementSubset(
  profile: AnacEntityProcurementPageView,
  procedures: AnacEntityProcurementPageRecord["procedures"],
  awards: AnacEntityProcurementPageRecord["awards"],
): AnacEntityProcurementPageView {
  const opCount = profile.operators.length;
  const byRef = new Map<string, number>();
  for (let i = 0; i < opCount; i += 1) byRef.set(profile.operators[i]!.ref, i);

  const awardCounts = new Int32Array(opCount);
  const attrCounts = new Int32Array(opCount);
  let maxScale = 0;
  for (let i = 0; i < awards.length; i += 1) {
    const award = awards[i]!;
    if (isPositiveAmountStatus(award.amountStatus) && award.amount !== null) {
      const s = decimalScale(award.amount);
      if (s > maxScale) maxScale = s;
    }
  }
  const attrTotals = new Array<bigint>(opCount).fill(ZERO_BI);
  let attributedTotal = ZERO_BI;
  let unattributedTotal = ZERO_BI;
  let positiveAwardCount = 0;
  let singleCount = 0;
  let multipartCount = 0;
  let ambiguousCount = 0;
  let noAwardeeCount = 0;

  for (let i = 0; i < awards.length; i += 1) {
    const award = awards[i]!;
    if (award.attribution === "single-operator") singleCount += 1;
    else if (award.attribution === "multipart") multipartCount += 1;
    else if (award.attribution === "ambiguous") ambiguousCount += 1;
    else noAwardeeCount += 1;

    for (let j = 0; j < award.operatorRefs.length; j += 1) {
      const opIdx = byRef.get(award.operatorRefs[j]!);
      if (opIdx === undefined) throw new Error("Filtro ANAC con operatore non riconciliato.");
      awardCounts[opIdx]! += 1;
    }
    if (!isPositiveAmountStatus(award.amountStatus)) continue;
    if (award.amount === null) throw new Error("Filtro ANAC con importo positivo mancante.");
    positiveAwardCount += 1;
    const amt = parseDecimalToBigInt(award.amount, maxScale);
    if (award.attribution === "single-operator") {
      const opIdx = byRef.get(award.operatorRefs[0]!);
      if (opIdx === undefined) throw new Error("Filtro ANAC con attribuzione non riconciliata.");
      attrCounts[opIdx]! += 1;
      attrTotals[opIdx] = attrTotals[opIdx]! + amt;
      attributedTotal += amt;
    } else {
      unattributedTotal += amt;
    }
  }

  const attributedAwardValue = attributedTotal === ZERO_BI ? "0" : formatScaledBigInt(attributedTotal, maxScale);
  const unattributedAwardValue = unattributedTotal === ZERO_BI ? "0" : formatScaledBigInt(unattributedTotal, maxScale);
  const totalBig = attributedTotal + unattributedTotal;
  const awardValue = totalBig === ZERO_BI ? "0" : formatScaledBigInt(totalBig, maxScale);

  type MutableOp = {
    ref: string;
    name: string;
    nameVariants: number;
    awardCount: number;
    attributedAwardCount: number;
    attributedValue: string;
    rankByCount: number;
    rankByValue: number | null;
  };
  const operators: MutableOp[] = [];
  const opBigs: bigint[] = [];
  for (let i = 0; i < opCount; i += 1) {
    if (awardCounts[i]! > 0) {
      const base = profile.operators[i]!;
      const big = attrTotals[i]!;
      operators.push({
        ...base,
        awardCount: awardCounts[i]!,
        attributedAwardCount: attrCounts[i]!,
        attributedValue: big === ZERO_BI ? "0" : formatScaledBigInt(big, maxScale),
        rankByCount: 0,
        rankByValue: null,
      });
      opBigs.push(big);
    }
  }

  const byName = (left: MutableOp, right: MutableOp) =>
    IT_COLLATOR.compare(left.name, right.name) || DEFAULT_COLLATOR.compare(left.ref, right.ref);
  const byCount = [...operators].sort((left, right) => right.awardCount - left.awardCount || byName(left, right));
  const byValueIdx: number[] = [];
  for (let i = 0; i < operators.length; i += 1) {
    if (opBigs[i]! !== ZERO_BI) byValueIdx.push(i);
  }
  byValueIdx.sort((a, b) => {
    const va = opBigs[a]!;
    const vb = opBigs[b]!;
    return (vb > va ? 1 : vb < va ? -1 : 0) || byName(operators[a]!, operators[b]!);
  });

  for (let i = 0; i < byCount.length; i += 1) {
    byCount[i]!.rankByCount = i > 0 && byCount[i - 1]!.awardCount === byCount[i]!.awardCount
      ? byCount[i - 1]!.rankByCount
      : i + 1;
  }
  for (let i = 0; i < byValueIdx.length; i += 1) {
    const cur = operators[byValueIdx[i]!]!;
    cur.rankByValue = i > 0 && opBigs[byValueIdx[i - 1]!] === opBigs[byValueIdx[i]!]
      ? operators[byValueIdx[i - 1]!]!.rankByValue
      : i + 1;
  }

  const summary = {
    procedureCount: procedures.length,
    awardCount: awards.length,
    awardValue,
    positiveAwardCount,
    awardeeCount: operators.length,
    awardsWithStableAwardees: singleCount + multipartCount,
    awardsWithoutStableAwardees: ambiguousCount + noAwardeeCount,
    singleOperatorAwards: singleCount,
    multipartOrAmbiguousAwards: multipartCount + ambiguousCount,
    attributedAwardValue,
    unattributedAwardValue,
  };
  return freezeView({
    ...profile,
    procedures,
    awards,
    operators,
    summary,
    concentration: deriveAnacEntityProcurementConcentration({ summary, operators }),
  });
}

function groupIntegerDigits(value: string): string {
  const negative = value.startsWith("-");
  const digits = negative ? value.slice(1) : value;
  return `${negative ? "-" : ""}${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

function italianExactDecimal(value: string): string {
  const [whole, fraction] = value.split(".");
  return `${groupIntegerDigits(whole ?? "0")}${fraction ? `,${fraction}` : ""}`;
}

function formatTruncatedFixed(numerator: bigint, denominator: bigint, digits: number): string {
  const scale = BigInt(10) ** BigInt(digits);
  const scaled = (numerator * scale) / denominator;
  const whole = scaled / scale;
  const fraction = (scaled % scale).toString().padStart(digits, "0");
  return `${groupIntegerDigits(whole.toString())},${fraction}`;
}

function ratioFractionText(ratio: AnacExactRatio): string {
  return `${groupIntegerDigits(ratio.numerator)}/${groupIntegerDigits(ratio.denominator)}`;
}

/** Compact Italian percent. Non-terminating values are truncated toward zero, never rounded. */
export function formatAnacConcentrationPercent(ratio: AnacExactRatio): string {
  const percent = exactDecimalFromRatio(BigInt(ratio.numerator) * BigInt(100), BigInt(ratio.denominator));
  if (percent !== null) return `${italianExactDecimal(percent)}%`;
  return `${formatTruncatedFixed(BigInt(ratio.numerator) * BigInt(100), BigInt(ratio.denominator), 2)}…%`;
}

/** HHI on the 0–10.000 scale. Non-terminating values are truncated toward zero, never rounded. */
export function formatAnacConcentrationHhi(ratio: AnacExactRatio): string {
  const exact = exactDecimalFromRatio(BigInt(ratio.numerator), BigInt(ratio.denominator));
  if (exact !== null) return italianExactDecimal(exact);
  return `${formatTruncatedFixed(BigInt(ratio.numerator), BigInt(ratio.denominator), 2)}…`;
}

export function formatAnacConcentrationFraction(ratio: AnacExactRatio): string {
  return ratioFractionText(ratio);
}

export function anacConcentrationRatioIsExact(ratio: AnacExactRatio, asPercent: boolean): boolean {
  const numerator = asPercent ? BigInt(ratio.numerator) * BigInt(100) : BigInt(ratio.numerator);
  return exactDecimalFromRatio(numerator, BigInt(ratio.denominator)) !== null;
}

export function anacConcentrationFractionIsReadable(ratio: AnacExactRatio): boolean {
  return ratio.numerator.length + ratio.denominator.length <= ANAC_CONCENTRATION_READABLE_FRACTION_MAX_DIGITS;
}

function isPositiveAmountStatus(status: AnacAmountStatus): boolean {
  return status === "positive-exact-cent" || status === "positive-subcent";
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((item, index) => deepEqual(item, right[index]));
  }
  if (left && right && typeof left === "object" && typeof right === "object") {
    const leftObject = left as JsonObject;
    const rightObject = right as JsonObject;
    const leftKeys = Object.keys(leftObject).sort();
    const rightKeys = Object.keys(rightObject).sort();
    return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index] && deepEqual(leftObject[key], rightObject[key]));
  }
  return false;
}

function hasCompleteInputLock(value: JsonObject): boolean {
  return "archiveBytes" in value && "archiveSha256" in value && "member" in value && "headers" in value;
}

function completeParentInputProvenance(
  sourceSpec: JsonObject,
  parentSpec: JsonObject,
  key: "awards" | "awardees",
): JsonObject | null {
  const sourceInputs = sourceSpec.inputs && typeof sourceSpec.inputs === "object" && !Array.isArray(sourceSpec.inputs)
    ? sourceSpec.inputs as JsonObject
    : null;
  const sourceCandidate = sourceInputs && sourceInputs[key] && typeof sourceInputs[key] === "object" && !Array.isArray(sourceInputs[key])
    ? sourceInputs[key] as JsonObject
    : sourceSpec[key] && typeof sourceSpec[key] === "object" && !Array.isArray(sourceSpec[key])
      ? sourceSpec[key] as JsonObject
      : null;
  const parentInputs = object(parentSpec.inputs, "parent source spec.inputs");
  const parentCandidate = parentInputs[key] && typeof parentInputs[key] === "object" && !Array.isArray(parentInputs[key])
    ? parentInputs[key] as JsonObject
    : null;
  const direct = sourceCandidate && hasCompleteInputLock(sourceCandidate)
    ? sourceCandidate
    : parentCandidate && hasCompleteInputLock(parentCandidate)
      ? parentCandidate
      : null;
  if (direct) return direct;

  // The page parent normally stores only the parent reference. Resolve the
  // referenced source spec to compare a complete lock when the producer emits
  // it, while keeping the older compact artifact readable during transition.
  const reference = parentCandidate;
  const parentSpecPath = reference && typeof reference.parentSpecPath === "string" ? reference.parentSpecPath : null;
  if (!reference || !parentSpecPath) return null;
  const detailPath = resolve(process.cwd(), "scripts/etl/specs", parentSpecPath);
  if (!existsSync(detailPath)) return null;
  const detailBytes = readFileSync(detailPath);
  const detailSpec = object(JSON.parse(detailBytes.toString("utf8")) as unknown, `${key} parent source spec`);
  const detailInputs = object(detailSpec.inputs, `${key} parent source spec.inputs`);
  const detailCandidate = object(detailInputs[key], `${key} parent source spec input`);
  if (!hasCompleteInputLock(detailCandidate)) return null;
  const detailHash = createHash("sha256").update(detailBytes).digest("hex");
  return {
    ...detailCandidate,
    assetObservedAt: detailCandidate.assetObservedAt ?? null,
    parentSpecPath: "scripts/etl/specs/" + parentSpecPath,
    parentSpecSha256: detailHash,
    parentInputKey: key,
    license: reference.license ?? detailCandidate.license ?? detailSpec.license,
  };
}

function validateUrl(value: unknown, label: string): string {
  const candidate = text(value, label);
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") throw new Error("protocol");
  } catch {
    throw new Error(`ANAC entity page: ${label} non valido.`);
  }
  return candidate;
}

function validateLicense(value: unknown, label: string): void {
  const license = object(value, label);
  exactKeys(license, ["name", "url"], label);
  text(license.name, `${label}.name`);
  validateUrl(license.url, `${label}.url`);
}

function validateMember(value: unknown, label: string): void {
  const member = object(value, label);
  exactKeys(member, ["name", "bytes", "sha256", "crc32"], label);
  text(member.name, `${label}.name`);
  nonNegativeInteger(member.bytes, `${label}.bytes`);
  sha256(member.sha256, `${label}.sha256`);
  text(member.crc32, `${label}.crc32`);
}

function validateParentInputProvenance(value: unknown, label: string, key: "awards" | "awardees"): void {
  const input = object(value, label);
  exactKeys(input, EXPECTED_PARENT_PROVENANCE_KEYS, label);
  validateUrl(input.datasetPageUrl, `${label}.datasetPageUrl`);
  validateUrl(input.resourcePageUrl, `${label}.resourcePageUrl`);
  validateUrl(input.resourceUrl, `${label}.resourceUrl`);
  text(input.resourceId, `${label}.resourceId`);
  if (!(input.resourcePageUrl as string).includes(input.resourceId as string)) {
    throw new Error(`ANAC entity page: resourceId ${label} non riconciliato.`);
  }
  text(input.sourceLastModified, `${label}.sourceLastModified`);
  if (input.assetObservedAt !== null) instant(input.assetObservedAt, `${label}.assetObservedAt`);
  nonNegativeInteger(input.archiveBytes, `${label}.archiveBytes`);
  sha256(input.archiveSha256, `${label}.archiveSha256`);
  validateMember(input.member, `${label}.member`);
  if (input.delimiter !== ";" || input.encoding !== "utf-8-sig") {
    throw new Error(`ANAC entity page: formato ${label} inatteso.`);
  }
  if (!Array.isArray(input.headers) || input.headers.some((header) => typeof header !== "string" || header.length === 0)) {
    throw new Error(`ANAC entity page: headers ${label} inattesi.`);
  }
  if (input.parentSpecPath !== "scripts/etl/specs/anac-awardees.source.json") {
    throw new Error(`ANAC entity page: parentSpecPath ${label} inatteso.`);
  }
  sha256(input.parentSpecSha256, `${label}.parentSpecSha256`);
  if (input.parentInputKey !== key) throw new Error(`ANAC entity page: parentInputKey ${label} inatteso.`);
  validateLicense(input.license, `${label}.license`);
}

function validateIpaProvenance(value: unknown, label: string): void {
  const ipa = object(value, label);
  exactKeys(ipa, EXPECTED_IPA_PROVENANCE_KEYS, label);
  validateUrl(ipa.datasetPageUrl, `${label}.datasetPageUrl`);
  validateUrl(ipa.resourcePageUrl, `${label}.resourcePageUrl`);
  validateUrl(ipa.downloadUrl, `${label}.downloadUrl`);
  text(ipa.resourceId, `${label}.resourceId`);
  text(ipa.sourceLastModified, `${label}.sourceLastModified`);
  text(ipa.metadataModifiedAt, `${label}.metadataModifiedAt`);
  instant(ipa.assetObservedAt, `${label}.assetObservedAt`);
  nonNegativeInteger(ipa.bytes, `${label}.bytes`);
  nonNegativeInteger(ipa.rows, `${label}.rows`);
  sha256(ipa.sha256, `${label}.sha256`);
  if (!Array.isArray(ipa.headers) || ipa.headers.some((item) => typeof item !== "string" || item.length === 0)) {
    throw new Error(`ANAC entity page: headers ${label} non validi.`);
  }
  validateLicense(ipa.license, `${label}.license`);
  if (ipa.delimiter !== "," || ipa.encoding !== "utf-8-sig") {
    throw new Error(`ANAC entity page: formato ${label} inatteso.`);
  }
}

function validateSourceSpecProvenance(meta: AnacEntityProcurementPageMeta): void {
  const sourceSpecFile = resolve(process.cwd(), SOURCE_SPEC_PATH);
  const parentSpecFile = resolve(process.cwd(), PARENT_SPEC_PATH);
  const sourceSpecBytes = readFileSync(sourceSpecFile);
  const parentSpecBytes = readFileSync(parentSpecFile);
  const sourceSpec = object(JSON.parse(sourceSpecBytes.toString("utf8")) as unknown, "source spec");
  const parentSpec = object(JSON.parse(parentSpecBytes.toString("utf8")) as unknown, "parent source spec");
  const sourceSpecKeys = ["schemaVersion", "dataset", "distributionKind", "observedAt", "scope", "parent", "ipa", "contract", "privacy"];
  if ("inputs" in sourceSpec) sourceSpecKeys.push("inputs");
  if ("awards" in sourceSpec) sourceSpecKeys.push("awards");
  if ("awardees" in sourceSpec) sourceSpecKeys.push("awardees");
  exactKeys(sourceSpec, sourceSpecKeys, "source spec");
  if (sourceSpec.schemaVersion !== 1 || sourceSpec.dataset !== DATASET || sourceSpec.distributionKind !== meta.distributionKind) {
    throw new Error("ANAC entity page: intestazione source spec inattesa.");
  }
  const sourceHash = createHash("sha256").update(sourceSpecBytes).digest("hex");
  const parentHash = createHash("sha256").update(parentSpecBytes).digest("hex");
  const parentRef = object(sourceSpec.parent, "source spec.parent");
  exactKeys(parentRef, ["path", "sha256"], "source spec.parent");
  if (parentRef.path !== PARENT_SPEC_PATH || parentRef.sha256 !== parentHash) throw new Error("ANAC entity page: parent source spec drift.");
  if (meta.observedAt !== sourceSpec.observedAt || meta.sourceSpecSha256 !== sourceHash) throw new Error("ANAC entity page: source spec drift.");
  if (!deepEqual(meta.scope, sourceSpec.scope) || !deepEqual(meta.contract, sourceSpec.contract) || !deepEqual(meta.privacy, sourceSpec.privacy)) {
    throw new Error("ANAC entity page: contratto meta diverso dal source spec.");
  }
  validateIpaProvenance(sourceSpec.ipa, "source spec.ipa");
  const parentInputs = object(parentSpec.inputs, "parent source spec.inputs");
  const cigInputs = parentInputs.cig;
  const stations = object(parentInputs.stations, "parent source spec.inputs.stations");
  if (!Array.isArray(cigInputs) || cigInputs.length !== 12) throw new Error("ANAC entity page: input CIG nel source spec non valido.");
  const expectedProvenance: JsonObject = {
    sourceSpec: { path: SOURCE_SPEC_PATH, sha256: sourceHash },
    parentSourceSpec: { path: PARENT_SPEC_PATH, sha256: parentHash },
    anacCatalogObservedAt: parentSpec.catalogObservedAt ?? null,
    anacCatalogMetadataModifiedAt: parentSpec.catalogMetadataModifiedAt ?? null,
    anacAssetObservedAt: {
      cig: cigInputs.map((entry) => object(entry, "source spec input CIG").assetObservedAt),
      stations: stations.assetObservedAt,
    },
    ipa: sourceSpec.ipa,
  };
  const awardProvenance = completeParentInputProvenance(sourceSpec, parentSpec, "awards");
  const awardeeProvenance = completeParentInputProvenance(sourceSpec, parentSpec, "awardees");
  if (!awardProvenance || !awardeeProvenance) throw new Error("ANAC entity page: provenance awards/awardees incompleta.");
  expectedProvenance.awards = awardProvenance;
  expectedProvenance.awardees = awardeeProvenance;
  if (!deepEqual(meta.provenance, expectedProvenance)) throw new Error("ANAC entity page: provenance source drift.");
}

function shardPrefix(shard: AnacPageShardMeta): string {
  const match = /^src\/data\/generated\/anac-entity-procurement-page\/entities\/([a-f0-9]{2})\.jsonl\.gz$/.exec(shard.path);
  if (!match) throw new Error("ANAC entity page: path shard inatteso.");
  return match[1] ?? "";
}

function validateMeta(value: unknown): AnacEntityProcurementPageMeta {
  const meta = object(value, "meta");
  exactKeys(meta, EXPECTED_META_KEYS, "meta");
  if (meta.schemaVersion !== 1 || meta.dataset !== DATASET) {
    throw new Error("ANAC entity page: schema meta inatteso.");
  }
  if (meta.distributionKind !== "sharded-public-profile") {
    throw new Error("ANAC entity page: distributionKind inatteso.");
  }
  const observedAt = instant(meta.observedAt, "meta.observedAt");
  const generatedAt = instant(meta.generatedAt, "meta.generatedAt");
  if (generatedAt < observedAt) throw new Error("ANAC entity page: generatedAt precede observedAt.");
  const scope = object(meta.scope, "meta.scope");
  exactKeys(scope, EXPECTED_SCOPE_KEYS, "meta.scope");
  if (
    scope.cohort !== COHORT ||
    scope.temporalAlignment !== "cross-snapshot" ||
    scope.nationalPopulationClaim !== "not-asserted" ||
    !Array.isArray(scope.publicationMonths) ||
    scope.publicationMonths.length !== MONTHS.length ||
    scope.publicationMonths.some((month, index) => month !== MONTHS[index])
  ) {
    throw new Error("ANAC entity page: scope non valido.");
  }
  scope.publicationMonths.forEach((month, index) => nonNegativeInteger(month, `scope.publicationMonths[${index}]`, 12));
  const contract = object(meta.contract, "meta.contract");
  exactKeys(contract, [
    "entityJoin", "procedureKey", "awardKey", "awardAmountAggregation", "countRanking",
    "valueRanking", "operatorDisplayName", "shards", "shardRule", "compression",
  ], "meta.contract");
  if (
    contract.entityJoin !== "exact-checksum-valid-tax-code-to-unique-codice-ipa" ||
    JSON.stringify(contract.procedureKey) !== JSON.stringify(["cig"]) ||
    JSON.stringify(contract.awardKey) !== JSON.stringify(["cig", "id_aggiudicazione"]) ||
    contract.awardAmountAggregation !== "once-per-distinct-award-pair" ||
    contract.countRanking !== "distinct-operator-award-pair" ||
    contract.valueRanking !== "single-resolved-operator-awards-only" ||
    contract.operatorDisplayName !== "most-frequent-normalized-denomination-then-lexical" ||
    contract.shards !== 256 ||
    contract.shardRule !== "first-two-hex-sha256-of-codice-ipa" ||
    contract.compression !== "deterministic-gzip-mtime-zero"
  ) throw new Error("ANAC entity page: contratto di pubblicazione non valido.");
  const privacy = object(meta.privacy, "meta.privacy");
  exactKeys(privacy, [
    "containsEntityTaxIds", "containsOperatorTaxIds", "containsOperatorTaxIdHashes",
    "containsOperatorNames", "operatorNamesUsedAsKeys", "containsAusa", "containsRawRows",
  ], "meta.privacy");
  if (
    privacy.containsEntityTaxIds !== true ||
    privacy.containsOperatorTaxIds !== false ||
    privacy.containsOperatorTaxIdHashes !== false ||
    privacy.containsOperatorNames !== true ||
    privacy.operatorNamesUsedAsKeys !== false ||
    privacy.containsAusa !== false ||
    privacy.containsRawRows !== false
  ) throw new Error("ANAC entity page: contratto privacy non valido.");
  const provenance = object(meta.provenance, "meta.provenance");
  const provenanceKeys = [
    "sourceSpec", "parentSourceSpec", "anacCatalogObservedAt", "anacCatalogMetadataModifiedAt",
    "anacAssetObservedAt", "ipa",
  ];
  const hasAwards = "awards" in provenance;
  const hasAwardees = "awardees" in provenance;
  if (!hasAwards || !hasAwardees) throw new Error("ANAC entity page: provenance awards/awardees incompleta.");
  provenanceKeys.push("awards", "awardees");
  exactKeys(provenance, provenanceKeys, "meta.provenance");
  const sourceSpec = object(provenance.sourceSpec, "meta.provenance.sourceSpec");
  exactKeys(sourceSpec, ["path", "sha256"], "meta.provenance.sourceSpec");
  if (sourceSpec.path !== SOURCE_SPEC_PATH) throw new Error("ANAC entity page: source spec path inatteso.");
  sha256(sourceSpec.sha256, "meta.provenance.sourceSpec.sha256");
  if (meta.sourceSpecSha256 !== sourceSpec.sha256) throw new Error("ANAC entity page: sourceSpecSha256 non riconciliato.");
  const parentSourceSpec = object(provenance.parentSourceSpec, "meta.provenance.parentSourceSpec");
  exactKeys(parentSourceSpec, ["path", "sha256"], "meta.provenance.parentSourceSpec");
  if (parentSourceSpec.path !== PARENT_SPEC_PATH) throw new Error("ANAC entity page: parent source spec path inatteso.");
  sha256(parentSourceSpec.sha256, "meta.provenance.parentSourceSpec.sha256");
  if (provenance.anacCatalogObservedAt !== null) instant(provenance.anacCatalogObservedAt, "meta.provenance.anacCatalogObservedAt");
  if (provenance.anacCatalogMetadataModifiedAt !== null) {
    text(provenance.anacCatalogMetadataModifiedAt, "meta.provenance.anacCatalogMetadataModifiedAt");
  }
  const observed = object(provenance.anacAssetObservedAt, "meta.provenance.anacAssetObservedAt");
  exactKeys(observed, ["cig", "stations"], "meta.provenance.anacAssetObservedAt");
  if (!Array.isArray(observed.cig) || observed.cig.length !== 12) throw new Error("ANAC entity page: provenance CIG non valido.");
  observed.cig.forEach((item, index) => instant(item, `meta.provenance.anacAssetObservedAt.cig[${index}]`));
  instant(observed.stations, "meta.provenance.anacAssetObservedAt.stations");
  validateIpaProvenance(provenance.ipa, "meta.provenance.ipa");
  validateParentInputProvenance(provenance.awards, "meta.provenance.awards", "awards");
  validateParentInputProvenance(provenance.awardees, "meta.provenance.awardees", "awardees");
  const coverage = object(meta.coverage, "meta.coverage");
  exactKeys(coverage, [
    "ipaRows", "ipaRowsWithUniqueValidTaxCode", "ipaAmbiguousTaxCodes", "ipaCodes",
    "ipaRowsWithMissingOrInvalidTaxCode", "resolvedAnacEntityTaxCodes", "linkedEntityProfiles",
    "resolvedAnacEntityTaxCodesWithoutIpa", "awardeeRows",
  ], "meta.coverage");
  for (const key of [
    "ipaRows", "ipaRowsWithUniqueValidTaxCode", "ipaAmbiguousTaxCodes", "ipaCodes",
    "ipaRowsWithMissingOrInvalidTaxCode", "resolvedAnacEntityTaxCodes", "linkedEntityProfiles",
    "resolvedAnacEntityTaxCodesWithoutIpa",
  ]) nonNegativeInteger(coverage[key], `meta.coverage.${key}`);
  if ((coverage.ipaRows as number) !==
      (coverage.ipaRowsWithUniqueValidTaxCode as number) + (coverage.ipaRowsWithMissingOrInvalidTaxCode as number)) {
    throw new Error("ANAC entity page: partizione IPA non riconciliata.");
  }
  if (
    coverage.ipaCodes !== coverage.ipaRows ||
    coverage.ipaAmbiguousTaxCodes !== 0 ||
    coverage.linkedEntityProfiles !== coverage.ipaRowsWithUniqueValidTaxCode
  ) {
    throw new Error("ANAC entity page: crosswalk IPA non riconciliato.");
  }
  if ((coverage.resolvedAnacEntityTaxCodesWithoutIpa as number) > (coverage.resolvedAnacEntityTaxCodes as number)) {
    throw new Error("ANAC entity page: differenza CF ANAC/IPA non valida.");
  }
  const awardeeRows = object(coverage.awardeeRows, "meta.coverage.awardeeRows");
  exactKeys(awardeeRows, [
    "rawRows", "ineligibleKeyRows", "knownKeyRows", "eligibleKeyRows", "outOfCohortRows",
    "resolvedRows", "unresolvedRows",
  ], "meta.coverage.awardeeRows");
  for (const key of [
    "rawRows", "ineligibleKeyRows", "knownKeyRows", "eligibleKeyRows", "outOfCohortRows",
    "resolvedRows", "unresolvedRows",
  ]) {
    nonNegativeInteger(awardeeRows[key], `meta.coverage.awardeeRows.${key}`);
  }
  if ((awardeeRows.rawRows as number) !==
      (awardeeRows.ineligibleKeyRows as number) + (awardeeRows.knownKeyRows as number) ||
      (awardeeRows.knownKeyRows as number) !==
      (awardeeRows.eligibleKeyRows as number) + (awardeeRows.outOfCohortRows as number) ||
      (awardeeRows.eligibleKeyRows as number) !==
      (awardeeRows.resolvedRows as number) + (awardeeRows.unresolvedRows as number)) {
    throw new Error("ANAC entity page: partizione awardee non riconciliata.");
  }
  const totals = object(meta.totals, "meta.totals");
  exactKeys(totals, [
    "entities", "procedures", "awards", "operators", "awardeeRelations", "positiveAwards",
    "awardValue", "attributedAwardValue", "unattributedAwardValue",
  ], "meta.totals");
  for (const key of ["entities", "procedures", "awards", "operators", "awardeeRelations", "positiveAwards"]) {
    nonNegativeInteger(totals[key], `meta.totals.${key}`);
  }
  decimal(totals.awardValue, "meta.totals.awardValue");
  decimal(totals.attributedAwardValue, "meta.totals.attributedAwardValue");
  decimal(totals.unattributedAwardValue, "meta.totals.unattributedAwardValue");
  if (coverage.linkedEntityProfiles !== totals.entities) {
    throw new Error("ANAC entity page: linkedEntityProfiles non riconciliato con totals.entities.");
  }
  sha256(meta.sourceSpecSha256, "meta.sourceSpecSha256");
  if (!Array.isArray(meta.limitations) || !deepEqual(meta.limitations, LIMITATIONS)) throw new Error("ANAC entity page: limitations non valide.");
  if (!Array.isArray(meta.shards) || meta.shards.length === 0 || meta.shards.length > 256) {
    throw new Error("ANAC entity page: shards non validi.");
  }
  const paths = new Set<string>();
  const ids = new Set<string>();
  let shardEntities = 0;
  for (const [index, rawShard] of meta.shards.entries()) {
    const shard = object(rawShard, `meta.shards[${index}]`);
    exactKeys(shard, EXPECTED_SHARD_KEYS, `meta.shards[${index}]`);
    const id = text(shard.id, `meta.shards[${index}].id`);
    if (!PREFIX.test(id)) throw new Error("ANAC entity page: id shard non valido.");
    if (ids.has(id)) throw new Error("ANAC entity page: id shard duplicato.");
    ids.add(id);
    const path = text(shard.path, `meta.shards[${index}].path`);
    if (!/^src\/data\/generated\/anac-entity-procurement-page\/entities\/[a-f0-9]{2}\.jsonl\.gz$/.test(path) || paths.has(path)) {
      throw new Error("ANAC entity page: path shard duplicato o inatteso.");
    }
    paths.add(path);
    if (id !== path.match(/([a-f0-9]{2})\.jsonl\.gz$/)?.[1]) throw new Error("ANAC entity page: id shard non riconciliato.");
    nonNegativeInteger(shard.bytes, `meta.shards[${index}].bytes`, MAX_SHARD_BYTES);
    sha256(shard.sha256, `meta.shards[${index}].sha256`);
    const entities = nonNegativeInteger(shard.entities, `meta.shards[${index}].entities`, MAX_RECORDS_PER_SHARD);
    shardEntities += entities;
  }
  if (meta.shards.length !== 256 || ids.size !== 256 || [...Array(256).keys()].some((index) => !ids.has(index.toString(16).padStart(2, "0")))) {
    throw new Error("ANAC entity page: servono esattamente 256 shard.");
  }
  if (totals.entities !== shardEntities) throw new Error("ANAC entity page: totals.entities non riconciliato.");
  validateSourceSpecProvenance(meta as AnacEntityProcurementPageMeta);
  return meta as AnacEntityProcurementPageMeta;
}

function countOwnKeysFast(value: JsonObject, fromJsonParse: boolean): number {
  let count = 0;
  if (fromJsonParse) {
    for (const key in value) {
      void key;
      count += 1;
    }
  } else {
    for (const key in value) {
      if (Object.hasOwn(value, key)) count += 1;
    }
  }
  return count;
}

function validateRecord(value: unknown, prefix: string, fromJsonParse = false): AnacEntityProcurementPageRecord {
  const record = object(value, "record");
  exactKeys(record, EXPECTED_RECORD_KEYS, "record");
  if (record.schemaVersion !== 1) throw new Error("ANAC entity page: schema record inatteso.");
  const codiceIpa = text(record.codiceIpa, "record.codiceIpa");
  if (!isValidIpaCodeFast(codiceIpa) || sha256PrefixHex(codiceIpa) !== prefix) {
    throw new Error("ANAC entity page: codice IPA o shard non valido.");
  }
  const cf = text(record.codiceFiscaleEnte, "record.codiceFiscaleEnte");
  if (!validEntityCf(cf)) throw new Error("ANAC entity page: codice fiscale ente non valido.");
  const summary = object(record.summary, "record.summary");
  exactKeys(summary, EXPECTED_SUMMARY_KEYS, "record.summary");
  const summaryNumbers = [
    "procedureCount", "awardCount", "positiveAwardCount", "awardeeCount",
    "awardsWithStableAwardees", "awardsWithoutStableAwardees", "singleOperatorAwards",
    "multipartOrAmbiguousAwards",
  ] as const;
  for (let i = 0; i < summaryNumbers.length; i += 1) {
    const key = summaryNumbers[i]!;
    nonNegativeInteger(summary[key], `summary.${key}`);
  }
  decimal(summary.awardValue, "summary.awardValue");
  decimal(summary.attributedAwardValue, "summary.attributedAwardValue");
  decimal(summary.unattributedAwardValue, "summary.unattributedAwardValue");
  if ((summary.awardsWithStableAwardees as number) + (summary.awardsWithoutStableAwardees as number) !== summary.awardCount) {
    throw new Error("ANAC entity page: awardee coverage non riconciliata.");
  }
  if (summary.attributedAwardValue === "0" && summary.unattributedAwardValue === "0" && summary.awardValue !== "0") {
    throw new Error("ANAC entity page: importi non riconciliati.");
  }
  if (addDecimals(summary.attributedAwardValue as string, summary.unattributedAwardValue as string) !== summary.awardValue) {
    throw new Error("ANAC entity page: somma importi non riconciliata.");
  }

  if (!Array.isArray(record.operators) || record.operators.length > MAX_OPERATORS) throw new Error("ANAC entity page: operators non validi.");
  const opCount = record.operators.length;
  const opIndex = new Map<string, number>();
  for (let index = 0; index < opCount; index += 1) {
    const rawOp = record.operators[index];
    if (!rawOp || typeof rawOp !== "object" || Array.isArray(rawOp)) {
      throw new Error(`ANAC entity page: operators[${index}] non valido.`);
    }
    const operator = rawOp as JsonObject;
    if (fromJsonParse) {
      if (
        countOwnKeysFast(operator, true) !== 8 ||
        operator.ref === undefined ||
        operator.name === undefined ||
        operator.nameVariants === undefined ||
        operator.awardCount === undefined ||
        operator.attributedAwardCount === undefined ||
        operator.attributedValue === undefined ||
        operator.rankByCount === undefined ||
        operator.rankByValue === undefined
      ) {
        throw new Error(`ANAC entity page: chiavi inattese in operators[${index}].`);
      }
    } else {
      exactKeys(operator, EXPECTED_OPERATOR_KEYS, `operators[${index}]`);
    }
    const ref = operator.ref;
    if (typeof ref !== "string" || ref.length === 0) throw new Error(`ANAC entity page: operators[${index}].ref non valido.`);
    if (!isValidLocalOperatorRefFast(ref) || opIndex.has(ref)) throw new Error("ANAC entity page: ref operatore duplicato o non valido.");
    opIndex.set(ref, index);
    const name = operator.name;
    if (typeof name !== "string" || name.length === 0) throw new Error(`ANAC entity page: operators[${index}].name non valido.`);
    const nv = operator.nameVariants;
    if (typeof nv !== "number" || !Number.isSafeInteger(nv) || nv < 0) throw new Error(`ANAC entity page: operators[${index}].nameVariants non valido.`);
    const ac = operator.awardCount;
    if (typeof ac !== "number" || !Number.isSafeInteger(ac) || ac < 0) throw new Error(`ANAC entity page: operators[${index}].awardCount non valido.`);
    const aac = operator.attributedAwardCount;
    if (typeof aac !== "number" || !Number.isSafeInteger(aac) || aac < 0) throw new Error(`ANAC entity page: operators[${index}].attributedAwardCount non valido.`);
    const av = operator.attributedValue;
    if (typeof av !== "string" || !isCanonicalUnsignedDecimal(av)) decimal(av, `operators[${index}].attributedValue`);
    const rbc = operator.rankByCount;
    if (typeof rbc !== "number" || !Number.isSafeInteger(rbc) || rbc < 1) throw new Error(`ANAC entity page: operators[${index}].rankByCount non valido.`);
    const rbv = operator.rankByValue;
    if (rbv !== null && (typeof rbv !== "number" || !Number.isSafeInteger(rbv) || rbv < 1)) {
      throw new Error(`ANAC entity page: operators[${index}].rankByValue non valido.`);
    }
  }
  if ((summary.awardeeCount as number) !== opCount) throw new Error("ANAC entity page: awardeeCount non riconciliato.");

  if (!Array.isArray(record.procedures) || record.procedures.length > MAX_PROCEDURES) throw new Error("ANAC entity page: procedures non valide.");
  const cigs = new Map<string, string | Set<string>>();
  for (let index = 0; index < record.procedures.length; index += 1) {
    const rawProc = record.procedures[index];
    if (!rawProc || typeof rawProc !== "object" || Array.isArray(rawProc)) {
      throw new Error(`ANAC entity page: procedures[${index}] non valido.`);
    }
    const procedure = rawProc as JsonObject;
    if (fromJsonParse) {
      if (countOwnKeysFast(procedure, true) !== 2 || procedure.cig === undefined || procedure.publishedAt === undefined) {
        throw new Error(`ANAC entity page: chiavi inattese in procedures[${index}].`);
      }
    } else {
      exactKeys(procedure, EXPECTED_PROCEDURE_KEYS, `procedures[${index}]`);
    }
    const cig = procedure.cig;
    if (typeof cig !== "string" || cig.length === 0) throw new Error(`ANAC entity page: procedures[${index}].cig non valido.`);
    if (!validCig(cig)) throw new Error("ANAC entity page: CIG non valido.");
    if (cigs.has(cig)) throw new Error("ANAC entity page: CIG duplicato.");
    cigs.set(cig, "");
    const pubAt = procedure.publishedAt;
    if (pubAt !== null && (typeof pubAt !== "string" || !isValidIsoDate(pubAt))) {
      throw new Error(`ANAC entity page: procedures[${index}].publishedAt non valido.`);
    }
  }
  if ((summary.procedureCount as number) !== record.procedures.length) throw new Error("ANAC entity page: procedureCount non riconciliato.");

  if (!Array.isArray(record.awards) || record.awards.length > MAX_AWARDS) throw new Error("ANAC entity page: awards non validi.");
  const awardArr = record.awards;
  const awardLen = awardArr.length;
  let maxScale = 0;
  for (let i = 0; i < awardLen; i += 1) {
    const raw = awardArr[i];
    if (raw && typeof raw === "object") {
      const amt = (raw as JsonObject).amount;
      if (typeof amt === "string") {
        const s = decimalScale(amt);
        if (s > maxScale) maxScale = s;
      }
    }
  }

  const relationCounts = new Int32Array(opCount);
  const attributedCounts = new Int32Array(opCount);
  const attributedTotals = new Array<bigint>(opCount).fill(ZERO_BI);
  let singleCount = 0;
  let multipartCount = 0;
  let ambiguousCount = 0;
  let noAwardeeCount = 0;
  let positiveAwardCount = 0;
  let computedAttributedBig = ZERO_BI;
  let computedUnattributedBig = ZERO_BI;

  for (let index = 0; index < awardLen; index += 1) {
    const rawAward = awardArr[index];
    if (!rawAward || typeof rawAward !== "object" || Array.isArray(rawAward)) {
      throw new Error(`ANAC entity page: awards[${index}] non valido.`);
    }
    const award = rawAward as JsonObject;
    if (fromJsonParse) {
      if (
        countOwnKeysFast(award, true) !== 7 ||
        award.cig === undefined ||
        award.awardId === undefined ||
        award.awardedAt === undefined ||
        award.amount === undefined ||
        award.amountStatus === undefined ||
        award.operatorRefs === undefined ||
        award.attribution === undefined
      ) {
        throw new Error(`ANAC entity page: chiavi inattese in awards[${index}].`);
      }
    } else {
      exactKeys(award, EXPECTED_AWARD_KEYS, `awards[${index}]`);
    }
    const cig = award.cig;
    if (typeof cig !== "string" || cig.length === 0) throw new Error(`ANAC entity page: awards[${index}].cig non valido.`);
    if (!validCig(cig)) throw new Error("ANAC entity page: CIG non valido.");
    const existingAward = cigs.get(cig);
    if (existingAward === undefined) throw new Error("ANAC entity page: award CIG senza procedura.");
    const awardId = award.awardId;
    if (typeof awardId !== "string" || awardId.length === 0) throw new Error(`ANAC entity page: awards[${index}].awardId non valido.`);
    if (!validAwardId(awardId)) throw new Error("ANAC entity page: awardId non valido.");
    if (existingAward === "") {
      cigs.set(cig, awardId);
    } else if (typeof existingAward === "string") {
      if (existingAward === awardId) throw new Error("ANAC entity page: award duplicato.");
      cigs.set(cig, new Set([existingAward, awardId]));
    } else {
      if (existingAward.has(awardId)) throw new Error("ANAC entity page: award duplicato.");
      existingAward.add(awardId);
    }
    const awAt = award.awardedAt;
    if (awAt !== null && (typeof awAt !== "string" || !isValidIsoDate(awAt))) {
      throw new Error(`ANAC entity page: awards[${index}].awardedAt non valido.`);
    }
    const rawAmount = award.amount;
    if (rawAmount !== null && (typeof rawAmount !== "string" || !isCanonicalSignedDecimal(rawAmount))) {
      signedDecimal(rawAmount, `awards[${index}].amount`);
    }
    const status = award.amountStatus;
    if (
      status !== "positive-exact-cent" &&
      status !== "positive-subcent" &&
      status !== "zero" &&
      status !== "negative" &&
      status !== "missing" &&
      status !== "invalid" &&
      status !== "conflicting"
    ) {
      throw new Error("ANAC entity page: amountStatus non valido.");
    }
    if (!Array.isArray(award.operatorRefs) || award.operatorRefs.length > 100) throw new Error("ANAC entity page: operatorRefs non validi.");
    const rawRefs = award.operatorRefs;
    const rawRefLen = rawRefs.length;
    let firstOpIdx = -1;
    if (rawRefLen === 1) {
      const ref0 = rawRefs[0];
      if (typeof ref0 !== "string") throw new Error("ANAC entity page: operatorRef non valido.");
      const idx0 = opIndex.get(ref0);
      if (idx0 === undefined) throw new Error("ANAC entity page: operatorRef non valido.");
      relationCounts[idx0]! += 1;
      firstOpIdx = idx0;
    } else if (rawRefLen > 1) {
      const awardRefs = new Set<string>();
      for (let j = 0; j < rawRefLen; j += 1) {
        const ref = rawRefs[j];
        if (typeof ref !== "string") throw new Error("ANAC entity page: operatorRef non valido.");
        const idxJ = opIndex.get(ref);
        if (idxJ === undefined || awardRefs.has(ref)) throw new Error("ANAC entity page: operatorRef non valido.");
        awardRefs.add(ref);
        relationCounts[idxJ]! += 1;
        if (j === 0) firstOpIdx = idxJ;
      }
    }
    const attr = award.attribution;
    if (attr === "single-operator") {
      if (rawRefLen !== 1) throw new Error("ANAC entity page: attribution non riconciliata.");
      singleCount += 1;
    } else if (attr === "multipart") {
      if (rawRefLen < 2) throw new Error("ANAC entity page: attribution non riconciliata.");
      multipartCount += 1;
    } else if (attr === "ambiguous") {
      ambiguousCount += 1;
    } else if (attr === "no-awardee") {
      if (rawRefLen !== 0) throw new Error("ANAC entity page: no-awardee con operatori non riconciliato.");
      noAwardeeCount += 1;
    } else {
      throw new Error("ANAC entity page: attribution non valido.");
    }

    const amount = award.amount as string | null;
    if (status === "positive-exact-cent" || status === "positive-subcent") {
      if (amount === null || amount.charCodeAt(0) === 45 || amount === "0") {
        throw new Error("ANAC entity page: stato positivo senza importo positivo.");
      }
      const exactCent = decimalScale(amount) <= 2;
      if ((status === "positive-exact-cent") !== exactCent) {
        throw new Error("ANAC entity page: stato centesimi incoerente.");
      }
      positiveAwardCount += 1;
      const amtBig = parseDecimalToBigInt(amount, maxScale);
      if (attr === "single-operator") {
        if (firstOpIdx < 0) throw new Error("ANAC entity page: award singolo senza relazione.");
        attributedCounts[firstOpIdx]! += 1;
        attributedTotals[firstOpIdx] = attributedTotals[firstOpIdx]! + amtBig;
        computedAttributedBig += amtBig;
      } else {
        computedUnattributedBig += amtBig;
      }
    } else if (status === "zero") {
      if (amount !== "0") throw new Error("ANAC entity page: zero senza importo zero canonico.");
    } else if (status === "negative") {
      if (amount === null || amount.charCodeAt(0) !== 45) {
        throw new Error("ANAC entity page: negative senza importo negativo.");
      }
    } else if (amount !== null) {
      throw new Error("ANAC entity page: stato importo senza valore nullo.");
    }
  }

  // Tied operators share the exact same competition rank regardless of tie-break order.
  // Sorting strictly by numeric count / BigInt value verifies ranks with zero collator overhead.
  const countOrder = new Int32Array(opCount);
  const valueOrder: number[] = [];
  let countAlreadySorted = true;
  let prevRel = 0x7fffffff;
  for (let i = 0; i < opCount; i += 1) {
    countOrder[i] = i;
    const rc = relationCounts[i]!;
    if (rc > prevRel) countAlreadySorted = false;
    prevRel = rc;
    if (attributedTotals[i]! !== ZERO_BI) valueOrder.push(i);
  }
  if (!countAlreadySorted) {
    countOrder.sort((left, right) => relationCounts[right]! - relationCounts[left]!);
  }
  valueOrder.sort((left, right) => {
    const lv = attributedTotals[left]!;
    const rv = attributedTotals[right]!;
    return rv > lv ? 1 : rv < lv ? -1 : 0;
  });

  const countRanks = new Int32Array(opCount);
  let previousCount = -1;
  let countRank = 0;
  for (let i = 0; i < opCount; i += 1) {
    const idx = countOrder[i]!;
    const cnt = relationCounts[idx]!;
    if (i === 0 || cnt !== previousCount) {
      previousCount = cnt;
      countRank = i + 1;
    }
    countRanks[idx] = countRank;
  }

  const valueRanks = new Int32Array(opCount);
  let previousValue = NEG_ONE_BI;
  let valueRank = 0;
  for (let i = 0; i < valueOrder.length; i += 1) {
    const idx = valueOrder[i]!;
    const val = attributedTotals[idx]!;
    if (i === 0 || val !== previousValue) {
      previousValue = val;
      valueRank = i + 1;
    }
    valueRanks[idx] = valueRank;
  }

  for (let i = 0; i < opCount; i += 1) {
    const operator = record.operators[i] as JsonObject;
    if (relationCounts[i]! < 1) throw new Error("ANAC entity page: operatore senza relazione award.");
    const expectedValue = attributedTotals[i]! === ZERO_BI ? "0" : formatScaledBigInt(attributedTotals[i]!, maxScale);
    const expectedValueRank = valueRanks[i]! === 0 ? null : valueRanks[i]!;
    if (
      operator.awardCount !== relationCounts[i]! ||
      operator.attributedAwardCount !== attributedCounts[i]! ||
      operator.attributedValue !== expectedValue ||
      operator.rankByCount !== countRanks[i]! ||
      operator.rankByValue !== expectedValueRank
    ) {
      throw new Error("ANAC entity page: metriche operatore non riconciliate.");
    }
  }
  if ((summary.awardCount as number) !== awardLen) throw new Error("ANAC entity page: awardCount non riconciliato.");
  if ((summary.positiveAwardCount as number) !== positiveAwardCount) throw new Error("ANAC entity page: positiveAwardCount non riconciliato.");
  const computedTotalValue = (computedAttributedBig + computedUnattributedBig) === ZERO_BI
    ? "0"
    : formatScaledBigInt(computedAttributedBig + computedUnattributedBig, maxScale);
  if (computedTotalValue !== summary.awardValue) {
    throw new Error("ANAC entity page: awardValue non riconciliato.");
  }
  const computedAttributedValue = computedAttributedBig === ZERO_BI ? "0" : formatScaledBigInt(computedAttributedBig, maxScale);
  const computedUnattributedValue = computedUnattributedBig === ZERO_BI ? "0" : formatScaledBigInt(computedUnattributedBig, maxScale);
  if (computedAttributedValue !== summary.attributedAwardValue || computedUnattributedValue !== summary.unattributedAwardValue) {
    throw new Error("ANAC entity page: attribuzione valore non riconciliata.");
  }
  if (
    summary.singleOperatorAwards !== singleCount ||
    summary.multipartOrAmbiguousAwards !== multipartCount + ambiguousCount ||
    summary.awardsWithStableAwardees !== singleCount + multipartCount ||
    summary.awardsWithoutStableAwardees !== ambiguousCount + noAwardeeCount
  ) {
    throw new Error("ANAC entity page: attribution coverage non riconciliata.");
  }
  return record as AnacEntityProcurementPageRecord;
}

function artifactRoot(rootDirectory?: string): string {
  return resolve(rootDirectory ?? process.cwd(), "src/data/generated/anac-entity-procurement-page");
}

function projectRootFromArtifact(root: string): string {
  return resolve(root, "../../../..");
}

function statEntryFromBigIntStat(path: string, stat: { dev: bigint; ino: bigint; size: bigint; mtimeNs: bigint; ctimeNs: bigint }): FileStatEntry {
  const nowNs = BigInt(Date.now()) * NS_PER_MS_BI;
  return {
    path,
    dev: stat.dev,
    ino: stat.ino,
    size: stat.size,
    mtimeNs: stat.mtimeNs,
    ctimeNs: stat.ctimeNs,
    nonRacy: nowNs - stat.ctimeNs >= RACY_STAT_WINDOW_NS && nowNs - stat.mtimeNs >= RACY_STAT_WINDOW_NS,
  };
}

function readStableFile(
  path: string,
  label: string,
  maxBytes: number,
): Readonly<{ bytes: Buffer; stat: FileStatEntry }> {
  let fd: number | null = null;
  try {
    fd = openSync(path, "r");
    const before = fstatSync(fd, { bigint: true });
    if (!before.isFile() || before.size > BigInt(maxBytes)) throw new Error(`ANAC entity page: ${label} oltre il limite.`);
    // Read only the checked size from the same descriptor. readFileSync(fd)
    // is interpreted as a dynamic path by Turbopack and traces the whole repo.
    const sizeNum = Number(before.size);
    const bytes = Buffer.alloc(sizeNum);
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!count) throw new Error(`ANAC entity page: ${label} cambiato durante la lettura.`);
      offset += count;
    }
    const after = fstatSync(fd, { bigint: true });
    if (
      before.dev !== after.dev ||
      before.ino !== after.ino ||
      before.size !== after.size ||
      before.mtimeNs !== after.mtimeNs ||
      before.ctimeNs !== after.ctimeNs ||
      BigInt(bytes.byteLength) !== after.size
    ) {
      throw new Error(`ANAC entity page: ${label} cambiato durante la lettura.`);
    }
    return { bytes, stat: statEntryFromBigIntStat(path, after) };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("ANAC entity page:")) throw error;
    throw new Error(`ANAC entity page: ${label} assente.`);
  } finally {
    if (fd !== null) closeSync(fd);
  }
}

function readJson(path: string, label: string): Readonly<{ value: unknown; bytes: Buffer }> {
  const { bytes } = readStableFile(path, label, MAX_META_BYTES);
  try {
    return { value: JSON.parse(bytes.toString("utf8")) as unknown, bytes };
  } catch {
    throw new Error(`ANAC entity page: ${label} non è JSON valido.`);
  }
}

function shardFilePath(root: string, shardMeta: AnacPageShardMeta): string {
  const path = join(projectRootFromArtifact(root), shardMeta.path);
  const entitiesRoot = join(projectRootFromArtifact(root), "src/data/generated/anac-entity-procurement-page/entities");
  // join usa il separatore del sistema: il prefisso va confrontato con lo stesso,
  // altrimenti su Windows ogni shard legittimo risulta fuori directory.
  if (!path.startsWith(entitiesRoot + sep)) throw new Error("ANAC entity page: path shard fuori directory.");
  return path;
}

function readShardStat(path: string): FileStatEntry {
  try {
    return readFileStatEntry(path);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Artifact non regolare:")) {
      throw new Error("ANAC entity page: shard non è un file.");
    }
    throw new Error("ANAC entity page: shard assente.");
  }
}

type ShardIndex = Readonly<{
  byIpa: ReadonlyMap<string, number>;
  starts: Uint32Array;
  lengths: Uint32Array;
}>;
type LoadedShard = Readonly<{ raw: Buffer; index: ShardIndex; stat: FileStatEntry; rawBytes: number }>;
type LoadedShardResult = LoadedShard & Readonly<{ requestedRecord?: AnacEntityProcurementPageRecord }>;
// A digest identifies exactly the bytes whose entire semantic contract was checked.
// Retain only offsets after eviction, never unchecked records or a failed validation.
const validatedIndexes = new ArtifactCache<ShardIndex>(256, 4 * 1024 * 1024);

function readShard(
  shardMeta: AnacPageShardMeta,
  path: string,
  requestedCodiceIpa: string,
): LoadedShardResult {
  const prefix = shardPrefix(shardMeta);
  const { bytes: compressed, stat } = readStableFile(path, `shard ${prefix}`, MAX_SHARD_BYTES);
  if (compressed.byteLength !== shardMeta.bytes) {
    throw new Error(`ANAC entity page: bytes shard ${prefix} divergenti.`);
  }
  const digest = createHash("sha256").update(compressed).digest("hex");
  if (digest !== shardMeta.sha256) throw new Error(`ANAC entity page: SHA shard ${prefix} divergente.`);
  let uncompressed: Buffer;
  try {
    uncompressed = gunzipSync(compressed, { maxOutputLength: MAX_UNCOMPRESSED_BYTES });
  } catch {
    throw new Error(`ANAC entity page: gzip shard ${prefix} non valido.`);
  }
  if (uncompressed.byteLength > MAX_UNCOMPRESSED_BYTES) throw new Error("ANAC entity page: decompressione oltre il limite.");
  if (uncompressed.byteLength === 0 || uncompressed[uncompressed.byteLength - 1] !== 0x0a) {
    throw new Error(`ANAC entity page: newline shard ${prefix} mancante.`);
  }
  const validationKey = `${prefix}:${shardMeta.sha256}`;
  let index = validatedIndexes.get(validationKey);
  let requestedRecord: AnacEntityProcurementPageRecord | undefined;
  if (!index) {
    // Count lines first to preserve exact cardinality error priority.
    const totalLen = uncompressed.byteLength;
    let lineCount = 0;
    let scanPos = 0;
    while (scanPos < totalLen) {
      const nl = uncompressed.indexOf(0x0a, scanPos);
      if (nl === -1) break;
      lineCount += 1;
      scanPos = nl + 1;
    }
    if (lineCount !== shardMeta.entities || lineCount > MAX_RECORDS_PER_SHARD) {
      throw new Error(`ANAC entity page: record shard ${prefix} divergenti.`);
    }
    const byIpa = new Map<string, number>();
    const starts = new Uint32Array(lineCount);
    const lengths = new Uint32Array(lineCount);
    let pos = 0;
    for (let position = 0; position < lineCount; position += 1) {
      const nl = uncompressed.indexOf(0x0a, pos);
      const byteLen = nl - pos;
      if (byteLen === 0) throw new Error(`ANAC entity page: riga vuota nello shard ${prefix}.`);
      let parsed: unknown;
      try {
        parsed = JSON.parse(uncompressed.toString("utf8", pos, nl)) as unknown;
      } catch {
        throw new Error(`ANAC entity page: JSON riga ${position + 1} non valido.`);
      }
      const record = validateRecord(parsed, prefix, true);
      if (byIpa.has(record.codiceIpa)) throw new Error(`ANAC entity page: identità duplicata nello shard ${prefix}.`);
      byIpa.set(record.codiceIpa, position);
      starts[position] = pos;
      lengths[position] = byteLen;
      if (record.codiceIpa === requestedCodiceIpa) requestedRecord = record;
      pos = nl + 1;
    }
    index = { byIpa, starts, lengths };
    validatedIndexes.set(
      validationKey,
      index,
      byIpa.size * 56 + starts.byteLength + lengths.byteLength + 128,
    );
  }
  return { raw: uncompressed, index, stat, rawBytes: uncompressed.byteLength, requestedRecord };
}

type CachedEntityRecord = Readonly<{
  record: AnacEntityProcurementPageRecord;
  profile: AnacEntityProcurementPageView;
  meta: AnacEntityProcurementPageMeta;
  sha256: string;
  stat: FileStatEntry;
}>;

type CachedMetaEntry = Readonly<{
  root: string;
  cwd: string;
  meta: AnacEntityProcurementPageMeta;
  shardsByByte: readonly AnacPageShardMeta[];
  shardPathsByByte: readonly string[];
  snapshot: readonly FileStatEntry[];
  nonRacy: boolean;
  sourceHashes: readonly string[];
}>;

const shardCache = new ArtifactCache<LoadedShard>(MAX_CACHE_ENTRIES, 6 * 1024 * 1024);
const recordCache = new ArtifactCache<CachedEntityRecord>(MAX_RECORD_CACHE_ENTRIES, 16 * 1024 * 1024);
const metadataCache = new ArtifactCache<CachedMetaEntry>(4, 4 * MAX_META_BYTES);
const concentrations = new WeakMap<AnacEntityProcurementPageRecord, AnacEntityProcurementPageView["concentration"]>();
let lastMetaEntry: CachedMetaEntry | undefined;

function buildImmutableRecordProfile(
  record: AnacEntityProcurementPageRecord,
  meta: AnacEntityProcurementPageMeta,
): AnacEntityProcurementPageView {
  Object.freeze(record.summary);
  Object.freeze(record.operators);
  Object.freeze(record.procedures);
  Object.freeze(record.awards);
  Object.freeze(record);
  const view = safeEntityProcurementPageProfile(record, meta);
  return freezeView(view);
}

function loadMetadataEntry(root: string): CachedMetaEntry {
  const cwd = process.cwd();
  if (lastMetaEntry && lastMetaEntry.root === root && lastMetaEntry.cwd === cwd && matchesStatSnapshot(lastMetaEntry.snapshot)) {
    if (lastMetaEntry.nonRacy) return lastMetaEntry;
    // Freshly written file (<100ms): re-hash small metadata/spec files to defeat coarse-timer same-tick overwrites.
    try {
      const m = readStableFile(lastMetaEntry.snapshot[0]!.path, "meta", MAX_META_BYTES);
      const s = readStableFile(lastMetaEntry.snapshot[1]!.path, "source spec", MAX_META_BYTES);
      const p = readStableFile(lastMetaEntry.snapshot[2]!.path, "parent spec", MAX_META_BYTES);
      if (
        createHash("sha256").update(m.bytes).digest("hex") === lastMetaEntry.sourceHashes[0] &&
        createHash("sha256").update(s.bytes).digest("hex") === lastMetaEntry.sourceHashes[1] &&
        createHash("sha256").update(p.bytes).digest("hex") === lastMetaEntry.sourceHashes[2]
      ) {
        return lastMetaEntry;
      }
    } catch {
      // Fall through to full reload which throws the exact domain error.
    }
  }

  const paths = [join(root, "meta.json"), resolve(cwd, SOURCE_SPEC_PATH), resolve(cwd, PARENT_SPEC_PATH)];
  let snapshot: readonly FileStatEntry[];
  try {
    snapshot = captureStatSnapshot(paths);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Artifact non regolare:")) {
      throw new Error("ANAC entity page: meta non è un file.");
    }
    throw new Error("ANAC entity page: meta assente.");
  }
  const key = statFingerprintKey(snapshot);
  const nonRacy = isSnapshotNonRacy(snapshot);
  const cached = metadataCache.get(key);
  if (cached && cached.root === root && cached.cwd === cwd) {
    if (nonRacy && cached.nonRacy) {
      lastMetaEntry = cached;
      return cached;
    }
    try {
      const m = readStableFile(paths[0]!, "meta", MAX_META_BYTES);
      const s = readStableFile(paths[1]!, "source spec", MAX_META_BYTES);
      const p = readStableFile(paths[2]!, "parent spec", MAX_META_BYTES);
      if (
        createHash("sha256").update(m.bytes).digest("hex") === cached.sourceHashes[0] &&
        createHash("sha256").update(s.bytes).digest("hex") === cached.sourceHashes[1] &&
        createHash("sha256").update(p.bytes).digest("hex") === cached.sourceHashes[2]
      ) {
        lastMetaEntry = cached;
        return cached;
      }
    } catch {
      // Fall through to full reload.
    }
  }

  const { value: rawMeta, bytes: metaBytes } = readJson(paths[0]!, "meta");
  const meta = validateMeta(rawMeta);
  if (!matchesStatSnapshot(snapshot)) throw new Error("ANAC entity page: metadati modificati durante la lettura.");

  const sourceHashes = [
    createHash("sha256").update(metaBytes).digest("hex"),
    createHash("sha256").update(readStableFile(paths[1]!, "source spec", MAX_META_BYTES).bytes).digest("hex"),
    createHash("sha256").update(readStableFile(paths[2]!, "parent spec", MAX_META_BYTES).bytes).digest("hex"),
  ];
  const shardsByByte = new Array<AnacPageShardMeta>(256);
  const shardPathsByByte = new Array<string>(256);
  for (let i = 0; i < meta.shards.length; i += 1) {
    const shard = meta.shards[i]!;
    const byteIdx = Number.parseInt(shard.id, 16);
    shardsByByte[byteIdx] = shard;
    shardPathsByByte[byteIdx] = shardFilePath(root, shard);
  }
  const metaJsonSha = createHash("sha256").update(JSON.stringify(meta)).digest("hex");
  deepFreeze(meta);
  registerFrozenProfileMetaJsonSha(meta, metaJsonSha);

  const entry: CachedMetaEntry = {
    root,
    cwd,
    meta,
    shardsByByte,
    shardPathsByByte,
    snapshot,
    nonRacy,
    sourceHashes,
  };
  metadataCache.set(key, entry, metaBytes.byteLength);
  lastMetaEntry = entry;
  return entry;
}

function cachedRecord(
  root: string,
  shard: AnacPageShardMeta,
  shardPath: string,
  codiceIpa: string,
  meta: AnacEntityProcurementPageMeta,
): CachedEntityRecord | undefined {
  const recordKey = `${root}\u001f${codiceIpa}`;
  const cached = recordCache.get(recordKey);
  if (cached && cached.sha256 === shard.sha256 && cached.stat.path === shardPath) {
    if (cached.stat.nonRacy) {
      if (matchesFileStatEntry(cached.stat)) {
        if (cached.meta === meta) return cached;
        return { ...cached, meta, profile: buildImmutableRecordProfile(cached.record, meta) };
      }
    } else {
      const currentStat = readShardStat(shardPath);
      if (sameFileStat(cached.stat, currentStat)) {
        // Freshly written file (<100ms): verify compressed bytes SHA-256 before returning cached reference.
        const prefix = shard.id;
        const { bytes: compressed, stat: readStat } = readStableFile(shardPath, `shard ${prefix}`, MAX_SHARD_BYTES);
        if (compressed.byteLength !== shard.bytes) {
          throw new Error(`ANAC entity page: bytes shard ${prefix} divergenti.`);
        }
        if (createHash("sha256").update(compressed).digest("hex") !== shard.sha256) {
          throw new Error(`ANAC entity page: SHA shard ${prefix} divergente.`);
        }
        if (!sameFileStat(currentStat, readStat)) {
          throw new Error("ANAC entity page: shard cambiato durante la lettura.");
        }
        if (cached.meta === meta) return cached;
        return { ...cached, meta, profile: buildImmutableRecordProfile(cached.record, meta) };
      }
    }
  }

  const currentStat = readShardStat(shardPath);

  const shardKey = `${root}\u001f${shard.path}\u001f${shard.sha256}\u001f${singleFileFingerprintKey(currentStat)}`;
  let loaded: LoadedShard | undefined = currentStat.nonRacy ? shardCache.get(shardKey) : undefined;
  let requestedRecord: AnacEntityProcurementPageRecord | undefined;
  if (!loaded) {
    const fresh = readShard(shard, shardPath, codiceIpa);
    if (!sameFileStat(currentStat, fresh.stat)) throw new Error("ANAC entity page: shard cambiato durante la lettura.");
    requestedRecord = fresh.requestedRecord;
    loaded = { raw: fresh.raw, index: fresh.index, stat: fresh.stat, rawBytes: fresh.rawBytes };
    shardCache.set(shardKey, loaded, loaded.rawBytes);
  }
  const rowPosition = loaded.index.byIpa.get(codiceIpa);
  if (rowPosition === undefined) return undefined;
  const byteStart = loaded.index.starts[rowPosition]!;
  const byteLen = loaded.index.lengths[rowPosition]!;
  // Parsing only the requested line avoids reconstructing every neighbour on a miss.
  const record = requestedRecord ?? (JSON.parse(loaded.raw.toString("utf8", byteStart, byteStart + byteLen)) as AnacEntityProcurementPageRecord);
  const profile = buildImmutableRecordProfile(record, meta);
  const entry: CachedEntityRecord = {
    record,
    profile,
    meta,
    sha256: shard.sha256,
    stat: loaded.stat,
  };
  // Account for parsed record + immutable profile + concentration object graph overhead.
  recordCache.set(recordKey, entry, Math.max(byteLen * 4, 2048));
  return entry;
}

export function assertAnacEntityProcurementPageRecord(value: unknown, prefix = "00"): AnacEntityProcurementPageRecord {
  if (!isValidPrefixHexFast(prefix)) throw new Error("ANAC entity page: prefisso non valido.");
  return validateRecord(value, prefix);
}

export function safeEntityProcurementPageProfile(
  record: AnacEntityProcurementPageRecord,
  meta: AnacEntityProcurementPageMeta,
): AnacEntityProcurementPageView {
  // codiceFiscaleEnte is intentionally discarded at the public/domain boundary.
  const { codiceIpa, summary, operators, procedures, awards } = record;
  let concentration = concentrations.get(record);
  if (!concentration) {
    concentration = deriveAnacEntityProcurementConcentration(record);
    concentrations.set(record, concentration);
  }
  return {
    codiceIpa,
    summary,
    operators,
    procedures,
    awards,
    concentration,
    meta,
  };
}

export async function loadAnacEntityProcurementPage(
  args: Readonly<{
    codiceIpa: string;
    currentEntityCf: string | null;
    rootDirectory?: string;
    verifyLiveFiscalCode?: boolean;
  }>,
): Promise<AnacEntityProcurementPageState> {
  const codiceIpa = args.codiceIpa.trim();
  if (!isValidIpaCodeFast(codiceIpa)) {
    return { status: "not_found", reason: "entity-not-in-profile", message: "Codice IPA non valido." };
  }
  const root = artifactRoot(args.rootDirectory);
  try {
    const metaEntry = loadMetadataEntry(root);
    const prefixByte = sha256FirstByte(codiceIpa);
    const shard = metaEntry.shardsByByte[prefixByte];
    if (!shard) return { status: "not_found", reason: "entity-not-in-profile", message: "Nessun profilo ANAC pubblicato per questo ente." };
    const shardPath = metaEntry.shardPathsByByte[prefixByte]!;
    const cached = cachedRecord(root, shard, shardPath, codiceIpa, metaEntry.meta);
    if (!cached) return { status: "not_found", reason: "entity-not-in-profile", message: "Nessun profilo ANAC pubblicato per questo ente." };
    if (
      args.verifyLiveFiscalCode !== false
      && (!validEntityCf(args.currentEntityCf) || cached.record.codiceFiscaleEnte !== normalizedText(args.currentEntityCf))
    ) {
      return { status: "identity_drift", message: "Il codice fiscale IPA corrente non coincide con il profilo ANAC bloccato." };
    }
    return { status: "available", profile: cached.profile };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Artifact ANAC non disponibile.";
    const reason = message.includes("assente") ? "artifact-missing" : "artifact-invalid";
    return { status: "unavailable", reason, message };
  }
}

export async function getEntityProcurementPage(
  entity: Pick<IpaEntity, "codiceIpa" | "codiceFiscale">,
  options: Readonly<{ rootDirectory?: string }> = {},
): Promise<AnacEntityProcurementPageState> {
  return loadAnacEntityProcurementPage({
    codiceIpa: entity.codiceIpa,
    currentEntityCf: entity.codiceFiscale,
    rootDirectory: options.rootDirectory,
  });
}
