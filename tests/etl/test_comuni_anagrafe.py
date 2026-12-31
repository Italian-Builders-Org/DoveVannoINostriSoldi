from __future__ import annotations

import io
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import comuni_anagrafe as etl  # noqa: E402


def csv_text(header: tuple[str, ...], rows: list[list[str]]) -> io.StringIO:
    return io.StringIO("".join(";".join(f'"{cell}"' for cell in row) + ";\n" for row in [list(header), *rows]))


def subject_cells(code: str, cf: str, province: str, comune: str, kind: str, year: str) -> list[str]:
    return [year, kind, "COMUNI", code, f"COMUNE {code}", cf, "", "1", "NORD", "01", "PIEMONTE", province, "TORINO", comune, f"NOME {code}"]


def spese_row(code: str, titolo: str, impegni: str, *, mission: str = "01", programme: str = "07", cf: str = "", province: str = "001",
              comune: str = "001", kind: str = "ELCOMU", year: str = "2025", budget: str = "0", paid: str = "0", arrears: str = "0",
              fpv: str = "0") -> list[str]:
    return [*subject_cells(code, cf or code, province, comune, kind, year), mission, "MISSIONE", programme, "PROGRAMMA", titolo,
            "TITOLO", "0", arrears, "0", "0", budget, paid, impegni, "0", "0", "0", "0", fpv, "0"]


def macro_row(code: str, macro: str, impegni: str, *, mission: str = "01", programme: str = "07", year: str = "2025",
              level: str = "") -> list[str]:
    return [*subject_cells(code, code, "001", "001", "ELCOMU", year), mission, "MISSIONE", programme, "PROGRAMMA", "1000000000",
            "Spese correnti", level or f"1{macro}0000000", "LIVELLO", macro, "MACRO", impegni]


def read_spese(*rows: list[str], year: int = 2025):
    return etl.read_spese(csv_text(etl.SPESE_HEADER, list(rows)), year)


def read_macro(*rows: list[str], year: int = 2025):
    return etl.read_macro(csv_text(etl.MACRO_HEADER, list(rows)), year)


def geography_row(istat: str, cf: str, population: int = 2_000, region: str = "01") -> list:
    return [istat, cf, region, f"Comune {istat}", 1.0, population, 2024, "M", 0, 0, 0, 3]


class SpeseTests(unittest.TestCase):
    def test_every_comune_with_a_rendiconto_is_present_even_without_the_programme(self) -> None:
        subjects, programme = read_spese(spese_row("A", "01", "500", programme="01"), spese_row("B", "01", "100"))
        self.assertEqual(set(subjects), {"A", "B"})
        self.assertEqual(set(programme), {"B"})

    def test_an_empty_amount_is_missing_and_a_written_zero_stays_zero(self) -> None:
        _, programme = read_spese(spese_row("A", "01", "", budget="10.5"), spese_row("B", "01", "0"))
        self.assertIsNone(programme["A"]["01"]["impegni"])
        self.assertEqual(programme["A"]["01"]["previsioni"], 1050)
        self.assertEqual(programme["B"]["01"]["impegni"], 0)

    def test_amounts_are_exact_cents(self) -> None:
        _, programme = read_spese(spese_row("A", "01", "2227.62", paid="2227.62", arrears="0.1", fpv="0.2"))
        self.assertEqual(programme["A"]["01"], {"previsioni": 0, "impegni": 222762, "fpv": 20, "pagamenti": 222762, "residui": 10})

    def test_other_public_bodies_are_ignored(self) -> None:
        subjects, programme = read_spese(spese_row("P", "01", "100", kind="ELPROV"))
        self.assertEqual((subjects, programme), ({}, {}))

    def test_a_repeated_title_or_another_year_stops_the_build(self) -> None:
        with self.assertRaises(etl.AnagrafeError):
            read_spese(spese_row("A", "01", "1"), spese_row("A", "01", "2"))
        with self.assertRaises(etl.AnagrafeError):
            read_spese(spese_row("A", "01", "1", year="2024"))

    def test_a_changed_header_stops_the_build(self) -> None:
        header = tuple("Impegnato" if name == "Impegni" else name for name in etl.SPESE_HEADER)
        with self.assertRaises(etl.AnagrafeError):
            etl.read_spese(csv_text(header, []), 2025)
        with self.assertRaises(etl.AnagrafeError):
            etl.read_macro(csv_text(etl.SPESE_HEADER, []), 2025)


