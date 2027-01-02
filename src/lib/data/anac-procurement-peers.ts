import "server-only";

import { createHash } from "node:crypto";
import { closeSync, fstatSync, readSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import spec from "../../../scripts/etl/specs/anac-procurement-peers.source.json";
import { ArtifactCache } from "@/lib/data/artifact-cache";
import {
  TEN_BI,
  ZERO_BI,
  captureStatSnapshot,
  decimalScale,
  isSnapshotNonRacy,
  isUnsignedDecimalSyntax,
  isValidIpaCodeFast,
  isValidSha256HexFast,
  matchesStatSnapshot,
  parseDecimalToBigInt,
  statFingerprintKey,
  type FileStatEntry,
} from "@/lib/data/anac-procurement-runtime";
import { openRegularFileSync } from "@/lib/safe-fs";

const TWO_BI = BigInt(2);
const SEVEN_BI = BigInt(7);
const NINE_BI = BigInt(9);
const TEN_THOUSAND_BI = BigInt(10000);
const MAX_SAFE_HALF = 4_503_599_627_370_495;
const MAX_SAFE_TENTH = 900_719_925_474_099;
const SPEC_JSON = JSON.stringify(spec);

const integer = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const digits = z.string().regex(/^(0|[1-9][0-9]{0,199})$/);
const ratio = z.object({ numerator: digits, denominator: digits.refine((v) => v !== "0") }).strict();
const metrics = z.object({ top1Share: ratio, top10Share: ratio, hhi10000: ratio }).strict();
const decimal = z.string().regex(/^(0|[1-9][0-9]{0,99})(\.[0-9]{1,100})?$/);
const rowSchema = z.object({
  codiceIpa: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/), istatCode: z.string().regex(/^[0-9]{6}$/), name: z.string().min(1).max(500),
  population: integer.positive().nullable(), procedures: integer, awards: integer, stableAwards: integer,
  positiveAwards: integer, valueObservations: integer, awardValue: decimal, attributedValue: decimal,
  mix: z.record(z.string().regex(/^[0-9]{2}$/), integer.positive()), count: metrics.nullable(), value: metrics.nullable(),
}).strict();
const snapshotSchema = z.object({
  schemaVersion: z.literal(1), dataset: z.literal("anac-procurement-peers"), sourceSpecSha256: z.string().regex(/^[a-f0-9]{64}$/),
  municipalProfiles: integer, ambiguousProfilesExcluded: integer, totalProfiles: integer, rows: z.array(rowSchema).max(10_000),
}).strict();
const metadataSchema = z.object({ schemaVersion: z.literal(1), bytes: integer.positive().max(4_000_000), rawBytes: integer.positive().max(24_000_000), sha256: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
export type AnacPeerRow = z.infer<typeof rowSchema>;
export type AnacPeerRatio = z.infer<typeof ratio>;
export type AnacPeerMetric = keyof z.infer<typeof metrics>;
export type AnacPeerDimension = "count" | "value";
export const anacPeerSource = spec;
/** Locked to spec.inputs; literal join segments keep Turbopack from tracing docs/ (Next 16.4+). */
const PEER_PROVENANCE_INPUTS = [
  ["profiles", "src/data/generated/anac-entity-procurement-page/meta.json"],
  ["cpv", "src/data/generated/anac-procurement-cpv/meta.json"],
  ["cpvSpec", "scripts/etl/specs/anac-procurement-cpv.source.json"],
  ["geography", "src/data/generated/istat-municipality-geography.json"],
] as const;
export const ANAC_PEER_MINIMUM = 10;
/** Minimum CPV composition overlap (exact rational). Editorial v1.1: 70%, was 80%. */
export const ANAC_PEER_CPV_MINIMUM = { numerator: "7", denominator: "10" } as const;

export function comparePeerRatios(a: AnacPeerRatio, b: AnacPeerRatio): number {
  if (a.numerator.length + b.denominator.length <= 15 && b.numerator.length + a.denominator.length <= 15) {
    const diff = Number(a.numerator) * Number(b.denominator) - Number(b.numerator) * Number(a.denominator);
    return diff < 0 ? -1 : diff > 0 ? 1 : 0;
  }
  const difference = BigInt(a.numerator) * BigInt(b.denominator) - BigInt(b.numerator) * BigInt(a.denominator);
  return difference < ZERO_BI ? -1 : difference > ZERO_BI ? 1 : 0;
}

function fraction(n: bigint, d: bigint): AnacPeerRatio {
  let a = n;
  let b = d;
  while (b !== ZERO_BI) {
    const r = a % b;
    a = b;
    b = r;
  }
  return { numerator: (n / a).toString(), denominator: (d / a).toString() };
}

function mixTotal(mix: Readonly<Record<string, number>>): number {
  let sum = 0;
  for (const k in mix) {
    if (Object.hasOwn(mix, k)) sum += mix[k]!;
  }
  return sum;
}

function coverage90(part: number, total: number): boolean {
  if (total <= 0) return false;
  if (part <= MAX_SAFE_TENTH && total <= MAX_SAFE_TENTH) {
    return part * 10 >= total * 9;
  }
  return BigInt(part) * TEN_BI >= BigInt(total) * NINE_BI;
}

function valueCoverage90(attributedValue: string, awardValue: string): boolean {
  const s1 = decimalScale(attributedValue);
  const s2 = decimalScale(awardValue);
  const scale = s1 > s2 ? s1 : s2;
  const totalBig = parseDecimalToBigInt(awardValue, scale);
  if (totalBig === ZERO_BI) return false;
  const assignedBig = parseDecimalToBigInt(attributedValue, scale);
  return assignedBig * TEN_BI >= totalBig * NINE_BI;
}

function isPeerEligible(row: AnacPeerRow, dimension: AnacPeerDimension): boolean {
  if (row.population === null) return false;
  if (!coverage90(mixTotal(row.mix), row.procedures)) return false;
  if (row.awards < 30 || row.count === null) return false;
  if (!coverage90(row.stableAwards, row.awards)) return false;
  if (dimension === "value") {
    if (row.value === null || row.valueObservations < 30) return false;
    if (!coverage90(row.valueObservations, row.awards)) return false;
    if (!valueCoverage90(row.attributedValue, row.awardValue)) return false;
  }
  return true;
}

export function peerExclusions(row: AnacPeerRow, dimension: AnacPeerDimension): string[] {
  const reasons: string[] = [];
  if (row.population === null) reasons.push(`Popolazione ${anacPeerSource.populationYear} non disponibile`);
  if (!coverage90(mixTotal(row.mix), row.procedures)) reasons.push("CPV interpretabile in meno del 90% delle procedure");
  if (row.awards < 30 || row.count === null) reasons.push("Meno di 30 aggiudicazioni con indicatore calcolabile");
  if (!coverage90(row.stableAwards, row.awards)) reasons.push("Aggiudicatari identificati in meno del 90% delle aggiudicazioni");
  if (dimension === "value") {
    if (row.value === null || row.valueObservations < 30) reasons.push("Meno di 30 aggiudicazioni con valore attribuibile");
    if (!coverage90(row.valueObservations, row.awards)) reasons.push("Valore positivo attribuibile in meno del 90% delle aggiudicazioni");
    if (!valueCoverage90(row.attributedValue, row.awardValue)) reasons.push("Meno del 90% del valore positivo dichiarato è attribuibile");
  }
  return reasons;
}

/** Overlap of two CPV distributions, including unknown procedures in each denominator. */
export function peerCpvOverlap(a: AnacPeerRow, b: AnacPeerRow): AnacPeerRatio {
  const aProc = a.procedures;
  const bProc = b.procedures;
  if (aProc === 0 || bProc === 0) return { numerator: "0", denominator: "1" };
  if (aProc <= 10_000_000 && bProc <= 10_000_000) {
    let num = 0;
    const bMix = b.mix;
    for (const code in a.mix) {
      if (!Object.hasOwn(a.mix, code)) continue;
      const bVal = bMix[code] ?? 0;
      if (bVal === 0) continue;
      const left = a.mix[code]! * bProc;
      const right = bVal * aProc;
      num += left < right ? left : right;
    }
    return fraction(BigInt(num), BigInt(aProc * bProc));
  }
  const denominator = BigInt(aProc) * BigInt(bProc);
  const aProcBig = BigInt(aProc);
  const bProcBig = BigInt(bProc);
  let numerator = ZERO_BI;
  for (const code in a.mix) {
    if (!Object.hasOwn(a.mix, code)) continue;
    const bVal = b.mix[code] ?? 0;
    if (bVal === 0) continue;
    const left = BigInt(a.mix[code]!) * bProcBig;
    const right = BigInt(bVal) * aProcBig;
    numerator += left < right ? left : right;
  }
  return fraction(numerator, denominator);
}

function overlapAtLeast70(a: AnacPeerRow, b: AnacPeerRow, aMixCodes: readonly string[], aMixCounts: readonly number[]): boolean {
  const aProc = a.procedures;
  const bProc = b.procedures;
  if (aProc === 0 || bProc === 0) return false;
  const bMix = b.mix;
  if (aProc <= 10_000_000 && bProc <= 10_000_000) {
    let num = 0;
    for (let i = 0; i < aMixCodes.length; i += 1) {
      const bVal = bMix[aMixCodes[i]!] ?? 0;
      if (bVal === 0) continue;
      const left = aMixCounts[i]! * bProc;
      const right = bVal * aProc;
      num += left < right ? left : right;
    }
    return num * 10 >= aProc * bProc * 7;
  }
  const aProcBig = BigInt(aProc);
  const bProcBig = BigInt(bProc);
  let num = ZERO_BI;
  for (let i = 0; i < aMixCodes.length; i += 1) {
    const bVal = bMix[aMixCodes[i]!] ?? 0;
    if (bVal === 0) continue;
    const left = BigInt(aMixCounts[i]!) * bProcBig;
    const right = BigInt(bVal) * aProcBig;
    num += left < right ? left : right;
  }
  return num * TEN_BI >= aProcBig * bProcBig * SEVEN_BI;
}

function withinFactorTwo(a: number, b: number): boolean {
  if (a <= MAX_SAFE_HALF && b <= MAX_SAFE_HALF) {
    return a <= b * 2 && b <= a * 2;
  }
  const ab = BigInt(a);
  const bb = BigInt(b);
  return ab <= bb * TWO_BI && bb <= ab * TWO_BI;
}

type PeerRowsIndex = Readonly<{
  byCodiceIpa: Map<string, AnacPeerRow>;
  eligibleCount: readonly AnacPeerRow[];
  eligibleValue: readonly AnacPeerRow[];
}>;

const peerRowsIndexCache = new WeakMap<readonly AnacPeerRow[], PeerRowsIndex>();
const immutablePeerRows = new WeakSet<readonly AnacPeerRow[]>();

function getPeerRowsIndex(rows: readonly AnacPeerRow[]): PeerRowsIndex {
  let idx = peerRowsIndexCache.get(rows);
  if (idx) return idx;
  const byCodiceIpa = new Map<string, AnacPeerRow>();
  const eligibleCount: AnacPeerRow[] = [];
  const eligibleValue: AnacPeerRow[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]!;
    byCodiceIpa.set(row.codiceIpa, row);
    if (isPeerEligible(row, "count")) {
      eligibleCount.push(row);
      if (isPeerEligible(row, "value")) eligibleValue.push(row);
    }
  }
  const cmpCode = (a: AnacPeerRow, b: AnacPeerRow) => (a.codiceIpa < b.codiceIpa ? -1 : a.codiceIpa > b.codiceIpa ? 1 : 0);
  eligibleCount.sort(cmpCode);
  eligibleValue.sort(cmpCode);
  idx = { byCodiceIpa, eligibleCount, eligibleValue };
  peerRowsIndexCache.set(rows, idx);
  return idx;
}

export function selectAnacPeers(rows: readonly AnacPeerRow[], code: string, dimension: AnacPeerDimension) {
  let target: AnacPeerRow | null = null;
  let eligible: readonly AnacPeerRow[];
  let preSorted = false;

  if (immutablePeerRows.has(rows)) {
    const idx = getPeerRowsIndex(rows);
    target = idx.byCodiceIpa.get(code) ?? null;
    eligible = dimension === "count" ? idx.eligibleCount : idx.eligibleValue;
    preSorted = true;
  } else {
    const eligibleMut: AnacPeerRow[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i]!;
      if (target === null && row.codiceIpa === code) target = row;
      if (isPeerEligible(row, dimension)) eligibleMut.push(row);
    }
    eligible = eligibleMut;
  }

  const exclusions = target ? peerExclusions(target, dimension) : ["Comune non collegato univocamente a ISTAT SITUAS 2025"];
  const peers: AnacPeerRow[] = [];
  if (target && exclusions.length === 0) {
    const targetPop = target.population!;
    const targetProc = target.procedures;
    const targetIstat = target.istatCode;
    const targetMixCodes: string[] = [];
    const targetMixCounts: number[] = [];
    for (const k in target.mix) {
      if (Object.hasOwn(target.mix, k)) {
        targetMixCodes.push(k);
        targetMixCounts.push(target.mix[k]!);
      }
    }
    for (let i = 0; i < eligible.length; i += 1) {
      const row = eligible[i]!;
      if (
        row.istatCode !== targetIstat &&
        row.codiceIpa !== code &&
        withinFactorTwo(targetPop, row.population!) &&
        withinFactorTwo(targetProc, row.procedures) &&
        overlapAtLeast70(target, row, targetMixCodes, targetMixCounts)
      ) {
        peers.push(row);
      }
    }
    if (!preSorted) {
      peers.sort((a, b) => (a.codiceIpa < b.codiceIpa ? -1 : a.codiceIpa > b.codiceIpa ? 1 : 0));
    }
  }
  return { target, exclusions, eligibleCount: eligible.length, peers, publish: exclusions.length === 0 && peers.length >= ANAC_PEER_MINIMUM };
}

