"""Manovra 2027 in numeri: the checks that stop a wrong, misread or double-counted number.

Behaviour first: every value is read back from the text quoted in its locked
Camera dossier; table cells are compared with the typed numbers and with the
published totals; a table that no longer adds up stops the build; a year the
dossier does not state stays null and is never shown as zero.
"""

from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path

import manovra_2027_riepilogo as m27

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/manovra-2027.source.json"


def load_spec() -> dict:
    return json.loads(SPEC.read_text(encoding="utf-8"))


class NumberTests(unittest.TestCase):
    def test_reads_every_italian_form_used_by_the_dossiers(self) -> None:
        self.assertEqual(m27.number("797.275"), 797275)
        self.assertEqual(m27.number("−132.380"), -132380)
        self.assertEqual(m27.number("+7.596,7"), 7596.7)
        self.assertEqual(m27.number("-340,3 milioni"), -340.3)
        self.assertEqual(m27.number("1%"), 1)

    def test_amounts_in_billions_become_millions(self) -> None:
        self.assertEqual(m27.millions("2,4 miliardi"), 2400)
        self.assertEqual(m27.millions("1 miliardo"), 1000)
        self.assertEqual(m27.millions("18,483 miliardi"), 18483)
        self.assertEqual(m27.millions("1198,2 milioni"), 1198.2)
        self.assertEqual(m27.millions("196,7"), 196.7)

    def test_refuses_text_without_a_number(self) -> None:
        with self.assertRaises(m27.ManovraError):
            m27.number("milioni")


class SeriesTests(unittest.TestCase):
    BASE = {"id": "deficit", "group": "conti", "label": "Deficit", "unit": "pct", "artefact": "sintesi", "page": "p. 7",
            "phrase": "dal −2,9% del PIL nel 2026, al −3,4% nel 2027",
            "points": [{"year": 2026, "value": -2.9, "text": "−2,9%"}, {"year": 2027, "value": -3.4, "text": "−3,4%"}]}

    def test_value_must_match_its_quoted_text(self) -> None:
        m27.check_series(self.BASE)
        wrong = copy.deepcopy(self.BASE)
        wrong["points"][1]["value"] = -3.2
        with self.assertRaisesRegex(m27.ManovraError, "valore"):
            m27.check_series(wrong)

    def test_a_sign_written_in_the_text_is_binding(self) -> None:
        wrong = copy.deepcopy(self.BASE)
        wrong["points"][0]["value"] = 2.9
        with self.assertRaisesRegex(m27.ManovraError, "valore"):
            m27.check_series(wrong)

    def test_text_must_be_inside_the_phrase(self) -> None:
        wrong = copy.deepcopy(self.BASE)
        wrong["points"][1]["text"] = "−3,9%"
        wrong["points"][1]["value"] = -3.9
        with self.assertRaisesRegex(m27.ManovraError, "frase"):
            m27.check_series(wrong)

    def test_years_and_units_are_closed_lists(self) -> None:
        wrong = copy.deepcopy(self.BASE)
        wrong["points"][0]["year"] = 2035
        with self.assertRaisesRegex(m27.ManovraError, "anno"):
            m27.check_series(wrong)
        wrong = copy.deepcopy(self.BASE)
        wrong["unit"] = "euro"
        with self.assertRaisesRegex(m27.ManovraError, "unità"):
            m27.check_series(wrong)


class TableTests(unittest.TestCase):
    def test_cell_text_must_carry_the_typed_numbers(self) -> None:
        m27.check_cells({"id": "irpef", "text": "262.597 −4.327"}, [262597, -4327])
        with self.assertRaisesRegex(m27.ManovraError, "cella"):
            m27.check_cells({"id": "irpef", "text": "262.597 −4.327"}, [262597, 4327])

    def test_the_published_percentage_must_follow_from_the_numbers(self) -> None:
        m27.check_cells({"id": "M11", "text": "55.238 −17.154 (−31,1%)"}, [55238, -17154], pct_of=(1, 0))
        with self.assertRaisesRegex(m27.ManovraError, "percentuale"):
            m27.check_cells({"id": "M11", "text": "55.238 −17.154 (−21,1%)"}, [55238, -17154], pct_of=(1, 0))

    def test_entrate_rebuild_the_final_revenue_and_the_parents(self) -> None:
        rows = [
            {"id": "a", "parent": None, "blv": 100, "ddl": 5}, {"id": "b", "parent": None, "blv": 50, "ddl": 0},
            {"id": "a1", "parent": "a", "blv": 60, "ddl": 2}, {"id": "a2", "parent": "a", "blv": 40, "ddl": 3},
        ]
        out = m27.reconcile_entrate(rows, 155)
        self.assertEqual(out["rebuilt"], 155)
        with self.assertRaisesRegex(m27.ManovraError, "entrate finali"):
            m27.reconcile_entrate(rows, 165)
        broken = copy.deepcopy(rows)
        broken[2]["blv"] = 70
        with self.assertRaisesRegex(m27.ManovraError, "voci di a"):
            m27.reconcile_entrate(broken, 155)

    def test_missions_sum_once_and_never_count_the_di_cui_rows(self) -> None:
        rows = [{"id": "M1", "parent": None, "lv": 100, "ddl": 10}, {"id": "M1-dc1", "parent": "M1", "lv": 40, "ddl": 1},
                {"id": "M2", "parent": None, "lv": 50, "ddl": -5}]
        self.assertEqual(m27.reconcile_missioni(rows, 155)["rebuilt"], 155)
        with self.assertRaisesRegex(m27.ManovraError, "missioni"):
            m27.reconcile_missioni(rows, 196)
        broken = copy.deepcopy(rows)
        broken[1]["lv"] = 140
        with self.assertRaisesRegex(m27.ManovraError, "di cui"):
            m27.reconcile_missioni(broken, 155)

    def test_ministry_rows_add_up_exactly_and_to_the_total(self) -> None:
        rows = [{"id": "a", "blv": 100, "ddl": -10, "total": 90}, {"id": "b", "blv": 50, "ddl": 5, "total": 55}]
        m27.reconcile_ministeri(rows, {"blv": 150, "ddl": -5, "total": 145})
        broken = copy.deepcopy(rows)
        broken[0]["total"] = 91
        with self.assertRaisesRegex(m27.ManovraError, "a:"):
            m27.reconcile_ministeri(broken, {"blv": 150, "ddl": -5, "total": 145})
        with self.assertRaisesRegex(m27.ManovraError, "spese finali"):
            m27.reconcile_ministeri(rows, {"blv": 170, "ddl": -5, "total": 165})


