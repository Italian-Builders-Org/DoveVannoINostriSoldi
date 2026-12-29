"""Riscossione dei tributi comunali: ogni test blocca un difetto che cambierebbe i numeri pubblicati."""

from __future__ import annotations

import io
import json
import sys
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import comuni_riscossione as etl  # noqa: E402

HEADER = ";".join(etl.EXPECTED_HEADER) + ";\n"


def line(province: str, comune: str, titolo: str, tipologia: str, categoria: str, acc: str, residui: str, comp: str,
         subject: str = "ELCOMU", year: str = "2025") -> str:
    cells = [year, subject, "COMUNI", "1", "COMUNE", "0", "", "1", "NORD", "01", "PIEMONTE", province, "TORINO", comune,
             "NOME", titolo, "T", tipologia, "TIP", categoria, "CAT", acc, residui, "0", comp, ""]
    return ";".join(cells) + "\n"


def read(*lines: str, year: int = 2025):
    return etl.read_year(io.StringIO(HEADER + "".join(lines)), year)


def comune(istat: str, state: str = "ordinario", population: int = 5000, region: str = "Piemonte", area: str = "Nord-Ovest",
           **voices: tuple[float, float, float]) -> dict:
    return {"istat": istat, "name": istat, "region": region, "regionCode": "01", "area": area, "population": population,
            "band": etl.band(population), "state": state, "reported": {2025}, "values": {2025: {v: voices.get(v) for v in etl.VOICES}}}


class ReadYearTests(unittest.TestCase):
    def test_tari_adds_both_categories_and_keeps_competence_apart_from_arrears(self) -> None:
        reported, values = read(
            line("001", "001", "01", "0101", "51", "100.50", "7", "40"),
            line("001", "001", "01", "0101", "61", "200", "3", "60"),
        )
        self.assertEqual(reported, {"001001"})
        self.assertEqual(values["001001"]["tari"], [300.5, 100.0, 10.0])

    def test_type_0200_counts_as_fines_only_inside_title_03(self) -> None:
        _, values = read(
            line("001", "001", "03", "0200", "02", "50", "0", "20"),
            line("001", "001", "04", "0200", "02", "9999", "0", "9999"),
            line("001", "001", "03", "0200", "99", "9999", "0", "9999"),
        )
        self.assertEqual(values["001001"]["multe"], [50.0, 20.0, 0.0])

    def test_other_public_bodies_are_ignored(self) -> None:
        reported, values = read(line("001", "001", "01", "0101", "06", "100", "0", "90", subject="ELPROV"))
        self.assertEqual((reported, dict(values)), (set(), {}))

    def test_a_reported_comune_without_the_voice_is_present_but_not_zero(self) -> None:
        reported, values = read(line("001", "001", "01", "0101", "16", "100", "0", "90"))
        self.assertEqual(reported, {"001001"})
        self.assertNotIn("001001", values)

    def test_changed_columns_or_wrong_year_stop_the_build(self) -> None:
        with self.assertRaises(etl.RiscossioneError):
            etl.read_year(io.StringIO("a;b;c\n"), 2025)
        with self.assertRaises(etl.RiscossioneError):
            read(line("001", "001", "01", "0101", "06", "1", "0", "1", year="2024"))


class AggregateTests(unittest.TestCase):
    def test_rate_is_weighted_and_total_sums_the_three_voices(self) -> None:
        rows = [comune("a", imu=(1000, 900, 5), tari=(1000, 500, 0), multe=(100, 0, 0)), comune("b", imu=(10, 0, 0))]
        block = etl.block(rows, 2025)
        self.assertEqual(block["imu"], {"comuni": 2, "accertato": 1010, "riscosso": 900, "residui": 5, "tasso": 89.108911, "mediana": 45.0})
        self.assertEqual(block["totale"]["accertato"], 2110)
        self.assertEqual(block["totale"]["tasso"], round(1400 / 2110 * 100, 6))

    def test_total_median_uses_only_comuni_with_all_three_voices(self) -> None:
        rows = [comune("a", imu=(100, 50, 0), tari=(100, 50, 0), multe=(100, 50, 0)), comune("b", imu=(100, 100, 0))]
        total = etl.block(rows, 2025)["totale"]
        self.assertEqual((total["comuni"], total["completi"], total["mediana"]), (2, 1, 50.0))

    def test_missing_accounts_are_counted_and_an_empty_group_has_no_rate(self) -> None:
        missing = comune("a")
        missing["reported"] = set()
        block = etl.block([missing], 2025)
        self.assertEqual((block["comuni"], block["conRendiconto"]), (1, 0))
        self.assertIsNone(block["totale"]["tasso"])

    def test_non_positive_assessments_are_missing_not_zero(self) -> None:
        self.assertIsNone(etl.usable([0.0, 10.0, 0.0]))
        self.assertIsNone(etl.usable([-5.0, 0.0, 0.0]))
        self.assertEqual(etl.usable([10.004, 5.006, 0.0]), (10.0, 5.01, 0.0))

    def test_population_bands_have_no_gaps(self) -> None:
        self.assertEqual([etl.band(p) for p in (999, 1000, 4999, 5000, 19999, 20000, 99999, 100000)],
                         [0, 1, 1, 2, 2, 3, 4, 5])


