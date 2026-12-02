#!/usr/bin/env python3
"""SIOPE payments made by regional health payment centres on behalf of the ASL.

In Lazio the regional company LAZIOcrea pays most suppliers of the health
authorities from SIOPE entities of type GEST_PAGAM_SSN, one per authority; in
Campania SO.RE.SA. pays the health authorities, salaries included, from a single
regional management. Those movements are not in the ASL's own SIOPE entity, so the
ASL total alone understates what the authority pays.

Every centre with movements must be classified by the locked spec: attributed to
one ASL, pooled (never split across ASL) or excluded (hospitals, IRCCS). The
registry name and type must still match the spec. The classified totals must
add up to every GEST_PAGAM_SSN movement of the year. A year without movements
stays null.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

try:
    from . import siope_municipal_core as core
except ImportError:  # direct CLI execution
    import siope_municipal_core as core

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/siope-ssn-centrali.source.json"
DEFAULT_OUTPUT = GEN / "siope-ssn-centrali.json"
DEFAULT_RECEIPT = GEN / "siope-ssn-centrali.receipt.json"
DATASET = "siope-ssn-centrali"
OWNER = "Ragioneria Generale dello Stato · banca dati gestita da Banca d'Italia"


class CentraliError(Exception):
    """A centre is unclassified, renamed or of another type, or totals do not reconcile."""


@dataclass(frozen=True)
class Identity:
    code: str
    name: str
    tax_code: str
    entity_type: str


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load_registry(path: Path) -> dict[str, Identity]:
    registry: dict[str, Identity] = {}
    for row in core.zip_rows(path, "ANAG_ENTI_SIOPE"):
        if len(row) != 9:
            raise CentraliError("ANAG_ENTI_SIOPE: schema inatteso")
        code, _from, _to, tax, name, _region, _province, _population, entity_type = (value.strip() for value in row)
        # The same code can appear with several validity rows; the name and type must agree.
        previous = registry.get(code)
        identity = Identity(code, name, tax, entity_type)
        if previous and (previous.name, previous.entity_type) != (identity.name, identity.entity_type):
            raise CentraliError(f"ANAG_ENTI_SIOPE: identità divergenti per {code}")
        registry[code] = identity
    return registry


def load_movements(path: Path, year: int, codes: set[str]) -> dict[str, Counter]:
    result: dict[str, Counter] = defaultdict(Counter)
    for row in core.zip_rows(path, "USCITE"):
        if len(row) != 5:
            raise CentraliError("SIOPE_USCITE: schema inatteso")
        code, raw_year, raw_month, _management, raw_amount = (value.strip() for value in row)
        if code not in codes:
            continue
        if raw_year != str(year) or not raw_month.isdigit() or not 1 <= int(raw_month) <= 12:
            raise CentraliError(f"SIOPE_USCITE {year}: anno o mese non valido per {code}")
        result[code][int(raw_month)] += core.parse_amount(raw_amount)
    return dict(result)


def _years(counter_by_year: dict[int, Counter | None], years: list[int]) -> list[dict]:
    out = []
    for year in years:
        months = counter_by_year.get(year) or Counter()
        observed = sorted(month for month in months)
        out.append({
            "year": year,
            "amountCents": sum(months.values()) if observed else None,
            "monthsObserved": observed,
            "monthly": [{"month": month, "amountCents": months[month]} for month in observed],
        })
    return out


def classify(spec: dict, registry: dict[str, Identity], movements: dict[int, dict[str, Counter]]) -> dict:
    entity_type = spec["entityType"]
    years = list(spec["years"])
    entries = [("attributed", row) for row in spec["attributed"]] + [("pooled", row) for row in spec["pooled"]] + [("excluded", row) for row in spec["excluded"]]
    seen: set[str] = set()
    centrals = []
    for role, row in entries:
        code = row["centralCode"]
        if code in seen:
            raise CentraliError(f"{code}: classificato più volte")
        seen.add(code)
        identity = registry.get(code)
        if identity is None:
            raise CentraliError(f"{code}: assente dal registro SIOPE")
        if identity.entity_type != entity_type:
            raise CentraliError(f"{code}: tipo {identity.entity_type}, atteso {entity_type}")
        if identity.name != row["registryName"]:
            raise CentraliError(f"{code}: denominazione cambiata nel registro ({identity.name!r})")
        item = {
            "centralCode": code, "centralName": identity.name, "payerTaxCode": identity.tax_code, "role": role,
            "codiceIpa": row.get("codiceIpa"), "appliesTo": row.get("appliesTo", []), "region": row.get("region"),
            "basis": row.get("basis") or row.get("note") or row.get("reason"),
            "years": _years({year: movements.get(year, {}).get(code) for year in years}, years),
        }
        if role == "attributed" and not item["codiceIpa"]:
            raise CentraliError(f"{code}: attribuzione senza Codice IPA")
        if role == "pooled" and not item["appliesTo"]:
            raise CentraliError(f"{code}: gestione unica senza aziende interessate")
        centrals.append(item)
    reconciliation = {}
    for year in years:
        by_code = movements.get(year, {})
        for code, months in by_code.items():
            if code not in seen and sum(months.values()) != 0:
                raise CentraliError(f"{code}: centrale con movimenti {year} non classificata nello spec")
        totals = {"allCents": sum(sum(months.values()) for months in by_code.values())}
        for role in ("attributed", "pooled", "excluded"):
            totals[f"{role}Cents"] = sum(next((y["amountCents"] or 0) for y in row["years"] if y["year"] == year) for row in centrals if row["role"] == role)
        if totals["allCents"] != totals["attributedCents"] + totals["pooledCents"] + totals["excludedCents"]:
            raise CentraliError(f"{year}: le centrali classificate non ricostruiscono il totale")
        reconciliation[str(year)] = totals
    return {"centrals": centrals, "reconciliation": reconciliation}


def locked(spec: dict, key: str) -> Path:
    entry = spec["artefacts"][key]
    path = ROOT / entry["path"]
    data = path.read_bytes()
    if len(data) != entry["bytes"] or sha256(data) != entry["sha256"]:
        raise CentraliError(f"{key}: file diverso da quello bloccato nello spec")
    return path


def build(spec: dict) -> dict:
    registry = load_registry(locked(spec, "anagrafiche"))
    codes = {code for code, identity in registry.items() if identity.entity_type == spec["entityType"]}
    movements = {year: load_movements(locked(spec, f"uscite{year}"), year, codes) for year in spec["years"]}
    classified = classify(spec, registry, movements)
    return {
        "schemaVersion": 1, "datasetId": DATASET, "version": spec["version"], "observedAt": spec["observedAt"],
        "unit": "EUR-cent", "accountingBasis": "cash", "owner": OWNER,
        "sources": {key: {"url": entry["url"], "sha256": entry["sha256"], "bytes": entry["bytes"], "lastModified": entry["lastModified"]} for key, entry in spec["artefacts"].items()},
        **classified,
    }


def serialize(data: dict) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    try:
        data = build(spec)
    except (CentraliError, FileNotFoundError, RuntimeError) as error:
        print(f"{DATASET}: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print(f"{DATASET}: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
            return 1
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {"schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha, "sourceSha256": sha256(payload), "sourceBytes": len(payload), "version": spec["version"]}
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{DATASET}: payload {len(payload)} byte, sha256 {sha256(payload)}")
    for year, totals in data["reconciliation"].items():
        print(year, {key: f"{value / 100:,.2f}" for key, value in totals.items()})
    return 0


if __name__ == "__main__":
    sys.exit(main())
