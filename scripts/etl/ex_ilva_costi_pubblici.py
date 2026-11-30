#!/usr/bin/env python3
"""Public money for the ex Ilva of Taranto, 2012-2026 (issue #890).

Each amount comes from one locked official document: a law on Normattiva, a
Camera dossier, a Corte dei conti report, the commissioners' accounts filed
with Parliament, an Invitalia annual report. The spec quotes the phrase that
carries the amount; the build stops if the phrase is no longer in the document
or if the amount read from the phrase is not the one in the spec.

Levels are never summed together: money paid out (confirmed by a document),
loans repaid, ceilings set by law (disbursement not documented), the Taranto
area programme, other public companies and the money seized from the Riva
family each keep their own total. The research table by the issue's author
is the starting point; rows we could not confirm are listed with the reason.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from patrimoniale import PatrimonialeError, compact, require_phrases, sha256, source_text

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/ex-ilva.source.json"
DEFAULT_OUTPUT = GEN / "ex-ilva-costi-pubblici.json"
DEFAULT_RECEIPT = GEN / "ex-ilva-costi-pubblici.receipt.json"
DATASET = "ex-ilva-costi-pubblici"
FIRST_YEAR, LAST_YEAR = 2012, 2030
# Ceilings for years after this one are shown apart from those already in force.
OBSERVED_YEAR = 2026

LEVELS = {
    "paid": {"loans", "equity", "guarantees"},
    "repaid": {"loans"},
    "authorized": {"loans", "workers", "suppliers", "cleanup", "damages"},
    "territory": {"territory"},
    "otherPublic": {"settlement"},
    "riva": {"riva"},
}
# These levels are drawn year by year: each row needs one year.
DATED = {"paid", "repaid", "authorized"}


class ExIlvaError(Exception):
    """A quoted amount does not match its document, or levels would be mixed."""


def euro_from_text(text: str) -> float:
    """«300 milioni», «35 mln», «0,13 milioni», «216.000.000», «258.896.436,74» → euro."""
    match = re.search(r"\d[\d.]*(?:,\d+)?", text)
    if not match:
        raise ExIlvaError(f"nessun numero in «{text}»")
    number = float(match.group(0).replace(".", "").replace(",", "."))
    if re.search(r"\b(milioni|mln)\b", text):
        number *= 1_000_000
    return round(number, 2)


def check_item(row: dict[str, Any]) -> None:
    label = row.get("id", "?")
    if row.get("level") not in LEVELS:
        raise ExIlvaError(f"{label}: livello non ammesso ({row.get('level')})")
    if row.get("category") not in LEVELS[row["level"]]:
        raise ExIlvaError(f"{label}: categoria {row.get('category')} non ammessa nel livello {row['level']}")
    year = row.get("year")
    if year is None:
        if row["level"] in DATED:
            raise ExIlvaError(f"{label}: serve un anno per le somme versate, restituite o stanziate")
    elif not isinstance(year, int) or not FIRST_YEAR <= year <= LAST_YEAR:
        raise ExIlvaError(f"{label}: anno fuori dal periodo ({year})")
    if compact(row["valueText"]) not in compact(row["phrase"]):
        raise ExIlvaError(f"{label}: il valore non è nella frase citata")
    if abs(euro_from_text(row["valueText"]) - row["euro"]) > 0.005:
        raise ExIlvaError(f"{label}: importo {row['euro']} diverso da quello citato ({row['valueText']})")
    if row["euro"] <= 0:
        raise ExIlvaError(f"{label}: importo non positivo")


def _unique(items: list[dict[str, Any]]) -> None:
    seen: set[str] = set()
    for row in items:
        if row["id"] in seen:
            raise ExIlvaError(f"voce duplicata: {row['id']}")
        seen.add(row["id"])


def _sum(items: list[dict[str, Any]], level: str, through: int | None = None) -> float:
    return round(sum(r["euro"] for r in items if r["level"] == level and (through is None or (r["year"] or 0) <= through)), 2)


def totals(items: list[dict[str, Any]]) -> dict[str, float]:
    _unique(items)
    return {
        "paidEuro": _sum(items, "paid"),
        "repaidEuro": _sum(items, "repaid"),
        "authorizedEuro": _sum(items, "authorized"),
        "authorizedThroughEuro": _sum(items, "authorized", OBSERVED_YEAR),
        "otherPublicEuro": _sum(items, "otherPublic"),
    }


def reconcile(spec: dict[str, Any], items: list[dict[str, Any]]) -> dict[str, Any]:
    """Rebuild a published total from our paid total plus named, signed differences; refuse it if it does not add up."""
    base = _sum(items, "paid")
    rebuilt = round(base + sum(step["euro"] for step in spec["steps"]), 2)
    if abs(rebuilt - spec["claimEuro"]) > 0.5:
        raise ExIlvaError(f"riconciliazione: {rebuilt} invece di {spec['claimEuro']}")
    # The widest press figure is "about" a total: rebuilt from the published one plus named additions, within 3%.
    wide = round(spec["claimEuro"] + sum(step["euro"] for step in spec["wideSteps"]), 2)
    if abs(wide - spec["wideClaimEuro"]) > 0.03 * spec["wideClaimEuro"]:
        raise ExIlvaError(f"stima ampia: {wide} lontano da {spec['wideClaimEuro']}")
    return {**spec, "baseEuro": base, "wideRebuiltEuro": wide}


def by_year(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Paid and appropriated money by year and category. Repayments are not spending of a year."""
    rows: dict[int, dict[str, dict[str, float]]] = {}
    for r in items:
        if r["level"] not in ("paid", "authorized"):
            continue
        slot = rows.setdefault(r["year"], {"paid": {}, "authorized": {}})[r["level"]]
        slot[r["category"]] = round(slot.get(r["category"], 0) + r["euro"], 2)
    return [{"year": year, **rows[year]} for year in sorted(rows)]


