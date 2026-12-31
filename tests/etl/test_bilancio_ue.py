"""Regole dei conti fra Stati e bilancio europeo, su importi inventati con risultati calcolati a mano."""

from __future__ import annotations

import json
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import bilancio_ue as module  # noqa: E402

FIXTURE = ROOT / "tests" / "fixtures" / "bilancio-ue-sample.json"
SPEC = {
    "version": "test", "observedAt": "2026-12-31", "years": [2020, 2021], "licence": "https://example.org/licence",
    "files": {"commissione": {"label": "Prova", "page": "https://example.org/page", "url": "https://example.org/file.xlsx", "period": "prova", "sha256": "a" * 64}},
    "populationSource": {"label": "Prova", "url": "https://example.org/pop", "period": "prova"},
    # Italy pays 160 and hands over 5 of customs duties; it receives 130, plus 40 of Next Generation EU.
    "crossCheck": {"label": "Prova", "url": "https://example.org/court", "period": "prova",
                   "rows": {"2021": {"rientri": 130, "contribuzione": 165, "saldo": -35, "saldoConNgeu": 5}}},
}


def row(code, label, year, value, union=True, extra=0):
    """One line of the workbook: `value` for each State, then the columns of the Union."""
    figures = [value(c) for c in module.members(year)]
    known = sum(v for v in figures if isinstance(v, (int, float)))
    # Total = earmarked + other + non-EU + EU, as in the real sheets.
    return (code, label, *figures, *((known, "-", extra, 0, known + extra) if union else ()))


def italy(own, others):
    return lambda c: own if c == "IT" else others


def sheet(year, **changes):
    """Italy has its own figures, the other States share one set; the discount of Germany is paid by the rest."""
    names = module.members(year)
    heads = (*names, "EU-28" if year == 2020 else "EU-27*", "Earmarked", "Other", "non-EU", "Total")
    discount = lambda c: -(len(names) - 1) if c == "DE" else 1  # noqa: E731
    new = year >= 2021
    lines = [
        ("Expenditure", "EUR million", *heads),
        row(1, "Research", year, italy(20, 15)),
        row("2.1" if new else "1.2", "Cohesion", year, italy(40, 50)),
        *([row("2.1.11", "Regional fund", year, italy(40, 50))] if new else []),
        row("3" if new else "2", "Natural resources", year, italy(60, 100)),
        row("7" if new else "5", "Administration", year, lambda c: 10 if c != "BE" else 500, extra=3),
        (None, "TOTAL EXPENDITURE", *row(None, None, year, lambda c: 130 if c == "IT" else 665 if c == "BE" else 175, extra=3)[2:]),
    ]
    if year == 2020:
        lines[1] = row("1.1", "Research", year, italy(20, 15))
        lines += [
            row(None, "VAT-based own resource", year, italy(30, 20), False),
            row(None, "GNI-based own resource", year, italy(120, 90), False),
            row(None, "UK correction", year, discount, False),
            row(None, "Adjustment for implementation of the ORD", year, lambda c: 0, False),
            row(None, "TOTAL national contribution", year, lambda c: (150 if c == "IT" else 110) + discount(c), False),
            row(None, "Traditional own resources (TOR), net", year, lambda c: 5, False),
            row(None, "TOTAL Own resources", year, lambda c: (155 if c == "IT" else 115) + discount(c), False),
        ]
    else:
        lines += [
            ("NextGenerationEU", "EUR million", *heads),
            row(2, "Cohesion, Resilience and Values", year, italy(40, 10)),
            row(None, "TOTAL NGEU", year, italy(40, 10)),
            ("Revenue", "EUR million", *heads),
            row(None, "Customs duties", year, lambda c: 5, False),
            row(None, "Own resources based on VAT", year, italy(30, 20), False),
            row(None, "Own resources based on GNI", year, italy(120, 90), False),
            row(None, "Gross reduction in the annual GNI-based contribution", year, discount, False),
            row(None, "Own resources based on plastic packaging waste not recycled", year, italy(7, 4), False),
            row(None, "TOTAL Own resources", year, lambda c: (162 if c == "IT" else 119) + discount(c), False),
            row(None, "Balances and adjustments of balances based on GNI", year, lambda c: 1, False),
            row(None, "Balances and adjustments of balances based on plastics", year, lambda c: 1, False),
            row(None, "TOTAL Balances and adjustments", year, lambda c: 2, False),
        ]
    lines.append(row(None, "Gross National Income (GNI), EUR million", year, italy(20000, 10000), False))
    for label, change in changes.items():
        lines = [change(item) if str(item[1]).startswith(label) else item for item in lines]
    return lines


def sample(**changes):
    population = {(c, y): 58_000_000 if c == "IT" else 1_000_000 for y in (2020, 2021) for c in module.members(y)}
    return module.compose(SPEC, {2020: sheet(2020), 2021: sheet(2021, **changes)}, population)


