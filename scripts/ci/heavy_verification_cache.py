#!/usr/bin/env python3
"""Cache keys and trusted markers for the two heaviest deterministic CI checks."""

from __future__ import annotations

import argparse
import hashlib
import json
import modulefinder
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MARKER_VERSION = 1

INTEGRATED_POLICY_PATHS = (
    ROOT / "scripts/etl/specs/source-corpus-policy.json",
    ROOT / "scripts/etl/specs/curated-source-catalog-policy.json",
    ROOT / "scripts/etl/specs/integrated-curated-datasets.source.json",
)

MEDICAL_POLICY_PATHS = (ROOT / "scripts/etl/specs/medical-device-spending-pilot.source.json",)

INTEGRATED_DATA_DIRS = (
    ROOT / "src/data/generated/integrated",
    ROOT / "data/source-ledger",
)

MEDICAL_DATA_DIRS = (ROOT / "src/data/generated/medical-device-spending-index",)

REQUIREMENTS = ROOT / "requirements-etl.txt"

# Modules discovered from these scripts must all appear in the key input file list.
DISCOVERY_SCRIPTS: dict[str, tuple[Path, ...]] = {
    "integrated-corpus-release": (ROOT / "scripts/etl/integrated_source_release.py",),
    "medical-device-spending-index": (ROOT / "scripts/etl/medical_device_spending_index.py",),
}


@dataclass(frozen=True)
class HeavyCheck:
    check_id: str
    policy_paths: tuple[Path, ...]
    data_dirs: tuple[Path, ...]
    discovery_scripts: tuple[Path, ...]


CHECKS: dict[str, HeavyCheck] = {
    "integrated-corpus-release": HeavyCheck(
        check_id="integrated-corpus-release",
        policy_paths=INTEGRATED_POLICY_PATHS,
        data_dirs=INTEGRATED_DATA_DIRS,
        discovery_scripts=DISCOVERY_SCRIPTS["integrated-corpus-release"],
    ),
    "medical-device-spending-index": HeavyCheck(
        check_id="medical-device-spending-index",
        policy_paths=MEDICAL_POLICY_PATHS,
        data_dirs=MEDICAL_DATA_DIRS,
        discovery_scripts=DISCOVERY_SCRIPTS["medical-device-spending-index"],
    ),
}


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest()


def declared_input_paths(check: HeavyCheck) -> list[Path]:
    paths: list[Path] = [REQUIREMENTS, *check.policy_paths]
    for directory in check.data_dirs:
        if not directory.exists():
            raise FileNotFoundError(f"directory mancante per la chiave cache: {directory}")
        for file_path in sorted(directory.rglob("*")):
            if file_path.is_file():
                paths.append(file_path)
    for script in check.discovery_scripts:
        finder = modulefinder.ModuleFinder([str(ROOT / "scripts/etl"), str(ROOT / "scripts/ci")])
        finder.run_script(str(script))
        for name, module in finder.modules.items():
            file_name = getattr(module, "__file__", None)
            if not file_name or file_name.startswith("<"):
                continue
            path = Path(file_name).resolve()
            if path.suffix != ".py":
                continue
            if "site-packages" in path.parts:
                continue
            if path.is_file() and path.is_relative_to(ROOT):
                paths.append(path)
    unique = sorted({path.resolve() for path in paths if path.is_file()}, key=lambda p: p.as_posix())
    return unique


def cache_key(check_id: str) -> str:
    check = CHECKS[check_id]
    pieces = [f"python:{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"]
    for path in declared_input_paths(check):
        rel = path.relative_to(ROOT).as_posix()
        pieces.append(f"{rel}:{sha256_file(path)}")
    return sha256_bytes("\n".join(pieces).encode("utf-8"))


def actions_cache_key(check_id: str) -> str:
    return f"dvns-heavy-verify-v{MARKER_VERSION}-{check_id}-{cache_key(check_id)}"


def marker_filename(check_id: str) -> str:
    return f"{check_id}.marker.json"


