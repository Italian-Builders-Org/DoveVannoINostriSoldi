"""State revenue by tax and spending by mission (issues #759 and #773): what stops the build.

Behaviour first: only Titolo I counts as tax revenue; accertato, incassato and
previsioni stay separate; a tax series exists only where the source label is the
same; every table must add up to its own total and match an independent RGS
document; the 2025 missions keep their own classification and are never mixed
with the reclassified 2015-2024 series.
"""

from __future__ import annotations

import copy
import json
import unittest
from decimal import Decimal
from pathlib import Path

import bilancio_stato as bil

ROOT = Path(__file__).resolve().parents[2]
SPEC = json.loads((ROOT / "scripts/etl/specs/bilancio-stato.source.json").read_text(encoding="utf-8"))

HEADERS = SPEC_HEADERS = ["Esercizio Finanziario", "Codice Titolo", "Codice Tipologia", "Tipologia", "Previsioni Definitive CP", "Versato CS", "Totale CP"]


def csv_body(rows: list[list[str]], trailing: bool = False) -> bytes:
    end = ";" if trailing else ""
    lines = [";".join(HEADERS) + end] + [";".join(row) + end for row in rows]
    return ("\r\n".join(lines) + "\r\n").encode("cp1252")


ROWS = [
    ["2024", "1", "11", "Imposta sul reddito delle persone fisiche", "100.00", "80.50", "90.25"],
    ["2024", "1", "11", "Imposta sul reddito delle persone fisiche", "10.00", "1.50", "2.75"],
    ["2024", "1", "21", "Imposta sul valore aggiunto", "50.00", "40.00", "45.00"],
    ["2024", "2", "21", "Proventi extra", "999.00", "999.00", "999.00"],
]


class AmountTests(unittest.TestCase):
    def test_italian_amounts(self) -> None:
        self.assertEqual(bil.amount_it("1.227.125,6"), Decimal("1227125.6"))
        self.assertEqual(bil.amount_it("-88,8"), Decimal("-88.8"))
        self.assertEqual(bil.amount_it("-"), Decimal(0))
        self.assertEqual(bil.amount_it("1.170.928.235.063,00"), Decimal("1170928235063.00"))
        for bad in ("1,2,3", "abc", "", "12.5"):
            with self.subTest(bad=bad), self.assertRaises(bil.BilancioError):
                bil.amount_it(bad)


class RevenueTests(unittest.TestCase):
    def test_only_titolo_one_and_measures_stay_apart(self) -> None:
        year = bil.revenue_year(csv_body(ROWS), 2024, trailing=False)
        self.assertEqual(year["accertato"], Decimal("138.00"))
        self.assertEqual(year["incassato"], Decimal("122.00"))
        self.assertEqual(year["previsioni"], Decimal("160.00"))
        self.assertEqual(year["types"][("11", "Imposta sul reddito delle persone fisiche")], (Decimal("93.00"), Decimal("82.00")))

    def test_trailing_separator_is_declared_per_year(self) -> None:
        self.assertEqual(bil.revenue_year(csv_body(ROWS, trailing=True), 2024, trailing=True)["accertato"], Decimal("138.00"))
        with self.assertRaises(bil.BilancioError):
            bil.revenue_year(csv_body(ROWS, trailing=True), 2024, trailing=False)

    def test_wrong_year_missing_column_or_bad_number_stop(self) -> None:
        with self.assertRaisesRegex(bil.BilancioError, "esercizio"):
            bil.revenue_year(csv_body(ROWS), 2023, trailing=False)
        with self.assertRaises(bil.BilancioError):
            bil.revenue_year(csv_body([[*ROWS[0][:6], "n.d."]]), 2024, trailing=False)
        body = csv_body(ROWS).replace(b"Versato CS", b"Versato")
        with self.assertRaisesRegex(bil.BilancioError, "Versato CS"):
            bil.revenue_year(body, 2024, trailing=False)

    def test_tax_series_needs_the_same_label_every_year(self) -> None:
        years = {
            2022: {"types": {("1", "Imposta sul reddito delle persone fisiche"): (Decimal(5e6), Decimal(4e6))}},
            2023: {"types": {("11", "Imposta sul reddito delle persone fisiche"): (Decimal(6e6), Decimal(5e6))}},
        }
        tax = {"id": "irpef", "name": "IRPEF", "label": "Imposta sul reddito delle persone fisiche", "from": 2022}
        series = bil.tax_series(years, tax)
        self.assertEqual([v["year"] for v in series["values"]], [2022, 2023])
        self.assertEqual(series["values"][0], {"year": 2022, "accertato": 5.0, "incassato": 4.0})
        years[2023]["types"] = {("11", "Imposta sul reddito"): (Decimal(1), Decimal(1))}
        with self.assertRaisesRegex(bil.BilancioError, "2023"):
            bil.tax_series(years, tax)


