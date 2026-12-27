#!/usr/bin/env python3
"""Build the aggregate snapshot of the Italian State aid register (RNA).

Inputs are the monthly XML archives published by Incentivi Italia as open data
(CC BY 4.0). They are passed as local files and pinned by size and SHA-256:
runtime and CI never call the source.

Decisions carried into the artifact:

* natural persons are never published: many beneficiaries are sole traders with
  a personal tax code. Only the largest companies have a name, and the build
  stops if one of those names has no company form;
* `element` (ELEMENTO_DI_AIUTO) and `nominal` (IMPORTO_NOMINALE) are different
  measures and are never added together. Amounts are integer euro cents;
* guarantees have their own forms. Under the COVID and Ukraine temporary
  frameworks the register reports an aid element almost equal to the guaranteed
  amount, so they cannot be read together with grants;
* aid with more than one region stays in its own row instead of being split;
* some archives contain control characters that XML 1.0 forbids. They are
  replaced and counted, and the build fails if one is found in a field in use.

Every table must add up exactly to the national totals, by year and form.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import zipfile
from array import array
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any
from xml.parsers import expat

ROOT = Path(__file__).resolve().parents[2]
DATASET_ID = "rna-aiuti-stato"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/rna-aiuti-stato.source.json"
DEFAULT_DATA = ROOT / "src/data/generated/rna-aiuti-stato.data.json"
DEFAULT_META = ROOT / "src/data/generated/rna-aiuti-stato.meta.json"
OFFICIAL_PREFIX = "https://www.incentivitalia.gov.it/open-data/"
FILE_NAME = re.compile(r"OpenData_Aiuti_(\d{4})_(\d{2})(?:_(\d{3}))?\.zip")
FORBIDDEN = re.compile(rb"[\x00-\x08\x0b\x0c\x0e-\x1f]")
REPLACEMENT = "\ufffd"
CHUNK = 1 << 20
MAX_COR = 1 << 28
TOP_BODIES = 40
TOP_GUARANTEE_BODIES = 10
TOP_MEASURES = 40
TOP_COMPANIES = 50
# A company name is read only from files where the company has at least this much aid: the largest always do.
COMPANY_NAME_CENTS = 1_000_000_00
COMPANY_CODE = re.compile(r"\d{11}")
COMPANY_FORM = re.compile(r"\b(?:S\.? ?P\.? ?A|S\.? ?R\.? ?L|SOCIET[AÀ])\b", re.IGNORECASE)
# Public bodies without a company form in the name, checked by hand.
CHECKED_NAMES = frozenset({"ALER MILANO"})
# Not corrected, only counted: a nominal amount this far from the aid element is probably a typing error.
OUTLIER_NOMINAL_CENTS = 100_000_000_00
OUTLIER_RATIO = 100

FORMS = (
    "garanzia-quadro-temporaneo",
    "garanzia-altra",
    "sovvenzione",
    "agevolazione-fiscale",
    "finanziamento-rischio",
    "prestito",
)
GUARANTEES = frozenset(FORMS[:2])
FORM_PREFIX = (
    ("Garanzia", "garanzia"),
    ("Sovvenzione/Contributo in conto interessi", "sovvenzione"),
    ("Agevolazione fiscale o esenzione fiscale", "agevolazione-fiscale"),
    ("Misura per il finanziamento del rischio", "finanziamento-rischio"),
    ("Prestito/Anticipo rimborsabile", "prestito"),
)
TEMPORARY_FRAMEWORK = re.compile(r"CE(?:1863|1890)-")
# European crisis rules, by the regulation code of the component.
FRAMEWORKS = {"CE1863-": "covid", "CE1890-": "ucraina", "CE2593-": "medio-oriente"}
REGIONS = {
    "Piemonte": "piemonte",
    "Valle d'Aosta/Vallée d'Aoste": "valle-d-aosta",
    "Lombardia": "lombardia",
    "Provincia Autonoma di Bolzano/Bozen": "bolzano",
    "Provincia Autonoma di Trento": "trento",
    "Veneto": "veneto",
    "Friuli-Venezia Giulia": "friuli-venezia-giulia",
    "Liguria": "liguria",
    "Emilia-Romagna": "emilia-romagna",
    "Toscana": "toscana",
    "Umbria": "umbria",
    "Marche": "marche",
    "Lazio": "lazio",
    "Abruzzo": "abruzzo",
    "Molise": "molise",
    "Campania": "campania",
    "Puglia": "puglia",
    "Basilicata": "basilicata",
    "Calabria": "calabria",
    "Sicilia": "sicilia",
    "Sardegna": "sardegna",
    "Extra-Regio NUTS 2": "extra-regio",
}
# Closed list: an unknown spelling of an Italian region must stop the build, not become foreign aid.
FOREIGN_REGIONS = frozenset({
    "Berlin", "CORSE", "Cataluña", "Comunidad de Madrid", "Comunitat Valenciana", "Darmstadt", "Dytiki Elláda",
    "Düsseldorf", "Grad Zagreb", "Hamburg", "Inner London — East", "Jadranska Hrvatska", "Jihovýchod",
    "Kentriki Makedonia", "Kontinentalna Hrvatska (c)", "Kriti", "Kärnten", "Köln", "Kýpros",
    "Languedoc-Roussillon", "Latvija", "Luxembourg", "Malta", "Noord-Holland", "Oberbayern",
    "PROVENCE-ALPES-CÔTE D’AZUR", "Peloponnisos", "Praha", "Rheinhessen-Pfalz", "Salzburg", "Schwaben",
    "Sjeverna Hrvatska", "South Yorkshire", "Stuttgart", "Thessalia", "Ticino", "Tirol", "Tübingen",
    "Vzhodna Slovenija", "Warszawski stoleczny", "Wien", "Zahodna Slovenija", "Zürich",
})
SIZES = {
    "PMI": "pmi",
    "Grande impresa": "grande",
    "Non classificata": "non-classificata",
    "-": "non-indicata",
}
PROCEDURES = {"Notifica": "notifica", "Esenzione": "esenzione", "De Minimis": "de-minimis"}
NACE = re.compile(r"\(NACE (2|2\.1)\) ([A-V])(?:\.|$|\s)")
TABLES = ("region", "body", "measure", "sector", "size", "procedure")
NO_BODY = "ente-non-indicato"
LABELS = {
    NO_BODY: "Ente non indicato",
    "extra-regio": "Extra-Regio",
    "piu-regioni": "Più regioni",
    "estero": "Estero",
    "pmi": "Piccole e medie imprese",
    "grande": "Grandi imprese",
    "non-classificata": "Non classificata",
    "non-indicata": "Non indicata",
    "notifica": "Notifica alla Commissione europea",
    "esenzione": "Esenzione dalla notifica",
    "de-minimis": "De minimis",
    "altri-enti": "Altri enti",
    "altre-misure": "Altre misure",
    "nd": "Settore non indicato",
}
AID_FIELDS = frozenset({
    "CAR", "TITOLO_MISURA", "SOGGETTO_CONCEDENTE", "COR", "DATA_CONCESSIONE",
    "DES_TIPO_BENEFICIARIO", "REGIONE_BENEFICIARIO", "CODICE_FISCALE_BENEFICIARIO", "DENOMINAZIONE_BENEFICIARIO",
})
COMPONENT_FIELDS = frozenset({"DES_PROCEDIMENTO", "COD_REGOLAMENTO", "SETTORE_ATTIVITA"})
INSTRUMENT_FIELDS = frozenset({"DES_STRUMENTO", "ELEMENTO_DI_AIUTO", "IMPORTO_NOMINALE"})
USED_FIELDS = AID_FIELDS | COMPONENT_FIELDS | INSTRUMENT_FIELDS

CAVEATS = (
    "Sono aiuti concessi, non pagati: il Registro non dice quanto è stato effettivamente versato.",
    "Elemento di aiuto e importo nominale sono misure diverse e non si sommano.",
    "Le garanzie sono prestiti coperti dallo Stato, non soldi versati alle imprese. Per i quadri temporanei "
    "COVID e Ucraina l'elemento di aiuto registrato è quasi uguale all'importo garantito.",
    "L'anno è quello della data di concessione. Per gli aiuti fiscali automatici è l'anno di registrazione, "
    "successivo alla dichiarazione (art. 10 del D.M. 115/2017).",
    "Alcuni importi nominali sembrano errori di inserimento, molto più alti dell'elemento di aiuto: li pubblichiamo "
    "come sono nel Registro e li contiamo in nominalOutliers.",
    "frameworks conta gli aiuti concessi con le regole europee per COVID, Ucraina e Medio Oriente, senza garanzie: "
    "sono già compresi nei totali.",
    "Gli importi non sono corretti per l'inflazione.",
    "Le misure e le società elencate sono le più grandi senza contare le garanzie.",
    "Le società sono distinte per codice fiscale: quelle dello stesso gruppo restano separate. Le persone fisiche "
    "sono nei totali ma non hanno mai un nome.",
    "Alcuni importi coprono più anni, come le tariffe incentivanti per l'energia: non sono la spesa di un anno.",
    "Gli aiuti ad agricoltura e pesca hanno registri propri (SIAN e SIPA) e qui non ci sono.",
    "Un aiuto può avere più componenti: il numero di componenti non è il numero di aiuti.",
    "Il numero di aiuti non è il numero di imprese: la stessa impresa può riceverne più di uno.",
    "I settori NACE 2 e NACE 2.1 usano lettere uguali per attività diverse e non si confrontano.",
    "Un importo alto non indica da solo spreco, irregolarità o inefficacia dell'aiuto.",
)


class SnapshotError(ValueError):
    """Raised when an input, the source lock or the generated snapshot diverges."""


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def canonical_bytes(value: object) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def canonical_lock_sha256(lock: dict[str, Any]) -> str:
    stripped = json.loads(json.dumps(lock))
    stripped["integrity"]["lockSha256"] = ""
    return sha256_bytes(canonical_bytes(stripped))


def file_digest(path: Path) -> tuple[int, str]:
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as handle:
        while chunk := handle.read(CHUNK):
            digest.update(chunk)
            size += len(chunk)
    return size, digest.hexdigest()


def month_of(name: str) -> str:
    match = FILE_NAME.fullmatch(name)
    if not match or not 1 <= int(match[2]) <= 12:
        raise SnapshotError(f"nome file inatteso: {name}")
    return f"{match[1]}-{match[2]}"


def parse_cents(value: str) -> int:
    match = re.fullmatch(r"(\d+)(?:\.(\d+))?", value)
    if not match or (match[2] or "")[2:].strip("0"):
        raise SnapshotError(f"importo non valido: {value[:30]!r}")
    return int(match[1]) * 100 + int(((match[2] or "") + "00")[:2])


def form_of(label: str, regulation: str) -> str:
    category = re.search(r"\(Categoria: (.*)\)\s*$", label)
    text = category[1] if category else label
    for prefix, form in FORM_PREFIX:
        if text.startswith(prefix):
            if form != "garanzia":
                return form
            return FORMS[0] if TEMPORARY_FRAMEWORK.match(regulation) else FORMS[1]
    raise SnapshotError(f"strumento di aiuto sconosciuto: {label[:80]!r}")


def region_of(value: str) -> str:
    if not value:
        raise SnapshotError("regione del beneficiario assente")
    if value in REGIONS:
        return REGIONS[value]
    if value in FOREIGN_REGIONS:
        return "estero"
    # Several regions: one known name is enough, because the aid is not assigned to any of them.
    names = value.split(", ")
    if len(names) > 1 and any(name in REGIONS or name in FOREIGN_REGIONS for name in names):
        return "piu-regioni"
    raise SnapshotError(f"regione del beneficiario inattesa: {value[:80]!r}")


def sector_of(value: str) -> str:
    if value in ("", "-"):
        return "nd"
    match = NACE.match(value)
    if not match:
        raise SnapshotError(f"settore di attività inatteso: {value[:40]!r}")
    return f"nace{match[1]}-{match[2].lower()}"


def lookup(table: dict[str, str], value: str, name: str) -> str:
    if value not in table:
        raise SnapshotError(f"{name} inatteso: {value[:60]!r}")
    return table[value]


def body_id(name: str) -> str:
    """Readable id. A long name also carries a hash: two offices can share its first words."""
    plain = name.translate(str.maketrans("àèéìòùâêôç", "aeeiouaeoc"))
    slug = re.sub(r"[^a-z0-9]+", "-", plain).strip("-")
    return slug if len(slug) <= 90 else f"{slug[:80].strip('-')}-{sha256_bytes(name.encode('utf-8'))[:8]}"


def parse_archive(path: Path) -> dict[str, Any]:
    """Aggregate one monthly archive. Personal tax codes and the names tied to them are not kept."""
    month = month_of(path.name)
    amounts: dict[tuple[str, str, str], list[int]] = defaultdict(lambda: [0, 0, 0])
    aids: Counter[tuple[str, str]] = Counter()
    labels: Counter[tuple[str, str, str]] = Counter()
    last_date = ""
    largest: dict[str, int] = {}
    outliers = [0, 0]
    # Crisis framework -> [components, element], guarantees excluded.
    frameworks: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    # Company code -> [aids, element, largest aid], guarantees excluded.
    companies: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])
    company_names: Counter[tuple[str, str]] = Counter()
    company_measures: Counter[tuple[str, str]] = Counter()
    cors = array("I")
    forbidden_fields: Counter[str] = Counter()
    aid: dict[str, str] = {}
    component: dict[str, str] = {}
    instrument: dict[str, str] = {}
    lines: list[tuple[str, str, str, int, int]] = []
    components: list[list[dict[str, str]]] = []
    buffer: list[str] = []

    def start(tag: str, _attributes: dict[str, str]) -> None:
        buffer.clear()
        if tag == "AIUTO":
            aid.clear()
            lines.clear()
        elif tag == "COMPONENTE_AIUTO":
            component.clear()
            components.append([])
        elif tag == "STRUMENTO_AIUTO":
            instrument.clear()

    def end(tag: str) -> None:
        text = "".join(buffer)
        buffer.clear()
        if REPLACEMENT in text:
            forbidden_fields[tag] += text.count(REPLACEMENT)
            if tag in USED_FIELDS:
                raise SnapshotError(f"{path.name}: carattere vietato nel campo usato {tag}")
        text = " ".join(text.split())
        if tag in AID_FIELDS:
            aid[tag] = text
        elif tag in COMPONENT_FIELDS:
            component[tag] = text
        elif tag in INSTRUMENT_FIELDS:
            instrument[tag] = text
        elif tag == "STRUMENTO_AIUTO":
            components[-1].append(dict(instrument))
        elif tag == "COMPONENTE_AIUTO":
            tools = components.pop()
            if not tools:
                raise SnapshotError(f"{path.name}: componente senza strumento")
            for tool in tools:
                lines.append((
                    form_of(tool.get("DES_STRUMENTO", ""), component.get("COD_REGOLAMENTO", "")),
                    lookup(PROCEDURES, component.get("DES_PROCEDIMENTO", ""), "procedimento"),
                    sector_of(component.get("SETTORE_ATTIVITA", "")),
                    parse_cents(tool.get("ELEMENTO_DI_AIUTO", "")),
                    parse_cents(tool.get("IMPORTO_NOMINALE", "")),
                ))
                framework = FRAMEWORKS.get(component.get("COD_REGOLAMENTO", "")[:7])
                if framework and lines[-1][0] not in GUARANTEES:
                    cell = frameworks[framework]
                    cell[0] += 1
                    cell[1] += lines[-1][3]
        elif tag == "AIUTO":
            close_aid()

    def close_aid() -> None:
        nonlocal last_date
        granted = [(element, nominal) for form, _, _, element, nominal in lines if form not in GUARANTEES]
        date = aid.get("DATA_CONCESSIONE", "")
        if not re.fullmatch(month + r"-\d{2}", date):
            raise SnapshotError(f"{path.name}: data di concessione fuori dal mese del file")
        if not lines:
            raise SnapshotError(f"{path.name}: aiuto senza componenti")
        cor = int(aid.get("COR", ""))
        if not 0 < cor < MAX_COR:
            raise SnapshotError(f"{path.name}: codice di concessione fuori intervallo")
        cors.append(cor)
        last_date = max(last_date, date)
        body, measure = aid.get("SOGGETTO_CONCEDENTE", ""), aid.get("CAR", "")
        if not measure.isdigit():
            raise SnapshotError(f"{path.name}: codice della misura assente")
        keys = {
            "region": region_of(aid.get("REGIONE_BENEFICIARIO", "")),
            "body": body.casefold() or NO_BODY,
            "measure": measure,
            "size": lookup(SIZES, aid.get("DES_TIPO_BENEFICIARIO", ""), "dimensione"),
        }
        element_sum, nominal_sum = sum(e for e, _ in granted), sum(n for _, n in granted)
        largest[measure] = max(largest.get(measure, 0), element_sum)
        if nominal_sum >= OUTLIER_NOMINAL_CENTS and nominal_sum > OUTLIER_RATIO * element_sum:
            outliers[0] += 1
            outliers[1] += nominal_sum
        code = aid.get("CODICE_FISCALE_BENEFICIARIO", "")
        if granted and COMPANY_CODE.fullmatch(code):
            company = companies[code]
            company[0] += 1
            company[1] += element_sum
            company[2] = max(company[2], element_sum)
            company_names[code, aid.get("DENOMINAZIONE_BENEFICIARIO", "").strip('" ')] += 1
            company_measures[code, measure] += element_sum
        labels["body", keys["body"], body] += 1
        labels["measure", measure, aid.get("TITOLO_MISURA", "")] += 1
        labels["measureBody", measure, keys["body"]] += 1
        aids["total", ""] += 1
        for table, key in keys.items():
            aids[table, key] += 1
        # An aid can touch more than one procedure or sector: those aid counts would not add up.
        for form, procedure, sector, element, nominal in lines:
            for table, key in (("total", ""), *keys.items(), ("procedure", procedure), ("sector", sector)):
                cell = amounts[table, key, form]
                cell[0] += 1
                cell[1] += element
                cell[2] += nominal

    parser = expat.ParserCreate()
    parser.buffer_text = True
    parser.StartElementHandler = start
    parser.EndElementHandler = end
    parser.CharacterDataHandler = buffer.append
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        if len(names) != 1:
            raise SnapshotError(f"{path.name}: atteso un solo XML nell'archivio")
        with archive.open(names[0]) as handle:
            while chunk := handle.read(CHUNK):
                parser.Parse(FORBIDDEN.sub(REPLACEMENT.encode("utf-8"), chunk), False)
        parser.Parse(b"", True)
    named = {code for code, (_, element, _) in companies.items() if element >= COMPANY_NAME_CENTS}
    return {
        "frameworks": dict(frameworks),
        "companies": dict(companies),
        "companyNames": {key: count for key, count in company_names.items() if key[0] in named},
        "companyMeasures": {key: value for key, value in company_measures.items() if key[0] in named},
        "name": path.name, "month": month, "amounts": dict(amounts), "aids": dict(aids), "labels": dict(labels),
        "lastDate": last_date, "largest": largest, "outliers": outliers, "cors": cors, "forbidden": dict(forbidden_fields),
    }


def check_months(names: list[str]) -> list[str]:
    """The series has no missing month, and a month split into parts has no missing part."""
    parts: dict[str, list[int]] = defaultdict(list)
    for name in names:
        parts[month_of(name)].append(int(FILE_NAME.fullmatch(name)[3] or 1))
    for observed, numbers in parts.items():
        if sorted(numbers) != list(range(1, len(numbers) + 1)):
            raise SnapshotError(f"parte mancante per il mese {observed}")
    months = sorted(parts)
    if not months:
        raise SnapshotError("nessun file mensile")
    year, month = map(int, months[0].split("-"))
    for observed in months:
        if observed != f"{year}-{month:02d}":
            raise SnapshotError(f"mese mancante nella serie: {year}-{month:02d}")
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)
    return months


def merge(parts: list[dict[str, Any]]) -> dict[str, Any]:
    amounts: dict[tuple[str, int, str, str], list[int]] = defaultdict(lambda: [0, 0, 0])
    aids: Counter[tuple[str, int, str]] = Counter()
    labels: Counter[tuple[str, str, str]] = Counter()
    by_month: Counter[str] = Counter()
    forbidden: Counter[str] = Counter()
    largest: dict[str, int] = {}
    outliers = [0, 0]
    seen = bytearray(MAX_COR >> 3)
    for part in parts:
        year = int(part["month"][:4])
        for (table, key, form), cell in part["amounts"].items():
            target = amounts[table, year, key, form]
            for index in range(3):
                target[index] += cell[index]
        for (table, key), count in part["aids"].items():
            aids[table, year, key] += count
        labels.update(part["labels"])
        by_month[part["month"]] += len(part["cors"])
        forbidden.update(part["forbidden"])
        for measure, value in part["largest"].items():
            largest[measure] = max(largest.get(measure, 0), value)
        outliers = [outliers[0] + part["outliers"][0], outliers[1] + part["outliers"][1]]
        for cor in part["cors"]:
            bit = 1 << (cor & 7)
            if seen[cor >> 3] & bit:
                raise SnapshotError(f"{part['name']}: codice di concessione ripetuto")
            seen[cor >> 3] |= bit
    return {"amounts": amounts, "aids": aids, "labels": labels, "months": by_month,
            "forbidden": forbidden, "largest": largest, "outliers": outliers}


def _best_labels(labels: Counter[tuple[str, str, str]], kind: str) -> dict[str, str]:
    best: dict[str, tuple[int, str]] = {}
    for (table, key, text), count in labels.items():
        if table == kind and (key not in best or (-count, text) < (-best[key][0], best[key][1])):
            best[key] = (count, text)
    return {key: text for key, (_, text) in best.items()}


def _ranking(amounts: dict[tuple[str, int, str, str], list[int]], table: str, guarantees: bool) -> list[str]:
    totals: Counter[str] = Counter()
    for (name, _, key, form), cell in amounts.items():
        if name == table and (form in GUARANTEES) == guarantees:
            totals[key] += cell[1]
    return [key for key, _ in sorted(totals.items(), key=lambda item: (-item[1], item[0]))]


def framework_rows(parts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Aid granted under the European crisis rules by year, guarantees excluded."""
    cells: dict[tuple[int, str], list[int]] = defaultdict(lambda: [0, 0])
    for part in parts:
        for framework, (components, element) in part["frameworks"].items():
            cell = cells[int(part["month"][:4]), framework]
            cell[0] += components
            cell[1] += element
    return [{"year": year, "framework": framework, "components": cell[0], "elementCents": cell[1]}
            for (year, framework), cell in sorted(cells.items())]


