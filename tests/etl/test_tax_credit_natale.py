"""Christmas tax credit study: parsing rules and fail-closed checks on the official MiC lists."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import tax_credit_natale as etl  # noqa: E402

SPEC = json.loads((ROOT / "scripts/etl/specs/tax-credit-natale.source.json").read_text(encoding="utf-8"))


def row(year, title, amount, code="", company="X", label="Tax Credit produzione di FILM"):
    return {"year": year, "title": title, "company": company, "code": code, "label": label, "kindLabel": label, "amount": amount}


class ParsingTests(unittest.TestCase):
    def test_title_key_ignores_accents_punctuation_and_case(self) -> None:
        self.assertEqual(etl.title_key("AIUTO! E' NATALE!"), etl.title_key("Aiuto! È Natale!"))
        self.assertEqual(etl.title_key(" Il primo Natale"), "IL PRIMO NATALE")

    def test_italian_amounts(self) -> None:
        self.assertEqual(etl.parse_amount("1.084.044,58"), 1084044.58)
        self.assertEqual(etl.parse_amount("€ 591.784,69"), 591784.69)
        self.assertIsNone(etl.parse_amount("ISTRUTTORIA SU ISTANZA"))

    def test_kind_and_measure_from_the_official_labels(self) -> None:
        self.assertEqual(etl.kind_of("TC2 - Tax Credit produzione di opere WEB"), "web")
        self.assertEqual(etl.kind_of("Tax Credit produzione di opere TV"), "tv")
        self.assertEqual(etl.kind_of("2016 - AUDIOVISIVO"), "tv")
        self.assertEqual(etl.kind_of("Tax Credit Sviluppo di opere audiovisive"), "cinema")
        self.assertEqual(etl.measure_of("D.M. 21.1.2010 (tax credit investitori esterni)"), "investitori esterni")
        self.assertEqual(etl.measure_of("TC2 - Tax Credit distribuzione nazionale di FILM"), "distribuzione")

    def test_swapped_title_and_company_are_restored(self) -> None:
        import re
        keyword, exclude = re.compile(SPEC["keyword"], re.I), re.compile(SPEC["keywordExclude"], re.I)
        fixed = etl.fix_swapped(row(2024, "COLORADO FILM", 1.0, company="NATALE A TUTTI I COSTI"), keyword, exclude)
        self.assertEqual((fixed["title"], fixed["company"]), ("NATALE A TUTTI I COSTI", "COLORADO FILM"))
        # A company called Natalia is not a Christmas title.
        kept = etl.fix_swapped(row(2024, "FILM", 1.0, company="NATALIA SRL"), keyword, exclude)
        self.assertEqual(kept["title"], "FILM")


class RepeatedCreditTests(unittest.TestCase):
    def test_same_request_in_two_lists_counts_once(self) -> None:
        kept, dropped = etl.drop_superseded([
            row(2018, "SUPER VACANZE DI NATALE", 150000, "INTEGRA-DOM-2018-22860-TCDN-00003"),
            row(2019, "SUPER VACANZE DI NATALE", 150000, "INTEGRA-DOM-2018-22860-TCDN-00003"),
        ])
        self.assertEqual([r["year"] for r in kept], [2019])
        self.assertEqual(len(dropped), 1)

    def test_preventive_2018_row_equal_to_another_list_is_dropped(self) -> None:
        kept, dropped = etl.drop_superseded([
            row(2017, "UN NATALE AL SUD", 97536.84, label="D.M. 21.1.2010 (tax credit distribuzione)"),
            row(2018, "UN NATALE AL SUD", 97536.83, "DOM-2018-23068-TCDNPNA-00001"),
        ])
        self.assertEqual([r["year"] for r in kept], [2017])
        self.assertEqual([r["year"] for r in dropped], [2018])

    def test_final_request_replaces_the_preventive_one(self) -> None:
        kept, dropped = etl.drop_superseded([
            row(2018, "NATALE A 5 STELLE", 591784.69, "DOM-2018-28815-TCAVTV-00001"),
            row(2019, "NATALE A 5 STELLE", 591819.67, "INTEGRA-CONS-2018-53317-TCAVTV-00003"),
        ])
        self.assertEqual([r["amount"] for r in kept], [591819.67])
        self.assertEqual([r["amount"] for r in dropped], [591784.69])

    def test_distinct_credits_are_all_kept(self) -> None:
        kept, dropped = etl.drop_superseded([
            row(2022, "CHI HA INCASTRATO BABBO NATALE", 2609444.23, "CONS-2021-143339-TCPF2-00002"),
            row(2022, "CHI HA INCASTRATO BABBO NATALE", 428354.84, "CONS-2021-145197-TCPF2-00002"),
            row(2023, "CHI HA INCASTRATO BABBO NATALE", 710027.86, "DOM-2022-173614-TCDN2-00001"),
        ])
        self.assertEqual(len(kept), 3)
        self.assertEqual(dropped, [])


class FailClosedTests(unittest.TestCase):
    def test_a_changed_list_is_refused(self) -> None:
        spec = json.loads(json.dumps(SPEC))
        spec["artefacts"]["mic2024"]["sha256"] = "0" * 64
        with self.assertRaises((etl.TaxCreditError, FileNotFoundError)):
            etl.read_locked(spec, "mic2024")

    def test_missing_decree_phrase_is_refused(self) -> None:
        with self.assertRaises(etl.TaxCreditError):
            etl.require_phrases("testo senza modifiche", SPEC["rates"]["phrases"])

    def test_company_spellings_share_one_key(self) -> None:
        self.assertEqual(etl.company_key("MEDUSA FILM S.P.A."), etl.company_key("MEDUSA FILM SPA"))
        self.assertEqual(etl.company_key("WARNER BROS. ENTERTAINMENT ITALIA S.R.L. CON UNICO SOCIO"), etl.company_key("WARNER BROS ENTERTAINMENT ITALIA SRL"))
        self.assertNotEqual(etl.company_key("BANCA SELLA SPA"), etl.company_key("BANCA PATRIMONI SELLA & C. S.P.A."))

    def test_extra_title_without_keyword_is_grouped_even_when_swapped(self) -> None:
        spec = json.loads(json.dumps(SPEC))
        rows = [row(2023, title, 1.0) for title in spec["titles"] if title not in spec["extraTitles"]]
        rows += [row(2023, title, 1.0) for title in spec["extraTitles"] if title != "ELF ME"]
        rows.append({"year": 2024, "title": "LUCKY RED", "company": "ELF ME", "code": "", "label": "produzione", "kindLabel": "WEB", "amount": 1.0})
        for meta in spec["titles"].values():
            meta["expectedEur"] = 1.0
        titles = {t["key"]: t for t in etl.christmas_titles(rows, spec)}
        self.assertEqual(titles["ELF ME"]["rows"][0]["company"], "LUCKY RED")

    def test_unreviewed_christmas_title_stops_the_build(self) -> None:
        spec = json.loads(json.dumps(SPEC))
        rows = [row(2023, title, 1.0) for title in spec["titles"]] + [row(2024, "UN NUOVO NATALE", 5.0)]
        with self.assertRaisesRegex(etl.TaxCreditError, "non revisionati"):
            etl.christmas_titles(rows, spec)


@unittest.skipUnless((ROOT / SPEC["artefacts"]["mic2024"]["path"]).exists(), "liste MiC non scaricate")
class OfficialListsTests(unittest.TestCase):
    def test_build_matches_the_reviewed_totals(self) -> None:
        data = etl.build(SPEC)
        self.assertEqual(data["totals"]["titles"], SPEC["expected"]["titles"])
        self.assertAlmostEqual(data["totals"]["creditEur"], SPEC["expected"]["totalEur"], places=2)
        top = data["titles"][0]
        self.assertEqual(top["title"], "Chi ha incastrato Babbo Natale?")
        self.assertAlmostEqual(top["creditEur"], 4047826.93, places=2)
        by_key = {t["key"]: t for t in data["titles"]}
        # Christmas releases without the keyword, as listed in the Grantzy review.
        for key in SPEC["extraTitles"]:
            self.assertIn(key, by_key)
        self.assertEqual(by_key["ELF ME"]["rows"][0]["company"], "LUCKY RED")
        # Grantzy counts a repeated credit twice on two titles: 97.536,83 and 67.574,63 euro.
        diffs = {d["title"]: d["repeatedEur"] for d in data["grantzy"]["differences"]}
        self.assertEqual(diffs, {"Un Natale al Sud": 97536.83, "Super vacanze di Natale": 67574.63})
        self.assertAlmostEqual(sum(b["creditEur"] for b in data["beneficiaries"]), data["totals"]["creditEur"], places=1)
        sectors = {b["name"]: b["sector"] for b in data["beneficiaries"]}
        self.assertEqual(sectors["UNICREDIT SPA"], "banca")
        self.assertEqual(sectors["CASINO' MUNICIPALE DI CAMPIONE D'ITALIA SPA"], "societa_pubblica")
        qualities = [t["boxOffice"]["quality"] for t in data["titles"] if t.get("boxOffice")]
        self.assertEqual(len(qualities), 26)


if __name__ == "__main__":
    unittest.main()
