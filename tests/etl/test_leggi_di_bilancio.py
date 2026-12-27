"""Commi and references of the ten budget laws: what would silently change the counts."""

from __future__ import annotations

import json
import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import leggi_di_bilancio as M  # noqa: E402

BUDGETS = {"190/2014": 2015, "296/2006": 2007, "232/2016": 2017, "205/2017": 2018, "160/2019": 2020, "207/2024": 2025}


def law(*articles: str) -> ET.Element:
    body = "".join(f"<article><num>Art. {i}.</num>{content}</article>" for i, content in enumerate(articles, 1))
    return ET.fromstring(f'<akomaNtoso xmlns="{M.AKN[1:-1]}"><act><body>{body}</body></act></akomaNtoso>')


def comma(number: str, text: str) -> str:
    return f"<paragraph><num>{number}</num><content><p>{text}</p></content></paragraph>"


class ReadingTests(unittest.TestCase):
    def test_commi_swallowed_by_the_previous_one_are_split_at_their_number(self) -> None:
        # Laws 207/2024 and 199/2025: the numbers are in the text, the markup misses them.
        root = law(comma("1.", "Primo. 2. Secondo, con 3 euro. 3. Terzo.") + comma("4.", "Quarto."))
        self.assertEqual([(a, n) for a, n, _ in M.read_law(root)], [(1, 1), (1, 2), (1, 3), (1, 4)])
        self.assertEqual(M.plain(M.read_law(root)[1][2]), "2. Secondo, con 3 euro.")

    def test_a_missing_comma_stops_the_build(self) -> None:
        with self.assertRaisesRegex(M.BudgetLawError, "comma 2"):
            M.read_law(law(comma("1.", "Primo.") + comma("3.", "Terzo.")))

    def test_the_heading_of_an_article_is_not_a_comma(self) -> None:
        root = law(comma("1.", "Primo."), comma("", "(Stato di previsione)") + comma("1.", "Uno.") + comma("2.", "Due."), comma("", "Entrata in vigore."))
        self.assertEqual([(a, n) for a, n, _ in M.read_law(root)], [(1, 1), (2, 1), (2, 2), (3, 1)])

    def test_unnumbered_text_between_commi_is_refused(self) -> None:
        with self.assertRaises(M.BudgetLawError):
            M.read_law(law(comma("1.", "Primo.") + comma("", "AGGIORNAMENTO") + comma("2.", "Secondo.")))


class ReferenceTests(unittest.TestCase):
    def read(self, text: str) -> dict:
        return M.references(text, BUDGETS)

    def test_a_law_named_twice_in_a_comma_is_one_recall(self) -> None:
        found = self.read("All'articolo 1, comma 5, della legge 11 dicembre 2016, n. 232, si applica l'articolo 1, comma 6, della citata legge n. 232 del 2016.")
        self.assertEqual(set(found), {2017})
        self.assertEqual(found[2017]["bersagli"], {("1", "5"), ("1", "6")})

    def test_lists_ranges_and_both_word_orders_give_every_target(self) -> None:
        found = self.read("Sono abrogati i commi da 44 a 46 e 222-quater dell'articolo 2 della legge 27 dicembre 2019, n. 160.")
        self.assertEqual(found[2020]["bersagli"], {("2", "44"), ("2", "45"), ("2", "46"), ("2", "222-quater")})
        found = self.read("in deroga all'articolo 1, commi 557, 557-quater e 562, della legge 27 dicembre 2006, n. 296, e successive.")
        self.assertEqual(found[2007]["bersagli"], {("1", "557"), ("1", "557-quater"), ("1", "562")})

    def test_the_details_of_a_comma_do_not_hide_it_and_internal_commi_stay_out(self) -> None:
        found = self.read("Le finalita' dei commi 515 e 516, dopo il comma 179, alinea, lettere a) e c), secondo periodo, dell'articolo 1 della legge 11 dicembre 2016, n. 232, restano.")
        self.assertEqual(found[2017]["bersagli"], {("1", "179")})

    def test_commi_named_after_the_law_they_amend(self) -> None:
        text = (
            "All'articolo 1 della legge 27 dicembre 2019, n. 160, sono apportate le seguenti modificazioni: a) al comma 366, le parole: «comma 9» sono soppresse; "
            "b) i commi 370 e 371 sono abrogati; c) dopo il comma 372, in coerenza con l'articolo 5, comma 8, del decreto-legge n. 1 del 2020, è inserito il seguente: «372-bis. Testo»."
        )
        self.assertEqual({c for _, c in self.read(text)[2020]["bersagli"]}, {"366", "370", "371", "372"})

    def test_a_decree_with_the_same_number_is_not_a_budget_law(self) -> None:
        self.assertEqual(self.read("ai sensi del decreto legislativo 3 maggio 2016, n. 232, e del decreto n. 205 del 2017."), {})

    def test_a_marked_link_counts_even_when_the_words_are_unusual(self) -> None:
        href = "/akn/it/act/legge/stato/2017-12-27/205/!main#art_1-com516"
        root = law(f'<paragraph><num>1.</num><content><p>Vedi <ref href="{href}">comma 516 della manovra</ref>.</p></content></paragraph>')
        found = M.references(M.read_law(root)[0][2], BUDGETS)
        self.assertEqual(found[2018]["bersagli"], {("1", "516")})
        self.assertFalse(found[2018]["testo"])

    def test_words_written_into_another_law_are_recalled_but_do_nothing(self) -> None:
        found = self.read("All'articolo 3 del decreto-legge n. 5 del 2020 sono aggiunte le parole: «il fondo della legge 23 dicembre 2014, n. 190, è ridotto di 5 milioni di euro».")
        self.assertTrue(found[2015]["virgolette"])
        self.assertEqual(found[2015]["azioni"], set())


