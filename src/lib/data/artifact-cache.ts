import { lstatSync, type BigIntStats } from "node:fs";

/** Minimum age (ns) of file ctime before trusting a stat match without re-hashing (racy-stat guard). */
const RACY_STAT_WINDOW_NS = BigInt(1_000_000_000);
const NS_PER_MS = BigInt(1_000_000);

export type RegularFileIdentity = Readonly<{
  dev: bigint;
  ino: bigint;
  size: bigint;
  mtimeNs: bigint;
  ctimeNs: bigint;
  /** True when the file's ctime was already safely older than the racy-stat window at verification time. */
  nonRacy: boolean;
}>;

/** Build a RegularFileIdentity from an already-fetched BigIntStats without an extra syscall. */
export function regularFileIdentityFromStats(stat: BigIntStats): RegularFileIdentity {
  const nowNs = BigInt(Date.now()) * NS_PER_MS;
  return {
    dev: stat.dev,
    ino: stat.ino,
    size: stat.size,
    mtimeNs: stat.mtimeNs,
    ctimeNs: stat.ctimeNs,
    nonRacy: nowNs - stat.ctimeNs >= RACY_STAT_WINDOW_NS,
  };
}

/** Capture regular-file stat identity without following symlinks; throws on non-regular files. */
export function statRegularFileIdentitySync(path: string): RegularFileIdentity {
  const stat = lstatSync(path, { bigint: true });
  if (!stat.isFile()) throw new Error(`Artifact non regolare: ${path}`);
  return regularFileIdentityFromStats(stat);
}

/**
 * Return true only when `path` is still the exact same regular file (not a symlink)
 * with identical device, inode, size, mtimeNs, and ctimeNs, AND was originally verified
 * outside the racy-stat window so any in-place write must advance ctimeNs/mtimeNs.
 */
export function isRegularFileIdentityUnchanged(
  path: string,
  expected: RegularFileIdentity,
): boolean {
  if (!expected.nonRacy) return false;
  try {
    const stat = lstatSync(path, { bigint: true });
    return (
      stat.isFile() &&
      stat.dev === expected.dev &&
      stat.ino === expected.ino &&
      stat.size === expected.size &&
      stat.mtimeNs === expected.mtimeNs &&
      stat.ctimeNs === expected.ctimeNs
    );
  } catch {
    return false;
  }
}

/** Fingerprints invalidate validated snapshots after replacement, edits or removal. */
export function artifactFingerprint(paths: readonly string[]): string {
  const length = paths.length;
  if (length === 1) {
    const path = paths[0]!;
    const stat = lstatSync(path, { bigint: true });
    if (!stat.isFile()) throw new Error(`Artifact non regolare: ${path}`);
    return `${path.length}:${path}:${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
  }
  let out = "";
  for (let index = 0; index < length; index += 1) {
    const path = paths[index]!;
    const stat = lstatSync(path, { bigint: true });
    if (!stat.isFile()) throw new Error(`Artifact non regolare: ${path}`);
    if (index > 0) out += "|";
    out += `${path.length}:${path}:${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
  }
  return out;
}

type CacheNode<T> = {
  key: string;
  value: T;
  bytes: number;
  prev: CacheNode<T> | null;
  next: CacheNode<T> | null;
};

/** Weight is serialized size, not a promise about JavaScript heap allocation. */
export class ArtifactCache<T> {
  private entries = new Map<string, CacheNode<T>>();
  private head: CacheNode<T> | null = null;
  private tail: CacheNode<T> | null = null;
  private bytes = 0;

  private maxEntries: number;
  private maxBytes: number;

  constructor(maxEntries: number, maxBytes: number) {
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
  }

  private unlink(node: CacheNode<T>): void {
    const prev = node.prev;
    const next = node.next;
    if (prev) prev.next = next;
    else this.head = next;
    if (next) next.prev = prev;
    else this.tail = prev;
    node.prev = null;
    node.next = null;
  }

  private appendTail(node: CacheNode<T>): void {
    const tail = this.tail;
    node.prev = tail;
    node.next = null;
    if (tail) tail.next = node;
    else this.head = node;
    this.tail = node;
  }

  get(key: string): T | undefined {
    const node = this.entries.get(key);
    if (!node) return undefined;
    if (node !== this.tail) {
      this.unlink(node);
      this.appendTail(node);
    }
    return node.value;
  }

  clear(): void {
    this.entries.clear();
    this.head = null;
    this.tail = null;
    this.bytes = 0;
  }

  set(key: string, value: T, bytes: number): void {
    const previous = this.entries.get(key);
    if (previous) {
      this.bytes -= previous.bytes;
      this.unlink(previous);
      this.entries.delete(key);
    }
    if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > this.maxBytes) return;
    while (
      this.head !== null &&
      (this.entries.size >= this.maxEntries || this.bytes + bytes > this.maxBytes)
    ) {
      const oldest = this.head;
      this.bytes -= oldest.bytes;
      this.unlink(oldest);
      this.entries.delete(oldest.key);
    }
    const node: CacheNode<T> = { key, value, bytes, prev: null, next: null };
    this.appendTail(node);
    this.entries.set(key, node);
    this.bytes += bytes;
  }

  /**
   * Adjust the accounted byte weight of a currently cached entry after lazy
   * expansion or shrinkage, evicting oldest entries (or removing the entry if
   * it now exceeds maxBytes) so total retained bytes stay within maxBytes.
   */
  updateBytes(key: string, nextBytes: number): boolean {
    const node = this.entries.get(key);
    if (!node) return false;
    if (!Number.isSafeInteger(nextBytes) || nextBytes < 0 || nextBytes > this.maxBytes) {
      this.bytes -= node.bytes;
      this.unlink(node);
      this.entries.delete(key);
      return false;
    }
    this.bytes += nextBytes - node.bytes;
    node.bytes = nextBytes;
    while (this.head !== null && this.bytes > this.maxBytes) {
      const oldest = this.head;
      this.bytes -= oldest.bytes;
      this.unlink(oldest);
      this.entries.delete(oldest.key);
    }
    return this.entries.has(key);
  }
}
