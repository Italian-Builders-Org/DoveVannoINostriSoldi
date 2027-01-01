#!/usr/bin/env python3
"""School spending per pupil and test results, region by region.

Inputs, locked by bytes and SHA-256 in scripts/etl/specs/scuola-risultati.source.json:
RGS regionalised State spending (missione 22), ISTAT accounts of Comuni and Province (missione 4),
ISTAT pupils by level and management, INVALSI results of the whole population, CPT, PISA 2025 appendices.

Rules:
- only payments (competenza + residui), current account; capital spending of local bodies is kept apart;
- State transfers to other administrations (c_04, c_22) are left out: the receiving body spends them;
- universities and ITS are taken out of the local accounts; RGS missione 22 has neither;
- pupils are those of every school, state or not, from infanzia to superiori. The calendar year is
  two thirds of the school year that ends in it and one third of the one that starts: the reader computes it;
- Valle d'Aosta, Trento and Bolzano pay their own schools: they have results and a CPT total, never a value per pupil;
- RGS and CPT must tell the same State spending in each region, or nothing is written.

  --fetch   downloads the sources into .cache and checks them
  --write   builds and writes the committed file
  --check   committed file against spec and contract (offline)
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
import urllib.request
import zipfile
from collections import defaultdict
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from comuni_riscossione import file_sha, serialize, sha256

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/scuola-risultati.source.json"
LEVELS = ("infanzia", "primaria", "medie", "superiori")
STAFF_AND_GOODS = ("c_01", "c_02", "c_03")
TO_ADMINISTRATIONS = "c_04"
NOT_SCHOOL = ("Istruzione universitaria", "Istruzione tecnica superiore")
SPENDING_COLUMNS = ["anno", "regione", "statoScuole", "statoAltro", "comuni", "province", "investimentiLocali", "regioneCpt"]
PUPIL_COLUMNS = ["annoScolastico", "regione", "alunni", "alunniStatali"]
RESULT_COLUMNS = ["anno", "grado", "materia", "territorio", "punteggio", "quotaAdeguata", "escs"]


class ScuolaError(ValueError):
    """The sources do not say what the page would write."""


def plain(name: str) -> str:
    return name.lower().replace("-", " ").replace("'", "").strip()


def number(value: Any, where: str) -> float:
    try:
        return float(str(value).replace(",", "."))
    except ValueError as error:
        raise ScuolaError(f"{where}: valore non numerico ({value!r})") from error


def read_state(rows: Iterable[tuple[Any, ...]], year: int) -> dict[str, dict[str, float]]:
    """Missione 22 by economic category, in millions; the total of the source must be the sum of its categories."""
    rows = iter(rows)
    header = list(next(rows))
    column = header.index(year) if year in header else header.index(str(year))
    found: dict[str, dict[str, float]] = defaultdict(dict)
    for row in rows:
        if row[5] == "m_22" and (str(row[1]) == "1" or row[2] in ("Spesa Corrente", "Totale Spese")):
            found[plain(row[0])][row[2]] = number(row[column] or 0, f"RGS {row[0]} {row[2]}") / 1000
    for region, items in found.items():
        current = sum(value for code, value in items.items() if code.startswith("c_") and code < "c_21")
        if "Spesa Corrente" not in items or abs(current - items["Spesa Corrente"]) > 0.01:
            raise ScuolaError(f"RGS {region}: le categorie non danno la spesa corrente")
    return found


def read_local(sheets: dict[str, Iterable[tuple[Any, ...]]], total_column: int) -> dict[str, float]:
    """Payments for missione 4 by region, without universities and ITS, in millions."""
    found: dict[str, float] = {}
    for title, rows in sheets.items():
        block, seen, paid = "", 0, 0.0
        for row in rows:
            label = str(row[0] or "").strip()
            if "mpegni" in label or "agamenti" in label:
                block = label
            if "agamenti" not in block:
                continue
            if label.startswith("TOTALE MISSIONE 4"):
                seen += 1
                paid += number(row[total_column] or 0, f"{title} {label}")
            elif label.startswith(NOT_SCHOOL):
                seen += 1
                paid -= number(row[total_column] or 0, f"{title} {label}")
        if seen != 2 * (1 + len(NOT_SCHOOL)):
            raise ScuolaError(f"finanza locale, {title}: blocchi dei pagamenti diversi da quelli attesi")
        found[plain(title)] = paid / 1e6
    return found


def read_pupils(text: str) -> dict[tuple[str, int], dict[str, float]]:
    """Pupils by region and by the year in which the school year starts: ISTAT writes the one in which it ends."""
    found: dict[tuple[str, int], dict[str, float]] = defaultdict(dict)
    for row in csv.DictReader(io.StringIO(text)):
        if row["DATA_TYPE"] != "ENR" or row["TYPE_SCHOOL"] != "ALL" or row["SCHOOL_YEAR"] != "ALL":
            continue
        kinds = found[row["REF_AREA"], int(row["TIME_PERIOD"]) - 1]
        if row["TYPE_SCHOOL_MANAGEMENT"] in kinds:
            raise ScuolaError(f"alunni {row['REF_AREA']} {row['TIME_PERIOD']}: riga ripetuta")
        kinds[row["TYPE_SCHOOL_MANAGEMENT"]] = number(row["OBS_VALUE"], "alunni")
    for (area, year), kinds in found.items():
        if "ALL" not in kinds or abs(kinds["ALL"] - sum(kinds.get(k, 0) for k in ("STA", "PUB_NSTA", "PRI"))) > 0.5:
            raise ScuolaError(f"alunni {area} {year}: statali e non statali non danno il totale")
    return found


def read_results(lines: Iterable[str], names: dict[str, str], years: list[int], grades: list[int]) -> list[list[Any]]:
    wanted = {f"{year - 1}-{year % 100:02d}": year for year in years}
    found: dict[tuple[Any, ...], list[Any]] = {}
    for row in csv.DictReader(lines, delimiter=";"):
        if row["Aggregato_territoriale"] not in ("Regione", "Italia") or row["aggregazione"] != "Totale":
            continue
        code = names.get(plain(row["Denominazione"]))
        if row["Anno"] not in wanted or row["Materia"] not in ("Italiano", "Matematica") or code is None or int(row["Grado"]) not in grades:
            continue
        key = (wanted[row["Anno"]], int(row["Grado"]), row["Materia"].lower(), code)
        cells = [row["Punteggio_wle_medio"], row["Perc_traguardi"], row["media_ESCS"]]
        if key in found or any(cell in ("888", "999", "") for cell in cells):
            raise ScuolaError(f"INVALSI {key}: riga ripetuta o valore mancante")
        found[key] = [round(number(cell, str(key)), 4) for cell in cells]
    expected = len(years) * len(grades) * 2 * len(set(names.values()))
    if len(found) != expected:
        raise ScuolaError(f"INVALSI: {len(found)} righe invece di {expected}")
    return [[*key, *found[key]] for key in sorted(found)]


def read_cpt(lines: Iterable[str], year: int) -> dict[str, dict[str, float]]:
    found: dict[str, dict[str, float]] = defaultdict(dict)
    for row in csv.DictReader(lines, delimiter=";"):
        if row["Settore"] == "00005 - Istruzione" and row["Anno"] == str(year):
            kind = row["Tipologia di Soggetti"].removeprefix("Amministrazioni ").lower()
            found[plain(row["Regione per Dettaglio"][5:])][kind] = number(row["S - Consolidato PA"], "CPT")
    return found


def read_pisa(rows: Iterable[tuple[Any, ...]], subject: str) -> dict[str, tuple[float, float]]:
    rows = [row for row in rows if any(row)]
    if subject not in str(rows[1][0]) or rows[4][1:3] != ("Punteggio medio", "E.S."):
        raise ScuolaError(f"PISA: tavola diversa da quella attesa per {subject}")
    return {str(row[0]): (round(row[1], 1), round(row[2], 1)) for row in rows[5:] if row[0] and isinstance(row[1], float)}


def same_state_spending(state: dict[str, float], cpt: dict[str, float], region: str, year: int) -> None:
    """CPT starts from the same RGS payments: this proves the perimeter, it is not an independent source."""
    ratio = cpt["centrali"] / (state["Totale Spese"] - state[TO_ADMINISTRATIONS] - state["c_22"])
    if not 0.97 < ratio < 1.07:
        raise ScuolaError(f"{region}, {year}: CPT e RGS divergono ({ratio:.3f})")


def validate(data: dict[str, Any]) -> None:
    """Contract of the committed file."""
    if [data["spesa"]["columns"], data["alunni"]["columns"], data["risultati"]["columns"]] != [SPENDING_COLUMNS, PUPIL_COLUMNS, RESULT_COLUMNS]:
        raise ScuolaError("colonne diverse da quelle attese")
    codes, apart = [r["id"] for r in data["regioni"]], [r["id"] for r in data["autonome"]]
    years = data["anniSpesa"]
    if len(set(codes)) != 18 or len(set(apart)) != 3 or set(codes) & set(apart):
        raise ScuolaError("servono 18 regioni a confronto e 3 territori a parte")
    if sorted((r[0], r[1]) for r in data["spesa"]["rows"]) != sorted((y, c) for y in years for c in codes):
        raise ScuolaError("spesa: regioni o anni mancanti o ripetuti")
    for row in data["spesa"]["rows"]:
        if any(value < 0 for value in row[2:]) or row[2] < 10 * row[3] or row[2] < row[4] + row[5]:
            raise ScuolaError(f"spesa {row[0]} {row[1]}: importi fuori scala")
    school_years = sorted({y - 1 for y in years} | set(years))
    if sorted((r[0], r[1]) for r in data["alunni"]["rows"]) != sorted((y, c) for y in school_years for c in codes):
        raise ScuolaError("alunni: regioni o anni mancanti o ripetuti")
    if any(not 0 < row[3] <= row[2] for row in data["alunni"]["rows"]):
        raise ScuolaError("alunni: statali più del totale")
    keys = [tuple(row[:4]) for row in data["risultati"]["rows"]]
    expected = {(y, g, m, t) for y in data["anniProve"] for g in data["gradi"] for m in ("italiano", "matematica") for t in [*codes, *apart, "IT"]}
    if len(keys) != len(set(keys)) or set(keys) != expected:
        raise ScuolaError("risultati: righe mancanti o ripetute")
    if any(not (100 < row[4] < 300 and 0 < row[5] < 100 and abs(row[6]) < 1) for row in data["risultati"]["rows"]):
        raise ScuolaError("risultati: valori fuori scala")
    grouped = [code for area in data["pisa"]["aree"] for code in area["regioni"]]
    if sorted(grouped) != sorted([*codes, *apart]):
        raise ScuolaError("PISA: ogni territorio deve stare in una sola area")
    if any(not source["url"].startswith("https://") for source in data["fonti"]):
        raise ScuolaError("fonte senza indirizzo")


def member(path: Path, name: str) -> bytes:
    """One file of an archive, found by the end of its name: the accents of the folders are not portable."""
    with zipfile.ZipFile(path) as archive:
        matches = [item for item in archive.namelist() if item.split("/")[-1].startswith(name) or item.endswith(name)]
        if len(matches) != 1:
            raise ScuolaError(f"{path.name}: {len(matches)} file per «{name}»")
        return archive.read(matches[0])


def workbook(body: bytes) -> Any:
    import openpyxl  # noqa: PLC0415 - not needed by --check

    return openpyxl.load_workbook(io.BytesIO(body), read_only=True, data_only=True)


def build(spec: dict[str, Any]) -> dict[str, Any]:
    paths = {name: locked(name, entry) for name, entry in spec["files"].items()}
    regions, apart = spec["regions"], spec["apart"]
    state_rows = list(workbook(member(paths["stato"], ".xlsx"))["SPESA REGIONALIZZATA MISSIONI"].iter_rows(values_only=True))
    pupils = {level: read_pupils(paths[f"alunni-{level}"].read_text(encoding="utf-8")) for level in LEVELS}
    spending, cpt_total = [], {}
    for year in spec["spendingYears"]:
        state = read_state(state_rows, year)
        local = {}
        for who, table, column in (("comuni", "Tav 3a", 9), ("province", "Tav 6a", 9), ("comuniCapitale", "Tav 3b", 6), ("provinceCapitale", "Tav 6b", 6)):
            book = workbook(member(paths[f"locali-{year}"], table))
            local[who] = read_local({sheet.title: sheet.iter_rows(values_only=True) for sheet in book}, column)
        cpt = {kind: read_cpt(io.StringIO(member(paths["cpt"], f"SP_PA_SE_TS_CETOT{kind}.csv").decode("utf-8-sig")), year) for kind in ("", "COR")}
        cpt_total[year] = cpt[""]
        for region in regions:
            key = plain(region["nome"])
            items = state[key]
            same_state_spending(items, cpt[""][key], key, year)
            own = sum(items[code] for code in STAFF_AND_GOODS)
            if key != plain("Friuli-Venezia Giulia") and key not in local["province"]:
                raise ScuolaError(f"{key}: mancano i conti delle Province")
            amounts = [own, items["Spesa Corrente"] - items[TO_ADMINISTRATIONS] - own, local["comuni"][key], local["province"].get(key, 0.0),
                       local["comuniCapitale"][key] + local["provinceCapitale"].get(key, 0.0), cpt["COR"][key]["regionali"]]
            spending.append([year, region["id"], *(round(amount, 3) for amount in amounts)])
    last = max(spec["spendingYears"])
    school_years = sorted({y - 1 for y in spec["spendingYears"]} | set(spec["spendingYears"]))

    def enrolled(code: str, year: int, kind: str) -> int:
        return round(sum(pupils[level][code, year][kind] for level in LEVELS))

    # The Ministry counts 2.170.746 pupils in State primary schools for 2024/25: a shift of one year moves it by 50.000.
    known = spec["primaryCheck"]
    if abs(pupils["primaria"]["IT", known["year"]]["STA"] / known["pupils"] - 1) > 0.005:
        raise ScuolaError("alunni: gli anni scolastici di ISTAT non sono quelli attesi")
    names = {plain(t["invalsi"] if "invalsi" in t else t["nome"]): t["id"] for t in [*regions, *apart]} | {"italia": "IT"}
    results = read_results(io.TextIOWrapper(io.BytesIO(member(paths["invalsi"], ".csv")), encoding="cp1252"), names, spec["testYears"], spec["grades"])
    science, others = workbook(paths["pisa-1"].read_bytes()), workbook(paths["pisa-2"].read_bytes())
    tables = {"matematica": (others["Tabella 5.6"], "Matematica"), "lettura": (others["Tabella 4.6"], "Lettura"), "scienze": (science["Tabella 2.3"], "Scienze")}
    pisa = {subject: read_pisa(sheet.iter_rows(values_only=True), title) for subject, (sheet, title) in tables.items()}
    data = {
        "schemaVersion": 1, "datasetId": "scuola-risultati", "version": spec["version"], "observedAt": spec["observedAt"],
        "unita": "milioni di euro correnti, pagamenti", "anniSpesa": spec["spendingYears"], "anniProve": spec["testYears"], "gradi": spec["grades"],
        "regioni": [{"id": r["id"], "nome": r["nome"]} for r in regions],
        "autonome": [{"id": t["id"], "nome": t["nome"], "spesaCpt": round(sum(cpt_total[last][plain(t["cpt"])].values()), 1)} for t in apart],
        "spesa": {"columns": SPENDING_COLUMNS, "rows": spending},
        "alunni": {"columns": PUPIL_COLUMNS, "rows": [[y, r["id"], enrolled(r["id"], y, "ALL"), enrolled(r["id"], y, "STA")] for y in school_years for r in regions]},
        "risultati": {"columns": RESULT_COLUMNS, "rows": results},
        "pisa": {"anno": spec["pisa"]["year"], "aree": [
            {"nome": area["nome"], "regioni": area["regioni"], **{subject: list(pisa[subject][area["nome"]]) for subject in tables}} for area in spec["pisa"]["areas"]]},
        "fonti": spec["sources"],
    }
    validate(data)
    return data


def locked(name: str, entry: dict[str, Any]) -> Path:
    path = ROOT / entry["path"]
    if not path.exists():
        raise ScuolaError(f"manca {entry['path']} (usa --fetch)")
    if path.stat().st_size != entry["bytes"] or file_sha(path) != entry["sha256"]:
        raise ScuolaError(f"{name}: il file non corrisponde al source lock")
    return path


def fetch(spec: dict[str, Any]) -> None:
    for name, entry in spec["files"].items():
        target = ROOT / entry["path"]
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            headers = {"User-Agent": "DVNS-ETL/1.0", **entry.get("headers", {})}
            with urllib.request.urlopen(urllib.request.Request(entry["url"], headers=headers), timeout=180) as response:  # noqa: S310
                target.write_bytes(response.read())
        locked(name, entry)


def check(spec: dict[str, Any]) -> None:
    body = (ROOT / spec["output"]["path"]).read_bytes()
    if len(body) != spec["output"]["bytes"] or sha256(body) != spec["output"]["sha256"]:
        raise ScuolaError("file: byte o SHA-256 diversi dalla specifica")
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
            print("scuola-risultati: file conforme")
            return 0
        if args.fetch:
            fetch(spec)
        body = serialize(build(spec))
        if args.write:
            (ROOT / spec["output"]["path"]).write_bytes(body)
        print(f"scuola-risultati: {len(body)} byte, sha256 {sha256(body)}")
    except (ScuolaError, FileNotFoundError, KeyError) as error:
        print(f"scuola-risultati: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