def largest_companies(parts: list[dict[str, Any]], measure_titles: dict[str, str]) -> list[dict[str, Any]]:
    """The companies with the largest aid element, guarantees excluded, by tax code."""
    totals: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])
    names: Counter[tuple[str, str, str]] = Counter()
    measures: dict[str, Counter[str]] = defaultdict(Counter)
    for part in parts:
        for code, (aids, element, largest) in part["companies"].items():
            total = totals[code]
            total[0] += aids
            total[1] += element
            total[2] = max(total[2], largest)
        for (code, name), count in part["companyNames"].items():
            names["company", code, name] += count
        for (code, measure), value in part["companyMeasures"].items():
            measures[code][measure] += value
    large = [code for code in totals if totals[code][1] >= COMPANY_NAME_CENTS]
    top = sorted(large, key=lambda code: (-totals[code][1], code))[:TOP_COMPANIES]
    chosen = set(top)
    labels = _best_labels(Counter({key: count for key, count in names.items() if key[1] in chosen}), "company")
    rows = []
    for code in top:
        name = labels.get(code, "")
        if not COMPANY_FORM.search(name) and name.upper() not in CHECKED_NAMES:
            raise SnapshotError(f"società senza forma giuridica nel nome, da controllare a mano: {code}")
        aids, element, largest = totals[code]
        main = min(measures[code], key=lambda measure: (-measures[code][measure], measure))
        rows.append({"taxCode": code, "name": name, "aids": aids, "elementCents": element, "largestAidCents": largest,
                     "mainMeasure": main, "mainMeasureTitle": measure_titles[main]})
    return rows


