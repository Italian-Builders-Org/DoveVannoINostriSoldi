"""Regole dello studio sul consumo di suolo, su Comuni inventati con risultati calcolati a mano."""

from __future__ import annotations

import copy
import io
import json
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import comuni_consumo_suolo as module  # noqa: E402
import comuni_riscossione as rendiconti  # noqa: E402

FIXTURE = ROOT / "tests" / "fixtures" / "comuni-consumo-suolo-sample.json"
KM2 = 1_000_000
YEARS = list(range(2015, 2025))


def series(first, last, level):
    """Constant step 2015-2023, then the level of the new edition."""
    return [round(first + (last - first) * i / 8, 2) for i in range(9)] + [level]


# istat, tax code, region, name, surface
GEO_2024 = [
    ["003001", "A", "03", "Alfa", 100 * KM2], ["003002", "B", "03", "Beta", 50 * KM2], ["003003", "C", "03", "Gamma", 10 * KM2],
    ["003004", "D", "03", "Delta", 30 * KM2], ["111001", "E", "20", "Epsilon", 100 * KM2], ["063001", "F", "15", "Zeta", 20 * KM2],
]
# Gamma and Delta merged; Epsilon only changed its code.
GEO_2026 = [
    ["003001", "A", "03", "Alfa", 100 * KM2], ["003002", "B", "03", "Beta", 50 * KM2], ["003009", None, "03", "Gamma Delta", 40 * KM2],
    ["118001", "E", "20", "Epsilon", 100 * KM2], ["063001", "F", "15", "Zeta", 20 * KM2],
]
SOIL = {
    "003001": series(10.0, 10.8, 10.5), "003002": series(20.0, 20.0, 20.1), "003003": series(8.0, 8.8, 9.0),
    "003004": series(4.0, 4.0, 4.0), "111001": series(2.0, 1.92, 1.9), "063001": series(30.0, 31.6, 31.7),
}
POPULATION = {
    "003001": {2015: 1000, 2023: 900, 2024: 890}, "003002": {2015: 6000, 2023: 5900, 2024: 5950}, "003003": {2015: 100, 2023: 150, 2024: 150},
    "003004": {2015: 300, 2023: 250, 2024: 250}, "111001": {2015: 2000, 2023: 2100, 2024: 2100}, "063001": {2015: None, 2023: 500, 2024: 500},
}
PERMITS = {2023: {"003001": 8900.0, "003002": 0.0}, 2024: {"003001": 17800.0, "003002": 11900.0}, 2025: {"003009": 4000.0}}
DELIVERED = {2023: {"003001", "003002", "118001"}, 2024: {"003001", "003002"}, 2025: {"003001", "003002", "003009"}}
SPEC = {
    "version": "test", "observedAt": "2026-12-25", "expectedComuni": 5, "soilYears": YEARS, "change": [2015, 2023],
    "mergers": {"003003": "003009", "003004": "003009"}, "boundaryChanges": ["063001"], "catalogUrl": "https://www.istat.it/",
    "soil": {"sha256": "a"}, "population": {"sha256": "b"}, "geography": {"url": "https://situas.istat.it/"},
}


def official():
    """Published totals: the area-weighted shares of the sample."""
    area = {row[0]: row[4] / 10_000 for row in GEO_2024}
    def weighted(codes):
        total = sum(area[c] for c in codes)
        return [sum(area[c] * SOIL[c][i] for c in codes) / total for i in range(10)]
    regions = {code: weighted([row[0] for row in GEO_2024 if row[2] == code]) for code in ("03", "15", "20")}
    return {"national": weighted(list(SOIL)), "regions": regions}


def sample(**changes):
    inputs = {"spec": SPEC, "old": GEO_2024, "new": GEO_2026, "soil": SOIL, "official": official(), "population": POPULATION,
              "permits": PERMITS, "delivered": DELIVERED, **changes}
    return module.compose(**copy.deepcopy(inputs))


def row(data, name):
    columns = data["comuni"]["columns"]
    return next(dict(zip(columns, r)) for r in data["comuni"]["rows"] if r[1] == name)


