#!/usr/bin/env node
/**
 * Emit compact relations + prebuilt search index for /api/esplora cold starts.
 * Invoked from investigative_explorer_build.py after the full artifact is written.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { gzipSync } from "node:zlib";

await import("../../tests/helpers/register-ts-alias.mjs");

const {
  buildSearchIndex,
  searchExplorer,
} = await import("../../src/lib/investigative-explorer.ts");

const CONSTANTS = {
  relation_type: "person_has_appointment",
  subject_type: "person",
  object_type: "public_entity",
  source_dataset: "incarichi-nominativi-shard",
  confidence_note:
    "Incarico da fonte estesa (AT/enti). Non sommare righe o importi con altri dataset di incarichi senza riconciliazione.",
};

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
];

function parseArgs(argv) {
  const out = {
    input: "src/data/generated/investigative-explorer-incarichi.json",
    relations: "src/data/generated/investigative-explorer-incarichi.relations.json",
    index: "src/data/generated/investigative-explorer-incarichi.search-index.json",
    meta: "src/data/generated/investigative-explorer-incarichi.runtime.meta.json",
    check: false,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--check") out.check = true;
    else if (arg === "--input") out.input = argv[++i];
    else if (arg === "--relations") out.relations = argv[++i];
    else if (arg === "--index") out.index = argv[++i];
    else if (arg === "--meta") out.meta = argv[++i];
    else throw new Error(`argomento sconosciuto: ${arg}`);
  }
  return out;
}

function canonicalJson(value) {
  return `${JSON.stringify(value)}\n`;
}

function compactRelations(snapshot) {
  const acquisitionDate = snapshot.relations[0]?.acquisition_date ?? "";
  const rows = [];
  for (const rel of snapshot.relations) {
    if (rel.suspect_duplicate) continue;
    rows.push([
      rel.id,
      rel.subject_key,
      rel.object_key,
      rel.source_record_id,
      rel.period ?? "",
      rel.role ?? null,
      rel.amount ?? null,
      rel.ipa ?? null,
      rel.source_url ?? null,
      rel.note_source ?? null,
    ]);
  }
  return {
    schemaVersion: 1,
    transformVersion: snapshot.transformVersion ?? 2,
    scope: snapshot.scope,
    generatedAt: snapshot.generatedAt,
    acquisitionDate,
    relationCount: rows.length,
    constants: CONSTANTS,
    relations: rows,
  };
}

function serializeIndex(index) {
  const postings = Object.create(null);
  for (const [token, ids] of index.tokenToIds.entries()) {
    postings[token] = ids;
  }
  return {
    schemaVersion: 1,
    transformVersion: 2,
    scope: "investigative-explorer-incarichi",
    relationCount: index.relations.length,
    tokenCount: index.tokenToIds.size,
    postings,
  };
}

function hydrateRelation(row, constants, acquisitionDate) {
  return {
    relation_type: constants.relation_type,
    subject_type: constants.subject_type,
    subject_key: row[1],
    object_type: constants.object_type,
    object_key: row[2],
    source_dataset: constants.source_dataset,
    source_record_id: row[3],
    period: row[4],
    acquisition_date: acquisitionDate,
    confidence_note: constants.confidence_note,
    role: row[5],
    amount: row[6],
    ipa: row[7],
    source_url: row[8],
    note_source: row[9],
    id: row[0],
  };
}

function deserializeIndex(payload, relations) {
  const tokenToIds = new Map();
  for (const [token, ids] of Object.entries(payload.postings)) {
    tokenToIds.set(token, ids);
  }
  return { relations, tokenToIds };
}

function sha256Bytes(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function emitDerived(compact, indexPayload, paths) {
  const relationsText = canonicalJson(compact);
  const indexText = canonicalJson(indexPayload);
  const relationsGz = gzipSync(Buffer.from(relationsText, "utf8"), { mtime: 0 });
  const indexGz = gzipSync(Buffer.from(indexText, "utf8"), { mtime: 0 });

  mkdirSync(dirname(resolve(paths.relations)), { recursive: true });
  writeFileSync(paths.relations, relationsText);
  writeFileSync(`${paths.relations}.gz`, relationsGz);
  writeFileSync(paths.index, indexText);
  writeFileSync(`${paths.index}.gz`, indexGz);

  const runtimeMeta = {
    schemaVersion: 1,
    scope: compact.scope,
    generatedAt: compact.generatedAt,
    relationCount: compact.relationCount,
    files: {
      relations: {
        path: paths.relations,
        bytes: relationsText.length,
        sha256: sha256Bytes(relationsText),
        gzipBytes: relationsGz.length,
      },
      searchIndex: {
        path: paths.index,
        bytes: indexText.length,
        sha256: sha256Bytes(indexText),
        gzipBytes: indexGz.length,
      },
    },
  };
  writeFileSync(paths.meta, canonicalJson(runtimeMeta));
  return runtimeMeta;
}

function hydrateCompactRelations(compact) {
  return compact.relations.map((row) =>
    hydrateRelation(row, compact.constants, compact.acquisitionDate),
  );
}

function assertParity(hydrated, indexPayload) {
  const built = buildSearchIndex(hydrated);
  const fromFile = deserializeIndex(indexPayload, hydrated);

  for (const query of SAMPLE_QUERIES) {
    const limit = 50;
    const expected = searchExplorer(built, query, limit);
    const actual = searchExplorer(fromFile, query, limit);
    if (expected.length !== actual.length) {
      throw new Error(`parità ricerca fallita per query=${query}`);
    }
    for (let i = 0; i < expected.length; i += 1) {
      if (expected[i].id !== actual[i].id) {
        throw new Error(`parità ricerca fallita per query=${query}`);
      }
    }
  }
}

function main() {
  const paths = parseArgs(process.argv);
  const inputPath = resolve(paths.input);

  if (paths.check) {
    const snapshot = JSON.parse(readFileSync(inputPath, "utf8"));
    const compact = JSON.parse(readFileSync(resolve(paths.relations), "utf8"));
    const indexPayload = JSON.parse(readFileSync(resolve(paths.index), "utf8"));
    if (compact.relationCount !== indexPayload.relationCount) {
      throw new Error("relationCount non allineato tra relations e search-index");
    }
    assertParity(hydrateCompactRelations(compact), indexPayload);
    console.log(
      JSON.stringify({
        ok: true,
        relationCount: compact.relationCount,
        tokenCount: indexPayload.tokenCount,
      }),
    );
    return;
  }

  const snapshot = JSON.parse(readFileSync(inputPath, "utf8"));
  const compact = compactRelations(snapshot);
  const hydrated = hydrateCompactRelations(compact);
  const index = buildSearchIndex(hydrated);
  const indexPayload = serializeIndex(index);
  assertParity(hydrated, indexPayload);
  const meta = emitDerived(compact, indexPayload, paths);
  console.log(JSON.stringify({ relationCount: meta.relationCount, files: meta.files }, null, 2));
}

main();