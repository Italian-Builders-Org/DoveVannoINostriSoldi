import "server-only";

import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";

import { createReceiptDocumentStore } from "@/lib/receipt-document-store";
import { siteFileEntries } from "@/lib/site-data/catalog";
import { buildSiteDocument, jsonBytes, type SiteDocument } from "@/lib/site-data/document";
import type { SiteFileEntry } from "@/lib/site-data/files";
import type { OccupazioneHubIndex } from "@/lib/rgs-conto-annuale-occupazione-summary";
import type { StoreCode } from "@/lib/site-data/sources";

const unzip = promisify(gunzip);
/** Unpacked size of one document; larger data needs an archive of its own. */
export const MAX_DOCUMENT_BYTES = 24 * 1024 * 1024;
const absolute = (path: string): string => join(/* turbopackIgnore: true */ process.cwd(), path);

async function readJson(path: string): Promise<{ value: unknown; bytes: number }> {
  let bytes = await readFile(absolute(path));
  if (path.endsWith(".gz")) bytes = await unzip(bytes, { maxOutputLength: MAX_DOCUMENT_BYTES });
  if (bytes.length > MAX_DOCUMENT_BYTES) throw new Error(`${path}: file troppo grande per la lettura diretta`);
  const text = bytes.toString("utf8");
  if (path.endsWith(".csv")) return { value: parseCsv(text), bytes: bytes.length };
  const value: unknown = /\.jsonl(?:\.gz)?$/u.test(path)
    ? text.split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line) as unknown)
    : JSON.parse(text);
  return { value, bytes: bytes.length };
}

/** First line as names; a quoted cell may hold commas, quotes and new lines. */
export function parseCsv(text: string): Record<string, string | null>[] {
  const lines: string[][] = [[""]];
  let quoted = false;
  for (let at = text.charCodeAt(0) === 0xfeff ? 1 : 0; at < text.length; at += 1) {
    const char = text[at]!, line = lines.at(-1)!;
    if (quoted && char === "\"" && text[at + 1] === "\"") { line[line.length - 1] += char; at += 1; }
    else if (char === "\"") quoted = !quoted;
    else if (!quoted && char === ",") line.push("");
    else if (!quoted && char === "\n") lines.push([""]);
    else if (quoted || char !== "\r") line[line.length - 1] += char;
  }
  const [names = [], ...rows] = lines.filter((line) => line.length > 1 || line[0] !== "");
  return rows.map((row) => Object.fromEntries(names.map((name, at) => [name, row[at] === undefined || row[at] === "" ? null : row[at]!])));
}

async function readDirectory(path: string): Promise<{ value: unknown; bytes: number }> {
  const names = (await readdir(absolute(path))).filter((name) => /\.jsonl?(?:\.gz)?$/u.test(name)).sort();
  const value: Record<string, unknown> = {};
  let bytes = 0;
  for (const name of names) {
    const part = await readJson(`${path}/${name}`);
    bytes += part.bytes;
    if (bytes > MAX_DOCUMENT_BYTES) throw new Error(`${path}: cartella troppo grande per la lettura diretta`);
    value[name.replace(/\.jsonl?(?:\.gz)?$/u, "")] = part.value;
  }
  return { value, bytes };
}

const receiptStores = new Map<string, () => Promise<unknown>>();
function readReceiptDocument(entry: SiteFileEntry): Promise<unknown> {
  let store = receiptStores.get(entry.path);
  if (!store) {
    const payloadPath = entry.path.replace(/\.receipt\.json$/u, ".json");
    store = createReceiptDocumentStore<unknown>({
      name: entry.code, payloadPath, keep: false,
      readReceipt: () => readFile(absolute(entry.path), "utf8"),
      readPayload: () => readFile(absolute(payloadPath)),
      parse: (payload) => payload,
    });
    receiptStores.set(entry.path, store);
  }
  return store();
}

async function readEntry(entry: SiteFileEntry): Promise<{ value: unknown; bytes: number }> {
  if (entry.kind === "receipt") {
    const value = await readReceiptDocument(entry);
    return { value, bytes: jsonBytes(value) };
  }
  const main = entry.kind === "directory" ? await readDirectory(entry.path) : await readJson(entry.path);
  if (!entry.meta) return main;
  const meta = await readJson(entry.meta);
  return { value: { metadati: meta.value, dati: main.value }, bytes: main.bytes + meta.bytes };
}

