"""Mobility reports (issue #858): the checks that stop a wrong number.

Behaviour first: a table row is accepted only when its label and its cells are
on the declared page of the pinned PDF; numbers keep the Italian notation
(dot for thousands, comma for decimals); the published variation is compared
with the one computed from the rounded values, and a row whose published
variation does not match must be declared as such, never silently fixed.
"""

from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path

import rapporti_mobilita as rm

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/rapporti-mobilita.source.json"


class NumberTests(unittest.TestCase):
    def test_italian_notation_with_decimals(self) -> None:
        self.assertEqual(rm.parse_number("2.746.984"), (2746984.0, 0))
        self.assertEqual(rm.parse_number("676,8"), (676.8, 1))
        self.assertEqual(rm.parse_number("0,773"), (0.773, 3))
        self.assertEqual(rm.parse_number("-0,17%"), (-0.17, 2))
        self.assertEqual(rm.parse_number("979"), (979.0, 0))

    def test_a_lone_dot_is_a_decimal_point_not_thousands(self) -> None:
        # "6.05" in the survey table: two digits after the dot cannot be thousands.
        self.assertEqual(rm.parse_number("6.05"), (6.05, 2))

    def test_rejects_text_that_is_not_a_number(self) -> None:
        for text in ("", "n.d.", "1,2,3", "12.34.5"):
            with self.assertRaises(rm.RapportoError, msg=text):
                rm.parse_number(text)

    def test_cells_are_current_previous_and_published_change(self) -> None:
        cells = rm.parse_cells("1.122.736 1.034.900 8,5%")
        self.assertEqual(cells["current"], 1122736)
        self.assertEqual(cells["previous"], 1034900)
        self.assertEqual(cells["publishedChangePct"], 8.5)
        with self.assertRaises(rm.RapportoError):
            rm.parse_cells("1.122.736 8,5%")
        with self.assertRaises(rm.RapportoError):
            rm.parse_cells("1.122.736 1.034.900 8,5")


class VariationTests(unittest.TestCase):
    def test_published_change_within_rounding_is_consistent(self) -> None:
        # Linea C: 15,8 against 13,5 gives 17,0%, published 16,9%: the inputs are rounded.
        self.assertTrue(rm.change_consistent(rm.parse_cells("15,8 13,5 16,9%")))
        self.assertTrue(rm.change_consistent(rm.parse_cells("134 154 -13,0%")))

    def test_published_change_outside_rounding_is_not(self) -> None:
        # Population of Rome: the values give -0,28%, the table prints -0,17%.
        self.assertFalse(rm.change_consistent(rm.parse_cells("2.746.984 2.754.719 -0,17%")))
        self.assertFalse(rm.change_consistent(rm.parse_cells("100 90 5,0%")))

    def test_computed_change_is_rounded_to_one_decimal(self) -> None:
        self.assertEqual(rm.computed_change(rm.parse_cells("2.746.984 2.754.719 -0,17%")), -0.3)
        self.assertEqual(rm.computed_change(rm.parse_cells("134 154 -13,0%")), -13.0)


