#!/usr/bin/env python3
"""Build the source-locked list of Italian municipalities within 20 km of the Swiss border (#869).

The authority is Annex B of the Italy-Switzerland mutual agreement of 22 December 2023,
published by the MEF as a scanned PDF without a text layer. The PDF is pinned by URL,
bytes and SHA-256; the reviewed transcription is pinned by SHA-256 and checked here,
offline, against the ISTAT municipal list of 31/12/2023 and the decree-law 113/2024
Annex 1. The output maps the list onto the municipal codes of the MEF IRPEF 2024
release, through the mergers declared in the spec. It is a flag, not an estimate:
no income is reconstructed.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/mef-swiss-border-municipalities-2024.source.json"
DATASET_ID = "mef-swiss-border-municipalities-2024"
HEADER = ["numero", "regione", "provincia", "comune", "codice_istat"]
CODE = re.compile(r"^[0-9]{6}$")
SHA = re.compile(r"^[0-9a-f]{64}$")


class SnapshotError(ValueError):
    pass


def require(condition: object, message: str) -> None:
    if not condition:
        raise SnapshotError(message)


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def fold(name: str) -> str:
    """Accent-, case- and punctuation-insensitive key; bilingual ISTAT names keep the Italian part."""
    text = unicodedata.normalize("NFKD", name.split("/")[0]).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]", "", text)


def sort_key(name: str) -> str:
    """Annex B orders names as written: spaces sort before letters ("Val Rezzo" before "Valbrona")."""
    return unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()


def load_spec(path: Path) -> dict[str, Any]:
    try:
        spec = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise SnapshotError(f"source lock illeggibile: {error}") from error
    require(spec.get("schemaVersion") == 1 and spec.get("datasetId") == DATASET_ID, "source lock: identità inattesa")
    asset = (spec.get("source") or {}).get("asset") or {}
    require(str(asset.get("url", "")).startswith("https://www.finanze.gov.it/"), "source lock: il PDF deve essere quello pubblicato dal MEF")
    require(type(asset.get("bytes")) is int and asset["bytes"] > 0 and SHA.match(str(asset.get("sha256", ""))), "source lock: byte o sha256 del PDF non validi")
    transcription = spec.get("transcription") or {}
    require(SHA.match(str(transcription.get("sha256", ""))), "source lock: sha256 della trascrizione non valido")
    for key in ("geography", "irpef"):
        require(SHA.match(str(((spec.get("reference") or {}).get(key) or {}).get("sha256", ""))), f"source lock: sha256 di {key} non valido")
    return spec


def load_transcription(spec: dict[str, Any]) -> list[dict[str, Any]]:
    meta = spec["transcription"]
    payload = (ROOT / meta["path"]).read_bytes()
    require(len(payload) == meta["bytes"] and sha256_bytes(payload) == meta["sha256"], "trascrizione: byte o sha256 diversi dal lock")
    reader = csv.reader(io.StringIO(payload.decode("utf-8"), newline=""), delimiter=";")
    header = next(reader, None)
    require(header == HEADER, "trascrizione: intestazione inattesa")
    rows = []
    for record in reader:
        require(len(record) == len(HEADER), f"trascrizione: riga con {len(record)} campi")
        row = dict(zip(HEADER, record))
        require(row["numero"].isdigit(), f"trascrizione: numero non valido {row['numero']!r}")
        require(CODE.match(row["codice_istat"]), f"trascrizione: codice ISTAT non valido {row['codice_istat']!r}")
        row["numero"] = int(row["numero"])
        rows.append(row)
    return rows


def load_reference(spec: dict[str, Any], key: str) -> Any:
    meta = spec["reference"][key]
    payload = (ROOT / meta["path"]).read_bytes()
    require(sha256_bytes(payload) == meta["sha256"], f"{key}: sha256 diverso dal lock")
    return json.loads(payload)


def build_snapshot(rows: list[dict[str, Any]], spec: dict[str, Any], geography: Any, irpef: Any) -> dict[str, Any]:
    expected = spec["expected"]
    require(len(rows) == expected["listRows"], f"trascrizione: {len(rows)} righe invece di {expected['listRows']}")
    require([row["numero"] for row in rows] == list(range(1, len(rows) + 1)), "trascrizione: numerazione non continua da 1")

    year = spec["reference"]["geography"]["listYear"]
    listed = next((entry for entry in geography["years"] if entry["year"] == year), None)
    require(listed is not None, f"geografia: anno {year} assente")
    index = geography["columns"].index
    names_by_code = {record[index("istatCode")]: record[index("name")] for record in listed["rows"]}
    provinces = {(item["region"], item["name"]): item["code"] for item in spec["provinces"]}

    seen: dict[str, int] = {}
    previous: tuple[str, str] | None = None
    order: list[str] = []
    for row in rows:
        where = f"riga {row['numero']}"
        code = row["codice_istat"]
        require(code not in seen, f"{where}: codice {code} duplicato (riga {seen.get(code)})")
        seen[code] = row["numero"]
        province = provinces.get((row["regione"], row["provincia"]))
        require(province is not None, f"{where}: provincia {row['provincia']!r} non dichiarata nello spec")
        require(code[:3] == province, f"{where}: il codice {code} non appartiene alla provincia {row['provincia']}")
        istat_name = names_by_code.get(code)
        require(istat_name is not None, f"{where}: codice {code} assente nell'elenco ISTAT {year}")
        require(fold(istat_name) == fold(row["comune"]), f"{where}: nome {row['comune']!r} diverso da ISTAT {istat_name!r}")
        # Annex B lists each province's municipalities in alphabetical order: a misread number breaks it.
        key = (province, sort_key(row["comune"]))
        if previous and previous[0] == province:
            require(previous[1] < key[1], f"{where}: ordine alfabetico interrotto nella provincia {row['provincia']}")
        elif province in order:
            require(False, f"{where}: provincia {row['provincia']} non contigua")
        if province not in order:
            order.append(province)
        previous = key

    listed_names = {fold(row["comune"]) for row in rows}
    missing = [name for name in spec["decreeAnnex1Names"] if fold(name) not in listed_names]
    require(not missing, f"Allegato 1 del DL 113/2024: Comuni assenti dall'elenco {missing}")

    irpef_rows = {row[0]: row for row in irpef["municipalities"]}
    target: dict[str, str] = {}
    for succession in spec["successions"]:
        successor = succession["to"]
        require(successor in irpef_rows and successor not in names_by_code, f"successione: {successor} deve esistere solo dopo il {year}")
        for predecessor in succession["from"]:
            require(predecessor in seen and predecessor not in irpef_rows, f"successione: {predecessor} deve essere in elenco e assente da IRPEF")
            target[predecessor] = successor
    for code in seen:
        require(target.get(code, code) in irpef_rows, f"IRPEF {irpef['taxYear']}: codice {code} assente e senza successione dichiarata")

    # Display names follow the ISTAT list nearest the IRPEF domicile date (31/12 of the declaration year).
    current_year = spec["reference"]["geography"]["currentYear"]
    current = next((entry for entry in geography["years"] if entry["year"] == current_year), None)
    require(current is not None, f"geografia: anno {current_year} assente")
    current_names = {record[index("istatCode")]: record[index("name")] for record in current["rows"]}
    grouped: dict[str, list[int]] = {}
    for code, number in seen.items():
        grouped.setdefault(target.get(code, code), []).append(number)
    municipalities = [
        [code, irpef_rows[code][1], current_names[code], irpef_rows[code][4], sorted(numbers)]
        for code, numbers in sorted(grouped.items())
    ]
    require(all(code in current_names for code in grouped), f"geografia {current_year}: codici IRPEF assenti")
    require(len(municipalities) == expected["irpefMunicipalities"], f"IRPEF: {len(municipalities)} Comuni invece di {expected['irpefMunicipalities']}")

    source = spec["source"]
    return {
        "schemaVersion": 1,
        "datasetId": DATASET_ID,
        "title": spec["title"],
        "source": {
            "publisher": source["publisher"],
            "annex": source["annex"],
            "pageUrl": source["pageUrl"],
            "url": source["asset"]["url"],
            "bytes": source["asset"]["bytes"],
            "sha256": source["asset"]["sha256"],
            "signedAt": source["signedAt"],
            "validFrom": source["validFrom"],
            "observedAt": source["observedAt"],
            "legalBasis": source["legalBasis"],
        },
        "transcription": {"sha256": spec["transcription"]["sha256"], "rows": len(rows)},
        "irpef": {"taxYear": irpef["taxYear"], "sha256": spec["reference"]["irpef"]["sha256"]},
        "successions": [{"from": item["from"], "to": item["to"]} for item in spec["successions"]],
        "counts": {"listRows": len(rows), "irpefMunicipalities": len(municipalities)},
        "columns": ["istatCode", "cadastralCode", "name", "provinceAbbreviation", "listNumbers"],
        "municipalities": municipalities,
    }


def encode(snapshot: dict[str, Any]) -> bytes:
    return (json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def output_path(spec: dict[str, Any]) -> Path:
    return ROOT / spec["output"]["path"]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--check", action="store_true", help="ricostruisce offline e confronta con l'artefatto e il lock")
    parser.add_argument("--pdf", type=Path, help="facoltativo: verifica byte e sha256 del PDF scaricato")
    args = parser.parse_args(argv)
    try:
        spec = load_spec(args.spec)
        if args.pdf:
            payload = args.pdf.read_bytes()
            asset = spec["source"]["asset"]
            require(len(payload) == asset["bytes"] and sha256_bytes(payload) == asset["sha256"], "PDF: byte o sha256 diversi dal lock")
        snapshot = build_snapshot(load_transcription(spec), spec, load_reference(spec, "geography"), load_reference(spec, "irpef"))
        encoded = encode(snapshot)
        lock = spec["output"]
        if args.check:
            committed = output_path(spec).read_bytes()
            require(committed == encoded, "artefatto: diverso dalla ricostruzione")
            require(len(committed) == lock["bytes"] and sha256_bytes(committed) == lock["sha256"], "artefatto: byte o sha256 diversi dal lock")
        else:
            output_path(spec).write_bytes(encoded)
            print(f"{lock['path']}: {len(encoded)} byte, sha256 {sha256_bytes(encoded)}")
    except (SnapshotError, OSError, KeyError) as error:
        print(f"errore: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