def build(spec: dict[str, Any]) -> dict[str, Any]:
    texts: dict[str, str] = {}
    for row in spec["items"]:
        check_item(row)
        key = row["artefact"]
        if key not in spec["artefacts"]:
            raise ExIlvaError(f"{row['id']}: documento {key} non dichiarato")
        if key not in texts:
            texts[key] = source_text(spec, key)
        require_phrases(texts[key], [row["phrase"]], f"{key} ({row['id']})")
        # A second document, or a second sentence, that confirms the payment itself.
        for extra in row.get("confirm", []):
            if extra["artefact"] not in texts:
                texts[extra["artefact"]] = source_text(spec, extra["artefact"])
            require_phrases(texts[extra["artefact"]], [extra["phrase"]], f"{extra['artefact']} ({row['id']}, conferma)")
    sums = totals(spec["items"])
    sources = {s["id"]: s for s in spec["sources"]}
    for s in sources.values():
        if not s["url"].startswith("https://"):
            raise ExIlvaError(f"fonte {s['id']} senza https")
    items = [
        {
            "id": r["id"], "level": r["level"], "category": r["category"], "year": r["year"], "yearLabel": r["yearLabel"],
            "euro": r["euro"], "label": r["label"], "legalBasis": r["legalBasis"], "note": r["note"],
            "sourceId": r["artefact"], "page": r["page"], "quote": r["phrase"],
        }
        for r in spec["items"]
    ]
    for r in items:
        if r["sourceId"] not in sources:
            raise ExIlvaError(f"{r['id']}: fonte {r['sourceId']} senza scheda")
    return {
        "schemaVersion": 1,
        "datasetId": DATASET,
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "observedYear": OBSERVED_YEAR,
        "totals": sums,
        "byYear": by_year(spec["items"]),
        "items": items,
        "reconciliation": reconcile(spec["reconciliation"], spec["items"]),
        "excluded": spec["excluded"],
        "sources": spec["sources"],
        "upstream": spec["upstream"],
    }


def serialize(data: dict[str, Any]) -> bytes:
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
    except (ExIlvaError, PatrimonialeError, FileNotFoundError) as error:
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
    return 0


if __name__ == "__main__":
    sys.exit(main())
