"""Synthetic examples only. The real report is never a test fixture."""

import unittest
from pathlib import Path
from unittest.mock import patch

from check_cnit import check_pdf, reconcile

SUMMARY = """spese per i trasporti sostenute nel 2024 dalle Amministrazioni Centrali
spesa complessiva pari a 1.000,080 milioni di euro, dei quali 600,040
(60,0%) di parte corrente e 400,040 (40,0%) in conto capitale"""
TABLE = """Tab. I.1.1.4- Spesa corrente ed in conto capitale
Stato per singola Amministrazione Centrale - Anno 2024
Milioni di euro a prezzi correnti e composizione percentuale
Spesa complessiva 600,0 0,0 600,0 400,0 0,0 400,0 1.000,1 0,0 1.000,1
"""


class TestCnit(unittest.TestCase):
    def test_round_each_total_independently(self) -> None:
        # The two rounded components add to 1000.0, the rounded total is 1000.1.
        reconcile(SUMMARY, TABLE)

    def test_reject_missing_or_repeated_fields(self) -> None:
        for a, b in [
            ("", TABLE),
            (SUMMARY * 2, TABLE),
            (SUMMARY, TABLE * 2),
            (SUMMARY, TABLE.replace(" 0,0", "", 1)),
        ]:
            with self.subTest(a=a, b=b), self.assertRaises(ValueError):
                reconcile(a, b)

    def test_reject_period_units_and_scope_changes(self) -> None:
        for before, after in [
            ("2024", "2023"),
            ("Milioni", "Migliaia"),
            ("I.1.1.4", "I.1.1.5"),
            ("Centrale", "Locale"),
        ]:
            with self.subTest(before=before), self.assertRaises(ValueError):
                reconcile(SUMMARY, TABLE.replace(before, after))
        with self.assertRaises(ValueError):
            reconcile(SUMMARY.replace("2024", "2023"), TABLE)

    def test_reject_precision_sum_and_share_changes(self) -> None:
        for before, after in [
            ("1.000,080", "1.000,08"),
            ("600,040", "600,041"),
            ("40,0%", "40,1%"),
            ("400,040", "n.d."),
        ]:
            with self.subTest(before=before), self.assertRaises(ValueError):
                reconcile(SUMMARY.replace(before, after), TABLE)

    def test_reject_inconsistent_independent_table(self) -> None:
        for value in ["600,0", "400,0", "1.000,1"]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                reconcile(SUMMARY, TABLE.replace(value, "1,0"))

    def test_reject_other_pdf_before_text_extraction(self) -> None:
        with self.assertRaisesRegex(ValueError, "PDF"):
            check_pdf(Path(__file__))

    def test_reject_same_length_substitution(self) -> None:
        other = Path(__file__)
        with (
            patch("check_cnit.SIZE", other.stat().st_size),
            self.assertRaisesRegex(ValueError, "SHA-256"),
        ):
            check_pdf(other)


if __name__ == "__main__":
    unittest.main()
