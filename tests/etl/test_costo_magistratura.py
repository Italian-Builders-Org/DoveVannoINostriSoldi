"""Cost of the judiciary: readers of the RGS files and the checks that stop a wrong number.

Behaviour first: averages by type are sums of the published components, staff
by type must add up to the comparto total of the Annuario, the cost summed from
the open data must match the Annuario, and every quoted figure must be in its
pinned document.
"""

from __future__ import annotations

import json
import unittest
from pathlib import Path

import costo_magistratura as cm

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/magistratura.source.json"

PAY = """ISTITUZIONE;CONTRATTO;CATEGORIA;STIPENDIO;RIA;TREDICESIMA;STRAORDINARIO;INDENNITA_FISSE;ALTRE_ACCESSORIE
M8652;MGOR;G1;85138,5;42460,42;10676,82;0;15880,08;244,7
OC9829;CSTA;G1;92342,03;55234,05;12057,63;0;25024,73;3855,89
X1;ALTR;G1;1;1;1;1;1;1
"""
STAFF = """ISTITUZIONE;CONTRATTO;CATEGORIA;QUALIFICA;PERSONALE_TEMPO_PIENO_UOMINI;PERSONALE_TEMPO_PIENO_DONNE;PART_TIME_INF50%_UOMINI;PART_TIME_INF50%_DONNE;PART_TIME_SUP50%_UOMINI;PART_TIME_SUP50%_DONNE
M8652;MGOR;G1;A;900;1600;0;0;0;0
M8652;MGOR;G1;B;100;150;1;2;0;0
OC9829;CSTA;G1;A;30;20;0;0;0;0
"""
COST = """ISTITUZIONE;CONTRATTO;VOCE_SPESA;TOTALE_SPESA
M8652;MGOR;A015;1000000
M8652;MGOR;P055;400000,5
OC9829;CSTA;A015;200000
X1;ALTR;A015;999
"""


class OpenDataTests(unittest.TestCase):
    def test_average_pay_is_the_sum_of_the_published_components(self) -> None:
        pay = cm.average_pay(cm.parse_csv(PAY), ["MGOR", "CSTA"])
        self.assertAlmostEqual(pay["MGOR"]["total"], 154400.52, places=2)
        self.assertAlmostEqual(pay["MGOR"]["base"], 85138.5 + 42460.42 + 10676.82, places=2)
        self.assertAlmostEqual(pay["MGOR"]["accessory"], 15880.08 + 244.7, places=2)
        self.assertNotIn("ALTR", pay)

    def test_average_pay_refuses_two_rows_for_the_same_type(self) -> None:
        with self.assertRaisesRegex(cm.MagistraturaError, "MGOR"):
            cm.average_pay(cm.parse_csv(PAY + "M9999;MGOR;G1;1;1;1;1;1;1\n"), ["MGOR"])

    def test_staff_by_type_and_gender(self) -> None:
        staff = cm.staff(cm.parse_csv(STAFF), ["MGOR", "CSTA"])
        self.assertEqual(staff["MGOR"], {"men": 1001, "women": 1752, "total": 2753})
        self.assertEqual(staff["CSTA"]["total"], 50)

    def test_cost_by_type_in_millions(self) -> None:
        cost = cm.labour_cost(cm.parse_csv(COST), ["MGOR", "CSTA"])
        self.assertAlmostEqual(cost["MGOR"], 1.4000005, places=6)
        self.assertAlmostEqual(cost["CSTA"], 0.2, places=6)

    def test_reconcile_stops_when_types_do_not_add_up_to_the_comparto(self) -> None:
        cm.reconcile("personale", 11224, 11224, 0)
        with self.assertRaisesRegex(cm.MagistraturaError, "personale"):
            cm.reconcile("personale", 11224, 11200, 0)
        cm.reconcile("costo", 2455.22, 2455.2249, 0.05)


class AnnuarioTests(unittest.TestCase):
    def test_row_reads_three_years_per_block(self) -> None:
        header = [None, None, 2022, 2023, 2024, 2022, 2023, 2024, 2022, 2023, 2024]
        row = ["PERSONALE IN REGIME DI DIRITTO PUBBLICO", "MAGISTRATURA", 130666.35, 133407.12, 140296.26, 17201.07, 19090.48, 18028.95, 147867.43, 152497.6, 158325.21, None]
        out = cm.annuario_blocks([["x"], header, row], ["base", "accessory", "total"])
        self.assertEqual([r["year"] for r in out], [2022, 2023, 2024])
        self.assertEqual(out[2], {"year": 2024, "base": 140296.26, "accessory": 18028.95, "total": 158325.21})

    def test_row_must_exist_once(self) -> None:
        with self.assertRaisesRegex(cm.MagistraturaError, "MAGISTRATURA"):
            cm.annuario_blocks([[None, None, 2022, 2023, 2024]], ["total"])

    def test_pay_total_must_be_base_plus_accessory(self) -> None:
        with self.assertRaisesRegex(cm.MagistraturaError, "retribuzione"):
            cm.check_pay_rows([{"year": 2024, "base": 100.0, "accessory": 10.0, "total": 150.0}])


class ClaimTests(unittest.TestCase):
    def test_closest_year_to_a_claimed_figure(self) -> None:
        series = [{"year": 2018, "total": 137341}, {"year": 2019, "total": 137697}, {"year": 2024, "total": 158325}]
        self.assertEqual(cm.closest(series, 138000)["year"], 2019)


class SpecTests(unittest.TestCase):
    def test_every_fact_quotes_its_value_and_a_known_artefact(self) -> None:
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        for fact in spec["facts"]:
            self.assertIn(cm.compact(fact["valueText"]), cm.compact(fact["phrase"]), fact["id"])
            self.assertIn(fact["artefact"], spec["artefacts"], fact["id"])
        for key, entry in spec["artefacts"].items():
            self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$", key)
            self.assertTrue(entry["url"].startswith("https://"), key)
            path = ROOT / entry["path"]
            # CI has no cache: the lock is still checked whenever the file is here.
            if path.exists():
                self.assertEqual(cm.sha256(path.read_bytes()), entry["sha256"], key)
        self.assertTrue(all(source["url"].startswith("https://") for source in spec["sources"]))


if __name__ == "__main__":
    unittest.main()