def validate_marker(marker: dict, *, expected_check_id: str, expected_cache_key: str) -> None:
    required = ("schemaVersion", "checkId", "cacheKey", "commitSha", "workflowRunId", "workflowRunNumber")
    for field in required:
        if field not in marker:
            raise ValueError(f"marcatore senza campo obbligatorio: {field}")
    if marker["schemaVersion"] != MARKER_VERSION:
        raise ValueError("schemaVersion del marcatore non supportata")
    if marker["checkId"] != expected_check_id:
        raise ValueError("checkId del marcatore non coincide")
    if marker["cacheKey"] != expected_cache_key:
        raise ValueError("cacheKey del marcatore non coincide con gli input attuali")


def write_marker(
    path: Path,
    *,
    check_id: str,
    cache_key_value: str,
    commit_sha: str,
    workflow_run_id: str,
    workflow_run_number: int,
) -> None:
    payload = {
        "schemaVersion": MARKER_VERSION,
        "checkId": check_id,
        "cacheKey": cache_key_value,
        "commitSha": commit_sha,
        "workflowRunId": workflow_run_id,
        "workflowRunNumber": workflow_run_number,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Chiavi e marcatori per le verifiche pesanti in CI.")
    sub = parser.add_subparsers(dest="command", required=True)

    key_parser = sub.add_parser("cache-key", help="Stampa la chiave cache GitHub Actions.")
    key_parser.add_argument("check_id", choices=sorted(CHECKS))

    declared_parser = sub.add_parser("declared-inputs", help="Elenco degli input inclusi nella chiave (JSON).")
    declared_parser.add_argument("check_id", choices=sorted(CHECKS))

    discover_parser = sub.add_parser("discovered-modules", help="Moduli importati dagli script di verifica (JSON).")
    discover_parser.add_argument("check_id", choices=sorted(CHECKS))

    write_parser = sub.add_parser("write-marker", help="Scrive un marcatore attendibile dopo un run su main.")
    write_parser.add_argument("check_id", choices=sorted(CHECKS))
    write_parser.add_argument("--output", type=Path, required=True)
    write_parser.add_argument("--commit-sha", required=True)
    write_parser.add_argument("--workflow-run-id", required=True)
    write_parser.add_argument("--workflow-run-number", type=int, required=True)

    validate_parser = sub.add_parser("validate-marker", help="Valida un marcatore ripristinato dalla cache.")
    validate_parser.add_argument("check_id", choices=sorted(CHECKS))
    validate_parser.add_argument("path", type=Path)

    args = parser.parse_args()

    if args.command == "cache-key":
        print(actions_cache_key(args.check_id))
        return 0
    if args.command == "declared-inputs":
        paths = declared_input_paths(CHECKS[args.check_id])
        print(json.dumps([path.relative_to(ROOT).as_posix() for path in paths], ensure_ascii=False, indent=2))
        return 0
    if args.command == "discovered-modules":
        modules = []
        for script in CHECKS[args.check_id].discovery_scripts:
            finder = modulefinder.ModuleFinder([str(ROOT / "scripts/etl"), str(ROOT / "scripts/ci")])
            finder.run_script(str(script))
            modules.extend(sorted(name for name in finder.modules if not name.startswith("_")))
        print(json.dumps(sorted(set(modules)), ensure_ascii=False, indent=2))
        return 0
    if args.command == "write-marker":
        key = cache_key(args.check_id)
        write_marker(
            args.output,
            check_id=args.check_id,
            cache_key_value=key,
            commit_sha=args.commit_sha,
            workflow_run_id=args.workflow_run_id,
            workflow_run_number=args.workflow_run_number,
        )
        print(f"marcatore scritto in {args.output}")
        return 0
    if args.command == "validate-marker":
        marker = json.loads(args.path.read_text(encoding="utf-8"))
        validate_marker(marker, expected_check_id=args.check_id, expected_cache_key=cache_key(args.check_id))
        print("marcatore valido")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())