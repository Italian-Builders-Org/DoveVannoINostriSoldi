#!/usr/bin/env python3
"""Publishing, broadcasters and RAI in the 2027 budget law, compared with 2022-2026.

Reads the documents of the Ragioneria generale, of the Chamber of Deputies and of
the Official Gazette pinned by SHA-256 in
scripts/etl/specs/manovra-2027-editoria.source.json. Nothing is written when a
list of chapters does not add up to its printed total, when a paragraph of the
law no longer says what is quoted, or when the accounts of a closed year do not
start from the appropriation of the law.

    python3 scripts/etl/manovra_editoria.py --fetch --write
    python3 scripts/etl/manovra_editoria.py --check
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import urllib.request
from pathlib import Path
from typing import Any, Iterable

from manovra_triennio import GAZETTE_COLUMNS, commi_index, due_colonne

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/manovra-2027-editoria.source.json"
OUTPUT = ROOT / "src/data/generated/manovra-2027-editoria.json"

YEARS = [2022, 2023, 2024, 2025, 2026, 2027]
CLOSED_YEARS = [2022, 2023, 2024, 2025]
GROUPS = ("editoria", "emittenti", "rai")
ACTIONS = {
    "editoria": ("mef", "Sostegno al pluralismo dell'informazione"),
    "emittenti": ("imprese", "Sostegno finanziario all'emittenza radio"),
    "rai": ("mef", "Servizio radiotelevisivo pubblico"),
}
LINES = {
    "editoria": [
        ("fondo-pluralismo", "Fondo pluralismo", "2196"),
        ("interventi-editoria", "Interventi per l'editoria", "2193"),
        ("notizie-estero", "San Marino e notizie all'estero", "2183"),
        ("fondo-straordinario", "Fondo straordinario", "7620"),
        ("sconti-telefonici", "Sconti telefonici agli editori", "1501"),
    ],
    "emittenti": [
        ("tv-radio-locali", "TV e radio locali", "3125"),
        ("parlamento-radio", "Parlamento in radio", "3021"),
        ("santa-sede", "Accordo con la Santa Sede", "3130"),
        ("messaggi-politici", "Messaggi politici", "3121"),
    ],
    "rai": [
        ("canone", "Canone", "3836"),
        ("esenzione-anziani", "Esenzione canone anziani", "3855"),
        ("contributo-2024", "Contributo 2024", "7520"),
    ],
}
# The Rai contribution of 2024 sits in the Ministry's action for local broadcasters.
RAI_IN_MIMIT = "7520"
OUTSIDE = [
    ("credito-pubblicita", "Credito d'imposta pubblicità", "7811"),
    ("poste", "Servizi di Poste, editoria compresa", "1502"),
]
AMENDMENTS = {
    "editoria": ("web-tax", "Web tax (comma 289)"),
    "emittenti": ("tv-commerciali", "TV locali (commi 527-528)"),
}
RULES = [
    ("289", ["289"], "Web tax al Fondo pluralismo", "editoria", {}, ["1 per cento delle entrate derivanti dall’imposta sui servizi digitali"]),
    ("527-528", ["527", "528"], "TV locali oltre il 100° posto", "emittenti", {2027: 5_000_000}, ["emittenti televisive commerciali", "5 milioni di euro per l’anno 2027"]),
    ("694-695", ["694", "695"], "Credito d'imposta carta", None, {2027: 28_000_000, 2028: 20_000_000}, ["carta utilizzata per la stampa dei giornali", "28 milioni di euro per l’anno 2027 e di 20 milioni di euro per l’anno 2028"]),
    ("696", ["696"], "Prepensionamenti giornalisti", None, {year: 6_000_000 for year in range(2027, 2032)}, ["6 milioni di euro per ciascuno degli anni dal 2027 al 2031"]),
    ("698", ["698"], "Stop al taglio dei contributi diretti", None, {}, ["il comma 810 dell’articolo 1 della legge 30 dicembre 2018, n. 145, è abrogato"]),
    ("699-700", ["699", "700"], "Archivi radiofonici", "editoria", {2027: 2_000_000}, ["nel limite di spesa di 2 milioni di euro", "a valere sulle risorse del Fondo unico per il pluralismo"]),
]

VALUE = r"-?\d{1,3}(?:\.\d{3})*|<<|PER MEMORIA"
CENTS = re.compile(r"-?\d{1,3}(?:\.\d{3})*,\d{2}")
COLUMN_EDGES = (403, 487, 571)
ROW_LABELS = {"INIZ.": "INIZ.", "VARIAZ.": "VARIAZ.", "P.": "P. DEF.", "PAGATO": "PAGATO", "RIM.": "RIM. PG.", "TOTALE": "TOTALE"}


class EditoriaError(Exception):
    """A document does not match its lock, or its numbers do not add up."""


def euro(text: str) -> int | None:
    if text == "PER MEMORIA":
        return None
    return 0 if text == "<<" else int(text.replace(".", ""))


def cents(text: str) -> int:
    return int(text.replace(".", "").replace(",", ""))


def total(values: Iterable[int | None]) -> int:
    return sum(value or 0 for value in values)


def decree_action(text: str, name: str) -> tuple[list[int], dict[str, list[int | None]]]:
    """Chapters of one action in a chapter decree; they must rebuild its printed totals."""
    head = re.compile(rf"^\s{{10,}}{re.escape(name)}.*?\sCP\s+({VALUE})\s+({VALUE})\s+({VALUE})")
    chapter = re.compile(rf"^\s{{0,3}}(\d{{4}})\s+\S.*?\sCP\s+({VALUE})\s+({VALUE})\s+({VALUE})")
    next_head = re.compile(rf"^\s{{10,}}[A-Za-z].*?\sCP\s+(?:{VALUE})\s")
    printed: list[int] = []
    rows: dict[str, list[int | None]] = {}
    for line in text.splitlines():
        if not printed:
            match = head.match(line)
            if match:
                printed = [euro(value) or 0 for value in match.groups()]
            continue
        match = chapter.match(line)
        if match:
            rows.setdefault(match[1], [euro(value) for value in match.groups()[1:]])
        elif next_head.match(line) and name not in line:
            break
    if not printed:
        raise EditoriaError(f"{name}: azione assente dal decreto")
    for index, expected in enumerate(printed):
        if total(row[index] for row in rows.values()) != expected:
            raise EditoriaError(f"{name}: i capitoli non danno il totale stampato ({expected})")
    return printed, rows


def decree_chapter(text: str, chapter: str) -> int | None:
    match = re.search(rf"^\s{{0,3}}{chapter}\s+\S.*?\sCP\s+({VALUE})", text, re.MULTILINE)
    if not match:
        raise EditoriaError(f"capitolo {chapter}: riga assente")
    return euro(match[1])


def bill_chapter(text: str, chapter: str) -> tuple[int, int] | None:
    """2027 of a chapter in the annex of the Government's bill: (current law, with the bill), or None if not there."""
    match = re.search(rf"^{chapter} {chapter}\s.*$(?:\n.*){{0,8}}?CP 2027(.*)$", text, re.MULTILINE)
    if not match or "PER MEMORIA" in match[1]:
        return None
    numbers = re.findall(r"(?<![\d.,])(-?\d{1,3}(?:\.\d{3})*|<<)(?![\d.,])", match[1])
    if len(numbers) != 6:
        raise EditoriaError(f"capitolo {chapter}: riga del disegno di legge illeggibile")
    return euro(numbers[0]) or 0, euro(numbers[5]) or 0


