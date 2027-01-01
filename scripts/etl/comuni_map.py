#!/usr/bin/env python3
"""National map of the Comuni: one file of values per metric, one detail file per province.

Every number comes from a snapshot already published by the site; nothing is
estimated. A Comune without a value stays null: zero, missing and out of the
source's scope are three different states, and the last one is declared by the
metric (`scope`). Provinces, Regions and Italy are computed here from the same
Comuni, as sums or as ratios of sums, never as averages of percentages, and
each carries how many Comuni have the figure.

The DVNS Index and the financial-distress list live in the database: their
payloads are passed as files and tied to the committed receipts by version and
row count.
"""

from __future__ import annotations

import argparse
import glob
import gzip
import hashlib
import json
import re
import statistics
import unicodedata
from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path
from typing import Any

from istat_residents import OTHER_TAX_CODES

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
ROWS = GEN / "integrated/rows"
OUT = ROOT / "public/mappe/comuni"
MANIFEST = GEN / "comuni-map.json"
OC_FUNCTIONS = ("rifiuti", "istruzione", "polizia", "viabilita", "sociale-asili", "amministrazione")
# Titles the MEF census uses for ownership and other real rights (same list as src/lib/municipality-real-estate.ts).
OWNED = {"Proprietà", "Proprietà per l'area", "Nuda proprietà", "Proprietà superficiaria", "Usufrutto"}


class MapError(ValueError):
    """A source no longer satisfies the contract this map relies on."""


def need(condition: Any, message: str) -> None:
    if not condition:
        raise MapError(message)


def load(name: str) -> Any:
    path = GEN / name
    with (gzip.open(path, "rt", encoding="utf-8") if name.endswith(".gz") else open(path, encoding="utf-8")) as handle:
        return json.load(handle)


def rows(dataset: str):
    files = sorted(glob.glob(str(ROWS / f"{dataset}.part-*")))
    need(files, f"righe assenti: {dataset}")
    for name in files:
        with gzip.open(name, "rt", encoding="utf-8") as handle:
            for line in handle:
                yield json.loads(line)["cells"]


def plain(name: str) -> str:
    text = unicodedata.normalize("NFKD", name.split("/")[0]).encode("ascii", "ignore").decode().upper()
    text = re.sub(r"^COMUNE DI\s+", "", text.strip())
    return re.sub(r"[^A-Z0-9]", "", text)


def tidy(value: float | None, digits: int = 2) -> float | int | None:
    if value is None:
        return None
    result = round(float(value), digits)
    return int(result) if result == int(result) else result


# Comuni that changed Region: Sappada in 2017, Montecopiolo and Sassofeltrio in 2021.
MOVED_REGION = {"SAPPADA": "06", "MONTECOPIOLO": "08", "SASSOFELTRIO": "08"}
# Comuni absorbed by a merger that still appear among the payers: their amounts belong to the new Comune.
MERGED = {
    "UGGIATETREVANO": ("03", "Uggiate con Ronago"), "RONAGO": ("03", "Uggiate con Ronago"),
    "ALANODIPIAVE": ("05", "Setteville"), "QUEROVAS": ("05", "Setteville"),
    "GAMBUGLIANO": ("05", "Sovizzo"), "SOVIZZO": ("05", "Sovizzo"),
    "CARCERI": ("05", "Santa Caterina d'Este"), "VIGHIZZOLODESTE": ("05", "Santa Caterina d'Este"),
    "ALBAREDOARNABOLDI": ("03", "Campospinoso Albaredo"), "LIRIO": ("03", "Montalto Pavese"),
    "CASTEGNERO": ("05", "Castegnero Nanto"), "NANTO": ("05", "Castegnero Nanto"),
}

