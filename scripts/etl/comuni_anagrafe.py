#!/usr/bin/env python3
"""Elezioni, anagrafe e stato civile: la spesa di ogni Comune nel Programma 01.07 (OpenBDAP)."""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import statistics
import sys
import unicodedata
import urllib.request
import zipfile
from pathlib import Path
from typing import Any, Iterable, Sequence, TextIO

from comuni_riscossione import REGION_NAMES

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/comuni-anagrafe.source.json"
DEFAULT_OUTPUT = ROOT / "src/data/generated/comuni-anagrafe.json"

SUBJECT_HEADER = (
    "Esercizio Finanziario", "Codice Tipologia Soggetto", "Descrizione Tipologia Soggetto", "Codice BDAP",
    "Denominazione Soggetto", "CF Soggetto", "Data Cessazione Soggetto", "Codice Zona Geografica",
    "Descrizione Zona Geografica", "Codice Regione", "Descrizione Regione", "Codice Provincia", "Descrizione Provincia",
    "Codice Comune", "Descrizione Comune", "Codice Missione Arconet", "Desc Missione Arconet", "Codice Programma Arconet",
    "Desc Programma Arconet",
)
SPESE_HEADER = SUBJECT_HEADER + (
    "Codice Titolo Spese Arconet", "Desc Titolo Spese Arconet", "Res. Pass. Iniziali", "Pag. in CR", "Riacc. Res.",
    "Res. Pas. In CR", "Pre.  Def. in CC", "Pag. in CC", "Impegni", "Econ. in CC", "Res. Pas. In CC", "Pre.  Def. Di Cassa",
    "Tot. Pag.", "FPV", "Res. Pas. da riportare tot.",
)
MACRO_HEADER = SUBJECT_HEADER + (
    "Codice Titolo", "Descrizione Titolo", "Codice Secondo Livello", "Descrizione Secondo Livello",
    "Codice Macroaggregato Spesa", "Descrizione Macroaggregato Spesa", "Impegni",
)
SPESE_MEMBER = "Rendiconto SDB Spese.csv"
MACRO_MEMBER = "Rendiconto SDB Allegato e Spese Correnti per Macroaggregato - Impegni.csv"
CELL_COLUMNS = {
    "previsioni": "Pre.  Def. in CC", "impegni": "Impegni", "fpv": "FPV", "pagamenti": "Pag. in CC", "residui": "Pag. in CR",
}
MACRO_FIELDS = {"01": "personale", "02": "imposte", "03": "beniServizi", "04": "trasferimenti", "09": "rimborsi"}
MACRO_COLUMNS = (*MACRO_FIELDS.values(), "altreCorrenti")
TITLE_COLUMNS = (("Correnti", "01"), ("Capitale", "02"))
MONEY_COLUMNS = (
    "correnti", *MACRO_COLUMNS, "previsioniCorrenti", "fpvCorrenti", "pagamentiCorrenti", "residuiCorrenti",
    "capitale", "previsioniCapitale", "fpvCapitale", "pagamentiCapitale", "residuiCapitale", "altriTitoli",
)
BANDS = (
    (0, "Meno di 1.000 abitanti"), (1_000, "1.000–4.999 abitanti"), (5_000, "5.000–19.999 abitanti"),
    (20_000, "20.000–49.999 abitanti"), (50_000, "50.000–99.999 abitanti"), (100_000, "100.000–249.999 abitanti"),
    (250_000, "250.000–499.999 abitanti"), (500_000, "500.000 abitanti o più"),
)
MINIMUM_PEERS = 5
RECONCILE_CENTS = 100
ASSOCIATED_INDICATOR = "DUMMY_AMMANAG_GP_ASSOC"


class AnagrafeError(ValueError):
    pass


def cents(text: str) -> int | None:
    return round(float(text) * 100) if text.strip() else None


def rows_of(stream: TextIO, header: tuple[str, ...], year: int) -> Iterable[dict[str, str]]:
    rows = csv.reader(stream, delimiter=";")
    found = tuple(cell.strip() for cell in next(rows, []))[: len(header)]
    if found != header:
        raise AnagrafeError(f"{year}: intestazione del file diversa da quella attesa")
    for row in rows:
        if not row or row[1] != "ELCOMU":
            continue
        if row[0] != str(year):
            raise AnagrafeError(f"{year}: riga dell'esercizio {row[0]}")
        yield dict(zip(header, row))