def build_data(parts: list[dict[str, Any]], partial_month: str) -> dict[str, Any]:
    months = check_months([part["name"] for part in parts])
    if partial_month != months[-1]:
        raise SnapshotError("il mese parziale dichiarato non è l'ultimo della serie")
    merged = merge(parts)
    amounts, aids = merged["amounts"], merged["aids"]
    keep = {
        "body": set(_ranking(amounts, "body", False)[:TOP_BODIES])
        | set(_ranking(amounts, "body", True)[:TOP_GUARANTEE_BODIES]),
        "measure": set(_ranking(amounts, "measure", False)[:TOP_MEASURES]),
    }
    rest = {"body": "altri-enti", "measure": "altre-misure"}

    keep["body"].discard(NO_BODY)
    ids = {key: body_id(key) for key in keep["body"]}
    if len(set(ids.values())) != len(ids):
        raise SnapshotError("due enti pubblicati hanno lo stesso id")

    def fold(table: str, key: str) -> str:
        if table not in keep:
            return key
        return ids.get(key, key) if key in keep[table] else rest[table]

    rows: dict[tuple[str, int, str, str], list[int]] = defaultdict(lambda: [0, 0, 0])
    for (table, year, key, form), cell in amounts.items():
        target = rows[table, year, fold(table, key), form]
        for index in range(3):
            target[index] += cell[index]
    counts: Counter[tuple[str, int, str]] = Counter()
    for (table, year, key), count in aids.items():
        counts[table, year, fold(table, key)] += count

    names = {table: _best_labels(merged["labels"], table) for table in ("body", "measure", "measureBody")}
    body_names = {ids[key]: names["body"][key] for key in keep["body"]}
    measure_bodies = Counter(key for table, key, body in merged["labels"] if table == "measureBody" and body != NO_BODY)
    regions = {value: key for key, value in REGIONS.items()}

    def label(table: str, key: str) -> str:
        if key in LABELS:
            return LABELS[key]
        if table == "region":
            return regions[key]
        if table == "sector":
            version, section = key.removeprefix("nace").split("-")
            return f"NACE {version}, sezione {section.upper()}"
        return body_names[key] if table == "body" else names[table][key]

    dimensions: dict[str, list[dict[str, Any]]] = {}
    for table in TABLES:
        keys = sorted({key for name, _, key, _ in rows if name == table})
        dimensions[table] = [{"id": key, "label": label(table, key)} for key in keys]
        if table == "measure":
            for item in dimensions[table]:
                if item["id"] != rest["measure"]:
                    # The most frequent body, and how many bodies grant aid under the same measure.
                    item["body"] = names["body"][names["measureBody"][item["id"]]]
                    item["bodies"] = measure_bodies[item["id"]]
                    item["largestAidCents"] = merged["largest"][item["id"]]
        if table in rest:
            for item in dimensions[table]:
                if item["id"] == rest[table]:
                    item["members"] = len({k for name, _, k, _ in amounts if name == table} - keep[table] - {NO_BODY})

    def table_rows(table: str) -> list[dict[str, Any]]:
        out = []
        for (name, year, key, form), cell in sorted(rows.items()):
            if name == table:
                row = {"year": year, "key": key, "form": form, "components": cell[0],
                       "elementCents": cell[1], "nominalCents": cell[2]}
                if table == "total":
                    del row["key"]
                out.append(row)
        return out

    years = sorted({year for _, year, _, _ in rows})
    data = {
        "schemaVersion": 1,
        "datasetId": DATASET_ID,
        "period": {"from": months[0], "to": months[-1], "partialMonth": partial_month,
                   "lastGrantDate": max(part["lastDate"] for part in parts)},
        "unit": "centesimi di euro",
        "forms": list(FORMS),
        "caveats": list(CAVEATS),
        "totals": table_rows("total"),
        "aidsByYear": [{"year": year, "aids": counts["total", year, ""]} for year in years],
        "dimensions": dimensions,
        "tables": {table: table_rows(table) for table in TABLES},
        "aids": {
            table: [{"year": year, "key": key, "aids": count}
                    for (name, year, key), count in sorted(counts.items()) if name == table]
            for table in ("region", "body", "measure", "size")
        },
        "frameworks": framework_rows(parts),
        "companies": largest_companies(parts, names["measure"]),
        "coverage": {
            "files": len(parts),
            "months": len(months),
            "aids": sum(merged["months"].values()),
            "duplicateAids": 0,
            "aidsWithoutBody": sum(n for (table, _, key), n in aids.items() if table == "body" and key == NO_BODY),
            "nominalOutliers": {"aids": merged["outliers"][0], "nominalCents": merged["outliers"][1]},
            "aidsByMonth": [{"month": month, "aids": merged["months"][month]} for month in months],
            "filesWithForbiddenCharacters": sum(1 for part in parts if part["forbidden"]),
            "forbiddenCharacters": sum(merged["forbidden"].values()),
            "forbiddenCharacterFields": sorted(merged["forbidden"]),
        },
    }
    validate_snapshot(data)
    return data


