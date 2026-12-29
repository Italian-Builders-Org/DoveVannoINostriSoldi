#!/usr/bin/env python3
"""Residents of the places named by the 2027 budget pages, for the per-capita view.

A small extract of the ISTAT municipal register already in the repository
(src/data/generated/istat-municipality-geography.json): the Comuni that receive a
contribution, the 20 Regions and Italy, all from the same year. Nothing is written
when a Comune is missing, has no residents, or the residents of the register do not
belong to a single year.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
REGISTER = ROOT / "src/data/generated/istat-municipality-geography.json"
POINTS = ROOT / "scripts/etl/specs/manovra-2027-odg.punti.csv"
OUTPUT = ROOT / "src/data/generated/manovra-2027-popolazione.json"


class PopulationError(Exception):
    """The register cannot give a comparable number of residents."""


def build(register: dict[str, Any], used: dict[str, str], register_sha256: str) -> dict[str, Any]:
    """`used`: ISTAT code of each Comune and the Region the contribution puts it in."""
    column = {name: i for i, name in enumerate(register["columns"])}
    edition = register["years"][-1]
    residents: dict[str, int] = {}
    region_of: dict[str, str] = {}
    years = set()
    for row in edition["rows"]:
        code, value = row[column["istatCode"]], row[column["residentPopulation"]]
        if code in residents:
            raise PopulationError(f"{code}: Comune ripetuto")
        if type(value) is not int or value <= 0:
            raise PopulationError(f"{code}: residenti assenti o non validi")
        residents[code], region_of[code] = value, row[column["regionCode"]]
        years.add(row[column["populationYear"]])
    if len(years) != 1:
        raise PopulationError(f"residenti di anni diversi: {sorted(years, key=str)}")
    if len(residents) != edition["municipalities"]:
        raise PopulationError("Comuni e totale dichiarato diversi")
    for code, region in used.items():
        if code not in residents:
            raise PopulationError(f"{code}: Comune assente dal registro ISTAT")
        if region_of[code] != region:
            raise PopulationError(f"{code}: Regione diversa dal registro ISTAT")
    regions: dict[str, int] = {}
    for code, value in residents.items():
        regions[region_of[code]] = regions.get(region_of[code], 0) + value
    if len(regions) != 20:
        raise PopulationError("le Regioni non sono 20")
    source = edition["provenance"]["dimension"]
    return {
        "schemaVersion": 1,
        "datasetId": "manovra-2027-popolazione",
        "anno": years.pop(),
        "fonte": {"label": "ISTAT, SITUAS, dimensione dei Comuni", "url": source["url"], "sha256": source["sha256"], "registro": register_sha256},
        "italia": sum(regions.values()),
        "regioni": dict(sorted(regions.items())),
        "comuni": {code: residents[code] for code in sorted(used)},
    }


def rebuild() -> str:
    raw = REGISTER.read_bytes()
    with POINTS.open(encoding="utf-8", newline="") as handle:
        used = {row["istat"]: row["regione"] for row in csv.DictReader(handle)}
    payload = build(json.loads(raw), used, hashlib.sha256(raw).hexdigest())
    return json.dumps(payload, ensure_ascii=False, indent=1) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = rebuild()
    if args.write:
        OUTPUT.write_text(text, encoding="utf-8")
    elif OUTPUT.read_text(encoding="utf-8") != text:
        raise SystemExit("manovra-2027-popolazione.json diverso dal registro ISTAT: rigenera con --write")
    data = json.loads(text)
    print(json.dumps({"anno": data["anno"], "italia": data["italia"], "comuni": len(data["comuni"])}))


if __name__ == "__main__":
    main()