class MultiYearTests(unittest.TestCase):
    ROW = {"id": "irpef", "area": "famiglie", "label": "IRPEF", "ref": "art. 9", "page": "p. 3", "note": "",
           "phrase": "pari a 1.166 milioni di euro per l'anno 2027, 495,7 milioni di euro nel 2028",
           "years": [{"year": 2027, "mln": -1166, "text": "1.166 milioni"}, {"year": 2028, "mln": -495.7, "text": "495,7 milioni"},
                     {"year": 2029, "mln": None, "text": None}]}

    def test_amount_matches_text_and_a_missing_year_stays_null(self) -> None:
        out = m27.check_multi_year(self.ROW)
        self.assertIsNone(out["years"][2]["mln"])
        wrong = copy.deepcopy(self.ROW)
        wrong["years"][1]["mln"] = -595.7
        with self.assertRaisesRegex(m27.ManovraError, "importo"):
            m27.check_multi_year(wrong)

    def test_a_null_year_cannot_hide_a_value(self) -> None:
        wrong = copy.deepcopy(self.ROW)
        wrong["years"][2] = {"year": 2029, "mln": None, "text": "212 milioni"}
        with self.assertRaisesRegex(m27.ManovraError, "null"):
            m27.check_multi_year(wrong)

    def test_area_is_a_closed_list(self) -> None:
        wrong = copy.deepcopy(self.ROW)
        wrong["area"] = "varie"
        with self.assertRaisesRegex(m27.ManovraError, "area"):
            m27.check_multi_year(wrong)


def _documents_present() -> bool:
    return all((ROOT / entry["path"]).exists() for entry in load_spec()["artefacts"].values())


class SpecTests(unittest.TestCase):
    def test_real_spec_checks_and_reconciles_without_the_documents(self) -> None:
        # Runs in CI, which has no cache of the locked files.
        spec = load_spec()
        data = m27.check_spec(spec)
        rec = data["reconciliation"]
        self.assertEqual(rec["entrate"]["rebuilt"], 797275)
        self.assertEqual(rec["missioni"]["rebuilt"], 1222275)
        self.assertEqual(rec["sezioni"]["manovra"], 2297.6)
        self.assertEqual(rec["sezioni"]["conEffettiIndotti"], 3163.6)
        self.assertEqual(rec["saldo"], -132380)
        self.assertEqual(len(data["missioni"]), 39)
        self.assertEqual(sum(1 for row in data["missioni"] if row["parent"] is None), 34)
        for key, entry in spec["artefacts"].items():
            self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$", key)
            self.assertTrue(entry["url"].startswith("https://"), key)

    @unittest.skipUnless(_documents_present(), "documenti bloccati assenti (CI senza cache): verifica delle frasi solo in locale")
    def test_every_quote_is_in_its_locked_document(self) -> None:
        data = m27.build(load_spec())
        self.assertEqual(data["datasetId"], "manovra-2027-riepilogo")
        self.assertEqual(len(data["pluriennali"]), 40)

    @unittest.skipUnless(_documents_present(), "documenti bloccati assenti (CI senza cache)")
    def test_a_changed_cell_stops_the_build(self) -> None:
        spec = load_spec()
        broken = copy.deepcopy(spec)
        # Typed number, cell text and phrase changed together: only the document can catch it.
        row = next(r for r in broken["pluriennali"]["rows"] if r["id"] == "irpef")
        row["years"][0].update({"mln": -1167, "text": "1.167 milioni"})
        row["phrase"] = row["phrase"].replace("1.166", "1.167")
        with self.assertRaisesRegex(Exception, "non trovato"):
            m27.build(broken)


if __name__ == "__main__":
    unittest.main()
