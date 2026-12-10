import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { closeSync, fstatSync, readSync } from "node:fs";
import { openRegularFileSync } from "@/lib/safe-fs";

function readRegularFileBytes(filePath: string, maxBytes: number): Buffer {
  const fd = openRegularFileSync(filePath);
  try {
    const before = fstatSync(fd);
    if (!before.isFile() || before.size <= 0 || before.size > maxBytes) {
      throw new Error("Snapshot assente o troppo grande.");
    }
    const bytes = Buffer.allocUnsafe(before.size);
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!count) throw new Error("Snapshot incompleto.");
      offset += count;
    }
    const after = fstatSync(fd);
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ino !== after.ino) {
      throw new Error("Snapshot cambiato durante la lettura.");
    }
    return bytes;
  } finally {
    closeSync(fd);
  }
}

/** Read server snapshots without asking TypeScript to infer every JSON row. */
export function readJsonSnapshot(filePath: string, maxBytes: number, gzip?: { sha256: string; maxOutputLength: number }): unknown {
  const bytes = readRegularFileBytes(filePath, maxBytes);
  if (gzip && createHash("sha256").update(bytes).digest("hex") !== gzip.sha256) {
    throw new Error("Hash dello snapshot divergente.");
  }
  const json = gzip ? gunzipSync(bytes, { maxOutputLength: gzip.maxOutputLength }) : bytes;
  return JSON.parse(json.toString("utf8")) as unknown;
}

/** Read a JSON snapshot and return its exact on-disk byte length and SHA-256 digest. */
export function readJsonSnapshotWithDigest(
  filePath: string,
  maxBytes: number,
): Readonly<{ value: unknown; bytes: number; sha256: string }> {
  const bytes = readRegularFileBytes(filePath, maxBytes);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    value: JSON.parse(bytes.toString("utf8")) as unknown,
    bytes: bytes.byteLength,
    sha256,
  };
}

const validatedSnapshotCache = new Map<string, unknown>();

/**
 * Lazily read, parse, validate, and cache an immutable generated JSON snapshot
 * once per process so multiple server modules share the validated object
 * without duplicate disk reads or duplicate schema validation.
 */
export function readCachedJsonSnapshot<T>(
  cacheKey: string,
  filePath: string,
  maxBytes: number,
  parse: (raw: unknown) => T,
): T {
  const cached = validatedSnapshotCache.get(cacheKey);
  if (cached !== undefined) return cached as T;
  const parsed = parse(readJsonSnapshot(filePath, maxBytes));
  validatedSnapshotCache.set(cacheKey, parsed);
  return parsed;
}
