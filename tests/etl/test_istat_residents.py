import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import istat_municipality_geography as geography
from istat_residents import OTHER_TAX_CODES, Residents, ResidentsError, is_current, residents_for

COLUMNS = list(geography.COLUMNS)


def row(code, tax, region, name, population, year):
    return [code, tax, region, name, 1_000_000, population, year, 1, 10, False, False, 1]


def register(*editions):
    return {"columns": COLUMNS, "years": [
        {"year": year, "rows": rows, "provenance": {"dimension": {"sha256": str(year) * 16, "url": f"https://x/{year}"}}}
        for year, rows in editions
    ]}


class ResidentsTests(unittest.TestCase):
    def setUp(self):
        self.register = register(
            (2024, [row("001001", "00000000001", "01", "Alfa", 100, 2024), row("001002", "00000000002", "01", "Beta", 200, 2024)]),
            (2025, [row("001001", "00000000001", "01", "Alfa", 90, 2025), row("001002", "00000000002", "01", "Beta", 210, 2025)]),
            (2026, [row("001001", "00000000001", "01", "Alfa", 90, 2025), row("001002", "00000000002", "01", "Beta", 210, 2025)]),
        )

    def test_the_year_of_the_money_or_the_latest_released(self):
        for year, expected, population in ((2024, 2024, 100), (2025, 2025, 90), (2026, 2025, 90), (2027, 2025, 90)):
            residents = Residents(self.register, year)
            self.assertEqual(residents.population_year, expected)
            self.assertEqual(residents.find("00000000001", "COMUNE DI ALFA", "Piemonte"), ("001001", population))

    def test_a_year_before_the_register_is_refused(self):
        with self.assertRaises(ResidentsError):
            Residents(self.register, 2023)

    def test_swapped_tax_codes_follow_the_name(self):
        rows = self.register["years"][0]["rows"]
        rows[0][1], rows[1][1] = rows[1][1], rows[0][1]
        residents = Residents(self.register, 2024)
        self.assertEqual(residents.find("00000000001", "COMUNE DI ALFA", "Piemonte"), ("001001", 100))
        self.assertEqual(residents.find("00000000002", "COMUNE DI BETA", "Piemonte"), ("001002", 200))

    def test_without_region_only_a_unique_name_is_accepted(self):
        rows = self.register["years"][0]["rows"]
        self.assertEqual(Residents(self.register, 2024).find("00000000009", "COMUNE DI ALFA", None), ("001001", 100))
        rows.append(row("002001", "00000000003", "02", "Alfa", 50, 2024))
        residents = Residents(self.register, 2024)
        self.assertIsNone(residents.find("00000000009", "COMUNE DI ALFA", None))
        self.assertEqual(residents.find("00000000009", "COMUNE DI ALFA", "Piemonte"), ("001001", 100))

    def test_a_dissolved_comune_has_no_residents_and_none_are_counted_twice(self):
        residents = Residents(self.register, 2024)
        self.assertIsNone(residents.find("00000000009", "COMUNE DI GAMMA", "Piemonte"))
        twice = {
            "old": {"cf": "00000000008", "name": "COMUNE DI ALFA", "region": None},
            "new": {"cf": "00000000001", "name": "COMUNE DI ALFA", "region": "Piemonte"},
        }
        residents.attach(twice)
        self.assertEqual([item["population"] for item in twice.values()], [None, 100])

    def test_mixed_population_years_are_refused(self):
        self.register["years"][0]["rows"][0][6] = 2023
        with self.assertRaises(ResidentsError):
            Residents(self.register, 2024)
        with self.assertRaises(geography.SnapshotError):
            geography.check_population_years(self.register["years"])


class DriftTests(unittest.TestCase):
    def test_a_newer_release_on_situas_is_reported(self):
        snapshot = register((2026, [row("001001", "00000000001", "01", "Alfa", 100, 2024)]))
        same = {2026: [{"PRO_COM_T": "001001", "POP_RES": "100", "ANNO_POP_RES": "2024"}]}
        newer = {2026: [{"PRO_COM_T": "001001", "POP_RES": "90", "ANNO_POP_RES": "2025"}]}
        self.assertEqual(geography.population_drift(snapshot, same), [])
        self.assertEqual(len(geography.population_drift(snapshot, newer)), 1)

    def test_a_late_release_or_a_missing_edition_is_reported(self):
        snapshot = register((2026, [row("001001", "00000000001", "01", "Alfa", 100, 2025)]))
        day = geography.datetime.date
        self.assertEqual(geography.overdue_population(snapshot, day(2027, 1, 1)), [])
        self.assertEqual(geography.overdue_population(snapshot, day(2027, 12, 31)), [])
        self.assertEqual(len(geography.overdue_population(snapshot, day(2028, 1, 1))), 2)


class PublishedPopulationTests(unittest.TestCase):
    def load(self, path):
        return json.loads((ROOT / path).read_text(encoding="utf-8"))

    def test_siope_uses_the_residents_of_its_year(self):
        for year in (2024, 2025, 2026):
            suffix = "" if year == 2026 else f"-{year}"
            for name in (f"siope-municipal{suffix}", f"siope-municipal-receipts-{year}"):
                with self.subTest(name=name):
                    self.assertTrue(is_current(self.load(f"src/data/generated/{name}.json")["methodology"], year))

    def test_studies_use_the_residents_of_their_year(self):
        peers = self.load("scripts/etl/specs/anac-procurement-peers.source.json")
        self.assertEqual(peers["populationYear"], residents_for(2025).population_year)
        self.assertEqual(self.load("src/data/generated/manovra-2027-popolazione.json")["anno"], residents_for(2027).population_year)
        self.assertEqual(self.load("src/data/generated/pnrr-sintesi.json")["residentsYear"], residents_for(2026).population_year)
        for path in ("src/content/studies/luminarie-natale-2025.json", "src/data/generated/capodanno-piazza-2025.json"):
            with self.subTest(path=path):
                found = {item["populationYear"] for item in self.load(path)["comuni"]}
                self.assertEqual(found, {residents_for(2025).population_year})

    def test_other_tax_codes_lead_to_a_municipality_istat_lists_under_another_code(self):
        data = self.load("src/data/generated/istat-municipality-geography.json")
        codes = {row[1] for row in data["years"][-1]["rows"]}
        self.assertFalse(codes & set(OTHER_TAX_CODES))
        self.assertLessEqual(set(OTHER_TAX_CODES.values()), codes)


if __name__ == "__main__":
    unittest.main()