def note_action(text: str, name: str) -> list[int]:
    number = r"(\d{1,3}(?:\.\d{3})*)"
    match = re.search(rf"^\s+{re.escape(name)}\s{{2,}}{number}\s+{number}\s+{number}\s*$", text, re.MULTILINE)
    if not match:
        raise EditoriaError(f"{name}: totale assente dalla Nota di variazioni")
    return [euro(value) or 0 for value in match.groups()]


def check_note_bridge(text: str, bill: int, final: int, name: str) -> None:
    """The Nota prints the Government's amount and the voted one on the same line."""
    for line in re.findall(r"CP 2027(.*)$", text, re.MULTILINE):
        numbers = re.findall(r"(?<![\d.,])(-?\d{1,3}(?:\.\d{3})*|<<)(?![\d.,])", line)
        if len(numbers) == 8 and euro(numbers[2]) == bill and euro(numbers[7]) == final:
            return
    raise EditoriaError(f"{name}: la Nota di variazioni non lega {bill} a {final}")


def consuntivo_blocks(words: list[tuple[int, float, float, float, str]], chapters: set[str]) -> dict[str, dict[str, tuple[int, int, int]]]:
    """First block of each wanted code: amounts in cents by row, as (residui, competenza, cassa)."""
    lines: list[tuple[int, float, list[tuple[float, float, str]]]] = []
    for page, top, left, right, value in sorted(words):
        if lines and lines[-1][0] == page and abs(top - lines[-1][1]) <= 2:
            lines[-1][2].append((left, right, value))
        else:
            lines.append((page, top, [(left, right, value)]))
    found: dict[str, dict[str, tuple[int, int, int]]] = {}
    current: str | None = None
    for _, _, line in lines:
        line.sort()
        first = line[0]
        if first[0] < 45 and re.fullmatch(r"\d{4}|\d{1,2}\.\d{1,2}", first[2]):
            current = first[2] if first[2] in chapters and not found.get(first[2]) else None
            if current:
                found[current] = {}
        if current is None:
            continue
        label = next((ROW_LABELS[value] for left, _, value in line if 270 <= left <= 300 and value in ROW_LABELS), None)
        if label is None:
            continue
        columns = [0, 0, 0]
        for left, right, value in line:
            if left < 320 or not CENTS.fullmatch(value):
                continue
            column = next((index for index, edge in enumerate(COLUMN_EDGES) if abs(right - edge) <= 6), None)
            if column is None:
                raise EditoriaError(f"capitolo {current}, {label}: importo {value} fuori dalle tre colonne")
            columns[column] = cents(value)
        found[current][label] = (columns[0], columns[1], columns[2])
        if label == "TOTALE":
            current = None
    return found


