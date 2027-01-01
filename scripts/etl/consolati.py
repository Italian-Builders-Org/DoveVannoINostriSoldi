#!/usr/bin/env python3
"""Italian consular network: State accounts, offices, staff, services and registered citizens.

Inputs, locked by bytes and SHA-256 in scripts/etl/specs/consolati.source.json: three editions of the
statistical yearbook of the Foreign Ministry, three years of State accounts (spending of the Ministry and
revenue), the decree with the number of citizens in the election list (AIRE merged with the consular registers) and the ISTAT census report.

Rules:
- appropriated, committed and paid stay three separate amounts; consular fees are revenue and are never
  taken off the spending;
- embassies and consulates share programmes and chapters: nothing here splits them;
- staff by office exists for the 85 consular offices. Embassies serve citizens too, but the yearbook does
  not say how many of their staff do: their staff is left empty, not estimated;
- an empty cell of the yearbook means «no cases» and stays null, "nd" means not available;
- every office table must give the country and area totals printed by the yearbook, every chapter list the
  total of its programme.

  --fetch   downloads the sources into .cache and checks them
  --write   builds and writes the committed file (needs pdftotext)
  --check   committed file against spec and contract (offline)
"""

from __future__ import annotations

import argparse
import html
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any

from comuni_riscossione import file_sha, serialize, sha256

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/consolati.source.json"
TYPES = {"Amb.": "ambasciata", "C.G.": "consolato generale", "C.": "consolato", "V.C.G.": "vice consolato generale",
         "Ag.": "agenzia consolare", "DDS": "delegazione diplomatica speciale"}
SERVICES = ["passaporti", "carteIdentita", "documentiViaggio", "statoCivile", "cittadinanza"]
STAFF = ["diplomatici", "dirigenti", "aree", "contratto", "esperti", "distaccati", "personale"]
OFFICE_COLUMNS = ["area", "paese", "sede", "tipo", "iscritti", *SERVICES, *STAFF]
MONEY_COLUMNS = ["iniziale", "stanziato", "impegnato", "pagatoCompetenza", "pagatoResidui", "pagato"]
NUMBER = re.compile(r"^(?:\d{1,3}(?:\.\d{3})*|\d{4}|-|nd)$")
AMOUNT = r"[+-]?\d{1,3}(?:\.\d{3})*,\d\d"

COLUMN_SLACK = 16
COLUMN_WIDTH = 17.5

Word = tuple[float, float, float, float, str]


class ConsolatiError(ValueError):
    """The sources do not say what the page would write."""


def integer(text: str) -> int | None:
    """Digits of the yearbook; a dash is «no cases», "nd" is «not available»: neither is a zero."""
    return None if text in ("-", "nd") else int(text.replace(".", ""))


def cents(text: str) -> int:
    return int(re.sub(r"[+.,]", "", text))


# --- yearbook tables, read by position on the page ---

