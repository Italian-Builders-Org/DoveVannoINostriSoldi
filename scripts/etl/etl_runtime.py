"""Pure-Python 3.12 stdlib acceleration helpers for DVNS ETL and CI checks.

Every helper preserves exact fail-closed validation and byte-for-byte
deterministic output. Parallel fork pools are used only on POSIX when the
process is single-threaded and the workload exceeds a minimum threshold, so
small unit-test fixtures and mocked tests execute inline with zero overhead.
"""

from __future__ import annotations

import gc
import gzip
import hashlib
import json
import multiprocessing as mp
import os
import sys
import threading
import zlib
from collections.abc import Callable, Iterable, Sequence
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, TypeVar

T = TypeVar("T")
R = TypeVar("R")

_ZLIB_NG_ERROR = (
    f"interprete con zlib-ng ({zlib.ZLIB_RUNTIME_VERSION}): i gzip canonici non sono "
    "riproducibili; usa un Python con zlib classica (per esempio 3.12 o 3.13)"
)
_IS_ZLIB_NG = "zlib-ng" in zlib.ZLIB_RUNTIME_VERSION


def default_workers(cap: int = 16) -> int:
    raw = os.environ.get("DVNS_ETL_WORKERS")
    if raw:
        try:
            value = int(raw)
            if value >= 1:
                return min(value, cap)
        except ValueError:
            pass
    return max(1, min(os.cpu_count() or 1, cap))


def can_fork() -> bool:
    return (
        hasattr(os, "fork")
        and sys.platform != "darwin"
        and threading.active_count() == 1
        and default_workers() > 1
    )


def fork_pool(workers: int | None = None):
    """Return a multiprocessing Pool using the POSIX fork context."""
    count = default_workers() if workers is None else max(1, workers)
    return mp.get_context("fork").Pool(processes=count)