def validate_snapshot(data: dict[str, Any]) -> None:
    if data.get("datasetId") != DATASET_ID or data.get("forms") != list(FORMS):
        raise SnapshotError("data artifact: identità inattesa")
    measures = ("components", "elementCents", "nominalCents")
    expected = {(row["year"], row["form"]): tuple(row[m] for m in measures) for row in data["totals"]}
    for table in TABLES:
        known = {item["id"] for item in data["dimensions"][table]}
        if len(known) != len(data["dimensions"][table]):
            raise SnapshotError(f"{table}: voci ripetute")
        sums: dict[tuple[int, str], list[int]] = defaultdict(lambda: [0, 0, 0])
        rows = data["tables"][table]
        if len({(row["year"], row["key"], row["form"]) for row in rows}) != len(rows):
            raise SnapshotError(f"{table}: righe ripetute")
        for row in rows:
            if set(row) != {"year", "key", "form", *measures}:
                raise SnapshotError(f"{table}: campi inattesi")
            if row["key"] not in known or row["form"] not in FORMS:
                raise SnapshotError(f"{table}: voce sconosciuta")
            for index, measure in enumerate(measures):
                if not isinstance(row[measure], int) or row[measure] < 0:
                    raise SnapshotError(f"{table}: valore non valido")
                sums[row["year"], row["form"]][index] += row[measure]
        if {key: tuple(value) for key, value in sums.items()} != expected:
            raise SnapshotError(f"{table}: i valori non sommano al totale nazionale")
    by_year = {row["year"]: row["aids"] for row in data["aidsByYear"]}
    for table, rows in data["aids"].items():
        if len({(row["year"], row["key"]) for row in rows}) != len(rows):
            raise SnapshotError(f"{table}: righe degli aiuti ripetute")
        sums_aids: Counter[int] = Counter()
        for row in rows:
            sums_aids[row["year"]] += row["aids"]
        if dict(sums_aids) != by_year:
            raise SnapshotError(f"{table}: gli aiuti non sommano al totale nazionale")
    plain: Counter[int] = Counter()
    for row in data["totals"]:
        if row["form"] not in GUARANTEES:
            plain[row["year"]] += row["elementCents"]
    crisis: Counter[int] = Counter()
    for row in data["frameworks"]:
        if row["framework"] not in FRAMEWORKS.values():
            raise SnapshotError("frameworks: regole di crisi sconosciute")
        crisis[row["year"]] += row["elementCents"]
    if any(value > plain[year] for year, value in crisis.items()):
        raise SnapshotError("frameworks: importi oltre il totale nazionale dell'anno")
    companies = data["companies"]
    amounts = [row["elementCents"] for row in companies]
    if len(companies) > TOP_COMPANIES or len({row["taxCode"] for row in companies}) != len(companies):
        raise SnapshotError("companies: voci ripetute o in eccesso")
    if amounts != sorted(amounts, reverse=True) or not all(COMPANY_CODE.fullmatch(row["taxCode"]) for row in companies):
        raise SnapshotError("companies: ordine o codice fiscale non valido")
    if sum(amounts) > sum(row["elementCents"] for row in data["totals"] if row["form"] not in GUARANTEES):
        raise SnapshotError("companies: importi oltre il totale nazionale")
    coverage = data["coverage"]
    if coverage["aids"] != sum(by_year.values()) or coverage["aids"] != sum(r["aids"] for r in coverage["aidsByMonth"]):
        raise SnapshotError("coverage: numero di aiuti divergente")
    period, months = data["period"], [row["month"] for row in coverage["aidsByMonth"]]
    if coverage["months"] != len(months) or [period["from"], period["to"]] != [months[0], months[-1]]:
        raise SnapshotError("coverage: mesi diversi dal periodo")
    if period["partialMonth"] != period["to"] or not period["lastGrantDate"].startswith(period["to"]):
        raise SnapshotError("period: ultimo mese divergente")