def pdf_words(path: Path, first: int, last: int) -> list[list[Word]]:
    text = subprocess.run(["pdftotext", "-bbox", "-f", str(first), "-l", str(last), str(path), "-"], capture_output=True, text=True, check=True).stdout
    pattern = re.compile(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>')
    return [[(float(a), float(b), float(c), float(d), html.unescape(word)) for a, b, c, d, word in pattern.findall(page)] for page in text.split("<page ")[1:]]


def page_lines(words: list[Word], tolerance: float = 2.5) -> list[tuple[float, list[Word]]]:
    lines: list[tuple[float, list[Word]]] = []
    for word in sorted(words, key=lambda w: (w[1] + w[3], w[0])):
        middle = (word[1] + word[3]) / 2
        if lines and abs(lines[-1][0] - middle) < tolerance:
            lines[-1][1].append(word)
        else:
            lines.append((middle, [word]))
    return [(middle, sorted(line)) for middle, line in lines]


def page_edges(words: list[Word], edges: list[float], office_x: float) -> list[float]:
    """Right edges of the columns on this page: the yearbook moves them by a few points from page to page."""
    found: list[list[float]] = []
    for _, line in page_lines(words):
        if line[0][4] == "Fonte:":
            break
        if any(word[4] in TYPES and word[0] < office_x for word in line):
            for right in sorted(word[2] for word in line if NUMBER.match(word[4]) and word[2] > edges[0] - 45):
                group = next((g for g in found if abs(g[0] - right) < 6), None)
                if group is None:
                    found.append([right])
                else:
                    group.append(right)
    # A column with no cases on the whole page leaves no trace and keeps the position of the specification;
    # a few numbers printed out of line do not move the column of all the others.
    moved = list(edges)
    for group in sorted(found, key=len):
        centre = sum(group) / len(group)
        at = min(range(len(edges)), key=lambda i: abs(edges[i] - centre))
        if abs(edges[at] - centre) > COLUMN_SLACK:
            raise ConsolatiError(f"colonna non riconosciuta a {centre:.0f}")
        moved[at] = centre
    return moved


def read_page(words: list[Word], edges: list[float], office_x: float, tolerance: float = COLUMN_SLACK) -> list[dict[str, Any]]:
    """Rows of one page. `edges` are the right edges of the numeric columns, `office_x` where office names start."""
    rows: list[dict[str, Any]] = []
    labels: list[tuple[float, Word]] = []
    first = edges[0] - 45
    edges = page_edges(words, edges, office_x)
    started = False
    for middle, line in page_lines(words):
        texts = [word[4] for word in line]
        if texts[0] == "Fonte:":
            break
        kind = next((word for word in line if word[4] in TYPES and word[0] < office_x), None)
        numbers = [word for word in line if NUMBER.match(word[4]) and word[2] > first]
        total = "Totale" in texts and bool(numbers)
        if texts[0] in ("f", "m") and not kind:
            continue
        if kind or total:
            started = True
            cells: list[str | None] = [None] * len(edges)
            for word in numbers:
                at = min(range(len(edges)), key=lambda i: abs(edges[i] - word[2]))
                if abs(edges[at] - word[2]) > tolerance or cells[at] is not None:
                    raise ConsolatiError(f"numero fuori colonna: {' '.join(texts)}")
                cells[at] = word[4]
            rows.append({"y": middle, "type": ("V.C.G." if "Vice" in texts else "C.G." if "G." in texts else kind[4]) if kind else None, "typeX": kind[0] if kind else 0, "total": total, "cells": cells, "words": []})
        labels += [(middle, word) for word in line if word not in numbers and word is not kind and word[4] not in ("C.", "G.", "Vice")]
    if not started:
        raise ConsolatiError("pagina senza righe")
    for middle, word in labels:
        # A name on two lines sits just above and below its numbers.
        near = min(rows, key=lambda row: abs(row["y"] - middle))
        if abs(near["y"] - middle) <= 9.5 and word[2] <= first + 22:
            near["words"].append((middle, word))
    return rows


def joined(words: list[tuple[float, Word]]) -> str:
    return re.sub(r"\s+", " ", " ".join(word[4] for _, word in sorted(words, key=lambda item: (round(item[0]), item[1][0])))).strip().replace("’", "'")


def read_table(path: Path, table: dict[str, Any], names: dict[str, str]) -> dict[str, Any]:
    """All the offices of one area with the printed totals, which must be their sums."""
    offices: dict[tuple[str, str], list[int | None]] = {}
    kinds: dict[tuple[str, str], str] = {}
    country = ""
    area: list[int | None] | None = None
    pending: list[tuple[str, str]] = []
    first, last = table["pages"]
    for page in pdf_words(path, first, last):
        for row in read_page(page, table["edges"], table["officeX"]):
            values = [None if cell is None else integer(cell) for cell in row["cells"]]
            if row["total"]:
                label = joined(row["words"])
                closed = label.replace("Totale", "").strip()
                group = pending if names.get(closed, closed) == country else None
                if group is None and not area_label(label):
                    raise ConsolatiError(f"totale di un gruppo sconosciuto: {label}")
                expected = [total([offices[key][i] for key in (group or offices)]) for i in range(len(values))]
                if [v or 0 for v in values] != expected:
                    raise ConsolatiError(f"{label}: totale stampato {values}, somma delle sedi {expected}")
                if group is None:
                    area = values
                continue
            left = joined([item for item in row["words"] if item[1][0] < row["typeX"]])
            name = joined([item for item in row["words"] if item[1][0] > row["typeX"]])
            if left and names.get(left, left) != country:
                # A table going on to the next page repeats the country: it is still the same group.
                country, pending = names.get(left, left), []
            key = (country, names.get(name, name))
            if not all(key) or key in offices:
                raise ConsolatiError(f"sede senza nome o ripetuta: {key}")
            offices[key] = values
            kinds[key] = TYPES[row["type"]]
            pending.append(key)
    if area is None:
        raise ConsolatiError(f"manca il totale dell'area a pagina {last}")
    return {"offices": offices, "kinds": kinds, "total": area}


def area_label(label: str) -> bool:
    return any(name in label for name in ("Unione europea", "Europa (extra", "Americhe", "Mediterraneo", "sub-sahariana", "Asia e", "Africa"))


def total(values: list[int | None]) -> int:
    return sum(value or 0 for value in values)


# --- State accounts ---

def read_block(lines: list[str], at: int) -> dict[str, int]:
    """One chapter or programme: residues, competence and cash are three columns, and an empty one is left blank."""
    wanted = ("INIZ.", "P. DEF.", "PAGATO", "TOTALE", "RS31/12")
    found: dict[str, list[tuple[int, int]]] = {}
    for line in lines[at:at + 40]:
        for name in wanted:
            label = re.search(rf"(?:^|\s){re.escape(name)}(?:\s|$)", line)
            if name not in found and label:
                found[name] = [(match.end(), cents(match.group())) for match in re.finditer(AMOUNT, line) if match.start() > label.start()]
        if "RS31/12" in found:
            break
    if set(found) != set(wanted):
        raise ConsolatiError(f"blocco incompleto alla riga {at + 1}")
    # The cash column is the last one of the block; each column is 17 or more characters wide.
    cash_edge = max([end for name in wanted[:4] for end, _ in found[name]], default=0)

    def column(name: str, index: int) -> int:
        """index 0 residues, 1 competence, 2 cash."""
        values = [value for end, value in found[name] if 2 - round((cash_edge - end) / COLUMN_WIDTH) == index]
        if len(values) > 1:
            raise ConsolatiError(f"{name}: due importi nella stessa colonna alla riga {at + 1}")
        return values[0] if values else 0

    block = {"iniziale": column("INIZ.", 1), "stanziato": column("P. DEF.", 1), "impegnato": column("TOTALE", 1),
             "pagatoCompetenza": column("PAGATO", 1), "pagatoResidui": column("PAGATO", 0), "pagato": column("PAGATO", 2)}
    if block["pagatoCompetenza"] + block["pagatoResidui"] != block["pagato"]:
        raise ConsolatiError(f"i pagamenti non danno la cassa alla riga {at + 1}: {block}")
    return block


def read_programmes(text: str, programmes: list[str]) -> dict[str, dict[str, int]]:
    """Programme totals, from the table by mission and programme."""
    lines = text.split("\n")
    start = next(i for i, line in enumerate(lines) if "CONTO CONSUNTIVO PER MISSIONE/PROGRAMMA/C.O.F.O.G" in line)
    found: dict[str, dict[str, int]] = {}
    for at in range(start, len(lines)):
        for code in programmes:
            if code not in found and re.match(rf"^\s+1\.\d+\s", lines[at]) and "INIZ." in lines[at]:
                if f"({code})" in " ".join(line[:62] for line in lines[at:at + 4]):
                    found[code] = read_block(lines, at)
    if set(found) != set(programmes):
        raise ConsolatiError(f"programmi mancanti: {set(programmes) - set(found)}")
    return found


def read_chapters(text: str, code: str, actions: list[str]) -> list[dict[str, Any]]:
    """Chapters of a programme with the action they belong to, from the list by chapter."""
    lines = text.split("\n")
    start = next(i for i, line in enumerate(lines) if "SPESA - CONSUNTIVO PER CAPITOLI" in line)
    end = next(i for i, line in enumerate(lines) if "CONSUNTIVO PER CAPITOLI/PIANI GESTIONALI" in line)
    heads = [i for i in range(start, end) if re.match(r"^\s{2,5}\d\.\d+\s{4,}\S", lines[i])]
    first = next(i for i in heads if f"({code})" in " ".join(line.strip() for line in lines[i:i + 3]))
    last = next((i for i in heads if i > first), end)
    chapters: list[dict[str, Any]] = []
    action = ""
    for at in range(first, last):
        opening = re.sub(r"\s+", " ", " ".join(line.strip() for line in lines[at:at + 3]))
        action = next((name for name in actions if lines[at].strip() and opening.startswith(name)), action)
        match = re.match(r"^ {0,4}(\d{4}) {2,4}(\S.*)$", lines[at])
        if match and "INIZ." in lines[at]:
            chapters.append({"capitolo": match.group(1), "azione": action, **read_block(lines, at)})
    if not chapters or any(not chapter["azione"] for chapter in chapters):
        raise ConsolatiError(f"{code}: capitoli senza azione")
    return chapters


def read_revenue(text: str) -> dict[str, int]:
    """Amounts paid into the State budget: chapter 2121, articles 2 and 3, and chapter 3534."""
    lines = text.split("\n")

    def paid(opening: str, label: str) -> int:
        at = next(i for i, line in enumerate(lines) if re.match(opening, line) and label in line)
        for line in lines[at:at + 24]:
            if "VERSATO" in line:
                values = re.findall(AMOUNT, line)
                return cents(values[-1])
        raise ConsolatiError(f"{label}: versamenti non trovati")

    return {
        "cittadinanza": paid(r"^ {2,4}02 ", "PROVENTI DERIVANTI DAL VERSAMENTO DEL"),
        "dirittiConsolari": paid(r"^ {2,4}03 ", "DIRITTI INTROITATI DAGLI UFFICI DIPLOMATICI"),
        "differenzeValuta": paid(r"^ 3534 ", "SOMME DA VERSARE PER DIFFERENZE"),
    }


# --- residents ---

def read_istat(text: str, countries: dict[str, str]) -> dict[str, int]:
    start = text.index("PROSPETTO 11. CITTADINI ITALIANI RESIDENTI ALL'ESTERO")
    table = text[start:start + 9000]
    found: dict[str, int] = {}
    for label, country in {**countries, "Totale": "totale"}.items():
        match = re.search(rf"^ *{re.escape(label)} +([\d.]+) +([\d.]+) +([\d.]+) +[\d,]+ ", table, re.M)
        if not match:
            raise ConsolatiError(f"ISTAT: manca {label}")
        men, women, both = (int(value.replace(".", "")) for value in match.groups())
        if men + women != both:
            raise ConsolatiError(f"ISTAT, {label}: maschi e femmine non danno il totale")
        found[country] = both
    return found


def read_aire(text: str) -> dict[str, int]:
    found = {}
    for label in ("Europa", "America meridionale", "America settentrionale e centrale", "Africa, Asia, Oceania e Antartide"):
        match = re.search(rf"{label}: ([\d.]+)[;.]", text)
        if not match:
            raise ConsolatiError(f"AIRE: manca {label}")
        found[label] = int(match.group(1).rstrip(".").replace(".", ""))
    return found


def read_visas(path: Path, table: dict[str, Any], names: dict[str, str]) -> dict[str, list[int]]:
    text = subprocess.run(["pdftotext", "-layout", "-f", str(table["page"]), "-l", str(table["page"]), str(path), "-"], capture_output=True, text=True, check=True).stdout
    found: dict[str, list[int]] = {}
    printed: list[int] = []
    for line in text.split("\n"):
        match = re.match(r"^ *(\D*?) +([\d.]+|-) +([\d.]+|-) +([\d.]+|-) +([\d.]+|-) *$", line)
        if not match:
            continue
        values = [integer(value) or 0 for value in match.groups()[1:]]
        label = match.group(1).strip()
        if not label or label.startswith("Totale"):
            printed = values
        else:
            label = label.replace("’", "'")
            found[names.get(label, label)] = values
    if not printed or printed != [sum(row[i] for row in found.values()) for i in range(4)]:
        raise ConsolatiError(f"visti a pagina {table['page']}: il totale non è la somma dei Paesi")
    return found


# --- contract ---

def rows_of(table: dict[str, Any]) -> list[dict[str, Any]]:
    return [dict(zip(table["columns"], row, strict=True)) for row in table["rows"]]


def validate(data: dict[str, Any]) -> None:
    """Contract of the committed file: totals must come from its own rows."""
    if data["sedi"]["columns"] != OFFICE_COLUMNS:
        raise ConsolatiError("colonne diverse da quelle attese")
    offices = rows_of(data["sedi"])
    if len({(o["paese"], o["sede"]) for o in offices}) != len(offices):
        raise ConsolatiError("sede ripetuta")
    for area in data["aree"]:
        mine = [o for o in offices if o["area"] == area["area"]]
        for column in ("iscritti", *SERVICES, *STAFF):
            if total([o[column] for o in mine]) != area[column]:
                raise ConsolatiError(f"{area['area']}, {column}: le sedi non danno il totale dell'area")
    last = data["anni"][-1]
    for column in ("iscritti", *SERVICES):
        if sum(area[column] for area in data["aree"]) != last[column]:
            raise ConsolatiError(f"{column}: le aree non danno il totale dell'anno")
    if sum(area["personale"] for area in data["aree"]) != last["personaleConsolati"]:
        raise ConsolatiError("personale: le aree non danno il totale")
    for office in offices:
        staff = [office[column] for column in STAFF]
        if (office["personale"] is None) != (office["tipo"] in ("ambasciata", "delegazione diplomatica speciale")):
            raise ConsolatiError(f"{office['sede']}: personale attribuito a un'ambasciata o mancante a un consolato")
        if office["personale"] is not None and total(staff[:-1]) != staff[-1]:
            raise ConsolatiError(f"{office['sede']}: le categorie non danno il personale")
    spending = data["bilancio"]
    for row in spending["programmi"]:
        if row["pagatoCompetenza"] + row["pagatoResidui"] != row["pagato"] or row["impegnato"] > row["stanziato"]:
            raise ConsolatiError(f"{row['anno']} {row['programma']}: conti incoerenti")
    year = max(row["anno"] for row in spending["programmi"])
    for row in spending["programmi"]:
        if row["anno"] != year:
            continue
        mine = [c for c in spending["capitoli"] if c["programma"] == row["programma"]]
        for column in MONEY_COLUMNS:
            if sum(c[column] for c in mine) != row[column]:
                raise ConsolatiError(f"{row['programma']}, {column}: i capitoli non danno il programma")
    residents = data["residenti"]
    if residents["anagrafeConsolare"] != last["iscritti"] or any(row["anagrafeConsolare"] <= 0 or row["istat"] <= 0 for row in residents["paesi"]):
        raise ConsolatiError("residenti: Paese senza iscritti o totale diverso dall'annuario")
    if any(not source["url"].startswith("https://") for source in data["fonti"]):
        raise ConsolatiError("fonte senza indirizzo")


def build(spec: dict[str, Any]) -> dict[str, Any]:
    files = {name: locked(name, entry) for name, entry in spec["files"].items()}
    names = spec["names"]
    book = files["annuario-2026"]
    offices, areas = [], []
    visas: dict[str, list[int]] = {}
    for area, tables in spec["tables"].items():
        registry, services, staff = (read_table(book, tables[name], names) for name in ("iscritti", "servizi", "personale"))
        if set(registry["offices"]) != set(services["offices"]):
            raise ConsolatiError(f"{area}: sedi diverse fra iscritti e servizi: {set(registry['offices']) ^ set(services['offices'])}")
        missing = set(staff["offices"]) - set(registry["offices"])
        if missing:
            raise ConsolatiError(f"{area}: personale di sedi senza anagrafe: {missing}")
        for key, values in registry["offices"].items():
            offices.append([area, *key, registry["kinds"][key], values[2], *services["offices"][key][:5], *staff["offices"].get(key, [None] * len(STAFF))])
        areas.append({"area": area, **dict(zip(["iscritti", *SERVICES, *STAFF], [registry["total"][2], *services["total"][:5], *[v or 0 for v in staff["total"]]], strict=True))})
        visas |= read_visas(book, tables["visti"], names)
    programmes = []
    chapters = []
    revenue = []
    for year in spec["accountYears"]:
        text = plain(files[f"spesa-{year}"])
        totals = read_programmes(text, list(spec["programmes"]))
        programmes += [{"anno": year, "programma": code, "nome": spec["programmes"][code]["name"], **totals[code]} for code in spec["programmes"]]
        if year == spec["accountYears"][-1]:
            for code, entry in spec["programmes"].items():
                for chapter in read_chapters(text, code, entry["actions"]):
                    chapters.append({"programma": code, "nome": spec["chapters"].get(chapter["capitolo"]), **chapter})
        revenue.append({"anno": year, **read_revenue(plain(files[f"entrate-{year}"]))})
    registered = {country: total([o[4] for o in offices if o[1] == country]) for country in spec["istatCountries"].values()}
    istat = read_istat(plain(files["istat"]), spec["istatCountries"])
    aire = read_aire(plain(files["aire"]))
    data = {
        "schemaVersion": 1, "datasetId": "consolati", "version": spec["version"], "observedAt": spec["observedAt"],
        "importi": "centesimi di euro",
        "sedi": {"columns": OFFICE_COLUMNS, "rows": offices}, "aree": areas,
        "anni": [read_year(files[f"annuario-{entry['edition']}"], entry) for entry in spec["editions"]],
        "visti": [{"paese": country, "trattati2024": v[0], "rilasciati2024": v[1], "trattati2025": v[2], "rilasciati2025": v[3]} for country, v in visas.items()],
        "bilancio": {"programmi": programmes, "capitoli": chapters, "entrate": revenue},
        "residenti": {
            "anagrafeConsolare": sum(o[4] for o in offices), "aire": sum(aire.values()), "aireRipartizioni": [{"ripartizione": k, "residenti": v} for k, v in aire.items()],
            "istat": istat.pop("totale"), "paesi": [{"paese": c, "anagrafeConsolare": registered[c], "istat": n} for c, n in istat.items() if c in registered],
        },
        "fonti": spec["sources"],
    }
    validate(data)
    return data


def read_year(path: Path, entry: dict[str, Any]) -> dict[str, Any]:
    """Network totals printed by one edition: the yearbook of year N describes the end of N-1."""
    def last_total(page: int) -> list[int | None]:
        lines = [line for line in plain(path, page, page).split("\n") if re.match(r"^ *Totale +\d", line)]
        return [integer(value) for value in re.sub(r"\s\d+,\d+%|-?\d+,\d+%", "", lines[-1]).split()[1:]]

    registry, services = last_total(entry["registry"]), last_total(entry["services"])
    consulates, embassies = last_total(entry["consulates"]), last_total(entry["embassies"])
    return {"anno": entry["year"], "iscritti": registry[2], **dict(zip([*SERVICES, "attiNavigazione", "attiNotarili"], services, strict=True)),
            "personaleConsolati": consulates[-1], "personaleAmbasciate": embassies[-1], "ufficiConsolari": entry["offices"]}


def plain(path: Path, first: int = 1, last: int = 9999) -> str:
    return subprocess.run(["pdftotext", "-layout", "-f", str(first), "-l", str(last), str(path), "-"], capture_output=True, text=True, check=True).stdout


def locked(name: str, entry: dict[str, Any]) -> Path:
    path = ROOT / entry["path"]
    if not path.exists():
        raise ConsolatiError(f"manca {entry['path']} (usa --fetch)")
    if path.stat().st_size != entry["bytes"] or file_sha(path) != entry["sha256"]:
        raise ConsolatiError(f"{name}: il file non corrisponde al source lock")
    return path


def fetch(spec: dict[str, Any]) -> None:
    for name, entry in spec["files"].items():
        target = ROOT / entry["path"]
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            request = urllib.request.Request(entry["url"], headers={"User-Agent": "Mozilla/5.0 (DVNS-ETL/1.0)"})
            with urllib.request.urlopen(request, timeout=300) as response:  # noqa: S310
                target.write_bytes(response.read())
        locked(name, entry)


def check(spec: dict[str, Any]) -> None:
    body = (ROOT / spec["output"]["path"]).read_bytes()
    if len(body) != spec["output"]["bytes"] or sha256(body) != spec["output"]["sha256"]:
        raise ConsolatiError("file: byte o SHA-256 diversi dalla specifica")
    validate(json.loads(body))


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    for name in ("fetch", "write", "check"):
        parser.add_argument(f"--{name}", action="store_true")
    args = parser.parse_args()
    spec = json.loads(DEFAULT_SPEC.read_text(encoding="utf-8"))
    try:
        if args.check:
            check(spec)
            print("consolati: file conforme")
            return 0
        if args.fetch:
            fetch(spec)
        body = serialize(build(spec))
        if args.write:
            (ROOT / spec["output"]["path"]).write_bytes(body)
        print(f"consolati: {len(body)} byte, sha256 {sha256(body)}")
    except (ConsolatiError, FileNotFoundError, KeyError) as error:
        print(f"consolati: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