# Former Comuni still named by the PNRR locations, by their old ISTAT code. Those in MERGED are found by name.
FORMER = {
    "001138": "Val di Chy", "003071": "Gattico-Veruno", "012009": "Bardello con Malgesso e Bregano",
    "012018": "Bardello con Malgesso e Bregano", "018070": "Corteolona e Genzone", "019008": "Cremona", "022027": "Novella",
    "022030": "Novella", "022055": "Cembra Lisignago", "022063": "Novella", "022088": "Borgo d'Anaunia", "022101": "Madruzzo",
    "022105": "Cembra Lisignago", "022152": "Novella", "022219": "Altopiano della Vigolana", "024011": "Barbarano Mossano",
    "024033": "Lusiana Conco", "024045": "Val Liona", "024069": "Barbarano Mossano", "025061": "Borgo Valbelluna",
    "030038": "Fiumicello Villa Vicentina", "033029": "Alta Val Tidone", "033031": "Alta Val Tidone", "034037": "Sorbolo Mezzani",
    "041032": "Pesaro", "041040": "Terre Roveresche", "046016": "Sillano Giuncugnano", "047019": "San Marcello Piteglio",
    "048003": "Barberino Tavarnelle", "048045": "Barberino Tavarnelle", "075001": "Presicce-Acquarica", "075062": "Presicce-Acquarica",
    "090044": "Nughedu San Nicolò", "096070": "Valdilana", "099007": "Montescudo-Monte Colombo",
}
# Names of the Conto Annuale that differ from the ISTAT ones.
STAFF_NAMES = {
    "Roma": "ROMA CAPITALE", "Cassano all'Ionio": "CASSANO ALLO IONIO", "Duino Aurisina-Devin Nabrežina": "DUINO-AURISINA",
    "San Dorligo della Valle-Dolina": "SAN DORLIGO DELLA VALLE", "Vallecrosia al mare": "VALLECROSIA",
    "Doberdò del Lago-Doberdob": "DOBERDO' DEL LAGO", "San Floriano del Collio-Števerjan": "SAN FLORIANO DEL COLLIO",
    "Savogna d'Isonzo-Sovodnje ob Soči": "SAVOGNA D'ISONZO", "Sgonico-Zgonik": "SGONICO", "Monrupino-Repentabor": "MONRUPINO",
    "Chienes/Kiens": "CHIENES - GEMEINDE KIENS", "Nova Ponente/Deutschnofen": "NOVA PONENTE - GEMEINDE DEUTSCHNOFEN",
    "Montà d'Alba": "MONTA'", "Camino Monferrato": "CAMINO",
}


class Geography:
    """The Comuni of the boundary release, in a fixed order shared with the geometry file."""

    def __init__(self) -> None:
        data = load("istat-municipality-geography.json")
        columns = data["columns"]
        years = {item["year"]: [dict(zip(columns, row)) for row in item["rows"]] for item in data["years"]}
        base = sorted(years[2026], key=lambda row: row["istatCode"])
        self.rows = base
        self.codes = [row["istatCode"] for row in base]
        self.at = {code: index for index, code in enumerate(self.codes)}
        # SITUAS has no tax code for four Comuni and an outdated one for others: SIOPE names complete the table below.
        self.by_tax = {row["taxCode"]: index for index, row in enumerate(base) if row["taxCode"]}
        self.size = len(base)
        cross = load("istat-sardegna-codici-2026.json")
        self.alias = {row[1]: row[0] for row in cross["rows"]}
        by_name: dict[tuple[str, str], list[int]] = defaultdict(list)
        for index, row in enumerate(base):
            by_name[(row["regionCode"], plain(row["name"]))].append(index)
        self.by_name = by_name
        # Former codes of the same Comune (moved to another province), resolved through the tax code.
        for year in (2022, 2023, 2024, 2025):
            for row in years[year]:
                if row["istatCode"] not in self.at and row["taxCode"] in self.by_tax:
                    self.alias.setdefault(row["istatCode"], self.codes[self.by_tax[row["taxCode"]]])
        self.population = {
            2022: self._column(years[2022], "residentPopulation"),
            2023: self._column(years[2023], "residentPopulation"),
            2024: self._column(years[2024], "residentPopulation"),
        }
        self.latest_year = max(row["populationYear"] for row in base)
        self.population[self.latest_year] = [row["residentPopulation"] for row in base]
        for row in years[2024]:
            merger = MERGED.get(plain(row["name"]))
            found = self.by_name.get((merger[0], plain(merger[1])), []) if merger and self.index(row["istatCode"]) is None else []
            if len(found) == 1:
                self.population[2024][found[0]] = (self.population[2024][found[0]] or 0) + row["residentPopulation"]
        need(all(row["populationYear"] == self.latest_year for row in base), "popolazione più recente incompleta")
        for year in (2024, self.latest_year):
            need(sum(self.population[year]) == sum(row["residentPopulation"] for row in years[year]), f"residenti {year} non riconciliati")
        self.tax_codes: list[set[str]] = [{row["taxCode"]} if row["taxCode"] else set() for row in base]
        for other, tax in OTHER_TAX_CODES.items():
            if tax in self.by_tax:
                self.by_tax[other] = self.by_tax[tax]
                self.tax_codes[self.by_tax[tax]].add(other)
        self.merged_payers: list[str] = []
        self._siope_tax_codes()
        need(all(row["populationYear"] == year for year in (2022, 2023, 2024, 2025) for row in years[year]), "anno della popolazione divergente")

    def residents(self, year: int) -> list[Any]:
        return self.population[min(year, self.latest_year)]

    def _siope_tax_codes(self) -> None:
        """Tie every SIOPE payer to a Comune: tax code, else a unique name in its Region, else the merger that absorbed it."""
        missing = []
        for suffix in ("-2024", "-2025", ""):
            for tax, _, name, _, region, *_ in load(f"siope-municipal-detail{suffix}.json")["municipalities"]:
                if tax in self.by_tax:
                    continue
                code = REGION_BY_NAME.get(re.sub("[^A-Z]", "", (region or "").upper().split("/")[0]))
                key = plain(name)
                found = self.by_name.get((code, key), []) if key not in MERGED else [
                    index for index in self.by_name.get((MERGED[key][0], plain(MERGED[key][1])), [])]
                if len(found) != 1:
                    missing.append(f"{name} ({tax})")
                    continue
                self.by_tax[tax] = found[0]
                self.tax_codes[found[0]].add(tax)
                if key in MERGED:
                    self.merged_payers.append(plain(name))
        need(not missing, f"Comuni SIOPE senza territorio: {missing}")

    def _column(self, source: list[dict[str, Any]], key: str) -> list[Any]:
        out: list[Any] = [None] * self.size
        for row in source:
            index = self.index(row["istatCode"])
            if index is not None:
                out[index] = row[key]
        return out

    def index(self, code: str) -> int | None:
        code = self.alias.get(code, code) if code not in self.at else code
        return self.at.get(code)

    def index_named(self, code: str, region: str, name: str) -> int | None:
        found = self.index(code)
        if found is not None:
            return found
        region = MOVED_REGION.get(plain(name), region)
        matches = self.by_name.get((region, plain(name)), [])
        return matches[0] if len(matches) == 1 else None


