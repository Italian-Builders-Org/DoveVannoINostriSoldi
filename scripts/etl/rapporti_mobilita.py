#!/usr/bin/env python3
"""Official urban mobility reports, read as indicators (issue #858).

The first report is the Rapporto Mobilità Roma 2025 by Roma Servizi per la
Mobilità. The PDF is pinned by SHA-256 (scripts/etl/specs/rapporti-mobilita.source.json)
and is never republished: the payload keeps single indicators with the page
they come from.

Every table row is searched, label and cells, in the text of its declared
page; every highlight is a verbatim quote that must contain its value and be
on its page. The published variation of each row is compared with the one
computed from the rounded values: a row that does not match must be declared
in the spec and is shown with both numbers, never corrected in silence.
"""

from __future__ import annotations

import argparse
import io
import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any, Callable

from patrimoniale import PatrimonialeError, compact, read_locked, sha256

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/rapporti-mobilita.source.json"
DEFAULT_OUTPUT = GEN / "rapporti-mobilita.json"
DEFAULT_RECEIPT = GEN / "rapporti-mobilita.receipt.json"

PageReader = Callable[[str, int], str]


class RapportoError(Exception):
    """A row, a quote or a variation does not match the pinned report."""


# Italian notation: "2.746.984" thousands, "676,8" decimals. A dot that is not
# followed by groups of exactly three digits is a decimal point ("6.05").
THOUSANDS = re.compile(r"-?\d{1,3}(?:\.\d{3})+(?:,\d+)?")
DECIMAL_COMMA = re.compile(r"-?\d+(?:,\d+)?")
DECIMAL_DOT = re.compile(r"-?\d+\.\d{1,2}")


def parse_number(text: str) -> tuple[float, int]:
    """Value and number of decimals as printed, so the rounding is known."""
    raw = text.strip().removesuffix("%")
    if THOUSANDS.fullmatch(raw):
        integer, _, decimals = raw.partition(",")
        return float(integer.replace(".", "") + ("." + decimals if decimals else "")), len(decimals)
    if DECIMAL_COMMA.fullmatch(raw):
        _, _, decimals = raw.partition(",")
        return float(raw.replace(",", ".")), len(decimals)
    if DECIMAL_DOT.fullmatch(raw):
        return float(raw), len(raw.partition(".")[2])
    raise RapportoError(f"numero non riconosciuto: {text!r}")


def parse_cells(cells: str) -> dict[str, Any]:
    parts = cells.split()
    if len(parts) != 3 or not parts[2].endswith("%"):
        raise RapportoError(f"celle attese: valore, valore di confronto, variazione %: {cells!r}")
    current, current_dec = parse_number(parts[0])
    previous, previous_dec = parse_number(parts[1])
    change, change_dec = parse_number(parts[2])
    if previous == 0:
        raise RapportoError(f"valore di confronto nullo: {cells!r}")
    return {
        "current": current, "previous": previous, "publishedChangePct": change,
        "decimals": {"current": current_dec, "previous": previous_dec, "change": change_dec},
    }


def computed_change(cells: dict[str, Any]) -> float:
    return round((cells["current"] / cells["previous"] - 1) * 100, 1)


def change_consistent(cells: dict[str, Any]) -> bool:
    """The published change is possible given how the two values were rounded."""
    half = lambda decimals: 0.5 * 10 ** -decimals  # noqa: E731
    dec = cells["decimals"]
    lo_c, hi_c = cells["current"] - half(dec["current"]), cells["current"] + half(dec["current"])
    lo_p, hi_p = cells["previous"] - half(dec["previous"]), cells["previous"] + half(dec["previous"])
    low = (lo_c / hi_p - 1) * 100
    high = (hi_c / lo_p - 1) * 100
    published = cells["publishedChangePct"]
    return published + half(dec["change"]) >= low - 1e-9 and published - half(dec["change"]) <= high + 1e-9


def slug(label: str) -> str:
    text = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")[:80].rstrip("-")


def check_quote(item: dict[str, Any], page_text: str) -> None:
    if compact(item["valueText"]) not in compact(item["phrase"]):
        raise RapportoError(f"{item['id']}: il valore {item['valueText']!r} non è nella frase citata")
    if compact(item["phrase"]) not in compact(page_text):
        raise RapportoError(f"{item['id']}: frase non trovata a pagina {item['page']}")


