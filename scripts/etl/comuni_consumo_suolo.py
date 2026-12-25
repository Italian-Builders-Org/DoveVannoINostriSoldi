#!/usr/bin/env python3
"""Consumo di suolo nei Comuni, incrociato con popolazione e permessi di costruire.

Input: two tables of the ISTAT system "A misura di Comune" (share of consumed
soil, computed by ISPRA, and residents at 31 December, both on the borders of
31.12.2024), the ISTAT municipality list of the repository, and the revenue by
category of the rendiconti published on OpenBDAP (the same pinned files of
comuni_riscossione.py).

Rules:
- the change is measured only between 2015 and 2023. The 2024 shares come from a
  later ISPRA edition that recomputed the whole series: against 2023 they would
  show thousands of hectares that nobody restored. 2024 gives the level only;
- hectares = share x surface of the Comune. Shares up to 2023 have two decimals,
  so a change under about 0.01 points is not visible;
- Comuni that gave or received a new Comune have no comparable population;
- building permits: title 04, type 0500, category 01, assessed amounts. A Comune
  without that line is missing (null), never zero. permitsIfZero says how much
  the means would move if a delivered rendiconto without the line were a zero;
- merged Comuni are summed on today's borders.

The full payload is not versioned: only the receipt is committed.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sys
import urllib.request
import zipfile
from pathlib import Path
from typing import Any, TextIO

import openpyxl

from comuni_riscossione import BAND_LABELS, EXPECTED_HEADER, REGION_NAMES, amount, band, csv_member, file_sha, serialize, sha256

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/comuni-consumo-suolo.source.json"
DEFAULT_OUTPUT = GEN / "comuni-consumo-suolo.json"
DEFAULT_RECEIPT = GEN / "comuni-consumo-suolo.receipt.json"

GROUPS = {
    "calaAumenta": "Abitanti in calo, suolo consumato in aumento",
    "calaAltro": "Abitanti in calo, suolo consumato fermo o in calo",
    "cresceAumenta": "Abitanti stabili o in aumento, suolo consumato in aumento",
    "cresceAltro": "Abitanti stabili o in aumento, suolo consumato fermo o in calo",
    "nonConfrontabile": "Confini cambiati",
}
COLUMNS = ["istat", "name", "regionCode", "ettari", "abitanti2015", "abitanti2023", "abitanti2024", "quote", "permessi", "gruppo"]
# Published shares have two decimals: hectares rebuilt from them can move a region by a hundredth.
TOLERANCE = 0.02
PERMITS = ("04", "0500", "01")


class SuoloError(ValueError):
    pass


# ── Pure steps (unit tested) ────────────────────────────────────────────────

def read_permits(stream: TextIO, year: int) -> tuple[dict[str, float], set[str]]:
    """Assessed building permits by Comune, and the Comuni that delivered the rendiconto at all."""
    rows = csv.reader(stream, delimiter=";")
    if tuple(cell.strip() for cell in next(rows, []))[: len(EXPECTED_HEADER)] != EXPECTED_HEADER:
        raise SuoloError(f"{year}: intestazione del file diversa da quella attesa")
    values: dict[str, float] = {}
    delivered: set[str] = set()
    for row in rows:
        if not row or row[1] != "ELCOMU":
            continue
        if row[0] != str(year):
            raise SuoloError(f"{year}: riga dell'esercizio {row[0]}")
        istat = row[11].zfill(3) + row[13].zfill(3)
        delivered.add(istat)
        if (row[15], row[17], row[19]) == PERMITS:
            values[istat] = values.get(istat, 0.0) + amount(row[21])
    return values, delivered


def link(old: list[list[Any]], new: list[list[Any]], mergers: dict[str, str]) -> dict[str, str]:
    """2024 code -> today's code: by tax code, then by unchanged code, then by the reviewed list of mergers."""
    by_tax = {row[1]: row[0] for row in new if row[1]}
    codes = {row[0] for row in new}
    out = {}
    for row in old:
        target = by_tax.get(row[1]) if row[1] else None
        target = target or mergers.get(row[0]) or (row[0] if row[0] in codes else None)
        if target not in codes:
            raise SuoloError(f"{row[3]} ({row[0]}): manca nell'elenco attuale e non è tra le fusioni note")
        out[row[0]] = target
    if set(out.values()) != codes:
        raise SuoloError(f"Comuni attuali senza dati: {sorted(codes - set(out.values()))}")
    return out


