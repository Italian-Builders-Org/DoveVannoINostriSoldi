#!/usr/bin/env python3
"""Steel, PM10 and declared emissions of the ex Ilva of Taranto (issue #919).

Three measures that share only the year: steel output, from institutional or
company documents; yearly PM10 at two stations, from ARPA Puglia's daily data;
air emissions, as declared by the operator to the European register. Years
without a document stay empty and nothing is interpolated. No amount of money.

  --check           committed file against spec and contract (offline)
  --write           rebuild it from the locked inputs of the spec
"""

from __future__ import annotations

import argparse
import calendar
import csv
import io
import json
import re
import sys
from pathlib import Path
from typing import Any

from patrimoniale import PatrimonialeError, compact, read_locked, require_phrases, sha256, source_text

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/ex-ilva-ambiente.source.json"
FIRST_YEAR, LAST_YEAR = 1964, 2026
TONNES = {"t": 1e-6, "kt": 1e-3, "Mt": 1.0}
BASES = {"direct", "cited"}
MAX_STEEL_MT = 15
MAX_DAILY_PM10 = 1000
# Legislative Decree 155/2010, Annex XI: share of valid values behind a yearly mean.
MIN_COVERAGE = 0.9
STEELWORKS_PORTAL = "(2007001763)"
STEELWORKS_V16 = "IT.CAED/741231004.FACILITY"
METHODS = {"Estimated": "stimato", "Measured": "misurato", "Calculated": "calcolato"}


class AmbienteError(Exception):
    """An input, a quoted figure or the committed file does not match its lock or its contract."""