class MacroTests(unittest.TestCase):
    def test_only_the_programme_is_read_and_second_levels_add_up(self) -> None:
        macro = read_macro(
            macro_row("A", "03", "10", level="1030100000"), macro_row("A", "03", "5", level="1030200000"),
            macro_row("A", "01", "7"), macro_row("A", "01", "999", programme="02"), macro_row("A", "01", "999", mission="02"),
        )
        self.assertEqual(macro, {"A": {"01": 700, "03": 1500}})

    def test_the_same_line_twice_stops_the_build(self) -> None:
        with self.assertRaises(etl.AnagrafeError):
            read_macro(macro_row("A", "01", "7"), macro_row("A", "01", "7"))


class YearRecordTests(unittest.TestCase):
    def cells(self, impegni: int | None) -> dict:
        return {"previsioni": 0, "impegni": impegni, "fpv": 0, "pagamenti": 0, "residui": 0}

    def test_missing_rendiconto_missing_programme_and_zero_are_three_different_things(self) -> None:
        absent = etl.year_record(False, None, None)
        no_programme = etl.year_record(True, None, None)
        zero = etl.year_record(True, {"01": self.cells(0)}, None)
        self.assertEqual((absent["stato"], absent["correnti"]), ("Rendiconto mancante", None))
        self.assertEqual((no_programme["stato"], no_programme["correnti"]), ("Voce assente", None))
        self.assertEqual((zero["stato"], zero["correnti"], zero["personale"]), ("Presente", 0, 0))

    def test_capital_alone_does_not_make_current_spending(self) -> None:
        record = etl.year_record(True, {"02": self.cells(500)}, None)
        self.assertEqual((record["stato"], record["correnti"], record["capitale"]), ("Voce assente", None, 500))

    def test_absent_macro_codes_are_zero_only_when_the_breakdown_adds_up(self) -> None:
        good = etl.year_record(True, {"01": self.cells(1_000)}, {"01": 1_000})
        bad = etl.year_record(True, {"01": self.cells(1_000)}, {"01": 800})
        self.assertEqual((good["stato"], good["personale"], good["beniServizi"]), ("Presente", 1_000, 0))
        self.assertEqual((bad["stato"], bad["correnti"], bad["personale"]), ("Ripartizione incoerente", 1_000, None))


class ComparabilityTests(unittest.TestCase):
    def record(self, stato: str = "Presente", personale: int | None = 100) -> dict:
        return {"stato": stato, "personale": personale}

    def test_salaries_are_required_in_both_the_latest_and_the_base_year(self) -> None:
        cases = [
            (self.record(), self.record(), "Confrontabile"),
            (self.record("Rendiconto mancante", None), self.record(), "Rendiconto mancante"),
            (self.record("Voce assente", None), self.record(), "Voce assente"),
            (self.record("Ripartizione incoerente", None), self.record(), "Ripartizione incoerente"),
            (self.record(personale=0), self.record(), "Senza stipendi 2025"),
            (self.record(), self.record("Rendiconto mancante", None), "Rendiconto 2023 mancante"),
            (self.record(), self.record("Voce assente", None), "Senza stipendi 2023"),
            (self.record(), self.record("Ripartizione incoerente", None), "Ripartizione 2023 incoerente"),
            (self.record(), self.record(personale=0), "Senza stipendi 2023"),
        ]
        for latest, base, expected in cases:
            self.assertEqual(etl.comparability(latest, base, 2025, 2023), expected)


class MatchTests(unittest.TestCase):
    GEOGRAPHY = [geography_row("001001", "CF1"), geography_row("001002", "CF2"), geography_row("095001", "CF3")]

    def subject(self, cf: str, istat: str, name: str = "COMUNE DI COMUNE 001002") -> dict:
        return {"cf": cf, "istat": istat, "name": name}

    def test_tax_code_wins_over_a_wrong_istat_code_and_istat_is_the_fallback(self) -> None:
        matched, unmatched = etl.match(
            {"a": self.subject("CF1", "001002"), "b": self.subject("", "001002"), "c": self.subject("X", "999999")}, self.GEOGRAPHY, {})
        self.assertEqual(matched, {"001001": "a", "001002": "b"})
        self.assertEqual(unmatched, ["c"])

    def test_a_merged_comune_is_not_read_as_its_successor(self) -> None:
        matched, unmatched = etl.match({"a": self.subject("X", "001002", "COMUNE DI VECCHIO")}, self.GEOGRAPHY, {})
        self.assertEqual((matched, unmatched), ({}, ["a"]))
        twins = {"a": self.subject("X", "001002"), "b": self.subject("Y", "001002", "COMUNE DI ALTRO")}
        self.assertEqual(etl.match(twins, self.GEOGRAPHY, {}), ({}, ["a", "b"]))

    def test_the_official_recoding_table_resolves_old_codes(self) -> None:
        subject = self.subject("", "090001", "COMUNE DI COMUNE 095001")
        self.assertEqual(etl.match({"a": subject}, self.GEOGRAPHY, {"090001": "095001"}), ({"095001": "a"}, []))

    def test_two_bodies_with_the_same_tax_code_stop_the_build(self) -> None:
        with self.assertRaises(etl.AnagrafeError):
            etl.match({"a": self.subject("CF1", "001001"), "b": self.subject("CF1", "001001")}, self.GEOGRAPHY, {})