class CrisisListTests(unittest.TestCase):
    COLUMNS = ["istat", "procedure", "stage"]

    def test_the_official_list_is_locked_by_content(self) -> None:
        official = {"columns": self.COLUMNS, "rows": [["001001", "D", "attiva"]], "totals": {"dissesti": 2, "riequilibri": 0}}
        digest = etl.canonical_sha(official)
        self.assertEqual(etl.crisis_states(official, digest), {"001001": "dissesto"})
        with self.assertRaises(etl.RiscossioneError):
            etl.crisis_states({**official, "rows": []}, digest)

    def test_dissesto_prevails_when_a_comune_has_two_procedures(self) -> None:
        official = {"columns": self.COLUMNS, "rows": [["001001", "D", "attiva"], ["001001", "R", "attiva"]], "totals": {}}
        self.assertEqual(etl.crisis_states(official, etl.canonical_sha(official)), {"001001": "dissesto"})


class ArchiveTests(unittest.TestCase):
    def test_only_the_expected_csv_is_opened(self) -> None:
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as archive:
            archive.writestr("Allegato d) Entrate per Categorie Enti Locali.pdf", "%PDF")
            archive.writestr("2025 Allegato d Entrate per Categorie Enti Locali.csv", "x")
        with zipfile.ZipFile(buffer) as archive:
            self.assertTrue(etl.csv_member(archive).endswith(".csv"))


def sample() -> dict:
    """Four Comuni through the real composition; tests/comuni-riscossione.test.mjs reads the same file."""
    official = {"columns": ["istat", "procedure"], "rows": [["063049", "R"], ["084003", "D"]],
                "totals": {"dissesti": 2, "riequilibri": 1}}
    spec = json.loads(etl.DEFAULT_SPEC.read_text(encoding="utf-8"))
    spec["crisis"]["officialSha256"] = etl.canonical_sha(official)
    spec["expectedComuni"], spec["expectedReported"] = 4, {"2024": 4, "2025": 3}
    geography = [["001001", "", "01", "Agliè", 1, 2585], ["058091", "", "12", "Roma", 1, 2747290],
                 ["063049", "", "15", "Napoli", 1, 909013], ["084003", "", "19", "Aragona", 1, 8700]]
    full = {"imu": [1000.0, 900.0, 50.0], "tari": [800.0, 400.0, 90.0], "multe": [200.0, 80.0, 10.0]}
    values = {2024: {code: full for code in ("001001", "058091", "063049", "084003")},
              2025: {"001001": {"imu": [100.0, 104.0, 0.0]}, "058091": full, "063049": {**full, "tari": [900.0, 300.0, 0.0]}}}
    return etl.compose(spec, geography, official, {2024: set(values[2024]), 2025: set(values[2025])}, values)


class ContractSampleTests(unittest.TestCase):
    FIXTURE = ROOT / "tests" / "fixtures" / "comuni-riscossione-sample.json"

    def test_the_node_contract_reads_what_the_etl_writes(self) -> None:
        self.assertEqual(json.loads(self.FIXTURE.read_text(encoding="utf-8")), json.loads(etl.serialize(sample())))

    def test_partitions_that_do_not_add_up_stop_the_build(self) -> None:
        data = sample()
        data["byRegion"].pop(0)
        with self.assertRaises(etl.RiscossioneError):
            etl.reconcile(data, {"expectedReported": {}})


if __name__ == "__main__":
    unittest.main()
