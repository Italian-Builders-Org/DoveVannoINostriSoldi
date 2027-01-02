#!/usr/bin/env python3
"""Italian job centres (Centri per l'Impiego): funds, hires and results of the GOL programme, by region.

Inputs: tables transcribed from official PDFs into scripts/etl/specs/centri-impiego.source.json, each with
document, page, SHA-256 and printed total; and the PNRR payments already in the corpus (pnrr-progetti).

Rules:
- money in cents, people as integers, a cell the source leaves out is null and never zero;
- assigned, committed and spent amounts stay in separate columns;
- every column must give the total printed by its own document;
- the three GOL allocations must give, region by region, the amount of the 2026 monitoring report;
- the national 400 million counted by the PNRR are part of the national plan: no column adds them again.

  --originals DIR   checks bytes and SHA-256 of the documents and looks for every figure on its page
  --write           builds and writes the committed file
  --check           committed file against spec and contract (offline)
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
import subprocess
import sys
from decimal import Decimal
from pathlib import Path
from typing import Any

from comuni_riscossione import file_sha, serialize, sha256

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/centri-impiego.source.json"
GENERATED = ROOT / "src/data/generated"
REGIONS = [
    "Abruzzo", "Basilicata", "Calabria", "Campania", "Emilia-Romagna", "Friuli-Venezia Giulia", "Lazio", "Liguria",
    "Lombardia", "Marche", "Molise", "P.A. Bolzano", "P.A. Trento", "Piemonte", "Puglia", "Sardegna", "Sicilia",
    "Toscana", "Umbria", "Valle d'Aosta", "Veneto",
]
IMPLEMENTERS = {
    "REGIONE SICILIANA": "Sicilia", "REGIONE DEL VENETO": "Veneto", "REGIONE AUTONOMA DELLA SARDEGNA": "Sardegna",
    "REGIONE AUTONOMA FRIULI-VENEZIA GIULIA": "Friuli-Venezia Giulia", "REGIONE AUTONOMA VALLE D'AOSTA": "Valle d'Aosta",
}
# A part can never be larger than its whole.
WITHIN = [
    ("golImpegni", "golAssegnate"), ("golSpesa", "golImpegni"), ("beneficiari", "presiInCarico"), ("conPolitica", "raggiunti"),
    ("occupati", "baseOccupati"), ("nuoviOccupati", "occupati"), ("occupati180", "base180"), ("occupati60", "base60"),
    ("assunti2022", "posti"), ("assunti2023", "posti"),
]
# The committed amounts of Calabria exceed the assigned ones by 2,928 euro in the report itself.
ROUNDING_CENTS = 300_000


class CentriError(ValueError):
    """The sources do not say what the page would write."""


def amount(text: str | None, unit: str) -> int | float | None:
    if text is None:
        return None
    if not re.fullmatch(r"-?\d+(\.\d+)?", text):
        raise CentriError(f"cifra non leggibile: {text!r}")
    value = Decimal(text) * (100 if unit == "euro" else 1)
    if unit == "percentuale":
        return float(value)
    if value != value.to_integral_value():
        raise CentriError(f"cifra con troppi decimali: {text!r}")
    return int(value)


def read_table(name: str, table: dict[str, Any]) -> dict[str, dict[str, int | float | None]]:
    """Columns of one transcribed table, checked against the total its document prints."""
    columns, unit = table["columns"][1:], table["unit"]
    rows: dict[str, list[int | float | None]] = {}
    for region, *cells in table["rows"]:
        if region not in REGIONS or region in rows or len(cells) != len(columns):
            raise CentriError(f"{name}: riga sconosciuta, ripetuta o incompleta: {region}")
        rows[region] = [amount(cell, unit) for cell in cells]
    if table["total"] is not None:
        tolerance = amount(table["tolerance"], unit)
        for at, printed in enumerate(table["total"]):
            total = sum(row[at] or 0 for row in rows.values())
            if abs(total - amount(printed, unit)) > tolerance:
                raise CentriError(f"{name}, {columns[at]}: le righe danno {total}, il documento {printed}")
    return {column: {region: row[at] for region, row in rows.items()} for at, column in enumerate(columns)}


def region_of(implementer: str) -> str:
    name = IMPLEMENTERS.get(implementer) or implementer.removeprefix("REGIONE ").title()
    if name not in REGIONS:
        raise CentriError(f"soggetto attuatore non riconosciuto: {implementer}")
    return name


def pnrr_payments(corpus: dict[str, Any]) -> dict[str, int]:
    """PNRR money already paid for the job centres, by implementing region, from the corpus."""
    index = GENERATED / "pnrr-projects-index"
    meta = json.loads((index / "payments-meta.json").read_text(encoding="utf-8"))
    if meta["referenceDate"] != corpus["referenceDate"]:
        raise CentriError("i pagamenti PNRR del corpus hanno cambiato data: aggiornare specifica e testi")
    payments = json.loads(gzip.decompress((index / "payments.json.gz").read_bytes()))
    found: dict[str, int] = {}
    at = count = funding = 0
    for part in sorted((GENERATED / "integrated/rows").glob("pnrr-progetti.part-*.jsonl.gz")):
        with gzip.open(part, "rt", encoding="utf-8") as lines:
            for line in lines:
                if f'"{corpus["measure"]}"' in line:
                    cells = json.loads(line)["cells"]
                    if cells["Codice Univoco Misura"] == corpus["measure"]:
                        region = region_of(cells["Soggetto Attuatore"])
                        found[region] = found.get(region, 0) + (payments[at][2] or 0)
                        funding += payments[at][0] or 0
                        count += 1
                at += 1
    if at != len(payments) or (count, funding, sum(found.values())) != (corpus["registrations"], corpus["fundingCents"], corpus["paidCents"]):
        raise CentriError("i progetti PNRR dei Centri non danno i totali attesi")
    return found


def validate(data: dict[str, Any]) -> None:
    """Contract of the committed file."""
    columns = data["regioni"]["columns"]
    rows = [dict(zip(columns, row, strict=True)) for row in data["regioni"]["rows"]]
    if [row["regione"] for row in rows] != REGIONS:
        raise CentriError("Regioni mancanti, ripetute o non ordinate")
    totals = dict(zip(columns, data["regioni"]["totals"], strict=True))
    for column in columns[1:]:
        values = [row[column] for row in rows if row[column] is not None]
        if column == "quota2025":
            if len(values) != 11 or totals[column] is not None or not all(0 < value <= 100 for value in values):
                raise CentriError("quota2025: percentuali di undici Regioni, senza totale")
        elif totals[column] != sum(values):
            raise CentriError(f"{column}: il totale non è la somma delle righe")
    for row in rows:
        for part, whole in WITHIN:
            if row[part] is not None and row[part] > row[whole] + (ROUNDING_CENTS if part.startswith("gol") else 0):
                raise CentriError(f"{row['regione']}: {part} supera {whole}")
        if abs(row["golRiparto2021"] + row["golRiparto2023"] + row["golRiparto2025"] - row["golAssegnate"]) > 200:
            raise CentriError(f"{row['regione']}: i tre riparti GOL non danno le risorse assegnate")
    if any(not source["url"].startswith("https://") for source in data["fonti"]):
        raise CentriError("fonte senza indirizzo")


def build(spec: dict[str, Any], paid: dict[str, int]) -> dict[str, Any]:
    columns: dict[str, dict[str, int | float | None]] = {}
    for name, table in spec["tables"].items():
        if table["document"] not in spec["documents"]:
            raise CentriError(f"{name}: documento sconosciuto")
        columns |= read_table(name, table)
    columns["potPnrrPagato"] = paid
    names = list(columns)
    rows = [[region, *(columns[name].get(region) for name in names)] for region in REGIONS]
    totals = ["Italia", *(None if name == "quota2025" else sum(v for v in columns[name].values() if v is not None) for name in names)]
    data = {
        "schemaVersion": 1, "datasetId": spec["datasetId"], "version": spec["version"], "observedAt": spec["observedAt"],
        "unita": "importi delle Regioni in centesimi di euro, importi sotto nazionali in euro, persone in unità, quota2025 in percentuale; null = non indicato dalla fonte",
        "regioni": {"columns": ["regione", *names], "rows": rows, "totals": totals},
        "origine": {column: {"documento": table["document"], "tavola": table["table"], "pagina": table["page"]}
                    for table in spec["tables"].values() for column in table["columns"][1:]}
        | {"potPnrrPagato": {"documento": "pnrr-progetti", "tavola": spec["corpus"]["measure"], "pagina": None}},
        "pagamentiPnrrAl": spec["corpus"]["referenceDate"],
        "nazionali": spec["national"],
        "fonti": [{"id": key, **{field: entry[field] for field in ("nome", "ente", "url", "periodo", "licenza", "sha256")}}
                  for key, entry in spec["documents"].items()],
    }
    validate(data)
    return data


def printed(text: str) -> set[str]:
    """The ways a figure can be printed: with or without separators and decimals."""
    whole, _, cents = text.lstrip("-").partition(".")
    grouped = f"{int(whole):,}".replace(",", ".")
    decimals = [""] if not cents.strip("0") else []
    if cents:
        decimals.append(f",{cents}")
    return {base + tail for base in (whole, grouped) for tail in (*decimals, *([",00"] if "" in decimals else []))}


def page_text(path: Path, pages: list[int]) -> str:
    result = subprocess.run(  # noqa: S603
        ["pdftotext", "-layout", "-f", str(min(pages)), "-l", str(max(pages) + 1), str(path), "-"],  # noqa: S607
        check=True, capture_output=True, text=True)
    return result.stdout


def originals(spec: dict[str, Any], folder: Path) -> None:
    for name, entry in spec["documents"].items():
        path = folder / entry["path"]
        if path.stat().st_size != entry["bytes"] or file_sha(path) != entry["sha256"]:
            raise CentriError(f"{name}: il documento non corrisponde al source lock")
    for name, table in spec["tables"].items():
        path = folder / spec["documents"][table["document"]]["path"]
        cells = [cell for _, *row in table["rows"] for cell in row if cell is not None]
        pages = table["page"] if isinstance(table["page"], list) else [table["page"]]
        text = "" if path.suffix != ".pdf" or pages == [None] else "".join(page_text(path, [page]) for page in pages)
        if len(text.split()) < 50:
            print(f"{name}: {len(cells)} cifre, pagina senza testo da leggere a vista")
            continue
        tokens = set(re.findall(r"\d[\d.]*(?:,\d+)?", text))
        absent = [cell for cell in cells if not printed(cell) & tokens]
        if absent:
            raise CentriError(f"{name}: cifre che la pagina non contiene: {', '.join(absent[:6])}")
        print(f"{name}: {len(cells)} cifre ritrovate nella pagina")


def check(spec: dict[str, Any]) -> None:
    body = (ROOT / spec["output"]["path"]).read_bytes()
    if len(body) != spec["output"]["bytes"] or sha256(body) != spec["output"]["sha256"]:
        raise CentriError("file: byte o SHA-256 diversi dalla specifica")
    data = json.loads(body)
    at = data["regioni"]["columns"].index("potPnrrPagato")
    paid = {row[0]: row[at] for row in data["regioni"]["rows"] if row[at] is not None}
    if serialize(build(spec, paid)) != body:
        raise CentriError("il file non è quello che la specifica produce")
    summary = json.loads((GENERATED / "pnrr-sintesi.json").read_text(encoding="utf-8"))
    measure = next(row for row in summary["measures"] if row["code"] == spec["corpus"]["measure"])
    if summary["referenceDate"] != data["pagamentiPnrrAl"] or measure["paidCents"] != sum(paid.values()):
        raise CentriError("i pagamenti PNRR non sono quelli mostrati in /pnrr")


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--originals", type=Path)
    for name in ("write", "check"):
        parser.add_argument(f"--{name}", action="store_true")
    args = parser.parse_args()
    spec = json.loads(DEFAULT_SPEC.read_text(encoding="utf-8"))
    try:
        if args.originals:
            originals(spec, args.originals)
        if args.check:
            check(spec)
            print("centri-impiego: file conforme")
        if args.write:
            body = serialize(build(spec, pnrr_payments(spec["corpus"])))
            (ROOT / spec["output"]["path"]).write_bytes(body)
            spec["output"] |= {"bytes": len(body), "sha256": sha256(body)}
            DEFAULT_SPEC.write_text(json.dumps(spec, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            print(f"centri-impiego: {len(body)} byte, sha256 {sha256(body)}")
    except (CentriError, FileNotFoundError, KeyError) as error:
        print(f"centri-impiego: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
