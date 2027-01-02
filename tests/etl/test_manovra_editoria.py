"""Publishing and media appropriations: wrong columns, lost chapters and double counts must stop the build."""

import copy
import json
import unittest

import manovra_editoria as etl

DECREE = """
  10.2     Sostegno al pluralismo dell'informazione (15.4)    CP           100            90            80
            DIPARTIMENTO DEL TESORO                                   CP           100            90            80
             Sostegno al pluralismo dell'informazione                 CP           100            90            80
                                                                      CS           100            90            80
2183 SOMME DA TRASFERIRE ALLA PRESIDENZA DEL                          CP            30            30            30
     CONSIGLIO DEI MINISTRI                                                         30            30            30
2196 FONDO PER IL PLURALISMO                                          CP            70            60            50
   1     PIANO DI GESTIONE CHE NON VA RISOMMATO                       CP            70            60            50
7620 FONDO STRAORDINARIO                                              CP            <<            <<            <<
3857 RIMBORSO DEL CANONE                                              CP   PER MEMORIA           <<            <<
             Potenziamento ricerca scientifica                        CP           999           999           999
7380 SOMME CHE NON SONO EDITORIA                                      CP           999           999           999
"""


def word(y, x1, text, x0=None, page=1):
    return (page, y, x1 - 40 if x0 is None else x0, x1, text)


class DecreeTest(unittest.TestCase):
    def test_reads_only_the_chapters_of_the_action_and_keeps_zero_apart_from_no_amount(self):
        printed, rows = etl.decree_action(DECREE, "Sostegno al pluralismo dell'informazione")
        self.assertEqual(printed, [100, 90, 80])
        self.assertEqual(rows, {"2183": [30, 30, 30], "2196": [70, 60, 50], "7620": [0, 0, 0], "3857": [None, 0, 0]})

    def test_a_chapter_lost_by_the_reader_stops_the_build(self):
        with self.assertRaises(etl.EditoriaError):
            etl.decree_action(DECREE.replace("2196 FONDO", "     FONDO"), "Sostegno al pluralismo dell'informazione")


ANNEX = """
2196 2196   FONDO UNICO PER IL PLURALISMO        RS               <<                                                                                  <<
            DIGITALE DELL'INFORMAZIONE           CP 2027        217.709.452               <<                     50.000.000           267.709.452               <<                  267.709.452
                                                                 (217.709.452)                                                         (267.709.452)                                 (267.709.452)
"""


class BillTest(unittest.TestCase):
    def test_the_baseline_is_the_one_of_the_bill_not_of_last_year_law(self):
        self.assertEqual(etl.bill_chapter(ANNEX, "2196"), (217_709_452, 267_709_452))
        self.assertIsNone(etl.bill_chapter(ANNEX, "7620"))


class ConsuntivoTest(unittest.TestCase):
    def test_an_empty_column_does_not_shift_the_amounts(self):
        words = [
            word(10, 49, "2196", x0=32), word(10, 303, "INIZ.", x0=282), word(10, 487, "200,00"), word(10, 571, "200,00"),
            word(20, 303, "PAGATO", x0=282), word(20, 403, "5,50"), word(20, 571, "5,50"),
            word(30, 303, "TOTALE", x0=282), word(30, 403, "5,50"), word(30, 487, "150,00"), word(30, 571, "5,50"),
            word(40, 303, "INIZ.", x0=282), word(40, 487, "999,00"),
        ]
        rows = etl.consuntivo_blocks(words, {"2196"})["2196"]
        self.assertEqual(rows["INIZ."], (0, 20000, 20000))
        self.assertEqual(rows["PAGATO"], (550, 0, 550))
        self.assertEqual(rows["TOTALE"], (550, 15000, 550))

    def test_an_amount_outside_the_three_columns_stops_the_build(self):
        words = [word(10, 49, "2196", x0=32), word(10, 303, "INIZ.", x0=282), word(10, 530, "200,00")]
        with self.assertRaises(etl.EditoriaError):
            etl.consuntivo_blocks(words, {"2196"})


class PublishedDataTest(unittest.TestCase):
    def setUp(self):
        self.data = json.loads(etl.OUTPUT.read_text(encoding="utf-8"))

    def test_the_committed_file_passes_its_own_checks(self):
        etl.validate(self.data)

    def test_refuses_numbers_that_no_longer_add_up(self):
        cases = {
            "amount changed in one line": lambda d: d["gruppi"]["editoria"]["voci"][0]["valori"].__setitem__(5, 1),
            "line counted twice": lambda d: d["gruppi"]["emittenti"]["voci"].append(d["gruppi"]["emittenti"]["voci"][0]),
            "missing turned into zero in a total": lambda d: d["gruppi"]["rai"]["totale"].__setitem__(0, None),
            "bridge that does not reach the law": lambda d: d["bilancio2027"]["editoria"].__setitem__("camera", 0),
            "paid above committed": lambda d: d["consuntivo"][0].__setitem__("pagatoCent", d["consuntivo"][0]["impegnatoCent"] + 1),
            "initial appropriation not the law's": lambda d: d["consuntivo"][0].__setitem__("inizialeCent", 1),
            "source without a fingerprint": lambda d: d["fonti"][0].__setitem__("sha256", ""),
        }
        for name, change in cases.items():
            with self.subTest(name):
                broken = copy.deepcopy(self.data)
                change(broken)
                with self.assertRaises(etl.EditoriaError):
                    etl.validate(broken)


if __name__ == "__main__":
    unittest.main()