REGION_BY_NAME = {
    "PIEMONTE": "01", "VALLEDAOSTA": "02", "LOMBARDIA": "03", "TRENTINOALTOADIGE": "04", "VENETO": "05",
    "FRIULIVENEZIAGIULIA": "06", "LIGURIA": "07", "EMILIAROMAGNA": "08", "TOSCANA": "09", "UMBRIA": "10", "MARCHE": "11",
    "LAZIO": "12", "ABRUZZO": "13", "MOLISE": "14", "CAMPANIA": "15", "PUGLIA": "16", "BASILICATA": "17", "CALABRIA": "18",
    "SICILIA": "19", "SARDEGNA": "20",
}


class Builder:
    def __init__(self, geo: Geography, units: dict[str, Any]) -> None:
        self.geo = geo
        self.provinces = units["provinces"]
        self.regions = units["regions"]
        self.province_of = units["provinceOf"]
        self.region_of = units["regionOf"]
        need(len(self.province_of) == geo.size and len(self.region_of) == geo.size, "unità territoriali divergenti")
        self.metrics: dict[str, dict[str, Any]] = {}
        self.coverage: dict[str, Any] = {}

    def groups(self, level: str) -> tuple[list[int], int]:
        return (self.province_of, len(self.provinces)) if level == "p" else (self.region_of, len(self.regions))

    def add(self, metric: str, year: int | str, value: list[Any], *, den: list[Any] | None = None, scale: float = 1,
            per: list[Any] | None = None, per_scale: float = 1, digits: int = 2, aggregate: str = "sum",
            exact: list[Any] | None = None) -> None:
        """`value` alone is an amount; with `den` it is value/den*scale. `per` adds the per-inhabitant series."""
        size = self.geo.size
        need(len(value) == size, f"{metric}: lunghezza")
        out: dict[str, Any] = {}

        def ratio(num: list[Any], under: list[Any], factor: float) -> dict[str, Any]:
            usable = [num[i] is not None and under[i] is not None and under[i] > 0 for i in range(size)]
            single = [tidy(num[i] / under[i] * factor, digits) if usable[i] else None for i in range(size)]
            packed = {"c": single}
            for level in ("p", "r"):
                member, count = self.groups(level)
                top, bottom, seen = [0.0] * count, [0.0] * count, [0] * count
                for i in range(size):
                    if usable[i]:
                        top[member[i]] += num[i]; bottom[member[i]] += under[i]; seen[member[i]] += 1
                packed[level] = [tidy(top[g] / bottom[g] * factor, digits) if bottom[g] > 0 else None for g in range(count)]
                packed[f"{level}n"] = seen
            total = sum(under[i] for i in range(size) if usable[i])
            packed["i"] = tidy(sum(num[i] for i in range(size) if usable[i]) / total * factor, digits) if total else None
            packed["n"] = sum(usable)
            return packed

        if aggregate == "none":
            out = {"c": [tidy(v, digits) for v in value], "n": sum(v is not None for v in value)}
        elif aggregate == "median":
            packed = {"c": [tidy(v, digits) for v in value]}
            for level in ("p", "r"):
                member, count = self.groups(level)
                bags: list[list[float]] = [[] for _ in range(count)]
                for i, v in enumerate(value):
                    if v is not None:
                        bags[member[i]].append(v)
                packed[level] = [tidy(statistics.median(bag), digits) if bag else None for bag in bags]
                packed[f"{level}n"] = [len(bag) for bag in bags]
            seen_values = [v for v in value if v is not None]
            packed["i"] = tidy(statistics.median(seen_values), digits)
            packed["n"] = len(seen_values)
            out = packed
        elif den is not None:
            out = ratio(value, den, scale)
            if exact is not None:
                out["c"] = [tidy(v, digits) for v in exact]
        else:
            packed = {"c": [tidy(v, 0) for v in value]}
            for level in ("p", "r"):
                member, count = self.groups(level)
                sums, seen = [0.0] * count, [0] * count
                for i, v in enumerate(value):
                    if v is not None:
                        sums[member[i]] += v; seen[member[i]] += 1
                packed[level] = [tidy(sums[g], 0) if seen[g] else None for g in range(count)]
                packed[f"{level}n"] = seen
            packed["i"] = tidy(sum(v for v in value if v is not None), 0)
            packed["n"] = sum(v is not None for v in value)
            out = packed
            if per is not None:
                out["per"] = ratio(value, per, per_scale)
        self.metrics.setdefault(metric, {"years": {}})["years"][str(year)] = out