def text_of(entry: dict[str, str], *options: str) -> str:
    path = ROOT / entry["path"]
    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != entry["sha256"]:
        raise EditoriaError(f"{entry['path']}: file assente o SHA-256 diverso dal source lock")
    return subprocess.run(["pdftotext", "-layout", *options, str(path), "-"], check=True, capture_output=True).stdout.decode("utf-8")


def words_of(entry: dict[str, str], text: str, markers: Iterable[str]) -> list[tuple[int, float, float, float, str]]:
    """Positioned words of the pages that mention one of the codes (and of the page after)."""
    pattern = re.compile("|".join(rf"^\s{{0,4}}{re.escape(marker)}\s" for marker in markers), re.MULTILINE)
    pages = set()
    for number, page in enumerate(text.split("\f"), 1):
        if pattern.search(page):
            pages.update((number, number + 1))
    words: list[tuple[int, float, float, float, str]] = []
    last = len(text.split("\f")) - 1
    for number in sorted(page for page in pages if page <= last):
        tsv = subprocess.run(["pdftotext", "-f", str(number), "-l", str(number), "-tsv", str(ROOT / entry["path"]), "-"], check=True, capture_output=True).stdout.decode("utf-8")
        for row in tsv.splitlines()[1:]:
            field = row.split("\t")
            if field[0] == "5":
                left, top, width = float(field[6]), float(field[7]), float(field[8])
                words.append((number, top, left, left + width, field[11]))
    return words


