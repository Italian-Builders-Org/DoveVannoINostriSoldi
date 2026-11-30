"""Public money for the ex Ilva (issue #890): the checks that stop a wrong or double-counted number.

Behaviour first: every amount is read back from the phrase quoted in its locked
document; paid, repaid, appropriated, Taranto-area, other public and Riva money
stay in separate levels; a ceiling is never summed with a payment; years are
single and within the period; the payload is rebuilt from the real spec.
"""

from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path

import ex_ilva_costi_pubblici as ilva

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/ex-ilva.source.json"


def item(**over: object) -> dict:
    base = {
        "id": "x", "level": "paid", "category": "loans", "year": 2024, "yearLabel": "2024", "euro": 320_000_000,
        "valueText": "320 milioni", "artefact": "a", "page": "p. 1", "phrase": "per 320 milioni di euro",
        "label": "Prestito", "legalBasis": "D.L. 4/2024", "note": "",
    }
    base.update(over)
    return base


class ValueTextTests(unittest.TestCase):
    def test_reads_italian_amounts_in_every_published_form(self) -> None:
        self.assertEqual(ilva.euro_from_text("300 milioni"), 300_000_000)
        self.assertEqual(ilva.euro_from_text("35 mln"), 35_000_000)
        self.assertEqual(ilva.euro_from_text("0,13 milioni"), 130_000)
        self.assertEqual(ilva.euro_from_text("20,83 milioni"), 20_830_000)
        self.assertEqual(ilva.euro_from_text("216.000.000"), 216_000_000)
        self.assertEqual(ilva.euro_from_text("258.896.436,74"), 258_896_436.74)

    def test_refuses_text_without_a_number(self) -> None:
        with self.assertRaises(ilva.ExIlvaError):
            ilva.euro_from_text("milioni")


class ItemTests(unittest.TestCase):
    def test_amount_must_match_the_quoted_text(self) -> None:
        ilva.check_item(item())
        with self.assertRaisesRegex(ilva.ExIlvaError, "importo"):
            ilva.check_item(item(euro=420_000_000))
        with self.assertRaisesRegex(ilva.ExIlvaError, "frase"):
            ilva.check_item(item(valueText="420 milioni"))

    def test_levels_categories_and_years_are_closed_lists(self) -> None:
        with self.assertRaisesRegex(ilva.ExIlvaError, "livello"):
            ilva.check_item(item(level="estimate"))
        with self.assertRaisesRegex(ilva.ExIlvaError, "categoria"):
            ilva.check_item(item(category="gdp"))
        with self.assertRaisesRegex(ilva.ExIlvaError, "anno"):
            ilva.check_item(item(year=1994))
        # Paid and appropriated money needs one year to be drawn by year.
        with self.assertRaisesRegex(ilva.ExIlvaError, "anno"):
            ilva.check_item(item(year=None, yearLabel="2012-2018"))
        ilva.check_item(item(level="territory", category="territory", year=None, yearLabel="2012-2018"))


class TotalsTests(unittest.TestCase):
    ITEMS = [
        item(id="a", euro=300_000_000, year=2015),
        item(id="b", category="equity", euro=400_000_000, year=2021),
        item(id="r", level="repaid", euro=216_000_000, year=2017),
        item(id="c", level="authorized", category="workers", euro=19_000_000, year=2026),
        item(id="d", level="authorized", category="workers", euro=30_000_000, year=2027),
        item(id="t", level="territory", category="territory", euro=45_000_000, year=None, yearLabel="2012-2018"),
        item(id="v", level="riva", category="riva", euro=250_000_000, year=2025),
    ]

    def test_levels_are_never_summed_together(self) -> None:
        totals = ilva.totals(self.ITEMS)
        self.assertEqual(totals["paidEuro"], 700_000_000)
        self.assertEqual(totals["repaidEuro"], 216_000_000)
        self.assertEqual(totals["authorizedEuro"], 49_000_000)
        # Ceilings for future years are shown apart from those up to the observation year.
        self.assertEqual(totals["authorizedThroughEuro"], 19_000_000)
        self.assertNotIn(250_000_000, totals.values())

    def test_by_year_keeps_paid_and_appropriated_apart(self) -> None:
        rows = {row["year"]: row for row in ilva.by_year(self.ITEMS)}
        self.assertEqual(rows[2015]["paid"]["loans"], 300_000_000)
        self.assertEqual(rows[2026]["authorized"]["workers"], 19_000_000)
        self.assertNotIn(2017, rows, "un rimborso non è spesa dell'anno")
        self.assertEqual(sorted(rows), [2015, 2021, 2026, 2027])

    def test_duplicate_ids_are_refused(self) -> None:
        with self.assertRaisesRegex(ilva.ExIlvaError, "duplicat"):
            ilva.totals(self.ITEMS + [item(id="a")])


