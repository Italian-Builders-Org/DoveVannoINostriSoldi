"""Regole dei dati sui tribunali, su uffici inventati con risultati calcolati a mano."""

from __future__ import annotations

import copy
import json
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import tribunali as module  # noqa: E402

FIXTURE = ROOT / "tests" / "fixtures" / "tribunali-sample.json"
YEARS = [(year, "Intero anno") for year in range(2019, 2026)] + [(2026, "Primo semestre")]
# kind, area, district, seat
OFFICES = {
    "alfa": ("Tribunale", "Nord-ovest", "Alfa", "Alfa"),
    "monte": ("Tribunale", "Sud", "Beta", "Monte Di Prova"),
    "corte": ("Corte d'appello", "Nord-ovest", "Alfa", "Alfa"),
    "cassazione": ("Cassazione", None, None, None),
}
# closed and pending in the eight periods
CIVIL = {
    "alfa": ([365, 366, 365, 365, 730, 732, 730, 362], [500, 600, 500, 480, 460, 440, 400, 300]),
    "monte": ([100, 50, 100, 100, 100, 100, 0, 181], [200, 250, 220, 200, 190, 180, 200, 100]),
    "corte": ([73, 73, 73, 73, 73, 73, 73, 181], [200, 190, 180, 170, 160, 150, 140, 100]),
    "cassazione": ([100, 100, 100, 100, 100, 100, 100, 181], [300, 300, 290, 280, 270, 260, 250, 200]),
}
CRIMINAL = {
    "alfa": ([730, 732, 730, 730, 730, 732, 730, 181], [600, 700, 650, 600, 550, 520, 500, 250]),
    "monte": ([73, 61, 73, 73, 73, 61, 73, 181], [60, 80, 70, 60, 50, 50, 40, 90]),
    "corte": ([365, 366, 365, 365, 365, 366, 365, 181], [900, 950, 900, 800, 700, 600, 500, 480]),
    "cassazione": ([365, 366, 365, 365, 365, 366, 365, 181], [160, 200, 180, 130, 110, 80, 120, 70]),
}
OLD = {"alfa": [100, 110, 100, 90, 70, 60, 50, 40], "monte": [80, 90, 90, 85, 80, 70, 65, 60], "corte": [90, 90, 80, 70, 60, 40, 30, 20], "cassazione": [None] * 8}
TARGET_2024 = {"alfa": (60, [10, 3]), "monte": (50, [20, 10]), "corte": (70, [5, 1])}
TARGET_2026 = {"alfa": (200, [120, 70, 30, 10]), "monte": (100, [90, 80, 60, 40]), "corte": (80, [40, 20, 9, 8])}
SPEC = {
    "version": "test", "observedAt": "2026-12-29", "expected": {"Tribunale": 2, "Corte d'appello": 1, "Cassazione": 1},
    "legalNotice": "https://example.org/note", "files": {
        name: {"label": name, "page": f"https://example.org/{name}", "url": f"https://example.org/{name}.xlsx", "period": "prova", "sha256": name[0] * 64}
        for name in ("pnrr", "durata", "flussi")},
}
POINTS = {"alfa": {"sede": "Alfa", "regione": "03", "x": 150.0, "y": 130.0}, "monte-di-prova": {"sede": "Monte di Prova", "regione": "18", "x": 430.0, "y": 480.0}}


def monitoring(civil: bool):
    rows = [module.CIVIL_HEADER if civil else module.PNRR_HEADER]
    for name, (kind, area, district, seat) in OFFICES.items():
        closed, pending = (CIVIL if civil else CRIMINAL)[name]
        for i, (year, period) in enumerate(YEARS):
            row = ["Civile" if civil else "Penale", year, period, kind, area, district, seat, closed[i], pending[i], pending[0]]
            if civil:
                first, second = TARGET_2024.get(name), TARGET_2026.get(name)
                row += [OLD[name][i], *((first[0], first[1][i - 4]) if first and i in (4, 5) else (None, None)),
                        *((second[0], second[1][i - 4]) if second and i >= 4 else (None, None))]
            rows.append(tuple(row))
    return rows


def official():
    """What the Ministry prints: pending and unrounded days."""
    out = {}
    for name, (kind, _, _, seat) in OFFICES.items():
        for matter, figures in (("civile", CIVIL), ("penale", CRIMINAL)):
            for i, (period, _, length) in enumerate(module.PERIODS):
                closed, pending = figures[name][0][i], figures[name][1][i]
                out[module.office_id(module.KINDS[kind], seat), matter, period] = (pending, pending / closed * length if closed else None)
    return out


def duration():
    rows = [module.DURATION_HEADER]
    places = [("Alfa", "Tribunale", "Alfa", "Circondariale", 700), ("Beta", "Tribunale", "Monte di Prova", "Circondariale", 900), ("Alfa", "Corte d'appello", "Alfa", "Distrettuale", 1000),
              ("Alfa", "Tribunale", "Totale", "Distrettuale", 700), ("Totale", "Tribunale", "Totale ", "Nazionale", 800), ("Totale", "Corte d'appello", "Totale ", "Nazionale", 1000)]
    for district, kind, seat, level, start in places:
        for matter in ("Civile ordinario", "Totale delle materie"):
            for year in range(2014, 2026):
                rows.append(("Nord", district, kind, seat, level, matter, year, 10, start + 10.04 * (year - 2014), 1.0))
    return rows