def load_source_spec(path: Path) -> dict[str, Any]:
    try:
        spec = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise SnapshotError(f"source lock illeggibile: {error}") from error
    for key in ("schemaVersion", "datasetId", "source", "files", "integrity"):
        if key not in spec:
            raise SnapshotError(f"source lock: campo {key} mancante")
    if spec["datasetId"] != DATASET_ID or spec["source"].get("licenseId") != "CC-BY-4.0":
        raise SnapshotError("source lock: dataset o licenza inattesi")
    if not str(spec["source"].get("landingUrl", "")).startswith(OFFICIAL_PREFIX):
        raise SnapshotError("source lock: landing URL non ufficiale")
    for name, entry in spec["files"].items():
        month_of(name)
        if not isinstance(entry.get("bytes"), int) or not re.fullmatch(r"[0-9a-f]{64}", str(entry.get("sha256", ""))):
            raise SnapshotError(f"source lock: byte o SHA-256 non validi per {name}")
    check_months(list(spec["files"]))
    return spec


def build_metadata(spec: dict[str, Any], data: dict[str, Any], data_bytes: bytes) -> dict[str, Any]:
    source = spec["source"]
    return {
        "schemaVersion": 1,
        "datasetId": DATASET_ID,
        "period": data["period"],
        "observedAt": source["checkedAt"],
        "source": {**source, "files": len(spec["files"]), "bytes": sum(f["bytes"] for f in spec["files"].values())},
        "semantics": {
            "soldi": {
                "unit": "centesimi di euro",
                "nature": "aiuti concessi (elemento di aiuto e importo nominale), non pagamenti",
            },
            "periodo": {
                "referencePeriod": f"{data['period']['from']}/{data['period']['to']}",
                "note": f"Data di concessione. L'ultimo mese è parziale: arriva al {data['period']['lastGrantDate']}.",
            },
        },
        "integrity": {
            "algorithm": "sha256",
            "canonicalization": "UTF-8 JSON, chiavi ordinate, separatori compatti",
            "dataArtifact": {
                "path": "src/data/generated/rna-aiuti-stato.data.json",
                "bytes": len(data_bytes),
                "sha256": sha256_bytes(data_bytes),
            },
            "sourceLockSha256": canonical_lock_sha256(spec),
        },
    }


