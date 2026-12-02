// The Comune and entity pages number operators inside one entity (op-000001),
// the operator pages use the national ref (op-00000001). The crosswalk turns
// one into the other. It is valid only for the exact profile artifact it was
// built from: if the profiles are regenerated, local refs shift and a stale
// crosswalk would link a company name to the page of another company. Every
// doubt therefore yields no link, never a guessed one.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { gzipSync } from "node:zlib";

import "./helpers/register-ts-alias.mjs";

const { loadAnacEntityNationalRefs } = await import("../src/lib/data/anac-entity-operator-refs.ts");

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const bucket = (code) => sha(code).slice(0, 2);

function fixture({ records = [{ codiceIpa: "c_e897", nationalRefs: { "op-000001": "op-00012345", "op-000002": "op-00000007" } }], mutateMeta, mutateShard } = {}) {
  const root = mkdtempSync(join(tmpdir(), "dvns-operator-refs-"));
  const generated = join(root, "src/data/generated");
  const profiles = join(generated, "anac-entity-procurement-page");
  const index = join(generated, "anac-operator-awards-index");
  const refs = join(generated, "anac-entity-operator-refs");
  for (const dir of [profiles, index, join(refs, "entities")]) mkdirSync(dir, { recursive: true });
  const profilesMeta = Buffer.from('{"dataset":"anac-entity-procurement-page"}\n');
  const indexMeta = Buffer.from('{"dataset":"anac-operator-awards-index"}\n');
  writeFileSync(join(profiles, "meta.json"), profilesMeta);
  writeFileSync(join(index, "meta.json"), indexMeta);
  const shards = [];
  for (let value = 0; value < 256; value += 1) {
    const id = value.toString(16).padStart(2, "0");
    const rows = records.filter((record) => bucket(record.codiceIpa) === id);
    let bytes = gzipSync(Buffer.from(rows.map((row) => `${JSON.stringify(row)}\n`).join("")));
    const entry = { id, path: `src/data/generated/anac-entity-operator-refs/entities/${id}.jsonl.gz`, bytes: bytes.length, sha256: sha(bytes), entities: rows.length };
    if (mutateShard && rows.length) bytes = mutateShard(bytes);
    writeFileSync(join(refs, "entities", `${id}.jsonl.gz`), bytes);
    shards.push(entry);
  }
  const meta = {
    schemaVersion: 1,
    dataset: "anac-entity-operator-refs",
    inputs: { profilesMetaSha256: sha(profilesMeta), operatorIndexMetaSha256: sha(indexMeta) },
    shards,
  };
  mutateMeta?.(meta);
  writeFileSync(join(refs, "meta.json"), JSON.stringify(meta));
  return root;
}

async function withFixture(options, run) {
  const root = fixture(options);
  try {
    await run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("maps the local refs of an entity to national refs", async () => {
  await withFixture({}, async (root) => {
    const refs = await loadAnacEntityNationalRefs("c_e897", { rootDirectory: root });
    assert.equal(refs.get("op-000001"), "op-00012345");
    assert.equal(refs.get("op-000002"), "op-00000007");
    assert.equal(refs.size, 2);
  });
});

test("an entity without operators in the crosswalk gets no links", async () => {
  await withFixture({}, async (root) => {
    assert.equal((await loadAnacEntityNationalRefs("c_h501", { rootDirectory: root })).size, 0);
  });
});

test("a crosswalk built from other profiles gives no links", async () => {
  await withFixture({ mutateMeta: (meta) => { meta.inputs.profilesMetaSha256 = "0".repeat(64); } }, async (root) => {
    assert.equal((await loadAnacEntityNationalRefs("c_e897", { rootDirectory: root })).size, 0);
  });
});

test("a crosswalk built from another national index gives no links", async () => {
  await withFixture({ mutateMeta: (meta) => { meta.inputs.operatorIndexMetaSha256 = "0".repeat(64); } }, async (root) => {
    assert.equal((await loadAnacEntityNationalRefs("c_e897", { rootDirectory: root })).size, 0);
  });
});

test("a shard that differs from its pinned hash gives no links", async () => {
  await withFixture({ mutateShard: (bytes) => Buffer.concat([bytes, Buffer.from([0])]) }, async (root) => {
    assert.equal((await loadAnacEntityNationalRefs("c_e897", { rootDirectory: root })).size, 0);
  });
});

test("malformed refs give no links", async () => {
  for (const nationalRefs of [
    { "op-000001": "op-000001" },
    { "op-00000001": "op-00000001" },
    { "op-000001": "op-00000001", "op-000002": "op-00000001" },
    {},
  ]) {
    await withFixture({ records: [{ codiceIpa: "c_e897", nationalRefs }] }, async (root) => {
      assert.equal((await loadAnacEntityNationalRefs("c_e897", { rootDirectory: root })).size, 0, JSON.stringify(nationalRefs));
    });
  }
});

test("a missing artifact gives no links", async () => {
  const root = mkdtempSync(join(tmpdir(), "dvns-operator-refs-missing-"));
  try {
    assert.equal((await loadAnacEntityNationalRefs("c_e897", { rootDirectory: root })).size, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
