import "server-only";

import { siteCatalogRows, siteFileEntries, type CatalogRow } from "@/lib/site-data/catalog";
import { contextOf, describeTable, jsonBytes, matcher, pageOf, searchable } from "@/lib/site-data/document";
import { loadSiteDocument } from "@/lib/site-data/documents";
import { SiteDataNotFoundError, SiteDataQueryError, type SiteDataQuery } from "@/lib/site-data/query-types";
import { STORES, isStore } from "@/lib/site-data/sources";

const TABLES_LISTED = 80;
const HITS_PER_TABLE = 5;

/** The index: every code, or the ones whose title contains the words asked. */
export function siteDataIndex(corpus: readonly CatalogRow[], { query, limit, offset }: Pick<SiteDataQuery, "query" | "limit" | "offset">) {
  const rows = [...siteCatalogRows(), ...corpus];
  const page = pageOf(rows, { query, limit, offset });
  return {
    uso: "Scegli un codice e ripeti la richiesta con code. Se la riga indica dataset, quel dataset ha filtri dedicati agli stessi dati. query cerca nei titoli.",
    totale: rows.length, trovati: page.matched, nextOffset: page.nextOffset, righe: page.rows,
  };
}

/** Closest titles, so that a mistyped code still leads somewhere. */
export function suggestCodes(code: string, corpus: readonly CatalogRow[] = []): string[] {
  const words = searchable(code).split(" ").filter((word) => word.length > 2);
  return [...siteCatalogRows(), ...corpus]
    .map((row) => ({ code: row.codice, score: words.filter((word) => searchable(`${row.codice} ${row.titolo}`).includes(word)).length }))
    .filter((row) => row.score > 0).sort((a, b) => b.score - a.score).slice(0, 5).map((row) => row.code);
}

async function courtRulings({ query, limit, offset }: SiteDataQuery) {
  const { searchCorteDeiContiDelibere } = await import("@/lib/corte-dei-conti-store");
  if (offset > 10_000) throw new SiteDataQueryError("offset arriva a 10000: restringi con query.");
  const found = await searchCorteDeiContiDelibere({ q: query, offset });
  const page = pageOf(found.rows, { limit, offset: 0 });
  const next = offset + page.returned;
  return { codice: "corte-dei-conti-delibere", titolo: STORES[1].title, trovate: found.total, offset, nextOffset: next < found.total ? next : null, righe: page.rows };
}

export async function querySiteData(input: SiteDataQuery & { code: string }) {
  const { code, table, query, limit, offset } = input;
  if (code === "corte-dei-conti-delibere") return courtRulings(input);
  const store = isStore(code) ? code : null;
  const document = await loadSiteDocument(code, store);
  if (!document) throw new SiteDataNotFoundError(`Nessun dato con codice ${code}.`);
  const entry = siteFileEntries().get(code);
  const heading = { codice: code, titolo: entry?.title ?? STORES.find((item) => item.code === code)?.title ?? code, ...(entry?.dataset ? { datasetDedicato: entry.dataset } : {}) };

  if (table) {
    const found = document.tables.get(table);
    if (!found) throw new SiteDataQueryError(`Tabella ${table} assente in ${code}. Chiedi ${code} senza table per l'elenco.`);
    const page = pageOf(found.rows, { query, limit, offset });
    return { ...heading, ...describeTable(found), trovate: page.matched, offset, nextOffset: page.nextOffset, contesto: contextOf(document.root), dati: page.rows };
  }
  const tables = [...document.tables.values()];
  if (query) {
    const match = matcher(query);
    if (!match) throw new SiteDataQueryError("query non contiene parole da cercare.");
    let bytes = 0;
    const results = [];
    for (const item of tables) {
      const rows = item.rows.filter(match);
      if (rows.length === 0) continue;
      const shown = pageOf(rows, { limit: Math.min(limit, HITS_PER_TABLE), offset: 0 }, 12_000).rows;
      bytes += jsonBytes(shown);
      if (results.length > 0 && bytes > 60_000) break;
      results.push({ table: item.id, trovate: rows.length, righe: shown });
    }
    return { ...heading, ricerca: query, uso: "Per tutte le righe trovate ripeti con table e la stessa query.", risultati: results, documentoContieneLeParole: match(document.root), contesto: contextOf(document.root) };
  }
  // Nested tables are named by the rows that contain them.
  return {
    ...heading,
    uso: "Dove compare {tabella, righe}, chiedi quella tabella con table; query, limit e offset scorrono le righe.",
    tabelle: tables.slice(offset, offset + TABLES_LISTED).map(describeTable), tabelleTotali: tables.length,
    ...(offset + TABLES_LISTED < tables.length ? { nextOffset: offset + TABLES_LISTED } : {}),
    ...(offset === 0 ? { documento: document.root } : {}),
  };
}
