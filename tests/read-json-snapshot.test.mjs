import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const {
  readCachedJsonSnapshot,
  readJsonSnapshot,
  readJsonSnapshotWithDigest,
} = await import("../src/lib/data/read-json-snapshot.ts");

test("snapshot reads preserve values and reject missing, malformed, oversized and linked artifacts", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "dvns-json-snapshot-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "snapshot.json");
  const relativeFile = relative(process.cwd(), file);
  assert.throws(() => readJsonSnapshot(relativeFile, 100), { code: "ENOENT" });
  writeFileSync(file, '{"zero":0,"missing":null,"text":"città"}');
  assert.deepEqual(readJsonSnapshot(relativeFile, 100), { zero: 0, missing: null, text: "città" });
  assert.throws(() => readJsonSnapshot(relativeFile, 4), /troppo grande/);
  const link = join(directory, "link.json");
  symlinkSync(file, link);
  assert.throws(() => readJsonSnapshot(relative(process.cwd(), link), 100));
  writeFileSync(file, "{");
  assert.throws(() => readJsonSnapshot(relativeFile, 100), SyntaxError);
  writeFileSync(file, "");
  assert.throws(() => readJsonSnapshot(relativeFile, 100), /assente/);
});

test("readJsonSnapshotWithDigest returns exact byte count and SHA-256 and fails closed", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "dvns-json-digest-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "snapshot.json");
  const relativeFile = relative(process.cwd(), file);
  const raw = '{"ok":true,"label":"città"}';
  writeFileSync(file, raw);
  const expectedSha = createHash("sha256").update(Buffer.from(raw, "utf8")).digest("hex");
  const result = readJsonSnapshotWithDigest(relativeFile, 256);
  assert.deepEqual(result.value, { ok: true, label: "città" });
  assert.equal(result.bytes, Buffer.byteLength(raw, "utf8"));
  assert.equal(result.sha256, expectedSha);
  assert.throws(() => readJsonSnapshotWithDigest(relativeFile, 4), /troppo grande/);
});

test("readCachedJsonSnapshot memoizes validated values and never caches read or parse errors", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "dvns-json-cached-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "snapshot.json");
  const relativeFile = relative(process.cwd(), file);
  const key = `test-cached-snapshot:${relativeFile}`;

  let parseCalls = 0;
  const parse = (raw) => {
    parseCalls += 1;
    if (!raw || typeof raw !== "object" || raw.valid !== true) {
      throw new Error("Contratto non valido.");
    }
    return raw;
  };

  assert.throws(() => readCachedJsonSnapshot(key, relativeFile, 256, parse), { code: "ENOENT" });
  writeFileSync(file, '{"valid":false}');
  assert.throws(() => readCachedJsonSnapshot(key, relativeFile, 256, parse), /Contratto non valido/);
  assert.equal(parseCalls, 1);

  writeFileSync(file, '{"valid":true,"n":42}');
  const first = readCachedJsonSnapshot(key, relativeFile, 256, parse);
  const second = readCachedJsonSnapshot(key, relativeFile, 256, parse);
  assert.equal(first, second);
  assert.equal(first.n, 42);
  assert.equal(parseCalls, 2);

  // A different parser on the same cache key must run its own validation, never reuse the prior result.
  assert.throws(
    () =>
      readCachedJsonSnapshot(key, relativeFile, 256, () => {
        throw new Error("Secondo parser fallito.");
      }),
    /Secondo parser fallito/,
  );

  // Reusing the same parser and cache key with a different filePath must fail closed.
  assert.throws(
    () => readCachedJsonSnapshot(key, `${relativeFile}.other`, 256, parse),
    /Chiave cache snapshot incoerente/,
  );
});