def check(spec_path: Path, data_path: Path, meta_path: Path) -> None:
    spec = load_source_spec(spec_path)
    if spec["integrity"]["lockSha256"] != canonical_lock_sha256(spec):
        raise SnapshotError("lockSha256 non corrisponde al contenuto del lock")
    data_bytes = data_path.read_bytes()
    data = json.loads(data_bytes)
    validate_snapshot(data)
    if data["coverage"]["files"] != len(spec["files"]):
        raise SnapshotError("data artifact: numero di file diverso dal lock")
    if [row["month"] for row in data["coverage"]["aidsByMonth"]] != check_months(list(spec["files"])):
        raise SnapshotError("data artifact: mesi diversi dal lock")
    if data_bytes != canonical_bytes(data):
        raise SnapshotError("data artifact: serializzazione non canonica")
    if json.loads(meta_path.read_text(encoding="utf-8")) != build_metadata(spec, data, data_bytes):
        raise SnapshotError("meta: contenuto divergente da lock e dati")


def verify_inputs(spec: dict[str, Any], directory: Path) -> list[Path]:
    present = {path.name for path in directory.glob("*.zip")}
    if present != set(spec["files"]):
        raise SnapshotError("i file della cartella non sono quelli del lock")
    paths = [directory / name for name in sorted(present)]
    for path in paths:
        if file_digest(path) != (spec["files"][path.name]["bytes"], spec["files"][path.name]["sha256"]):
            raise SnapshotError(f"{path.name}: byte diversi da quelli del lock")
    return paths


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--meta", type=Path, default=DEFAULT_META)
    parser.add_argument("--input-dir", type=Path, help="cartella con gli archivi mensili")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--check", action="store_true", help="valida gli artefatti versionati senza rete")
    parser.add_argument("--write", action="store_true", help="scrive artefatti e lock")
    args = parser.parse_args()
    try:
        if args.check:
            check(args.spec, args.data, args.meta)
            print(f"{DATASET_ID}: lock, data e meta coerenti")
            return 0
        if not args.input_dir:
            raise SnapshotError("serve --input-dir con gli archivi mensili, oppure --check")
        spec = load_source_spec(args.spec)
        paths = verify_inputs(spec, args.input_dir)
        # Largest first, so that the last worker does not start on a big archive.
        order = sorted(paths, key=lambda path: -path.stat().st_size)
        with ProcessPoolExecutor(max_workers=args.workers) as pool:
            parts = sorted(pool.map(parse_archive, order), key=lambda part: part["name"])
        data = build_data(parts, spec["source"]["partialMonth"])
        data_bytes = canonical_bytes(data)
        if args.write:
            spec["integrity"]["lockSha256"] = canonical_lock_sha256(spec)
            args.data.write_bytes(data_bytes)
            args.spec.write_text(json.dumps(spec, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            args.meta.write_text(
                json.dumps(build_metadata(spec, data, data_bytes), ensure_ascii=False, sort_keys=True, indent=2) + "\n",
                encoding="utf-8",
            )
        print(f"{DATASET_ID}: {data['coverage']['aids']} aiuti, {len(data_bytes)} byte, scritto: {args.write}")
        return 0
    except SnapshotError as error:
        print(f"{DATASET_ID}: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