/** Stores answer pages, with maps and sets that JSON would silently empty. */
export const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (_key, entry: unknown) => (
  entry instanceof Map ? Object.fromEntries(entry) : entry instanceof Set ? [...entry] : entry
)));

async function readStore(code: StoreCode): Promise<unknown> {
  switch (code) {
    case "corte-dei-conti": return (await import("@/lib/corte-dei-conti-store")).loadCorteDeiContiStudy();
    case "parlamentari-redditi": return (await import("@/lib/parlamentari-redditi-store")).loadParlamentariRedditi();
    case "appalti-concorrenza": return (await import("@/lib/appalti-concorrenza-store")).loadAppaltiConcorrenza();
    case "dvns-law": return (await import("@/lib/dvns-law-store")).loadDvnsLaw();
    case "personale-pa-nazionale": {
      // Read here and not through its page's module, which would bring that page's files into this function.
      const index = (await readJson("src/data/generated/rgs-conto-annuale-occupazione-ente-index/summary.json")).value as OccupazioneHubIndex;
      return {
        unita: "permanent = persone a tempo indeterminato al 31 dicembre (tempo pieno e part time); flexible = unità annue di lavoro flessibile, da non sommare alle persone.",
        ultimoAnno: index.latestYear, totaleNazionale: index.nationalSeries, perTipoUltimoAnno: index.typeTotalsLatest, avvertenze: index.caveats,
        sources: [{ label: "Ragioneria Generale dello Stato, Conto Annuale (OpenBDAP)", url: index.sourceMetadata.canonicalUrls.find((url) => url.includes("/content/")) ?? index.sourceMetadata.canonicalUrls[0] }],
      };
    }
    case "ex-ilva-morti-sul-lavoro": return { righe: (await import("@/lib/ex-ilva-work-deaths")).WORK_DEATHS };
    case "ex-ilva-cronologia": return { righe: (await import("@/lib/ex-ilva-events")).PLANT_EVENTS };
    case "documenti-di-bilancio-calendario": {
      const calendar = await import("@/lib/budget-document-calendar");
      return { anno: calendar.BUDGET_DOCUMENT_CALENDAR_YEAR, osservatoIl: calendar.BUDGET_DOCUMENT_CALENDAR_OBSERVED_AT, righe: calendar.budgetDocumentCalendar };
    }
    case "corte-dei-conti-delibere": throw new Error("Le delibere si leggono con una ricerca.");
  }
}

/** Parsed documents stay warm up to this many source bytes per instance. */
const CACHE_BYTES = 40 * 1024 * 1024;
const STORE_TTL_MS = 60 * 60 * 1000;
type Cached = Readonly<{ document: SiteDocument; bytes: number; until: number }>;
const cache = new Map<string, Cached>();
const inflight = new Map<string, Promise<SiteDocument>>();

function remember(code: string, item: Cached): void {
  if (item.bytes > CACHE_BYTES) return;
  cache.delete(code);
  cache.set(code, item);
  let total = [...cache.values()].reduce((sum, entry) => sum + entry.bytes, 0);
  for (const [key, entry] of cache) {
    if (total <= CACHE_BYTES) break;
    cache.delete(key);
    total -= entry.bytes;
  }
}

/** Null when no published data has this code. A failed read is never kept. */
export async function loadSiteDocument(code: string, store: StoreCode | null): Promise<SiteDocument | null> {
  const entry = store ? null : siteFileEntries().get(code);
  if (!store && !entry) return null;
  const known = cache.get(code);
  if (known && known.until > Date.now()) {
    cache.delete(code);
    cache.set(code, known);
    return known.document;
  }
  let pending = inflight.get(code);
  if (!pending) {
    pending = (async () => {
      const source = entry ? await readEntry(entry) : { value: await readStore(store!), bytes: 0 };
      const value: unknown = entry ? source.value : plain(source.value);
      const document = buildSiteDocument(value);
      remember(code, { document, bytes: source.bytes || jsonBytes(value), until: entry ? Infinity : Date.now() + STORE_TTL_MS });
      return document;
    })().finally(() => inflight.delete(code));
    inflight.set(code, pending);
  }
  return pending;
}