class ReconciliationTests(unittest.TestCase):
    ITEMS = [item(id="a", euro=300_000_000, year=2015), item(id="b", category="equity", euro=400_000_000, year=2021)]

    def test_published_total_is_rebuilt_from_our_paid_total_and_named_differences(self) -> None:
        spec = {"claimEuro": 1_000_000_000, "steps": [{"id": "x", "label": "Prestito citato dal Governo", "euro": 300_000_000}], "wideClaimEuro": 1_000_000_000, "wideSteps": []}
        out = ilva.reconcile(spec, self.ITEMS)
        self.assertEqual(out["baseEuro"], 700_000_000)
        self.assertEqual(out["claimEuro"], 1_000_000_000)

    def test_wide_estimate_is_the_published_total_plus_its_named_additions(self) -> None:
        spec = {"claimEuro": 1_000_000_000, "steps": [{"id": "x", "label": "Prestito", "euro": 300_000_000}],
                "wideClaimEuro": 2_000_000_000, "wideSteps": [{"id": "cig", "label": "Stima", "euro": 950_000_000, "why": "È una stima"}]}
        self.assertEqual(ilva.reconcile(spec, self.ITEMS)["wideRebuiltEuro"], 1_950_000_000)
        # "About 5 billion" tolerates a rounding, not a missing piece.
        spec["wideSteps"][0]["euro"] = 500_000_000
        with self.assertRaisesRegex(ilva.ExIlvaError, "stima ampia"):
            ilva.reconcile(spec, self.ITEMS)

    def test_a_reconciliation_that_does_not_add_up_is_refused(self) -> None:
        spec = {"claimEuro": 1_100_000_000, "steps": [{"id": "x", "label": "Prestito", "euro": 300_000_000}], "wideClaimEuro": 1_100_000_000, "wideSteps": []}
        with self.assertRaisesRegex(ilva.ExIlvaError, "riconciliazione"):
            ilva.reconcile(spec, self.ITEMS)


def _documents_present() -> bool:
    spec = json.loads(SPEC.read_text(encoding="utf-8"))
    return all((ROOT / entry["path"]).exists() for entry in spec["artefacts"].values())


class SpecTests(unittest.TestCase):
    def test_every_item_matches_its_quote_and_the_totals_hold(self) -> None:
        # Runs without the documents: CI has no cache of the locked files.
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        for row in spec["items"]:
            ilva.check_item(row)
            self.assertIn(row["artefact"], spec["artefacts"], row["id"])
        sums = ilva.totals(spec["items"])
        self.assertEqual(sums["paidEuro"], 2_279_665_698.63)
        self.assertEqual(sums["repaidEuro"], 236_000_000)
        # The published 2,55 billion is rebuilt exactly from our paid total and the named differences.
        self.assertEqual(ilva.reconcile(spec["reconciliation"], spec["items"])["claimEuro"], 2_549_500_000)
        for key, entry in spec["artefacts"].items():
            self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$", key)
            self.assertTrue(entry["url"].startswith("https://"), key)
            path = ROOT / entry["path"]
            if path.exists():
                self.assertEqual(ilva.sha256(path.read_bytes()), entry["sha256"], key)
        self.assertTrue(all(source["url"].startswith("https://") for source in spec["sources"]))

    @unittest.skipUnless(_documents_present(), "documenti bloccati assenti (CI senza cache): verifica delle frasi solo in locale")
    def test_real_spec_builds_and_every_quote_is_in_its_document(self) -> None:
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        data = ilva.build(spec)
        self.assertEqual(data["datasetId"], "ex-ilva-costi-pubblici")
        self.assertEqual(data["totals"]["paidEuro"], 2_279_665_698.63)
        self.assertEqual({row["id"] for row in data["items"]}, {row["id"] for row in spec["items"]})

    @unittest.skipUnless(_documents_present(), "documenti bloccati assenti (CI senza cache)")
    def test_a_changed_document_stops_the_build(self) -> None:
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        broken = copy.deepcopy(spec)
        broken["items"][0]["phrase"] = "una frase che nel decreto non c'è: 300 milioni"
        with self.assertRaisesRegex(Exception, "non trovato"):
            ilva.build(broken)


if __name__ == "__main__":
    unittest.main()