def siope(b: Builder) -> None:
    geo = b.geo
    for year, suffix in ((2024, "-2024"), (2025, "-2025"), (2026, "")):
        pay = load(f"siope-municipal-detail{suffix}.json")
        rec = load(f"siope-municipal-receipts-detail-{year}.json")
        need(pay["year"] == year and rec["year"] == year, "anno SIOPE divergente")
        for kind, data in (("pay", pay), ("rec", rec)):
            total: list[Any] = [None] * geo.size
            titles: dict[str, list[Any]] = {code: [None] * geo.size for code in data["titleOrder"]}
            published = 0
            for row in data["municipalities"]:
                index = geo.by_tax[row[0]]
                if row[6] is None:
                    continue
                published += row[6]
                total[index] = (total[index] or 0) + row[6]
                for code, cents in zip(data["titleOrder"], row[7]):
                    titles[code][index] = (titles[code][index] or 0) + cents
            need(sum(v for v in total if v is not None) == published, "totale SIOPE non riconciliato")
            total = [None if v is None else v / 100 for v in total]
            titles = {code: [None if v is None else v / 100 for v in values] for code, values in titles.items()}
            b.coverage[f"siope-{kind}-{year}"] = {"totalEuro": round(published / 100), "comuni": sum(v is not None for v in total),
                                                 "observedAt": data["generatedAt"][:10]}
            def amount(metric: str, values: list[Any]) -> None:
                b.add(metric, year, values, per=geo.residents(year))
            if kind == "pay":
                amount("spesa", total)
                for metric, code in (("correnti", "1"), ("investimenti", "2"), ("prestiti", "4"), ("giro", "7")):
                    amount(metric, titles[code])
                b.add("quotaCorrenti", year, titles["1"], den=total, scale=100)
                b.add("quotaInvestimenti", year, titles["2"], den=total, scale=100)
                km2 = [row["surfaceSquareMetres"] / 1e6 for row in geo.rows]
                b.add("spesaKm2", year, total, den=km2, digits=0)
            else:
                amount("incassi", total)
                for metric, code in (("tributi", "1"), ("trasferimenti", "2"), ("extratributarie", "3"),
                                     ("incassiCapitale", "4"), ("prestitiNuovi", "6"), ("anticipazioni", "7")):
                    amount(metric, titles[code])
                current = [None if titles["1"][i] is None else titles["1"][i] + titles["2"][i] + titles["3"][i] for i in range(geo.size)]
                own = [None if titles["1"][i] is None else titles["1"][i] + titles["3"][i] for i in range(geo.size)]
                b.add("autonomia", year, own, den=current, scale=100)