export function summarizeAnacPeers(target: AnacPeerRow, peers: readonly AnacPeerRow[], dimension: AnacPeerDimension, metric: AnacPeerMetric) {
  if (!isPeerEligible(target, dimension) || peers.length < ANAC_PEER_MINIMUM) return null;
  const seenIstat = new Set<string>();
  const targetIstat = target.istatCode;
  const values = new Array<AnacPeerRatio>(peers.length);
  for (let i = 0; i < peers.length; i += 1) {
    const row = peers[i]!;
    if (row.istatCode === targetIstat || seenIstat.has(row.istatCode) || !isPeerEligible(row, dimension)) {
      return null;
    }
    seenIstat.add(row.istatCode);
    values[i] = row[dimension]![metric];
  }
  values.sort(comparePeerRatios);
  const middle = Math.floor(values.length / 2);
  const right = values[middle]!;
  const left = values[middle - 1]!;
  const median = values.length % 2 ? right : fraction(
    BigInt(left.numerator) * BigInt(right.denominator) + BigInt(right.numerator) * BigInt(left.denominator),
    TWO_BI * BigInt(left.denominator) * BigInt(right.denominator),
  );
  const value = target[dimension]![metric];
  let less = 0;
  let equal = 0;
  for (let i = 0; i < values.length; i += 1) {
    const cmp = comparePeerRatios(values[i]!, value);
    if (cmp < 0) less += 1;
    else if (cmp === 0) equal += 1;
  }
  return { value, median, percentile: fraction(BigInt(2 * less + equal), BigInt(2 * values.length)) };
}

