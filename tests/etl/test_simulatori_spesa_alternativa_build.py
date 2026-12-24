"""Catalogo dei costi di riferimento: un importo sbagliato deve fermare la costruzione."""

from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import simulatori_spesa_alternativa_build as etl  # noqa: E402

CATALOGUE = json.loads(etl.CATALOGUE.read_text(encoding="utf-8"))


class CatalogueTests(unittest.TestCase):
    def broken(self, change) -> None:
        catalogue = copy.deepcopy(CATALOGUE)
        change(catalogue)
        with self.assertRaises(etl.CatalogueError):
            etl.build(catalogue)

    def test_every_division_is_recomputed(self) -> None:
        self.broken(lambda c: c["voci"][1]["costo"].update(euro=6_160_236))
        self.broken(lambda c: c["voci"][-1]["costo"].update(euro=2_125))

    def test_the_central_cost_must_sit_inside_its_range(self) -> None:
        self.broken(lambda c: c["voci"][0]["intervallo"]["max"].update(euro=30_000))

    def test_every_source_exists_and_is_used(self) -> None:
        self.broken(lambda c: c["voci"][0]["fonti"].append("inventata"))
        self.broken(lambda c: c["fonti"].append({**c["fonti"][0], "id": "mai-usata"}))

    def test_an_amount_missing_from_the_page_is_reported(self) -> None:
        self.assertIn("177 euro", etl.source_page("<p>pari a <b>177</b>\n euro</p>".encode(), 1))


if __name__ == "__main__":
    unittest.main()