def opencivitas(b: Builder) -> None:
    geo = b.geo
    names = [("", year) for year in (2015, 2016, 2017, 2018, 2019, 2021, 2022)] + [(name, year) for year in (2021, 2022) for name in OC_FUNCTIONS]
    for name, year in names:
        data = load(f"opencivitas-{year}{'-' + name if name else ''}.json")
        at = {column: position for position, column in enumerate(data["municipalityColumns"])}
        fields = {key: [None] * geo.size for key in ("hist", "std", "people", "stdPeople", "pc", "diff", "services")}
        unmatched = 0
        for row in data["municipalityRows"]:
            region = REGION_BY_NAME[re.sub("[^A-Z]", "", row[at["region"]].upper())]
            index = geo.index_named(row[at["istatCode"]], region, row[at["name"]])
            if index is None:
                unmatched += 1
                continue
            hist, per_capita = row[at["historicalSpendingCents"]], row[at["historicalPerCapitaCents"]]
            fields["hist"][index] = hist / 100
            fields["std"][index] = row[at["standardSpendingCents"]] / 100
            # The source publishes euro per inhabitant, not its population: the ratio recovers it for the aggregates.
            fields["people"][index] = hist / per_capita if per_capita and per_capita > 0 and hist > 0 else None
            fields["pc"][index] = per_capita / 100
            fields["diff"][index] = row[at["differenceBasisPoints"]] / 100
            services = row[at["serviceDifferenceBasisPoints"]]
            fields["services"][index] = services / 100 if services is not None else None
        need(unmatched < 200, f"OpenCivitas {year} {name}: {unmatched} Comuni non riconosciuti")
        b.coverage[f"opencivitas-{year}{'-' + name if name else ''}"] = {"unmatched": unmatched}
        metric = {"": "ocTotale", "rifiuti": "ocRifiuti", "istruzione": "ocIstruzione", "polizia": "ocPolizia",
                  "viabilita": "ocViabilita", "sociale-asili": "ocSociale", "amministrazione": "ocAmministrazione"}[name]
        b.add(metric, year, fields["hist"], den=fields["people"], exact=fields["pc"])
        if not name:
            difference = [None if fields["std"][i] is None or fields["std"][i] <= 0 else fields["hist"][i] - fields["std"][i] for i in range(geo.size)]
            b.add("ocScostamento", year, difference, den=fields["std"], scale=100, exact=fields["diff"])
            b.add("ocServizi", year, fields["services"], aggregate="median")


def income(b: Builder) -> list[dict[str, Any] | None]:
    geo = b.geo
    data = load("mef-irpef-2024.data.json")
    order = data["measureOrder"]
    size = geo.size
    column = {key: [None] * size for key in ("tax", "freq", "amount", "low", "high", "bandTotal", "employment", "pension", "net", "netFreq")}
    detail: list[dict[str, Any] | None] = [None] * size
    unmatched = 0
    for row in data["municipalities"]:
        index = geo.index_named(row[0], row[5], row[2])
        if index is None:
            unmatched += 1
            continue
        pairs = {key: (row[7 + 2 * k], row[8 + 2 * k]) for k, key in enumerate(order)}
        column["tax"][index] = row[6]
        frequency, amount = pairs["comprehensiveIncome"]
        if frequency and amount is not None:
            column["freq"][index], column["amount"][index] = frequency, amount / 100
        bands = [pairs[key][0] for key in order[12:]]
        if all(value is not None for value in bands):
            column["low"][index] = sum(bands[:3])
            column["high"][index] = sum(bands[5:])
            column["bandTotal"][index] = sum(bands)
        netf, net = pairs["netTaxDeclared"]
        if netf and net is not None:
            column["netFreq"][index], column["net"][index] = netf, net / 100
        detail[index] = {"bande": bands, "dipendente": pairs["employmentIncome"][0], "pensione": pairs["pensionIncome"][0],
                         "autonomo": pairs["selfEmploymentIncome"][0]}
    b.coverage["irpef-2024"] = {"unmatched": unmatched}
    need(unmatched < 12, "IRPEF: Comuni non riconosciuti")
    b.add("reddito", 2024, column["amount"], den=column["freq"], digits=0)
    b.add("imposta", 2024, column["net"], den=column["netFreq"], digits=0)
    b.add("contribuenti", 2024, column["tax"], den=geo.population[2024], scale=100)
    b.add("redditiBassi", 2024, column["low"], den=column["bandTotal"], scale=100)
    b.add("redditiAlti", 2024, column["high"], den=column["bandTotal"], scale=100)
    return detail


