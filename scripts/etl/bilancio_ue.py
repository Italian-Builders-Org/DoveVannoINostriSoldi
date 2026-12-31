#!/usr/bin/env python3
"""What each member State pays to the EU budget and what it receives, 2000-2025.

Input: the workbook of the European Commission "EU spending and revenue", one sheet
per year, and the population of Eurostat (a small versioned table).

Rules:
- "versato" is the national contribution as the Commission defines it: customs duties
  are not in it, because they are collected at the border for the Union. They are kept
  apart ("dazi"), net of the share that each State keeps to collect them;
- "ricevuto" is the expenditure allocated to the State from the ordinary budget.
  Next Generation EU grants are apart ("ngeu"); its loans are not in the workbook;
- "saldo" = ricevuto - versato. "saldoOperativo" is the operating budgetary balance of
  the Commission: without administration, with contributions scaled to the expenditure,
  so that the balances of all the States add up to zero;
- a State appears only in the years of membership. A cell without a figure is null,
  never zero;
- totals printed in the workbook must match the sum of their lines, and the figures of
  Italy must match the ones published by the Italian Court of Auditors.

Every line of every sheet is kept in "dettaglio". The full payload is not versioned:
only the receipt is committed.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import urllib.request
import warnings
from pathlib import Path
from typing import Any

import openpyxl

from comuni_riscossione import file_sha, serialize, sha256

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/bilancio-ue.source.json"
DEFAULT_OUTPUT = GEN / "bilancio-ue.json"
DEFAULT_RECEIPT = GEN / "bilancio-ue.receipt.json"

COUNTRIES = {
    "BE": "Belgio", "BG": "Bulgaria", "CZ": "Cechia", "DK": "Danimarca", "DE": "Germania", "EE": "Estonia", "IE": "Irlanda",
    "EL": "Grecia", "ES": "Spagna", "FR": "Francia", "HR": "Croazia", "IT": "Italia", "CY": "Cipro", "LV": "Lettonia",
    "LT": "Lituania", "LU": "Lussemburgo", "HU": "Ungheria", "MT": "Malta", "NL": "Paesi Bassi", "AT": "Austria", "PL": "Polonia",
    "PT": "Portogallo", "RO": "Romania", "SI": "Slovenia", "SK": "Slovacchia", "FI": "Finlandia", "SE": "Svezia", "UK": "Regno Unito",
}
ENTRY = {**dict.fromkeys(("CZ", "EE", "CY", "LV", "LT", "HU", "MT", "PL", "SI", "SK"), 2004), "BG": 2007, "RO": 2007, "HR": 2013}
LAST = {"UK": 2020}
TOTALS = ["totale", "conDestinazione", "ngeuInclusi", "altro", "extraUe", "ue"]
HEADINGS = {"total": "totale", "earmarked": "conDestinazione", "other": "altro", "non-eu": "extraUe"}

# The lines that say what the money is for, in one scheme for four budget periods.
GROUPS = {
    "agricoltura": "Agricoltura, pesca e ambiente",
    "coesione": "Fondi di coesione",
    "ricerca": "Ricerca, istruzione e imprese",
    "sicurezza": "Migranti, sicurezza ed emergenze",
    "amministrazione": "Uffici europei",
    "altro": "Altro",
}
GROUP_OF = {
    range(2000, 2007): {"1": "agricoltura", "2": "coesione", "3": "ricerca", "4": "altro", "5": "amministrazione", "6": "altro", "7": "altro", "8": "altro"},
    range(2007, 2014): {"1.1": "ricerca", "1.2": "coesione", "2": "agricoltura", "3": "sicurezza", "4": "altro", "5": "amministrazione", "6": "altro"},
    range(2014, 2021): {"1.1": "ricerca", "1.2": "coesione", "2": "agricoltura", "3": "sicurezza", "4": "altro", "5": "amministrazione", "6": "altro",
                        "8": "altro", "9": "sicurezza"},
    range(2021, 2026): {"1": "ricerca", "2.1": "coesione", "2.2": "ricerca", "3": "agricoltura", "4": "sicurezza", "5": "sicurezza", "6": "altro",
                        "7": "amministrazione", "O": "altro", "S": "sicurezza"},
}
ACCOUNT_COLUMNS = ["paese", "anno", "versato", "iva", "rnl", "sconti", "plastica", "conguagli", "dazi", "ricevuto", *GROUPS, "ngeu",
                   "saldo", "saldoOperativo", "redditoNazionale", "popolazione"]
UNION_COLUMNS = ["anno", *TOTALS, "ngeu", "versato", "dazi"]
TOLERANCE = 0.02


class BilancioUeError(ValueError):
    pass


Values = dict[str, float | None]
Line = dict[str, Any]


# ── Pure steps (unit tested) ────────────────────────────────────────────────

def members(year: int) -> list[str]:
    return [c for c in COUNTRIES if ENTRY.get(c, 0) <= year <= LAST.get(c, 9999)]


def header(row: tuple[Any, ...]) -> dict[int, str] | None:
    """Columns of the figures, when the row is the one with the names of the States."""
    texts = {i: str(v).strip() for i, v in enumerate(row) if v is not None}
    if "IT" not in texts.values():
        return None
    out: dict[int, str] = {}
    for i, name in ((i, text.rstrip("* ")) for i, text in texts.items()):
        low = name.lower()
        if name in COUNTRIES:
            out[i] = name
        elif low in HEADINGS:
            out[i] = HEADINGS[low]
        elif low.startswith("eu-"):
            out[i] = "ue"
    if len(set(out.values())) != len(out):
        raise BilancioUeError("intestazione con colonne doppie")
    return out


def figure(value: Any, where: str) -> float | None:
    """A dash, "n.a." or an empty cell is a missing figure, not a zero."""
    if value is None or (isinstance(value, str) and value.strip() in ("", "-", "n.a.")):
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise BilancioUeError(f"{where}: cella non numerica ({value!r})")
    return round(float(value), 6)


def read_sheet(year: int, rows: list[tuple[Any, ...]]) -> list[Line]:
    """Every line of one year: section, code, label and figures by column."""
    out: list[Line] = []
    columns: dict[int, str] | None = None
    section = ""
    for number, row in enumerate(rows, 1):
        found = header(row)
        if found:
            columns = found
            title = " ".join(str(v) for v in row if v is not None).upper()
            section = "ngeu" if "NEXTGENERATIONEU" in title else "entrate" if "REVENUE" in title else "spesa"
            continue
        if columns is None:
            continue
        first = min(columns)
        # Some codes of the headings are written as numbers; a number after a text is a stray cell, not part of the name.
        texts: list[str] = []
        for v in row[:first]:
            if (isinstance(v, int) and not texts) or (isinstance(v, str) and v.strip()):
                texts.append(re.sub(r"\s+", " ", str(v)).strip())
        inside = [i for i, v in enumerate(row) if v == "of which NGEU"]
        if inside:
            columns = {**columns, inside[0]: "ngeuInclusi"}
            continue
        if not texts:
            memo = section == "entrate" and any(isinstance(v, str) for v in row[first:])
            if not memo and any(isinstance(row[i], (int, float)) for i in columns if i < len(row)):
                raise BilancioUeError(f"{year}, riga {number}: cifre senza nome")
            continue
        code = texts[0].rstrip(".") if len(texts) > 1 and re.fullmatch(r"[\dOS][\w.]*", texts[0]) else ""
        label = " ".join(texts[1:] if code else texts)
        if not code and (numbered := re.fullmatch(r"(\d)\. (.+)", label)):
            code, label = numbered.groups()
        if section == "spesa" and label.upper().startswith("TOTAL EXPENDITURE"):
            out.append(line(year, number, section, code, label, row, columns))
            section = "entrate" if year <= 2020 else "note"
            continue
        current = "rnl" if label.startswith("Gross National Income") else section
        if current == "note" or label.startswith("*") or not any(isinstance(row[i], (int, float)) for i in columns if i < len(row)):
            continue
        out.append(line(year, number, current, code, label, row, columns))
    if columns is None:
        raise BilancioUeError(f"{year}: intestazione non trovata")
    return out


def line(year: int, number: int, section: str, code: str, label: str, row: tuple[Any, ...], columns: dict[int, str]) -> Line:
    values: Values = {}
    memo = False
    for i, name in sorted(columns.items()):
        value = row[i] if i < len(row) else None
        # In the revenue block of the old sheets a reminder of the UK correction starts inside the row: it is not a figure of the States.
        memo = memo or (section == "entrate" and isinstance(value, str) and value.strip() not in ("", "-"))
        values[name] = None if memo else figure(value, f"{year}, riga {number}, {name}")
    return {"riga": number, "sezione": section, "codice": code, "nome": label, "valori": values}


def only(lines: list[Line], section: str, pattern: str, year: int, needed: bool = True) -> Values:
    found = [item for item in lines if item["sezione"] == section and re.match(pattern, item["nome"], re.I)]
    if len(found) > 1 or (needed and not found):
        raise BilancioUeError(f"{year}: attesa una riga «{pattern}», trovate {len(found)}")
    return found[0]["valori"] if found else {}


def several(lines: list[Line], pattern: str) -> list[Values]:
    return [item["valori"] for item in lines if item["sezione"] == "entrate" and re.match(pattern, item["nome"], re.I)]


def add(parts: list[Values], who: str) -> float:
    return sum(part.get(who) or 0.0 for part in parts)


def same(a: float, b: float, where: str, tolerance: float = TOLERANCE) -> None:
    if abs(a - b) > tolerance:
        raise BilancioUeError(f"{where}: {a:.3f} invece di {b:.3f}")


def group_lines(year: int, lines: list[Line]) -> dict[str, list[Values]]:
    scheme = next(own for years, own in GROUP_OF.items() if year in years)
    out: dict[str, list[Values]] = {name: [] for name in GROUPS}
    seen = set()
    for item in lines:
        if item["sezione"] == "spesa" and item["codice"] in scheme:
            if item["codice"] in seen:
                raise BilancioUeError(f"{year}: rubrica {item['codice']} doppia")
            seen.add(item["codice"])
            out[scheme[item["codice"]]].append(item["valori"])
    return out


def accounts(year: int, lines: list[Line], population: dict[tuple[str, int], int]) -> tuple[list[list[Any]], list[Any]]:
    """Rows of the States and of the Union for one year, after the reconciliations."""
    states = members(year)
    spent = only(lines, "spesa", r"TOTAL EXPENDITURE", year)
    missing = [c for c in states if spent.get(c) is None]
    if missing:
        raise BilancioUeError(f"{year}: spesa mancante per {missing}")
    groups = group_lines(year, lines)
    for who in [*states, "totale", "ue"]:
        same(sum(add(parts, who) for parts in groups.values()), spent[who] or 0.0, f"{year}, {who}: somma delle rubriche")
    same(sum(spent[c] or 0.0 for c in states), spent["ue"] or 0.0, f"{year}: somma dei Paesi")
    same(sum(spent.get(k) or 0.0 for k in ("conDestinazione", "altro", "extraUe", "ue")), spent["totale"] or 0.0, f"{year}: somma delle destinazioni")

    own = only(lines, "entrate", r"TOTAL Own resources", year)
    vat = several(lines, r"(VAT-based own resource|Own resources based on VAT)")
    gni = several(lines, r"(GNI|GNP)-based own resource|Own resources based on GNI")
    discounts = several(lines, r"(UK correction(?! \(2nd)|Lump Sum Reduction|Gross reduction)")
    plastic = several(lines, r"(Own resources based on plastic|Balances and adjustments of balances based on plastic)")
    if year <= 2020:
        contribution = only(lines, "entrate", r"TOTAL national contribution", year)
        customs = [only(lines, "entrate", r"Traditional own resources", year)]
        others = several(lines, r"(Restitutions|JHA adjustment|FSJ adjustment|(Adjustment )?(Retro-active )?implementation .* - NC|Adjustment for implementation|Netting of adjustments|Adjustment (?!retro).*)")
    else:
        balances = only(lines, "entrate", r"TOTAL Balances and adjustments", year)
        customs = several(lines, r"(Sugar levies|Customs duties)")
        contribution = {c: (own.get(c) or 0.0) - add(customs, c) + (balances.get(c) or 0.0) for c in states}
        others = several(lines, r"(Balances and adjustments of balances based on (VAT|GNI)|Netting of adjustments|Adjustment)")
    if len(vat) != 1 or len(gni) != 1 or not discounts or (len(plastic) == 0) != (year <= 2020):
        raise BilancioUeError(f"{year}: righe delle entrate diverse da quelle attese")

    ngeu = only(lines, "ngeu", r"TOTAL NGEU", year, needed=year >= 2021)
    if ngeu:
        parts = [item["valori"] for item in lines if item["sezione"] == "ngeu" and re.fullmatch(r"\d", item["codice"])]
        for who in [*states, "totale", "ue"]:
            same(add(parts, who), ngeu.get(who) or 0.0, f"{year}, {who}: somma di Next Generation EU")
    income = only(lines, "rnl", r"Gross National Income", year)

    paid = {c: contribution[c] or 0.0 for c in states}
    operating = {c: (spent[c] or 0.0) - add(groups["amministrazione"], c) for c in states}
    scale = sum(operating.values()) / sum(paid.values())
    rows = []
    for c in states:
        pieces = [add(vat, c), add(gni, c), add(discounts, c), add(plastic, c), add(others, c)]
        same(sum(pieces), paid[c], f"{year}, {c}: voci del contributo")
        same(paid[c] + add(customs, c), (own.get(c) or 0.0) + (balances.get(c) or 0.0 if year > 2020 else 0.0), f"{year}, {c}: totale delle risorse proprie")
        if not income.get(c):
            raise BilancioUeError(f"{year}, {c}: reddito nazionale mancante")
        got = spent[c] or 0.0
        rows.append([c, year, *(round(v, 3) for v in (paid[c], *pieces[:4], pieces[4], add(customs, c), got)),
                     *(round(add(parts, c), 3) for parts in groups.values()), round(ngeu.get(c) or 0.0, 3) if ngeu else None,
                     round(got - paid[c], 3), round(operating[c] - paid[c] * scale, 3), round(income[c] or 0.0, 1), population.get((c, year))])
    union = [year, *(round(spent[k], 3) if spent.get(k) is not None else None for k in TOTALS), round(ngeu["totale"] or 0.0, 3) if ngeu else None,
             round(sum(paid.values()), 3), round(sum(add(customs, c) for c in states), 3)]
    return rows, union


def cross_check(rows: list[list[Any]], expected: dict[str, dict[str, float]]) -> None:
    """The Court of Auditors adds the customs duties to what Italy pays."""
    italy = {row[1]: dict(zip(ACCOUNT_COLUMNS, row, strict=True)) for row in rows if row[0] == "IT"}
    for year, court in expected.items():
        own = italy[int(year)]
        paid = own["versato"] + own["dazi"]
        same(own["ricevuto"], court["rientri"], f"Corte dei conti {year}, rientri", 0.6)
        same(paid, court["contribuzione"], f"Corte dei conti {year}, contribuzione", 0.6)
        same(own["ricevuto"] - paid, court["saldo"], f"Corte dei conti {year}, saldo", 0.01)
        same(own["ricevuto"] + own["ngeu"] - paid, court["saldoConNgeu"], f"Corte dei conti {year}, saldo con Next Generation EU", 0.6)


def compose(spec: dict[str, Any], sheets: dict[int, list[tuple[Any, ...]]], population: dict[tuple[str, int], int]) -> dict[str, Any]:
    first, last = spec["years"]
    if sorted(sheets) != list(range(first, last + 1)):
        raise BilancioUeError("anni diversi da quelli attesi")
    rows, unions, detail = [], [], []
    for year in sorted(sheets):
        lines = read_sheet(year, sheets[year])
        own, union = accounts(year, lines, population)
        rows += own
        unions.append(union)
        names = list(dict.fromkeys(name for item in lines for name in item["valori"]))
        detail.append({"anno": year, "columns": ["riga", "sezione", "codice", "nome", *names], "rows": [
            # "+ 0.0": a tiny negative amount is rounded to zero, not to minus zero.
            [item["riga"], item["sezione"], item["codice"], item["nome"], *(None if (v := item["valori"].get(n)) is None else round(v, 3) + 0.0 for n in names)] for item in lines]})
    cross_check(rows, spec["crossCheck"]["rows"])
    source, check, people = spec["files"]["commissione"], spec["crossCheck"], spec["populationSource"]
    return {
        "schemaVersion": 1, "datasetId": "bilancio-ue", "version": spec["version"], "observedAt": spec["observedAt"],
        "unita": "milioni di euro a prezzi correnti", "anni": sorted(sheets),
        "paesi": [{"id": c, "nome": name, "dal": max(first, ENTRY.get(c, first)), "al": min(last, LAST.get(c, last))} for c, name in COUNTRIES.items()],
        "gruppi": [{"id": key, "nome": name} for key, name in GROUPS.items()],
        "conti": {"columns": ACCOUNT_COLUMNS, "rows": rows},
        "unione": {"columns": UNION_COLUMNS, "rows": unions},
        "dettaglio": detail,
        "fonti": [
            {"id": "commissione", "nome": source["label"], "ente": "Commissione europea", "url": source["page"], "file": source["url"], "periodo": source["period"], "sha256": source["sha256"]},
            {"id": "popolazione", "nome": people["label"], "ente": "Eurostat", "url": people["url"], "periodo": people["period"]},
            {"id": "corte", "nome": check["label"], "ente": "Corte dei conti", "url": check["url"], "periodo": check["period"]},
        ],
        "condizioni": spec["licence"],
    }


# ── Build ───────────────────────────────────────────────────────────────────

def locked(entry: dict[str, Any]) -> Path:
    path = ROOT / entry["path"]
    if not path.exists():
        raise BilancioUeError(f"manca {entry['path']} (usa --fetch)")
    if path.stat().st_size != entry["bytes"] or file_sha(path) != entry["sha256"]:
        raise BilancioUeError("il file della Commissione non corrisponde al source lock")
    return path


def fetch(entry: dict[str, Any]) -> None:
    target = ROOT / entry["path"]
    if not target.exists() or file_sha(target) != entry["sha256"]:
        target.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(entry["url"], headers={"User-Agent": "DVNS-ETL/1.0"})
        with urllib.request.urlopen(request, timeout=120) as response:  # noqa: S310
            target.write_bytes(response.read())
    locked(entry)


def read_population(path: Path) -> dict[tuple[str, int], int]:
    with path.open(encoding="utf-8", newline="") as stream:
        found = {(row["paese"], int(row["anno"])): int(row["popolazione"]) for row in csv.DictReader(stream)}
    return found


def build(spec: dict[str, Any]) -> dict[str, Any]:
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # the drawings of the workbook are not read
        book = openpyxl.load_workbook(locked(spec["files"]["commissione"]), data_only=True)
    population = read_population(ROOT / spec["population"])
    first, last = spec["years"]
    absent = [(c, y) for y in range(first, last + 1) for c in members(y) if (c, y) not in population]
    if absent:
        raise BilancioUeError(f"popolazione mancante: {absent}")
    return compose(spec, {int(name): list(book[name].iter_rows(values_only=True)) for name in book.sheetnames}, population)


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--fetch", action="store_true", help="scarica la fonte in .cache e la verifica")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    if args.write and not re.fullmatch(r"[0-9a-f]{40}", args.code_sha or ""):
        print("bilancio-ue: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
        return 1
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    try:
        if args.fetch:
            fetch(spec["files"]["commissione"])
        payload = serialize(data := build(spec))
    except BilancioUeError as error:
        print(f"bilancio-ue: {error}", file=sys.stderr)
        return 1
    if args.write:
        DEFAULT_OUTPUT.write_bytes(payload)
        DEFAULT_RECEIPT.write_text(json.dumps({
            "schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha,
            "sourceSha256": sha256(payload), "sourceBytes": len(payload), "version": spec["version"],
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"bilancio-ue: {len(data['conti']['rows'])} conti, {sum(len(d['rows']) for d in data['dettaglio'])} righe di dettaglio; "
          f"payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
