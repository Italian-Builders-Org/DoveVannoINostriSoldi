/**
 * Turns any published JSON into something an assistant can read in small steps,
 * without knowing its shape in advance: a compact document plus the tables that
 * would not fit in it. Nothing is dropped: what leaves the document is replaced
 * by a reference to the table that holds it.
 */
export type SiteTable = Readonly<{ id: string; path: string; rows: readonly unknown[] }>;
export type SiteDocument = Readonly<{ root: unknown; tables: ReadonlyMap<string, SiteTable> }>;

/** Largest object, row included, that may stay inline. */
const NODE_BYTES = 6_000;
const ROOT_BYTES = 24_000;
/** `table` is at most 40 characters in the public tool schema. */
const TABLE_ID_MAX = 40;
export const RESPONSE_BYTES = 90_000;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
export const jsonBytes = (value: unknown): number => {
  const text = JSON.stringify(value);
  return text === undefined ? 0 : Buffer.byteLength(text);
};

/** Personal identifiers never leave through this door, whatever a new file contains. */
const PERSONAL = [
  /\b[A-Z]{6}\d{2}[A-EHLMPRST]\d{2}[A-Z]\d{3}[A-Z]\b/giu,
  /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/gu,
  /\bIT\d{2}[A-Z]\d{10}[0-9A-Z]{12}\b/giu,
];
export const HIDDEN = "[oscurato]";
export function redactText(text: string): string {
  return PERSONAL.reduce((out, pattern) => out.replace(pattern, HIDDEN), text);
}

/** `columns` plus rows of bare values become rows with names. */
function named(value: Json): Json {
  for (const header of ["columns", "colonne", "headers", "fields", "campi"]) {
    const names = value[header];
    if (!Array.isArray(names) || names.length === 0 || !names.every((name) => typeof name === "string") || new Set(names).size !== names.length) continue;
    for (const body of ["rows", "righe", "data", "dati", "values"]) {
      const rows = value[body];
      if (!Array.isArray(rows) || rows.length === 0 || !rows.every((row) => Array.isArray(row) && row.length === names.length)) continue;
      return { ...value, [body]: rows.map((row: unknown[]) => Object.fromEntries(names.map((name, at) => [name, row[at]]))) };
    }
  }
  return value;
}

/** Short, stable and readable; the full path is always listed next to it. */
function tableId(path: string, taken: ReadonlyMap<string, SiteTable>): string {
  if (path.length <= TABLE_ID_MAX && !taken.has(path)) return path;
  let hash = 0x811c9dc5;
  for (const char of path) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  const suffix = `~${hash.toString(36)}`;
  let id = `${path.slice(-(TABLE_ID_MAX - suffix.length))}${suffix}`;
  for (let n = 2; taken.has(id); n += 1) id = `~${hash.toString(36)}-${n}`;
  return id;
}

type Node = Readonly<{ value: unknown; bytes: number }>;