def index_and_crisis(b: Builder, index_path: Path, crisis_path: Path) -> tuple[list[Any], list[Any], list[Any]]:
    geo = b.geo
    size = geo.size
    data = json.loads(index_path.read_text(encoding="utf-8"))
    receipt = load("dvns-index.receipt.json")
    need(data["version"] == receipt["version"] and len(data["rows"]) == size and data["summary"]["ranked"] == receipt["ranked"], "Indice DVNS non corrisponde alla ricevuta")
    at = {name: position for position, name in enumerate(data["columns"])}
    def column(name: str) -> list[Any]:
        out: list[Any] = [None] * size
        for row in data["rows"]:
            index = geo.index(row[at["istat"]])
            need(index is not None, f"Indice DVNS: {row[at['istat']]}")
            out[index] = row[at[name]]
        return out
    b.add("indice", 2026, column("score"), aggregate="median", digits=1)
    for metric, year, name in (("ritardo", 2024, "delay2024"), ("ritardo", 2025, "delay2025")):
        b.add(metric, year, column(name), aggregate="median", digits=1)
    for year, name in ((2022, "rd2022"), (2023, "rd2023")):
        b.add("differenziata", year, column(name), aggregate="median", digits=1)
    b.add("senzaGara", 2025, column("withoutTenderShare"), aggregate="median", digits=1)
    b.add("primoFornitore", 2025, column("topSupplierShare"), aggregate="median", digits=1)
    keep = ["score", "band", "rank", "peerRank", "peerRanked", "pResa", "pSovraspesa", "pInvestire", "pAppalti", "pPuntualita", "pRisultati", "status"]
    columns = [column(name) for name in keep]
    index_detail = [[c[i] for c in columns] for i in range(size)]

    crisis = json.loads(crisis_path.read_text(encoding="utf-8"))
    receipt = load("comuni-dissesto.receipt.json")
    need(crisis["version"] == receipt["version"] and len(crisis["signals"]["rows"]) == size, "Dissesto non corrisponde alla ricevuta")
    official = crisis["official"]
    states: list[Any] = [0] * size
    crisis_detail: list[Any] = [None] * size
    positions = {name: k for k, name in enumerate(official["columns"])}
    for row in official["rows"]:
        index = geo.index(row[0])
        need(index is not None, f"Dissesto: {row[0]}")
        kind = row[positions["procedure"]]
        states[index] = max(states[index], 2 if kind == "D" else 1)
        crisis_detail[index] = (crisis_detail[index] or []) + [[kind, row[positions["years"]], row[positions["stage"]]]]
    b.add("crisi", 2025, states, aggregate="none", digits=0)
    entry = b.metrics["crisi"]["years"]["2025"]
    for level in ("p", "r"):
        member, count = b.groups(level)
        tally = [0] * count
        for i, state in enumerate(states):
            tally[member[i]] += state > 0
        entry[level] = tally
        entry[f"{level}n"] = [sum(1 for m in member if m == g) for g in range(count)]
    entry["i"] = sum(state > 0 for state in states)
    return index_detail, crisis_detail, official["gaps"]


def procurement(b: Builder) -> list[Any]:
    geo = b.geo
    size = geo.size
    by_ipa: dict[str, int] = {}
    for year in ("", "-2025", "-2024"):
        for row in load(f"siope-municipal-detail{year}.json")["municipalities"]:
            index = geo.by_tax.get(row[0])
            if index is not None and row[1]:
                by_ipa.setdefault(row[1], index)
    procedures, awards, value = [None] * size, [None] * size, [None] * size
    detail: list[Any] = [None] * size
    for name in sorted(glob.glob(str(GEN / "anac-entity-procurement-page/entities/*.jsonl.gz"))):
        with gzip.open(name, "rt", encoding="utf-8") as handle:
            for line in handle:
                item = json.loads(line)
                index = by_ipa.get(item["codiceIpa"])
                if index is None:
                    continue
                summary = item["summary"]
                need(procedures[index] is None, f"ANAC ripetuto: {item['codiceIpa']}")
                procedures[index] = summary["procedureCount"]
                awards[index] = summary["awardCount"]
                value[index] = float(Decimal(summary["awardValue"]))
                detail[index] = [summary["awardeeCount"]]
    ipa_of = [None] * size
    for code, index in by_ipa.items():
        if ipa_of[index] is None:
            ipa_of[index] = code
    people = geo.residents(2025)
    b.add("gare", 2025, procedures, per=people, per_scale=1000)
    b.add("aggiudicato", 2025, value, per=people)
    b.add("aggiudicazioni", 2025, awards, per=people, per_scale=1000)
    return ipa_of


