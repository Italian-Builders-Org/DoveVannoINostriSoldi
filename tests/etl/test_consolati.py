"""Consular network: the ways a table or an account can be read wrong without a visible error."""

from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import consolati as etl  # noqa: E402

SPEC = json.loads(etl.DEFAULT_SPEC.read_text(encoding="utf-8"))
OUTPUT = ROOT / SPEC["output"]["path"]
EDGES = [100.0, 150.0, 200.0]


def line(y: float, *cells: tuple[float, str]) -> list[etl.Word]:
    """Words of one printed line; numbers are placed by their right edge, as on the page."""
    return [(x - 5, y, x, y + 8, text) if etl.NUMBER.match(text) else (x, y, x + 20, y + 8, text) for x, text in cells]


def account(*rows: tuple[str, str, str, str]) -> list[str]:
    """A chapter of the accounts, with its three columns: residues, competence and cash."""
    return [f"{name:<10}{a:>18}{b:>18}{c:>18}" for name, a, b, c in rows]


class TableTests(unittest.TestCase):
    def test_an_empty_cell_does_not_shift_the_next_ones(self) -> None:
        words = line(50, (0, "Italia"), (30, "C.G."), (50, "Roma"), (100, "10"), (200, "30")) + line(70, (30, "C."), (50, "Bari"), (100, "1"), (150, "2"), (200, "nd"))
        rows = etl.read_page(words, EDGES, 45)
        self.assertEqual([row["cells"] for row in rows], [["10", None, "30"], ["1", "2", "nd"]])
        self.assertEqual([row["type"] for row in rows], ["C.G.", "C."])

    def test_dash_and_not_available_are_not_zero(self) -> None:
        self.assertEqual([etl.integer(text) for text in ("-", "nd", "0", "1.353", "1353")], [None, None, 0, 1353, 1353])

    def test_two_numbers_in_one_column_are_refused(self) -> None:
        with self.assertRaises(etl.ConsolatiError):
            etl.read_page(line(50, (30, "C."), (50, "Bari"), (100, "1"), (104, "2")), EDGES, 45)


class AccountTests(unittest.TestCase):
    rows = (("INIZ.", "", "60,00", "60,00"), ("P. DEF.", "20,00", "100,00", "110,00"), ("PAGATO", "20,00", "", "20,00"), ("TOTALE", "20,00", "90,00", "20,00"), ("RS31/12", "90,00", "", ""))

    def test_a_payment_of_old_sums_is_not_taken_for_one_of_the_year(self) -> None:
        block = etl.read_block(account(*self.rows), 0)
        self.assertEqual(block, {"iniziale": 6000, "stanziato": 10000, "impegnato": 9000, "pagatoCompetenza": 0, "pagatoResidui": 2000, "pagato": 2000})

    def test_payments_that_do_not_give_the_cash_are_refused(self) -> None:
        rows = [*self.rows]
        rows[2] = ("PAGATO", "20,00", "5,00", "20,00")
        with self.assertRaises(etl.ConsolatiError):
            etl.read_block(account(*rows), 0)


class SnapshotTests(unittest.TestCase):
    def setUp(self) -> None:
        self.data = json.loads(OUTPUT.read_text(encoding="utf-8"))

    def test_committed_snapshot_is_the_declared_one(self) -> None:
        etl.check(SPEC)

    def test_known_offices_and_amounts(self) -> None:
        # Read by a second reader on the images of the pages.
        offices = {row["sede"]: row for row in etl.rows_of(self.data["sedi"])}
        self.assertEqual(len(offices), 204)
        self.assertEqual([offices["Fiume"][k] for k in ("iscritti", "passaporti", "carteIdentita", "personale")], [16006, 313, 413, 13])
        self.assertEqual([offices["Marsiglia"][k] for k in ("iscritti", "statoCivile", "cittadinanza", "personale")], [79217, 1349, 303, 26])
        self.assertIsNone(offices["Copenaghen"]["personale"])
        programme = next(p for p in self.data["bilancio"]["programmi"] if (p["anno"], p["programma"]) == (2025, "4.13"))
        self.assertEqual([programme[k] for k in etl.MONEY_COLUMNS], [73377921300, 77294453200, 71690990781, 69953436151, 1047228027, 71000664178])

    def test_altered_rows_are_refused(self) -> None:
        def service(data: dict) -> None:
            data["sedi"]["rows"][0][5] += 1

        def embassy_staff(data: dict) -> None:
            data["sedi"]["rows"][0][-1] = 4

        def chapter(data: dict) -> None:
            data["bilancio"]["capitoli"][0]["pagato"] += 1

        for change in (service, embassy_staff, chapter):
            altered = copy.deepcopy(self.data)
            change(altered)
            with self.subTest(change.__name__), self.assertRaises(etl.ConsolatiError):
                etl.validate(altered)


if __name__ == "__main__":
    unittest.main()