export function buildSiteDocument(source: unknown): SiteDocument {
  const tables = new Map<string, SiteTable>();

  function store(path: string, value: unknown): Node {
    const rows = Array.isArray(value) ? value : Object.entries(value as Json).map(([chiave, entry]) => (
      isObject(entry) && !("chiave" in entry) ? { chiave, ...entry } : { chiave, valore: entry }
    ));
    const id = tableId(path, tables);
    tables.set(id, { id, path, rows });
    const reference = { tabella: id, righe: rows.length };
    return { value: reference, bytes: jsonBytes(reference) };
  }

  function visit(input: unknown, path: string, limit: number): Node {
    if (typeof input === "string") {
      const text = redactText(input);
      return { value: text, bytes: jsonBytes(text) };
    }
    if (typeof input !== "object" || input === null) return { value: input, bytes: jsonBytes(input) };
    if (Array.isArray(input)) {
      const items = input.map((item, at) => visit(item, `${path}.${at}`, NODE_BYTES));
      const value = items.map((item) => item.value);
      const bytes = items.reduce((sum, item) => sum + item.bytes + 1, 1);
      return bytes > limit && path ? store(path, value) : { value, bytes };
    }
    const entries = Object.entries(named(input as Json)).map(([key, entry]) => {
      const name = redactText(key);
      return { name, path: path ? `${path}.${name}` : name, key: jsonBytes(name) + 2, node: visit(entry, path ? `${path}.${name}` : name, NODE_BYTES) };
    });
    let bytes = entries.reduce((sum, entry) => sum + entry.key + entry.node.bytes, 1);
    // The largest parts go first, so that names and labels stay with their row.
    const heavy = [...entries].sort((a, b) => b.node.bytes - a.node.bytes);
    for (const entry of heavy) {
      if (bytes <= limit || entry.node.bytes < 400 || typeof entry.node.value !== "object") break;
      bytes -= entry.node.bytes;
      entry.node = store(entry.path, entry.node.value);
      bytes += entry.node.bytes;
    }
    const value = Object.fromEntries(entries.map((entry) => [entry.name, entry.node.value]));
    return bytes > limit && path ? store(path, value) : { value, bytes };
  }

  const root = Array.isArray(source) ? { righe: source } : source;
  const node = visit(root, "", ROOT_BYTES);
  if (node.bytes <= ROOT_BYTES * 2 || !isObject(node.value)) return { root: node.value, tables };
  // Thousands of small top-level entries: the document itself is a table.
  return { root: store("documento", node.value).value, tables };
}

export const searchable = (text: string): string => text.normalize("NFD").replace(/[\u0300-\u036f]/gu, "").toLocaleLowerCase("it-IT").replace(/[^a-z0-9]+/gu, " ").trim();

/** Every word must appear in the row, in any order, accents and punctuation aside. */
export function matcher(query: string | undefined): ((row: unknown) => boolean) | null {
  const words = query ? searchable(query).split(" ").filter(Boolean) : [];
  if (words.length === 0) return null;
  return (row) => {
    const text = ` ${searchable(JSON.stringify(row) ?? "")}`;
    return words.every((word) => text.includes(word));
  };
}

export type Page = Readonly<{ rows: readonly unknown[]; matched: number; returned: number; offset: number; nextOffset: number | null }>;

/** A page never exceeds the byte budget; a single row is always returned. */
export function pageOf(rows: readonly unknown[], { query, limit, offset }: Readonly<{ query?: string; limit: number; offset: number }>, budget = RESPONSE_BYTES): Page {
  const match = matcher(query);
  const found = match ? rows.filter(match) : rows;
  const page: unknown[] = [];
  let bytes = 0;
  for (let at = offset; at < found.length && page.length < limit; at += 1) {
    bytes += jsonBytes(found[at]) + 1;
    if (page.length > 0 && bytes > budget) break;
    page.push(found[at]);
  }
  const next = offset + page.length;
  return { rows: page, matched: found.length, returned: page.length, offset, nextOffset: next < found.length ? next : null };
}

const columnsOf = (rows: readonly unknown[]): string[] => {
  const first = rows.find(isObject);
  return first ? Object.keys(first).slice(0, 30) : [];
};
export const describeTable = (table: SiteTable) => ({
  table: table.id, righe: table.rows.length, colonne: columnsOf(table.rows),
  ...(table.id === table.path ? {} : { percorso: table.path }),
});

const CONTEXT_KEY = /source|fonte|fonti|caveat|cautel|limit|note|unit|period|metod|method|licen|date|data$|generat|observed|metadat|title|titolo/iu;
/** What a row needs to be read correctly travels with every page of a table. */
export function contextOf(root: unknown, budget = 12_000): Json {
  if (!isObject(root)) return {};
  const context: Json = {};
  let bytes = 0;
  for (const [key, value] of Object.entries(root)) {
    const size = jsonBytes(value);
    if (!CONTEXT_KEY.test(key) || size > 6_000 || bytes + size > budget) continue;
    context[key] = value;
    bytes += size;
  }
  return context;
}