def is_programme(row: dict[str, str]) -> bool:
    return row["Codice Missione Arconet"] == "01" and row["Codice Programma Arconet"] == "07"


def read_spese(stream: TextIO, year: int) -> tuple[dict[str, dict[str, str]], dict[str, dict[str, dict[str, int | None]]]]:
    subjects: dict[str, dict[str, str]] = {}
    programme: dict[str, dict[str, dict[str, int | None]]] = {}
    for row in rows_of(stream, SPESE_HEADER, year):
        code = row["Codice BDAP"]
        if code not in subjects:
            istat = row["Codice Provincia"].zfill(3) + row["Codice Comune"].zfill(3)
            subjects[code] = {"cf": row["CF Soggetto"].strip(), "istat": istat, "name": row["Denominazione Soggetto"].strip()}
        if not is_programme(row):
            continue
        title = row["Codice Titolo Spese Arconet"]
        titles = programme.setdefault(code, {})
        if title in titles:
            raise AnagrafeError(f"{year}: titolo {title} ripetuto per {subjects[code]['name']}")
        titles[title] = {field: cents(row[column]) for field, column in CELL_COLUMNS.items()}
    return subjects, programme


def read_macro(stream: TextIO, year: int) -> dict[str, dict[str, int]]:
    macro: dict[str, dict[str, int]] = {}
    seen: set[tuple[str, str]] = set()
    for row in rows_of(stream, MACRO_HEADER, year):
        if not is_programme(row) or not row["Codice Titolo"].startswith("1"):
            continue
        code, level = row["Codice BDAP"], row["Codice Secondo Livello"]
        if (code, level) in seen:
            raise AnagrafeError(f"{year}: macroaggregato {level} ripetuto per {row['Denominazione Soggetto']}")
        seen.add((code, level))
        key = row["Codice Macroaggregato Spesa"].zfill(2)
        amounts = macro.setdefault(code, {})
        amounts[key] = amounts.get(key, 0) + (cents(row["Impegni"]) or 0)
    return macro


def read_population(stream: TextIO, year: int) -> dict[str, int]:
    rows = csv.reader(stream, delimiter=";")
    title = "".join(next(rows, []))
    header = next(rows, [])
    if f"1° gennaio {year}" not in title or header[:3] != ["Codice comune", "Comune", "Età"] or header[-1:] != ["Totale"]:
        raise AnagrafeError(f"popolazione {year}: file diverso da quello atteso")
    totals: dict[str, int] = {}
    ages: dict[str, int] = {}
    for row in rows:
        if not row:
            continue
        code, age, value = row[0], row[2], int(row[-1])
        if age != "999":
            ages[code] = ages.get(code, 0) + value
        elif code in totals:
            raise AnagrafeError(f"popolazione {year}: totale ripetuto per {row[1]}")
        else:
            totals[code] = value
    if not totals or totals != ages:
        raise AnagrafeError(f"popolazione {year}: le età non tornano con i totali")
    return totals