def group(soil: list[float], start: int | None, end: int | None, first: int, last: int) -> str:
    if start is None or end is None:
        return "nonConfrontabile"
    return ("cala" if end < start else "cresce") + ("Aumenta" if round(soil[last] - soil[first], 2) > 0 else "Altro")


def block(comuni: list[dict[str, Any]], span: tuple[int, int]) -> dict[str, Any]:
    first, last = span
    area = sum(c["ettari"] for c in comuni)
    known = [c for c in comuni if c["abitanti2015"] is not None]
    paying = [c for c in comuni if c["media"] is not None]
    return {
        "comuni": len(comuni), "ettari": round(area, 1),
        "ettariConsumati": round(sum(c["ettari"] * c["quote"][-1] / 100 for c in comuni), 1),
        "ettariAggiunti": round(sum(c["ettari"] * (c["quote"][last] - c["quote"][first]) / 100 for c in comuni), 1),
        "abitantiInizio": sum(c["abitanti2015"] for c in known), "abitantiFine": sum(c["abitanti2023"] for c in known),
        "abitanti": sum(c["abitanti2024"] for c in comuni),
        "permessi": {"comuni": len(paying), "euro": round(sum(c["media"] for c in paying)), "abitanti": sum(c["abitanti2024"] for c in paying)},
        "calaAumenta": sum(c["gruppo"] == "calaAumenta" for c in comuni), "confrontabili": len(known),
    }


def if_zero(comuni: list[dict[str, Any]], delivered: dict[int, set[str]]) -> dict[str, Any]:
    """The two means of the study with a delivered rendiconto without the line counted as zero euro."""
    out: dict[str, Any] = {"neverDelivered": sum(not any(c["istat"] in own for own in delivered.values()) for c in comuni)}
    for key in ("calaAumenta", "cresceAumenta"):
        euro, own = 0.0, []
        for c in (c for c in comuni if c["gruppo"] == key):
            values = [value if value is not None else 0.0 for value, year in zip(c["permessi"], sorted(delivered))
                      if value is not None or c["istat"] in delivered[year]]
            if values:
                euro += sum(values) / len(values)
                own.append(c["abitanti2024"])
        out[key] = {"comuni": len(own), "euro": round(euro), "abitanti": sum(own)}
    return out


