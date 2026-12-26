import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync, renameSync, rmSync, symlinkSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ArtifactCache,
  artifactFingerprint,
  isRegularFileIdentityUnchanged,
  statRegularFileIdentitySync,
} from "../src/lib/data/artifact-cache.ts";

test("cache bounds bytes and entries, refreshes recency and accounts for replacements", () => {
  const cache = new ArtifactCache(2, 10);
  cache.set("a", 1, 4); cache.set("b", 2, 4);
  assert.equal(cache.get("a"), 1);
  cache.set("c", 3, 4);
  assert.equal(cache.get("b"), undefined);
  cache.set("a", 4, 8);
  assert.equal(cache.get("c"), undefined);
  cache.set("a", 5, 11);
  assert.equal(cache.get("a"), undefined);
  cache.set("b", 6, 10);
  assert.equal(cache.get("b"), 6);
});

test("cache survives scans beyond capacity, head/middle/tail hits, and clear resets state", () => {
  const cache = new ArtifactCache(3, 30);
  cache.set("k1", 1, 10);
  cache.set("k2", 2, 10);
  cache.set("k3", 3, 10);
  // Promote middle and head entries, then scan past capacity.
  assert.equal(cache.get("k2"), 2);
  assert.equal(cache.get("k1"), 1);
  cache.set("k4", 4, 10);
  assert.equal(cache.get("k3"), undefined);
  assert.equal(cache.get("k1"), 1);
  assert.equal(cache.get("k2"), 2);
  assert.equal(cache.get("k4"), 4);

  for (let i = 5; i <= 12; i += 1) {
    cache.set(`k${i}`, i, 10);
  }
  assert.equal(cache.get("k9"), undefined);
  assert.equal(cache.get("k10"), 10);
  assert.equal(cache.get("k11"), 11);
  assert.equal(cache.get("k12"), 12);

  cache.clear();
  assert.equal(cache.get("k12"), undefined);
  cache.set("fresh", 99, 30);
  assert.equal(cache.get("fresh"), 99);
});

test("artifact identity detects equal-size edits, replacements, deletion and symlinks", () => {
  const root = mkdtempSync(join(tmpdir(), "dvns-artifact-cache-"));
  const file = join(root, "data");
  try {
    writeFileSync(file, "abc");
    const before = artifactFingerprint([file]);
    writeFileSync(file, "xyz");
    utimesSync(file, 1, 1);
    assert.notEqual(artifactFingerprint([file]), before);
    const edited = artifactFingerprint([file]);
    writeFileSync(join(root, "new"), "xyz");
    renameSync(join(root, "new"), file);
    assert.notEqual(artifactFingerprint([file]), edited);
    rmSync(file);
    assert.throws(() => artifactFingerprint([file]));
    symlinkSync(join(root, "new"), file);
    assert.throws(() => artifactFingerprint([file]), /non regolare/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("regular-file identity guard stays conservative inside racy window and detects drift", (t) => {
  const root = mkdtempSync(join(tmpdir(), "dvns-identity-guard-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fresh = join(root, "fresh.json");
  writeFileSync(fresh, '{"v":1}');
  const freshId = statRegularFileIdentitySync(fresh);
  assert.equal(freshId.nonRacy, false);
  assert.equal(isRegularFileIdentityUnchanged(fresh, freshId), false);

  const stablePath = join(process.cwd(), "package.json");
  const stableId = statRegularFileIdentitySync(stablePath);
  assert.equal(stableId.nonRacy, true);
  assert.equal(isRegularFileIdentityUnchanged(stablePath, stableId), true);
  assert.equal(
    isRegularFileIdentityUnchanged(stablePath, { ...stableId, size: stableId.size + BigInt(1) }),
    false,
  );
  assert.equal(
    isRegularFileIdentityUnchanged(stablePath, { ...stableId, ino: stableId.ino + BigInt(1) }),
    false,
  );

  const link = join(root, "pkg-link.json");
  symlinkSync(stablePath, link);
  assert.throws(() => statRegularFileIdentitySync(link), /non regolare/);
  assert.equal(isRegularFileIdentityUnchanged(link, stableId), false);
});

test("cache updateBytes re-accounts lazy growth, evicts oldest, and drops oversize entries", () => {
  const cache = new ArtifactCache(4, 100);
  cache.set("a", 1, 30);
  cache.set("b", 2, 30);
  cache.set("c", 3, 30);
  // Grow c from 30 -> 60 (total 120 > 100): evicts oldest ("a") so remaining total is 90.
  assert.equal(cache.updateBytes("c", 60), true);
  assert.equal(cache.get("a"), undefined);
  assert.equal(cache.get("b"), 2);
  assert.equal(cache.get("c"), 3);
  // Shrink c back to 20 so another 50-byte entry fits without evicting b or c.
  assert.equal(cache.updateBytes("c", 20), true);
  cache.set("d", 4, 50);
  assert.equal(cache.get("b"), 2);
  assert.equal(cache.get("c"), 3);
  assert.equal(cache.get("d"), 4);
  // Updating beyond maxBytes evicts the entry itself and returns false.
  assert.equal(cache.updateBytes("d", 101), false);
  assert.equal(cache.get("d"), undefined);
  assert.equal(cache.updateBytes("missing", 10), false);
});
