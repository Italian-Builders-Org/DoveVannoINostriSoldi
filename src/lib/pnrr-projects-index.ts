import "server-only";

import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import metadata from "@/data/generated/pnrr-projects-index/meta.json";
import paymentsMetadata from "@/data/generated/pnrr-projects-index/payments-meta.json";
import { sha256Hex } from "@/lib/integrated-source-contract";
import { openRegularFile } from "@/lib/safe-fs";

export const pnrrProjectMetadata = metadata;
export const pnrrPaymentsMetadata = paymentsMetadata;
export const PNRR_PROJECT_DATASET = "pnrr-progetti";
export const pnrrFilterPatterns = {
  cup: /^[A-Z0-9]{15}$/,
  mission: /^M[1-7]$/,
  component: /^M[1-7]C[1-9]$/,
  measure: /^M[1-7]C[1-9][IR][0-9][A-Z0-9.]{0,14}$/,
  submeasure: /^M[1-7]C[1-9][IR][0-9][A-Z0-9.]{0,14}$/,
  code: /^(?:[0-9]{11}|FR[0-9]{11})$/,
  region: /^[0-9]{3}$/,
  province: /^[0-9]{3}$/,
  territory: /^[0-9]{6}$/,
} as const;
export type PnrrFilter = keyof typeof pnrrFilterPatterns;
export type PnrrFilters = Partial<Record<PnrrFilter, string>>;
export const pnrrFilterNames = Object.keys(pnrrFilterPatterns) as PnrrFilter[];
type IndexField = PnrrFilter | "regionProvince" | "regionTerritory";
const indexPatterns = { ...pnrrFilterPatterns, regionProvince: /^[0-9]{3}:[0-9]{3}$/, regionTerritory: /^[0-9]{3}:[0-9]{6}$/ };
const unzip = promisify(gunzip);
const MAX_INDEX_BYTES = 16 * 1024 * 1024;
type Index = Readonly<Record<string, readonly number[]>>;
const cachedIndexes = new Map<IndexField, Promise<Index>>();

async function readIndex(field: IndexField): Promise<Index> {
  const expected = metadata.files[field];
  if (!expected || expected.bytes > MAX_INDEX_BYTES || expected.rawBytes > MAX_INDEX_BYTES) {
    throw new Error("Contratto indice PNRR non valido.");
  }
  const handle = await openRegularFile(join(process.cwd(), "src/data/generated/pnrr-projects-index", `${field}.json.gz`));
  let payload: Buffer;
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size !== expected.bytes) throw new Error("Dimensione indice PNRR divergente.");
    payload = Buffer.alloc(expected.bytes + 1);
    let position = 0;
    while (position < payload.length) {
      const { bytesRead } = await handle.read(payload, position, payload.length - position, position);
      if (bytesRead === 0) break;
      position += bytesRead;
    }
    if (position !== expected.bytes) throw new Error("Indice PNRR cambiato durante la lettura.");
    payload = payload.subarray(0, position);
  } finally { await handle.close(); }
  if (sha256Hex(payload) !== expected.sha256) throw new Error("Hash indice PNRR divergente.");
  const raw = await unzip(payload, { maxOutputLength: MAX_INDEX_BYTES });
  if (raw.length !== expected.rawBytes) throw new Error("Dimensione decompressione indice PNRR divergente.");
  const index: unknown = JSON.parse(raw.toString("utf8"));
  if (index === null || typeof index !== "object" || Array.isArray(index)) throw new Error("Schema indice PNRR invalido.");
  for (const [key, refs] of Object.entries(index)) {
    if (!indexPatterns[field].test(key) || !Array.isArray(refs) || refs.length === 0) throw new Error("Voce indice PNRR invalida.");
    let previous = 0;
    for (const ref of refs) {
      if (!Number.isSafeInteger(ref) || ref <= previous || ref > metadata.coverage.projectRows) throw new Error("Riferimento PNRR invalido.");
      previous = ref;
    }
    Object.freeze(refs);
  }
  return Object.freeze(index) as Index;
}

async function loadIndex(field: IndexField): Promise<Index> {
  let promise = cachedIndexes.get(field);
  if (!promise) {
    promise = readIndex(field).catch((error: unknown) => { cachedIndexes.delete(field); throw error; });
    cachedIndexes.set(field, promise);
  }
  return promise;
}

function contains(sorted: readonly number[], value: number): boolean {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (sorted[mid] < value) low = mid + 1;
    else high = mid;
  }
  return sorted[low] === value;
}