def compose(spec: dict[str, Any], old: list[list[Any]], new: list[list[Any]], soil: dict[str, list[float]], official: dict[str, Any],
            population: dict[str, dict[int, int | None]], permits: dict[int, dict[str, float]],
            delivered: dict[int, set[str]]) -> dict[str, Any]:
    """The payload from inputs already read: used by the build and, with a small sample, by the tests."""
    years = spec["soilYears"]
    start, end = spec["change"]
    span = (years.index(start), years.index(end))
    codes = {row[0] for row in old}
    if set(soil) != codes or set(population) != codes:
        raise SuoloError("le tavole ISTAT e l'elenco dei Comuni non combaciano")
    if len(new) != spec["expectedComuni"]:
        raise SuoloError(f"attesi {spec['expectedComuni']} Comuni, trovati {len(new)}")
    target = link(old, new, spec["mergers"])
    parts: dict[str, list[list[Any]]] = {row[0]: [] for row in new}
    for row in old:
        parts[target[row[0]]].append(row)
    for year, values in permits.items():
        if outside := sorted(set(values) - set(parts)):
            raise SuoloError(f"{year}: rendiconti di Comuni fuori dall'elenco ISTAT: {outside}")

    changed = set(spec["boundaryChanges"])
    comuni = []
    for row in new:
        istat, own = row[0], parts[row[0]]
        area = sum(part[4] for part in own)
        quote = [soil[own[0][0]][i] if len(own) == 1 else round(sum(part[4] * soil[part[0]][i] for part in own) / area, 2) for i in range(len(years))]
        def residents(year: int) -> int | None:
            values = [population[part[0]].get(year) for part in own]
            return None if any(v is None for v in values) else sum(values)  # type: ignore[arg-type]
        first, last, latest = residents(start), residents(end), residents(2024)
        if latest is None or last is None:
            raise SuoloError(f"{row[3]}: popolazione mancante")
        if changed & {part[0] for part in own}:
            first = None
        elif first is None:
            raise SuoloError(f"{row[3]}: popolazione {start} mancante senza un cambio di confini noto")
        amounts = [permits[year].get(istat) for year in sorted(permits)]
        amounts = [None if value is None else round(value, 2) for value in amounts]
        present = [value for value in amounts if value is not None]
        if any(value < 0 for value in present):
            raise SuoloError(f"{row[3]}: permessi di costruire negativi")
        comuni.append({
            "istat": istat, "name": row[3], "regionCode": row[2], "ettari": round(area / 10_000, 2), "abitanti2015": first,
            "abitanti2023": last, "abitanti2024": latest, "quote": quote, "permessi": amounts,
            "gruppo": group(quote, first, last, *span), "media": sum(present) / len(present) if present else None,
        })

    regions = {code: [c for c in comuni if c["regionCode"] == code] for code in REGION_NAMES}
    data = {
        "schemaVersion": 1, "datasetId": "comuni-consumo-suolo", "version": spec["version"], "observedAt": spec["observedAt"],
        "soilYears": years, "change": spec["change"], "permitYears": sorted(permits),
        "national": block(comuni, span),
        "annual": [{"year": years[i], "ettari": round(sum(c["ettari"] * (c["quote"][i] - c["quote"][i - 1]) / 100 for c in comuni), 1)}
                   for i in range(span[0] + 1, span[1] + 1)],
        "groups": [{"id": key, "name": label, **block([c for c in comuni if c["gruppo"] == key], span)} for key, label in GROUPS.items()],
        "permitsIfZero": if_zero(comuni, delivered),
        "byRegion": [{"code": code, "name": REGION_NAMES[code], **block(own, span)} for code, own in regions.items() if own],
        "byBand": [{"name": label, **block([c for c in comuni if band(c["abitanti2024"]) == i], span)} for i, label in enumerate(BAND_LABELS)],
        "comuni": {"columns": COLUMNS, "rows": [[c[key] for key in COLUMNS] for c in comuni]},
        "sources": [
            {"id": "suolo", "label": "Consumo di suolo per Comune 2015-2024, tavola 9.1", "owner": "ISPRA, pubblicato da ISTAT", "url": spec["catalogUrl"],
             "sha256": spec["soil"]["sha256"]},
            {"id": "popolazione", "label": "Popolazione residente al 31 dicembre, tavola 1.1", "owner": "ISTAT", "url": spec["catalogUrl"],
             "sha256": spec["population"]["sha256"]},
            {"id": "superficie", "label": "Elenco e superficie dei Comuni", "owner": "ISTAT", "url": spec["geography"]["url"], "sha256": None},
            *[{"id": f"rendiconto-{year}", "label": f"Rendiconti dei Comuni {year}, entrate per categoria",
               "owner": "MEF, Ragioneria generale dello Stato (OpenBDAP)", "url": entry["url"], "sha256": entry["sha256"]}
              for year, entry in spec.get("permits", {}).items()],
        ],
    }
    reconcile(data, comuni, regions, official)
    return data


def reconcile(data: dict[str, Any], comuni: list[dict[str, Any]], regions: dict[str, list[dict[str, Any]]], official: dict[str, Any]) -> None:
    """Hectares rebuilt from the Comuni must return the shares that ISTAT publishes for Italy and for every Region."""
    for label, own, expected in [("Italia", comuni, official["national"])] + [
            (REGION_NAMES[code], own, official["regions"][code]) for code, own in regions.items() if own]:
        area = sum(c["ettari"] for c in own)
        for i, year in enumerate(data["soilYears"]):
            share = sum(c["ettari"] * c["quote"][i] for c in own) / area
            if abs(share - expected[i]) > TOLERANCE:
                raise SuoloError(f"{label} {year}: suolo consumato {share:.3f}%, ISTAT pubblica {expected[i]:.3f}%")
    for label in ("groups", "byRegion", "byBand"):
        if sum(item["comuni"] for item in data[label]) != data["national"]["comuni"]:
            raise SuoloError(f"{label}: numero di Comuni diverso dal nazionale")


# ── Build ───────────────────────────────────────────────────────────────────

def locked(entry: dict[str, Any], label: str) -> Path:
    path = ROOT / entry["path"]
    if not path.exists():
        raise SuoloError(f"{label}: manca {entry['path']} (usa --fetch)")
    if file_sha(path) != entry["sha256"]:
        raise SuoloError(f"{label}: il file non corrisponde al source lock")
    return path