function isSafeNonNegInt(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

function isSafePosInt(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 1;
}

function isDigits200(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const len = v.length;
  if (len === 0 || len > 200) return false;
  if (v.charCodeAt(0) === 48) return len === 1;
  for (let i = 0; i < len; i += 1) {
    const c = v.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function isPeerDecimal(v: unknown): v is string {
  if (typeof v !== "string" || !isUnsignedDecimalSyntax(v)) return false;
  const dot = v.indexOf(".");
  if (dot === -1) return v.length <= 100;
  return dot <= 100 && v.length - dot - 1 <= 100;
}

function isIstat6(v: unknown): v is string {
  if (typeof v !== "string" || v.length !== 6) return false;
  for (let i = 0; i < 6; i += 1) {
    const c = v.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function isExactKeyCount(obj: Record<string, unknown>, expected: number): boolean {
  let c = 0;
  for (const k in obj) {
    if (Object.hasOwn(obj, k)) c += 1;
  }
  return c === expected;
}

function parsePeerRatioFast(v: unknown): AnacPeerRatio | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (!isExactKeyCount(o, 2)) return null;
  const n = o.numerator;
  const d = o.denominator;
  if (!isDigits200(n) || !isDigits200(d) || d === "0") return null;
  return { numerator: n, denominator: d };
}

function parsePeerMetricsFast(v: unknown): AnacPeerRow["count"] | undefined {
  if (v === null) return null;
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (!isExactKeyCount(o, 3)) return undefined;
  const top1Share = parsePeerRatioFast(o.top1Share);
  const top10Share = parsePeerRatioFast(o.top10Share);
  const hhi10000 = parsePeerRatioFast(o.hhi10000);
  if (!top1Share || !top10Share || !hhi10000) return undefined;
  return { top1Share, top10Share, hhi10000 };
}

function parsePeerSnapshotSchemaFast(value: unknown): z.infer<typeof snapshotSchema> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return snapshotSchema.parse(value);
  const s = value as Record<string, unknown>;
  if (!isExactKeyCount(s, 7)) return snapshotSchema.parse(value);
  const schemaVersion = s.schemaVersion;
  const dataset = s.dataset;
  const sourceSpecSha256 = s.sourceSpecSha256;
  const municipalProfiles = s.municipalProfiles;
  const ambiguousProfilesExcluded = s.ambiguousProfilesExcluded;
  const totalProfiles = s.totalProfiles;
  const rawRows = s.rows;
  if (
    schemaVersion !== 1 ||
    dataset !== "anac-procurement-peers" ||
    !isValidSha256HexFast(sourceSpecSha256) ||
    !isSafeNonNegInt(municipalProfiles) ||
    !isSafeNonNegInt(ambiguousProfilesExcluded) ||
    !isSafeNonNegInt(totalProfiles) ||
    !Array.isArray(rawRows) || rawRows.length > 10_000
  ) {
    return snapshotSchema.parse(value);
  }
  const rows = new Array<AnacPeerRow>(rawRows.length);
  for (let i = 0; i < rawRows.length; i += 1) {
    const rawRow = rawRows[i];
    if (!rawRow || typeof rawRow !== "object" || Array.isArray(rawRow)) return snapshotSchema.parse(value);
    const r = rawRow as Record<string, unknown>;
    if (!isExactKeyCount(r, 14)) return snapshotSchema.parse(value);
    const codiceIpa = r.codiceIpa;
    const istatCode = r.istatCode;
    const name = r.name;
    const population = r.population;
    const procedures = r.procedures;
    const awards = r.awards;
    const stableAwards = r.stableAwards;
    const positiveAwards = r.positiveAwards;
    const valueObservations = r.valueObservations;
    const awardValue = r.awardValue;
    const attributedValue = r.attributedValue;
    const rawMix = r.mix;
    const countMetric = parsePeerMetricsFast(r.count);
    const valueMetric = parsePeerMetricsFast(r.value);
    if (
      !isValidIpaCodeFast(codiceIpa) ||
      !isIstat6(istatCode) ||
      typeof name !== "string" || name.length < 1 || name.length > 500 ||
      (population !== null && !isSafePosInt(population)) ||
      !isSafeNonNegInt(procedures) ||
      !isSafeNonNegInt(awards) ||
      !isSafeNonNegInt(stableAwards) ||
      !isSafeNonNegInt(positiveAwards) ||
      !isSafeNonNegInt(valueObservations) ||
      !isPeerDecimal(awardValue) ||
      !isPeerDecimal(attributedValue) ||
      !rawMix || typeof rawMix !== "object" || Array.isArray(rawMix) ||
      countMetric === undefined ||
      valueMetric === undefined
    ) {
      return snapshotSchema.parse(value);
    }
    const mix: Record<string, number> = {};
    const mixObj = rawMix as Record<string, unknown>;
    for (const k in mixObj) {
      if (!Object.hasOwn(mixObj, k)) continue;
      if (k.length !== 2) return snapshotSchema.parse(value);
      const c0 = k.charCodeAt(0);
      const c1 = k.charCodeAt(1);
      if (c0 < 48 || c0 > 57 || c1 < 48 || c1 > 57) return snapshotSchema.parse(value);
      const v = mixObj[k];
      if (!isSafePosInt(v)) return snapshotSchema.parse(value);
      mix[k] = v;
    }
    rows[i] = {
      codiceIpa,
      istatCode,
      name,
      population,
      procedures,
      awards,
      stableAwards,
      positiveAwards,
      valueObservations,
      awardValue,
      attributedValue,
      mix,
      count: countMetric,
      value: valueMetric,
    };
  }
  return {
    schemaVersion: 1,
    dataset: "anac-procurement-peers",
    sourceSpecSha256,
    municipalProfiles,
    ambiguousProfilesExcluded,
    totalProfiles,
    rows,
  };
}

const ONE_RATIO: AnacPeerRatio = { numerator: "1", denominator: "1" };
const HHI_MAX_RATIO: AnacPeerRatio = { numerator: TEN_THOUSAND_BI.toString(), denominator: "1" };

export function validateAnacPeerSnapshot(value: unknown) {
  const snapshot = parsePeerSnapshotSchemaFast(value);
  const rows = snapshot.rows;
  if (
    snapshot.municipalProfiles !== rows.length ||
    snapshot.municipalProfiles + snapshot.ambiguousProfilesExcluded > snapshot.totalProfiles
  ) {
    throw new Error("Identità indice confronti non riconciliate.");
  }
  const seenIpa = new Set<string>();
  const seenIstat = new Set<string>();
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]!;
    if (seenIpa.has(row.codiceIpa) || seenIstat.has(row.istatCode)) {
      throw new Error("Identità indice confronti non riconciliate.");
    }
    seenIpa.add(row.codiceIpa);
    seenIstat.add(row.istatCode);
  }
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]!;
    const s1 = decimalScale(row.attributedValue);
    const s2 = decimalScale(row.awardValue);
    const scale = s1 > s2 ? s1 : s2;
    if (
      row.stableAwards > row.awards ||
      row.positiveAwards > row.awards ||
      row.valueObservations > row.positiveAwards ||
      mixTotal(row.mix) > row.procedures ||
      parseDecimalToBigInt(row.attributedValue, scale) > parseDecimalToBigInt(row.awardValue, scale) ||
      (row.count !== null && row.awards < 30) ||
      (row.value !== null && row.valueObservations < 30)
    ) {
      throw new Error("Copertura indice confronti non riconciliata.");
    }
    for (let d = 0; d < 2; d += 1) {
      const m = d === 0 ? row.count : row.value;
      if (
        m &&
        (
          comparePeerRatios(m.top1Share, m.top10Share) > 0 ||
          comparePeerRatios(m.top10Share, ONE_RATIO) > 0 ||
          comparePeerRatios(m.hhi10000, HHI_MAX_RATIO) > 0
        )
      ) {
        throw new Error("Indicatori indice confronti non validi.");
      }
    }
  }
  return snapshot;
}