TAV6 = """Accertamenti Incassi Accertamenti Incassi Accertamenti Incassi
TITOLO I - ENTRATE TRIBUTARIE 30,0 25,0 30,0 25,0 30,0 25,0
Entrate ricorrenti 20,0 16,0 20,0 16,0 20,0 16,0
Impos ta s ul reddito delle pers one fis iche 20,0 16,0 20,0 16,0 20,0 16,0
Entrate non ricorrenti 10,0 9,0 10,0 9,0 10,0 9,0
Entrate da condoni e s anatorie per tas s e e impos te s ul patrimonio e s ul
reddito 10,0 9,0 10,0 9,0 10,0 9,0
TITOLO II - ENTRATE EXTRA-TRIBUTARIE 1,0 1,0 1,0 1,0 1,0 1,0
"""


class RelazioneRevenueTests(unittest.TestCase):
    def test_recurring_and_one_off_rows_are_summed_by_label(self) -> None:
        table = bil.parse_tav6bis(TAV6, [2023, 2024, 2025])
        self.assertEqual(table["total"][2025], (Decimal("30.0"), Decimal("25.0")))
        self.assertEqual(table["types"][bil.key("Imposta sul reddito delle persone fisiche")][2024], (Decimal("20.0"), Decimal("16.0")))
        self.assertIn(bil.key("Entrate da condoni e sanatorie per tasse e imposte sul patrimonio e sul reddito"), table["types"])

    def test_a_tipologia_that_disagrees_with_the_csv_stops(self) -> None:
        table = bil.parse_tav6bis(TAV6, [2023, 2024, 2025])
        csv_types = {("11", "Imposta sul reddito delle persone fisiche"): (Decimal("20.0e6"), Decimal("16.0e6")),
                     ("15", "Entrate da condoni e sanatorie per tasse e imposte sul patrimonio e sul reddito"): (Decimal("10.0e6"), Decimal("9.0e6"))}
        bil.reconcile_types(csv_types, table, 2025)
        csv_types[("11", "Imposta sul reddito delle persone fisiche")] = (Decimal("20.3e6"), Decimal("16.0e6"))
        with self.assertRaisesRegex(bil.BilancioError, "persone fisiche"):
            bil.reconcile_types(csv_types, table, 2025)


NAMES = ["Giustizia", "Debito pubblico"]
TAV11 = """Giustizia 10,0 1,0 -                     11,0 1,0 2,0 12,0 11,0 10,0 5,0 4,0 3,0 1,0 3,0
Debito pubblico 100,0 -2,0 0,0 98,0 2,0 0,0 100,0 90,0 80,0 6,0 6,0 6,0 10,0 10,0
Totale 110,0 -1,0 -                     109,0 3,0 2,0 112,0 101,0 90,0 11,0 10,0 9,0 11,0 13,0
"""