def read_table(table: dict[str, Any], page_text: str) -> dict[str, Any]:
    body = compact(page_text)
    if compact(table["heading"]) not in body:
        raise RapportoError(f"{table['id']}: intestazione non trovata a pagina {table['pdfPage']}")
    if table.get("note") and compact(table["note"]) not in body:
        raise RapportoError(f"{table['id']}: nota non trovata a pagina {table['pdfPage']}")
    rows, seen = [], set()
    for spec_row in table["rows"]:
        label = spec_row["label"]
        if compact(f"{label} {spec_row['cells']}") not in body:
            raise RapportoError(f"{table['id']}: riga non trovata a pagina {table['pdfPage']}: {label!r}")
        row_id = slug(label)
        if row_id in seen:
            raise RapportoError(f"{table['id']}: riga duplicata {row_id}")
        seen.add(row_id)
        cells = parse_cells(spec_row["cells"])
        consistent = change_consistent(cells)
        if consistent == bool(spec_row.get("publishedChangeMismatch")):
            state = "non coincide" if not consistent else "coincide"
            raise RapportoError(f"{table['id']}/{row_id}: la variazione pubblicata {state} con i valori, aggiornare la spec")
        rows.append({
            "id": row_id,
            "label": label,
            "current": cells["current"],
            "previous": cells["previous"],
            "decimals": cells["decimals"],
            "publishedChangePct": cells["publishedChangePct"],
            "computedChangePct": computed_change(cells),
            "changeConsistent": consistent,
            "footnote": label.rstrip().endswith("*"),
        })
    out = {key: table[key] for key in ("id", "section", "title", "pdfPage", "currentYear", "baseYear")}
    out["note"] = table.get("note")
    out["rows"] = rows
    return out


def build_report(spec: dict[str, Any], report: dict[str, Any], page: PageReader) -> dict[str, Any]:
    key = report["artefact"]
    artefact = spec["artefacts"][key]
    text = lambda number: page(key, number)  # noqa: E731

    for item in report["identity"]:
        check_quote({"id": "identità", "valueText": item["phrase"], **item}, text(item["page"]))
    section_ids = [section["id"] for section in report["sections"]]
    if len(set(section_ids)) != len(section_ids):
        raise RapportoError(f"{report['id']}: sezioni duplicate")
    for section in report["sections"]:
        if compact(section["anchorPhrase"]) not in compact(text(section["anchorPage"])):
            raise RapportoError(f"{report['id']}: sezione {section['id']} non trovata a pagina {section['anchorPage']}")

    highlights = []
    for item in report["highlights"]:
        if item["section"] not in section_ids:
            raise RapportoError(f"{item['id']}: sezione {item['section']} inesistente")
        check_quote(item, text(item["page"]))
        highlights.append({k: item[k] for k in ("id", "group", "section", "label", "value", "unit", "valueText", "page")} | {"quote": item["phrase"]})
    if len({h["id"] for h in highlights}) != len(highlights):
        raise RapportoError(f"{report['id']}: highlight duplicati")

    tables, row_ids = [], set()
    for table in report["tables"]:
        if table["section"] not in section_ids:
            raise RapportoError(f"{table['id']}: sezione {table['section']} inesistente")
        out = read_table(table, text(table["pdfPage"]))
        for row in out["rows"]:
            if row["id"] in row_ids:
                raise RapportoError(f"{report['id']}: indicatore {row['id']} ripetuto in più tabelle")
            row_ids.add(row["id"])
        tables.append(out)

    return {
        "id": report["id"],
        "city": report["city"],
        "title": report["title"],
        "editionNumber": report["editionNumber"],
        "dataYear": report["dataYear"],
        "publisher": report["publisher"],
        "publishedAt": report["publishedAt"],
        "updatedAt": report["updatedAt"],
        "pageUrl": report["pageUrl"],
        "rights": report["rights"],
        "pdf": {"url": artefact["url"], "sha256": artefact["sha256"], "bytes": artefact["bytes"], "pages": artefact["pages"]},
        "sections": [{k: s[k] for k in ("id", "title", "anchorPage")} for s in report["sections"]],
        "highlights": highlights,
        "tables": tables,
    }


def build(spec: dict[str, Any], page: PageReader) -> dict[str, Any]:
    reports = [build_report(spec, report, page) for report in spec["reports"]]
    if len({r["id"] for r in reports}) != len(reports):
        raise RapportoError("rapporti duplicati")
    for source in spec["sources"]:
        if not source["url"].startswith("https://"):
            raise RapportoError(f"{source['id']}: fonte senza https")
    return {
        "schemaVersion": 1,
        "datasetId": "rapporti-mobilita",
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "reports": reports,
        "sources": spec["sources"],
    }


def pdf_page_reader(spec: dict[str, Any]) -> PageReader:
    """Pages of each pinned PDF, read once; byte size and page count must match the lock."""
    from pypdf import PdfReader

    readers: dict[str, Any] = {}

    def page(key: str, number: int) -> str:
        if key not in readers:
            payload = read_locked(spec, key)
            entry = spec["artefacts"][key]
            if len(payload) != entry["bytes"]:
                raise RapportoError(f"{key}: dimensione diversa dal source lock")
            reader = PdfReader(io.BytesIO(payload))
            if len(reader.pages) != entry["pages"]:
                raise RapportoError(f"{key}: {len(reader.pages)} pagine invece di {entry['pages']}")
            readers[key] = reader
        return readers[key].pages[number - 1].extract_text() or ""

    return page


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
        data = build(spec, pdf_page_reader(spec))
    except (RapportoError, PatrimonialeError, FileNotFoundError) as error:
        print(f"rapporti-mobilita: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print("rapporti-mobilita: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
            return 1
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {"schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha, "sourceSha256": sha256(payload), "sourceBytes": len(payload), "version": spec["version"]}
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"rapporti-mobilita: payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
