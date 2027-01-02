#!/usr/bin/env python3
"""Who receives the public money for newspapers, radio and television.

Reads the beneficiary lists of the Dipartimento per l'informazione e l'editoria
and of the Ministero delle imprese e del made in Italy pinned by SHA-256 in
scripts/etl/specs/editoria-beneficiari.source.json. Nothing is written when a
numbered list has a hole, when advance and balance do not give the total, or
when a ranking of local broadcasters does not add up to the resources it prints.

    python3 scripts/etl/editoria_beneficiari.py --fetch --write
    python3 scripts/etl/editoria_beneficiari.py --check
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import urllib.request
from pathlib import Path
from typing import Any, Iterable, Sequence

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/editoria-beneficiari.source.json"
OUTPUT = ROOT / "src/data/generated/editoria-beneficiari.json"

# Years whose contributions are settled; 2025 has only the advance so far.
YEARS = [2022, 2023, 2024]
ADVANCE_YEAR = 2025
POSTE_YEARS = [2022, 2023, 2024, 2025]
DIRECT = [
    ("nazionali", "Quotidiani e periodici"),
    ("minoranze", "Minoranze linguistiche"),
    ("estero", "Quotidiani all'estero"),
    ("periodici-estero", "Periodici all'estero"),
    ("periodici-italia", "Periodici per l'estero"),
    ("consumatori", "Consumatori"),
    ("non-vedenti", "Non vedenti"),
    ("radio", "Radio nazionali"),
]
LOCAL_YEAR = 2026
# Left and right edge, in points, of the name columns of each PDF.
LOCAL = {
    "radio-commerciali": ("Radio commerciali", ["radio-commerciali"], {"societa": (170, 290), "nome": (290, 380)}),
    "radio-comunitarie": ("Radio comunitarie", ["radio-comunitarie"], {"societa": (240, 449), "nome": (449, 598)}),
    "tv-commerciali": ("TV commerciali", ["tv-a", "tv-b"], {"societa": (205, 281), "nome": (281, 405)}),
    "tv-comunitarie": ("TV comunitarie", ["tv-comunitarie"], {"societa": (285, 401), "nome": (401, 590)}),
}
# This list prints no tax code: a row is a number with an amount on the same line.
PERIODICI_PDF = {"nome": (70, 222), "societa": (222, 420), "senzaCodice": True}
MONEY = re.compile(r"\d{1,3}(?:\.\d{3})*,\d{2}")
Word = tuple[float, float, float, str]


class BeneficiariError(Exception):
    """A list does not match its lock, or its numbers do not add up."""


def cents(value: object) -> int | None:
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return int(value * 100 + 0.5 + 1e-7)
    text = str(value).replace("€", "").strip()
    return int(text.replace(".", "").replace(",", "")) if MONEY.fullmatch(text) else None


def clean(value: object) -> str:
    text = re.sub(r"\(\s*in formato[^)]*\)?", " ", str(value or ""), flags=re.IGNORECASE)
    return " ".join(text.split()).strip(" -*")


def _columns(header: Sequence[object]) -> dict[str, int]:
    labels = [" ".join(str(cell or "").split()).lower() for cell in header]

    def find(*starts: str) -> int | None:
        return next((i for i, label in enumerate(labels) if label.startswith(starts)), None)

    wanted = {
        "n": find("n."), "testata": find("testata"), "impresa": find("impresa", "associazione"),
        "codice": find("c.f."), "anticipo": find("rata di anticipo"), "saldo": find("saldo"),
        "totale": find("contributo", "importo"),
    }
    if wanted["totale"] is None:
        wanted["totale"] = wanted["anticipo"]
    if wanted["testata"] is None or wanted["totale"] is None:
        raise BeneficiariError(f"intestazione non riconosciuta: {labels}")
    return {key: index for key, index in wanted.items() if index is not None}


def sheet_rows(rows: Iterable[Sequence[object]]) -> list[dict[str, Any]]:
    """Beneficiaries of one sheet. A numbered list must have no holes."""
    columns: dict[str, int] = {}
    found: list[dict[str, Any]] = []
    expected = 1
    for line in rows:
        cells = list(line)
        if all(cell in (None, "") for cell in cells):
            continue
        labels = {" ".join(str(cell or "").split()).lower() for cell in cells}
        if "testata" in labels:
            columns, expected = _columns(cells), 1
            continue
        if not columns:
            continue

        def at(key: str) -> object:
            index = columns.get(key)
            return cells[index] if index is not None and index < len(cells) else None

        total = cents(at("totale"))
        if "n" in columns:
            number = str(at("n") or "").strip()
            if not number.isdigit():
                if total is not None:
                    raise BeneficiariError(f"riga con importo senza numero: {cells}")
                continue
            if int(number) != expected:
                raise BeneficiariError(f"numerazione interrotta: attesa la riga {expected}, trovata la {number}")
            expected += 1
        elif not str(at("impresa") or "").strip() or total is None:
            continue
        advance, balance = cents(at("anticipo")), cents(at("saldo"))
        # A contribution fixed by law is paid at once and prints only the total.
        split = columns.get("saldo") is not None and (advance is not None or balance is not None)
        if split and total is not None and abs((advance or 0) + (balance or 0) - total) > 1:
            raise BeneficiariError(f"{clean(at('testata'))}: anticipo e saldo non danno il totale")
        code = str(at("codice") or "").strip()
        found.append({
            "testata": clean(at("testata")), "impresa": clean(at("impresa")),
            "codice": code.zfill(11) if code.isdigit() else "", "cent": total,
        })
    return found


def _key(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def link(by_year: dict[int, list[dict[str, Any]]], years: Sequence[int]) -> list[dict[str, Any]]:
    """One line per paper across the years.

    Two rows are the same paper when they share a title that names one paper a
    year, or a tax code that belongs to one paper a year: the first survives a
    mistyped or missing code, the second a change of title.
    """
    rows = [(year, row) for year in sorted(by_year) for row in by_year[year]]

    def ambiguous(field: str, other: str) -> set[str]:
        seen: dict[tuple[int, str], set[str]] = {}
        for year, row in rows:
            seen.setdefault((year, _key(row[field])), set()).add(_key(row[other]))
        return {value for (_, value), others in seen.items() if len(others) > 1}

    shared_codes, shared_titles = ambiguous("codice", "testata"), ambiguous("testata", "impresa")
    parent = list(range(len(rows)))

    def root(index: int) -> int:
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    first: dict[tuple[str, ...], int] = {}
    for index, (_, row) in enumerate(rows):
        title, code = _key(row["testata"]), row["codice"]
        keys = [("titolo", title) if title not in shared_titles else ("titolo", title, _key(row["impresa"]))]
        if code:
            keys.append(("codice", code) if _key(code) not in shared_codes else ("codice", code, title))
        for key in keys:
            parent[root(index)] = root(first.setdefault(key, index))

    lines: dict[int, dict[str, Any]] = {}
    for index, (year, row) in enumerate(rows):
        line = lines.setdefault(root(index), {"importi": [None] * len(years)})
        line["testata"], line["impresa"] = row["testata"], row["impresa"]
        if row["cent"] is not None:
            at = list(years).index(year)
            line["importi"][at] = (line["importi"][at] or 0) + row["cent"]
    return list(lines.values())


def anchors_of(words: list[Word], layout: dict) -> list[tuple[float, int]]:
    """Top and position of every row of a ranking."""
    def beside(top: float, pattern: Any, keep: Any) -> list[Word]:
        return [w for w in words if abs(w[0] - top) <= 2 and pattern(w[3]) and keep(w[1])]

    anchors: list[tuple[float, int]] = []
    edge = min(layout["societa"][0], layout["nome"][0])
    for top, left, _, text in sorted(words):
        if layout.get("senzaCodice"):
            if left < edge and text.isdigit() and beside(top, MONEY.fullmatch, lambda x: x > edge):
                anchors.append((top, int(text)))
        elif left < edge and re.fullmatch(r"\d{11}", text):
            number = beside(top, str.isdigit, lambda x: x < left)
            if number:
                anchors.append((top, int(number[-1][3])))
    return anchors


def ranking(pages: Iterable[list[Word]], layout: dict) -> list[dict[str, Any]]:
    """Rows of a ranking printed as a PDF table."""
    found: list[dict[str, Any]] = []
    positions: list[int] = []
    for words in pages:
        anchors = anchors_of(words, layout)
        cells: dict[str, list[list[Word]]] = {column: [[] for _ in anchors] for column in ("societa", "nome")}
        def taken(top: float, own: int) -> bool:
            # A twin closer to another row is that row's text, not the other half of this cell.
            return any(index != own and abs(other - top) + 0.5 < abs(anchors[own][0] - top) for index, (other, _) in enumerate(anchors))

        for column in cells:
            start, end = layout[column]
            inside = [w for w in words if start <= w[1] < end]
            for w in inside:
                near = [(abs(top - w[0]), index) for index, (top, _) in enumerate(anchors) if abs(top - w[0]) <= 16]
                if not near:
                    continue
                # Cells are centred on their row: a wrapped line has a twin on the other side.
                mirrored = [(distance, index) for distance, index in near if distance <= 2 or any(abs(o[0] - (2 * anchors[index][0] - w[0])) <= 2 and not taken(o[0], index) for o in inside)]
                cells[column][min(mirrored or near)[1]].append(w)
        for index, (top, number) in enumerate(anchors):
            amounts = [w for w in words if abs(w[0] - top) <= 2 and MONEY.fullmatch(w[3])]
            if not amounts:
                raise BeneficiariError(f"posizione {number}: importo assente")
            positions.append(number)
            text = {column: " ".join(w[3] for w in sorted(cells[column][index], key=lambda w: (round(w[0]), w[1]))) for column in cells}
            if not text["nome"]:
                raise BeneficiariError(f"posizione {number}: nome assente")
            found.append({"nome": text["nome"], "societa": text["societa"], "cent": cents(max(amounts, key=lambda w: w[1])[3])})
    if not positions or positions != list(range(positions[0], positions[0] + len(positions))):
        raise BeneficiariError("posizioni della graduatoria non consecutive")
    return found


def reconcile(name: str, rows: Sequence[dict[str, Any]], resources: int) -> None:
    """Every row is rounded to the cent, so the sum may drift by a cent per row."""
    difference = sum(row["cent"] for row in rows) - resources
    if abs(difference) > len(rows):
        raise BeneficiariError(f"{name}: le righe non danno le risorse stampate (scarto {difference} centesimi)")


def path_of(entry: dict[str, str]) -> Path:
    path = ROOT / entry["path"]
    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != entry["sha256"]:
        raise BeneficiariError(f"{entry['path']}: file assente o SHA-256 diverso dal source lock")
    return path


def pdf_pages(path: Path) -> list[list[Word]]:
    tsv = subprocess.run(["pdftotext", "-tsv", str(path), "-"], check=True, capture_output=True).stdout.decode("utf-8")
    pages: dict[str, list[Word]] = {}
    for line in tsv.splitlines()[1:]:
        field = line.split("\t")
        if field[0] == "5":
            left, top, width = float(field[6]), float(field[7]), float(field[8])
            pages.setdefault(field[1], []).append((top, left, left + width, field[11]))
    return [pages[key] for key in sorted(pages, key=int)]


def resources_of(path: Path, part: str) -> int:
    """The resources printed above the ranking; the second band of TV prints its own."""
    text = subprocess.run(["pdftotext", "-layout", "-l", "1", str(path), "-"], check=True, capture_output=True).stdout.decode("utf-8")
    match = re.search(r"Risorse disponibili(?: totali)?(?: iniziali)?[^\d]{0,400}?(\d{1,3}(?:\.\d{3})*,\d{2})", text, re.DOTALL)
    if not match:
        raise BeneficiariError(f"{part}: risorse disponibili assenti")
    return cents(match[1])


def sheets(path: Path) -> list[list[tuple]]:
    import openpyxl

    book = openpyxl.load_workbook(path, data_only=True)
    return [[tuple(row) for row in sheet.iter_rows(values_only=True)] for sheet in book]


def fetch(spec: dict[str, Any]) -> None:
    for entry in spec["artefacts"].values():
        path = ROOT / entry["path"]
        if path.exists():
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(entry["url"], headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(request, timeout=300) as response:
            path.write_bytes(response.read())


def radio_rows(rows: Iterable[Sequence[object]]) -> list[dict[str, Any]]:
    """The radio file has no numbering: one block per payment, each with its header."""
    found = []
    for row in rows:
        cells = [cell for cell in row if cell not in (None, "")]
        if len(cells) >= 4 and re.fullmatch(r"\d{11}", str(cells[1]).strip()):
            found.append({"testata": clean(cells[2]), "impresa": clean(cells[0]), "codice": str(cells[1]).strip(), "cent": cents(cells[-1])})
    return found


def direct(spec: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    artefacts = spec["artefacts"]
    lines: list[dict[str, Any]] = []
    categories = []
    for category, name in DIRECT:
        by_year: dict[int, list[dict[str, Any]]] = {}
        for year in [*YEARS, ADVANCE_YEAR]:
            entry = artefacts.get(f"{category}-{year}")
            if not entry:
                continue
            path = path_of(entry)
            if path.suffix == ".pdf":
                rows = [{"testata": clean(r["nome"]), "impresa": r["societa"], "codice": "", "cent": r["cent"]} for r in ranking(pdf_pages(path), PERIODICI_PDF)]
            else:
                rows = [row for sheet in sheets(path) for row in (radio_rows(sheet) if category == "radio" else sheet_rows(sheet))]
            if not rows:
                raise BeneficiariError(f"{category}-{year}: nessuna riga letta")
            by_year[year] = rows
        for line in link(by_year, [*YEARS, ADVANCE_YEAR]):
            lines.append({"categoria": category, "testata": line["testata"], "impresa": line["impresa"], "importi": line["importi"][:-1], "anticipo": line["importi"][-1]})
        categories.append({"id": category, "nome": name, "anni": sorted(by_year)})
    return categories, lines


def local(spec: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    categories, lines = [], []
    for category, (name, parts, layout) in LOCAL.items():
        rows: list[dict[str, Any]] = []
        resources = 0
        for part in parts:
            path = path_of(spec["artefacts"][part])
            found = ranking(pdf_pages(path), layout)
            printed = resources_of(path, part)
            if part == "tv-b":
                printed = spec["risorseFasciaB"]
            reconcile(part, found, printed)
            rows += found
            resources += printed
        categories.append({"id": category, "nome": name, "risorseCent": resources})
        lines += [{"categoria": category, "nome": r["nome"], "societa": r["societa"], "cent": r["cent"]} for r in rows]
    return categories, lines


def poste(spec: dict[str, Any]) -> list[dict[str, Any]]:
    found = []
    for year in POSTE_YEARS:
        paid = [
            cents(row[2])
            for sheet in sheets(path_of(spec["artefacts"][f"poste-{year}"]))
            for row in sheet
            if row and str(row[0] or "").startswith("POSTE ITALIANE")
        ]
        if not paid or any(value is None for value in paid):
            raise BeneficiariError(f"poste-{year}: compensazioni illeggibili")
        found.append({"anno": year, "pagatoCent": sum(paid), "pagamenti": len(paid)})
    return found


def build(spec: dict[str, Any]) -> dict[str, Any]:
    categories, lines = direct(spec)
    local_categories, broadcasters = local(spec)
    return {
        "schemaVersion": 1, "version": spec["version"], "observedAt": spec["observedAt"],
        "diretti": {"anni": YEARS, "annoAnticipo": ADVANCE_YEAR, "categorie": categories, "beneficiari": lines},
        "locali": {"annualita": LOCAL_YEAR, "categorie": local_categories, "beneficiari": broadcasters},
        "poste": poste(spec),
        "fonti": [{"id": key, "label": entry["label"], "url": entry["url"], "sha256": entry["sha256"]} for key, entry in spec["artefacts"].items()],
    }


def validate(data: dict[str, Any]) -> None:
    for source in data["fonti"]:
        if not re.fullmatch(r"[0-9a-f]{64}", source["sha256"]) or not source["url"].startswith("https://"):
            raise BeneficiariError(f"fonte {source['id']}: indirizzo o impronta mancante")
    years = data["diretti"]["anni"]
    known = {c["id"] for c in data["diretti"]["categorie"]}
    for line in data["diretti"]["beneficiari"]:
        amounts = [*line["importi"], line["anticipo"]]
        if line["categoria"] not in known or len(line["importi"]) != len(years) or not line["testata"]:
            raise BeneficiariError(f"beneficiario non valido: {line}")
        if any(value is not None and (not isinstance(value, int) or value < 0) for value in amounts):
            raise BeneficiariError(f"{line['testata']}: importo non valido")
    for category in data["locali"]["categorie"]:
        reconcile(category["id"], [line for line in data["locali"]["beneficiari"] if line["categoria"] == category["id"]], category["risorseCent"])


def serialise(data: dict[str, Any]) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace('{"categoria"', '\n{"categoria"') + "\n"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    if args.check:
        data = json.loads(OUTPUT.read_text(encoding="utf-8"))
        validate(data)
        locked = {key: entry["sha256"] for key, entry in spec["artefacts"].items()}
        if data["version"] != spec["version"] or {source["id"]: source["sha256"] for source in data["fonti"]} != locked:
            raise BeneficiariError("il file non corrisponde al source lock")
        print(f"Beneficiari editoria: {OUTPUT.relative_to(ROOT)} valido")
        return
    if args.fetch:
        fetch(spec)
    data = build(spec)
    validate(data)
    if args.write:
        OUTPUT.write_text(serialise(data), encoding="utf-8")
    print(len(data["diretti"]["beneficiari"]), "diretti,", len(data["locali"]["beneficiari"]), "locali")


if __name__ == "__main__":
    main()