class MissionTests(unittest.TestCase):
    def test_tav11_rows_and_totals(self) -> None:
        rows, total = bil.parse_tav11(TAV11, NAMES)
        self.assertEqual([r["name"] for r in rows], NAMES)
        self.assertEqual(rows[0]["stanziamenti"], Decimal("12.0"))
        self.assertEqual(rows[0]["pagamenti"], Decimal("13.0"))
        self.assertEqual(total["impegni"], Decimal("101.0"))

    def test_tav11_missing_row_or_wrong_total_stops(self) -> None:
        with self.assertRaisesRegex(bil.BilancioError, "Soccorso"):
            bil.parse_tav11(TAV11, ["Giustizia", "Soccorso civile", "Debito pubblico"])
        with self.assertRaisesRegex(bil.BilancioError, "totale"):
            bil.parse_tav11(TAV11.replace("Totale 110,0", "Totale 120,0"), NAMES)

    def test_reclassified_sheets_must_share_codes_and_add_up(self) -> None:
        head = [("Missione", 2015, None, 2022, None), (None, "Stanz", "Impegni", "Stanz", "Impegni")]
        a7 = head + [("001 - Organi", 1.0, 0.9, 2.0, 1.8), ("034 - Debito pubblico", 3.0, 2.5, 4.0, 3.5), ("Totale complessivo", 4.0, 3.4, 6.0, 5.3)]
        a8 = head + [("001 - Organi", 1.1, 0.8, 2.1, 1.7), ("034 - Debito pubblico", 3.1, 2.4, 4.1, 3.4), ("Totale complessivo", 4.2, 3.2, 6.2, 5.1)]
        missions, totals = bil.reclassified_missions(a7, a8, [2015, 2022])
        self.assertEqual(missions[1]["code"], "034")
        self.assertEqual(missions[1]["values"][1], {"year": 2022, "stanziamenti": 4.0, "impegni": 3.5, "pagamenti": 3.4})
        self.assertEqual(totals[2022]["pagamenti"], 5.1)
        broken = a8[:2] + [("002 - Altro", 1.1, 0.8, 2.1, 1.7)] + a8[3:]
        with self.assertRaisesRegex(bil.BilancioError, "002"):
            bil.reclassified_missions(a7, broken, [2015, 2022])
        wrong = a7[:4] + [("Totale complessivo", 4.0, 3.4, 6.0, 9.9)]
        with self.assertRaisesRegex(bil.BilancioError, "2022"):
            bil.reclassified_missions(wrong, a8, [2015, 2022])


ART3 = """(in euro)
Entrate tributarie  600,00
Entrate extra-tributarie  100,50
Entrate provenienti dall'alienazione ed ammortamento
di beni patrimoniali e dalla riscossione di crediti 9,50
Accensione di prestiti  300,00
      T o t a l e  e n t r a t e   1 . 010,00
Spese correnti  700,00
Spese in conto capitale  100,00
Rimborso di passività finanziarie  200,00
      T o t a l e  spese  1.000,00
"""


class LawTests(unittest.TestCase):
    def test_article_three_titles_add_up(self) -> None:
        law = bil.parse_art3(ART3)
        self.assertEqual([i["id"] for i in law["entrate"]], ["tributarie", "extraTributarie", "alienazioni", "prestiti"])
        self.assertEqual(law["entrate"][2]["euro"], Decimal("9.50"))
        self.assertEqual(law["spese"][2], {"id": "rimborsoPassivita", "label": "Rimborso di passività finanziarie", "euro": Decimal("200.00")})

    def test_article_three_wrong_total_stops(self) -> None:
        with self.assertRaisesRegex(bil.BilancioError, "entrate"):
            bil.parse_art3(ART3.replace("1 . 010,00", "1 . 011,00"))
        with self.assertRaisesRegex(bil.BilancioError, "Spese correnti"):
            bil.parse_art3(ART3.replace("Spese correnti", "Spese varie"))


class OutputTests(unittest.TestCase):
    def test_committed_file_matches_spec_and_contract(self) -> None:
        bil.check(SPEC)

    def test_contract_refuses_mixed_or_incomplete_data(self) -> None:
        data = json.loads((ROOT / SPEC["output"]["path"]).read_text(encoding="utf-8"))
        bil.validate(data)
        cases = [
            ("anni", lambda d: d["entrate"]["totals"].pop(3)),
            ("2023", lambda d: d["entrate"].__setitem__("classificationBreak", 2022)),
            ("missioni", lambda d: d["spesa"]["missions"].pop()),
            ("2025", lambda d: d["spesa"]["missions"][0]["values"].append({"year": 2025, "stanziamenti": 1, "impegni": 1, "pagamenti": 1})),
            ("fonte", lambda d: d["sources"].pop()),
            ("negativo", lambda d: d["entrate"]["totals"][0].__setitem__("accertato", -1)),
        ]
        for label, change in cases:
            broken = copy.deepcopy(data)
            change(broken)
            with self.subTest(label=label), self.assertRaises(bil.BilancioError):
                bil.validate(broken)


if __name__ == "__main__":
    unittest.main()