def load_spec(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def check_year(year: Any, label: str) -> int:
    if type(year) is not int or not FIRST_YEAR <= year <= LAST_YEAR:
        raise AmbienteError(f"{label}: anno non ammesso ({year!r})")
    return year


# ── Steel ────────────────────────────────────────────────────────────────


def number(text: str, style: str) -> float:
    clean = text.replace(",", "") if style == "us" else text.replace(".", "").replace(",", ".")
    if not re.fullmatch(r"\d+(\.\d+)?", clean):
        raise AmbienteError(f"numero non valido ({text!r})")
    return float(clean)


def steel_value(item: dict[str, Any]) -> dict[str, Any]:
    year = check_year(item.get("year"), "acciaio")
    if item.get("unit") not in TONNES:
        raise AmbienteError(f"acciaio {year}: unità non ammessa ({item.get('unit')})")
    if item.get("basis") not in BASES:
        raise AmbienteError(f"acciaio {year}: base non ammessa ({item.get('basis')})")
    if compact(item["valueText"]) not in compact(item["phrase"]):
        raise AmbienteError(f"acciaio {year}: il valore non è nella frase citata")
    mt = number(item["valueText"], item.get("format", "it")) * TONNES[item["unit"]]
    if abs(mt - item["mt"]) > 5e-4:
        raise AmbienteError(f"acciaio {year}: {item['mt']} Mt diverso da quello citato ({item['valueText']} {item['unit']})")
    if not 0 < mt <= MAX_STEEL_MT:
        raise AmbienteError(f"acciaio {year}: valore non ammesso ({mt})")
    return {"year": year, "mt": round(mt, 3), "measure": item["measure"], "basis": item["basis"], "sourceId": item["artefact"], "page": item["page"]}


def steel_series(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    values = sorted((steel_value(i) for i in items), key=lambda v: v["year"])
    for a, b in zip(values, values[1:]):
        if a["year"] == b["year"]:
            raise AmbienteError(f"acciaio: anno ripetuto ({a['year']})")
    return values


# ── Air ──────────────────────────────────────────────────────────────────


def days_in(year: int) -> int:
    return 366 if calendar.isleap(year) else 365


def yearly_pm10(body: str, year: int, station: dict[str, Any]) -> dict[str, Any] | None:
    label = f"PM10 {station['id']} {year}"
    reader = csv.DictReader(io.StringIO(body))
    if "valore_inquinante_misurato" not in (reader.fieldnames or []):
        raise AmbienteError(f"{label}: risposta inattesa")
    daily: dict[str, float] = {}
    for row in reader:
        day = row["data_di_misurazione"]
        if (
            row["id_station"] != station["stationId"]
            or row["denominazione"] != station["officialName"]
            or row["inquinante_misurato"] != "PM10"
            or row["unita_misura"] != "µg/m³"
            or not re.fullmatch(rf"{year}-\d\d-\d\d", day)
        ):
            raise AmbienteError(f"{label}: riga fuori perimetro ({day}, stazione {row['id_station']})")
        if row["valore_inquinante_misurato"] in ("null", ""):
            continue
        value = float(row["valore_inquinante_misurato"])
        if not 0 <= value <= MAX_DAILY_PM10:
            raise AmbienteError(f"{label}: valore non ammesso il {day} ({value})")
        # The service repeats the rows of some stations: equal repetitions count once.
        if daily.setdefault(day, value) != value:
            raise AmbienteError(f"{label}: due valori diversi per {day}")
    if not daily:
        return None
    return {"year": year, "mean": round(sum(daily.values()) / len(daily), 1), "days": len(daily)}


def station_series(bodies: dict[int, str], station: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    kept, short = [], []
    for year in sorted(bodies):
        value = yearly_pm10(bodies[year], year, station)
        if value is None:
            short.append({"year": year, "days": 0})
        elif str(year) in station.get("disputed", {}):
            short.append({"year": year, "days": value["days"], "reason": station["disputed"][str(year)]})
        elif value["days"] >= MIN_COVERAGE * days_in(year):
            kept.append(value)
        else:
            short.append({"year": year, "days": value["days"]})
    return kept, short


# ── Emissions ────────────────────────────────────────────────────────────


def portal_rows(body: str, pollutant: str) -> dict[int, tuple[float, str]]:
    rows: dict[int, tuple[float, str]] = {}
    # Two columns of the export share the name «Release Target»: they are read by position.
    for row in list(csv.reader(io.StringIO(body)))[1:]:
        if not row or STEELWORKS_PORTAL not in row[3] or row[0] != pollutant or row[1] != "AIR":
            continue
        year = check_year(int(row[2]), pollutant)
        if row[4] != "Kg" or row[5] not in METHODS:
            raise AmbienteError(f"{pollutant} {year}: unità o metodo inattesi ({row[4]}, {row[5]})")
        if year in rows:
            raise AmbienteError(f"{pollutant} {year}: dichiarazione ripetuta")
        rows[year] = (float(row[9]) if row[9].strip() else float(re.sub(r"\s", "", row[8])), METHODS[row[5]])
    return rows


def v16_rows(body: str, pollutant: str) -> dict[int, float]:
    rows: dict[int, float] = {}
    for row in csv.DictReader(io.StringIO(body)):
        if row["FacilityInspireId"] != STEELWORKS_V16 or row["TargetRelease"] != "AIR" or row["Pollutant"] != pollutant:
            continue
        year = check_year(int(row["reportingYear"]), pollutant)
        if year in rows:
            raise AmbienteError(f"{pollutant} {year}: dichiarazione ripetuta")
        rows[year] = float(row["Releases"])
    return rows


def emission_series(portal: str, v16: str, series: dict[str, Any]) -> list[dict[str, Any]]:
    """The dataset gives the values, the portal the method; where both have a year they must agree."""
    methods, dataset = portal_rows(portal, series["pollutant"]), v16_rows(v16, series["pollutant"])
    if not dataset:
        raise AmbienteError(f"{series['id']}: nessuna dichiarazione")
    for year, (kg, _) in methods.items():
        if year not in dataset or abs(dataset[year] - kg) > 0.005 * max(kg, 1e-9):
            raise AmbienteError(f"{series['id']} {year}: portale e dataset non coincidono ({kg}, {dataset.get(year)})")
    return [
        {"year": year, "value": round(dataset[year] / series["perUnitKg"], 3), "method": methods[year][1] if year in methods else None}
        for year in sorted(dataset)
    ]


# ── Build and contract ───────────────────────────────────────────────────


def text_of(spec: dict[str, Any], key: str) -> str:
    return read_locked(spec, key).decode("utf-8-sig")


def build(spec: dict[str, Any]) -> dict[str, Any]:
    texts: dict[str, str] = {}

    def require(key: str, phrase: str, label: str) -> None:
        if key not in texts:
            texts[key] = source_text(spec, key)
        require_phrases(texts[key], [phrase], label)

    for item in spec["steel"]["items"]:
        require(item["artefact"], item["phrase"], f"acciaio {item['year']}")
    for quote in spec["quotes"]:
        require(quote["artefact"], quote["phrase"], quote["id"])

    stations = []
    for station in spec["pm10"]["stations"]:
        bodies = {year: text_of(spec, f"arpa-{station['id']}-{year}") for year in range(spec["pm10"]["firstYear"], spec["pm10"]["lastYear"] + 1)}
        kept, short = station_series(bodies, station)
        stations.append({"id": station["id"], "name": station["name"], "values": kept, "short": short})

    v16 = text_of(spec, "eea-v16")
    data = {
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "money": None,
        "steel": {"unit": "Mt", "values": steel_series(spec["steel"]["items"])},
        "pm10": {"unit": "µg/m³", "minCoverage": MIN_COVERAGE, "limit": spec["pm10"]["limit"], "sourceId": "arpa", "stations": stations},
        "emissions": {
            "sourceId": "eprtr",
            "series": [
                {"id": s["id"], "label": s["label"], "unit": s["unit"], "values": emission_series(text_of(spec, f"eea-portal-{s['id']}"), v16, s)}
                for s in spec["emissions"]["series"]
            ],
        },
        "sources": spec["sources"],
    }
    validate(data)
    return data


def validate(data: dict[str, Any]) -> None:
    if data["money"] is not None:
        raise AmbienteError("questo dataset non contiene importi")
    sources = {s["id"] for s in data["sources"]}
    if len(sources) != len(data["sources"]):
        raise AmbienteError("fonte ripetuta")
    for source in data["sources"]:
        if not source["url"].startswith("https://") or not source["license"] or not source["label"]:
            raise AmbienteError(f"fonte incompleta ({source['id']})")
    steel, pm10, emissions = data["steel"]["values"], data["pm10"], data["emissions"]
    series = [("acciaio", steel), *((s["id"], s["values"]) for s in pm10["stations"]), *((s["id"], s["values"]) for s in emissions["series"])]
    for label, values in series:
        years = [check_year(v["year"], label) for v in values]
        if not years or years != sorted(set(years)):
            raise AmbienteError(f"{label}: anni assenti, ripetuti o non ordinati")
    cited = {pm10["sourceId"], pm10["limit"]["sourceId"], emissions["sourceId"], *(v["sourceId"] for v in steel)}
    if not cited <= sources:
        raise AmbienteError(f"fonti non dichiarate: {sorted(cited - sources)}")
    if any(v["basis"] not in BASES or not 0 < v["mt"] <= MAX_STEEL_MT for v in steel):
        raise AmbienteError("acciaio: valore o base non ammessi")
    for station in pm10["stations"]:
        if any(v["days"] < MIN_COVERAGE * days_in(v["year"]) or not 0 < v["mean"] < 200 for v in station["values"]):
            raise AmbienteError(f"{station['id']}: media senza copertura o non ammessa")
    if any(v["value"] < 0 for s in emissions["series"] for v in s["values"]):
        raise AmbienteError("emissione negativa")


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def check(spec: dict[str, Any]) -> None:
    body = (ROOT / spec["output"]["path"]).read_bytes()
    if len(body) != spec["output"]["bytes"] or sha256(body) != spec["output"]["sha256"]:
        raise AmbienteError("file: byte o SHA-256 diversi dalla specifica")
    validate(json.loads(body))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    spec = load_spec(args.spec)
    try:
        if args.check:
            check(spec)
            print("ex-ilva-ambiente: file conforme")
            return 0
        body = serialize(build(spec))
        if args.write:
            (ROOT / spec["output"]["path"]).write_bytes(body)
        print(f"ex-ilva-ambiente: {len(body)} byte, sha256 {sha256(body)}")
    except (AmbienteError, PatrimonialeError, FileNotFoundError) as error:
        print(f"ex-ilva-ambiente: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
