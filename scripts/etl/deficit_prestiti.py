#!/usr/bin/env python3
"""Italian public deficit and net bank loans to firms and households, year by year from 2004.

Inputs: six CSV series of the ECB data portal (BSI) and three JSON-stat answers of Eurostat,
locked by bytes and SHA-256 in scripts/etl/specs/deficit-prestiti.source.json.

Rules:
- "deficit" is net borrowing of general government (B.9 with the sign turned), "interessi" is D.41 paid;
- "imprese" and "famiglie" are the sums of twelve monthly transactions: new loans less repayments.
  The series is the adjusted one (A20T): loans sold by the banks do not look like repayments;
- 2003 has eleven months of loans and the current year has no deficit yet: neither is a year here;
- a missing month is an error, never a zero;
- the yearly growth rebuilt from flows and stocks must be the one published by the ECB, and the
  deficit on GDP the one published by Eurostat.

  --fetch   downloads the sources into .cache and checks them
  --write   builds and writes the committed file
  --check   committed file against spec and contract (offline)
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
import urllib.request
from pathlib import Path
from typing import Any

from comuni_riscossione import file_sha, serialize, sha256

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/deficit-prestiti.source.json"
YEAR_COLUMNS = ["anno", "deficit", "interessi", "pil", "imprese", "famiglie"]
MONTH_COLUMNS = ["mese", "imprese", "famiglie", "impreseConsistenza", "famiglieConsistenza"]


class DeficitError(ValueError):
    """The sources do not say what the page would write."""


def following(month: str) -> str:
    year, number = map(int, month.split("-"))
    return f"{year + number // 12}-{number % 12 + 1:02d}"


def year_months(year: int) -> list[str]:
    return [f"{year}-{number:02d}" for number in range(1, 13)]


def read_ecb(text: str, key: str, unit: tuple[str, str] = ("EUR", "6")) -> dict[str, float]:
    found: dict[str, float] = {}
    for row in csv.DictReader(io.StringIO(text)):
        month = row["TIME_PERIOD"]
        if row["KEY"] != key or (row["UNIT"], row["UNIT_MULT"]) != unit:
            raise DeficitError(f"{key}: serie o unità diversa da quella attesa")
        if not row["OBS_VALUE"] or (found and month != following(next(reversed(found)))):
            raise DeficitError(f"{key}: valore mancante intorno a {month}")
        found[month] = float(row["OBS_VALUE"])
    if not found:
        raise DeficitError(f"{key}: serie vuota")
    return found


def read_eurostat(cube: dict[str, Any], item: str) -> dict[int, float]:
    names, sizes = cube["id"], cube["size"]
    if any(size != 1 for name, size in zip(names, sizes, strict=True) if name not in ("na_item", "time")) or names[-1] != "time":
        raise DeficitError("Eurostat: dimensioni diverse da quelle attese")
    if list(cube["dimension"]["geo"]["category"]["index"]) != ["IT"]:
        raise DeficitError("Eurostat: Paese diverso dall'Italia")
    start = cube["dimension"]["na_item"]["category"]["index"][item] * sizes[-1]
    years = cube["dimension"]["time"]["category"]["index"]
    return {int(year): cube["value"][str(start + at)] for year, at in years.items() if str(start + at) in cube["value"]}


def growth(flow: dict[str, float], stock: dict[str, float], year: int) -> float:
    index = 1.0
    before = f"{year - 1}-12"
    for month in year_months(year):
        index *= 1 + flow[month] / stock[before]
        before = month
    return (index - 1) * 100


def same_growth(flow: dict[str, float], stock: dict[str, float], published: dict[str, float], year: int, name: str) -> None:
    if abs(growth(flow, stock, year) - published[f"{year}-12"]) > 0.01:
        raise DeficitError(f"{name}, {year}: la crescita ricalcolata non è quella della BCE")


def rebuilt(months: dict[str, list[Any]], year: int, column: int) -> float:
    return sum(months[month][column] for month in year_months(year))


def validate(data: dict[str, Any]) -> None:
    """Contract of the committed file: the yearly loans must come from its own months."""
    if data["anni"]["columns"] != YEAR_COLUMNS or data["mesi"]["columns"] != MONTH_COLUMNS:
        raise DeficitError("colonne diverse da quelle attese")
    months = {row[0]: row for row in data["mesi"]["rows"]}
    names = list(months)
    if len(names) != len(data["mesi"]["rows"]) or any(following(a) != b for a, b in zip(names, names[1:])):
        raise DeficitError("mesi mancanti, ripetuti o non ordinati")
    rows = data["anni"]["rows"]
    if [row[0] for row in rows] != list(range(data["periodo"][0], data["periodo"][1] + 1)):
        raise DeficitError("anni mancanti o non ordinati")
    for year, deficit, interest, gdp, firms, households in rows:
        if not (0 < deficit < gdp and 0 < interest < gdp):
            raise DeficitError(f"{year}: deficit, interessi o PIL fuori scala")
        for value, column in ((firms, 1), (households, 2)):
            if abs(rebuilt(months, year, column) - value) > 0.01:
                raise DeficitError(f"{year}: i dodici mesi non danno il totale dell'anno")
    if any(not source["url"].startswith("https://") for source in data["fonti"]):
        raise DeficitError("fonte senza indirizzo")


def build(spec: dict[str, Any]) -> dict[str, Any]:
    texts = {name: locked(name, entry).read_text(encoding="utf-8") for name, entry in spec["files"].items()}
    first, last = spec["years"]
    percent = ("PCCH", "0")
    flow = {who: read_ecb(texts[f"flussi-{who}"], spec["files"][f"flussi-{who}"]["key"]) for who in ("imprese", "famiglie")}
    stock = {who: read_ecb(texts[f"consistenze-{who}"], spec["files"][f"consistenze-{who}"]["key"]) for who in flow}
    for who in flow:
        entry = spec["files"][f"crescita-{who}"]
        published = read_ecb(texts[f"crescita-{who}"], entry["key"], percent)
        for year in range(first, last + 1):
            same_growth(flow[who], stock[who], published, year, who)
    accounts, ratio, product = (json.loads(texts[name]) for name in ("deficit", "deficit-pil", "pil"))
    balance, interest = read_eurostat(accounts, "B9"), read_eurostat(accounts, "D41PAY")
    on_gdp, gdp = read_eurostat(ratio, "B9"), read_eurostat(product, "B1GQ")
    for year in range(first, last + 1):
        if abs(100 * balance[year] / gdp[year] - on_gdp[year]) > 0.06:
            raise DeficitError(f"{year}: il deficit sul PIL non è quello di Eurostat")
    names = [month for month in flow["imprese"] if month in flow["famiglie"]]
    months = [[m, *(round(flow[w][m], 3) for w in flow), *(round(stock[w][m], 3) for w in flow)] for m in names]
    by_month = {row[0]: row for row in months}
    data = {
        "schemaVersion": 1, "datasetId": "deficit-prestiti", "version": spec["version"], "observedAt": spec["observedAt"],
        "unita": "milioni di euro a prezzi correnti", "periodo": [first, last],
        "anni": {"columns": YEAR_COLUMNS, "rows": [
            [y, -balance[y], interest[y], gdp[y], round(rebuilt(by_month, y, 1), 3), round(rebuilt(by_month, y, 2), 3)] for y in range(first, last + 1)]},
        "mesi": {"columns": MONTH_COLUMNS, "rows": months},
        "fonti": spec["sources"],
    }
    validate(data)
    return data


def locked(name: str, entry: dict[str, Any]) -> Path:
    path = ROOT / entry["path"]
    if not path.exists():
        raise DeficitError(f"manca {entry['path']} (usa --fetch)")
    if path.stat().st_size != entry["bytes"] or file_sha(path) != entry["sha256"]:
        raise DeficitError(f"{name}: il file non corrisponde al source lock")
    return path


def fetch(spec: dict[str, Any]) -> None:
    for name, entry in spec["files"].items():
        target = ROOT / entry["path"]
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            request = urllib.request.Request(entry["url"], headers={"User-Agent": "DVNS-ETL/1.0"})
            with urllib.request.urlopen(request, timeout=60) as response:  # noqa: S310
                target.write_bytes(response.read())
        locked(name, entry)


def check(spec: dict[str, Any]) -> None:
    body = (ROOT / spec["output"]["path"]).read_bytes()
    if len(body) != spec["output"]["bytes"] or sha256(body) != spec["output"]["sha256"]:
        raise DeficitError("file: byte o SHA-256 diversi dalla specifica")
    validate(json.loads(body))


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    for name in ("fetch", "write", "check"):
        parser.add_argument(f"--{name}", action="store_true")
    args = parser.parse_args()
    spec = json.loads(DEFAULT_SPEC.read_text(encoding="utf-8"))
    try:
        if args.check:
            check(spec)
            print("deficit-prestiti: file conforme")
            return 0
        if args.fetch:
            fetch(spec)
        body = serialize(build(spec))
        if args.write:
            (ROOT / spec["output"]["path"]).write_bytes(body)
        print(f"deficit-prestiti: {len(body)} byte, sha256 {sha256(body)}")
    except (DeficitError, FileNotFoundError, KeyError) as error:
        print(f"deficit-prestiti: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
