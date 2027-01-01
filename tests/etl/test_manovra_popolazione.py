"""Residents used by the per-capita view of the 2027 budget pages."""

import copy
import unittest

import manovra_popolazione as etl

COLUMNS = ["istatCode", "regionCode", "residentPopulation", "populationYear"]


def register():
    rows = [[f"{i:03d}001", f"{i:02d}", 100 * i, 2024] for i in range(1, 21)]
    return {"columns": COLUMNS, "years": [{"municipalities": 20, "rows": rows, "provenance": {"dimension": {"url": "https://example.test", "sha256": "0" * 64}}}]}


class PopulationTest(unittest.TestCase):
    def test_totals_come_from_every_comune_not_only_the_used_ones(self):
        data = etl.build(register(), {"001001": "01"}, "f" * 64)
        self.assertEqual(data["comuni"], {"001001": 100})
        self.assertEqual(data["italia"], 100 * sum(range(1, 21)))
        self.assertEqual(data["anno"], 2024)

    def test_refuses_a_denominator_that_would_give_a_wrong_number(self):
        cases = {
            "zero residents": lambda r: r["years"][0]["rows"][0].__setitem__(2, 0),
            "missing residents": lambda r: r["years"][0]["rows"][0].__setitem__(2, None),
            "two years mixed": lambda r: r["years"][0]["rows"][0].__setitem__(3, 2023),
            "comune gone from the register": lambda r: r["years"][0]["rows"][0].__setitem__(0, "999999"),
            "comune in another region": lambda r: r["years"][0]["rows"][0].__setitem__(1, "02"),
            "comune repeated": lambda r: r["years"][0]["rows"][1].__setitem__(0, "001001"),
            "register cut short": lambda r: r["years"][0]["rows"].pop(),
        }
        for name, change in cases.items():
            with self.subTest(name):
                broken = copy.deepcopy(register())
                change(broken)
                with self.assertRaises(etl.PopulationError):
                    etl.build(broken, {"001001": "01"}, "f" * 64)

    def test_the_committed_extract_is_the_register(self):
        self.assertEqual(etl.OUTPUT.read_text(encoding="utf-8"), etl.rebuild())


if __name__ == "__main__":
    unittest.main()