def fork_map(
    fn: Callable[[T], R],
    items: Sequence[T],
    *,
    workers: int | None = None,
    chunksize: int | None = None,
    min_items: int = 4,
) -> list[R]:
    """Map fn over items using a fork Pool when profitable and safe."""
    count = len(items)
    if count == 0:
        return []
    max_workers = default_workers() if workers is None else max(1, workers)
    if count < min_items or max_workers <= 1 or not can_fork():
        return [fn(item) for item in items]
    pool_size = min(max_workers, count)
    if chunksize is None:
        chunksize = max(1, (count + pool_size * 4 - 1) // (pool_size * 4))
    with mp.get_context("fork").Pool(processes=pool_size) as pool:
        return pool.map(fn, items, chunksize=chunksize)


def thread_map(
    fn: Callable[[T], R],
    items: Sequence[T],
    *,
    workers: int | None = None,
    min_items: int = 2,
) -> list[R]:
    """Map GIL-releasing work (zlib, hashlib, file I/O) over threads."""
    count = len(items)
    if count == 0:
        return []
    max_workers = default_workers() if workers is None else max(1, workers)
    if count < min_items or max_workers <= 1:
        return [fn(item) for item in items]
    with ThreadPoolExecutor(max_workers=min(max_workers, count)) as executor:
        return list(executor.map(fn, items))


def sha256_path(path: Path) -> str:
    """Fast C-buffered SHA-256 digest of a file."""
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def decompress_gzip(data: bytes) -> bytes:
    """Decompress gzip bytes identically to gzip.decompress, via fast zlib path."""
    if not data:
        return b""
    try:
        decompressor = zlib.decompressobj(31)
        out = decompressor.decompress(data) + decompressor.flush()
        if decompressor.eof and not decompressor.unused_data:
            return out
    except zlib.error:
        pass
    # Multi-member gzip streams, truncated streams, or trailing garbage:
    # delegate to stdlib gzip.decompress so exact exceptions / multi-member semantics match.
    return gzip.decompress(data)


def decompress_gzip_limited(data: bytes, max_raw_bytes: int) -> bytes:
    """Decompress gzip bytes with a hard ceiling of max_raw_bytes + 1 bytes."""
    if not data:
        return b""
    limit = max_raw_bytes + 1
    try:
        decompressor = zlib.decompressobj(31)
        out = decompressor.decompress(data, limit)
        if not decompressor.unconsumed_tail and decompressor.eof and not decompressor.unused_data:
            flushed = decompressor.flush()
            if flushed:
                out += flushed
            return out
        if len(out) >= limit:
            return out[:limit]
    except zlib.error:
        pass
    import io
    with gzip.GzipFile(fileobj=io.BytesIO(data), mode="rb") as stream:
        return stream.read(limit)


def fast_gzip_compress(
    payload: bytes,
    *,
    compresslevel: int = 9,
    canonical_os: bool = False,
    error_cls: type[Exception] = ValueError,
) -> bytes:
    """Compress payload into a deterministic mtime=0 gzip member.

    Byte-for-byte identical to:
      - canonical_os=False: gzip.compress(payload, compresslevel=compresslevel, mtime=0)
      - canonical_os=True:  integrated_curated_datasets.canonical_gzip(payload)
    """
    if canonical_os and "zlib-ng" in zlib.ZLIB_RUNTIME_VERSION:
        raise error_cls(
            f"interprete con zlib-ng ({zlib.ZLIB_RUNTIME_VERSION}): i gzip canonici non sono "
            "riproducibili; usa un Python con zlib classica (per esempio 3.12 o 3.13)"
        )
    co = zlib.compressobj(compresslevel, zlib.DEFLATED, 31)
    compressed = co.compress(payload) + co.flush()
    if canonical_os:
        if len(compressed) < 10:
            raise error_cls("gzip canonico incompleto")
        buf = bytearray(compressed)
        buf[9] = 255
        return bytes(buf)
    return compressed


def parse_jsonl_bytes(raw: bytes) -> list[Any]:
    """Parse UTF-8 JSONL bytes with exact fail-closed fallback.

    For files with many short lines (average < 4 KiB/line), wrapping the
    LF-separated lines into a single JSON array parses in one C json.loads call.
    For files with large lines (>= 4 KiB/line), per-line json.loads avoids
    multi-megabyte intermediate buffer copies and stays L2/L3 cache hot.
    In all cases, malformed inputs fall back to line-by-line json.loads so
    identical JSONDecodeError/UnicodeDecodeError semantics are preserved.
    """
    if not raw:
        return []
    loads = json.loads
    # Array fast path wins for many short lines within L2/L3 cache; large buffers win with splitlines().
    if len(raw) <= 1_500_000 and raw.endswith(b"\n") and b"\r" not in raw:
        line_count = raw.count(b"\n")
        if line_count >= 16 and len(raw) < line_count * 1024:
            body = raw[:-1]
            try:
                parsed = loads(b"[" + body.replace(b"\n", b",") + b"]")
                if len(parsed) == line_count:
                    return parsed
            except (json.JSONDecodeError, UnicodeDecodeError):
                pass
    return [loads(line) for line in raw.splitlines()]


def split_evenly(items: Sequence[T], buckets: int) -> list[list[T]]:
    """Split a sequence into up to `buckets` contiguous non-empty chunks."""
    n = len(items)
    if n == 0 or buckets <= 1:
        return [list(items)] if n else []
    k = min(buckets, n)
    base, rem = divmod(n, k)
    out: list[list[T]] = []
    pos = 0
    for i in range(k):
        size = base + (1 if i < rem else 0)
        out.append(list(items[pos : pos + size]))
        pos += size
    return out


def disable_gc_in_worker() -> None:
    """Disable cyclic GC inside short-lived forked worker processes."""
    gc.disable()


def tune_temp_sqlite(
    connection: Any,
    *,
    cache_kib: int = 131_072,
    mmap_bytes: int = 268_435_456,
    temp_store_memory: bool = True,
    journal_mode: str = "OFF",
) -> None:
    """Apply aggressive safe PRAGMAs for disposable staging SQLite databases."""
    connection.execute(f"PRAGMA journal_mode={journal_mode}")
    connection.execute("PRAGMA synchronous=OFF")
    connection.execute(f"PRAGMA temp_store={'MEMORY' if temp_store_memory else 'FILE'}")
    connection.execute(f"PRAGMA cache_size=-{cache_kib}")
    if mmap_bytes > 0:
        connection.execute(f"PRAGMA mmap_size={mmap_bytes}")