class ActionTests(unittest.TestCase):
    CASES = (
        ("Il Fondo di cui all'articolo 1, comma 200, della legge 23 dicembre 2014, n. 190, e' incrementato di 5 milioni di euro.", {"aumenta"}),
        ("Agli oneri si provvede mediante corrispondente riduzione, per 3 milioni di euro, del Fondo della legge 23 dicembre 2014, n. 190, come rifinanziato dal comma 884.", {"riduce"}),
        ("Al Fondo di cui alla legge 23 dicembre 2014, n. 190, sono assegnati ulteriori 242 milioni di euro.", {"aumenta"}),
        # A requirement that goes up is not money.
        ("Il requisito di cui alla legge 23 dicembre 2014, n. 190, e' incrementato di tre mesi.", set()),
        ("Il comma 9 dell'articolo 1 della legge 23 dicembre 2014, n. 190, e' abrogato.", {"abroga"}),
        ("Sono prorogati al 2028 i termini della legge 23 dicembre 2014, n. 190.", {"proroga"}),
        ("Restano fermi gli importi il cui pagamento e' stato differito dalla legge 23 dicembre 2014, n. 190.", set()),
        ("In deroga all'articolo 1, comma 4, della legge 23 dicembre 2014, n. 190, il termine cambia.", {"deroga"}),
        # Here the exception is to another rule.
        ("In deroga ai limiti di assunzione e' autorizzata la spesa di cui alla legge 23 dicembre 2014, n. 190.", set()),
        ("Il fondo e' ridotto di 2 milioni di euro. Resta ferma la legge 23 dicembre 2014, n. 190.", set()),
    )

    def test_each_action_is_read_in_the_sentence_of_the_recall(self) -> None:
        for text, expected in self.CASES:
            with self.subTest(text=text):
                self.assertEqual(M.references(text, BUDGETS)[2015]["azioni"], expected)


class SnapshotTests(unittest.TestCase):
    def test_the_committed_snapshot_matches_the_lock(self) -> None:
        spec = json.loads(M.SPEC.read_text(encoding="utf-8"))
        data = json.loads(M.OUTPUT.read_text(encoding="utf-8"))
        self.assertEqual(data["version"], spec["version"])
        self.assertEqual([(r["anno"], r["legge"], r["commi"]) for r in data["leggi"]], [(r["anno"], r["legge"], r["commi"]) for r in spec["leggi"]])
        for entry in spec["leggi"]:
            self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$")
            # The original text, not the one in force today: both dates are the day of publication.
            day = entry["gazzetta"].replace("-", "")
            self.assertIn(f"dataGU={day}", entry["url"])
            self.assertIn(f"dataVigenza={day}", entry["url"])

    def test_the_snapshot_is_rebuilt_when_the_texts_are_available(self) -> None:
        spec = json.loads(M.SPEC.read_text(encoding="utf-8"))
        if not all((M.CACHE / f"{entry['codice']}.xml").exists() for entry in spec["leggi"]):
            self.skipTest("testi non scaricati: eseguire lo script con --fetch")
        built = M.build(spec, ((entry, M.load(entry)) for entry in spec["leggi"]))
        self.assertEqual(M.render(built), M.OUTPUT.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