def fetch(entries: list[dict[str, Any]]) -> None:
    for entry in entries:
        target = ROOT / entry["path"]
        if target.exists() and file_sha(target) == entry["sha256"]:
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(entry["url"], headers={"User-Agent": "DVNS-ETL/1.0"})
        partial = target.with_suffix(".part")
        with urllib.request.urlopen(request, timeout=120) as response, partial.open("wb") as out:  # noqa: S310
            while chunk := response.read(1 << 20):
                out.write(chunk)
        partial.replace(target)
        locked(entry, entry["path"])


def sheet(path: Path, name: str, title: str) -> list[tuple[Any, ...]]:
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    rows = list(book[name].iter_rows(values_only=True))
    if not str(rows[0][0]).startswith(title):
        raise SuoloError(f"{name}: titolo della tavola diverso da quello atteso")
    return rows


def read_soil(path: Path, years: list[int]) -> tuple[dict[str, list[float]], dict[str, Any]]:
    rows = sheet(path, "Tav. 9.1 Comuni", "Tavola 9.1 - Consumo di suolo per comune")
    if [int(cell) for cell in rows[3][7:17]] != years:
        raise SuoloError("tavola 9.1: anni diversi da quelli attesi")
    soil = {}
    for row in rows[4:]:
        if not row[6]:
            continue
        values = [float(cell) for cell in row[7:17]]
        if not all(0 <= value <= 100 for value in values):
            raise SuoloError(f"{row[5]}: quota di suolo fuori scala")
        soil[row[6]] = values
    rows = sheet(path, "Tav. 9.2 Province e regioni", "Tavola 9.2 - Consumo di suolo per provincia e regione")
    regions = {row[1]: [float(cell) for cell in row[4:14]] for row in rows[4:] if row[3] == "TOTALE"}
    national = [[float(cell) for cell in row[4:14]] for row in rows if "TOTALE ITALIA" in row[:4]]
    if len(national) != 1 or set(regions) != set(REGION_NAMES):
        raise SuoloError("tavola 9.2: totali non trovati")
    return soil, {"national": national[0], "regions": regions}


def read_population(path: Path) -> dict[str, dict[int, int | None]]:
    rows = sheet(path, "Tav. 1.1 Comuni", "Tavola 1.1 - Popolazione residente al 31 dicembre")
    columns = {int(cell): i + 2 for i, cell in enumerate(rows[3]) if i >= 7 and cell is not None}
    if any(rows[4][column] != "TOTALE" for column in columns.values()):
        raise SuoloError("tavola 1.1: colonne dei totali non riconosciute")
    return {row[6]: {year: row[column] if isinstance(row[column], int) else None for year, column in columns.items()} for row in rows[5:] if row[6]}


def build(spec: dict[str, Any]) -> dict[str, Any]:
    geography = json.loads(locked(spec["geography"], "ISTAT").read_text(encoding="utf-8"))["years"]
    old = next(item["rows"] for item in geography if item["year"] == spec["geography"]["boundaryYear"])
    soil, official = read_soil(locked(spec["soil"], "suolo"), spec["soilYears"])
    permits, delivered = {}, {}
    for year, entry in spec["permits"].items():
        with zipfile.ZipFile(locked(entry, year)) as archive, archive.open(csv_member(archive)) as raw:
            permits[int(year)], delivered[int(year)] = read_permits(io.TextIOWrapper(raw, encoding="latin-1", newline=""), int(year))
    return compose(spec, old, geography[-1]["rows"], soil, official, read_population(locked(spec["population"], "popolazione")), permits, delivered)


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--fetch", action="store_true", help="scarica le fonti in .cache e le verifica")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    if args.write and not re.fullmatch(r"[0-9a-f]{40}", args.code_sha or ""):
        print("comuni-consumo-suolo: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
        return 1
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    spec["permits"] = json.loads((ROOT / spec["rendiconti"]).read_text(encoding="utf-8"))["rendiconti"]
    try:
        if args.fetch:
            fetch([spec["soil"], spec["population"], *spec["permits"].values()])
        payload = serialize(data := build(spec))
    except SuoloError as error:
        print(f"comuni-consumo-suolo: {error}", file=sys.stderr)
        return 1
    if args.write:
        DEFAULT_OUTPUT.write_bytes(payload)
        DEFAULT_RECEIPT.write_text(json.dumps({
            "schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha,
            "sourceSha256": sha256(payload), "sourceBytes": len(payload), "version": spec["version"],
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"comuni-consumo-suolo: {len(data['comuni']['rows'])} Comuni; payload {len(payload)} byte, sha256 {sha256(payload)}")
    print(json.dumps({key: data[key] for key in ("national", "annual", "groups", "byBand")}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