/** References only; actual public rows are loaded at the integrated public boundary. */
export async function pnrrMatchingRows(filters: PnrrFilters): Promise<readonly number[] | null> {
  const lists: (readonly number[])[] = [];
  const { region, province, territory, ...projectFilters } = filters;
  const selected: Partial<Record<IndexField, string>> = { ...projectFilters };
  if (territory) {
    if (province && !territory.startsWith(province)) return [];
    if (region) selected.regionTerritory = `${region}:${territory}`;
    else selected.territory = territory;
  } else if (province) {
    if (region) selected.regionProvince = `${region}:${province}`;
    else selected.province = province;
  } else if (region) selected.region = region;
  for (const field of Object.keys(selected) as IndexField[]) {
    const value = selected[field];
    if (value !== undefined) {
      const index = await loadIndex(field);
      lists.push(Object.hasOwn(index, value) ? index[value] : []);
    }
  }
  if (lists.length === 0) return null;
  lists.sort((left, right) => left.length - right.length);
  const [smallest, ...others] = lists;
  return others.length === 0 ? smallest : smallest.filter((value) => others.every((list) => contains(list, value)));
}

/** [financing PNRR, financing total, payment PNRR, payment total] in integer cents, by corpus row. */
export type PnrrPaymentEntry = readonly [number | null, number | null, number | null, number | null];
/** Flat storage keeps ~291k rows in about 9 MB instead of one array object per row; -1 marks missing. */
export type PnrrPayments = { readonly rows: number; entry(sourceRow: number): PnrrPaymentEntry };
let cachedPayments: Promise<PnrrPayments> | undefined;

async function readPayments(): Promise<PnrrPayments> {
  const expected = paymentsMetadata.file;
  if (paymentsMetadata.joinedDatasetId !== PNRR_PROJECT_DATASET || paymentsMetadata.projectsReceiptSha256 !== metadata.receiptSha256
    || expected.bytes > MAX_INDEX_BYTES || expected.rawBytes > MAX_INDEX_BYTES) {
    throw new Error("Contratto pagamenti PNRR non valido.");
  }
  const handle = await openRegularFile(join(process.cwd(), "src/data/generated/pnrr-projects-index", "payments.json.gz"));
  let payload: Buffer;
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size !== expected.bytes) throw new Error("Dimensione pagamenti PNRR divergente.");
    payload = Buffer.alloc(expected.bytes + 1);
    let position = 0;
    while (position < payload.length) {
      const { bytesRead } = await handle.read(payload, position, payload.length - position, position);
      if (bytesRead === 0) break;
      position += bytesRead;
    }
    if (position !== expected.bytes) throw new Error("Pagamenti PNRR cambiati durante la lettura.");
    payload = payload.subarray(0, position);
  } finally { await handle.close(); }
  if (sha256Hex(payload) !== expected.sha256) throw new Error("Hash pagamenti PNRR divergente.");
  const raw = await unzip(payload, { maxOutputLength: MAX_INDEX_BYTES });
  if (raw.length !== expected.rawBytes) throw new Error("Dimensione decompressione pagamenti PNRR divergente.");
  const entries: unknown = JSON.parse(raw.toString("utf8"));
  if (!Array.isArray(entries) || entries.length !== metadata.coverage.projectRows) throw new Error("Schema pagamenti PNRR invalido.");
  const amount = (value: unknown) => value === null || (Number.isSafeInteger(value) && (value as number) >= 0);
  const flat = new Float64Array(entries.length * 4);
  let matched = 0;
  entries.forEach((entry: unknown, index: number) => {
    if (!Array.isArray(entry) || entry.length !== 4 || !entry.every(amount) || (entry[2] === null) !== (entry[3] === null)) {
      throw new Error("Voce pagamenti PNRR invalida.");
    }
    if (entry[2] !== null) matched += 1;
    for (let field = 0; field < 4; field += 1) flat[index * 4 + field] = entry[field] ?? -1;
  });
  if (matched !== paymentsMetadata.coverage.matchedRows) throw new Error("Copertura pagamenti PNRR divergente.");
  const value = (position: number) => (flat[position] < 0 ? null : flat[position]);
  const rows = entries.length;
  return Object.freeze({
    rows,
    entry(sourceRow: number): PnrrPaymentEntry {
      if (!Number.isSafeInteger(sourceRow) || sourceRow < 1 || sourceRow > rows) throw new Error("Riferimento pagamenti PNRR divergente.");
      const base = (sourceRow - 1) * 4;
      return [value(base), value(base + 1), value(base + 2), value(base + 3)];
    },
  });
}

export async function loadPnrrPayments(): Promise<PnrrPayments> {
  if (!cachedPayments) cachedPayments = readPayments().catch((error: unknown) => { cachedPayments = undefined; throw error; });
  return cachedPayments;
}

/** Exact euro decimal string from integer cents, in the source's comma format. */
export function centsToDecimal(value: number | null): string | null {
  if (value === null) return null;
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Importo PNRR invalido.");
  const text = String(value).padStart(3, "0");
  return `${text.slice(0, -2)},${text.slice(-2)}`;
}