function readBoundedSync(path: string, maximum: number): Buffer {
  const fd = openRegularFileSync(path);
  try {
    const before = fstatSync(fd, { bigint: true });
    if (!before.isFile() || before.size > BigInt(maximum)) throw new Error("Indice confronti oltre il limite.");
    const sizeNum = Number(before.size);
    const bytes = Buffer.alloc(sizeNum + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const bytesRead = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    const after = fstatSync(fd, { bigint: true });
    if (
      offset !== sizeNum ||
      before.dev !== after.dev ||
      before.ino !== after.ino ||
      before.size !== after.size ||
      before.mtimeNs !== after.mtimeNs ||
      before.ctimeNs !== after.ctimeNs
    ) {
      throw new Error("Indice confronti modificato durante la lettura.");
    }
    return bytes.subarray(0, offset);
  } finally {
    closeSync(fd);
  }
}

type CachedPeerSnapshot = Readonly<{
  root: string;
  snapshot: z.infer<typeof snapshotSchema>;
  snapshotFiles: readonly FileStatEntry[];
  nonRacy: boolean;
  fileHashes: readonly string[];
}>;

const peerSnapshotCache = new ArtifactCache<CachedPeerSnapshot>(2, 16 * 1024 * 1024);
let lastPeerSnapshot: CachedPeerSnapshot | undefined;

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function verifyPeerFileHashes(entry: CachedPeerSnapshot): boolean {
  try {
    const limits = [100_000, 100_000, 4_000_000, 24_000_000, 24_000_000, 24_000_000, 24_000_000];
    for (let i = 0; i < entry.snapshotFiles.length; i += 1) {
      const bytes = readBoundedSync(entry.snapshotFiles[i]!.path, limits[i]!);
      if (sha256Hex(bytes) !== entry.fileHashes[i]) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function loadAnacPeerSnapshot(root = process.cwd()) {
  for (const [key, path] of PEER_PROVENANCE_INPUTS) {
    if (spec.inputs[key].path !== path) throw new Error("Percorsi provenienza confronti non allineati allo spec.");
  }
  if (lastPeerSnapshot && lastPeerSnapshot.root === root && matchesStatSnapshot(lastPeerSnapshot.snapshotFiles)) {
    if (lastPeerSnapshot.nonRacy || verifyPeerFileHashes(lastPeerSnapshot)) {
      return lastPeerSnapshot.snapshot;
    }
  }
  const paths = [
    join(root, "scripts/etl/specs/anac-procurement-peers.source.json"),
    join(root, "src/data/generated/anac-procurement-peers/meta.json"),
    join(root, "src/data/generated/anac-procurement-peers/snapshot.json.gz"),
    join(root, "src/data/generated/anac-entity-procurement-page/meta.json"),
    join(root, "src/data/generated/anac-procurement-cpv/meta.json"),
    join(root, "scripts/etl/specs/anac-procurement-cpv.source.json"),
    join(root, "src/data/generated/istat-municipality-geography.json"),
  ];
  const statSnap = captureStatSnapshot(paths);
  const key = statFingerprintKey(statSnap);
  const nonRacy = isSnapshotNonRacy(statSnap);
  const cached = peerSnapshotCache.get(key);
  if (cached && cached.root === root) {
    if ((nonRacy && cached.nonRacy) || verifyPeerFileHashes(cached)) {
      lastPeerSnapshot = cached;
      return cached.snapshot;
    }
  }

  const specBytes = readBoundedSync(paths[0]!, 100_000);
  const metaBytes = readBoundedSync(paths[1]!, 100_000);
  const compressed = readBoundedSync(paths[2]!, 4_000_000);
  const inputs = [
    readBoundedSync(paths[3]!, 24_000_000),
    readBoundedSync(paths[4]!, 24_000_000),
    readBoundedSync(paths[5]!, 24_000_000),
    readBoundedSync(paths[6]!, 24_000_000),
  ];
  const inputHashes = inputs.map(sha256Hex);
  if (
    JSON.stringify(JSON.parse(specBytes.toString("utf8"))) !== SPEC_JSON ||
    inputHashes.some((h, i) => h !== spec.inputs[PEER_PROVENANCE_INPUTS[i]![0]].sha256)
  ) {
    throw new Error("Provenienza indice confronti non riconciliata.");
  }
  const metadata = metadataSchema.parse(JSON.parse(metaBytes.toString("utf8")));
  const compressedHash = sha256Hex(compressed);
  if (compressed.length !== metadata.bytes || compressedHash !== metadata.sha256) {
    throw new Error("Hash indice confronti divergente.");
  }
  const raw = gunzipSync(compressed, { maxOutputLength: 24_000_000 });
  if (raw.length !== metadata.rawBytes) throw new Error("Dimensione indice confronti divergente.");
  const snapshot = validateAnacPeerSnapshot(JSON.parse(raw.toString("utf8")));
  const specHash = sha256Hex(specBytes);
  if (snapshot.sourceSpecSha256 !== specHash) throw new Error("Source lock confronti divergente.");
  if (!matchesStatSnapshot(statSnap)) throw new Error("Indice confronti modificato durante la lettura.");

  Object.freeze(snapshot.rows);
  immutablePeerRows.add(snapshot.rows);
  const entry: CachedPeerSnapshot = {
    root,
    snapshot,
    snapshotFiles: statSnap,
    nonRacy,
    fileHashes: [specHash, sha256Hex(metaBytes), compressedHash, ...inputHashes],
  };
  peerSnapshotCache.set(key, entry, raw.length);
  lastPeerSnapshot = entry;
  return snapshot;
}