def fetch(spec: dict[str, Any]) -> None:
    for entry in spec["artefacts"].values():
        path = ROOT / entry["path"]
        if path.exists():
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(entry["url"], headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(request, timeout=300) as response:
            path.write_bytes(response.read())


def closed_year(year: int, texts: dict[str, str], spec: dict[str, Any], decrees: dict[str, dict[str, dict[str, list[int | None]]]]) -> list[dict[str, Any]]:
    """Committed and paid amounts of a year from the accounts by chapter."""
    wanted = {
        "mef": {chapter for group in ("editoria", "rai") for _, _, chapter in LINES[group] if chapter != RAI_IN_MIMIT},
        "imprese": set(decrees["emittenti"][str(year)]),
    }
    blocks: dict[str, dict[str, tuple[int, int, int]]] = {}
    for ministry, chapters in wanted.items():
        key = f"consuntivo{year}-{ministry}"
        markers = chapters | ({"10.2"} if ministry == "mef" else set())
        blocks.update(consuntivo_blocks(words_of(spec["artefacts"][key], texts[key], markers), markers))
    members = {
        "editoria": [chapter for _, _, chapter in LINES["editoria"] if chapter in blocks],
        "emittenti": [chapter for chapter in wanted["imprese"] if chapter in blocks and chapter != RAI_IN_MIMIT],
        "rai": [chapter for _, _, chapter in LINES["rai"] if chapter in blocks],
    }

    def add(chapters: Iterable[str], row: str, column: int) -> int:
        return sum(blocks[chapter].get(row, (0, 0, 0))[column] for chapter in chapters)

    for group, chapters in members.items():
        for chapter in chapters:
            law = decrees[group if chapter != RAI_IN_MIMIT else "emittenti"][str(year)].get(chapter)
            if law and add([chapter], "INIZ.", 1) != (law[0] or 0) * 100:
                raise EditoriaError(f"{year}, capitolo {chapter}: il consuntivo non parte dallo stanziamento di legge")
    for row, column in (("P. DEF.", 1), ("PAGATO", 1), ("TOTALE", 1), ("PAGATO", 0)):
        if add(members["editoria"], row, column) != blocks["10.2"].get(row, (0, 0, 0))[column]:
            raise EditoriaError(f"{year}, editoria, {row}: i capitoli non danno il programma 15.4")
    printed = re.search(r"Sostegno finanziario\s+DA COMP\.\s+[\d.]+,\d{2}\s+(?:[\d.]+,\d{2}|-)\s+([\d.]+,\d{2})", texts[f"consuntivo{year}-imprese"])
    action = [chapter for chapter in wanted["imprese"] if chapter in blocks]
    if not printed or add(action, "TOTALE", 1) - add(action, "PAGATO", 1) != cents(printed[1]):
        raise EditoriaError(f"{year}, emittenti: gli importi rimasti da pagare non danno il totale stampato")
    return [{
        "anno": year, "gruppo": group,
        "inizialeCent": add(chapters, "INIZ.", 1), "definitivoCent": add(chapters, "P. DEF.", 1),
        "impegnatoCent": add(chapters, "TOTALE", 1), "pagatoCent": add(chapters, "PAGATO", 1),
        "arretratiCent": add(chapters, "PAGATO", 0),
    } for group, chapters in members.items()]


def build(spec: dict[str, Any]) -> dict[str, Any]:
    artefacts = spec["artefacts"]
    texts = {key: text_of(entry) for key, entry in artefacts.items() if key != "legge"}
    note = texts["nota"]
    decrees: dict[str, dict[str, dict[str, list[int | None]]]] = {group: {} for group in GROUPS}
    for year in YEARS[:-1]:
        for group, (ministry, name) in ACTIONS.items():
            decrees[group][str(year)] = decree_action(texts[f"lb{year}-{ministry}"], name)[1]

    bill: dict[str, dict[str, int | None]] = {}
    baseline: dict[str, int] = {}
    final: dict[str, list[int]] = {}
    for group, (ministry, name) in ACTIONS.items():
        chapters = set(decrees[group]["2026"]) | {chapter for _, _, chapter in LINES[group]}
        source = {chapter: "imprese" if chapter == RAI_IN_MIMIT else ministry for chapter in chapters}
        read = {chapter: bill_chapter(texts[f"dlb2027-{source[chapter]}"], chapter) for chapter in chapters}
        bill[group] = {chapter: row[1] if row else None for chapter, row in read.items()}
        baseline[group] = sum(row[0] for chapter, row in read.items() if row and chapter != RAI_IN_MIMIT)
        final[group] = note_action(note, name)

    groups: dict[str, Any] = {}
    bridge: dict[str, Any] = {}
    for group in GROUPS:
        def series(chapter: str, group: str = group) -> list[int | None]:
            years = decrees["emittenti" if chapter == RAI_IN_MIMIT else group]
            law = [(years[str(year)].get(chapter) or [None])[0] for year in YEARS[:-1]]
            return law + [bill["emittenti" if chapter == RAI_IN_MIMIT else group].get(chapter)]

        lines = [{"id": key, "nome": name, "capitolo": chapter, "valori": series(chapter)} for key, name, chapter in LINES[group]]
        named = {chapter for _, _, chapter in LINES[group]} | {RAI_IN_MIMIT}
        others = sorted((set(decrees[group]["2026"]) | {c for year in decrees[group].values() for c in year}) - named) if group == "emittenti" else []
        if others:
            columns = [series(chapter) for chapter in others]
            lines.append({"id": "altre-spese", "nome": "Altre spese", "capitolo": None, "valori": [total(column[i] for column in columns) for i in range(len(YEARS))]})
        government = total(value for chapter, value in bill[group].items() if chapter != RAI_IN_MIMIT)
        voted = final[group][0]
        check_note_bridge(note, total(bill[group].values()), voted, ACTIONS[group][1])
        if group in AMENDMENTS:
            key, name = AMENDMENTS[group]
            lines.append({"id": key, "nome": name, "capitolo": None, "valori": [None] * (len(YEARS) - 1) + [voted - government]})
        bridge[group] = {"leggeVigente": baseline[group], "governo": government - baseline[group], "camera": voted - government}
        totals = [total(line["valori"][i] for line in lines) for i in range(len(YEARS))]
        if totals[-1] != voted:
            raise EditoriaError(f"{group}: le voci del 2027 non danno il totale della legge ({voted})")
        groups[group] = {"totale": totals, "successivi": {"2028": final[group][1], "2029": final[group][2]}, "voci": lines}

    consuntivo = [row for year in CLOSED_YEARS for row in closed_year(year, texts, spec, decrees)]

    law_pages = [subprocess.run(["pdftotext", "-layout", *options, str(ROOT / artefacts["legge"]["path"]), "-"], check=True, capture_output=True).stdout.decode("utf-8").split("\f") for options in GAZETTE_COLUMNS]
    text_of(artefacts["legge"], "-l", "1")
    commi = commi_index(due_colonne(*law_pages))
    rules = []
    for key, numbers, name, inside, amounts, phrases in RULES:
        quoted = " ".join(commi.get(number, {}).get("text", "") for number in numbers)
        missing = [phrase for phrase in phrases if phrase not in quoted]
        if missing:
            raise EditoriaError(f"comma {key}: la legge non dice «{missing[0]}»")
        rules.append({"comma": key, "nome": name, "dentro": inside, "importi": {str(year): value for year, value in amounts.items()}})

    outside = [{
        "id": key, "nome": name, "capitolo": chapter,
        "valori": [decree_chapter(texts[f"lb{year}-mef"], chapter) for year in YEARS[:-1]] + [(bill_chapter(texts["dlb2027-mef"], chapter) or (None, None))[1]],
    } for key, name, chapter in OUTSIDE]

    return {
        "schemaVersion": 1, "version": spec["version"], "observedAt": spec["observedAt"], "legge": spec["legge"], "anni": YEARS,
        "gruppi": groups, "bilancio2027": bridge, "consuntivo": consuntivo, "norme": rules, "fuori": outside,
        "fonti": [{"id": key, "label": entry["label"], "url": entry["url"], "sha256": entry["sha256"]} for key, entry in artefacts.items()],
    }


def validate(data: dict[str, Any]) -> None:
    years = data["anni"]
    for source in data["fonti"]:
        if not re.fullmatch(r"[0-9a-f]{64}", source["sha256"]) or not source["url"].startswith("https://"):
            raise EditoriaError(f"fonte {source['id']}: indirizzo o impronta mancante")
    for group in GROUPS:
        entry = data["gruppi"][group]
        lines = entry["voci"]
        if len({line["id"] for line in lines}) != len(lines):
            raise EditoriaError(f"{group}: voce ripetuta")
        if any(len(line["valori"]) != len(years) for line in lines):
            raise EditoriaError(f"{group}: una voce non copre tutti gli anni")
        if entry["totale"] != [total(line["valori"][i] for line in lines) for i in range(len(years))]:
            raise EditoriaError(f"{group}: le voci non danno il totale")
    for group in GROUPS:
        if sum(data["bilancio2027"].get(group, {}).values()) != data["gruppi"][group]["totale"][-1]:
            raise EditoriaError(f"{group}: il passaggio al 2027 non arriva alla legge")
    for row in data["consuntivo"]:
        if not 0 <= row["pagatoCent"] <= row["impegnatoCent"] <= row["definitivoCent"]:
            raise EditoriaError(f"{row['anno']} {row['gruppo']}: pagato, impegnato e definitivo incoerenti")
        if row["inizialeCent"] != data["gruppi"][row["gruppo"]]["totale"][years.index(row["anno"])] * 100:
            raise EditoriaError(f"{row['anno']} {row['gruppo']}: lo stanziamento iniziale non è quello di legge")


def serialise(data: dict[str, Any]) -> str:
    return json.dumps(data, ensure_ascii=False, indent=1) + "\n"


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
            raise EditoriaError("il file non corrisponde al source lock")
        print(f"Editoria e media: {OUTPUT.relative_to(ROOT)} valido")
        return
    if args.fetch:
        fetch(spec)
    data = build(spec)
    validate(data)
    if args.write:
        OUTPUT.write_text(serialise(data), encoding="utf-8")
    print(json.dumps({group: entry["totale"] for group, entry in data["gruppi"].items()}))


if __name__ == "__main__":
    main()
