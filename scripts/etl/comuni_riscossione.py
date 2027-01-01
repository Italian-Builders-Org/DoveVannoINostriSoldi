#!/usr/bin/env python3
"""IMU, TARI e multe: quanto i Comuni incassano nell'anno di ciò che accertano (OpenBDAP).

Input: "Allegato d - Entrate per Categorie" of the rendiconti published by
MEF-RGS on OpenBDAP (one zip per year, pinned by bytes and SHA-256), the ISTAT
municipality list of the repository, the official list of Comuni in dissesto or
riequilibrio of the comuni-dissesto payload (pinned by content).

Rules:
- rate = collections of the year (conto competenza) / assessments of the year.
  Collections on arrears (conto residui) are kept apart, never in the rate;
- TARI adds categories 51 and 61 of type 0101: Comuni use one or the other;
- fines are title 03, type 0200, categories 01-04. The same type code exists in
  other titles, so the title is always checked;
- a voice with no positive assessment is missing (null), never zero; a Comune
  without rendiconto is counted as missing;
- the total sums the voices present in each rendiconto; its median uses only
  the Comuni with all three.

The full payload is not versioned: only the receipt is committed.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import statistics
import sys
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Any, Iterable, TextIO

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/comuni-riscossione.source.json"
DEFAULT_OUTPUT = GEN / "comuni-riscossione.json"
DEFAULT_RECEIPT = GEN / "comuni-riscossione.receipt.json"

VOICES = ("imu", "tari", "multe")
STATES = ("ordinario", "riequilibrio", "dissesto")
AREAS = ("Nord-Ovest", "Nord-Est", "Centro", "Sud", "Isole")
AREA_BY_REGION = {
    **dict.fromkeys(("01", "02", "03", "07"), "Nord-Ovest"), **dict.fromkeys(("04", "05", "06", "08"), "Nord-Est"),
    **dict.fromkeys(("09", "10", "11", "12"), "Centro"), **dict.fromkeys(("13", "14", "15", "16", "17", "18"), "Sud"),
    **dict.fromkeys(("19", "20"), "Isole"),
}
REGION_NAMES = {
    "01": "Piemonte", "02": "Valle d'Aosta", "03": "Lombardia", "04": "Trentino-Alto Adige", "05": "Veneto",
    "06": "Friuli-Venezia Giulia", "07": "Liguria", "08": "Emilia-Romagna", "09": "Toscana", "10": "Umbria",
    "11": "Marche", "12": "Lazio", "13": "Abruzzo", "14": "Molise", "15": "Campania", "16": "Puglia",
    "17": "Basilicata", "18": "Calabria", "19": "Sicilia", "20": "Sardegna",
}
BAND_STARTS = (0, 1_000, 5_000, 20_000, 50_000, 100_000)
BAND_LABELS = ("Meno di 1.000", "1.000-4.999", "5.000-19.999", "20.000-49.999", "50.000-99.999", "100.000 e oltre")

EXPECTED_HEADER = (
    "Esercizio Finanziario", "Codice Tipologia Soggetto", "Descrizione Tipologia Soggetto", "Codice BDAP",
    "Denominazione Soggetto", "CF Soggetto", "Data Cessazione Soggetto", "Codice Zona Geografica",
    "Descrizione Zona Geografica", "Codice Regione", "Descrizione Regione", "Codice Provincia", "Descrizione Provincia",
    "Codice Comune", "Descrizione Comune", "Codice Titolo Entrata Arconet", "Desc Titolo Entrata Arconet",
    "Cod Tipologia Entrata Arconet", "Desc Tipologia Entrata Arconet", "Cod Categoria Entrata Arconet",
    "Desc Categoria Entrata Arconet", "Accertamenti", "Riscossioni in C/Residui",
    "di cui entrate accertate non ricorrenti", "Riscossioni in C/Competenza",
)
VOICE_BY_CODE = {
    ("01", "0101", "06"): "imu",
    ("01", "0101", "51"): "tari",
    ("01", "0101", "61"): "tari",
    **{("03", "0200", category): "multe" for category in ("01", "02", "03", "04")},
}


class RiscossioneError(ValueError):
    pass


def sha256(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def canonical_sha(value: Any) -> str:
    """Hash of the content, independent of key order and spacing."""
    return sha256(json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8"))


# ── Pure steps (unit tested) ────────────────────────────────────────────────

def amount(text: str) -> float:
    return float(text) if text.strip() else 0.0


def read_year(stream: TextIO, year: int) -> tuple[set[str], dict[str, dict[str, list[float]]]]:
    """Comuni with a rendiconto, and [assessed, collected in the year, collected on arrears] per voice."""
    rows = csv.reader(stream, delimiter=";")
    header = tuple(cell.strip() for cell in next(rows, []))[: len(EXPECTED_HEADER)]
    if header != EXPECTED_HEADER:
        raise RiscossioneError(f"{year}: intestazione del file diversa da quella attesa")
    reported: set[str] = set()
    values: dict[str, dict[str, list[float]]] = defaultdict(dict)
    for row in rows:
        if not row or row[1] != "ELCOMU":
            continue
        if row[0] != str(year):
            raise RiscossioneError(f"{year}: riga dell'esercizio {row[0]}")
        istat = row[11].zfill(3) + row[13].zfill(3)
        reported.add(istat)
        voice = VOICE_BY_CODE.get((row[15], row[17], row[19]))
        if voice is None:
            continue
        cell = values[istat].setdefault(voice, [0.0, 0.0, 0.0])
        for index, column in enumerate((21, 24, 22)):
            cell[index] += amount(row[column])
    return reported, dict(values)


def usable(cell: list[float] | None) -> tuple[float, float, float] | None:
    if cell is None or cell[0] <= 0:
        return None
    return tuple(round(value, 2) for value in cell)  # type: ignore[return-value]


def band(population: int) -> int:
    return max(index for index, start in enumerate(BAND_STARTS) if population >= start)


def rate(collected: float, assessed: float) -> float | None:
    # Six decimals: the page rounds once, or 80.749% would first become 80.75 and then 80.8.
    return round(collected / assessed * 100, 6) if assessed > 0 else None


def aggregate(cells: list[tuple[float, float, float]]) -> dict[str, Any]:
    assessed, collected, arrears = (sum(cell[i] for cell in cells) for i in range(3))
    return {
        "comuni": len(cells), "accertato": round(assessed), "riscosso": round(collected), "residui": round(arrears),
        "tasso": rate(collected, assessed),
        "mediana": round(statistics.median(cell[1] / cell[0] * 100 for cell in cells), 6) if cells else None,
    }


def total_cell(voices: dict[str, Any]) -> tuple[float, float, float] | None:
    present = [voices[voice] for voice in VOICES if voices.get(voice)]
    return tuple(sum(cell[i] for cell in present) for i in range(3)) if present else None  # type: ignore[return-value]


def block(comuni: Iterable[dict[str, Any]], year: int) -> dict[str, Any]:
    comuni = list(comuni)
    voices = [item["values"][year] for item in comuni]
    out: dict[str, Any] = {"comuni": len(comuni), "conRendiconto": sum(year in item["reported"] for item in comuni)}
    for voice in VOICES:
        out[voice] = aggregate([v[voice] for v in voices if v[voice]])
    out["totale"] = aggregate([cell for cell in map(total_cell, voices) if cell])
    complete = aggregate([total_cell(v) for v in voices if all(v[voice] for voice in VOICES)])  # type: ignore[misc]
    out["totale"]["mediana"], out["totale"]["completi"] = complete["mediana"], complete["comuni"]
    return out


def by_state(comuni: list[dict[str, Any]], year: int) -> dict[str, Any]:
    return {state: block((c for c in comuni if c["state"] == state), year) for state in STATES}


def crisis_states(official: dict[str, Any], expected_sha: str) -> dict[str, str]:
    if canonical_sha(official) != expected_sha:
        raise RiscossioneError("l'elenco dei Comuni in dissesto o riequilibrio non corrisponde al source lock")
    istat, procedure = (official["columns"].index(name) for name in ("istat", "procedure"))
    states: dict[str, str] = {}
    for row in official["rows"]:
        if row[procedure] == "D" or row[istat] not in states:
            states[row[istat]] = {"D": "dissesto", "R": "riequilibrio"}[row[procedure]]
    return states


def csv_member(archive: zipfile.ZipFile) -> str:
    names = [n for n in archive.namelist() if n.endswith("Entrate per Categorie Enti Locali.csv")]
    if len(names) != 1:
        raise RiscossioneError(f"atteso un solo file delle entrate per categoria, trovati {len(names)}")
    return names[0]


# ── Build ───────────────────────────────────────────────────────────────────

def file_sha(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def locked(entry: dict[str, Any], label: str) -> Path:
    path = ROOT / entry["path"]
    if not path.exists():
        raise RiscossioneError(f"{label}: manca {entry['path']} (usa --fetch)")
    if file_sha(path) != entry["sha256"]:
        raise RiscossioneError(f"{label}: il file non corrisponde al source lock")
    return path


def fetch(spec: dict[str, Any]) -> None:
    for year, entry in spec["rendiconti"].items():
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
        locked(entry, year)


def build(spec: dict[str, Any]) -> dict[str, Any]:
    years = [int(year) for year in spec["rendiconti"]]
    geography = json.loads(locked(spec["geography"], "ISTAT").read_text(encoding="utf-8"))["years"][-1]["rows"]
    crisis_path = ROOT / spec["crisis"]["path"]
    if not crisis_path.exists():
        raise RiscossioneError(f"manca {spec['crisis']['path']}: rigeneralo con scripts/etl/comuni_dissesto.py")
    official = json.loads(crisis_path.read_text(encoding="utf-8"))["official"]
    reported: dict[int, set[str]] = {}
    values: dict[int, dict[str, dict[str, list[float]]]] = {}
    for year in years:
        entry = spec["rendiconti"][str(year)]
        with zipfile.ZipFile(locked(entry, str(year))) as archive, archive.open(csv_member(archive)) as raw:
            reported[year], values[year] = read_year(io.TextIOWrapper(raw, encoding="latin-1", newline=""), year)
    return compose(spec, geography, official, reported, values)


def compose(spec: dict[str, Any], geography: list[list[Any]], official: dict[str, Any], reported: dict[int, set[str]],
            values: dict[int, dict[str, dict[str, list[float]]]]) -> dict[str, Any]:
    """The payload from inputs already read: used by the build and, with a small sample, by the contract test."""
    years = sorted(reported)
    latest = years[-1]
    states = crisis_states(official, spec["crisis"]["officialSha256"])
    known = {row[0] for row in geography}
    if len(known) != spec["expectedComuni"] or not set(states) <= known:
        raise RiscossioneError("elenco ISTAT e elenco dei Comuni in crisi non combaciano")
    unknown = {year: sorted(reported[year] - known) for year in years if reported[year] - known}
    if unknown:  # a merged Comune must be decided by a person, not dropped in silence
        raise RiscossioneError(f"rendiconti di Comuni fuori dall'elenco ISTAT: {unknown}")

    comuni = []
    for row in geography:
        istat, region, name, population = row[0], row[2], row[3], row[5]
        comuni.append({
            "istat": istat, "name": name, "region": REGION_NAMES[region], "regionCode": region, "area": AREA_BY_REGION[region],
            "population": population, "band": band(population), "state": states.get(istat, "ordinario"),
            "reported": {year for year in years if istat in reported[year]},
            "values": {year: {v: usable(values[year].get(istat, {}).get(v)) for v in VOICES} for year in years},
        })

    data = {
        "schemaVersion": 2,
        "datasetId": "comuni-riscossione",
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "years": years,
        "latestYear": latest,
        "crisis": {
            "referenceDate": spec["crisis"]["referenceDate"], "deliberation": spec["crisis"]["deliberation"],
            "official": {"dissesto": official["totals"]["dissesti"], "riequilibrio": official["totals"]["riequilibri"]},
            "named": {state: sum(c["state"] == state for c in comuni) for state in STATES[1:]},
        },
        "national": {str(year): block(comuni, year) for year in years},
        "byState": {str(year): by_state(comuni, year) for year in years},
        "byRegion": [{"code": code, "name": name, **block((c for c in comuni if c["regionCode"] == code), latest)}
                     for code, name in REGION_NAMES.items()],
        "byArea": [{"name": area, "states": by_state([c for c in comuni if c["area"] == area], latest)} for area in AREAS],
        "byBand": [{"name": label, "states": by_state([c for c in comuni if c["band"] == index], latest)}
                   for index, label in enumerate(BAND_LABELS)],
        "above100": [
            {"istat": c["istat"], "name": c["name"], "region": c["region"], "year": year, "voice": voice,
             "assessed": cell[0], "rate": rate(cell[1], cell[0])}
            for year in years for c in comuni for voice in VOICES
            if (cell := c["values"][year][voice]) and cell[1] > cell[0]
        ],
        "comuni": {
            "columns": ["istat", "name", "regionCode", "population", "state", "reportedYears", *VOICES],
            "cell": ["accertato", "riscosso", "residui"],
            "rows": [[c["istat"], c["name"], c["regionCode"], c["population"], STATES.index(c["state"]), sorted(c["reported"]),
                      *[[c["values"][year][voice] for year in years] for voice in VOICES]] for c in comuni],
        },
        "sources": [
            *[{"id": f"rendiconto-{year}", "label": f"Rendiconti dei Comuni {year}, entrate per categoria",
               "owner": "MEF, Ragioneria generale dello Stato (OpenBDAP)", "url": spec["rendiconti"][str(year)]["url"],
               "sha256": spec["rendiconti"][str(year)]["sha256"]} for year in years],
            {"id": "crisi", "label": spec["crisis"]["title"], "owner": "Corte dei conti", "url": spec["crisis"]["url"], "sha256": None},
            {"id": "popolazione", "label": "Elenco dei Comuni e popolazione residente", "owner": "ISTAT", "url": spec["geography"]["url"],
             "sha256": None},
        ],
    }
    reconcile(data, spec)
    return data


def reconcile(data: dict[str, Any], spec: dict[str, Any]) -> None:
    """Every partition of the Comuni must return the national total."""
    latest = str(data["latestYear"])
    national = data["national"][latest]
    parts = {
        "stato": list(data["byState"][latest].values()), "regione": data["byRegion"],
        "area": [b for area in data["byArea"] for b in area["states"].values()],
        "fascia": [b for item in data["byBand"] for b in item["states"].values()],
    }
    for label, blocks in parts.items():
        if sum(b["comuni"] for b in blocks) != national["comuni"]:
            raise RiscossioneError(f"{label}: numero di Comuni diverso dal nazionale")
        for voice in (*VOICES, "totale"):
            for field in ("accertato", "riscosso"):
                if abs(sum(b[voice][field] for b in blocks) - national[voice][field]) > len(blocks):
                    raise RiscossioneError(f"{label}: {voice} {field} non torna con il nazionale")
    for year, expected in spec["expectedReported"].items():
        if data["national"][year]["conRendiconto"] != expected:
            raise RiscossioneError(f"{year}: rendiconti presenti {data['national'][year]['conRendiconto']}, attesi {expected}")


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--fetch", action="store_true", help="scarica i rendiconti in .cache e li verifica")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    if args.write and not re.fullmatch(r"[0-9a-f]{40}", args.code_sha or ""):
        print("comuni-riscossione: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
        return 1
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    try:
        if args.fetch:
            fetch(spec)
        payload = serialize(data := build(spec))
    except RiscossioneError as error:
        print(f"comuni-riscossione: {error}", file=sys.stderr)
        return 1
    if args.write:
        DEFAULT_OUTPUT.write_bytes(payload)
        DEFAULT_RECEIPT.write_text(json.dumps({
            "schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha,
            "sourceSha256": sha256(payload), "sourceBytes": len(payload), "version": spec["version"],
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    total = data["national"][str(data["latestYear"])]["totale"]
    print(f"comuni-riscossione: {len(data['comuni']['rows'])} Comuni, {data['years']}, tasso {data['latestYear']} "
          f"{total['tasso']}% su {total['accertato']} euro accertati; payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