def pnrr(b: Builder) -> None:
    geo = b.geo
    size = geo.size
    code_index = load("pnrr-projects-index/code.json.gz")
    localized, implementer = [0] * size, [0] * size
    for index in range(size):
        implementer[index] = len({ref for tax in geo.tax_codes[index] for ref in code_index.get(tax, [])})
    amount = [Decimal(0)] * size
    outside, unknown, total = Decimal(0), Decimal(0), Decimal(0)
    known: dict[str, int | None] = {}

    def find(place: list[str | None]) -> int | None:
        """The source keeps the provinces Sardinia had before 2025 and Comuni that have since merged."""
        code = f"{place[2]}{place[4]}"
        if code not in known:
            name = FORMER.get(code) or place[5] or ""
            merged = MERGED.get(plain(name))
            known[code] = geo.index_named(code, *(merged or ((place[0] or "")[1:], name)))
        return known[code]

    for row in rows("pnrr-progetti"):
        money = Decimal(row["Finanziamento PNRR"].replace(",", ".") or "0")
        total += money
        for index in {find(place) for place in json.loads(row["Localizzazioni"] or "[]")} - {None}:
            localized[index] += 1
        for place in json.loads(row["Localizzazioni"] or "[]"):
            index = find(place)
            part = money * Decimal(place[6].replace(",", ".")) / 100
            if index is None:
                outside += part
                unknown += part if place[4] != "000" else 0
            else:
                amount[index] += part
    b.coverage["pnrr"] = {"totalEuro": round(total), "mappedEuro": round(sum(amount)), "outsideEuro": round(outside), "unknownEuro": round(unknown)}
    need(unknown < 20_000_000, "PNRR: localizzazioni comunali non riconosciute")
    people = geo.residents(2026)
    b.add("pnrrEuro", 2026, [float(value) for value in amount], per=people)
    b.add("pnrrProgetti", 2026, localized, per=people, per_scale=1000)
    b.add("pnrrAttuatore", 2026, implementer, per=people, per_scale=1000)


def schools(b: Builder) -> None:
    geo = b.geo
    values: list[Any] = [None] * geo.size
    data = load("mim-school-services-municipal.json")
    unmatched = 0
    for code, item in data["municipalities"].items():
        index = geo.index(code)
        if index is None:
            unmatched += 1
        else:
            values[index] = item["s"]
    b.coverage["scuole"] = {"unmatched": unmatched}
    # The Ministry's registry of State schools has no row for Comuni without one: the absence stays null, not zero.
    b.add("scuole", 2026, values, per=geo.residents(2026), per_scale=1000)


def staff(b: Builder) -> None:
    geo = b.geo
    names = load("rgs-conto-annuale-occupazione-ente-index/resolve.json")["comuneNameToCode"]
    homonyms = Counter(plain(row["name"]) for row in geo.rows)
    lookup: dict[str, set[str]] = defaultdict(set)
    for name, code in names.items():
        lookup[plain(name)].add(code)
    index_of: dict[str, int] = {}
    skipped = 0
    for index, row in enumerate(geo.rows):
        key = plain(row["name"])
        codes = lookup.get(plain(STAFF_NAMES.get(row["name"], row["name"])), set())
        if homonyms[key] == 1 and len(codes) == 1:
            index_of[next(iter(codes))] = index
        elif codes:
            skipped += 1
    series: dict[int, list[Any]] = {year: [None] * geo.size for year in range(2015, 2025)}
    for name in glob.glob(str(GEN / "rgs-conto-annuale-occupazione-ente-index/shards/bucket-*.json")):
        with open(name, encoding="utf-8") as handle:
            for code, item in json.load(handle)["institutions"].items():
                index = index_of.get(code)
                if index is None or item["type"] != "COMUNI":
                    continue
                for year, _, permanent, flexible, *_ in item["series"]:
                    if year in series:
                        series[year][index] = permanent + flexible
    b.coverage["personale"] = {"skippedHomonyms": skipped, "matched": len(index_of)}
    for year, values in series.items():
        b.add("personale", year, values, per=geo.residents(max(2022, year)), per_scale=1000)


def real_estate(b: Builder) -> None:
    geo = b.geo
    owned, unused = [None] * geo.size, [None] * geo.size
    for row in rows("mef-patrimonio-beni-2023"):
        index = geo.by_tax.get(row["Codice fiscale ente"])
        if index is None or row["Titolo"] not in OWNED:
            continue
        number = int(row["Beni"])
        owned[index] = (owned[index] or 0) + number
        unused[index] = (unused[index] or 0) + (number if row["Utilizzo del bene"] in ("Non utilizzato", "Inutilizzabile") else 0)
    b.add("immobili", 2023, owned, per=geo.population[2023], per_scale=1000)
    b.add("immobiliVuoti", 2023, unused, den=owned, scale=100)


