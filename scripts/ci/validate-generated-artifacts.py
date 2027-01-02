#!/usr/bin/env python3
"""Validate the generated-artifact registry and run offline artifact checks.

Usage:
    python scripts/ci/validate-generated-artifacts.py            # validate registry only
    python scripts/ci/validate-generated-artifacts.py --run-checks  # validate + run offline checks

The validator:
  1. Validates the registry schema and structural integrity.
  2. Checks that all referenced files, tests, and workflows exist.
  3. Detects unregistered generated-data files.
  4. With --run-checks: executes unique standalone offline --check commands.
  5. With --run-checks: verifies worktree cleanliness (checks must not modify committed files).

It does NOT re-run the full ETL unittest suite.  Artifacts whose offline
guarantee is provided by the ETL suite are recorded as "covered-by-etl-suite"
and skipped.

Exit code is 0 on success, 1 on any validation failure.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent.parent
REGISTRY_PATH = ROOT / "scripts" / "ci" / "generated-artifacts.json"

VALID_MODES = frozenset(
    {"online-refresh", "source-lock", "integrated-release", "curated-committed"}
)
VALID_COVERAGE = frozenset({"standalone", "etl-suite", "node-tests"})
# Extensions considered "generated data" for unregistered-file detection.
GENERATED_EXTENSIONS = frozenset({".json", ".jsonl", ".jsonl.gz", ".ts"})
PUBLICATION_IDS = frozenset(
    {
        "company-atlas",
        "consulenti-pubblici",
        "education-atlas",
        "government-scorecard",
        "mef-participations",
        "openbdap-budget-law",
        "opencivitas-2022",
        "opencoesione",
        "public-debt",
        "siope-municipal",
        "siope-nonmunicipal",
    }
)
# These source artifacts publish the same generated inventory as a companion to
# their own snapshot. Keep the exception explicit so an unrelated artifact
# cannot claim ownership of a shared generated file by accident.
SHARED_FILE_OWNERS = {
    "docs/SOURCE_SNAPSHOT_INVENTORY.md": frozenset(
        {"education-atlas", "openbdap-budget-law"}
    )
}
PUBLICATION_BRANCH_RE = re.compile(r"^automation/data/[a-z0-9]+(?:-[a-z0-9]+)*$")


class ValidationError(Exception):
    pass


def load_registry() -> dict:
    if not REGISTRY_PATH.exists():
        raise ValidationError(f"Registry not found: {REGISTRY_PATH}")
    try:
        return json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ValidationError(f"Registry is not valid JSON: {exc}")


def validate_schema(registry: dict) -> list[str]:
    """Validate the registry schema. Returns a list of error strings."""
    errors = []

    if not isinstance(registry, dict):
        return ["Registry root must be a JSON object."]
    if registry.get("schemaVersion") != 1:
        errors.append(f"Unsupported schemaVersion: {registry.get('schemaVersion')!r} (expected 1)")

    artifacts = registry.get("artifacts")
    if not isinstance(artifacts, list):
        errors.append("'artifacts' must be a list.")
        return errors

    seen_ids: set[str] = set()
    seen_files: dict[str, str] = {}
    seen_publication_branches: dict[str, str] = {}
    publication_ids: set[str] = set()
    standalone_commands: set[str] = set()

    for i, art in enumerate(artifacts):
        prefix = f"artifact[{i}]"

        if not isinstance(art, dict):
            errors.append(f"{prefix}: must be an object.")
            continue

        # Required fields
        art_id = art.get("id")
        if not art_id or not isinstance(art_id, str):
            errors.append(f"{prefix}: missing or invalid 'id'.")
            art_id = f"<index-{i}>"
        elif art_id in seen_ids:
            errors.append(f"{prefix}: duplicate artifact id '{art_id}'.")
        else:
            seen_ids.add(art_id)

        if not art.get("owner"):
            errors.append(f"{art_id}: missing 'owner'.")

        files = art.get("files")
        if not isinstance(files, list) or not files:
            errors.append(f"{art_id}: 'files' must be a non-empty list.")
            files = []
        else:
            for f in files:
                if not isinstance(f, str):
                    errors.append(f"{art_id}: file entry must be a string, got {type(f).__name__}.")
                    continue
                if f in seen_files and seen_files[f] != art_id:
                    shared_owners = SHARED_FILE_OWNERS.get(f)
                    if not shared_owners or not {
                        seen_files[f], art_id
                    } <= shared_owners:
                        errors.append(
                            f"{art_id}: file '{f}' is also owned by '{seen_files[f]}' "
                            f"(duplicate file mapping)."
                        )
                else:
                    seen_files[f] = art_id

        mode = art.get("verificationMode")
        if mode not in VALID_MODES:
            errors.append(
                f"{art_id}: invalid verificationMode '{mode}'. "
                f"Expected one of: {', '.join(sorted(VALID_MODES))}."
            )

        offline = art.get("offlineCheck")
        if not isinstance(offline, dict):
            errors.append(f"{art_id}: 'offlineCheck' must be an object.")
        else:
            covered = offline.get("coveredBy")
            if covered not in VALID_COVERAGE:
                errors.append(
                    f"{art_id}: invalid offlineCheck.coveredBy '{covered}'. "
                    f"Expected one of: {', '.join(sorted(VALID_COVERAGE))}."
                )
            cmd = offline.get("command")
            if covered == "standalone":
                if not cmd or not isinstance(cmd, str):
                    errors.append(
                        f"{art_id}: standalone offlineCheck requires a non-null 'command'."
                    )
                else:
                    standalone_commands.add(cmd)

        # Optional: reconciliationTests
        tests = art.get("reconciliationTests", [])
        if not isinstance(tests, list):
            errors.append(f"{art_id}: 'reconciliationTests' must be a list.")
            tests = []

        # Optional: nodeTests
        node_tests = art.get("nodeTests", [])
        if not isinstance(node_tests, list):
            errors.append(f"{art_id}: 'nodeTests' must be a list.")
            node_tests = []

        # --- Cross-field invariants: coveredBy must have executable evidence ---
        if covered == "etl-suite" and len(tests) == 0:
            errors.append(
                f"{art_id}: coveredBy='etl-suite' requires at least one "
                f"'reconciliationTests' entry."
            )
        if covered == "node-tests" and len(node_tests) == 0:
            errors.append(
                f"{art_id}: coveredBy='node-tests' requires at least one "
                f"'nodeTests' entry."
            )

        # Optional: refreshWorkflow
        wf = art.get("refreshWorkflow")
        if wf is not None and not isinstance(wf, str):
            errors.append(f"{art_id}: 'refreshWorkflow' must be a string or null.")

        publication = art.get("publication")
        if publication is not None:
            publication_ids.add(art_id)
            if not isinstance(publication, dict):
                errors.append(f"{art_id}: 'publication' must be an object.")
                publication = {}

            branch = publication.get("branch")
            if not isinstance(branch, str) or not PUBLICATION_BRANCH_RE.fullmatch(branch):
                errors.append(f"{art_id}: publication.branch must match automation/data/<source>.")
            elif branch in seen_publication_branches:
                errors.append(
                    f"{art_id}: publication.branch '{branch}' is already owned by "
                    f"'{seen_publication_branches[branch]}'."
                )
            else:
                seen_publication_branches[branch] = art_id

            for field in ("commitTitle", "prTitle", "upstreamUrl"):
                value = publication.get(field)
                if not isinstance(value, str) or not value.strip():
                    errors.append(f"{art_id}: publication.{field} must be non-empty.")

            upstream = publication.get("upstreamUrl")
            if isinstance(upstream, str) and upstream.strip():
                parsed = urlparse(upstream)
                if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password:
                    errors.append(
                        f"{art_id}: publication.upstreamUrl must be an HTTPS URL without credentials."
                    )
            upstreams = publication.get("upstreamUrls")
            if upstreams is not None:
                if not isinstance(upstreams, list) or not upstreams or any(not isinstance(value, str) or not value.strip() for value in upstreams):
                    errors.append(f"{art_id}: publication.upstreamUrls must be a non-empty string array.")
                else:
                    if upstream not in upstreams or len(set(upstreams)) != len(upstreams):
                        errors.append(f"{art_id}: publication.upstreamUrls must be unique and include upstreamUrl.")
                    for value in upstreams:
                        parsed = urlparse(value)
                        if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password:
                            errors.append(f"{art_id}: publication.upstreamUrls contains an invalid HTTPS URL.")

            offline_spec = art.get("offlineCheck", {})
            generator_spec = art.get("generator", {})
            eligible = (
                art_id in PUBLICATION_IDS
                and mode == "online-refresh"
                and isinstance(generator_spec, dict)
                and generator_spec.get("requiresNetworkInput") is True
                and isinstance(offline_spec, dict)
                and offline_spec.get("coveredBy") == "standalone"
                and isinstance(offline_spec.get("command"), str)
                and bool(wf)
            )
            if not eligible:
                errors.append(
                    f"{art_id}: publication is allowed only for eligible source-only refresh artifacts."
                )
        elif art_id in PUBLICATION_IDS:
            errors.append(f"{art_id}: publication metadata is required for the source publishers.")

        # sourceSpec required for source-lock mode
        spec = art.get("sourceSpec")
        if spec is not None and not isinstance(spec, str):
            errors.append(f"{art_id}: 'sourceSpec' must be a string or null.")
        if mode == "source-lock" and (not spec or not isinstance(spec, str)):
            errors.append(
                f"{art_id}: verificationMode='source-lock' requires a non-empty 'sourceSpec'."
            )
        specs = art.get("sourceSpecs")
        if specs is not None:
            if not isinstance(specs, list) or not specs or any(not isinstance(value, str) or not value for value in specs):
                errors.append(f"{art_id}: 'sourceSpecs' must be a non-empty string array.")
            elif len(set(specs)) != len(specs) or (spec and spec not in specs):
                errors.append(f"{art_id}: 'sourceSpecs' must be unique and include sourceSpec.")

        # trustModel must be a non-empty string
        trust = art.get("trustModel")
        if not trust or not isinstance(trust, str):
            errors.append(f"{art_id}: 'trustModel' must be a non-empty string.")

        # generator
        gen = art.get("generator")
        if not isinstance(gen, dict):
            errors.append(f"{art_id}: 'generator' must be an object.")
        else:
            net_input = gen.get("requiresNetworkInput")
            if not isinstance(net_input, bool):
                errors.append(
                    f"{art_id}: 'generator.requiresNetworkInput' must be a boolean."
                )

    missing_publications = PUBLICATION_IDS - publication_ids
    if missing_publications:
        errors.append(
            "Missing publication metadata for: " + ", ".join(sorted(missing_publications))
        )
    unexpected_publications = publication_ids - PUBLICATION_IDS
    if unexpected_publications:
        errors.append(
            "Publication metadata is not permitted for: "
            + ", ".join(sorted(unexpected_publications))
        )

    # Validate exclusions
    for i, exc in enumerate(registry.get("exclusions", [])):
        if not isinstance(exc, dict):
            errors.append(f"exclusion[{i}]: must be an object.")
            continue
        exc_path = exc.get("path")
        if not exc_path or not isinstance(exc_path, str):
            errors.append(f"exclusion[{i}]: 'path' must be a non-empty string.")
        exc_reason = exc.get("reason")
        if not exc_reason or not isinstance(exc_reason, str):
            errors.append(f"exclusion[{i}]: 'reason' must be a non-empty string.")

    return errors


def validate_references(registry: dict) -> list[str]:
    """Check that referenced files, tests, and workflows exist."""
    errors = []
    root_str = str(ROOT)
    # Cache stat checks across repeated references (shared workflows, specs, tests).
    status_cache: dict[str, int] = {}  # 0=missing, 1=file, 2=nonempty-dir, 3=empty-dir

    def path_status(rel: str) -> int:
        cached = status_cache.get(rel)
        if cached is not None:
            return cached
        full = os.path.join(root_str, rel)
        try:
            st = os.stat(full)
        except OSError:
            status_cache[rel] = 0
            return 0
        if stat.S_ISDIR(st.st_mode):
            try:
                with os.scandir(full) as it:
                    val = 2 if next(it, None) is not None else 3
            except OSError:
                val = 3
        else:
            val = 1
        status_cache[rel] = val
        return val

    for art in registry.get("artifacts", []):
        art_id = art.get("id", "<unknown>")

        for f in art.get("files", []):
            if not isinstance(f, str):
                continue
            st = path_status(f)
            if st == 0:
                errors.append(f"{art_id}: file not found: {f}")
            elif st == 3:
                errors.append(f"{art_id}: directory is empty: {f}")

        for t in art.get("reconciliationTests", []):
            if not isinstance(t, str):
                continue
            if path_status(t) == 0:
                errors.append(f"{art_id}: reconciliation test not found: {t}")

        for t in art.get("nodeTests", []):
            if not isinstance(t, str):
                continue
            if path_status(t) == 0:
                errors.append(f"{art_id}: node test not found: {t}")

        wf = art.get("refreshWorkflow")
        if wf and path_status(wf) == 0:
            errors.append(f"{art_id}: refresh workflow not found: {wf}")

        spec = art.get("sourceSpec")
        specs = art.get("sourceSpecs") or ([spec] if spec else [])
        for source_spec in specs:
            if path_status(source_spec) == 0:
                errors.append(f"{art_id}: source spec not found: {source_spec}")

    return errors


def collect_registered_files(registry: dict) -> set[str]:
    """Return the set of all registered file paths + exclusions."""
    registered = set()
    for art in registry.get("artifacts", []):
        for f in art.get("files", []):
            if isinstance(f, str):
                registered.add(f)
    for exc in registry.get("exclusions", []):
        if isinstance(exc, dict) and isinstance(exc.get("path"), str):
            registered.add(exc["path"])
    return registered


def detect_unregistered_files(registry: dict) -> list[str]:
    """Detect generated-data files not accounted for by the registry."""
    errors = []
    registered = collect_registered_files(registry)
    root_str = str(ROOT)
    # Precompute registered directories once instead of re-statting per file.
    registered_dirs = {
        r.rstrip("/")
        for r in registered
        if os.path.isdir(os.path.join(root_str, r))
    }
    roots = registry.get("generatedDataRoots", [])
    gen_exts = GENERATED_EXTENSIONS

    def _is_under_registered_dir(rel_dir: str) -> bool:
        if rel_dir in registered_dirs:
            return True
        for r in registered_dirs:
            if rel_dir.startswith(r + "/"):
                return True
        return False

    def _scan(abs_dir: str, rel_prefix: str) -> None:
        with os.scandir(abs_dir) as entries:
            for entry in entries:
                name = entry.name
                if entry.is_dir(follow_symlinks=False):
                    if name.startswith("."):
                        continue
                    rel_dir = f"{rel_prefix}{name}"
                    if rel_dir in registered_dirs:
                        # Every file inside a registered directory is covered.
                        continue
                    _scan(entry.path, rel_dir + "/")
                    continue
                rel = f"{rel_prefix}{name}"
                if rel in registered:
                    continue
                if name.endswith(".jsonl.gz"):
                    ext = ".jsonl.gz"
                else:
                    dot = name.rfind(".")
                    ext = name[dot:].lower() if dot > 0 else ""
                if ext in gen_exts:
                    errors.append(
                        f"Unregistered generated file: {rel} "
                        f"(add it to the registry or list it in 'exclusions' with a reason)"
                    )

    for root_rel in roots:
        clean_rel = root_rel.strip("/")
        abs_root = os.path.join(root_str, clean_rel)
        if not os.path.isdir(abs_root):
            continue
        if _is_under_registered_dir(clean_rel):
            continue
        prefix = f"{clean_rel}/" if clean_rel else ""
        _scan(abs_root, prefix)

    return errors


def git_porcelain() -> str:
    """Return `git status --porcelain` output (for diagnostics only)."""
    result = subprocess.run(
        ["git", "status", "--porcelain"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    return result.stdout


def worktree_fingerprint() -> str:
    """Return a content-based fingerprint of the working tree.

    Captures tracked-file modifications (via ``git diff HEAD --binary``) and
    untracked-file contents (via SHA-256 hashing), so that any actual content
    change is detected regardless of staging state.

    Unlike ``git status --porcelain`` line comparison, this fingerprint:

    * Is invariant to staging-state transitions (e.g. `` M`` → ``MM``) that
      don't change file content.
    * Catches further modifications to files that were already dirty before
      the check (the status line stays the same, but the diff content changes).
    """
    parts: list[str] = []

    # Tracked file changes (staged + unstaged) as a binary patch.
    # --no-ext-diff ensures deterministic output regardless of diff drivers.
    diff_result = subprocess.run(
        ["git", "diff", "HEAD", "--binary", "--no-ext-diff", "--no-color"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    parts.append(diff_result.stdout)

    # Untracked files — not covered by ``git diff HEAD``.
    # List them and hash their contents so new or modified untracked
    # files are detected.
    ls_result = subprocess.run(
        ["git", "ls-files", "--others", "--exclude-standard"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    untracked = sorted(
        line for line in ls_result.stdout.strip().split("\n") if line
    )

    def _hash_untracked(filepath: str) -> str | None:
        full_path = ROOT / filepath
        if not full_path.is_file():
            return None
        with open(full_path, "rb") as fh:
            digest = hashlib.file_digest(fh, "sha256").hexdigest()
        return f"{filepath}\0{digest}"

    if len(untracked) >= 4:
        workers = min(os.cpu_count() or 1, 16, len(untracked))
        with ThreadPoolExecutor(max_workers=workers) as executor:
            for item in executor.map(_hash_untracked, untracked):
                if item is not None:
                    parts.append(item)
    else:
        for filepath in untracked:
            item = _hash_untracked(filepath)
            if item is not None:
                parts.append(item)

    return "\n".join(parts)


def check_snapshot_inventory(registry: dict) -> str | None:
    """Verify docs/SOURCE_SNAPSHOT_INVENTORY.md matches source-snapshot-inventory.py.

    Executes the inventory module in-process (avoiding a child Python interpreter)
    and accelerates large-file head reads and parallel per-artifact evaluation
    while producing byte-for-byte identical markdown comparison.
    """
    inv_path = ROOT / "scripts" / "ci" / "source-snapshot-inventory.py"
    try:
        spec = importlib.util.spec_from_file_location("_dvns_source_snapshot_inventory", inv_path)
        if spec is None or spec.loader is None:
            raise RuntimeError("unable to load source-snapshot-inventory.py")
        inv = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(inv)
    except Exception:
        result = subprocess.run(
            [sys.executable, str(inv_path), "--check"],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        if result.returncode != 0:
            return (result.stderr or result.stdout or "snapshot inventory is stale").strip()
        return None

    inv.ROOT = ROOT
    inv.DOC_PATH = ROOT / "docs" / "SOURCE_SNAPSHOT_INVENTORY.md"
    if not inv.DOC_PATH.is_file():
        return f"missing {inv.DOC_PATH.relative_to(ROOT)}; run with --write"

    # Optimize load_json in-process: read only the first 16 KiB for files over
    # MAX_SNAPSHOT_BYTES instead of slurping multi-MB files, and cache repeated reads.
    json_cache: dict[str, object] = {}
    _MISSING = object()

    def fast_load_json(path: Path):
        key = str(path)
        cached = json_cache.get(key, _MISSING)
        if cached is not _MISSING:
            return cached
        if not path.is_file():
            json_cache[key] = None
            return None
        try:
            size = path.stat().st_size
            if size <= inv.MAX_SNAPSHOT_BYTES:
                res = json.loads(path.read_text(encoding="utf-8"))
            else:
                with path.open("rb") as fh:
                    head = fh.read(16_384).decode("utf-8", "replace")
                payload: dict = {}
                for match in inv.HEAD_FIELD_RE.finditer(head):
                    payload.setdefault(match.group(1), match.group(2) or match.group(3))
                periods_match = re.search(r'"periods"\s*:\s*\[(?P<items>.*?)\]', head, re.DOTALL)
                if periods_match:
                    labels = re.findall(r'"label"\s*:\s*"([^"]+)"', periods_match.group("items"))
                    if labels:
                        payload["periods"] = [{"label": label} for label in labels]
                res = payload or None
        except (OSError, json.JSONDecodeError):
            res = None
        json_cache[key] = res
        return res

    inv.load_json = fast_load_json

    artifacts = list(registry.get("artifacts") or [])
    workers = min(os.cpu_count() or 1, 16)
    can_fork = hasattr(os, "fork") and sys.platform != "darwin" and threading.active_count() == 1
    if can_fork and workers > 1 and len(artifacts) >= 16:
        # Round-robin distribution balances adjacent large snapshot groups (e.g. opencivitas-*).
        slices = [artifacts[i::workers] for i in range(workers)]

        pipes = []
        pids = []
        for sl in slices:
            r_fd, w_fd = os.pipe()
            pid = os.fork()
            if pid == 0:
                os.close(r_fd)
                try:
                    sub_rows = []
                    for artifact in sl:
                        mode = inv.classify_mode(artifact)
                        period, observed = inv.snapshot_dates(artifact)
                        workflow = artifact.get("refreshWorkflow") or "nessuno"
                        sub_rows.append(
                            {
                                "id": artifact.get("id", ""),
                                "mode": mode,
                                "period": period,
                                "observed": observed,
                                "url": inv.official_url(artifact),
                                "schedule": inv.workflow_schedule(artifact.get("refreshWorkflow")),
                                "workflow": workflow if isinstance(workflow, str) else "nessuno",
                                "validation": inv.validation_label(artifact),
                            }
                        )
                    payload_bytes = json.dumps(sub_rows, ensure_ascii=False).encode("utf-8")
                    with os.fdopen(w_fd, "wb") as wf:
                        wf.write(payload_bytes)
                except BaseException:
                    # Intentionally broad: this is the forked child. Any exception,
                    # including SystemExit and KeyboardInterrupt, must not propagate,
                    # or the child would unwind into the parent's code path and run
                    # its cleanup, finally blocks, and atexit handlers a second time.
                    # os._exit(2) ends the child immediately; the parent sees the
                    # nonzero status and falls back to the serial render.
                    os._exit(2)
                os._exit(0)
            os.close(w_fd)
            pipes.append(r_fd)
            pids.append(pid)

        buckets = []
        ok = True
        for r_fd, pid in zip(pipes, pids):
            with os.fdopen(r_fd, "rb") as rf:
                data = rf.read()
            _, status = os.waitpid(pid, 0)
            if status != 0 or not data:
                ok = False
            else:
                buckets.append(json.loads(data))
        if ok:
            # Re-interleave back into exact original artifact order.
            rows = [None] * len(artifacts)
            for offset, sub in enumerate(buckets):
                for j, item in enumerate(sub):
                    rows[offset + j * workers] = item
            # Render using source-snapshot-inventory.py's exact template by stubbing
            # its per-artifact lookups with precomputed results.
            row_iter = iter(rows)
            row_cur: dict = {}
            def _classify(_a):
                nonlocal row_cur
                row_cur = next(row_iter)
                return row_cur["mode"]
            inv.classify_mode = _classify
            inv.snapshot_dates = lambda _a: (row_cur["period"], row_cur["observed"])
            inv.official_url = lambda _a: row_cur["url"]
            inv.workflow_schedule = lambda _w: row_cur["schedule"]
            inv.validation_label = lambda _a: row_cur["validation"]
            expected = inv.render_markdown(registry)
        else:
            expected = inv.render_markdown(registry)
    else:
        expected = inv.render_markdown(registry)

    actual = inv.DOC_PATH.read_text(encoding="utf-8")
    if actual != expected:
        return (
            f"{inv.DOC_PATH.relative_to(ROOT)} is stale; run "
            "python3 scripts/ci/source-snapshot-inventory.py --write"
        )
    return None


def snapshot_check_workers() -> int:
    raw = os.environ.get("DVNS_SNAPSHOT_CHECK_WORKERS", "")
    if raw.isdigit() and int(raw) >= 1:
        return int(raw)
    # With 4 the wall time already equals the longest check (medical-device index).
    return min(4, os.cpu_count() or 1)


def run_offline_checks(
    registry: dict, *, skip_artifact_ids: frozenset[str] = frozenset()
) -> tuple[list[str], list[str], list[str], list[tuple[str, float]], list[str]]:
    """Run unique standalone checks concurrently; outcomes keep registry order."""
    covered_by_etl = []
    skipped = []
    jobs: list[tuple[str, str, list[str] | None]] = []
    seen_commands: set[str] = set()

    # Set PYTHONPATH so ETL scripts can import sibling modules
    env = os.environ.copy()
    etl_dir = str(ROOT / "scripts" / "etl")
    env["PYTHONPATH"] = etl_dir + os.pathsep + env.get("PYTHONPATH", "")

    for art in registry.get("artifacts", []):
        art_id = art.get("id", "<unknown>")
        offline = art.get("offlineCheck", {})
        covered = offline.get("coveredBy")
        cmd = offline.get("command")

        if covered == "standalone" and cmd:
            if art_id in skip_artifact_ids:
                skipped.append(art_id)
                print(f"  [skip] {art_id}: verifica saltata in CI (marcatore attendibile)", flush=True)
                continue
            if cmd in seen_commands:
                continue  # Deduplicate identical commands
            seen_commands.add(cmd)

            # Parse the command string
            parts = cmd.split()
            if parts and parts[0] in {"python", "python3"}:
                parts[0] = sys.executable
            # Windows CreateProcess searches System32 before PATH: a bare "bash"
            # would start WSL's launcher instead of the shell on PATH.
            resolved = shutil.which(parts[0])
            jobs.append((art_id, cmd, [resolved, *parts[1:]] if resolved else None))
        elif covered == "etl-suite":
            covered_by_etl.append(art_id)
        elif covered == "node-tests":
            covered_by_etl.append(f"{art_id} (node-tests)")

    def run_job(job: tuple[str, str, list[str] | None]) -> tuple[float, str | None]:
        art_id, cmd, parts = job
        if parts is None:
            print(f"  [fail] {art_id}: {cmd.split()[0]} non trovato", flush=True)
            return 0.0, f"{art_id}: {cmd}\n  {cmd.split()[0]}: eseguibile non trovato nel PATH"
        print(f"  [start] {art_id}: {cmd}", flush=True)
        started = time.perf_counter()
        result = subprocess.run(parts, cwd=ROOT, env=env, capture_output=True, text=True)
        duration = time.perf_counter() - started
        status = "ok" if result.returncode == 0 else "fail"
        print(f"  [{status}] {art_id}: {duration:.2f}s", flush=True)
        if result.returncode == 0:
            return duration, None
        return duration, (
            f"{art_id}: {cmd}\n"
            f"  exit code: {result.returncode}\n"
            f"  stderr: {result.stderr[:500] if result.stderr else '(empty)'}"
        )

    with ThreadPoolExecutor(max_workers=snapshot_check_workers()) as pool:
        outcomes = list(pool.map(run_job, jobs))

    executed, failed, timings = [], [], []
    for (art_id, cmd, _), (duration, failure) in zip(jobs, outcomes):
        timings.append((art_id, duration))
        if failure is None:
            executed.append(f"{art_id}: {cmd}")
        else:
            failed.append(failure)
    return executed, covered_by_etl, failed, timings, skipped


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Validate the generated-artifact registry and optionally run offline checks."
    )
    parser.add_argument(
        "--run-checks",
        action="store_true",
        help="Execute unique standalone offline --check commands and verify worktree cleanliness.",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Output results as JSON (for CI summary).",
    )
    parser.add_argument(
        "--skip-artifact-ids",
        default="",
        help="Comma-separated artifact ids whose standalone --check commands are skipped (CI cache reuse only).",
    )
    args = parser.parse_args()
    skip_artifact_ids = frozenset(
        part.strip() for part in args.skip_artifact_ids.split(",") if part.strip()
    )

    errors = []

    # 1. Load and validate schema
    try:
        registry = load_registry()
    except ValidationError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    errors.extend(validate_schema(registry))
    errors.extend(validate_references(registry))
    errors.extend(detect_unregistered_files(registry))
    inventory_error = check_snapshot_inventory(registry)
    if inventory_error:
        errors.append(inventory_error)

    if errors:
        print(f"\n[fail] Registry validation failed ({len(errors)} error(s)):\n", file=sys.stderr)
        for err in errors:
            print(f"  • {err}", file=sys.stderr)
        return 1

    artifact_count = len(registry.get("artifacts", []))
    file_count = sum(
        len(art.get("files", [])) for art in registry.get("artifacts", [])
    )
    standalone_count = sum(
        1
        for art in registry.get("artifacts", [])
        if art.get("offlineCheck", {}).get("coveredBy") == "standalone"
    )
    etl_covered_count = sum(
        1
        for art in registry.get("artifacts", [])
        if art.get("offlineCheck", {}).get("coveredBy") == "etl-suite"
    )
    node_covered_count = sum(
        1
        for art in registry.get("artifacts", [])
        if art.get("offlineCheck", {}).get("coveredBy") == "node-tests"
    )

    print(f"[ok] Registry valid: {artifact_count} artifact groups, {file_count} files covered")
    print(f"   Standalone offline checks: {standalone_count}")
    print(f"   Covered by ETL suite: {etl_covered_count}")
    print(f"   Covered by Node tests: {node_covered_count}")
    print(f"   Unregistered files: 0")

    if not args.run_checks:
        print("\n(Run with --run-checks to execute offline artifact checks)")
        return 0

    # 2. Capture worktree baseline (content-based fingerprint)
    baseline = worktree_fingerprint()

    # 3. Run offline checks
    print("\n--- Running standalone offline checks ---")
    executed, covered_by_etl, failed, timings, skipped = run_offline_checks(
        registry, skip_artifact_ids=skip_artifact_ids
    )

    for entry in executed:
        print(f"  [ok] {entry}")

    if skipped:
        print("\n--- Skipped in CI (trusted cache marker) ---")
        for entry in skipped:
            print(f"  -> {entry}")

    if covered_by_etl:
        print(f"\n--- Covered by ETL suite (not re-run) ---")
        for entry in covered_by_etl:
            print(f"  -> {entry}")

    if timings:
        print("\n--- Slowest standalone checks ---")
        for art_id, duration in sorted(timings, key=lambda entry: entry[1], reverse=True)[:10]:
            print(f"  {duration:.2f}s {art_id}")

    if failed:
        print(f"\n[fail] {len(failed)} offline check(s) FAILED:\n", file=sys.stderr)
        for entry in failed:
            print(f"  [x] {entry}", file=sys.stderr)
        return 1

    print(f"\n[ok] {len(executed)} standalone check(s) passed")

    # 4. Worktree cleanliness (content-based: compares working-tree fingerprint
    #    before and after checks to detect any modification, including further
    #    changes to files that were already dirty before the check).
    after = worktree_fingerprint()

    if after != baseline:
        # Diagnostic: show current working-tree status for investigation
        status = git_porcelain()
        print(
            "\n[fail] Worktree cleanliness check FAILED: "
            "offline checks modified the working tree",
            file=sys.stderr,
        )
        if status.strip():
            print("  Current git status:", file=sys.stderr)
            for line in status.strip().split("\n"):
                print(f"  {line}", file=sys.stderr)
        return 1

    print("[ok] Working tree clean after validation")

    # 5. CI summary
    if args.json:
        summary = {
            "artifactGroups": artifact_count,
            "generatedFilesCovered": file_count,
            "standaloneChecksExecuted": len(executed),
            "coveredByEtlSuite": len(covered_by_etl),
            "unregisteredFiles": 0,
            "worktreeClean": True,
        }
        print("\n" + json.dumps(summary, indent=2))

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
