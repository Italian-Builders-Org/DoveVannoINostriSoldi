from __future__ import annotations

import unittest

import editoria_beneficiari as etl

HEADER = ("N.", "Testata", "Impresa", "C.F. o P. IVA", "Rata di anticipo \n", "Data provvedimento ", "Saldo/rata unica", "Data provvedimento ", "Contributo erogato")


def row(n: object, name: str, advance: object, balance: object, total: object) -> tuple:
    return (n, name, f"{name} SOC. COOP.", "00000000001", advance, None, balance, None, total)


class SheetTest(unittest.TestCase):
    def test_reads_rows_and_ignores_footnotes(self) -> None:
        rows = [("CONTRIBUTI 2024",), HEADER, row(1, "ADISTA", 10.005, 20, 30.005), row(2, "VITA", None, 5, 5), row(3, "EX LEGE", None, None, 7), ("*", "lett. a) Cooperativa"), ("lett. b) Impresa",)]
        read = etl.sheet_rows(rows)
        self.assertEqual([(r["testata"], r["cent"]) for r in read], [("ADISTA", 3001), ("VITA", 500), ("EX LEGE", 700)])

    def test_missing_row_number_fails(self) -> None:
        with self.assertRaisesRegex(etl.BeneficiariError, "numerazione"):
            etl.sheet_rows([HEADER, row(1, "A", 1, 1, 2), row(3, "C", 1, 1, 2)])

    def test_instalments_must_add_up(self) -> None:
        with self.assertRaisesRegex(etl.BeneficiariError, "anticipo e saldo"):
            etl.sheet_rows([HEADER, row(1, "A", 100, 100, 250)])

    def test_unnumbered_amount_fails(self) -> None:
        with self.assertRaisesRegex(etl.BeneficiariError, "senza numero"):
            etl.sheet_rows([HEADER, row(1, "A", 1, 1, 2), row(None, "Totale", None, None, 2)])

    def test_amount_still_being_completed_stays_missing(self) -> None:
        header = ("N.", "Testata", "Impresa", "Stato", "Contributo corrisposto \n(importi in euro) ")
        read = etl.sheet_rows([header, (1, "VOCE", "Missione", "SVIZZERA", "In corso di completamento")])
        self.assertIsNone(read[0]["cent"])

    def test_advance_only_file_uses_the_advance(self) -> None:
        header = ("N.", "Testata", "Impresa", "C.F. o P. IVA", "Rata di anticipo \n", None, "Data provvedimento ")
        read = etl.sheet_rows([header, (1, "ADISTA\n(in formato esclusivamente digitale)", "COOP", "1", 12.5, None, None)])
        self.assertEqual((read[0]["testata"], read[0]["cent"]), ("ADISTA", 1250))


class LinkTest(unittest.TestCase):
    def test_same_publisher_keeps_one_line_when_the_name_changes(self) -> None:
        found = etl.link({2023: [{"testata": "SALTO", "impresa": "DEMOS", "codice": "02765230210", "cent": 1}], 2024: [{"testata": "SALTO.BZ", "impresa": "DEMOS", "codice": "02765230210", "cent": 2}]}, [2023, 2024])
        self.assertEqual([(b["testata"], b["importi"]) for b in found], [("SALTO.BZ", [1, 2])])

    def test_a_mistyped_tax_code_does_not_split_a_paper(self) -> None:
        shared = [{"testata": "LUMEN", "impresa": "RETINA", "codice": "9624", "cent": 1}, {"testata": "CON-TATTO", "impresa": "BRAILLE", "codice": "9624", "cent": 2}]
        found = etl.link({2023: shared, 2024: [{"testata": "Con-tatto", "impresa": "BRAILLE", "codice": "0134", "cent": 3}]}, [2023, 2024])
        self.assertEqual(sorted((b["testata"], b["importi"]) for b in found), [("Con-tatto", [2, 3]), ("LUMEN", [1, None])])

    def test_two_papers_of_one_publisher_are_not_merged(self) -> None:
        rows = [{"testata": name, "impresa": "PR.A.E.", "codice": "00830510327", "cent": cent} for name, cent in (("DNEVNIK", 5), ("NOVICE", 7))]
        found = etl.link({2024: rows}, [2023, 2024])
        self.assertEqual(sorted(b["importi"] for b in found), [[None, 5], [None, 7]])

    def test_two_payments_to_one_paper_add_up(self) -> None:
        rows = [{"testata": "DNEVNIK", "impresa": "PR.A.E.", "codice": "1", "cent": cent} for cent in (5, 7)]
        self.assertEqual(etl.link({2024: rows}, [2024])[0]["importi"], [12])


def word(top: float, left: float, text: str) -> tuple:
    return (top, left, left + 5 * len(text), text)


LAYOUT = {"societa": (90, 200), "nome": (200, 300)}


class RankingTest(unittest.TestCase):
    def page(self) -> list:
        return [
            word(94, 200, "Radio"), word(100, 10, "1"), word(100, 40, "00000000001"), word(100, 100, "ERREPI"), word(100, 400, "€"), word(100, 420, "7,00"), word(100, 480, "10,50"), word(106, 200, "Popolare"),
            word(120, 10, "2"), word(120, 40, "00000000002"), word(120, 100, "SUBASIO"), word(120, 200, "Subasio"), word(120, 480, "1.000,00"),
        ]

    def test_reads_wrapped_names_and_the_last_amount(self) -> None:
        found = etl.ranking([self.page()], LAYOUT)
        self.assertEqual([(r["nome"], r["societa"], r["cent"]) for r in found], [("Radio Popolare", "ERREPI", 1050), ("Subasio", "SUBASIO", 100000)])

    def test_list_without_tax_codes(self) -> None:
        words = [word(100, 50, "1"), word(100, 71, "ALLORA"), word(100, 224, "CNA"), word(100, 697, "95.744,45")]
        found = etl.ranking([words], etl.PERIODICI_PDF)
        self.assertEqual(found, [{"nome": "ALLORA", "societa": "CNA", "cent": 9574445}])

    def test_positions_must_be_contiguous(self) -> None:
        words = [w for w in self.page() if w[3] != "2"] + [word(120, 10, "3")]
        with self.assertRaisesRegex(etl.BeneficiariError, "posizioni"):
            etl.ranking([words], LAYOUT)

    def test_rows_must_add_up_to_the_printed_resources(self) -> None:
        rows = etl.ranking([self.page()], LAYOUT)
        etl.reconcile("radio", rows, 101050)
        with self.assertRaisesRegex(etl.BeneficiariError, "risorse"):
            etl.reconcile("radio", rows, 200000)


if __name__ == "__main__":
    unittest.main()
