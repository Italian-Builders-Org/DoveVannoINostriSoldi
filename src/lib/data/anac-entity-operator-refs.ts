import "server-only";

import { createHash } from "node:crypto";
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";

import { ArtifactCache, artifactFingerprint } from "@/lib/data/artifact-cache";

// Crosswalk from entity-local operator refs (op-NNNNNN, numbered inside one
// entity profile) to national operator refs (op-NNNNNNNN, the operator pages).
// Built and verified by scripts/etl/anac_entity_operator_refs.py.
//
// The crosswalk is only valid for the exact profile artifact and national
// index it was built from: a regenerated profile renumbers its operators. The
// loader therefore checks both pinned hashes and returns no refs on any doubt.
// A missing link is acceptable; a link to another company is not.

const ARTIFACT = "src/data/generated/anac-entity-operator-refs";
const SHA256 = /^[a-f0-9]{64}$/;
const PREFIX = /^[a-f0-9]{2}$/;
const CODE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const LOCAL_REF = /^op-\d{6}$/;
const NATIONAL_REF = /^op-\d{8}$/;
const MAX_META_BYTES = 256 * 1024;
const MAX_SHARD_BYTES = 4 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
const EMPTY: ReadonlyMap<string, string> = new Map();

type ShardEntry = Readonly<{ id: string; path: string; bytes: number; sha256: string; entities: number }>;
type Meta = Readonly<{ shards: readonly ShardEntry[] }>;
type Shard = ReadonlyMap<string, ReadonlyMap<string, string>>;

const metaCache = new ArtifactCache<Meta>(2, 2 * MAX_META_BYTES);
const shardCache = new ArtifactCache<Shard>(16, 16 * 1024 * 1024);

function readBounded(path: string, maxBytes: number): Buffer {
  const fd = openSync(path, "r");
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > maxBytes) throw new Error("operator refs: file oltre il limite");
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!count) throw new Error("operator refs: file cambiato durante la lettura");
      offset += count;
    }
    return bytes;
  } finally {
    closeSync(fd);
  }
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateMeta(value: unknown, profilesSha: string, indexSha: string): Meta {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.dataset !== "anac-entity-operator-refs") {
    throw new Error("operator refs: meta inattesa");
  }
  const inputs = value.inputs;
  if (!isRecord(inputs) || inputs.profilesMetaSha256 !== profilesSha || inputs.operatorIndexMetaSha256 !== indexSha) {
    throw new Error("operator refs: crosswalk non allineato ai profili o all'indice nazionale");
  }
  const shards = value.shards;
  if (!Array.isArray(shards) || shards.length !== 256) throw new Error("operator refs: shard mancanti");
  shards.forEach((entry, index) => {
    const id = index.toString(16).padStart(2, "0");
    if (
      !isRecord(entry) || entry.id !== id || entry.path !== `${ARTIFACT}/entities/${id}.jsonl.gz`
      || typeof entry.sha256 !== "string" || !SHA256.test(entry.sha256)
      || !Number.isSafeInteger(entry.bytes) || !Number.isSafeInteger(entry.entities) || (entry.entities as number) < 0
    ) {
      throw new Error("operator refs: descrittore shard non valido");
    }
  });
  return { shards: shards as ShardEntry[] };
}

function parseShard(bytes: Buffer, entry: ShardEntry): Shard {
  if (bytes.byteLength !== entry.bytes || sha256(bytes) !== entry.sha256) throw new Error("operator refs: shard divergente");
  const content = gunzipSync(bytes, { maxOutputLength: MAX_UNCOMPRESSED_BYTES }).toString("utf8");
  const lines = content ? content.slice(0, -1).split("\n") : [];
  if ((content && !content.endsWith("\n")) || lines.length !== entry.entities) throw new Error("operator refs: righe shard divergenti");
  const entities = new Map<string, ReadonlyMap<string, string>>();
  for (const line of lines) {
    const record: unknown = JSON.parse(line);
    if (!isRecord(record) || Object.keys(record).sort().join(",") !== "codiceIpa,nationalRefs") throw new Error("operator refs: record non valido");
    const { codiceIpa, nationalRefs } = record;
    if (typeof codiceIpa !== "string" || !CODE.test(codiceIpa) || entities.has(codiceIpa)) throw new Error("operator refs: Codice IPA non valido");
    if (createHash("sha256").update(codiceIpa).digest("hex").slice(0, 2) !== entry.id) throw new Error("operator refs: shard errato");
    if (!isRecord(nationalRefs)) throw new Error("operator refs: mappa non valida");
    const refs = new Map<string, string>();
    const seen = new Set<string>();
    for (const [local, national] of Object.entries(nationalRefs)) {
      if (!LOCAL_REF.test(local) || typeof national !== "string" || !NATIONAL_REF.test(national) || seen.has(national)) {
        throw new Error("operator refs: ref non valido");
      }
      seen.add(national);
      refs.set(local, national);
    }
    if (!refs.size) throw new Error("operator refs: mappa vuota");
    entities.set(codiceIpa, refs);
  }
  return entities;
}

/**
 * National operator refs for one entity, keyed by the entity-local ref.
 * Returns an empty map when the entity has no crosswalk or the artifact is
 * missing, stale or invalid: callers then render names without links.
 */
export async function loadAnacEntityNationalRefs(
  codiceIpa: string,
  options: Readonly<{ rootDirectory?: string }> = {},
): Promise<ReadonlyMap<string, string>> {
  const code = codiceIpa.trim();
  if (!CODE.test(code)) return EMPTY;
  // Literal path segments let the bundler trace exactly these files; a
  // computed root (resolve(x) then join(root, constant)) traces the repository.
  const base = options.rootDirectory ?? process.cwd();
  const refsRoot = resolve(base, "src/data/generated/anac-entity-operator-refs");
  try {
    const metaPaths = [
      resolve(base, "src/data/generated/anac-entity-operator-refs/meta.json"),
      resolve(base, "src/data/generated/anac-entity-procurement-page/meta.json"),
      resolve(base, "src/data/generated/anac-operator-awards-index/meta.json"),
    ];
    const metaKey = artifactFingerprint(metaPaths);
    let meta = metaCache.get(metaKey);
    if (!meta) {
      const [refsMeta, profilesMeta, indexMeta] = metaPaths.map((path) => readBounded(path, path === metaPaths[0] ? MAX_META_BYTES : 4 * 1024 * 1024));
      meta = validateMeta(JSON.parse(refsMeta.toString("utf8")), sha256(profilesMeta), sha256(indexMeta));
      if (artifactFingerprint(metaPaths) !== metaKey) return EMPTY;
      metaCache.set(metaKey, meta, refsMeta.byteLength);
    }
    const prefix = createHash("sha256").update(code).digest("hex").slice(0, 2);
    if (!PREFIX.test(prefix)) return EMPTY;
    const entry = meta.shards[Number.parseInt(prefix, 16)];
    if (!entry.entities) return EMPTY;
    const shardPath = join(refsRoot, "entities", `${entry.id}.jsonl.gz`);
    const shardKey = `${artifactFingerprint([shardPath])}\u001f${entry.sha256}`;
    let shard = shardCache.get(shardKey);
    if (!shard) {
      const bytes = readBounded(shardPath, MAX_SHARD_BYTES);
      shard = parseShard(bytes, entry);
      shardCache.set(shardKey, shard, bytes.byteLength * 8);
    }
    return shard.get(code) ?? EMPTY;
  } catch {
    return EMPTY;
  }
}
