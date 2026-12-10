#!/usr/bin/env python3
"""Derive the CPV index for the existing, validated ANAC entity profiles.

This index adds only the source classification to the typed procurement view.
It never recreates identities, award values, operators, or source populations.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
import shutil
import sys
import tempfile
from collections import Counter
from datetime import datetime
from pathlib import Path

_ETL_DIR = str(Path(__file__).resolve().parent)
if _ETL_DIR not in sys.path:
    sys.path.insert(0, _ETL_DIR)
import etl_runtime
import anac_entity_procurement_page as profiles

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/anac-procurement-cpv.source.json"
OUTPUT = ROOT / "src/data/generated/anac-procurement-cpv"
MAX_SHARD_BYTES = 8 * 1024 * 1024
MAX_RAW_BYTES = 32 * 1024 * 1024
ROW_KEYS = ("cig", "rawCode", "description")
_ROW_KEYS_SET = frozenset(ROW_KEYS)
_RECORD_KEYS_SET = frozenset(("codiceIpa", "procedures"))
_SHARD_KEYS_SET = frozenset(("id", "bytes", "rawBytes", "sha256", "entities"))
ContractError = profiles.ContractError


def cpv_code(raw: str) -> str | None:
    value = raw.strip()
    n = len(value)
    if n == 8:
        if value != "00000000" and value.isascii() and value.isdigit():
            return value
    elif n == 10 and value[8] == "-":
        head = value[:8]
        c9 = value[9]
        if head != "00000000" and "0" <= c9 <= "9" and head.isascii() and head.isdigit():
            return head
    return None


def read_spec() -> tuple[dict, dict, dict]:
    spec = profiles.load_json(SPEC)
    if spec.get("schemaVersion") != 1 or spec.get("dataset") != "anac-procurement-cpv":
        raise ContractError("CPV: specifica inattesa")
    expected_paths = {
        "sourceLock": "scripts/etl/specs/anac-entity-procurement.source.json",
        "profiles": "src/data/generated/anac-entity-procurement-page/meta.json",
    }
    values = {}
    for name, path in expected_paths.items():
        entry = spec[name]
        if entry["path"] != path or profiles.sha256_path(ROOT / path) != entry["sha256"]:
            raise ContractError(f"CPV: {name} non riconciliato")
        values[name] = profiles.load_json(ROOT / path)
    return spec, values["sourceLock"], values["profiles"]


def profile_records(shard: dict):
    path = ROOT / shard["path"]
    compressed = path.read_bytes()
    if len(compressed) != shard["bytes"] or hashlib.sha256(compressed).hexdigest() != shard["sha256"]:
        raise ContractError("CPV: shard del profilo non riconciliato")
    raw = etl_runtime.decompress_gzip(compressed)
    return iter(etl_runtime.parse_jsonl_bytes(raw))


def classify_sources(input_dir: Path, source: dict) -> tuple[dict, dict]:
    """Read every locked archive and reject duplicate primary CIGs globally."""
    rows = {}
    counts = Counter(rawRows=0, primaryRows=0, nonPrimaryRows=0, classified=0, unclassified=0)
    entries = source["inputs"]["cig"]
    if [entry["month"] for entry in entries] != list(range(1, 13)):
        raise ContractError("CPV: attesi tutti i mesi 2025")
    for entry in entries:
        path = input_dir / entry["fileName"]
        locked = profiles.base.input_lock_from_spec(entry, profiles.base.CIG_HEADERS)
        profiles.base.verify_locked_input(path, locked)
        with profiles.base.csv_rows(path, profiles.base.CIG_HEADERS) as reader:
            for number, raw in enumerate(reader, 2):
                row = profiles.base.checked_row(raw, path=path, row_number=number)
                counts["rawRows"] += 1
                if row["flag_prevalente"].strip() != "1":
                    counts["nonPrimaryRows"] += 1
                    continue
                cig = profiles.base.normalize_cig(row["cig"])
                if not profiles.base.CIG_PATTERN.fullmatch(cig) or cig in rows:
                    raise ContractError("CPV: CIG prevalente non valido o duplicato")
                if row["anno_pubblicazione"].strip() not in {"", "2025"} or row["mese_pubblicazione"].strip() not in {"", str(entry["month"])}:
                    raise ContractError("CPV: periodo fuori contratto")
                observed = datetime.fromisoformat(source["catalogObservedAt"].replace("Z", "+00:00")).date()
                _, published = profiles.base.parse_date_status(row["data_pubblicazione"], observed)
                if published and not published.startswith(f"2025-{entry['month']:02d}-"):
                    raise ContractError("CPV: data pubblicazione fuori contratto")
                item = {"cig": cig, "rawCode": row["cod_cpv"], "description": row["descrizione_cpv"]}
                validate_row(item)
                rows[cig] = (item, published)
                counts["primaryRows"] += 1
                counts["classified" if cpv_code(item["rawCode"]) else "unclassified"] += 1
        print(f"CPV: verificato mese {entry['month']}", flush=True)
    return rows, dict(counts)


def validate_row(row: dict) -> None:
    if type(row) is dict and len(row) == 3:
        try:
            cig = row["cig"]
            raw_code = row["rawCode"]
            desc = row["description"]
        except KeyError:
            profiles.exact_keys(row, _ROW_KEYS_SET, "CPV row")
            raise
    else:
        profiles.exact_keys(row, _ROW_KEYS_SET, "CPV row")
        cig = row["cig"]
        raw_code = row["rawCode"]
        desc = row["description"]
    if (
        type(cig) is not str
        or len(cig) != 10
        or not cig.isascii()
        or not cig.isalnum()
        or not (cig.isupper() or cig.isdigit())
    ):
        raise ContractError("CPV: CIG non valido")
    if type(raw_code) is not str or len(raw_code) > 100:
        raise ContractError("CPV: rawCode non valido")
    if type(desc) is not str or len(desc) > 2000:
        raise ContractError("CPV: description non valido")


def _validate_record_counts(record: dict, parent: dict) -> tuple[int, int, int]:
    """Validate CPV record against parent profile and return (procedures, classified, unclassified)."""
    if type(record) is dict and len(record) == 2:
        try:
            codice_ipa = record["codiceIpa"]
            recs = record["procedures"]
        except KeyError:
            profiles.exact_keys(record, _RECORD_KEYS_SET, "CPV record")
            raise
    else:
        profiles.exact_keys(record, _RECORD_KEYS_SET, "CPV record")
        codice_ipa = record["codiceIpa"]
        recs = record["procedures"]
    if codice_ipa != parent["codiceIpa"] or type(recs) is not list:
        if codice_ipa != parent["codiceIpa"] or not isinstance(recs, list):
            raise ContractError("CPV: identita ente divergente")
    pars = parent["procedures"]
    n = len(pars)
    if len(recs) != n:
        raise ContractError("CPV: insieme CIG divergente dal profilo")
    classified = 0
    unclassified = 0
    for row, par in zip(recs, pars):
        if type(row) is dict and len(row) == 3:
            try:
                cig = row["cig"]
                raw_code = row["rawCode"]
                desc = row["description"]
            except KeyError:
                profiles.exact_keys(row, _ROW_KEYS_SET, "CPV row")
                raise
        else:
            if not isinstance(row, dict):
                raise ContractError("CPV: insieme CIG divergente dal profilo")
            profiles.exact_keys(row, _ROW_KEYS_SET, "CPV row")
            cig = row["cig"]
            raw_code = row["rawCode"]
            desc = row["description"]
        if cig != par["cig"]:
            raise ContractError("CPV: insieme CIG divergente dal profilo")
        if (
            type(cig) is not str
            or len(cig) != 10
            or not cig.isascii()
            or not cig.isalnum()
            or not (cig.isupper() or cig.isdigit())
        ):
            raise ContractError("CPV: CIG non valido")
        if type(raw_code) is not str or len(raw_code) > 100:
            raise ContractError("CPV: rawCode non valido")
        if type(desc) is not str or len(desc) > 2000:
            raise ContractError("CPV: description non valido")
        val = raw_code.strip()
        vn = len(val)
        is_cls = False
        if vn == 8:
            if val != "00000000" and val.isascii() and val.isdigit():
                is_cls = True
        elif vn == 10 and val[8] == "-":
            head = val[:8]
            c9 = val[9]
            if head != "00000000" and "0" <= c9 <= "9" and head.isascii() and head.isdigit():
                is_cls = True
        if is_cls:
            classified += 1
        else:
            unclassified += 1
    return n, classified, unclassified


def validate_record(record: dict, parent: dict) -> Counter:
    procs, classified, unclassified = _validate_record_counts(record, parent)
    return Counter(entities=1, procedures=procs, classified=classified, unclassified=unclassified)


def build(input_dir: Path, output: Path = OUTPUT) -> None:
    spec, source, parent_meta = read_spec()
    # Validate the pre-existing typed view before enriching its procedure keys.
    profiles.check_artifact(ROOT / spec["profiles"]["path"].rsplit("/", 1)[0])
    source_rows, source_counts = classify_sources(input_dir, source)
    output.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=".anac-cpv-", dir=output.parent))
    backup = None
    published = False
    try:
        counts = Counter(entities=0, procedures=0, classified=0, unclassified=0)
        shards = []
        for parent_shard in parent_meta["shards"]:
            records = []
            for parent in profile_records(parent_shard):
                rows = []
                for procedure in parent["procedures"]:
                    match = source_rows.get(procedure["cig"])
                    if match is None or match[1] != procedure["publishedAt"]:
                        raise ContractError("CPV: join CIG/data non riconciliato")
                    rows.append(match[0])
                record = {"codiceIpa": parent["codiceIpa"], "procedures": rows}
                counts.update(validate_record(record, parent))
                records.append(record)
            raw = b"".join(profiles.canonical_line(record) for record in records)
            compressed = gzip.compress(raw, mtime=0)
            name = f"{parent_shard['id']}.jsonl.gz"
            (staging / name).write_bytes(compressed)
            shards.append({"id": parent_shard["id"], "bytes": len(compressed), "rawBytes": len(raw), "sha256": hashlib.sha256(compressed).hexdigest(), "entities": len(records)})
        meta = {"schemaVersion": 1, "dataset": spec["dataset"], "sourceSpecSha256": profiles.sha256_path(SPEC), "sourceCounts": source_counts, "counts": dict(counts), "shards": shards}
        (staging / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        check(staging)
        backup = profiles.atomic_publish(staging, output)
        published = True
        check(output)
        if backup:
            shutil.rmtree(backup)
        print(json.dumps(meta["counts"]), flush=True)
    except Exception:
        if published and output.exists():
            shutil.rmtree(output)
        if backup and backup.exists():
            backup.rename(output)
        raise
    finally:
        if staging.exists():
            shutil.rmtree(staging)


def _check_cpv_shard_batch(
    batch: list[tuple[dict, dict, str]],
) -> tuple[int, int, int, int]:
    etl_runtime.disable_gc_in_worker()
    sha256 = hashlib.sha256
    decomp_lim = etl_runtime.decompress_gzip_limited
    decomp = etl_runtime.decompress_gzip
    parse_jsonl = etl_runtime.parse_jsonl_bytes
    max_raw = MAX_RAW_BYTES
    root = ROOT
    entities = procedures = classified = unclassified = 0

    for shard, parent_shard, cpv_path_str in batch:
        path = Path(cpv_path_str)
        if path.is_symlink():
            raise ContractError("CPV: hash/byte divergenti")
        compressed = path.read_bytes()
        if len(compressed) != shard["bytes"] or sha256(compressed).hexdigest() != shard["sha256"]:
            raise ContractError("CPV: hash/byte divergenti")
        raw = decomp_lim(compressed, max_raw)
        if len(raw) != shard["rawBytes"] or not raw.endswith(b"\n"):
            raise ContractError("CPV: righe o dimensione raw divergenti")
        rows = parse_jsonl(raw)
        if len(rows) != shard["entities"]:
            raise ContractError("CPV: cardinalita shard divergente")

        p_path = root / parent_shard["path"]
        p_comp = p_path.read_bytes()
        if len(p_comp) != parent_shard["bytes"] or sha256(p_comp).hexdigest() != parent_shard["sha256"]:
            raise ContractError("CPV: shard del profilo non riconciliato")
        p_rows = parse_jsonl(decomp(p_comp))
        if len(p_rows) != len(rows):
            raise ValueError("zip() argument 2 is shorter/longer than argument 1")
        for record, parent in zip(rows, p_rows):
            p_cnt, cls_cnt, uncls_cnt = _validate_record_counts(record, parent)
            entities += 1
            procedures += p_cnt
            classified += cls_cnt
            unclassified += uncls_cnt
    return entities, procedures, classified, unclassified


def _validate_cpv_header(output: Path) -> tuple[dict, dict, dict, list[tuple[dict, dict, str]], int]:
    spec, _, parent_meta = read_spec()
    meta = profiles.load_json(output / "meta.json")
    profiles.exact_keys(meta, ("schemaVersion", "dataset", "sourceSpecSha256", "sourceCounts", "counts", "shards"), "CPV meta")
    if meta["schemaVersion"] != 1 or meta["dataset"] != spec["dataset"] or meta["sourceSpecSha256"] != profiles.sha256_path(SPEC):
        raise ContractError("CPV: metadata non riconciliati")
    if len(meta["shards"]) != 256:
        raise ContractError("CPV: attesi 256 shard")
    expected_files = {"meta.json"} | {f"{i:02x}.jsonl.gz" for i in range(256)}
    if {p.name for p in output.iterdir()} != expected_files:
        raise ContractError("CPV: file inattesi o mancanti")
    tasks: list[tuple[dict, dict, str]] = []
    total_bytes = 0
    for shard, parent_shard in zip(meta["shards"], parent_meta["shards"], strict=True):
        profiles.exact_keys(shard, _SHARD_KEYS_SET, "CPV shard")
        if shard["id"] != parent_shard["id"] or shard["entities"] != parent_shard["entities"]:
            raise ContractError("CPV: shard divergente dal profilo")
        if not 0 < shard["bytes"] <= MAX_SHARD_BYTES or not 0 < shard["rawBytes"] <= MAX_RAW_BYTES:
            raise ContractError("CPV: shard oltre budget")
        total_bytes += shard["bytes"] + parent_shard["bytes"]
        tasks.append((shard, parent_shard, str(output / f"{shard['id']}.jsonl.gz")))
    return spec, parent_meta, meta, tasks, total_bytes


def _validate_cpv_totals(meta: dict, parent_meta: dict, counts: dict[str, int]) -> None:
    if counts != meta["counts"] or counts["entities"] != parent_meta["totals"]["entities"] or counts["procedures"] != parent_meta["totals"]["procedures"]:
        raise ContractError("CPV: totali non riconciliati")
    source = meta["sourceCounts"]
    profiles.exact_keys(source, ("rawRows", "primaryRows", "nonPrimaryRows", "classified", "unclassified"), "CPV source counts")
    if any(not isinstance(v, int) or isinstance(v, bool) or v < 0 for v in source.values()):
        raise ContractError("CPV: conteggi sorgente non validi")
    if source["rawRows"] != source["primaryRows"] + source["nonPrimaryRows"] or source["primaryRows"] != source["classified"] + source["unclassified"] or counts["procedures"] > source["primaryRows"]:
        raise ContractError("CPV: copertura sorgente incoerente")


def check(output: Path = OUTPUT) -> None:
    _spec, parent_meta, meta, tasks, total_bytes = _validate_cpv_header(output)
    workers = etl_runtime.default_workers()
    if total_bytes > 128_000 and workers > 1 and etl_runtime.can_fork():
        ordered = sorted(tasks, key=lambda item: item[0]["bytes"] + item[1]["bytes"], reverse=True)
        bins: list[list[tuple[dict, dict, str]]] = [[] for _ in range(workers)]
        loads = [0] * workers
        for task in ordered:
            idx = min(range(workers), key=loads.__getitem__)
            bins[idx].append(task)
            loads[idx] += task[0]["bytes"] + task[1]["bytes"]
        non_empty = [b for b in bins if b]
        with etl_runtime.fork_pool(len(non_empty)) as pool:
            partials = pool.map(_check_cpv_shard_batch, non_empty)
    else:
        partials = [_check_cpv_shard_batch(tasks)]
    counts = {
        "entities": sum(p[0] for p in partials),
        "procedures": sum(p[1] for p in partials),
        "classified": sum(p[2] for p in partials),
        "unclassified": sum(p[3] for p in partials),
    }
    _validate_cpv_totals(meta, parent_meta, counts)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        if args.check:
            check(args.output)
            print("ANAC CPV: PASS")
        elif args.input_dir:
            build(args.input_dir, args.output)
        else:
            parser.error("servono --input-dir o --check")
    except (ContractError, profiles.base.ContractError, OSError, ValueError) as exc:
        parser.exit(1, f"ANAC CPV: {exc}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
