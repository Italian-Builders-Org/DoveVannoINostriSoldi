#!/usr/bin/env python3
"""Build the hash-pinned study snapshot «famiglie e figli contro vecchiaia e superstiti».

Five JSON-stat 2.0 responses of the Eurostat dissemination API (CC BY 4.0) are
read from local files, never from the network: social protection benefits by
function in % of GDP and in million euro (spr_exp_func), gross and net benefits
(spr_net_func), the share of people aged 0-17 and 65+ (demo_pjanind) and the
total fertility rate (demo_find).

Properties carried into the artifact instead of being smoothed away:

* every cell keeps its Eurostat status flag (p provisional, e estimated,
  b break in series, N not for publication); a flag the lock does not know
  stops the build;
* a missing cell is a gap, never a zero. Gaps are listed in the lock: a new
  gap fails, and so does a declared gap that the source has since filled,
  because both mean the source changed under us;
* the published OLD_SRV is kept as published and only checked against
  OLD + SRV within the rounding of three two-decimal figures;
* values become integers at the precision the source declares (hundredths of
  a point, tenths for population shares), so no float reaches the artifact.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/famiglie-pensioni-eurostat.source.json"
DEFAULT_OUTPUT = ROOT / "src/content/studies/famiglie-pensioni-eurostat.json"
DATASET_ID = "famiglie-pensioni-eurostat"
OFFICIAL_PREFIX = "https://ec.europa.eu/eurostat/"
# Lettere di stato Eurostat ammesse, separate da «|» nella risposta (es. «b|N»).
KNOWN_FLAG_LETTERS = set("bepN")
# Tre cifre arrotondate indipendentemente a due decimali: al massimo 1,5 centesimi.
OLD_SRV_TOLERANCE = 1


class SnapshotError(ValueError):
    """An input, the source lock or the generated artifact diverges."""


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def verify_bytes(name: str, payload: bytes, asset: dict[str, Any]) -> None:
    if len(payload) != asset["bytes"] or sha256_bytes(payload) != asset["sha256"]:
        raise SnapshotError(f"{name}: byte o sha256 diversi da quelli vincolati nel lock")


def _scaled(raw: object, decimals: int, where: str) -> int:
    try:
        value = Decimal(str(raw))
    except (InvalidOperation, ValueError) as error:
        raise SnapshotError(f"valore non numerico {raw!r} in {where}") from error
    scaled = value * (10 ** decimals)
    if scaled != scaled.to_integral_value():
        raise SnapshotError(f"{where}: {raw!r} ha più precisione di quella dichiarata")
    return int(scaled)


def _flag(raw: str | None, where: str) -> str | None:
    if raw is None or raw == "":
        return None
    letters = raw.replace("|", "")
    if not letters or set(letters) - KNOWN_FLAG_LETTERS:
        raise SnapshotError(f"{where}: flag di stato sconosciuto {raw!r}")
    return "".join(sorted(set(letters)))


def read_asset(name: str, payload: bytes, asset: dict[str, Any]) -> tuple[list[list[Any]], list[list[Any]]]:
    """Return ([key..., year, value, flag], gaps) for one JSON-stat response."""
    try:
        doc = json.loads(payload.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise SnapshotError(f"{name}: JSON-stat illeggibile: {error}") from error
    if doc.get("class") != "dataset" or doc.get("version") != "2.0" or doc.get("source") != "ESTAT":
        raise SnapshotError(f"{name}: non è un dataset JSON-stat 2.0 di Eurostat")
    structure = doc.get("extension", {}).get("datastructure", {})
    for key, expected in asset["structure"].items():
        if str(structure.get(key)) != str(expected):
            raise SnapshotError(f"{name}: struttura {key}={structure.get(key)!r}, atteso {expected!r}")
    if doc.get("updated") != asset["sourceUpdated"]:
        raise SnapshotError(f"{name}: updated {doc.get('updated')!r} diverso dal lock")

    ids, sizes, dims = doc["id"], doc["size"], doc["dimension"]
    codes = {dim: list(dims[dim]["category"]["index"]) for dim in ids}
    for dim, fixed in asset.get("fixed", {}).items():
        if codes.get(dim) != [fixed]:
            raise SnapshotError(f"{name}: dimensione {dim} attesa {fixed}, trovata {codes.get(dim)}")
    key_dims = asset["keyDimensions"]
    for dim in key_dims:
        if codes.get(dim) != asset["codes"][dim]:
            raise SnapshotError(f"{name}: codici di {dim} diversi dal lock")
    for dim in ids:
        if dim not in key_dims and len(codes[dim]) != 1:
            raise SnapshotError(f"{name}: dimensione {dim} non vincolata con più codici")

    strides = [1] * len(ids)
    for i in range(len(ids) - 2, -1, -1):
        strides[i] = strides[i + 1] * sizes[i + 1]
    position = {dim: {code: i for i, code in enumerate(codes[dim])} for dim in ids}
    expected_gaps = [list(gap) for gap in asset["expectedGaps"]]
    values, statuses = doc["value"], doc.get("status") or {}

    cells: list[list[Any]] = []
    gaps: list[list[Any]] = []

    def walk(level: int, chosen: dict[str, str]) -> None:
        if level == len(key_dims):
            index = 0
            for dim, stride in zip(ids, strides):
                code = chosen.get(dim, codes[dim][0])
                index += position[dim][code] * stride
            key = [chosen[d] for d in key_dims[:-1]] + [int(chosen[key_dims[-1]])]
            where = f"{name} {'/'.join(map(str, key))}"
            raw = values.get(str(index))
            if raw is None:
                if key not in expected_gaps:
                    raise SnapshotError(f"{where}: lacuna non prevista dal lock")
                gaps.append(key)
                return
            if key in expected_gaps:
                raise SnapshotError(f"{where}: lacuna dichiarata nel lock ma ora valorizzata")
            if raw < 0:
                raise SnapshotError(f"{where}: valore negativo")
            cells.append(key + [_scaled(raw, asset["decimals"], where), _flag(statuses.get(str(index)), where)])
            return
        dim = key_dims[level]
        for code in codes[dim]:
            walk(level + 1, {**chosen, dim: code})

    walk(0, {})
    return cells, gaps


def check_old_survivors(cells: list[list[Any]]) -> None:
    by_key: dict[tuple[Any, ...], dict[str, int]] = {}
    for function, *rest, value, _flag_value in cells:
        by_key.setdefault(tuple(rest), {})[function] = value
    for key, functions in by_key.items():
        if {"OLD", "SRV", "OLD_SRV"} <= functions.keys():
            gap = abs(functions["OLD"] + functions["SRV"] - functions["OLD_SRV"])
            if gap > OLD_SRV_TOLERANCE:
                raise SnapshotError(f"{key}: vecchiaia + superstiti non torna con il totale pubblicato ({gap})")


def load_spec(path: Path) -> dict[str, Any]:
    spec = json.loads(path.read_text(encoding="utf-8"))
    if spec.get("datasetId") != DATASET_ID or spec.get("license", {}).get("id") != "CC-BY-4.0":
        raise SnapshotError("lock: identità o licenza inattese")
    for name, asset in spec["assets"].items():
        for field in ("url", "landingUrl"):
            if not str(asset.get(field, "")).startswith(OFFICIAL_PREFIX):
                raise SnapshotError(f"lock: {field} non ufficiale per {name}")
    return spec


def build(inputs: dict[str, bytes], spec: dict[str, Any]) -> dict[str, Any]:
    series: dict[str, Any] = {}
    for name, asset in spec["assets"].items():
        verify_bytes(name, inputs[name], asset)
        cells, gaps = read_asset(name, inputs[name], asset)
        if name.startswith("exp-"):
            check_old_survivors(cells)
        series[name] = {
            "datasetCode": asset["datasetCode"],
            "label": asset["label"],
            "unit": asset["unit"],
            "decimals": asset["decimals"],
            "keyDimensions": asset["keyDimensions"],
            "url": asset["url"],
            "landingUrl": asset["landingUrl"],
            "bytes": asset["bytes"],
            "sha256": asset["sha256"],
            "sourceUpdated": asset["sourceUpdated"],
            "cells": cells,
            "gaps": gaps,
        }
    return {
        "schemaVersion": 1,
        "datasetId": DATASET_ID,
        "acquiredAt": spec["acquiredAt"],
        "period": spec["period"],
        "license": spec["license"],
        "flags": spec["flags"],
        "geographies": spec["geographies"],
        "series": series,
    }


def canonical(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def check(spec_path: Path, output_path: Path) -> None:
    spec = load_spec(spec_path)
    data = json.loads(output_path.read_text(encoding="utf-8"))
    if data.get("datasetId") != DATASET_ID or data.get("acquiredAt") != spec["acquiredAt"]:
        raise SnapshotError("artefatto: identità o data di acquisizione divergenti dal lock")
    if set(data["series"]) != set(spec["assets"]):
        raise SnapshotError("artefatto: serie diverse dagli asset del lock")
    for name, asset in spec["assets"].items():
        got = data["series"][name]
        for field in ("sha256", "bytes", "sourceUpdated", "url"):
            if got[field] != asset[field]:
                raise SnapshotError(f"artefatto: {name}.{field} divergente dal lock")
        if sorted(map(list, got["gaps"])) != sorted(map(list, asset["expectedGaps"])):
            raise SnapshotError(f"artefatto: lacune di {name} divergenti dal lock")
        if name.startswith("exp-"):
            check_old_survivors(got["cells"])
    if sha256_bytes(canonical(data).encode()) != spec["artifactSha256"]:
        raise SnapshotError("artefatto: sha256 canonico divergente dal lock")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--input-dir", type=Path, help="cartella con <asset>.json scaricati dagli URL del lock")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        if args.check:
            check(args.spec, args.output)
            print(f"{DATASET_ID}: lock e artefatto coerenti")
            return 0
        if not args.input_dir:
            raise SnapshotError("serve --input-dir oppure --check")
        spec = load_spec(args.spec)
        inputs = {name: (args.input_dir / f"{name}.json").read_bytes() for name in spec["assets"]}
        data = build(inputs, spec)
        args.output.write_text(json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
        spec["artifactSha256"] = sha256_bytes(canonical(data).encode())
        args.spec.write_text(json.dumps(spec, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"{DATASET_ID}: scritto {args.output.name} ({sum(len(s['cells']) for s in data['series'].values())} celle)")
        return 0
    except (SnapshotError, OSError, KeyError) as error:
        print(f"{DATASET_ID}: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