def account(data, country, year):
    return next(own for own in (dict(zip(data["conti"]["columns"], r)) for r in data["conti"]["rows"]) if (own["paese"], own["anno"]) == (country, year))


def cell(country, value, year=2021):
    """Changes one figure of a line."""
    at = 2 + module.members(year).index(country)
    return lambda item: (*item[:at], value, *item[at + 1:])


class BilancioUeRules(unittest.TestCase):
    def test_contribution_leaves_customs_duties_out(self):
        own = account(sample(), "IT", 2021)
        # 30 + 120 + 1 + (7+1) + 1 = 160; the 5 of customs duties stay apart.
        self.assertEqual((own["versato"], own["dazi"], own["plastica"], own["conguagli"]), (160, 5, 8, 1))
        self.assertEqual((own["ricevuto"], own["ngeu"], own["saldo"]), (130, 40, -30))

    def test_the_discount_of_one_country_is_paid_by_the_others(self):
        data = sample()
        self.assertEqual((account(data, "DE", 2021)["sconti"], account(data, "IT", 2021)["sconti"]), (-26, 1))

    def test_a_country_appears_only_while_it_is_a_member(self):
        data = sample()
        found = {(r[0], r[1]) for r in data["conti"]["rows"]}
        self.assertIn(("UK", 2020), found)
        self.assertNotIn(("UK", 2021), found)
        self.assertEqual({p["id"]: (p["dal"], p["al"]) for p in data["paesi"]}["UK"], (2020, 2020))
        self.assertNotIn("HR", module.members(2012))
        self.assertEqual(len(module.members(2003)), 15)

    def test_next_generation_eu_before_2021_is_missing_and_not_zero(self):
        self.assertIsNone(account(sample(), "IT", 2020)["ngeu"])

    def test_operating_balances_add_up_to_zero_and_ignore_the_offices(self):
        data = sample()
        columns = data["conti"]["columns"]
        for year in (2020, 2021):
            rows = [dict(zip(columns, r)) for r in data["conti"]["rows"] if r[1] == year]
            self.assertAlmostEqual(sum(r["saldoOperativo"] for r in rows), 0, places=1)
        belgium, france = account(data, "BE", 2021), account(data, "FR", 2021)
        self.assertEqual(belgium["saldoOperativo"], france["saldoOperativo"])
        self.assertGreater(belgium["saldo"], france["saldo"] + 400)

    def test_a_number_after_the_name_is_not_part_of_the_name(self):
        """The real sheets have a stray 0 next to the name of some revenue lines."""
        rows = [("Expenditure", None, "EUR million", "BE", "IT"), (1, "Research", None, 1, 2), (None, "Sugar levies", 0, 3, 4)]
        self.assertEqual([(item["codice"], item["nome"]) for item in module.read_sheet(2021, rows)], [("1", "Research"), ("", "Sugar levies")])

    def test_a_dash_is_a_missing_figure(self):
        self.assertEqual([module.figure(v, "prova") for v in ("-", "n.a.", None, 0)], [None, None, None, 0])
        with self.assertRaisesRegex(module.BilancioUeError, "non numerica"):
            module.figure("12,5", "prova")

    def test_wrong_figures_stop_the_build(self):
        for message, changes in {
            "somma delle rubriche": {"Cohesion": cell("FR", 51)},
            "voci del contributo": {"Own resources based on VAT": cell("FR", 21)},
            "somma di Next Generation EU": {"TOTAL NGEU": cell("FR", 11)},
            "reddito nazionale mancante": {"Gross National Income": cell("FR", None)},
            "spesa mancante": {"TOTAL EXPENDITURE": cell("FR", "-")},
        }.items():
            with self.subTest(message), self.assertRaisesRegex(module.BilancioUeError, message):
                sample(**changes)

    def test_italy_must_match_the_court_of_auditors(self):
        rows = sample()["conti"]["rows"]
        wrong = {"2021": {"rientri": 130, "contribuzione": 170, "saldo": -40, "saldoConNgeu": 0}}
        with self.assertRaisesRegex(module.BilancioUeError, "Corte dei conti 2021, contribuzione"):
            module.cross_check(rows, wrong)

    def test_a_missing_year_stops_the_build(self):
        with self.assertRaisesRegex(module.BilancioUeError, "anni diversi"):
            module.compose(SPEC, {2021: sheet(2021)}, {})

    def test_fixture_of_the_page_is_the_output_of_the_etl(self):
        payload = json.dumps(sample(), ensure_ascii=False) + "\n"
        if os.environ.get("DVNS_WRITE_FIXTURES") == "1":
            FIXTURE.write_text(payload, encoding="utf-8")
        self.assertEqual(FIXTURE.read_text(encoding="utf-8"), payload)


if __name__ == "__main__":
    unittest.main()