class RowTests(unittest.TestCase):
    PAGE = "IL CONFRONTO 2024 2023 Var.% N° morti (totali) 134 154 -13,0% N° feriti (totali) 17.195 16.023 7,3%"

    def table(self, **row: object) -> dict:
        base = {"label": "N° morti (totali)", "cells": "134 154 -13,0%"}
        base.update(row)
        return {"id": "effetti", "section": "05", "title": "t", "pdfPage": 142, "currentYear": 2024, "baseYear": 2023, "heading": "IL CONFRONTO", "rows": [base]}

    def test_row_on_the_page_is_read(self) -> None:
        out = rm.read_table(self.table(), self.PAGE)
        self.assertEqual(out["rows"][0]["id"], "n-morti-totali")
        self.assertEqual(out["rows"][0]["current"], 134)
        self.assertTrue(out["rows"][0]["changeConsistent"])

    def test_row_missing_from_the_page_stops_the_build(self) -> None:
        with self.assertRaises(rm.RapportoError):
            rm.read_table(self.table(cells="134 150 -13,0%"), self.PAGE)
        with self.assertRaises(rm.RapportoError):
            rm.read_table(self.table(label="N° morti (pedoni)"), self.PAGE)

    def test_undeclared_mismatch_stops_and_declared_one_is_kept(self) -> None:
        page = "IL CONFRONTO Popolazione 2.746.984 2.754.719 -0,17%"
        table = self.table(label="Popolazione", cells="2.746.984 2.754.719 -0,17%")
        with self.assertRaises(rm.RapportoError):
            rm.read_table(table, page)
        table["rows"][0]["publishedChangeMismatch"] = True
        row = rm.read_table(table, page)["rows"][0]
        self.assertFalse(row["changeConsistent"])
        self.assertEqual(row["computedChangePct"], -0.3)
        # A declared mismatch that is in fact consistent is a stale spec.
        with self.assertRaises(rm.RapportoError):
            rm.read_table(self.table(publishedChangeMismatch=True), self.PAGE)

    def test_duplicate_row_ids_are_refused(self) -> None:
        table = self.table()
        table["rows"].append(dict(table["rows"][0]))
        with self.assertRaises(rm.RapportoError):
            rm.read_table(table, self.PAGE)


class HighlightTests(unittest.TestCase):
    def test_value_must_be_inside_its_quote_and_quote_on_the_page(self) -> None:
        item = {"id": "x", "valueText": "31,4%", "phrase": "opera in smart working il 31,4% circa dei residenti", "page": 9}
        rm.check_quote(item, "Resta elevata la quota (opera in smart  working il 31,4%\ncirca dei residenti)")
        with self.assertRaises(rm.RapportoError):
            rm.check_quote({**item, "valueText": "32%"}, item["phrase"])
        with self.assertRaises(rm.RapportoError):
            rm.check_quote(item, "opera in smart working il 30% circa dei residenti")


class SpecTests(unittest.TestCase):
    def test_spec_declares_every_section_and_a_https_source(self) -> None:
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        report = spec["reports"][0]
        self.assertEqual([s["id"] for s in report["sections"]], ["01", "02", "03", "04", "05", "06"])
        self.assertLessEqual({t["section"] for t in report["tables"]}, {s["id"] for s in report["sections"]})
        for source in spec["sources"]:
            self.assertTrue(source["url"].startswith("https://"))
        self.assertTrue(spec["artefacts"][report["artefact"]]["url"].startswith("https://"))

    def test_build_with_pages_from_a_stub_reader(self) -> None:
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        report = spec["reports"][0]
        pages: dict[int, str] = {}
        for table in report["tables"]:
            pages[table["pdfPage"]] = pages.get(table["pdfPage"], "") + " " + table["heading"] + " " + " ".join(f"{r['label']} {r['cells']}" for r in table["rows"]) + " " + table.get("note", "")
        for section in report["sections"]:
            pages[section["anchorPage"]] = pages.get(section["anchorPage"], "") + " " + section["anchorPhrase"]
        for item in report["highlights"] + report["identity"]:
            pages[item["page"]] = pages.get(item["page"], "") + " " + item["phrase"]
        data = rm.build(spec, lambda key, page: pages.get(page, ""))
        out = data["reports"][0]
        self.assertEqual(out["id"], "roma-2025")
        self.assertEqual(out["pdf"]["pages"], 184)
        self.assertEqual(sum(len(t["rows"]) for t in out["tables"]), 72)
        deaths = next(r for t in out["tables"] for r in t["rows"] if r["id"] == "n-morti-totali")
        self.assertEqual((deaths["current"], deaths["previous"], deaths["publishedChangePct"]), (134, 154, -13.0))
        self.assertEqual(sum(not r["changeConsistent"] for t in out["tables"] for r in t["rows"]), 3)

        broken = copy.deepcopy(spec)
        broken["reports"][0]["highlights"][0]["page"] = 11
        with self.assertRaises(rm.RapportoError):
            rm.build(broken, lambda key, page: pages.get(page, ""))


if __name__ == "__main__":
    unittest.main()
