import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

import "./helpers/register-ts-alias.mjs";

const {
  buildSearchIndex,
  searchExplorer,
  deserializePrebuiltSearchIndex,
} = await import("../src/lib/investigative-explorer.ts");

const SAMPLE_QUERIES = [
  "ROSSI",
  "INPS",
  "CIG",
  "consulente",
  "ANVSU",
  "PARCO",
  "2025",
  "D ANGELI",
  "MARIO",
  "ENTE",
  "VERDI",
  "EAPARABB",
];

const snapshot = JSON.parse(
  readFileSync("src/data/generated/investigative-explorer-incarichi.json", "utf8"),
);
const compact = JSON.parse(
  readFileSync("src/data/generated/investigative-explorer-incarichi.relations.json", "utf8"),
);
const indexPayload = JSON.parse(
  readFileSync("src/data/generated/investigative-explorer-incarichi.search-index.json", "utf8"),
);

function hydrate(row, acquisitionDate) {
  return {
    relation_type: compact.constants.relation_type,
    subject_type: compact.constants.subject_type,
    subject_key: row[1],
    object_type: compact.constants.object_type,
    object_key: row[2],
    source_dataset: compact.constants.source_dataset,
    source_record_id: row[3],
    period: row[4],
    acquisition_date: acquisitionDate,
    confidence_note: compact.constants.confidence_note,
    role: row[5],
    amount: row[6],
    ipa: row[7],
    source_url: row[8],
    note_source: row[9],
    id: row[0],
  };
}

test("prebuilt esplora search index matches buildSearchIndex on a query sample", () => {
  const built = buildSearchIndex(snapshot.relations);
  const hydrated = compact.relations.map((row) => hydrate(row, compact.acquisitionDate));
  const fromArtifacts = deserializePrebuiltSearchIndex(hydrated, indexPayload.postings);

  for (const query of SAMPLE_QUERIES) {
    for (const limit of [1, 10, 50, 100]) {
      const expected = searchExplorer(built, query, limit);
      const actual = searchExplorer(fromArtifacts, query, limit);
      assert.deepEqual(actual, expected, `query=${query} limit=${limit}`);
    }
  }
});