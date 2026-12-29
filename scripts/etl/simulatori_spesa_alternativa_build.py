#!/usr/bin/env python3
"""Costi di riferimento del simulatore «Come si potevano spendere».

The catalogue (data/simulatori/spesa-alternativa/catalogo.json) holds every unit
cost with the two official amounts it comes from. The build recomputes each
division and refuses a cost that does not follow from them. --verify-sources
downloads the official documents and looks for each amount on the declared page.
Only the receipt is versioned; the payload goes to dvns_snapshots.
"""

from __future__ import annotations

import argparse
import hashlib
import html
import io
import json
import re
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
CATALOGUE = ROOT / "data/simulatori/spesa-alternativa/catalogo.json"
DEFAULT_OUTPUT = ROOT / "src/data/generated/simulatori-spesa-alternativa.json"
DEFAULT_RECEIPT = ROOT / "src/data/generated/simulatori-spesa-alternativa.receipt.json"
RISCOSSIONE = ROOT / "src/data/generated/comuni-riscossione.json"


class CatalogueError(ValueError):
    pass


def cost(entry: dict[str, Any], label: str) -> float:
    """Declared unit cost, checked against the division or product it comes from."""
    declared = entry["euro"]
    if declared <= 0:
        raise CatalogueError(f"{label}: costo non positivo")
    if "da" in entry and abs(entry["da"][0] / entry["da"][1] - declared) > 0.5:
        raise CatalogueError(f"{label}: {entry['da'][0]} / {entry['da'][1]} non fa {declared}")
    if "per" in entry and entry["per"][0] * entry["per"][1] != declared:
        raise CatalogueError(f"{label}: {entry['per'][0]} x {entry['per'][1]} non fa {declared}")
    return declared


def build(catalogue: dict[str, Any]) -> dict[str, Any]:
    sources = {source["id"]: source for source in catalogue["fonti"]}
    if len(sources) != len(catalogue["fonti"]):
        raise CatalogueError("fonti ripetute")
    used: set[str] = set()
    items = []
    for item in catalogue["voci"]:
        central = cost(item["costo"], item["id"])
        low = high = None
        if item["intervallo"]:
            low = cost(item["intervallo"]["min"], f"{item['id']} minimo")
            high = cost(item["intervallo"]["max"], f"{item['id']} massimo")
            if not low < central < high:
                raise CatalogueError(f"{item['id']}: il costo centrale è fuori dall'intervallo")
        used.update(item["fonti"])
        items.append({**{key: item[key] for key in ("id", "categoria", "icona", "natura", "singolare", "plurale", "anno", "come",
                                                    "attenzione", "fonti")},
                      "costo": central, "costoMin": low, "costoMax": high})
    if len({item["id"] for item in items}) != len(items):
        raise CatalogueError("voci ripetute")
    used.update(reference["fonte"] for reference in catalogue["riferimenti"])
    if used != set(sources):
        raise CatalogueError(f"fonti mancanti o mai usate: {sorted(used ^ set(sources))}")
    return {
        "schemaVersion": 2, "datasetId": "simulatori-spesa-alternativa", "version": catalogue["version"],
        "observedAt": catalogue["observedAt"], "voci": items,
        "riferimenti": [{**reference, "pagina": reference.get("pagina")} for reference in catalogue["riferimenti"]],
        "fonti": [{key: source[key] for key in ("id", "titolo", "editore", "url")} for source in catalogue["fonti"]],
    }


def squeeze(text: str) -> str:
    return re.sub(r"\s+", " ", text)


def source_page(payload: bytes, page: int) -> str:
    if payload.startswith(b"%PDF"):
        from pypdf import PdfReader  # heavy import, only for the online check

        return squeeze(PdfReader(io.BytesIO(payload)).pages[page - 1].extract_text())
    return squeeze(html.unescape(re.sub(r"<[^>]+>", " ", payload.decode("utf-8", "replace"))))


def verify_sources(catalogue: dict[str, Any]) -> int:
    """Look for every declared amount on its page; returns how many were found."""
    found = 0
    for source in catalogue["fonti"]:
        if not source["prove"]:
            continue
        request = urllib.request.Request(source["url"], headers={"User-Agent": "DVNS-ETL/1.0"})
        with urllib.request.urlopen(request, timeout=120) as response:  # noqa: S310 (https URL from the catalogue)
            payload = response.read()
        for page, text in source["prove"]:
            if squeeze(text) not in source_page(payload, page):
                raise CatalogueError(f"{source['id']}: «{text}» non trovato a pagina {page}")
            found += 1
        time.sleep(3)
    uncollected = next(r["euro"] for r in catalogue["riferimenti"] if r["id"] == "non-incassato")
    total = json.loads(RISCOSSIONE.read_text(encoding="utf-8"))["national"]["2025"]["totale"]
    if abs(total["accertato"] - total["riscosso"] - uncollected) > 1:
        raise CatalogueError("il non incassato non corrisponde allo studio sulla riscossione")
    return found + 1


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--verify-sources", action="store_true", help="cerca ogni importo nei documenti ufficiali")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    if args.write and not re.fullmatch(r"[0-9a-f]{40}", args.code_sha or ""):
        print("simulatori-spesa-alternativa: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
        return 1
    catalogue = json.loads(CATALOGUE.read_text(encoding="utf-8"))
    try:
        payload = serialize(build(catalogue))
        if args.verify_sources:
            print(f"importi trovati nelle fonti: {verify_sources(catalogue)}")
    except CatalogueError as error:
        print(f"simulatori-spesa-alternativa: {error}", file=sys.stderr)
        return 1
    digest = hashlib.sha256(payload).hexdigest()
    if args.write:
        DEFAULT_OUTPUT.write_bytes(payload)
        DEFAULT_RECEIPT.write_text(json.dumps({
            "schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha,
            "sourceSha256": digest, "sourceBytes": len(payload), "version": catalogue["version"],
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"simulatori-spesa-alternativa: {len(catalogue['voci'])} costi, {len(catalogue['fonti'])} fonti; "
          f"payload {len(payload)} byte, sha256 {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