def monthly():
    rows = [module.FLOW_HEADER]
    for district, seat, arrived, closed in (("Alfa", "Alfa", 10, 12), ("Beta", "Monte Di Prova", 5, 4)):
        for year in range(2019, 2027):
            for matter in module.FLOW_MATTERS:
                missing = seat == "Alfa" and matter == "Previdenza" and year == 2025
                rows.append(("SICID", "Tribunale", year, "01", f"{year}-01", district, seat, matter, "0" if missing else arrived, None if missing else closed,
                             "Sud", "Provvisori" if year == 2026 else "Consolidati"))
    rows.append(("SIECIC", "Tribunale", 2025, "01", "2025-01", "Alfa", "Alfa", "Fallimenti", 1, 1, "Sud", "Consolidati"))
    return rows


def sample(**changes):
    inputs = {"spec": SPEC, "points": POINTS, "civil_rows": monitoring(True), "criminal_rows": monitoring(False), "official": official(),
              "duration_rows": duration(), "flow_rows": monthly(), **changes}
    return module.compose(**copy.deepcopy(inputs))


def rows(data, table, **where):
    columns = data[table]["columns"]
    found = [dict(zip(columns, row)) for row in data[table]["rows"]]
    return [row for row in found if all(row[k] == v for k, v in where.items())]


class TribunaliRules(unittest.TestCase):
    def test_days_use_the_length_of_the_period(self):
        own = {row["periodo"]: row["giorni"] for row in rows(sample(), "civile", ufficio="tribunale-alfa")}
        # 500/365x365, leap year 600/366x366, half year 300/362x181.
        self.assertEqual((own["2019"], own["2020"], own["2026-S1"]), (500.0, 600.0, 150.0))

    def test_no_closed_case_gives_no_days_and_no_zero(self):
        self.assertIsNone(rows(sample(), "civile", ufficio="tribunale-monte-di-prova", periodo="2025")[0]["giorni"])

    def test_totals_come_from_the_sums_and_keep_missing_targets_missing(self):
        data = sample()
        italy = {row["periodo"]: row for row in rows(data, "totali", ambito="Italia", tipo="tribunale", materia="civile")}
        # (500+200) / (365+100) x 365, not the mean of 500 and 730.
        self.assertEqual(italy["2019"]["giorni"], 549.5)
        self.assertEqual((italy["2026-S1"]["obiettivo2026"], italy["2026-S1"]["residui2026"]), (300, 50))
        self.assertIsNone(italy["2019"]["obiettivo2026"])
        self.assertIsNone(italy["2026-S1"]["obiettivo2024"])
        self.assertIsNone(rows(data, "totali", tipo="cassazione", materia="civile", periodo="2025")[0]["arretrato"])
        self.assertEqual({row["ambito"] for row in rows(data, "totali", tipo="tribunale")}, {"Italia", "Nord-ovest", "Sud e Isole"})

    def test_offices_have_a_place_and_a_readable_name(self):
        offices = {row["id"]: row for row in rows(sample(), "uffici")}
        self.assertEqual(offices["tribunale-monte-di-prova"]["nome"], "Monte di Prova")
        self.assertEqual((offices["tribunale-monte-di-prova"]["area"], offices["cassazione"]["x"]), ("Sud e Isole", None))
        with self.assertRaisesRegex(module.TribunaliError, "coordinate"):
            sample(points={"alfa": POINTS["alfa"]})

    def test_a_missing_month_is_counted_and_not_added_as_zero(self):
        data = sample()
        own = rows(data, "flussi", ufficio="tribunale-alfa", materia="Previdenza")[0]
        self.assertEqual((own["arrivate"][-1], own["chiuse"][-1], own["mesiSenzaArrivate"][-1], own["mesiSenzaChiuse"][-1]), (0, 0, 0, 1))
        # Provisional months of 2026 and the other registers stay out.
        self.assertEqual(len(own["arrivate"]), len(data["flussi"]["anni"]))
        self.assertEqual({row["materia"] for row in rows(data, "flussi")}, set(module.FLOW_MATTERS))

    def test_actual_duration_keeps_the_three_levels_apart(self):
        found = rows(sample(), "durataEffettiva", materia="Civile ordinario")
        self.assertEqual({(row["livello"], row["territorio"]) for row in found if row["tipo"] == "tribunale"},
                         {("Italia", "Italia"), ("distretto", "Alfa"), ("ufficio", "tribunale-alfa"), ("ufficio", "tribunale-monte-di-prova")})
        # Three decimals: one alone would be rounded again by the page (928.467 -> 928.5 -> 929).
        self.assertEqual(found[0]["giorni"][:2], [1000, 1010.04])

    def test_wrong_inputs_stop_the_build(self):
        wrong = official()
        wrong["tribunale-alfa", "civile", "2025"] = (400, 201.0)
        with self.assertRaisesRegex(module.TribunaliError, "il Ministero scrive"):
            sample(official=wrong)
        with self.assertRaisesRegex(module.TribunaliError, "riga doppia"):
            sample(civil_rows=[*monitoring(True), monitoring(True)[1]])
        with self.assertRaisesRegex(module.TribunaliError, "mancano uffici"):
            sample(civil_rows=monitoring(True)[:-1])
        with self.assertRaisesRegex(module.TribunaliError, "non valido"):
            broken = monitoring(True)
            broken[1] = (*broken[1][:7], None, *broken[1][8:])
            sample(civil_rows=broken)
        with self.assertRaisesRegex(module.TribunaliError, "anni mancanti"):
            sample(duration_rows=duration()[:-1])
        with self.assertRaisesRegex(module.TribunaliError, "mese doppio"):
            sample(flow_rows=[*monthly(), monthly()[1]])

    def test_fixture_of_the_page_is_the_output_of_the_etl(self):
        payload = json.dumps(sample(), ensure_ascii=False) + "\n"
        if os.environ.get("DVNS_WRITE_FIXTURES") == "1":
            FIXTURE.write_text(payload, encoding="utf-8")
        self.assertEqual(FIXTURE.read_text(encoding="utf-8"), payload)


if __name__ == "__main__":
    unittest.main()
