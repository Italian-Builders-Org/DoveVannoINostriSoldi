#!/usr/bin/env python3
"""Comuni in dissesto o riequilibrio (Corte dei conti) e segnali di cassa SIOPE.

Two parts, one payload:

1. Official list. The Corte dei conti report on Comuni in financial crisis
   (delib. 15/SEZAUT/2026/FRG, data at 31/12/2025) names the Comuni with an
   active dissesto or riequilibrio in regional tables with different layouts.
   The tables are parsed from the pinned PDF, matched to ISTAT codes by name
   within the region, completed with motivated overrides (spec) and reconciled
   with the national counts per region: every difference is either an
   addition or a declared gap, otherwise the build fails.

2. Cash signals for every Comune, descriptive and not predictive: treasury
   advances (Entrate Titolo 7) over current revenue (Titoli 1-3) and per
   inhabitant, years with advances (2024, 2025, 2026 January-September), loan
   repayments (Uscite Titolo 4) over current revenue, capital spending (Uscite
   Titolo 2) per inhabitant, PCC payment delay. Flows are gross and monthly:
   the same advance can be taken and repaid several times in a year. A year
   without SIOPE movements is missing (null), never zero.

Aggregates (regions, areas, population bands, histogram), peer medians and
the validation against the official list are computed here, not at request
time. The public study page shows no name of a Comune that is not in the
official list: signal rows carry codes only.

The full payload is not versioned: it is imported into dvns_snapshots and
checked against the receipt.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import sys
import unicodedata
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/comuni-dissesto.source.json"
DEFAULT_OUTPUT = GEN / "comuni-dissesto.json"
DEFAULT_RECEIPT = GEN / "comuni-dissesto.receipt.json"

YEARS = (2024, 2025, 2026)

# Region acronyms used by the Corte dei conti tables -> ISTAT region codes.
REGION_CODES = {
    "PIE": "01", "VDA": "02", "LOM": "03", "TAA": "04", "VEN": "05", "FVG": "06", "LIG": "07", "ER": "08",
    "TOS": "09", "UMB": "10", "MAR": "11", "LAZ": "12", "ABR": "13", "MOL": "14", "CAM": "15", "PUG": "16",
    "BAS": "17", "CAL": "18", "SIC": "19", "SAR": "20",
}
REGION_NAMES = {
    "01": "Piemonte", "02": "Valle d'Aosta", "03": "Lombardia", "04": "Trentino-Alto Adige", "05": "Veneto",
    "06": "Friuli-Venezia Giulia", "07": "Liguria", "08": "Emilia-Romagna", "09": "Toscana", "10": "Umbria",
    "11": "Marche", "12": "Lazio", "13": "Abruzzo", "14": "Molise", "15": "Campania", "16": "Puglia",
    "17": "Basilicata", "18": "Calabria", "19": "Sicilia", "20": "Sardegna",
}
POPULATION_BANDS = ("meno di 1.000", "1.000-4.999", "5.000-19.999", "20.000-49.999", "50.000-99.999", "100.000 e oltre")


class DissestoError(ValueError):
    pass


def sha256(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


# ── Corte dei conti tables (pure, unit tested) ──────────────────────────────

TABLE_HEADING = re.compile(
    r"Tabella\s+([A-Z]{2,3})/\s*(\d+)\s*[–-]\s*(?:\(segue\)\s*)?(?:Procedure\s+attive|Elenco\s+dei\s+Comuni\s+con\s+procedure\s+attive)")
PROCEDURE = {"D": "D", "R": "R", "Dissesto": "D", "Riequilibrio": "R", "Riequilibrio e PATTO": "R"}
YEAR = re.compile(r"^((?:19|20)\d\d)(?: e ((?:19|20)\d\d))?$")
NUMBER = re.compile(r"^\d{1,3}(?:\.\d{3})*$")
PROVINCE = re.compile(r"^[A-Z]{2}$")
NAME = re.compile(r"^[A-ZÀ-Ý][\wÀ-ÿ’'`.\- ]*$")
NOT_A_NAME = ("Comune", "Tabella", "Fonte", "Totale", "Massa", "Procedura", "Anno", "Attiva", "Relazione", "Piano",
              "Valutazione", "Stato", "pro capite", "Provincia")
PAGE_FURNITURE = re.compile(r"Relazione al Parlamento sui Comuni|^\d{1,3}$")


def _clean_name(name: str) -> str:
    # Footnote markers glued to the name ("Canna226") are not part of it.
    return re.sub(r"(?<=[a-zà-ÿ])\d+$", "", name.strip())


def _is_name(token: str) -> bool:
    return bool(NAME.match(token)) and not token.startswith(NOT_A_NAME) and token not in PROCEDURE and token != "PATTO"


def _parse_row(tokens: list[str]) -> dict[str, Any] | None:
    procedure = next((PROCEDURE[t] for t in tokens if t in PROCEDURE), None)
    years: list[int] = []
    numbers: list[int] = []
    province = None
    for token in tokens:
        year = YEAR.match(token)
        if year:
            years = [int(y) for y in year.groups() if y]
        elif NUMBER.match(token):
            numbers.append(int(token.replace(".", "")))
        elif PROVINCE.match(token) and province is None:
            province = token
    if procedure is None or not years or not numbers:
        return None
    # "Riequilibrio e PATTO": a riequilibrio of a Comune that also signed a Patto con il Governo.
    pact = any(token.endswith("PATTO") for token in tokens)
    return {"procedure": procedure, "years": years, "province": province, "numbers": numbers, "pact": pact}


def parse_active_tables(text: str, tolerance: float = 0.015) -> tuple[list[dict[str, Any]], list[str]]:
    """Rows of the regional tables of active procedures, and the names of the Patti con il Governo.

    Layouts differ: procedure as letter or word, province before or after the
    population, with or without passive mass. The first number is the
    population, the second the passive mass when the table has one; a third is
    the published mass per inhabitant and must agree with the other two.
    """
    lines = text.split("\n")
    rows: dict[tuple[str, str], dict[str, Any]] = {}
    patti: list[str] = []
    i = 0
    while i < len(lines):
        heading = TABLE_HEADING.search(lines[i])
        if not heading:
            i += 1
            continue
        region, table = heading.group(1), heading.group(2)
        has_mass = False
        pending = ""
        j = i + 1
        while j < len(lines):
            line = lines[j]
            stripped = line.strip()
            if stripped.startswith("Fonte") or TABLE_HEADING.search(line):
                break
            j += 1
            if not stripped or PAGE_FURNITURE.search(stripped):
                continue
            if "Massa" in stripped or "Massa" in line:
                has_mass = True
            tokens = re.split(r"\s{2,}", stripped)
            if len(tokens) == 1 and _is_name(stripped) and len(stripped) <= 45:
                pending = (pending + " " + stripped).strip() if pending and stripped[0].islower() else stripped
                continue
            if "PATTO" in tokens and _is_name(tokens[0]):  # a pact alone is not a procedure
                patti.append(_clean_name(tokens[0]))
                pending = ""
                continue
            if _is_name(tokens[0]) and not PROVINCE.match(tokens[0]):
                name, rest = _clean_name(tokens[0]), tokens[1:]
            elif pending:
                name, rest = pending, tokens
            else:
                continue
            parsed = _parse_row(rest)
            if parsed is None:
                continue
            pending = ""
            numbers = parsed.pop("numbers")
            inhabitants = numbers[0]
            mass = numbers[1] if has_mass and len(numbers) >= 2 else None
            if has_mass and len(numbers) >= 3 and inhabitants > 0:
                per_capita = numbers[2]
                if abs(mass / inhabitants - per_capita) > max(1.0, per_capita * tolerance):
                    raise DissestoError(f"{region}/{table} {name}: massa passiva pro capite incoerente "
                                        f"({mass} / {inhabitants} contro {per_capita})")
            key = (region, name)
            if key in rows:
                continue  # continuation tables ("segue") repeat rows
            rows[key] = {"region": region, "table": f"Tabella {region}/{table}", "name": name, **parsed,
                         "inhabitants": inhabitants, "passiveMassEuro": mass}
        i = j
    return list(rows.values()), patti


def fold(text: str) -> str:
    """Upper case without accents, apostrophes or punctuation, single spaces."""
    folded = unicodedata.normalize("NFD", text.upper().replace("’", "'").replace("`", "'"))
    folded = "".join(c for c in folded if unicodedata.category(c) != "Mn")
    return " ".join(re.sub(r"[^A-Z0-9 ]", " ", folded).split())


def plain_name(name: str) -> str:
    """Comparable form of a Comune name: first language only ("Campo Tures/Sand in Taufers")."""
    return fold(name.split("/")[0])


def match_istat(rows: Iterable[dict[str, Any]], municipalities: list[dict[str, Any]],
                name_fixes: dict[str, str]) -> tuple[list[dict[str, Any]], list[str]]:
    """ISTAT code of each row by name within its region; a fix applies only to the name it declares."""
    rows = list(rows)
    by_key: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    for item in municipalities:
        by_key[(plain_name(item["name"]), item["regionCode"])].append(item)
    used = {row["name"] for row in rows}
    unused = sorted(set(name_fixes) - used)
    if unused:
        raise DissestoError(f"override senza riga corrispondente: {', '.join(unused)}")
    matched, unmatched = [], []
    for row in rows:
        target = name_fixes.get(row["name"], row["name"])
        candidates = by_key.get((plain_name(target), REGION_CODES[row["region"]]), [])
        if len(candidates) == 1:
            found = candidates[0]
            matched.append({**row, "istat": found["istat"], "name": found["name"].split("/")[0], "sourceName": row["name"]})
        else:
            unmatched.append(f"{row['name']} ({row['region']})")
    return matched, unmatched


REGION_CODE_BY_NAME = {fold(name): code for code, name in REGION_NAMES.items()}
SIOPE_PREFIX = re.compile(r"^(?:COMUNE DI |CITTA' DI |CITTA DI |CITTA' METROPOLITANA DI )")


def link_siope(entities: dict[str, dict[str, Any]], geography: list[dict[str, Any]]) -> tuple[dict[str, tuple[str, str]], list[str]]:
    """ISTAT code of each SIOPE entity: tax code first, then the name within the region.

    Some Comuni appear in SIOPE with another fiscal code (often the partita
    IVA) and recently merged Comuni have no tax code in the ISTAT file. A name
    is used only when it is unique in the region (in Italy when SIOPE gives
    no region) and the Comune is not
    already linked by tax code; suppressed Comuni (mergers) stay unlinked.
    """
    by_tax = {g["taxCode"]: g["istat"] for g in geography if g["taxCode"]}
    by_name: dict[tuple[str, str | None], list[str]] = defaultdict(list)
    for g in geography:
        by_name[(plain_name(g["name"]), g["regionCode"])].append(g["istat"])
        by_name[(plain_name(g["name"]), None)].append(g["istat"])
    links: dict[str, tuple[str, str]] = {}
    for tax in entities:
        if tax in by_tax:
            links[tax] = (by_tax[tax], "codice fiscale")
    taken = {istat for istat, _ in links.values()}
    unmatched = []
    for tax, entity in entities.items():
        if tax in links:
            continue
        region = REGION_CODE_BY_NAME.get(fold((entity.get("region") or "").split("/")[0]))
        name = plain_name(SIOPE_PREFIX.sub("", (entity.get("name") or "").upper()))
        candidates = by_name.get((name, region), [])
        if len(candidates) == 1 and candidates[0] not in taken:
            links[tax] = (candidates[0], "nome e Regione" if region else "nome")
            taken.add(candidates[0])
        else:
            unmatched.append(tax)
    return links, unmatched


# ── cash signals (pure, unit tested) ────────────────────────────────────────

def _title(titles: dict[str, int | None] | None, key: str) -> int | None:
    if titles is None:
        return None
    value = titles.get(key)
    return 0 if value is None else value


def _ratio(numerator: int | None, denominator: int | None) -> float | None:
    if numerator is None or not denominator or denominator <= 0:
        return None
    return round(numerator / denominator, 4)


def municipality_signals(*, population: int | None, receipts: dict[int, dict[str, int | None] | None],
                         payments: dict[int, dict[str, int | None] | None], delays: dict[int, float]) -> dict[str, Any]:
    """Signals of one Comune. `None` titles mean no SIOPE movement observed that year (missing, not zero)."""
    advances = {year: _title(receipts.get(year), "7") for year in YEARS}
    current = receipts.get(2025)
    current_revenue = None if current is None else sum(_title(current, k) or 0 for k in ("1", "2", "3"))
    pay25 = payments.get(2025)
    repayments = _title(pay25, "4")
    capital = _title(pay25, "2")
    observed = [year for year in YEARS if advances[year] is not None]
    per_capita = (lambda cents: None if cents is None or not population else round(cents / 100 / population, 2))
    return {
        "advances2024Cents": advances[2024],
        "advances2025Cents": advances[2025],
        "advances2026Cents": advances[2026],
        "currentRevenue2025Cents": current_revenue,
        "advanceShare2025": _ratio(advances[2025], current_revenue),
        "advancesPerCapita2025": per_capita(advances[2025]),
        "yearsObserved": len(observed),
        "yearsWithAdvances": sum(1 for year in observed if advances[year] > 0),
        "repaymentShare2025": _ratio(repayments, current_revenue),
        "capitalPerCapita2025": per_capita(capital),
        "delay2024": delays.get(2024),
        "delay2025": delays.get(2025),
    }


def median(values: Iterable[float]) -> float | None:
    ordered = sorted(values)
    if not ordered:
        return None
    middle = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[middle]
    return (ordered[middle - 1] + ordered[middle]) / 2


def _round(value: float | None, digits: int) -> float | None:
    return None if value is None else round(value, digits)


def _share(part: int, whole: int) -> float | None:
    return None if whole == 0 else round(part / whole * 100, 1)


def signal_definitions(high_share: float) -> list[tuple[str, str, Any]]:
    """Each signal: id, label, predicate over a row (None when the row cannot be judged)."""
    def advances_2025(row: dict[str, Any]) -> bool | None:
        value = row["advances2025Cents"]
        return None if value is None else value > 0

    def three_years(row: dict[str, Any]) -> bool | None:
        return None if row["yearsObserved"] < 3 else row["yearsWithAdvances"] == 3

    def high(row: dict[str, Any]) -> bool | None:
        share = row["advanceShare2025"]
        return None if share is None else share >= high_share

    def late(row: dict[str, Any]) -> bool | None:
        delay = row["delay2025"]
        return None if delay is None else delay > 0

    return [
        ("anticipazioni-2025", "Ha incassato anticipazioni di tesoreria nel 2025", advances_2025),
        ("anticipazioni-tre-anni", "Anticipazioni in tutti e tre gli anni (2024, 2025 e gennaio-settembre 2026)", three_years),
        ("anticipazioni-meta-entrate", f"Anticipazioni 2025 pari ad almeno il {int(high_share * 100)}% delle entrate correnti", high),
        ("ritardo-2025", "Paga i fornitori in ritardo in media nel 2025 (PCC)", late),
    ]


def validation(rows: list[dict[str, Any]], procedures: set[str], high_share: float = 0.5) -> list[dict[str, Any]]:
    """How each signal lines up with the official list. Same period: a correlation, not a forecast."""
    out = []
    for signal_id, label, predicate in signal_definitions(high_share):
        with_signal = without = with_in = without_in = 0
        for row in rows:
            flag = predicate(row)
            if flag is None:
                continue
            in_procedure = row["istat"] in procedures
            if flag:
                with_signal += 1
                with_in += in_procedure
            else:
                without += 1
                without_in += in_procedure
        out.append({
            "id": signal_id, "label": label,
            "withSignal": with_signal, "withSignalInProcedure": with_in, "withSignalShare": _share(with_in, with_signal),
            "withoutSignal": without, "withoutSignalInProcedure": without_in, "withoutSignalShare": _share(without_in, without),
            "procedureWithData": with_in + without_in, "intercepted": with_in, "falsePositives": with_signal - with_in,
        })
    return out


def group_distribution(rows: list[dict[str, Any]], procedures: set[str], key: str) -> list[dict[str, Any]]:
    """Counts and medians per group. No names: a group is a region, an area or a population band."""
    groups: dict[Any, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        groups[row[key]].append(row)
    out = []
    for group_key in sorted(groups, key=lambda value: (str(type(value)), value)):
        members = groups[group_key]
        observed = [r for r in members if r["advances2025Cents"] is not None]
        users = [r for r in observed if r["advances2025Cents"] > 0]
        population = sum(r["population"] or 0 for r in observed)
        total = sum(r["advances2025Cents"] for r in observed)
        out.append({
            "key": group_key,
            "municipalities": len(members),
            "inProcedure": sum(1 for r in members if r["istat"] in procedures),
            "withData2025": len(observed),
            "withAdvances2025": len(users),
            "withAdvances2025Share": _share(len(users), len(observed)),
            "withAdvancesThreeYears": sum(1 for r in members if r["yearsObserved"] == 3 and r["yearsWithAdvances"] == 3),
            "advances2025Cents": total,
            "advancesPerCapita2025": None if not population else round(total / 100 / population, 2),
            "medianAdvanceShareUsers": _round(median(r["advanceShare2025"] for r in users if r["advanceShare2025"] is not None), 4),
            "medianRepaymentShare": _round(median(r["repaymentShare2025"] for r in members if r["repaymentShare2025"] is not None), 4),
            "medianCapitalPerCapita": _round(median(r["capitalPerCapita2025"] for r in members if r["capitalPerCapita2025"] is not None), 2),
            "medianDelay2025": _round(median(r["delay2025"] for r in members if r["delay2025"] is not None), 1),
            "usersInProcedure": sum(1 for r in users if r["istat"] in procedures),
            "nonUsersInProcedure": sum(1 for r in observed if r["advances2025Cents"] == 0 and r["istat"] in procedures),
        })
    return out


def histogram(rows: list[dict[str, Any]], procedures: set[str], edges: list[float]) -> list[dict[str, Any]]:
    """Advance share among Comuni that used advances in 2025, split by procedure status."""
    bounds = [0.0, *edges, None]
    bins = [{"from": bounds[k], "to": bounds[k + 1], "inProcedure": 0, "notInProcedure": 0} for k in range(len(bounds) - 1)]
    for row in rows:
        share = row["advanceShare2025"]
        if share is None or not row["advances2025Cents"]:
            continue
        for item in bins:
            if share >= item["from"] and (item["to"] is None or share < item["to"]):
                item["inProcedure" if row["istat"] in procedures else "notInProcedure"] += 1
                break
    return bins


def area_of(region_code: str) -> str:
    code = int(region_code)
    return "Nord" if code <= 8 else ("Centro" if code <= 12 else "Sud e Isole")


def population_band(population: int) -> int:
    for limit, band in ((1_000, 0), (5_000, 1), (20_000, 2), (50_000, 3), (100_000, 4)):
        if population < limit:
            return band
    return 5


def peer_groups(rows: list[dict[str, Any]], minimum: int) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """Medians of similar Comuni: same area and population band, the band alone when the group is too small."""
    def summary(group_id: str, label: str, members: list[dict[str, Any]]) -> dict[str, Any]:
        observed = [r for r in members if r["advances2025Cents"] is not None]
        users = [r for r in observed if r["advances2025Cents"] > 0]
        return {
            "id": group_id, "label": label, "municipalities": len(members),
            "withAdvances2025Share": _share(len(users), len(observed)),
            "medianAdvanceShareUsers": _round(median(r["advanceShare2025"] for r in users if r["advanceShare2025"] is not None), 4),
            "medianAdvancesPerCapitaUsers": _round(median(r["advancesPerCapita2025"] for r in users if r["advancesPerCapita2025"] is not None), 2),
            "medianRepaymentShare": _round(median(r["repaymentShare2025"] for r in members if r["repaymentShare2025"] is not None), 4),
            "medianCapitalPerCapita": _round(median(r["capitalPerCapita2025"] for r in members if r["capitalPerCapita2025"] is not None), 2),
            "medianDelay2025": _round(median(r["delay2025"] for r in members if r["delay2025"] is not None), 1),
        }

    by_area_band: dict[tuple[str, int], list[dict[str, Any]]] = defaultdict(list)
    by_band: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        by_area_band[(row["area"], row["populationBand"])].append(row)
        by_band[row["populationBand"]].append(row)
    groups: dict[str, dict[str, Any]] = {}
    assignment: dict[str, str] = {}
    for row in rows:
        area, band = row["area"], row["populationBand"]
        members = by_area_band[(area, band)]
        if len(members) >= minimum:
            group_id, label = f"{area}|{band}", f"{area}, {POPULATION_BANDS[band]} abitanti"
        else:
            members = by_band[band]
            group_id, label = f"Italia|{band}", f"Italia, {POPULATION_BANDS[band]} abitanti"
        if group_id not in groups:
            groups[group_id] = summary(group_id, label, members)
        assignment[row["istat"]] = group_id
    return sorted(groups.values(), key=lambda g: g["id"]), assignment


# ── inputs ──────────────────────────────────────────────────────────────────

def read_locked(spec: dict[str, Any], key: str) -> bytes:
    entry = spec["artefacts"][key]
    payload = (ROOT / entry["path"]).read_bytes()
    if sha256(payload) != entry["sha256"] or ("bytes" in entry and len(payload) != entry["bytes"]):
        raise DissestoError(f"{entry['path']}: byte o SHA-256 diversi dal source lock")
    return payload


def fetch(spec: dict[str, Any]) -> None:
    """Download the remote inputs into .cache and check them against the lock."""
    for key, entry in spec["artefacts"].items():
        if "url" not in entry:
            continue
        target = ROOT / entry["path"]
        if target.exists() and sha256(target.read_bytes()) == entry["sha256"]:
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(entry["url"], headers={"User-Agent": "DVNS-ETL/1.0"})
        with urllib.request.urlopen(request, timeout=120) as response:  # noqa: S310 (https URL from the spec)
            payload = response.read()
        if sha256(payload) != entry["sha256"]:
            raise DissestoError(f"{key}: il documento scaricato non corrisponde al source lock")
        target.write_bytes(payload)


def pdf_text(payload: bytes, page_filter: re.Pattern[str] | None = None) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(payload))
    pages = []
    for index, page in enumerate(reader.pages):
        if page_filter is not None and not page_filter.search(page.extract_text() or ""):
            continue
        pages.append(page.extract_text(extraction_mode="layout"))
        # A table can continue on the next page: keep it as well.
        if page_filter is not None and index + 1 < len(reader.pages):
            pages.append(reader.pages[index + 1].extract_text(extraction_mode="layout"))
    return "\n".join(pages)


def load_geography(spec: dict[str, Any]) -> list[dict[str, Any]]:
    data = json.loads(read_locked(spec, "geography"))
    year = max(data["years"], key=lambda item: item["year"])
    columns = data["columns"]
    out = []
    for values in year["rows"]:
        row = dict(zip(columns, values))
        out.append({"istat": row["istatCode"], "taxCode": row["taxCode"], "regionCode": row["regionCode"],
                    "name": row["name"], "population": row["residentPopulation"]})
    return out


def load_siope(spec: dict[str, Any], key: str) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    data = json.loads(read_locked(spec, key))
    columns, order = data["columns"], data["titleOrder"]
    out = {}
    for values in data["municipalities"]:
        row = dict(zip(columns, values))
        titles = row["titleCents"]
        out[row["taxCode"]] = {**row, "titles": None if titles is None else dict(zip(order, titles))}
    return data, out


def load_pcc(spec: dict[str, Any], ipa_to_istat: dict[str, str]) -> dict[str, dict[int, float]]:
    """Weighted average payment delay (PCC), same reading and plausibility rule as the DVNS Index."""
    import openpyxl

    max_early = spec["rules"]["implausibleEarlyPaymentDays"]
    delays: dict[str, dict[int, float]] = defaultdict(dict)
    for year in (2024, 2025):
        sheet = openpyxl.load_workbook(io.BytesIO(read_locked(spec, f"pcc{year}")), read_only=True)["tabella lettera A"]
        header = list(next(sheet.iter_rows(min_row=3, max_row=3, values_only=True)))
        if "Tempo Medio ponderato di\nRitardo (gg)" not in header:
            raise DissestoError(f"PCC {year}: colonna del ritardo non trovata")
        for row in sheet.iter_rows(min_row=4, values_only=True):
            if not row[0] or row[9] != "COMUNI" or not isinstance(row[7], (int, float)):
                continue
            match = re.search(r"\(([^()]+)\)\s*$", str(row[0]))
            istat = ipa_to_istat.get(match.group(1).lower()) if match else None
            if istat and float(row[7]) >= -max_early:
                delays[istat][year] = round(float(row[7]), 1)
    if len(delays) < 7000:
        raise DissestoError(f"PCC: solo {len(delays)} Comuni collegati")
    return delays


# ── build ───────────────────────────────────────────────────────────────────

NATIONAL = re.compile(r"Le procedure attive al 31 dicembre 2025 sono (\d+) \((\d+) dissesti e (\d+) riequilibri e (\d+) Piani")
COMUNI_TOTAL = re.compile(r"corrispondenti a (\d+) Comuni")
QEF_RECALL = re.compile(r"low recall \((\d+\.\d)%\)")


def official_list(spec: dict[str, Any], text: str, geography: list[dict[str, Any]]) -> dict[str, Any]:
    rules = spec["rules"]
    overrides = spec["overrides"]
    flat = " ".join(text.split())
    national = NATIONAL.search(flat)
    comuni_total = COMUNI_TOTAL.search(flat[national.end():national.end() + 300]) if national else None
    if not national or not comuni_total:
        raise DissestoError("totali nazionali non trovati nella Relazione")
    procedures_total, dissesti, riequilibri, rejected = (int(g) for g in national.groups())

    rows, patti = parse_active_tables(text, rules["perCapitaTolerance"])
    folded_text = fold(flat)
    for addition in overrides["additions"]:
        if f" {fold(addition['name'])} " not in f" {folded_text} ":
            raise DissestoError(f"aggiunta {addition['name']}: nome assente dalla Relazione")
        mass = addition.get("passiveMassEuro")
        if mass is not None and f"{mass:,}".replace(",", ".") not in flat:
            raise DissestoError(f"aggiunta {addition['name']}: massa passiva {mass} assente dalla Relazione")
        if any(row["name"] == addition["name"] and row["region"] == addition["region"] for row in rows):
            raise DissestoError(f"aggiunta {addition['name']}: già presente nelle tabelle")
        rows.append({k: addition.get(k) for k in ("region", "name", "province", "procedure", "years", "inhabitants", "passiveMassEuro")}
                    | {"table": addition["sourceRef"], "stage": addition.get("stage")})

    fixes = {item["source"]: item["istatName"] for item in overrides["nameFixes"]}
    matched, unmatched = match_istat(rows, geography, fixes)
    if unmatched:
        raise DissestoError(f"Comuni della Relazione senza codice ISTAT: {', '.join(unmatched)}")
    if len({row["istat"] for row in matched}) != len(matched):
        raise DissestoError("un codice ISTAT compare due volte nell'elenco")

    # Reconcile with the national counts: named + declared gaps must equal the graphs, region by region.
    named = Counter()
    for row in matched:
        named[(row["region"], row["procedure"])] += len(row["years"])
    gaps = {(g["region"], g["procedure"]): g["missing"] for g in overrides["gaps"]}
    expected = {("D", k): v for k, v in spec["nationalByRegion"]["dissesti"].items()}
    expected.update({("R", k): v for k, v in spec["nationalByRegion"]["riequilibri"].items()})
    for (procedure, region), count in expected.items():
        found = named[(region, procedure)] + gaps.get((region, procedure), 0)
        if found != count:
            raise DissestoError(f"{region} {procedure}: {named[(region, procedure)]} nominati + "
                                f"{gaps.get((region, procedure), 0)} mancanti dichiarati contro {count} nella Relazione")
    extra = {key for key in named if (key[1], key[0]) not in expected}
    if extra:
        raise DissestoError(f"procedure in Regioni senza totale nazionale: {sorted(extra)}")
    if sum(spec["nationalByRegion"]["dissesti"].values()) != dissesti or \
            sum(spec["nationalByRegion"]["riequilibri"].values()) != riequilibri + rejected:
        raise DissestoError("i totali per Regione non riconciliano con i totali nazionali")
    missing = sum(gaps.values())
    if len(matched) + missing != int(comuni_total.group(1)):
        raise DissestoError(f"{len(matched)} Comuni nominati + {missing} mancanti contro {comuni_total.group(1)}")

    geo = {g["istat"]: g for g in geography}
    out_rows = []
    for row in sorted(matched, key=lambda r: (REGION_CODES[r["region"]], plain_name(r["name"]))):
        g = geo[row["istat"]]
        out_rows.append([
            row["istat"], g["taxCode"], row["name"], row["sourceName"] if row["sourceName"] != row["name"] else None,
            REGION_CODES[row["region"]], row["province"], row["procedure"], row["years"],
            row.get("stage") or "attiva", bool(row.get("pact")), row["inhabitants"], row["passiveMassEuro"], g["population"], row["table"],
        ])
    return {
        "totals": {"procedures": procedures_total, "comuni": int(comuni_total.group(1)), "dissesti": dissesti,
                   "riequilibri": riequilibri, "rejectedPlans": rejected, "named": len(out_rows), "notNamed": missing},
        "columns": ["istat", "taxCode", "name", "sourceName", "regionCode", "province", "procedure", "years", "stage",
                    "pact", "inhabitants", "passiveMassEuro", "istatPopulation", "sourceRef"],
        "rows": out_rows,
        "pacts": sorted(set(patti)),
        "nameFixes": overrides["nameFixes"],
        "additions": [{k: item[k] for k in ("name", "region", "sourceRef", "reason")} for item in overrides["additions"]],
        "gaps": [{**g, "regionCode": REGION_CODES[g["region"]]} for g in overrides["gaps"]],
    }


def build(spec: dict[str, Any]) -> dict[str, Any]:
    rules = spec["rules"]
    geography = load_geography(spec)

    text = pdf_text(read_locked(spec, "cdcRelazione2025"),
                    re.compile(r"Tabella [A-Z]{2,3}/\d+|Le procedure attive al 31 dicembre 2025 sono|Campo Tures|Santo Stefano di Cadore"))
    official = official_list(spec, text, geography)
    procedures = {row[0] for row in official["rows"]}

    qef = " ".join(pdf_text(read_locked(spec, "qef1078"), re.compile(r"low recall")).split())
    recall = QEF_RECALL.search(qef)
    if not recall:
        raise DissestoError("QEF 1078: quota di crisi intercettate dai parametri di legge non trovata")

    receipts, payments, coverage = {}, {}, {}
    for year in YEARS:
        meta_r, receipts[year] = load_siope(spec, f"siopeReceipts{year}")
        meta_p, payments[year] = load_siope(spec, f"siopePayments{year}")
        if meta_r["year"] != year or meta_p["year"] != year:
            raise DissestoError(f"SIOPE {year}: anno del file diverso")
        if meta_r["titleOrder"][7] != "7" or "Anticipazioni" not in meta_r["titleLabels"]["7"]:
            raise DissestoError(f"SIOPE {year}: il Titolo 7 delle entrate non è più quello delle anticipazioni")
        coverage[str(year)] = {"latestMonth": meta_r["latestMonth"], "paymentsLatestMonth": meta_p["latestMonth"],
                               "activeMunicipalities": meta_r["coverage"]["activeMunicipalities"]}

    # One registry of SIOPE entities over the three years and both directions, latest description first.
    entities: dict[str, dict[str, Any]] = {}
    for year in reversed(YEARS):
        for source in (receipts[year], payments[year]):
            for tax, row in source.items():
                entities.setdefault(tax, row)
    links, not_linked = link_siope(entities, geography)
    siope_by_istat: dict[str, str] = {}
    for tax, (istat, _) in links.items():
        if istat in siope_by_istat:
            raise DissestoError(f"ISTAT {istat}: due enti SIOPE")
        siope_by_istat[istat] = tax
    ipa_to_istat = {row["codiceIpa"].lower(): links[tax][0]
                    for tax, row in entities.items() if row["codiceIpa"] and tax in links}
    delays = load_pcc(spec, ipa_to_istat)

    # SIOPE entities without a current ISTAT Comune (mergers): excluded and listed, never counted as zero.
    unmatched_rows = [{"taxCode": tax, "name": entities[tax]["name"], "years": [y for y in YEARS if tax in receipts[y]]}
                      for tax in sorted(not_linked)]
    by_name_links = sorted(tax for tax, (_, method) in links.items() if method != "codice fiscale")

    signals = []
    for g in geography:
        tax = siope_by_istat.get(g["istat"])
        rec = {year: receipts[year][tax]["titles"] if tax in receipts[year] else None for year in YEARS}
        pay = {year: payments[year][tax]["titles"] if tax in payments[year] else None for year in YEARS}
        population = g["population"]
        signal = municipality_signals(population=population, receipts=rec, payments=pay, delays=delays.get(g["istat"], {}))
        signals.append({"istat": g["istat"], "taxCode": tax, "regionCode": g["regionCode"], "area": area_of(g["regionCode"]),
                        "populationBand": population_band(population or 0), "population": population, **signal})

    groups, assignment = peer_groups([r for r in signals if r["population"]], rules["minPeerGroup"])
    group_index = {group["id"]: index for index, group in enumerate(groups)}
    signal_columns = ["istat", "taxCode", "regionCode", "population", "peerGroup", "advances2024Cents", "advances2025Cents",
                      "advances2026Cents", "currentRevenue2025Cents", "advanceShare2025", "advancesPerCapita2025", "yearsObserved",
                      "yearsWithAdvances", "repaymentShare2025", "capitalPerCapita2025", "delay2024", "delay2025"]
    signal_rows = []
    for row in signals:
        values = {**row, "peerGroup": group_index.get(assignment.get(row["istat"]))}
        signal_rows.append([values[column] for column in signal_columns])

    by_region = group_distribution(signals, procedures, "regionCode")
    for item in by_region:
        item["name"] = REGION_NAMES[item["key"]]
        official_in_region = [row for row in official["rows"] if row[4] == item["key"]]
        item["dissesti"] = sum(1 for row in official_in_region if row[6] == "D")
        item["riequilibri"] = sum(1 for row in official_in_region if row[6] == "R")
        item["notNamed"] = sum(g["missing"] for g in official["gaps"] if g["regionCode"] == item["key"])
    by_band = group_distribution(signals, procedures, "populationBand")
    for item in by_band:
        item["label"] = POPULATION_BANDS[item["key"]]

    observed = [r for r in signals if r["advances2025Cents"] is not None]
    return {
        "schemaVersion": 1,
        "datasetId": spec["datasetId"],
        "version": spec["version"],
        "reference": spec["reference"],
        "siope": {"years": coverage, "unmatched": unmatched_rows, "linkedByName": len(by_name_links),
                  "linkedByTaxCode": len(links) - len(by_name_links)},
        "official": official,
        "signals": {
            "columns": signal_columns,
            "rows": signal_rows,
            "peerGroups": groups,
            "summary": {
                "municipalities": len(signals),
                "withData2025": len(observed),
                "withAdvances2025": sum(1 for r in observed if r["advances2025Cents"] > 0),
                "withAdvancesThreeYears": sum(1 for r in signals if r["yearsObserved"] == 3 and r["yearsWithAdvances"] == 3),
                "advances2025Cents": sum(r["advances2025Cents"] for r in observed),
                "withDelay2025": sum(1 for r in signals if r["delay2025"] is not None),
                "officialWithoutSiope2025": sum(1 for r in signals if r["istat"] in procedures and r["advances2025Cents"] is None),
            },
        },
        "distributions": {
            "byRegion": by_region,
            "byArea": group_distribution(signals, procedures, "area"),
            "byPopulationBand": by_band,
            "advanceShareHistogram": histogram(signals, procedures, rules["histogramEdges"]),
        },
        "validation": {
            "signals": validation(signals, procedures, rules["highAdvanceShare"]),
            "byArea": {area: validation([r for r in signals if r["area"] == area], procedures, rules["highAdvanceShare"])[0]
                       for area in ("Nord", "Centro", "Sud e Isole")},
            "legalParametersRecallPct": float(recall.group(1)),
        },
        "rules": rules,
        "sources": spec["sources"],
        "provenance": {key: {k: entry[k] for k in ("path", "sha256", "url") if k in entry} for key, entry in spec["artefacts"].items()},
    }


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--fetch", action="store_true", help="scarica i documenti remoti in .cache e li verifica")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    try:
        if args.fetch:
            fetch(spec)
        data = build(spec)
    except (DissestoError, FileNotFoundError) as error:
        print(f"comuni-dissesto: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print("comuni-dissesto: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
            return 1
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {
            "schemaVersion": 1,
            "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(),
            "codeSha": args.code_sha,
            "sourceSha256": sha256(payload),
            "sourceBytes": len(payload),
            "version": spec["version"],
        }
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    official = data["official"]["totals"]
    validation_2025 = data["validation"]["signals"][0]
    print(f"comuni-dissesto: {official['named']} Comuni nominati su {official['comuni']}, "
          f"{data['signals']['summary']['municipalities']} Comuni con segnali; anticipazioni 2025 "
          f"{validation_2025['withSignalShare']}% contro {validation_2025['withoutSignalShare']}%, "
          f"intercettati {validation_2025['intercepted']} su {validation_2025['procedureWithData']}; "
          f"payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
