"""Deficit and bank loans: the ways the yearly comparison can go wrong without a visible error."""

from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import deficit_prestiti as etl  # noqa: E402

SPEC = json.loads((ROOT / "scripts/etl/specs/deficit-prestiti.source.json").read_text(encoding="utf-8"))
OUTPUT = ROOT / SPEC["output"]["path"]


def months(first: str, count: int) -> list[str]:
    year, month = map(int, first.split("-"))
    return [f"{year + (month - 1 + i) // 12}-{(month - 1 + i) % 12 + 1:02d}" for i in range(count)]


def series(key: str, values: dict[str, float]) -> str:
    head = "KEY,TIME_PERIOD,OBS_VALUE,OBS_STATUS,UNIT,UNIT_MULT"
    return "\n".join([head, *(f"{key},{month},{value},A,EUR,6" for month, value in values.items())]) + "\n"


class ReadingTests(unittest.TestCase):
    def test_another_series_or_unit_is_refused(self) -> None:
        # The unadjusted series differs by tens of billions where banks sold bad loans.
        text = series("BSI.M.IT.N.A.A20.A.4.U6.2240.Z01.E", {"2004-01": 1})
        with self.assertRaises(etl.DeficitError):
            etl.read_ecb(text, "BSI.M.IT.N.A.A20T.A.4.U6.2240.Z01.E")
        thousands = series("K", {"2004-01": 1}).replace(",EUR,6", ",EUR,3")
        with self.assertRaises(etl.DeficitError):
            etl.read_ecb(thousands, "K")

    def test_a_missing_month_is_an_error_never_a_zero(self) -> None:
        values = dict.fromkeys(months("2004-01", 12), 10.0)
        self.assertEqual(len(etl.read_ecb(series("K", values), "K")), 12)
        del values["2004-06"]
        with self.assertRaises(etl.DeficitError):
            etl.read_ecb(series("K", values), "K")
        with self.assertRaises(etl.DeficitError):
            etl.read_ecb(series("K", {"2004-01": 1}) + "K,2004-02,,A,EUR,6\n", "K")

    def test_eurostat_cells_follow_their_own_indexes(self) -> None:
        # JSON-stat leaves out empty cells: reading values in order would shift the years.
        cube = {
            "id": ["na_item", "geo", "time"], "size": [2, 1, 3], "value": {"1": -5, "2": -6, "3": 7, "5": 9},
            "dimension": {
                "na_item": {"category": {"index": {"B9": 0, "D41PAY": 1}}},
                "geo": {"category": {"index": {"IT": 0}}},
                "time": {"category": {"index": {"2003": 0, "2004": 1, "2005": 2}}},
            },
        }
        self.assertEqual(etl.read_eurostat(cube, "B9"), {2004: -5, 2005: -6})
        self.assertEqual(etl.read_eurostat(cube, "D41PAY"), {2003: 7, 2005: 9})


class GrowthTests(unittest.TestCase):
    def test_flows_that_do_not_give_the_published_growth_are_refused(self) -> None:
        stock = dict.fromkeys(months("2003-12", 13), 1000.0)
        flow = dict.fromkeys(months("2004-01", 12), 0.0) | {"2004-03": 50.0}
        self.assertAlmostEqual(etl.growth(flow, stock, 2004), 5.0)
        etl.same_growth(flow, stock, {"2004-12": 5.0}, 2004, "prova")
        with self.assertRaises(etl.DeficitError):
            etl.same_growth(flow, stock, {"2004-12": 4.0}, 2004, "prova")


class SnapshotTests(unittest.TestCase):
    def setUp(self) -> None:
        self.data = json.loads(OUTPUT.read_text(encoding="utf-8"))

    def test_committed_snapshot_is_the_declared_one(self) -> None:
        etl.check(SPEC)

    def test_known_years(self) -> None:
        # Read by hand on the sources: Eurostat B9 and D41PAY, sum of the twelve ECB months.
        years = {row[0]: dict(zip(self.data["anni"]["columns"], row, strict=True)) for row in self.data["anni"]["rows"]}
        self.assertEqual(list(years), list(range(2004, 2026)))
        self.assertEqual((years[2007]["deficit"], years[2007]["interessi"]), (21503, 76677))
        self.assertEqual((round(years[2007]["imprese"]), round(years[2007]["famiglie"])), (96642, 50976))
        self.assertEqual(years[2023]["deficit"], 151966)
        self.assertEqual((round(years[2023]["imprese"]), round(years[2023]["famiglie"])), (-24766, -9125))

    def test_an_altered_month_sign_or_year_is_refused(self) -> None:
        def month(data: dict) -> None:
            data["mesi"]["rows"][20][1] += 1000

        def sign(data: dict) -> None:
            data["anni"]["rows"][3][1] *= -1

        def year(data: dict) -> None:
            del data["anni"]["rows"][5]

        for change in (month, sign, year):
            altered = copy.deepcopy(self.data)
            change(altered)
            with self.subTest(change.__name__), self.assertRaises(etl.DeficitError):
                etl.validate(altered)


if __name__ == "__main__":
    unittest.main()