class AssociatedTests(unittest.TestCase):
    def test_flag_is_yes_no_or_not_surveyed(self) -> None:
        indicators = csv_text(("USERNAME", "Indicatore/Determinante", "Valore"), [
            ["U1", "DUMMY_AMMANAG_GP_ASSOC", "1"], ["U2", "DUMMY_AMMANAG_GP_ASSOC", "0"], ["U2", "COORD_OUT", "1"],
            ["U3", "DUMMY_AMMANAG_GP_ASSOC", ""],
        ])
        entities = [("USERNAME", "TIPOLOGIA_ENTE", "COMUNE_ISTAT_COD"), ("U1", "COMUNE", "1001"), ("U2", "COMUNE", "001002"),
                    ("U3", "COMUNE", "001003"), ("U4", "UNIONE", "001004")]
        self.assertEqual(etl.read_associated(indicators, entities), {"001001": True, "001002": False})


class ComposeTests(unittest.TestCase):
    SPEC = {"version": "t", "observedAt": "2026-12-31", "latestYear": 2025, "baseYear": 2023, "voteYears": [2025], "voteSource": "https://example.org/", "populationYear": 2024}
    GEOGRAPHY = [geography_row(f"00100{i}", f"CF{i}", 1_000) for i in range(1, 8)]

    def year(self, year: int, spending: dict[int, tuple[str, str]]):
        rows = [spese_row(f"B{i}", "01", total, cf=f"CF{i}", year=str(year), comune=f"00{i}") for i, (total, _) in spending.items()]
        macros = [macro_row(f"B{i}", "01", staff, year=str(year)) for i, (total, staff) in spending.items() if staff != "0"]
        macros += [macro_row(f"B{i}", "03", str(float(total) - float(staff)), year=str(year))
                   for i, (total, staff) in spending.items() if float(total) != float(staff)]
        subjects, programme = read_spese(*rows, year=year)
        return subjects, programme, read_macro(*macros, year=year)

    def compose(self) -> dict:
        latest = {1: ("10000", "8000"), 2: ("20000", "8000"), 3: ("30000", "8000"), 4: ("40000", "8000"), 5: ("50000", "8000"),
                  6: ("900000", "0")}
        base = {i: ("1000", "900") for i in range(1, 7)}
        return etl.compose(self.SPEC, self.GEOGRAPHY, {}, {2023: self.year(2023, base), 2025: self.year(2025, latest)},
                           {"001001": True}, sources=[])

    def rows(self, table: dict) -> list[dict]:
        return [dict(zip(table["columns"], row)) for row in table["rows"]]

    def test_a_comune_without_salaries_is_shown_but_stays_out_of_the_median(self) -> None:
        data = self.compose()
        comuni = {row["codiceIstat"]: row for row in self.rows(data["comuni"])}
        self.assertEqual(comuni["001006"]["esito"], "Senza stipendi 2025")
        self.assertEqual(comuni["001007"]["esito"], "Rendiconto mancante")
        self.assertEqual((comuni["001001"]["codiceFiscale"], comuni["001007"]["codiceFiscale"]), ("CF1", None))
        self.assertEqual((comuni["001001"]["gestioneAssociata"], comuni["001002"]["gestioneAssociata"]), (True, None))
        median = next(row for row in self.rows(data["mediane"]) if row["anno"] == 2025 and row["fascia"] == "1.000–4.999 abitanti")
        self.assertEqual((median["comuni"], median["spesaPerAbitante"]), (5, 30.0))

    def test_every_comune_has_a_row_for_every_year_and_missing_is_not_zero(self) -> None:
        data = self.compose()
        spending = self.rows(data["spese"])
        self.assertEqual(len(spending), 7 * 2)
        missing = next(row for row in spending if row["codiceIstat"] == "001007" and row["anno"] == 2025)
        self.assertEqual((missing["stato"], missing["correnti"]), ("Rendiconto mancante", None))
        totals = {row["anno"]: row for row in self.rows(data["totali"])}
        self.assertEqual((totals[2025]["correnti"], totals[2025]["personale"]), (1_050_000, 40_000))
        self.assertEqual((totals[2025]["conRendiconto"], totals[2025]["senzaStipendi"]), (6, 1))

    def test_a_band_with_fewer_than_five_comuni_has_no_median(self) -> None:
        median = etl.median_row(2025, "500.000 abitanti o più", [1.0, 2.0, 3.0, 4.0])
        self.assertEqual(median, [2025, "500.000 abitanti o più", 4, None])


if __name__ == "__main__":
    unittest.main()
