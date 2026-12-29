import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts" / "etl"))

from comuni_map import MapError as Refused  # noqa: E402
from comuni_map_flows import DOT, IN, PAID, contract_value, dots, payment_group, receipt_group  # noqa: E402


class Groups(unittest.TestCase):
    def test_receipts_by_payer(self) -> None:
        for code, group in {
            "1.01.01.06.001": "tributi", "1.03.01.01.001": "stato", "1.03.02.01.001": "regione",
            "2.01.01.01.001": "stato", "2.01.01.02.001": "regione", "2.01.01.02.003": "enti", "2.01.05.01.004": "ue",
            "3.01.02.01.999": "tariffe", "4.02.01.01.001": "stato", "4.02.05.99.999": "ue", "4.05.01.01.001": "patrimonio",
            "6.03.01.04.003": "prestiti", "7.01.01.01.001": "tesoreria", "9.01.01.02.001": "giri", "9999": "altro", "0.00.00.99.999": "altro",
        }.items():
            with self.subTest(code):
                self.assertEqual(receipt_group(code), group)
                self.assertIn(group, IN)

    def test_payments_by_payee(self) -> None:
        for code, group in {
            "1.01.01.01.002": "personale", "1.02.01.01.001": "regione", "1.03.02.05.006": "fornitori", "1.04.01.01.001": "stato",
            "1.04.01.02.001": "regione", "1.04.02.02.999": "famiglie", "1.04.03.99.999": "imprese", "1.04.04.01.001": "associazioni",
            "1.07.05.04.003": "banche", "1.10.03.01.001": "stato", "2.02.01.09.012": "opere", "5.01.01.01.001": "tesoreria",
            "7.01.02.01.001": "stato", "7.01.99.99.999": "giri", "9999": "altro",
        }.items():
            with self.subTest(code):
                self.assertEqual(payment_group(code), group)
                self.assertIn(group, PAID)

    def test_an_unknown_public_body_stops_the_run(self) -> None:
        with self.assertRaises(Refused):
            receipt_group("2.01.01.07.001")


class Contracts(unittest.TestCase):
    def test_typing_errors_do_not_reach_the_map(self) -> None:
        self.assertEqual(contract_value(90.0, 100.0, 1e6), (90.0, "valido"))
        self.assertEqual(contract_value(9000.0, 90.0, 1e6), (90.0, "oltre-base"))
        self.assertEqual(contract_value(5.2e9, 0.0, 4e6), (0.0, "oltre-bilancio"))
        self.assertEqual(contract_value(0.0, 100.0, 1e6), (0.0, "senza-importo"))


class Dots(unittest.TestCase):
    def test_no_euro_is_drawn_twice_or_lost(self) -> None:
        amounts = [DOT * 0.4] * 12
        for seed in "abcdef":
            self.assertAlmostEqual(sum(dots(amounts, seed)) * DOT, sum(amounts), delta=DOT)
        self.assertEqual(sum(dots([-5.0] * 12, "a")), 0)
        self.assertEqual(dots(amounts, "a"), dots(amounts, "a"))


if __name__ == "__main__":
    unittest.main()