class StudyRules(unittest.TestCase):
    def test_groups_cross_population_and_soil(self):
        groups = {g["id"]: g for g in sample()["groups"]}
        self.assertEqual({k: g["comuni"] for k, g in groups.items()},
                         {"calaAumenta": 1, "calaAltro": 1, "cresceAumenta": 1, "cresceAltro": 1, "nonConfrontabile": 1})
        # Alfa: 100 km2 = 10,000 ha, +0.8 points = 80 ha.
        self.assertEqual(groups["calaAumenta"]["ettariAggiunti"], 80.0)
        self.assertEqual((groups["calaAumenta"]["abitantiInizio"], groups["calaAumenta"]["abitantiFine"]), (1000, 900))

    def test_change_ignores_the_new_edition_of_2024(self):
        # Alfa goes from 10.8 to 10.5 only because the 2024 figures belong to another edition.
        data = sample()
        self.assertEqual(data["national"]["ettariAggiunti"], 80.0 + 0 + 8.0 - 8.0 + 32.0)
        self.assertEqual([item["year"] for item in data["annual"]], list(range(2016, 2024)))

    def test_merged_comuni_keep_hectares_and_residents(self):
        merged = row(sample(), "Gamma Delta")
        # (10 km2 x 8% + 30 km2 x 4%) / 40 km2 = 5%.
        self.assertEqual(merged["quote"][0], 5.0)
        self.assertEqual((merged["abitanti2015"], merged["abitanti2023"]), (400, 400))
        self.assertEqual(merged["gruppo"], "cresceAumenta")

    def test_changed_code_and_changed_borders(self):
        data = sample()
        self.assertEqual(row(data, "Epsilon")["istat"], "118001")
        self.assertEqual(row(data, "Zeta")["gruppo"], "nonConfrontabile")
        self.assertIsNone(row(data, "Zeta")["abitanti2015"])

    def test_missing_permits_are_not_zero(self):
        data = sample()
        self.assertEqual(row(data, "Beta")["permessi"], [0.0, 11900.0, None])
        self.assertEqual(row(data, "Epsilon")["permessi"], [None, None, None])
        # Mean of the published years: Alfa 13,350, Beta 5,950, Gamma Delta 4,000.
        self.assertEqual(data["national"]["permessi"], {"comuni": 3, "euro": 23300, "abitanti": 890 + 5950 + 400})

    def test_the_effect_of_counting_a_missing_line_as_zero_is_published(self):
        # Alfa delivered 2025 without the line: 26,700 euro over three years instead of two.
        # Epsilon delivered once and never had the line, Zeta never delivered.
        checks = sample()["permitsIfZero"]
        self.assertEqual(checks["neverDelivered"], 1)
        self.assertEqual(checks["calaAumenta"], {"comuni": 1, "euro": 8900, "abitanti": 890})
        self.assertEqual(checks["cresceAumenta"], {"comuni": 1, "euro": 4000, "abitanti": 400})

    def test_drift_from_the_official_figures_stops_the_build(self):
        wrong = official()
        wrong["regions"]["03"][9] += 0.05
        with self.assertRaisesRegex(module.SuoloError, "Lombardia"):
            sample(official=wrong)
        with self.assertRaisesRegex(module.SuoloError, "fuori dall'elenco"):
            sample(permits={2023: {"999999": 1.0}})
        with self.assertRaisesRegex(module.SuoloError, "Gamma"):
            sample(spec={**SPEC, "mergers": {"003004": "003009"}})

    def test_reads_only_building_permits(self):
        def line(title, kind, category, amount, code="001"):
            cells = [""] * 25
            cells[0], cells[1], cells[11], cells[13], cells[15], cells[17], cells[19], cells[21] = "2025", "ELCOMU", "3", code, title, kind, category, amount
            return ";".join(cells)
        text = "\n".join([";".join(rendiconti.EXPECTED_HEADER), line("04", "0500", "01", "100.5"), line("04", "0500", "04", "7"),
                          line("03", "0500", "01", "9"), line("04", "0500", "01", "0", "002"), line("01", "0101", "06", "5", "003")])
        self.assertEqual(module.read_permits(io.StringIO(text), 2025), ({"003001": 100.5, "003002": 0.0}, {"003001", "003002", "003003"}))

    def test_fixture_of_the_page_is_the_output_of_the_etl(self):
        payload = json.dumps(sample(), ensure_ascii=False, indent=1) + "\n"
        if os.environ.get("DVNS_WRITE_FIXTURES") == "1":
            FIXTURE.write_text(payload, encoding="utf-8")
        self.assertEqual(FIXTURE.read_text(encoding="utf-8"), payload)


if __name__ == "__main__":
    unittest.main()