def people(b: Builder) -> None:
    geo = b.geo
    for year in sorted(geo.population):
        b.add("popolazione", year, geo.population[year])
        b.add("densita", year, geo.population[year], den=[row["surfaceSquareMetres"] / 1e6 for row in geo.rows], digits=1)
    b.add("superficie", 2026, [row["surfaceSquareMetres"] / 1e6 for row in geo.rows], den=[1] * geo.size)
    entry = b.metrics["superficie"]["years"]["2026"]
    for level in ("p", "r"):
        member, count = b.groups(level)
        sums = [0.0] * count
        for i, row in enumerate(geo.rows):
            sums[member[i]] += row["surfaceSquareMetres"] / 1e6
        entry[level] = [tidy(v, 1) for v in sums]
    entry["i"] = tidy(sum(row["surfaceSquareMetres"] for row in geo.rows) / 1e6, 0)
    b.add("altitudine", 2026, [row["altitudeMetres"] for row in geo.rows], aggregate="median", digits=0)
    for metric, dataset in (("vecchiaia", "vecchiaia"), ("dipendenza", "dipendenza-strutturale"), ("dipendenzaAnziani", "dipendenza-anziani")):
        series: dict[int, list[Any]] = {year: [None] * geo.size for year in range(2014, 2025)}
        for row in rows(f"istat-misura-comune-{dataset}"):
            index = geo.index(row["Codice comune Istat"])
            if index is None:
                continue
            for year, values in series.items():
                cell = row[str(year)]
                values[index] = float(cell) if re.fullmatch(r"\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?", cell or "") else None
        for year, values in series.items():
            b.add(metric, year, values, aggregate="median", digits=1)


def write_gz(name: str, payload: Any) -> dict[str, Any]:
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    digest = hashlib.sha256(raw).hexdigest()
    packed = gzip.compress(raw, 9, mtime=0)
    path = OUT / f"{name}-{digest[:12]}.json.gz"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(packed)
    return {"file": path.relative_to(OUT).as_posix(), "sha256": digest, "bytes": len(packed), "rawBytes": len(raw)}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, required=True, help="payload dell'Indice DVNS")
    parser.add_argument("--crisis", type=Path, required=True, help="payload di dissesti e riequilibri")
    args = parser.parse_args()
    geo = Geography()
    geometry = json.loads((GEN / "comuni-map-geometry.json").read_text(encoding="utf-8"))
    need(geometry["codesSha256"] == hashlib.sha256(",".join(geo.codes).encode()).hexdigest(), "ordine dei Comuni diverso dalla geometria")
    b = Builder(geo, geometry["units"])
    siope(b); opencivitas(b)
    income_detail = income(b)
    index_detail, crisis_detail, gaps = index_and_crisis(b, args.index, args.crisis)
    ipa = procurement(b)
    pnrr(b); schools(b); staff(b); real_estate(b); people(b)

    for old in [*OUT.glob("valori/*.gz"), *OUT.glob("schede/*.gz"), *OUT.glob("elenco-*.gz")]:
        old.unlink()
    files = {metric: write_gz(f"valori/{metric}", {"id": metric, **data}) for metric, data in sorted(b.metrics.items())}
    listing = write_gz("elenco", {
        "columns": ["istat", "name", "province", "region", "ipa", "population", "surface", "altitude", "coastal"],
        "rows": [[row["istatCode"], row["name"], geometry["units"]["provinceOf"][i], geometry["units"]["regionOf"][i], ipa[i],
                  row["residentPopulation"], tidy(row["surfaceSquareMetres"] / 1e6), row["altitudeMetres"], int(row["coastal"])]
                 for i, row in enumerate(geo.rows)],
        "provinces": geometry["units"]["provinces"], "regions": geometry["units"]["regions"],
    })
    years = {metric: sorted(data["years"], key=int) for metric, data in b.metrics.items()}
    # One file per province: everything about its Comuni, so that opening one never downloads the others.
    sheets = []
    for g in range(len(b.provinces)):
        members = [i for i in range(geo.size) if b.province_of[i] == g]
        sheets.append(write_gz(f"schede/{b.provinces[g]['code']}", {
            "comuni": {geo.codes[i]: {
                # One list per metric, in the order of the manifest years; the second one is per inhabitant.
                "v": {metric: [[data["years"][year]["c"][i] for year in years[metric]]]
                      + ([[data["years"][year]["per"]["c"][i] for year in years[metric]]] if "per" in data["years"][years[metric][0]] else [])
                      for metric, data in b.metrics.items()},
                "irpef": income_detail[i], "indice": index_detail[i], "crisi": crisis_detail[i],
            } for i in members}}))
    manifest = {
        "schemaVersion": 1, "datasetId": "comuni-map", "comuni": geo.size, "codesSha256": geometry["codesSha256"],
        "geometry": geometry["file"], "listing": listing, "values": files,
        "sheets": {b.provinces[g]["code"]: sheet for g, sheet in enumerate(sheets)},
        "years": years,
        "coverage": b.coverage, "crisisGaps": gaps,
    }
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps(b.coverage, ensure_ascii=False, indent=0))
    print("valori", sum(f["bytes"] for f in files.values()), "schede", sum(s["bytes"] for s in sheets), "elenco", listing["bytes"], "metriche", len(files))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
