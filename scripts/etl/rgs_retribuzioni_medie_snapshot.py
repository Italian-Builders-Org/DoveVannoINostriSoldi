#!/usr/bin/env python3
"""Build the source-locked average pay by contract group, RGS Conto Annuale 2007-2024.

Per year the three CSVs used (RETRIBUZIONE_MEDIA, OCCUPAZIONE, CompartoContratto)
are pinned by path inside the RGS zip, bytes and SHA-256. The average of a group
weights each (institution, contract, category) per-capita row by the permanent
staff at 31 December. --check stays offline; the zips are never committed.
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
import zipfile
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/rgs-retribuzioni-medie.source.json"
DEFAULT_DATA = ROOT / "src/data/generated/rgs-retribuzioni-medie.json"
DATASET_ID = "rgs-retribuzioni-medie"
URL_PREFIX = "https://contoannuale.rgs.mef.gov.it/ext/CSV/"
MEMBERS = ("retribuzione", "occupazione", "contratti")
PAY_HEADER = ["ISTITUZIONE", "CONTRATTO", "CATEGORIA", "STIPENDIO", "RIA", "TREDICESIMA", "STRAORDINARIO", "INDENNITAFISSE", "ALTREACCESSORIE"]
COMPONENTS = {"STIPENDIO": "stipendioCents", "RIA": "riaCents", "TREDICESIMA": "tredicesimaCents", "STRAORDINARIO": "straordinarioCents", "INDENNITAFISSE": "indennitaFisseCents", "ALTREACCESSORIE": "altreAccessorieCents"}
# "PIEDO" is a typo RGS shipped in several years; "TIMESUP" loses a space in 2014-2016.
STAFF_HEADER = ["ISTITUZIONE", "CONTRATTO", "CATEGORIA", "QUALIFICA", "PERSONALETEMPOPIENOUOMINI", "PERSONALETEMPOPIENODONNE", "PARTTIMEINF50%UOMINI", "PARTTIMEINF50%DONNE", "PARTTIMESUP50%UOMINI", "PARTTIMESUP50%DONNE"]
NUMBER = {"decimal-comma": re.compile(r"-?\d+(,\d{1,2})?"), "integer": re.compile(r"-?\d+")}

CAVEATS = (
    "Retribuzione media annua lorda pro capite del personale a tempo indeterminato: voci stipendiali e accessorie del file RETRIBUZIONE_MEDIA del Conto Annuale, senza oneri a carico dell'amministrazione.",
    "La media del gruppo pesa le righe per ente, contratto e categoria sul personale al 31 dicembre. RGS pesa sulle unità annue (mensilità/12): per le magistrature il risultato coincide con i valori pubblicati, per i comparti con molto turnover può scostarsi di qualche punto percentuale.",
    "Una media sale anche se cambia la composizione del personale (anzianità, qualifiche, blocco delle assunzioni), non solo se aumentano gli importi. Per Autorità indipendenti e Presidenza del Consiglio il perimetro è cambiato nel tempo.",
    "RGS rivede ogni anno anche le annualità precedenti: i valori sono quelli dei file acquisiti alla data indicata.",
    "Discontinuità 2009-2010 su magistrature, carriera prefettizia e carriera diplomatica: fino al 2009 la colonna STIPENDIO del file RETRIBUZIONE_MEDIA riporta lo stipendio (voce di spesa A015); dal 2010 include anche l'indennità integrativa speciale (A020). Le medie 2007-2009 non sono confrontabili con quelle dal 2010 senza aggiustamenti.",
)


class SnapshotError(ValueError):
    pass


def require(condition: object, message: str) -> None:
    if not condition:
        raise SnapshotError(message)


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def header_key(value: str) -> str:
    plain = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().upper()
    return re.sub(r"[^A-Z0-9%]", "", plain).replace("PIEDO", "PIENO")


def load_spec(path: Path) -> dict[str, Any]:
    try:
        spec = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise SnapshotError(f"source lock illeggibile: {error}") from error
    require(spec.get("schemaVersion") == 1 and spec.get("datasetId") == DATASET_ID, "source lock: identità inattesa")
    years = (spec.get("source") or {}).get("years") or []
    require([y.get("year") for y in years] == list(range(spec["period"]["from"], spec["period"]["to"] + 1)), "source lock: anni non contigui")
    for item in years:
        require(item.get("url") == URL_PREFIX + item.get("filename", "?"), f"source lock: URL {item.get('year')} non ufficiale")
        require(item.get("numberFormat") in NUMBER, f"source lock: formato numerico {item.get('year')} sconosciuto")
        require(set(item.get("members") or {}) == set(MEMBERS), f"source lock: file {item.get('year')} incompleti")
    ids = [g.get("id") for g in spec.get("groups") or []]
    require(ids and len(ids) == len(set(ids)), "source lock: gruppi mancanti o duplicati")
    return spec


def read_member(zip_bytes: bytes, path: list[str]) -> bytes:
    try:
        archive = zipfile.ZipFile(io.BytesIO(zip_bytes))
        for inner in path[:-1]:
            archive = zipfile.ZipFile(io.BytesIO(archive.read(inner)))
        return archive.read(path[-1])
    except (zipfile.BadZipFile, KeyError) as error:
        raise SnapshotError(f"zip: {'/'.join(path)} non leggibile ({error})") from error


def csv_rows(payload: bytes, member: dict[str, Any], expected: list[str] | None, where: str) -> list[list[str]]:
    text = payload.decode("utf-8-sig" if member["encoding"] == "utf-8" else member["encoding"])
    rows = [row for row in csv.reader(io.StringIO(text, newline=""), delimiter=member["delimiter"]) if row]
    require(rows, f"{where}: file vuoto")
    if expected is not None:
        require([header_key(h) for h in rows[0]] == expected, f"{where}: intestazione inattesa {rows[0]!r}")
    return rows


def number(text: str, fmt: str, where: str) -> Decimal:
    require(NUMBER[fmt].fullmatch(text), f"{where}: valore {text!r} fuori dal formato {fmt}")
    return Decimal(text.replace(",", "."))


def parse_year(item: dict[str, Any], zip_bytes: bytes) -> tuple[list[tuple[str, str, str, dict[str, Decimal]]], dict[tuple[str, str, str], int], set[str]]:
    year = item["year"]
    payloads = {}
    for key in MEMBERS:
        member = item["members"][key]
        payload = read_member(zip_bytes, member["path"])
        require(len(payload) == member["bytes"] and sha256_bytes(payload) == member["sha256"], f"{year} {key}: byte/hash diversi dal lock")
        payloads[key] = payload

    pay = []
    for row in csv_rows(payloads["retribuzione"], item["members"]["retribuzione"], PAY_HEADER, f"{year} retribuzione")[1:]:
        where = f"{year} retribuzione {row[:3]}"
        require(len(row) == len(PAY_HEADER) and all(row[:3]), f"{where}: riga malformata")
        pay.append((row[0], row[1], row[2], {c: number(v, item["numberFormat"], where) for c, v in zip(PAY_HEADER[3:], row[3:])}))

    staff: dict[tuple[str, str, str], int] = {}
    for row in csv_rows(payloads["occupazione"], item["members"]["occupazione"], STAFF_HEADER, f"{year} occupazione")[1:]:
        where = f"{year} occupazione {row[:4]}"
        require(len(row) == len(STAFF_HEADER) and all(v.isdigit() for v in row[4:]), f"{where}: riga malformata")
        key = (row[0], row[1], row[2])
        staff[key] = staff.get(key, 0) + sum(int(v) for v in row[4:])

    head, *rows = csv_rows(payloads["contratti"], item["members"]["contratti"], None, f"{year} contratti")
    keys = [header_key(h) for h in head]
    require("CODICONTRATTO" in keys, f"{year} contratti: intestazione inattesa {head!r}")
    contracts = {row[keys.index("CODICONTRATTO")] for row in rows}
    return pay, staff, contracts


def cents(value: Decimal) -> int:
    return int((value * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def group_year(group: dict[str, Any], year: int, pay: list, staff: dict, contracts: set[str]) -> dict[str, Any]:
    codes = {c["code"] for c in group["contracts"] if c.get("from", 0) <= year}
    for code in sorted(codes):
        require(code in contracts, f"{year} {group['id']}: contratto {code} assente dall'anagrafica")
    totals = {c: Decimal(0) for c in COMPONENTS}
    weight, unweighted, seen = 0, 0, set()
    for institution, contract, category, values in pay:
        if contract not in codes:
            continue
        people = staff.get((institution, contract, category), 0)
        if not people:
            unweighted += 1
            continue
        seen.add(contract)
        weight += people
        for component, amount in values.items():
            totals[component] += amount * people
    for code in sorted(codes - seen):
        raise SnapshotError(f"{year} {group['id']}: contratto {code} senza personale pesato")
    return {
        "year": year,
        "averageCents": cents(sum(totals.values()) / weight),
        "headcount": weight,
        "components": {name: cents(totals[c] / weight) for c, name in COMPONENTS.items()},
        "unweightedCells": unweighted,
    }


def provenance_years(spec: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        {
            "year": item["year"],
            "url": item["url"],
            "observedZip": dict(item["observedZip"]),
            "members": {k: {f: item["members"][k][f] for f in ("path", "bytes", "sha256")} for k in MEMBERS},
        }
        for item in spec["source"]["years"]
    ]


def build_snapshot(inputs: dict[str, bytes], spec: dict[str, Any]) -> dict[str, Any]:
    parsed = {}
    for item in spec["source"]["years"]:
        require(item["filename"] in inputs, f"input mancante: {item['filename']}")
        parsed[item["year"]] = parse_year(item, inputs[item["filename"]])
    groups = []
    for group in spec["groups"]:
        groups.append({
            "id": group["id"],
            "label": group["label"],
            "contracts": [dict(c) for c in group["contracts"]],
            "years": [group_year(group, year, *parsed[year]) for year in parsed],
        })
    source = spec["source"]
    period = f"{spec['period']['from']}-{spec['period']['to']}"
    snapshot = {
        "schemaVersion": 1,
        "datasetId": DATASET_ID,
        "referencePeriod": period,
        "observedAt": source["acquisition"]["checkedAt"],
        "caveats": list(CAVEATS),
        "units": {"averageCents": "centesimi di euro, retribuzione media annua lorda pro capite", "headcount": "personale a tempo indeterminato al 31 dicembre usato come peso"},
        "groups": groups,
        "semantics": {
            "soldi": {"applicable": True, "unit": "EUR-cent", "nature": "retribuzione media lorda per persona, non spesa totale dell'amministrazione"},
            "periodo": {"referencePeriod": period, "granularity": "anno di rilevazione del Conto Annuale"},
            "provenance": {
                "holder": source["owner"],
                "landingUrl": source["landingUrl"],
                "layoutUrl": source["layoutUrl"],
                "methodUrl": source["methodUrl"],
                "license": source["licenseId"],
                "licenseNote": source["licenseNote"],
                "acquisitionDate": source["acquisition"]["acquiredAt"],
                "years": provenance_years(spec),
            },
        },
    }
    validate_snapshot(snapshot, spec)
    return snapshot


def validate_snapshot(snapshot: dict[str, Any], spec: dict[str, Any]) -> None:
    require(snapshot.get("schemaVersion") == 1 and snapshot.get("datasetId") == DATASET_ID, "artefatto: identità inattesa")
    years = [item["year"] for item in spec["source"]["years"]]
    require([g.get("id") for g in snapshot.get("groups") or []] == [g["id"] for g in spec["groups"]], "artefatto: gruppi diversi dal lock")
    for group in snapshot["groups"]:
        require([row.get("year") for row in group["years"]] == years, f"artefatto: anni mancanti in {group['id']}")
        for row in group["years"]:
            values = [row.get("averageCents"), row.get("headcount"), row.get("unweightedCells"), *(row.get("components") or {}).values()]
            require(all(type(v) is int for v in values) and row["headcount"] > 0 and row["averageCents"] > 0, f"artefatto: valori non validi in {group['id']} {row['year']}")
            require(set(row["components"]) == set(COMPONENTS.values()), f"artefatto: componenti incomplete in {group['id']} {row['year']}")
            # Each component is rounded on its own: the sum may differ by half a cent each.
            require(abs(sum(row["components"].values()) - row["averageCents"]) <= len(COMPONENTS), f"artefatto: componenti incoerenti in {group['id']} {row['year']}")
    require(snapshot["semantics"]["provenance"]["years"] == provenance_years(spec), "artefatto: provenienza divergente dal source lock")


def encode(snapshot: dict[str, Any]) -> bytes:
    return (json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--input-dir", type=Path, help="cartella con gli zip <anno>Tutto.zip scaricati dagli URL del lock")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        spec = load_spec(args.spec)
        if args.check:
            validate_snapshot(json.loads(args.data.read_text(encoding="utf-8")), spec)
            print(f"{DATASET_ID}: lock e artefatto coerenti")
            return 0
        require(args.input_dir, "serve --input-dir oppure --check")
        inputs = {item["filename"]: (args.input_dir / item["filename"]).read_bytes() for item in spec["source"]["years"]}
        payload = encode(build_snapshot(inputs, spec))
        if args.write:
            args.data.write_bytes(payload)
        print(f"{DATASET_ID}: build ok, {len(payload)} byte" + (", scritto" if args.write else ""))
        return 0
    except (ValueError, OSError, KeyError) as error:  # SnapshotError and JSONDecodeError are ValueErrors
        print(f"{DATASET_ID}: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
