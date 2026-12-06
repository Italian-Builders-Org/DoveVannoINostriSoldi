#!/usr/bin/env python3
"""State tax revenue by tax and spending by mission (issues #759 and #773).

Revenue: Titolo I of the Rendiconto generale dello Stato, article by article,
from the 15 OpenBDAP files 2011-2025. Accertato, incassato (versato in cassa)
and previsioni definitive stay three separate measures. A tax series exists
only for the years in which the source uses the very same label; 2023 is a
classification break and is declared as such.

Spending: the 34 missions of the State budget. 2015, 2022, 2023 and 2024 come
from the RGS series reclassified to the 2024 budget structure (Rendiconto in
breve 2024, tables A.7 and A.8); 2025 from the Relazione al Rendiconto 2025,
table 11, in the 2025 structure, and stays apart from the series.

Every table must add up to its own total and agree with an independent RGS
document: totals of the Rendiconto in breve (T1, T2), the Relazione 2025
(tables 6 bis, 10, 11) and the amounts of the draft law of the Rendiconto 2025.

  --check           committed file against spec and contract (offline)
  --write           rebuild it from the locked inputs of the spec
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sys
import unicodedata
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/bilancio-stato.source.json"
MN = Decimal(10) ** 6
TENTH = Decimal("0.1")
REVENUE_COLUMNS = ("Esercizio Finanziario", "Codice Titolo", "Codice Tipologia", "Tipologia", "Previsioni Definitive CP", "Versato CS", "Totale CP")
AMOUNT = re.compile(r"-?\d{1,3}(?:\.\d{3})*,\d+")
TOKEN = r"(?:-?\d{1,3}(?:\.\d{3})*,\d+|-)"
# Columns of table 11 of the Relazione 2025, in print order.
TAV11 = ("iniziali", "varAmmAssestato", "varAssestamento", "assestati", "varAmmDopo", "varAmmTotale", "stanziamenti", "impegni",
         "pagamentiCompetenza", "residuiInizio", "impegniResidui", "pagamentiResidui", "nuoviResidui", "residuiFine")
TAV10 = {
    "Stanziamenti definitivi di Competenza": "stanziamenti",
    "Impegni in conto Competenza": "impegni",
    "Pagamenti in conto Competenza": "pagamentiCompetenza",
    "Pagamenti in conto Residui": "pagamentiResidui",
}
SOURCES = [
    {"id": "openbdap-entrate", "label": "Rendiconto generale dello Stato, entrate per articolo 2011-2025 (OpenBDAP)", "owner": "Ragioneria generale dello Stato",
     "url": "https://openbdap.rgs.mef.gov.it/", "license": "CC BY 3.0, dichiarata nelle pagine OpenBDAP di ogni esercizio"},
    {"id": "rgs-tavole-2024", "label": "Il Rendiconto in breve 2024, tavole T1, T2, A.7 e A.8", "owner": "Ragioneria generale dello Stato",
     "url": "https://www.rgs.mef.gov.it/_Documenti/VERSIONE-I/Attivit--i/Rendiconto/Il_Rendiconto_in_breve/2024/Tavole-e-grafici_Rendiconto-in-breve-2024.xlsx",
     "license": "Licenza non dichiarata: solo valori aggregati citati con la fonte (art. 52, comma 2, CAD)"},
    {"id": "rgs-relazione-2025", "label": "Relazione illustrativa al Rendiconto generale dello Stato 2025, tavole 6 bis, 10, 11 e articoli 2-3 del disegno di legge",
     "owner": "Ragioneria generale dello Stato",
     "url": "https://www.rgs.mef.gov.it/_Documenti/VERSIONE-I/attivita_istituzionali/formazione_e_gestione_del_bilancio/rendiconto/conto_del_bilancio_e_conto_del_patrimonio/conto_del_bilancio/2025/relazione_illustrativa/Relazione-al-rendiconto-2025.pdf",
     "license": "Licenza non dichiarata: solo valori aggregati citati con la fonte (art. 52, comma 2, CAD)"},
]


class BilancioError(Exception):
    """A source does not match its lock, its own totals or an independent RGS document."""


def sha256(payload: bytes) -> str:
    import hashlib

    return hashlib.sha256(payload).hexdigest()


def key(label: str) -> str:
    """Label without spaces or case: PDF extraction splits words at random ("Impos ta s ul")."""
    text = unicodedata.normalize("NFKC", label).replace("’", "'").lower()
    return re.sub(r"[\s']+", "", text)


def amount_it(text: str) -> Decimal:
    text = text.strip()
    if text == "-":
        return Decimal(0)
    if not AMOUNT.fullmatch(text):
        raise BilancioError(f"importo non leggibile: {text!r}")
    return Decimal(text.replace(".", "").replace(",", "."))


def mn(value: Decimal) -> float:
    return float((value / MN).quantize(TENTH))


def tenth(value: Decimal | float) -> float:
    return float(Decimal(str(value)).quantize(TENTH))


def near(a: Decimal | float, b: Decimal | float, tolerance: str) -> bool:
    return abs(Decimal(str(a)) - Decimal(str(b))) <= Decimal(tolerance)


# ── Revenue: OpenBDAP articles ─────────────────────────────────────────────

def revenue_year(body: bytes, year: int, trailing: bool) -> dict[str, Any]:
    rows = list(csv.reader(io.StringIO(body.decode("cp1252")), delimiter=";"))
    head = [cell.strip() for cell in rows[0]]
    if trailing != (head[-1] == ""):
        raise BilancioError(f"{year}: separatore finale diverso da quanto dichiarato")
    if trailing:
        head = head[:-1]
    for column in REVENUE_COLUMNS:
        if column not in head:
            raise BilancioError(f"{year}: colonna {column} assente")
    at = {column: head.index(column) for column in REVENUE_COLUMNS}
    totals = {"accertato": Decimal(0), "incassato": Decimal(0), "previsioni": Decimal(0)}
    types: dict[tuple[str, str], tuple[Decimal, Decimal]] = {}
    for line, row in enumerate(rows[1:], start=2):
        if not row:
            continue
        if len(row) != len(head) + (1 if trailing else 0):
            raise BilancioError(f"{year}: riga {line} con {len(row)} campi")
        if row[at["Esercizio Finanziario"]].strip() != str(year):
            raise BilancioError(f"{year}: riga {line} di un altro esercizio")
        if row[at["Codice Titolo"]].strip() != "1":
            continue
        try:
            accertato, incassato, previsioni = (Decimal(row[at[c]] or "0") for c in ("Totale CP", "Versato CS", "Previsioni Definitive CP"))
        except InvalidOperation as error:
            raise BilancioError(f"{year}: riga {line} con un importo non numerico") from error
        totals["accertato"] += accertato
        totals["incassato"] += incassato
        totals["previsioni"] += previsioni
        group = (row[at["Codice Tipologia"]].strip(), row[at["Tipologia"]].strip())
        before = types.get(group, (Decimal(0), Decimal(0)))
        types[group] = (before[0] + accertato, before[1] + incassato)
    if not types:
        raise BilancioError(f"{year}: nessuna riga del Titolo I")
    return {**totals, "types": types}


def tax_series(years: dict[int, dict[str, Any]], tax: dict[str, Any]) -> dict[str, Any]:
    values = []
    for year in sorted(y for y in years if y >= tax["from"]):
        matches = [v for (_, label), v in years[year]["types"].items() if label == tax["label"]]
        if len(matches) != 1:
            raise BilancioError(f"{tax['name']} {year}: tipologia «{tax['label']}» assente o ripetuta")
        values.append({"year": year, "accertato": mn(matches[0][0]), "incassato": mn(matches[0][1])})
    return {"id": tax["id"], "name": tax["name"], "label": tax["label"], "from": tax["from"], "values": values}


# ── Independent checks: Relazione 2025, table 6 bis ────────────────────────

def joined_lines(text: str) -> list[str]:
    """A label wrapped on two lines: the line with the numbers starts in lower case."""
    out, previous = [], ""
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if re.search(rf"(?:\s+{TOKEN}){{6}}\s*$", line):
            out.append(f"{previous} {line}" if line[0].islower() and previous else line)
            previous = ""
        else:
            previous = line
    return out


def parse_tav6bis(text: str, years: list[int]) -> dict[str, Any]:
    pattern = re.compile(rf"^(.*?)((?:\s+{TOKEN}){{6}})\s*$")
    table: dict[str, Any] = {"total": {}, "types": {}}
    inside = False
    for line in joined_lines(text):
        match = pattern.match(line)
        if not match:
            continue
        label = match.group(1).strip()
        numbers = [amount_it(t) for t in match.group(2).split()]
        pairs = {year: (numbers[2 * i], numbers[2 * i + 1]) for i, year in enumerate(years)}
        if key(label).startswith(key("TITOLO I - ENTRATE TRIBUTARIE")):
            table["total"], inside = pairs, True
            continue
        if key(label).startswith(key("TITOLO II")):
            break
        if not inside or key(label) in (key("Entrate ricorrenti"), key("Entrate non ricorrenti")):
            continue
        before = table["types"].setdefault(key(label), {})
        for year, (a, b) in pairs.items():
            old = before.get(year, (Decimal(0), Decimal(0)))
            before[year] = (old[0] + a, old[1] + b)
    if not table["total"]:
        raise BilancioError("Relazione 2025, tavola 6 bis: Titolo I non trovato")
    for year in years:
        for i, measure in enumerate(("accertamenti", "incassi")):
            parts = sum(v[year][i] for v in table["types"].values())
            if not near(parts, table["total"][year][i], "0.5"):
                raise BilancioError(f"tavola 6 bis {year}: le tipologie non danno il totale degli {measure}")
    return table


def reconcile_types(types: dict[tuple[str, str], tuple[Decimal, Decimal]], table: dict[str, Any], year: int) -> None:
    seen = set()
    for (_, label), (accertato, incassato) in types.items():
        published = table["types"].get(key(label), {}).get(year, (Decimal(0), Decimal(0)))
        seen.add(key(label))
        if not near(accertato / MN, published[0], "0.1") or not near(incassato / MN, published[1], "0.1"):
            raise BilancioError(f"{year} «{label}»: accertato o incassato diverso dalla Relazione 2025")
    for label, values in table["types"].items():
        if label not in seen and any(values.get(year, (0, 0))):
            raise BilancioError(f"{year}: tipologia della Relazione assente nel file OpenBDAP: {label}")


# ── Spending: reclassified missions (A.7, A.8) and 2025 (table 11) ─────────

def sheet_years(rows: list[tuple[Any, ...]], years: list[int]) -> dict[int, int]:
    for row in rows:
        if row and row[0] == "Missione":
            columns = {cell: i for i, cell in enumerate(row) if isinstance(cell, int)}
            if any(year not in columns for year in years):
                raise BilancioError(f"intestazione senza gli anni {years}")
            return {year: columns[year] for year in years}
    raise BilancioError("intestazione «Missione» assente")


def sheet_missions(rows: list[tuple[Any, ...]], years: list[int], label: str) -> tuple[list[tuple[str, str, list[Any]]], tuple[Any, ...]]:
    columns = sheet_years(rows, years)
    missions, total = [], None
    for row in rows:
        first = row[0] if row else None
        if isinstance(first, str) and (match := re.match(r"^(\d{3}) - (.+)$", first.strip())):
            missions.append((match.group(1), match.group(2).strip(), [(row[columns[y]], row[columns[y] + 1]) for y in years]))
        elif first == "Totale complessivo":
            total = tuple((row[columns[y]], row[columns[y] + 1]) for y in years)
    if not missions or total is None:
        raise BilancioError(f"{label}: missioni o totale assenti")
    for i, year in enumerate(years):
        for j in (0, 1):
            if not near(sum(Decimal(str(m[2][i][j])) for m in missions), total[i][j], "0.01"):
                raise BilancioError(f"{label} {year}: la somma delle missioni non dà il totale")
    return missions, total


def reclassified_missions(a7: list[tuple[Any, ...]], a8: list[tuple[Any, ...]], years: list[int]) -> tuple[list[dict[str, Any]], dict[int, dict[str, float]]]:
    competenza, total7 = sheet_missions(a7, years, "A.7")
    cassa, total8 = sheet_missions(a8, years, "A.8")
    if [(c, l) for c, l, _ in competenza] != [(c, l) for c, l, _ in cassa]:
        diff = sorted({c for c, _, _ in competenza} ^ {c for c, _, _ in cassa}) or ["etichette"]
        raise BilancioError(f"A.7 e A.8 con missioni diverse: {diff}")
    missions = [
        {"code": code, "label": label, "values": [
            {"year": year, "stanziamenti": tenth(comp[i][0]), "impegni": tenth(comp[i][1]), "pagamenti": tenth(cash[i][1])}
            for i, year in enumerate(years)]}
        for (code, label, comp), (_, _, cash) in zip(competenza, cassa)
    ]
    totals = {year: {"stanziamenti": tenth(total7[i][0]), "impegni": tenth(total7[i][1]), "stanziamentiCassa": tenth(total8[i][0]), "pagamenti": tenth(total8[i][1])}
              for i, year in enumerate(years)}
    return missions, totals


def parse_tav11(text: str, names: list[str]) -> tuple[list[dict[str, Any]], dict[str, Decimal]]:
    pattern = re.compile(rf"^(.*?)((?:\s+{TOKEN}){{14}})\s*$")
    found: dict[str, dict[str, Decimal]] = {}
    for line in text.splitlines():
        match = pattern.match(line.strip())
        if match:
            values = dict(zip(TAV11, (amount_it(t) for t in match.group(2).split())))
            found[key(match.group(1))] = values
    total = found.get(key("Totale"))
    missing = [name for name in names if key(name) not in found]
    if missing or total is None:
        raise BilancioError(f"tavola 11: righe assenti {missing or ['Totale']}")
    rows = []
    for name in names:
        v = found[key(name)]
        rows.append({"name": name, **v, "pagamenti": v["pagamentiCompetenza"] + v["pagamentiResidui"]})
    for column in TAV11:
        if not near(sum(r[column] for r in rows), total[column], str(Decimal("0.05") * (len(rows) + 1))):
            raise BilancioError(f"tavola 11: la colonna {column} non dà il totale")
    return rows, {**total, "pagamenti": total["pagamentiCompetenza"] + total["pagamentiResidui"]}


def parse_tav10(text: str, years: list[int]) -> dict[str, dict[str, list[float]]]:
    block, out = None, {"complessiva": {}, "primaria": {}}
    for line in text.splitlines():
        line = line.strip()
        if line.startswith("SPESA COMPLESSIVA"):
            block = "complessiva"
        elif line.startswith("SPESA PRIMARIA"):
            block = "primaria"
        elif line.startswith("INCIDENZA"):
            block = None
        elif block:
            for label, field in TAV10.items():
                if line.startswith(label + " "):
                    numbers = [amount_it(t) for t in re.findall(TOKEN.replace("|-)", ")"), line[len(label):])]
                    if len(numbers) != len(years):
                        raise BilancioError(f"tavola 10: {label} con {len(numbers)} anni")
                    out[block][field] = [float(n) for n in numbers]
    for block in out.values():
        if set(block) != set(TAV10.values()):
            raise BilancioError("tavola 10: righe assenti")
    return out


ART3_ENTRATE = (("tributarie", "Entrate tributarie"), ("extraTributarie", "Entrate extra-tributarie"),
                ("alienazioni", "Entrate provenienti dall'alienazione ed ammortamento di beni patrimoniali e dalla riscossione di crediti"),
                ("prestiti", "Accensione di prestiti"))
ART3_SPESE = (("correnti", "Spese correnti"), ("capitale", "Spese in conto capitale"), ("rimborsoPassivita", "Rimborso di passività finanziarie"))


def parse_art3(text: str) -> dict[str, list[dict[str, Any]]]:
    """Article 3 of the draft law of the Rendiconto: competence revenue and spending by title, in euro."""
    flat = re.sub(r"\s+", " ", text)
    out: dict[str, list[dict[str, Any]]] = {}
    for block, rows, total_label in (("entrate", ART3_ENTRATE, "Totaleentrate"), ("spese", ART3_SPESE, "Totalespese")):
        items = []
        for item_id, label in rows:
            match = re.search(re.escape(label) + r"\s+(" + AMOUNT.pattern + r")", flat)
            if not match:
                raise BilancioError(f"articolo 3: {label} non trovato")
            items.append({"id": item_id, "label": label, "euro": amount_it(match.group(1))})
        squeezed = re.sub(r"\s+", "", flat)
        total = re.search(total_label + r"(" + AMOUNT.pattern + r")", squeezed)
        if not total or sum(i["euro"] for i in items) != amount_it(total.group(1)):
            raise BilancioError(f"articolo 3: le voci delle {block} non danno il totale")
        out[block] = items
    return out


# ── Build ──────────────────────────────────────────────────────────────────

def read_locked(spec: dict[str, Any], name: str) -> bytes:
    entry = spec["artefacts"][name]
    payload = (ROOT / entry["path"]).read_bytes()
    if len(payload) != entry["bytes"] or sha256(payload) != entry["sha256"]:
        raise BilancioError(f"{entry['path']}: byte o SHA-256 diversi dal source lock")
    return payload


def pdf_pages(spec: dict[str, Any], name: str) -> dict[int, str]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(read_locked(spec, name)))
    return {page: reader.pages[page - 1].extract_text() or "" for page in spec["artefacts"][name]["pages"]}


def sheets(spec: dict[str, Any]) -> dict[str, list[tuple[Any, ...]]]:
    import openpyxl

    book = openpyxl.load_workbook(io.BytesIO(read_locked(spec, "tavole2024")), data_only=True, read_only=True)
    return {name: [tuple(row) for row in book[name].iter_rows(values_only=True)] for name in ("T1", "T2", "A.7", "A.8")}


def title_row(rows: list[tuple[Any, ...]], label: str) -> dict[int, Decimal]:
    years = next(row for row in rows if any(isinstance(c, int) for c in row))
    for row in rows:
        if label in (row[0], row[1] if len(row) > 1 else None):
            return {year: Decimal(str(row[i])) for i, year in enumerate(years) if isinstance(year, int)}
    raise BilancioError(f"riga {label} assente")


def build(spec: dict[str, Any]) -> dict[str, Any]:
    rev = spec["entrate"]
    years = list(range(rev["firstYear"], rev["lastYear"] + 1))
    revenue = {y: revenue_year(read_locked(spec, f"entrate-{y}"), y, spec["artefacts"][f"entrate-{y}"]["trailingSeparator"]) for y in years}
    tables = sheets(spec)
    pages = pdf_pages(spec, "relazione2025")
    checks = []

    accertati = title_row(tables["T1"], "TITOLO I - ENTRATE TRIBUTARIE")
    incassati = title_row(tables["T2"], "TITOLO I - ENTRATE TRIBUTARIE")
    for year, value in accertati.items():
        # 2015 differs by a few thousand euro between OpenBDAP and the printed table; every other year to the cent.
        if not near(revenue[year]["accertato"], value, "10000") or not near(revenue[year]["incassato"], incassati[year], "10000"):
            raise BilancioError(f"{year}: Titolo I diverso dal Rendiconto in breve (T1, T2)")
    checks.append(f"Titolo I accertato e incassato {min(accertati)}-{max(accertati)} uguali alle tavole T1 e T2 del Rendiconto in breve 2024, con scarti inferiori a 10.000 euro")
    anchor = amount_it(rev["anchor2025"]["accertato"])
    if revenue[rev["lastYear"]]["accertato"] != anchor:
        raise BilancioError("2025: accertato del Titolo I diverso dall'articolo 3 del disegno di legge del Rendiconto")
    law = parse_art3(pages[1490])
    if law["entrate"][0]["euro"] != anchor:
        raise BilancioError("articolo 3: entrate tributarie diverse dall'ancora della specifica")
    checks.append("Titolo I accertato 2025 uguale al centesimo all'articolo 3 del disegno di legge del Rendiconto 2025")
    tav6 = parse_tav6bis(pages[24], rev["compositionYears"])
    for year in rev["compositionYears"]:
        if not near(revenue[year]["accertato"] / MN, tav6["total"][year][0], "0.1") or not near(revenue[year]["incassato"] / MN, tav6["total"][year][1], "0.1"):
            raise BilancioError(f"{year}: Titolo I diverso dalla tavola 6 bis")
        reconcile_types(revenue[year]["types"], tav6, year)
    checks.append("Ogni tipologia 2023-2025 uguale, accertato e incassato, alla tavola 6 bis della Relazione 2025")

    spe = spec["spesa"]
    missions, totals = reclassified_missions(tables["A.7"], tables["A.8"], spe["reclassifiedYears"])
    impegni = title_row(tables["T1"], "SPESE COMPLESSIVE")
    pagamenti = title_row(tables["T2"], "SPESE COMPLESSIVE")
    for year in spe["reclassifiedYears"]:
        if not near(totals[year]["impegni"], impegni[year] / MN, "0.1") or not near(totals[year]["pagamenti"], pagamenti[year] / MN, "0.1"):
            raise BilancioError(f"{year}: missioni A.7/A.8 diverse dalle spese complessive di T1/T2")
    checks.append("Impegni e pagamenti delle 34 missioni uguali alle spese complessive di T1 e T2 per 2015, 2022, 2023 e 2024")
    series_years = list(range(spe["seriesYears"][0], spe["seriesYears"][1] + 1))
    tav10 = parse_tav10(pages[35], series_years)
    for year in (y for y in spe["reclassifiedYears"] if y in series_years):
        i = series_years.index(year)
        if not near(tav10["complessiva"]["stanziamenti"][i], totals[year]["stanziamenti"] / 1000, "0.05"):
            raise BilancioError(f"{year}: stanziamenti A.7 diversi dalla tavola 10")
    rows2025, total2025 = parse_tav11(pages[41], spe["missions2025"])
    if len(rows2025) != len(missions):
        raise BilancioError("tavola 11: numero di missioni diverso dalla serie riclassificata")
    a = spe["anchor2025"]
    for field, published in (("impegni", a["impegni"]), ("pagamentiCompetenza", a["pagamentiCompetenza"]), ("pagamentiResidui", a["pagamentiResidui"])):
        if not near(total2025[field], amount_it(published) / MN, "0.05"):
            raise BilancioError(f"2025: {field} della tavola 11 diversi dall'articolo 2 del disegno di legge")
    i = series_years.index(2025)
    for field in ("stanziamenti", "impegni", "pagamentiCompetenza", "pagamentiResidui"):
        if not near(tav10["complessiva"][field][i], total2025[field] / 1000, "0.05"):
            raise BilancioError(f"2025: {field} della tavola 11 diversi dalla tavola 10")
    if sum(i["euro"] for i in law["spese"]) != amount_it(a["impegni"]):
        raise BilancioError("articolo 3: spese per titolo diverse dagli impegni dell'articolo 2")
    checks.append("Missioni 2025 della tavola 11 sommate al totale, che coincide con la tavola 10 e con l'articolo 2 del disegno di legge del Rendiconto 2025")
    for mission, row in zip(missions, rows2025):
        mission["y2025"] = {"label": row["name"], "stanziamenti": tenth(row["stanziamenti"]), "impegni": tenth(row["impegni"]),
                            "pagamenti": tenth(row["pagamenti"]), "residui": tenth(row["residuiFine"])}

    def composition(year: int) -> dict[str, Any]:
        items = [{"code": code, "label": label, "accertato": mn(acc), "incassato": mn(inc)}
                 for (code, label), (acc, inc) in revenue[year]["types"].items() if acc or inc]
        return {"year": year, "items": sorted(items, key=lambda item: (-item["accertato"], item["code"]))}

    data = {
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "unit": "milioni di euro",
        "entrate": {
            "sourceId": "openbdap-entrate",
            "checkSourceIds": ["rgs-tavole-2024", "rgs-relazione-2025"],
            "firstYear": rev["firstYear"],
            "lastYear": rev["lastYear"],
            "classificationBreak": rev["classificationBreak"],
            "totals": [{"year": y, "accertato": mn(revenue[y]["accertato"]), "incassato": mn(revenue[y]["incassato"]), "previsioni": mn(revenue[y]["previsioni"])} for y in years],
            "taxes": [tax_series(revenue, tax) for tax in rev["taxes"]],
            "composition": [composition(y) for y in rev["compositionYears"]],
        },
        "competenza2025": {
            "sourceId": "rgs-relazione-2025",
            "entrate": [{"id": i["id"], "label": i["label"], "value": mn(i["euro"])} for i in law["entrate"]],
            "spese": [{"id": i["id"], "label": i["label"], "value": mn(i["euro"])} for i in law["spese"]],
        },
        "spesa": {
            "sourceId": "rgs-tavole-2024",
            "y2025SourceId": "rgs-relazione-2025",
            "reclassifiedYears": spe["reclassifiedYears"],
            "totals": [{"year": y, "stanziamenti": totals[y]["stanziamenti"], "impegni": totals[y]["impegni"], "pagamenti": totals[y]["pagamenti"]} for y in spe["reclassifiedYears"]]
            + [{"year": 2025, "stanziamenti": tenth(total2025["stanziamenti"]), "impegni": tenth(total2025["impegni"]), "pagamenti": tenth(total2025["pagamenti"])}],
            "series": {"sourceId": "rgs-relazione-2025", "unit": "miliardi di euro", "years": series_years, **tav10},
            "missions": missions,
        },
        "checks": checks,
        "sources": SOURCES,
    }
    validate(data)
    return data


# ── Contract ───────────────────────────────────────────────────────────────

def validate(data: dict[str, Any]) -> None:
    rev, spe = data["entrate"], data["spesa"]
    ids = {source["id"] for source in data["sources"]}
    for source in data["sources"]:
        if not source["url"].startswith("https://") or not source["license"] or not source["label"]:
            raise BilancioError(f"fonte {source['id']} incompleta")
    law = data["competenza2025"]
    for ref in [rev["sourceId"], *rev["checkSourceIds"], spe["sourceId"], spe["y2025SourceId"], spe["series"]["sourceId"], law["sourceId"]]:
        if ref not in ids:
            raise BilancioError(f"fonte {ref} non dichiarata")
    years = [row["year"] for row in rev["totals"]]
    if years != list(range(rev["firstYear"], rev["lastYear"] + 1)):
        raise BilancioError("entrate: anni mancanti o non ordinati")
    if [i["id"] for i in law["entrate"]] != [i for i, _ in ART3_ENTRATE] or [i["id"] for i in law["spese"]] != [i for i, _ in ART3_SPESE]:
        raise BilancioError("competenza 2025: titoli mancanti")
    if rev["classificationBreak"] != 2023:
        raise BilancioError("entrate: la riclassificazione delle tipologie è del 2023")
    for row in rev["totals"]:
        if any(not (row[m] > 0) for m in ("accertato", "incassato", "previsioni")):
            raise BilancioError(f"entrate {row['year']}: importo negativo o nullo")
    for tax in rev["taxes"]:
        if [v["year"] for v in tax["values"]] != list(range(tax["from"], rev["lastYear"] + 1)):
            raise BilancioError(f"{tax['name']}: anni mancanti")
        if any(not (v["accertato"] > 0 and v["incassato"] > 0) for v in tax["values"]):
            raise BilancioError(f"{tax['name']}: importo negativo o nullo")
    if any(c["year"] < rev["classificationBreak"] for c in rev["composition"]):
        raise BilancioError("composizione: anni precedenti alla riclassificazione")
    if len(spe["missions"]) != 34 or [m["code"] for m in spe["missions"]] != [f"{i:03d}" for i in range(1, 35)]:
        raise BilancioError("spesa: servono le 34 missioni, 001-034")
    for mission in spe["missions"]:
        if [v["year"] for v in mission["values"]] != spe["reclassifiedYears"]:
            raise BilancioError(f"missione {mission['code']}: anni diversi dalla serie riclassificata (il 2025 resta a parte)")
        if any(v[m] < 0 for v in mission["values"] for m in ("stanziamenti", "impegni", "pagamenti")) or not mission.get("y2025"):
            raise BilancioError(f"missione {mission['code']}: importo negativo o 2025 assente")
    for row in spe["totals"]:
        if row["year"] in spe["reclassifiedYears"]:
            for m in ("stanziamenti", "impegni", "pagamenti"):
                parts = sum(Decimal(str(v[m])) for x in spe["missions"] for v in x["values"] if v["year"] == row["year"])
                if not near(parts, row[m], "2"):
                    raise BilancioError(f"spesa {row['year']}: missioni e totale non coincidono")


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def load_spec(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def check(spec: dict[str, Any]) -> None:
    body = (ROOT / spec["output"]["path"]).read_bytes()
    if len(body) != spec["output"]["bytes"] or sha256(body) != spec["output"]["sha256"]:
        raise BilancioError("file: byte o SHA-256 diversi dalla specifica")
    validate(json.loads(body))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    spec = load_spec(args.spec)
    try:
        if args.check:
            check(spec)
            print("bilancio-stato: file conforme")
            return 0
        body = serialize(build(spec))
        if args.write:
            (ROOT / spec["output"]["path"]).write_bytes(body)
        print(f"bilancio-stato: {len(body)} byte, sha256 {sha256(body)}")
    except (BilancioError, FileNotFoundError, KeyError) as error:
        print(f"bilancio-stato: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
