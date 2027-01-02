#!/usr/bin/env python3
"""Residents of a Comune for the year of the money, from the ISTAT register in the repository.

One rule for the whole site: residents on 31 December of the year of the amounts or,
when ISTAT has not released them yet, the latest ones available.
"""

from __future__ import annotations

import json
import re
import unicodedata
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REGISTER = ROOT / "src/data/generated/istat-municipality-geography.json"
OTHER_TAX_CODES = {
    "80102020619": "00150590610",
    "00198010746": "80007350749",
    "00522040799": "84000610794",
}
REGION_CODES = {
    "PIEMONTE": "01", "VALLEDAOSTA": "02", "LOMBARDIA": "03", "TRENTINOALTOADIGE": "04", "VENETO": "05",
    "FRIULIVENEZIAGIULIA": "06", "LIGURIA": "07", "EMILIAROMAGNA": "08", "TOSCANA": "09", "UMBRIA": "10",
    "MARCHE": "11", "LAZIO": "12", "ABRUZZO": "13", "MOLISE": "14", "CAMPANIA": "15", "PUGLIA": "16",
    "BASILICATA": "17", "CALABRIA": "18", "SICILIA": "19", "SARDEGNA": "20",
}


class ResidentsError(RuntimeError):
    pass


def istat_tax_code(tax_code: str) -> str:
    return OTHER_TAX_CODES.get(tax_code, tax_code)


def plain(name: str) -> str:
    text = unicodedata.normalize("NFKD", name.split("/")[0]).encode("ascii", "ignore").decode().upper()
    text = re.sub(r"^COMUNE (DI|DEL|DELLA|DELLO|DEI|DEGLI|DELLE)\s+", "", text.strip())
    return re.sub(r"[^A-Z0-9]", "", text)


def region_code(name: str | None) -> str | None:
    return None if not name else REGION_CODES.get(re.sub(r"[^A-Z]", "", plain(name)))


class Residents:
    def __init__(self, register: dict, year: int) -> None:
        column = {name: index for index, name in enumerate(register["columns"])}
        editions = [item for item in register["years"] if item["year"] <= year]
        if not editions or editions[-1]["year"] != min(year, register["years"][-1]["year"]):
            raise ResidentsError(f"registro ISTAT senza un'edizione per il {year}")
        edition = editions[-1]
        years = {row[column["populationYear"]] for row in edition["rows"]}
        if len(years) != 1 or type(next(iter(years))) is not int or next(iter(years)) > year:
            raise ResidentsError(f"{year}: residenti di anni diversi {sorted(years, key=str)}")
        self.year = year
        self.population_year: int = years.pop()
        self.sha256: str = edition["provenance"]["dimension"]["sha256"]
        self.url: str = edition["provenance"]["dimension"]["url"]
        self.total = 0
        self.regions: dict[str, int] = defaultdict(int)
        self._by_tax: dict[str, tuple[str, int]] = {}
        self._by_name: dict[str, list[tuple[str, tuple[str, int]]]] = defaultdict(list)
        for row in edition["rows"]:
            code, value = row[column["istatCode"]], row[column["residentPopulation"]]
            if type(value) is not int or value <= 0:
                raise ResidentsError(f"{year}/{code}: residenti assenti o non validi")
            entry, region = (code, value), row[column["regionCode"]]
            self.total += value
            self.regions[region] += value
            if row[column["taxCode"]]:
                self._by_tax[row[column["taxCode"]]] = entry
            self._by_name[plain(row[column["name"]])].append((region, entry))

    def _named(self, name: str, region: str | None) -> tuple[str, int] | None:
        code = region_code(region)
        named = [entry for where, entry in self._by_name.get(plain(name), []) if code is None or where == code]
        return named[0] if len(named) == 1 else None

    def _taxed(self, tax_code: str, name: str) -> tuple[str, int] | None:
        entry = self._by_tax.get(tax_code)
        named = [item for _, item in self._by_name.get(plain(name), [])]
        return entry if entry and (entry in named or not named) else None

    def find(self, tax_code: str, name: str, region: str | None) -> tuple[str, int] | None:
        return self._taxed(tax_code, name) or self._named(name, region)

    def attach(self, municipalities: dict[str, dict]) -> None:
        used: dict[str, str] = {}
        waiting = []
        for key, item in municipalities.items():
            item["population"] = None
            entry = self._taxed(item["cf"], item["name"])
            if entry is None:
                waiting.append(key)
            elif entry[0] in used:
                raise ResidentsError(f"{self.year}/{entry[0]}: residenti attribuiti a {used[entry[0]]} e {key}")
            else:
                used[entry[0]], item["population"] = key, entry[1]
        for known_region in (True, False):
            for key in waiting:
                item = municipalities[key]
                if bool(item["region"]) is not known_region:
                    continue
                entry = self._named(item["name"], item["region"])
                if entry and entry[0] not in used:
                    used[entry[0]], item["population"] = key, entry[1]

    def methodology(self) -> dict:
        return {
            "populationSource": "popolazione residente ISTAT, registro dei Comuni SITUAS",
            "populationReference": f"31 dicembre {self.population_year}",
            "populationYear": self.population_year,
            "populationSourceUrl": self.url,
            "populationSourceSha256": self.sha256,
        }


@lru_cache(maxsize=1)
def register() -> dict:
    return json.loads(REGISTER.read_text(encoding="utf-8"))


@lru_cache(maxsize=None)
def residents_for(year: int) -> Residents:
    return Residents(register(), year)


def is_current(methodology: object, year: int) -> bool:
    expected = residents_for(year).methodology()
    return isinstance(methodology, dict) and all(methodology.get(key) == value for key, value in expected.items())
