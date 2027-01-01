#!/usr/bin/env python3
"""Tempi, cause aperte e arretrato di tribunali, corti d'appello e Cassazione.

Input: three workbooks of the Ministry of Justice (statistics office): the PNRR
monitoring (closed, pending and old cases by office), the actual duration of the
civil cases closed each year, and the monthly civil flows of the tribunals.

Rules:
- days = pending at the end / closed in the period x days of the period (the
  "disposition time" of the Ministry). It estimates how long the office would
  take to close what is open, it is not the length of a trial;
- 2026 covers January-June only: 181 days, never read as a whole year;
- the days computed here must match, office by office, the ones that the
  Ministry prints in the same workbook;
- civil and criminal cases, and the three kinds of office, are never summed;
- targets exist only for some years: elsewhere they are missing (null), not zero;
- monthly flows: only the years marked as final. A cell without a figure is not
  a zero: it stays out of the sum and is counted.

The full payload is not versioned: only the receipt is committed.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import unicodedata
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any

import openpyxl

from comuni_riscossione import file_sha, serialize, sha256

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/tribunali.source.json"
DEFAULT_OUTPUT = GEN / "tribunali.json"
DEFAULT_RECEIPT = GEN / "tribunali.receipt.json"

PERIODS = [(str(year), str(year), 366 if year % 4 == 0 else 365) for year in range(2019, 2026)] + [("2026-S1", "Primo semestre 2026", 181)]
DAYS = {key: days for key, _, days in PERIODS}
KINDS = {"Tribunale": "tribunale", "Corte d'appello": "appello", "Cassazione": "cassazione"}
# The Ministry counts Sicily and Sardinia in "Sud" in this workbook.
AREAS = {"Nord-ovest": "Nord-ovest", "Nord-est": "Nord-est", "Centro": "Centro", "Sud": "Sud e Isole"}
PNRR_HEADER = ("Materia", "Anno", "Periodo", "Tipo ufficio", "Ripartizione", "Distretto", "Sede", "Definiti",
               "Pendenti a fine periodo", "Pendenti al 31/12/2019")
CIVIL_HEADER = (*PNRR_HEADER, "Arretrato", "Baseline obiettivo 2024", "Pendenti per obiettivo 2024", "Baseline obiettivo 2026",
                "Pendenti per obiettivo 2026")
DURATION_HEADER = ("Ripartizione", "Distretto", "Tipo ufficio", "Sede", "Livello di aggregazione", "Materia", "Anno", "Definiti",
                   "Durata media in giorni", "Durata media in anni")
FLOW_HEADER = ("Fonte", "Tipo ufficio", "Anno", "Mese", "AnnoMese", "Distretto", "Sede", "Materia", "Iscritti", "Definiti", "Area", "Dati")
MATTERS = ["Civile ordinario", "Lavoro", "Previdenza", "Volontaria giurisdizione", "Procedimenti speciali", "Totale delle materie"]
FLOW_MATTERS = ["Affari contenziosi", "Lavoro", "Previdenza", "Procedimenti speciali sommari", "Volontaria giurisdizione"]
OFFICE_COLUMNS = ["id", "nome", "tipo", "distretto", "area", "regione", "x", "y"]
CIVIL_COLUMNS = ["ufficio", "periodo", "definiti", "pendenti", "giorni", "arretrato", "obiettivo2024", "residui2024", "obiettivo2026", "residui2026"]
CRIMINAL_COLUMNS = ["ufficio", "periodo", "definiti", "pendenti", "giorni"]
TOTAL_COLUMNS = ["ambito", "tipo", "materia", "periodo", "definiti", "pendenti", "giorni", "arretrato", "obiettivo2024", "residui2024",
                 "obiettivo2026", "residui2026"]
# One row per series: the lists follow "anni".
DURATION_COLUMNS = ["livello", "territorio", "tipo", "materia", "definiti", "giorni"]
FLOW_COLUMNS = ["ufficio", "materia", "arrivate", "chiuse", "mesiSenzaArrivate", "mesiSenzaChiuse"]
DURATION_YEARS = list(range(2014, 2026))
FLOW_YEARS = list(range(2019, 2026))


class TribunaliError(ValueError):
    pass


# ── Pure steps (unit tested) ────────────────────────────────────────────────

def key(name: str) -> str:
    return re.sub(r"[^a-z]+", "-", unicodedata.normalize("NFD", name.strip()).encode("ascii", "ignore").decode().lower()).strip("-")


def office_id(kind: str, seat: str | None) -> str:
    return "cassazione" if kind == "cassazione" else f"{kind}-{key(seat or '')}"


def days(pending: int, closed: int, period: str) -> float | None:
    """No closed case: the ratio does not exist."""
    return round(pending / closed * DAYS[period], 1) if closed else None


def count(value: Any, label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise TribunaliError(f"{label}: numero di procedimenti non valido ({value!r})")
    return value


def optional(value: Any, label: str) -> int | None:
    return None if value is None else count(value, label)


def period_of(year: Any, name: Any) -> str:
    found = {(2026, "Primo semestre"): "2026-S1"}.get((year, name)) or (str(year) if name == "Intero anno" else None)
    if found not in DAYS:
        raise TribunaliError(f"periodo non riconosciuto: {year} {name}")
    return found


def monitoring(rows: list[tuple[Any, ...]], civil: bool) -> tuple[dict[str, tuple[Any, ...]], dict[tuple[str, str], dict[str, Any]]]:
    """Offices and figures by (office, period) from one sheet of the PNRR workbook."""
    header = CIVIL_HEADER if civil else PNRR_HEADER
    if tuple(rows[0][: len(header)]) != header:
        raise TribunaliError("monitoraggio PNRR: intestazione diversa da quella attesa")
    offices: dict[str, tuple[Any, ...]] = {}
    out: dict[tuple[str, str], dict[str, Any]] = {}
    for row in rows[1:]:
        if row[0] is None:
            continue
        kind, period = KINDS.get(row[3]), period_of(row[1], row[2])
        if kind is None or row[0] != ("Civile" if civil else "Penale"):
            raise TribunaliError(f"riga non riconosciuta: {row[:7]}")
        office = office_id(kind, row[6])
        label = f"{office} {period}"
        if (office, period) in out:
            raise TribunaliError(f"{label}: riga doppia")
        if offices.setdefault(office, (kind, row[6], row[5], row[4])) != (kind, row[6], row[5], row[4]):
            raise TribunaliError(f"{office}: distretto o ripartizione cambiano negli anni")
        closed, pending = count(row[7], label), count(row[8], label)
        item: dict[str, Any] = {"definiti": closed, "pendenti": pending, "giorni": days(pending, closed, period)}
        if civil:
            item |= {name: optional(row[10 + i], label) for i, name in enumerate(CIVIL_COLUMNS[5:])}
            for year in ("2024", "2026"):
                base, left = item[f"obiettivo{year}"], item[f"residui{year}"]
                if (base is None) != (left is None) or (base is not None and left > base):
                    raise TribunaliError(f"{label}: residui dell'obiettivo {year} non coerenti")
        out[office, period] = item
    periods = [period for period, *_ in PERIODS]
    if set(out) != {(office, period) for office in offices for period in periods}:
        raise TribunaliError("monitoraggio PNRR: mancano uffici in qualche periodo")
    return offices, out


def total(items: list[dict[str, Any]], period: str) -> dict[str, Any]:
    """Sum of offices: a measure missing for one of them is missing for the sum."""
    out: dict[str, Any] = {}
    for name in ["definiti", "pendenti", *CIVIL_COLUMNS[5:]]:
        values = [item.get(name) for item in items]
        out[name] = None if any(value is None for value in values) else sum(values)  # type: ignore[arg-type]
    return {**out, "giorni": days(out["pendenti"], out["definiti"], period)}


def durations(rows: list[tuple[Any, ...]], offices: set[str]) -> list[list[Any]]:
    if tuple(rows[0][: len(DURATION_HEADER)]) != DURATION_HEADER:
        raise TribunaliError("durata effettiva: intestazione diversa da quella attesa")
    series: dict[tuple[str, str, str, str], dict[int, tuple[int, float]]] = defaultdict(dict)
    for row in rows[1:]:
        if row[0] is None and row[2] is None:
            continue
        kind, level, seat = KINDS[row[2]], row[4], row[3].strip()
        if level == "Nazionale":
            place, scope = "Italia", "Italia"
        elif seat == "Totale":
            place, scope = row[1].strip(), "distretto"
        else:
            place, scope = office_id(kind, seat), "ufficio"
            if place not in offices:
                raise TribunaliError(f"durata effettiva: ufficio sconosciuto {seat}")
        value = row[8]
        if row[5] not in MATTERS or not isinstance(value, (int, float)) or value < 0:
            raise TribunaliError(f"durata effettiva: riga non valida {row}")
        own = series[scope, place, kind, row[5]]
        if row[6] in own:
            raise TribunaliError(f"durata effettiva: riga doppia {place} {row[5]} {row[6]}")
        own[row[6]] = (count(row[7], f"{place} {row[6]}"), round(value, 3))
    if gaps := [name for name, own in series.items() if sorted(own) != DURATION_YEARS]:
        raise TribunaliError(f"durata effettiva: anni mancanti per {gaps[:3]}")
    order = {"Italia": 0, "distretto": 1, "ufficio": 2}
    return [[*name, [own[y][0] for y in DURATION_YEARS], [own[y][1] for y in DURATION_YEARS]]
            for name, own in sorted(series.items(), key=lambda kv: (order[kv[0][0]], kv[0][2], kv[0][1], MATTERS.index(kv[0][3])))]


def flows(rows: list[tuple[Any, ...]], offices: set[str]) -> list[list[Any]]:
    """Yearly sums of the final months of the contentious and non-contentious register (SICID)."""
    if tuple(rows[0][: len(FLOW_HEADER)]) != FLOW_HEADER:
        raise TribunaliError("flussi mensili: intestazione diversa da quella attesa")
    sums: dict[tuple[str, str, int], list[int]] = defaultdict(lambda: [0, 0, 0, 0])
    seen: set[tuple[str, str, str]] = set()
    for row in rows[1:]:
        if row[0] != "SICID" or row[11] != "Consolidati":
            continue
        office = office_id("tribunale", row[6])
        if office not in offices or row[7] not in FLOW_MATTERS:
            raise TribunaliError(f"flussi mensili: riga non riconosciuta {row[:8]}")
        if (office, row[7], row[4]) in seen:
            raise TribunaliError(f"flussi mensili: mese doppio {row[:8]}")
        seen.add((office, row[7], row[4]))
        own = sums[office, row[7], int(row[2])]
        for i, cell in enumerate(row[8:10]):
            # Some figures are written as text ("0"); an empty cell is a missing figure.
            if cell in (None, "", "None"):
                own[2 + i] += 1
            else:
                own[i] += count(int(cell), f"{office} {row[4]}")
    if years := {year for *_, year in sums} - set(FLOW_YEARS):
        raise TribunaliError(f"flussi mensili: anni nuovi da aggiungere {sorted(years)}")
    out = []
    for office, matter in sorted({k[:2] for k in sums}, key=lambda k: (k[0], FLOW_MATTERS.index(k[1]))):
        years = [sums.get((office, matter, year)) for year in FLOW_YEARS]
        if any(year is None for year in years):
            raise TribunaliError(f"flussi mensili: anno mancante per {office}, {matter}")
        out.append([office, matter, *([year[i] for year in years] for i in range(4))])  # type: ignore[index]
    return out


def printed(rows: list[tuple[Any, ...]], kind: str) -> dict[tuple[str, str, str], tuple[int, float]]:
    """Pending and days as the Ministry prints them: (office, matter, period) -> values."""
    at = 0 if kind == "cassazione" else 1
    layout = {"civile": (1, 10), "penale": (19, 28)} if kind == "cassazione" else {"civile": (2, 11), "penale": (30, 39)}
    out = {}
    for row in rows[4:]:
        if not row[at] or row[0] == "Totale nazionale":
            continue
        for matter, (pending, first) in layout.items():
            for i, (period, *_) in enumerate(PERIODS):
                out[office_id(kind, row[at]), matter, period] = (row[pending + i], row[first + i])
    return out


def compose(spec: dict[str, Any], points: dict[str, dict[str, Any]], civil_rows: list[tuple[Any, ...]], criminal_rows: list[tuple[Any, ...]],
            official: dict[tuple[str, str, str], tuple[int, float]], duration_rows: list[tuple[Any, ...]],
            flow_rows: list[tuple[Any, ...]]) -> dict[str, Any]:
    """The payload from sheets already read: used by the build and, with invented offices, by the tests."""
    offices, civil = monitoring(civil_rows, True)
    others, criminal = monitoring(criminal_rows, False)
    if offices != others:
        raise TribunaliError("civile e penale non hanno gli stessi uffici")
    for label, kind in KINDS.items():
        if (found := sum(own[0] == kind for own in offices.values())) != spec["expected"][label]:
            raise TribunaliError(f"{label}: attesi {spec['expected'][label]} uffici, trovati {found}")
    reconcile(civil, criminal, official)

    rows = []
    for office, (kind, seat, district, area) in offices.items():
        point = points.get(key(seat)) if seat else None
        if kind != "cassazione" and (point is None or area not in AREAS or not district):
            raise TribunaliError(f"{seat}: sede senza coordinate, distretto o ripartizione")
        rows.append([office, "Corte di cassazione" if point is None else point["sede"], kind, district, AREAS.get(area),
                     *((point["regione"], point["x"], point["y"]) if point else (None, None, None))])
    rows.sort(key=lambda r: (list(KINDS.values()).index(r[2]), key(r[1])))
    order = [row[0] for row in rows]

    totals = []
    for kind in KINDS.values():
        own = [row for row in rows if row[2] == kind]
        for scope in ["Italia", *([] if kind == "cassazione" else AREAS.values())]:
            names = [row[0] for row in own if scope in ("Italia", row[4])]
            for matter, figures in (("civile", civil), ("penale", criminal)):
                for period, *_ in PERIODS:
                    if names:
                        item = total([figures[name, period] for name in names], period)
                        totals.append([scope, kind, matter, period, *(item[name] for name in TOTAL_COLUMNS[4:])])

    known = set(order)
    return {
        "schemaVersion": 1, "datasetId": "tribunali", "version": spec["version"], "observedAt": spec["observedAt"],
        "periodi": [{"id": period, "nome": name, "giorni": length} for period, name, length in PERIODS],
        "uffici": {"columns": OFFICE_COLUMNS, "rows": rows},
        "civile": {"columns": CIVIL_COLUMNS, "rows": [[o, p, *(civil[o, p][c] for c in CIVIL_COLUMNS[2:])] for o in order for p, *_ in PERIODS]},
        "penale": {"columns": CRIMINAL_COLUMNS, "rows": [[o, p, *(criminal[o, p][c] for c in CRIMINAL_COLUMNS[2:])] for o in order for p, *_ in PERIODS]},
        "totali": {"columns": TOTAL_COLUMNS, "rows": totals},
        "durataEffettiva": {"anni": DURATION_YEARS, "columns": DURATION_COLUMNS, "rows": durations(duration_rows, known)},
        "flussi": {"anni": FLOW_YEARS, "columns": FLOW_COLUMNS, "rows": flows(flow_rows, known)},
        "fonti": [{"id": name, "nome": entry["label"], "ente": "Ministero della Giustizia", "url": entry["page"], "file": entry["url"],
                   "periodo": entry["period"], "sha256": entry["sha256"]} for name, entry in spec["files"].items()],
        "condizioni": spec["legalNotice"],
    }


def reconcile(civil: dict[tuple[str, str], dict[str, Any]], criminal: dict[tuple[str, str], dict[str, Any]],
              official: dict[tuple[str, str, str], tuple[int, float]]) -> None:
    figures = {(o, matter, p): item for matter, own in (("civile", civil), ("penale", criminal)) for (o, p), item in own.items()}
    if set(figures) != set(official):
        raise TribunaliError("gli uffici non coincidono con le tavole degli indicatori del Ministero")
    for where, item in figures.items():
        pending, length = official[where]
        if item["pendenti"] != pending or (item["giorni"] is None) != (length is None) or (length is not None and abs(item["giorni"] - length) > 0.051):
            raise TribunaliError(f"{' '.join(where)}: {item['pendenti']} pendenti e {item['giorni']} giorni, il Ministero scrive {pending} e {length}")


# ── Build ───────────────────────────────────────────────────────────────────

def locked(entry: dict[str, Any], label: str) -> Path:
    path = ROOT / entry["path"]
    if not path.exists():
        raise TribunaliError(f"{label}: manca {entry['path']} (usa --fetch)")
    if path.stat().st_size != entry["bytes"] or file_sha(path) != entry["sha256"]:
        raise TribunaliError(f"{label}: il file non corrisponde al source lock")
    return path


def fetch(entries: dict[str, dict[str, Any]]) -> None:
    for label, entry in entries.items():
        target = ROOT / entry["path"]
        if not target.exists() or file_sha(target) != entry["sha256"]:
            target.parent.mkdir(parents=True, exist_ok=True)
            request = urllib.request.Request(entry["url"], headers={"User-Agent": "DVNS-ETL/1.0"})
            partial = target.with_suffix(".part")
            with urllib.request.urlopen(request, timeout=120) as response, partial.open("wb") as out:  # noqa: S310
                while chunk := response.read(1 << 20):
                    out.write(chunk)
            partial.replace(target)
        locked(entry, label)


def sheets(path: Path, *names: str) -> list[list[tuple[Any, ...]]]:
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    return [list(book[name].iter_rows(values_only=True)) for name in names]


def read_points(path: Path) -> dict[str, dict[str, Any]]:
    with path.open(encoding="utf-8", newline="") as stream:
        return {key(row["sede"]): {**row, "x": float(row["x"]), "y": float(row["y"])} for row in csv.DictReader(stream)}


def build(spec: dict[str, Any]) -> dict[str, Any]:
    files = spec["files"]
    civil, criminal, first, appeal, supreme = sheets(
        locked(files["pnrr"], "monitoraggio PNRR"), "Civile", "Penale", "Indicatori tribunali", "Indicatori corti appello", "Indicatori Cassazione")
    [duration] = sheets(locked(files["durata"], "durata effettiva"), "data")
    [flow] = sheets(locked(files["flussi"], "flussi mensili"), "DATA")
    official = {**printed(first, "tribunale"), **printed(appeal, "appello"), **printed(supreme, "cassazione")}
    return compose(spec, read_points(ROOT / spec["points"]), civil, criminal, official, duration, flow)


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--fetch", action="store_true", help="scarica le fonti in .cache e le verifica")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    if args.write and not re.fullmatch(r"[0-9a-f]{40}", args.code_sha or ""):
        print("tribunali: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
        return 1
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    try:
        if args.fetch:
            fetch(spec["files"])
        payload = serialize(data := build(spec))
    except TribunaliError as error:
        print(f"tribunali: {error}", file=sys.stderr)
        return 1
    if args.write:
        DEFAULT_OUTPUT.write_bytes(payload)
        DEFAULT_RECEIPT.write_text(json.dumps({
            "schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha,
            "sourceSha256": sha256(payload), "sourceBytes": len(payload), "version": spec["version"],
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    counts = {name: len(data[name]["rows"]) for name in ("uffici", "civile", "penale", "totali", "durataEffettiva", "flussi")}
    print(f"tribunali: {counts}; payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
