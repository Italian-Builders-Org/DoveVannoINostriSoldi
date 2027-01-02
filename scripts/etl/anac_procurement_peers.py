#!/usr/bin/env python3
"""Materialize municipal comparison inputs from committed, locked snapshots."""
from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import math
import os
import shutil
import sys
import tempfile
from collections import Counter
from fractions import Fraction
from pathlib import Path

_ETL_DIR = str(Path(__file__).resolve().parent)
if _ETL_DIR not in sys.path:
    sys.path.insert(0, _ETL_DIR)
import etl_runtime
import anac_procurement_cpv as cpv
import istat_municipality_geography as geography

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/anac-procurement-peers.source.json"
OUTPUT = ROOT / "src/data/generated/anac-procurement-peers"
INPUTS = {
    "profiles": "src/data/generated/anac-entity-procurement-page/meta.json",
    "cpv": "src/data/generated/anac-procurement-cpv/meta.json",
    "cpvSpec": "scripts/etl/specs/anac-procurement-cpv.source.json",
    "geography": "src/data/generated/istat-municipality-geography.json",
}
POPULATION_YEAR = 2025
_PEERS_MUNICIPALITIES: dict[str, list] = {}


def ratio(value: Fraction) -> dict:
    return {"numerator": str(value.numerator), "denominator": str(value.denominator)}


