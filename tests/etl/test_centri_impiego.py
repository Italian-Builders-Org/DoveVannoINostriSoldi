"""Job centres: the ways a transcribed table can say something its document does not."""

from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import centri_impiego as etl  # noqa: E402

SPEC = json.loads(etl.DEFAULT_SPEC.read_text(encoding="utf-8"))
OUTPUT = ROOT / SPEC["output"]["path"]


def table(rows: list[list[str | None]], total: list[str] | None, tolerance: str = "0") -> dict:
    return {"columns": ["regione", "valore"], "unit": "euro", "rows": rows, "total": total, "tolerance": tolerance}


class ReadingTests(unittest.TestCase):
    def test_rows_that_do_not_give_the_printed_total_are_refused(self) -> None:
        rows = [["Lazio", "10.50"], ["Molise", "1"]]
        self.assertEqual(etl.read_table("t", table(rows, ["11.50"])), {"valore": {"Lazio": 1050, "Molise": 100}})
        with self.assertRaises(etl.CentriError):
            etl.read_table("t", table(rows, ["11.51"]))

    def test_a_cell_the_source_leaves_out_is_null_never_zero(self) -> None:
        read = etl.read_table("t", table([["Lazio", "5"], ["P.A. Trento", None]], ["5"]))
        self.assertIsNone(read["valore"]["P.A. Trento"])

    def test_unknown_or_repeated_regions_and_unreadable_figures_are_refused(self) -> None:
        for rows in ([["Trentino", "5"]], [["Lazio", "5"], ["Lazio", "5"]], [["Lazio", "1.234,5"]], [["Lazio", "1.005"]]):
            with self.subTest(rows=rows), self.assertRaises(etl.CentriError):
                etl.read_table("t", table(rows, None))

    def test_printed_forms_of_a_figure(self) -> None:
        self.assertIn("37.861.155,70", etl.printed("37861155.70"))
        self.assertNotIn("37.861.155", etl.printed("37861155.70"))
        self.assertIn("716", etl.printed("716"))

    def test_an_unknown_implementer_stops_the_payments(self) -> None:
        self.assertEqual(etl.region_of("REGIONE SICILIANA"), "Sicilia")
        self.assertEqual(etl.region_of("REGIONE LAZIO"), "Lazio")
        with self.assertRaises(etl.CentriError):
            etl.region_of("COMUNE DI ROMA")


class SnapshotTests(unittest.TestCase):
    def setUp(self) -> None:
        self.data = json.loads(OUTPUT.read_text(encoding="utf-8"))
        self.columns = self.data["regioni"]["columns"]

    def test_committed_file_is_the_one_the_spec_produces(self) -> None:
        etl.check(SPEC)

    def test_pnrr_payments_come_from_the_corpus(self) -> None:
        paid = etl.pnrr_payments(SPEC["corpus"])
        self.assertEqual(sum(paid.values()), 22_804_223_939)
        self.assertNotIn("P.A. Trento", paid)

    def test_figures_read_by_hand_on_the_documents(self) -> None:
        total = dict(zip(self.columns, self.data["regioni"]["totals"], strict=True))
        self.assertEqual((total["potNazionali"], total["potPnrr"]), (47_030_000_000, 48_151_791_302))
        self.assertEqual(total["golAssegnate"] // 10_000_000_00, 434)
        self.assertEqual((total["presiInCarico"], total["beneficiari"], total["formati"]), (5_190_888, 3_875_199, 1_057_277))
        self.assertEqual((total["posti"], total["assunti2022"], total["assunti2023"]), (11_535, 4_327, 5_548))
        self.assertEqual((total["baseOccupati"], total["occupati"]), (4_822_823, 2_028_495))

    def test_the_declared_units_are_the_real_ones(self) -> None:
        self.assertIn("importi sotto nazionali in euro", self.data["unita"])
        total = dict(zip(self.columns, self.data["regioni"]["totals"], strict=True))
        national = self.data["nazionali"]
        pot = float(national["potenziamentoNazionale"]["euro"]) - float(national["potenziamentoPnrrInEssere"])
        self.assertEqual(round(pot * 100), total["potNazionali"])

    def test_an_altered_file_is_refused(self) -> None:
        def cell(region: int, column: str, value: object):
            return lambda data: data["regioni"]["rows"][region].__setitem__(self.columns.index(column), value)

        changes = {
            "totale": cell(3, "golSpesa", 1),
            "ordine": lambda data: data["regioni"]["rows"].reverse(),
            "regione mancante": lambda data: data["regioni"]["rows"].pop(),
            "percentuali": cell(0, "quota2025", 50.0),
            "fonte": lambda data: data["fonti"][0].update(url="http://esempio.it"),
        }
        for name, change in changes.items():
            altered = copy.deepcopy(self.data)
            change(altered)
            with self.subTest(name), self.assertRaises(etl.CentriError):
                etl.validate(altered)

    def test_a_part_larger_than_its_whole_is_refused(self) -> None:
        altered = copy.deepcopy(self.data)
        at, whole = self.columns.index("occupati"), self.columns.index("baseOccupati")
        row = altered["regioni"]["rows"][0]
        extra = row[whole] + 1 - row[at]
        row[at] += extra
        altered["regioni"]["totals"][at] += extra
        with self.assertRaisesRegex(etl.CentriError, "supera"):
            etl.validate(altered)


if __name__ == "__main__":
    unittest.main()