def plain_name(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", value.lower().removeprefix("comune di "))
    return "".join(character for character in decomposed if character.isalnum() and not unicodedata.combining(character))


def match(subjects: dict[str, dict[str, str]], geography: Sequence[Sequence[Any]],
          aliases: dict[str, str]) -> tuple[dict[str, str], list[str]]:
    by_tax = {row[1]: row[0] for row in geography if row[1]}
    names = {row[0]: plain_name(row[3]) for row in geography}
    known = set(names.values())
    matched: dict[str, str] = {}
    fallback: dict[str, list[str]] = {}
    unmatched: list[str] = []
    for code, subject in subjects.items():
        name = plain_name(subject["name"])
        candidate = subject["istat"] if subject["istat"] in names else aliases.get(subject["istat"])
        istat = by_tax.get(subject["cf"])
        if istat is not None and names[istat] != name:
            if names.get(candidate) == name:
                istat = candidate
            elif name in known:
                istat = None
        if istat is None:
            if candidate in names:
                fallback.setdefault(candidate, []).append(code)
            else:
                unmatched.append(code)
            continue
        if istat in matched:
            raise AnagrafeError(f"due enti per il Comune {istat}: {subjects[matched[istat]]['name']} e {subject['name']}")
        matched[istat] = code
    for istat, codes in fallback.items():
        if istat not in matched and len(codes) == 1 and plain_name(subjects[codes[0]]["name"]) == names[istat]:
            matched[istat] = codes[0]
        else:
            unmatched.extend(codes)
    return matched, unmatched


def total_of(cells: Iterable[int | None]) -> int | None:
    present = [value for value in cells if value is not None]
    return sum(present) if present else None


def year_record(reported: bool, titles: dict[str, dict[str, int | None]] | None,
                macro: dict[str, int] | None) -> dict[str, Any]:
    record: dict[str, Any] = dict.fromkeys(MONEY_COLUMNS)
    titles = titles or {}
    for suffix, title in TITLE_COLUMNS:
        cell = titles.get(title)
        record[suffix.lower()] = cell and cell["impegni"]
        for field, source in (("previsioni", "previsioni"), ("fpv", "fpv"), ("pagamenti", "pagamenti"), ("residui", "residui")):
            record[field + suffix] = cell and cell[source]
    record["altriTitoli"] = total_of(cell["impegni"] for title, cell in titles.items() if title not in ("01", "02"))
    current = record["correnti"]
    if not reported:
        record["stato"] = "Rendiconto mancante"
    elif current is None:
        record["stato"] = "Voce assente"
    elif abs(sum((macro or {}).values()) - current) > RECONCILE_CENTS:
        record["stato"] = "Ripartizione incoerente"
    else:
        record["stato"] = "Presente"
        record.update(dict.fromkeys(MACRO_COLUMNS, 0))
        for code, amount in (macro or {}).items():
            record[MACRO_FIELDS.get(code, "altreCorrenti")] += amount
    return record


def comparability(latest: dict[str, Any], base: dict[str, Any], latest_year: int, base_year: int) -> str:
    if latest["stato"] != "Presente":
        return latest["stato"]
    if latest["personale"] <= 0:
        return f"Senza stipendi {latest_year}"
    if base["stato"] == "Rendiconto mancante":
        return f"Rendiconto {base_year} mancante"
    if base["stato"] == "Ripartizione incoerente":
        return f"Ripartizione {base_year} incoerente"
    if base["stato"] != "Presente" or base["personale"] <= 0:
        return f"Senza stipendi {base_year}"
    return "Confrontabile"


def band_of(population: int) -> str:
    return [label for start, label in BANDS if population >= start][-1]


def euros(value: int | None) -> int | float | None:
    if value is None:
        return None
    return value // 100 if value % 100 == 0 else value / 100


def median_row(year: int, band: str, values: list[float]) -> list[Any]:
    median = round(statistics.median(values), 2) if len(values) >= MINIMUM_PEERS else None
    return [year, band, len(values), median]


def read_associated(indicators: TextIO, entities: Iterable[Sequence[Any]]) -> dict[str, bool]:
    iterator = iter(entities)
    header = [str(cell) for cell in next(iterator)]
    user, kind, istat = (header.index(name) for name in ("USERNAME", "TIPOLOGIA_ENTE", "COMUNE_ISTAT_COD"))
    comuni = {row[user]: str(row[istat]).zfill(6) for row in iterator if row[kind] == "COMUNE"}
    flags: dict[str, bool] = {}
    for row in csv.DictReader(indicators, delimiter=";"):
        value = (row["Valore"] or "").strip()
        if row["Indicatore/Determinante"] == ASSOCIATED_INDICATOR and row["USERNAME"] in comuni and value:
            flags[comuni[row["USERNAME"]]] = value.startswith("1")
    return flags


def compose(spec: dict[str, Any], geography: Sequence[Sequence[Any]], aliases: dict[str, str],
            data_by_year: dict[int, tuple[dict, dict, dict]], populations: dict[int, dict[str, int]],
            associated: dict[str, bool],
            sources: list[dict[str, Any]]) -> dict[str, Any]:
    years = sorted(data_by_year)
    latest, base = spec["latestYear"], spec["baseYear"]
    if latest not in years or base not in years:
        raise AnagrafeError("mancano l'ultimo anno o l'anno di riferimento")
    records: dict[int, dict[str, dict[str, Any]]] = {}
    outside: list[list[Any]] = []
    tax_codes: dict[str, str] = {}
    for year in years:
        subjects, programme, macro = data_by_year[year]
        matched, unmatched = match(subjects, geography, aliases)
        tax_codes.update({istat: subjects[code]["cf"] for istat, code in matched.items() if subjects[code]["cf"]})
        records[year] = {}
        for row in geography:
            code = matched.get(row[0])
            records[year][row[0]] = year_record(code is not None, programme.get(code), macro.get(code))
        for code in sorted(unmatched, key=lambda item: subjects[item]["name"]):
            if code in programme:
                record = year_record(True, programme[code], macro.get(code))
                outside.append([year, subjects[code]["name"], subjects[code]["istat"], euros(record["correnti"])])

    comuni, spending, per_resident = [], [], {}
    for row in sorted(geography, key=lambda item: item[0]):
        istat, region, name = row[0], row[2], row[3]
        population = populations[latest].get(istat)
        if not population:
            raise AnagrafeError(f"popolazione {latest} mancante per {name}")
        outcome = comparability(records[latest][istat], records[base][istat], latest, base)
        band = band_of(population)
        comuni.append([istat, tax_codes.get(istat), name, REGION_NAMES[region], population, band, associated.get(istat), outcome])
        for year in years:
            record = records[year][istat]
            residents = populations[year].get(istat)
            if not residents and record["stato"] != "Rendiconto mancante":
                raise AnagrafeError(f"popolazione {year} mancante per {name}")
            spending.append([istat, year, residents, record["stato"], *(euros(record[column]) for column in MONEY_COLUMNS)])
            if outcome == "Confrontabile" and record["stato"] == "Presente" and record["personale"] > 0:
                per_resident.setdefault((year, band), []).append(record["personale"] / 100 / residents)

    totals = []
    for year in years:
        values = list(records[year].values())
        totals.append([
            year, sum(r["stato"] != "Rendiconto mancante" for r in values), sum(r["correnti"] is not None for r in values),
            sum(r["stato"] == "Presente" and r["correnti"] > 0 and r["personale"] <= 0 for r in values),
            *(euros(total_of(record[column] for record in values) or 0) for column in ("correnti", "personale", "beniServizi", "capitale")),
        ])

    data = {
        "schemaVersion": 1,
        "datasetId": "comuni-anagrafe",
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "unit": "euro",
        "programme": "Missione 01, Programma 07: elezioni e consultazioni popolari, anagrafe e stato civile",
        "note": ("Impegni di competenza dei rendiconti comunali. Il programma comprende anche le elezioni e non misura "
                 "la produttività degli uffici."),
        "latestYear": latest,
        "baseYear": base,
        "years": years,
        "voteYears": spec["voteYears"],
        "voteSource": spec["voteSource"],
        "comuni": {
            "columns": ["codiceIstat", "codiceFiscale", "comune", "regione", "abitanti", "fascia", "gestioneAssociata", "esito"],
            "rows": comuni,
        },
        "spese": {"columns": ["codiceIstat", "anno", "abitanti", "stato", *MONEY_COLUMNS], "rows": spending},
        "mediane": {
            "columns": ["anno", "fascia", "comuni", "stipendiPerAbitante"],
            "rows": [median_row(year, band, per_resident.get((year, band), [])) for year in years for _, band in BANDS],
        },
        "totali": {
            "columns": ["anno", "conRendiconto", "conVoce", "senzaStipendi", "correnti", "personale", "beniServizi", "capitale"],
            "rows": totals,
        },
        "fuoriElenco": {"columns": ["anno", "ente", "codiceIstat", "correnti"], "rows": outside},
        "sources": sources,
    }
    reconcile(data)
    return data


def reconcile(data: dict[str, Any]) -> None:
    columns = data["spese"]["columns"]
    year_at, current_at = columns.index("anno"), columns.index("correnti")
    for total in data["totali"]["rows"]:
        year, expected = total[0], total[4]
        found = sum(row[current_at] or 0 for row in data["spese"]["rows"] if row[year_at] == year)
        if abs(found - expected) > 0.5:
            raise AnagrafeError(f"{year}: le righe non tornano con il totale")
    comparable = sum(row[-1] == "Confrontabile" for row in data["comuni"]["rows"])
    for year in (data["latestYear"], data["baseYear"]):
        found = sum(row[2] for row in data["mediane"]["rows"] if row[0] == year)
        if found != comparable:
            raise AnagrafeError(f"{year}: {found} Comuni nelle mediane, {comparable} confrontabili")


def file_sha(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def locked(entry: dict[str, Any], label: str) -> Path:
    path = ROOT / entry["path"]
    if not path.exists():
        raise AnagrafeError(f"{label}: manca {entry['path']} (usa --fetch)")
    if file_sha(path) != entry["sha256"]:
        raise AnagrafeError(f"{label}: il file non corrisponde al source lock")
    return path


def downloads(spec: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    return [*((f"rendiconto {year}", entry) for year, entry in spec["rendiconti"].items()),
            *((f"popolazione {year}", entry) for year, entry in spec["population"].items()),
            *((f"OpenCivitas {name}", spec["opencivitas"][name]) for name in ("indicators", "entities"))]


def fetch(spec: dict[str, Any]) -> None:
    for label, entry in downloads(spec):
        target = ROOT / entry["path"]
        if target.exists() and file_sha(target) == entry["sha256"]:
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(entry["url"], headers={"User-Agent": "DVNS-ETL/1.0"})
        partial = target.with_name(target.name + ".part")
        with urllib.request.urlopen(request, timeout=120) as response, partial.open("wb") as out:  # noqa: S310
            while chunk := response.read(1 << 20):
                out.write(chunk)
        partial.replace(target)
        locked(entry, label)


def member(archive: zipfile.ZipFile, suffix: str) -> str:
    names = [name for name in archive.namelist() if name.endswith(suffix)]
    if len(names) != 1:
        raise AnagrafeError(f"atteso un solo file '{suffix}', trovati {len(names)}")
    return names[0]


def read_year(entry: dict[str, Any], year: int) -> tuple[dict, dict, dict]:
    with zipfile.ZipFile(locked(entry, str(year))) as archive:
        with archive.open(member(archive, SPESE_MEMBER)) as raw:
            subjects, programme = read_spese(io.TextIOWrapper(raw, encoding="latin-1", newline=""), year)
        with archive.open(member(archive, MACRO_MEMBER)) as raw:
            macro = read_macro(io.TextIOWrapper(raw, encoding="latin-1", newline=""), year)
    return subjects, programme, macro


def read_residents(entry: dict[str, Any], year: int) -> dict[str, int]:
    with zipfile.ZipFile(locked(entry, f"popolazione {year}")) as archive:
        with archive.open(member(archive, "_it_Comuni.csv")) as raw:
            return read_population(io.TextIOWrapper(raw, encoding="utf-8", newline=""), year + 1)


def associated_flags(spec: dict[str, Any]) -> dict[str, bool]:
    import openpyxl

    book = openpyxl.load_workbook(locked(spec["opencivitas"]["entities"], "OpenCivitas enti"), read_only=True)
    indicators = locked(spec["opencivitas"]["indicators"], "OpenCivitas indicatori")
    with indicators.open(encoding="latin-1", newline="") as stream:
        sheet = book.worksheets[0]
        sheet.reset_dimensions()
        flags = read_associated(stream, sheet.iter_rows(values_only=True))
    if not flags:
        raise AnagrafeError("nessun Comune nella rilevazione OpenCivitas sulla gestione associata")
    return flags


def source_list(spec: dict[str, Any]) -> list[dict[str, Any]]:
    owner = "MEF, Ragioneria generale dello Stato (OpenBDAP)"
    return [
        *({"id": f"rendiconto-{year}", "label": f"Rendiconti dei Comuni {year}, spese", "owner": owner,
           "url": entry["url"], "sha256": entry["sha256"]} for year, entry in spec["rendiconti"].items()),
        *({"id": f"popolazione-{year}", "label": f"Popolazione residente al 1° gennaio {int(year) + 1}", "owner": "ISTAT",
           "url": entry["url"], "sha256": entry["sha256"]} for year, entry in spec["population"].items()),
        {"id": "comuni", "label": "Elenco dei Comuni", "owner": "ISTAT",
         "url": spec["geography"]["url"], "sha256": spec["geography"]["sha256"]},
        {"id": "gestione-associata", "label": "Fabbisogni standard 2023, funzione amministrazione", "owner": "OpenCivitas",
         "url": spec["opencivitas"]["indicators"]["url"], "sha256": spec["opencivitas"]["indicators"]["sha256"]},
    ]


def build(spec: dict[str, Any]) -> dict[str, Any]:
    geography_file = json.loads(locked(spec["geography"], "ISTAT").read_text(encoding="utf-8"))
    geography = next(item["rows"] for item in geography_file["years"] if item["year"] == spec["latestYear"])
    crosswalk = json.loads(locked(spec["recoding"], "codici sardi").read_text(encoding="utf-8"))["rows"]
    aliases = {**{row[0]: row[1] for row in crosswalk}, **{row[1]: row[0] for row in crosswalk}}
    data_by_year = {int(year): read_year(entry, int(year)) for year, entry in spec["rendiconti"].items()}
    populations = {int(year): read_residents(entry, int(year)) for year, entry in spec["population"].items()}
    data = compose(spec, geography, aliases, data_by_year, populations, associated_flags(spec), source_list(spec))
    found = {str(row[0]): row[1] for row in data["totali"]["rows"]}
    if len(data["comuni"]["rows"]) != spec["expectedComuni"] or found != spec["expectedReported"]:
        raise AnagrafeError(f"copertura inattesa: {len(data['comuni']['rows'])} Comuni, rendiconti {found}")
    return data


def validate_committed(spec: dict[str, Any], payload: bytes) -> dict[str, Any]:
    data = json.loads(payload)
    reconcile(data)
    locked_shas = [entry["sha256"] for entry in (*spec["rendiconti"].values(), *spec["population"].values())] + [
        spec["geography"]["sha256"], spec["opencivitas"]["indicators"]["sha256"]]
    if [source["sha256"] for source in data["sources"]] != locked_shas:
        raise AnagrafeError("le fonti dello snapshot non sono quelle del source lock")
    for field in ("version", "observedAt", "latestYear", "baseYear", "voteYears", "voteSource"):
        if data[field] != spec[field]:
            raise AnagrafeError(f"{field} diverso dal source lock")
    found = {str(row[0]): row[1] for row in data["totali"]["rows"]}
    if len(data["comuni"]["rows"]) != spec["expectedComuni"] or found != spec["expectedReported"]:
        raise AnagrafeError("copertura diversa dal source lock")
    if serialize(data) != payload:
        raise AnagrafeError("lo snapshot non è nella forma canonica")
    return data


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--fetch", action="store_true", help="scarica le fonti in .cache e le verifica")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--check", action="store_true", help="rigenera e confronta con lo snapshot versionato")
    parser.add_argument("--validate-committed", action="store_true", help="controlla lo snapshot versionato senza le fonti")
    args = parser.parse_args()
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    try:
        if args.validate_committed:
            data = validate_committed(spec, DEFAULT_OUTPUT.read_bytes())
            print(f"comuni-anagrafe: {len(data['comuni']['rows'])} Comuni, snapshot coerente con il source lock")
            return 0
        if args.fetch:
            fetch(spec)
        payload = serialize(data := build(spec))
        if args.check and DEFAULT_OUTPUT.read_bytes() != payload:
            raise AnagrafeError("lo snapshot versionato non corrisponde alle fonti")
    except AnagrafeError as error:
        print(f"comuni-anagrafe: {error}", file=sys.stderr)
        return 1
    if args.write:
        DEFAULT_OUTPUT.write_bytes(payload)
    comparable = sum(row[-1] == "Confrontabile" for row in data["comuni"]["rows"])
    print(f"comuni-anagrafe: {len(data['comuni']['rows'])} Comuni, {comparable} confrontabili, {data['years']}; "
          f"payload {len(payload)} byte, sha256 {hashlib.sha256(payload).hexdigest()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