def _ratio_ints(num: int, den: int) -> dict:
    g = math.gcd(num, den)
    return {"numerator": str(num // g), "denominator": str(den // g)}


def _metrics_ints(weights: list[int], observations: int) -> dict | None:
    if observations < 30:
        return None
    pos = [w for w in weights if w > 0]
    if not pos:
        return None
    pos.sort(reverse=True)
    total = sum(pos)
    return {
        "top1Share": _ratio_ints(pos[0], total),
        "top10Share": _ratio_ints(sum(pos[:10]), total),
        "hhi10000": _ratio_ints(sum(w * w for w in pos) * 10000, total * total),
    }


def _metrics_decimal_strs(values: list[str], observations: int) -> dict | None:
    if observations < 30:
        return None
    max_scale = 0
    parts: list[tuple[str, str]] = []
    for raw in values:
        if raw == "0":
            continue
        dot = raw.find(".")
        if dot == -1:
            parts.append((raw, ""))
        else:
            frac = raw[dot + 1 :]
            if len(frac) > max_scale:
                max_scale = len(frac)
            parts.append((raw[:dot], frac))
    if not parts:
        return None
    if max_scale == 0:
        scaled = [int(w) for w, _ in parts]
    elif max_scale == 2:
        scaled = []
        for w, f in parts:
            fl = len(f)
            if fl == 0:
                scaled.append(int(w) * 100)
            elif fl == 1:
                scaled.append(int(w) * 100 + int(f) * 10)
            else:
                scaled.append(int(w) * 100 + int(f))
    else:
        scale_pow = 10**max_scale
        scaled = []
        for w, f in parts:
            fl = len(f)
            if fl == 0:
                scaled.append(int(w) * scale_pow)
            elif fl == max_scale:
                scaled.append(int(w) * scale_pow + int(f))
            else:
                scaled.append(int(w) * scale_pow + int(f) * (10 ** (max_scale - fl)))
    return _metrics_ints(scaled, observations)


def metrics(weights: list[Fraction], observations: int) -> dict | None:
    if observations < 30:
        return None
    pos = [w for w in weights if w > 0]
    if not pos:
        return None
    # Exact common-denominator integer scaling avoids O(N) Fraction gcd overhead.
    lcm_den = 1
    for w in pos:
        if w.denominator != 1:
            lcm_den = math.lcm(lcm_den, w.denominator)
    if lcm_den == 1:
        return _metrics_ints([w.numerator for w in pos], observations)
    return _metrics_ints([w.numerator * (lcm_den // w.denominator) for w in pos], observations)


def _derive_row_core(profile: dict, classification: dict, municipality: list) -> dict:
    cpv_fn = cpv.cpv_code
    mix: dict[str, int] = {}
    for p in classification["procedures"]:
        code = cpv_fn(p["rawCode"])
        if code is not None:
            div = code[:2]
            mix[div] = mix.get(div, 0) + 1
    summary, operators = profile["summary"], profile["operators"]
    population = municipality[5]
    if population is not None and (type(population) is not int or population <= 0):
        raise cpv.ContractError("Peers: popolazione non valida")
    if population is not None and municipality[6] != POPULATION_YEAR:
        population = None  # Do not mix population years or impute a value.
    value_observations = 0
    count_weights: list[int] = []
    value_strs: list[str] = []
    for o in operators:
        value_observations += o["attributedAwardCount"]
        count_weights.append(o["awardCount"])
        value_strs.append(o["attributedValue"])
    return {
        "codiceIpa": profile["codiceIpa"], "istatCode": municipality[0], "name": municipality[3],
        "population": population, "procedures": summary["procedureCount"],
        "awards": summary["awardCount"], "stableAwards": summary["awardsWithStableAwardees"],
        "positiveAwards": summary["positiveAwardCount"], "valueObservations": value_observations,
        "awardValue": summary["awardValue"], "attributedValue": summary["attributedAwardValue"],
        "mix": dict(sorted(mix.items())),
        "count": _metrics_ints(count_weights, summary["awardCount"]),
        "value": _metrics_decimal_strs(value_strs, value_observations),
    }


def derive_row(profile: dict, classification: dict, municipality: list) -> dict:
    cpv._validate_record_counts(classification, profile)
    cpv.profiles.validate_record(profile, "peer profile")
    return _derive_row_core(profile, classification, municipality)


def _derive_peers_shard_batch(
    batch: list[tuple[dict, dict, str]],
) -> tuple[int, int, int, int, list[dict]]:
    etl_runtime.disable_gc_in_worker()
    municipalities = _PEERS_MUNICIPALITIES
    sha256 = hashlib.sha256
    decomp_lim = etl_runtime.decompress_gzip_limited
    decomp = etl_runtime.decompress_gzip
    parse_jsonl = etl_runtime.parse_jsonl_bytes
    max_raw = cpv.MAX_RAW_BYTES
    root = ROOT
    val_cpv = cpv._validate_record_counts
    val_profile = cpv.profiles.validate_record

    entities = procedures = classified = unclassified = 0
    rows: list[dict] = []

    for shard, parent_shard, cpv_path_str in batch:
        path = Path(cpv_path_str)
        if path.is_symlink():
            raise cpv.ContractError("CPV: hash/byte divergenti")
        compressed = path.read_bytes()
        if len(compressed) != shard["bytes"] or sha256(compressed).hexdigest() != shard["sha256"]:
            raise cpv.ContractError("CPV: hash/byte divergenti")
        raw = decomp_lim(compressed, max_raw)
        if len(raw) != shard["rawBytes"] or not raw.endswith(b"\n"):
            raise cpv.ContractError("CPV: righe o dimensione raw divergenti")
        classifications = parse_jsonl(raw)
        if len(classifications) != shard["entities"]:
            raise cpv.ContractError("CPV: cardinalita shard divergente")

        p_path = root / parent_shard["path"]
        p_comp = p_path.read_bytes()
        if len(p_comp) != parent_shard["bytes"] or sha256(p_comp).hexdigest() != parent_shard["sha256"]:
            raise cpv.ContractError("CPV: shard del profilo non riconciliato")
        profiles_list = parse_jsonl(decomp(p_comp))
        if len(profiles_list) != len(classifications):
            raise ValueError("zip() argument 2 is shorter/longer than argument 1")

        for profile, classification in zip(profiles_list, classifications):
            p_cnt, cls_cnt, uncls_cnt = val_cpv(classification, profile)
            entities += 1
            procedures += p_cnt
            classified += cls_cnt
            unclassified += uncls_cnt
            municipality = municipalities.get(profile["codiceFiscaleEnte"])
            if municipality is not None:
                val_profile(profile, "peer profile")
                rows.append(_derive_row_core(profile, classification, municipality))

    return entities, procedures, classified, unclassified, rows


def derive() -> dict:
    global _PEERS_MUNICIPALITIES
    spec = cpv.profiles.load_json(SPEC)
    if spec["inputs"] != {key: {"path": path, "sha256": cpv.profiles.sha256_path(ROOT / path)} for key, path in INPUTS.items()}:
        raise cpv.ContractError("Peers: input fuori source lock")
    _cpv_spec, parent_meta, cpv_meta, tasks, total_bytes = cpv._validate_cpv_header(cpv.OUTPUT)
    snapshot = cpv.profiles.load_json(ROOT / INPUTS["geography"])
    geography.validate_snapshot(snapshot)
    year = next(y for y in snapshot["years"] if y["year"] == 2025)
    municipalities = {r[1]: r for r in year["rows"] if r[1]}

    workers = etl_runtime.default_workers()
    _PEERS_MUNICIPALITIES = municipalities
    try:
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
                partials = pool.map(_derive_peers_shard_batch, non_empty)
        else:
            partials = [_derive_peers_shard_batch(tasks)]
    finally:
        _PEERS_MUNICIPALITIES = {}

    cpv_counts = {
        "entities": sum(p[0] for p in partials),
        "procedures": sum(p[1] for p in partials),
        "classified": sum(p[2] for p in partials),
        "unclassified": sum(p[3] for p in partials),
    }
    cpv._validate_cpv_totals(cpv_meta, parent_meta, cpv_counts)

    rows: list[dict] = []
    for p in partials:
        rows.extend(p[4])
    # Multiple IPA profiles for one municipality cannot act as independent peers.
    identities = Counter(row["istatCode"] for row in rows)
    ambiguous = sum(identities[row["istatCode"]] != 1 for row in rows)
    rows = sorted((r for r in rows if identities[r["istatCode"]] == 1), key=lambda r: r["codiceIpa"])
    return {"schemaVersion": 1, "dataset": "anac-procurement-peers", "sourceSpecSha256": cpv.profiles.sha256_path(SPEC),
            "municipalProfiles": len(rows), "ambiguousProfilesExcluded": ambiguous,
            "totalProfiles": parent_meta["totals"]["entities"], "rows": rows}


def verify_output(output: Path, raw: bytes) -> None:
    if {p.name for p in output.iterdir()} != {"meta.json", "snapshot.json.gz"}:
        raise cpv.ContractError("Peers: file inattesi o mancanti")
    payload = output / "snapshot.json.gz"
    if payload.is_symlink() or payload.stat().st_size > 4_000_000:
        raise cpv.ContractError("Peers: file oltre budget")
    compressed = payload.read_bytes()
    metadata = {"schemaVersion": 1, "bytes": len(compressed), "rawBytes": len(raw),
                "sha256": hashlib.sha256(compressed).hexdigest()}
    observed = etl_runtime.decompress_gzip_limited(compressed, len(raw))
    if cpv.profiles.load_json(output / "meta.json") != metadata or observed != raw:
        raise cpv.ContractError("Peers: indice divergente dalla derivazione integrale")


def build(check: bool = False) -> None:
    snapshot = derive()
    raw = (json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    if len(raw) > 24_000_000:
        raise cpv.ContractError("Peers: contenuto oltre budget")
    if check:
        verify_output(OUTPUT, raw)
    else:
        stream = io.BytesIO()
        with gzip.GzipFile(fileobj=stream, mode="wb", mtime=0, filename="") as archive:
            archive.write(raw)
        compressed = stream.getvalue()
        metadata = {"schemaVersion": 1, "bytes": len(compressed), "rawBytes": len(raw),
                    "sha256": hashlib.sha256(compressed).hexdigest()}
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".anac-peers-", dir=OUTPUT.parent) as temporary:
            staging = Path(temporary) / "output"
            staging.mkdir()
            (staging / "snapshot.json.gz").write_bytes(compressed)
            (staging / "meta.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
            verify_output(staging, raw)
            backup = cpv.profiles.atomic_publish(staging, OUTPUT)
            try:
                verify_output(OUTPUT, raw)
            except Exception:
                shutil.rmtree(OUTPUT)
                if backup is not None:
                    os.replace(backup, OUTPUT)
                raise
            if backup is not None:
                shutil.rmtree(backup)
    print(f"Peers: {snapshot['municipalProfiles']} Comuni, {snapshot['ambiguousProfilesExcluded']} profili ambigui esclusi; verifica integrale OK")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    build(parser.parse_args().check)
