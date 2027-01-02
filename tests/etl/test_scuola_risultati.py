"""School spending and results: the ways the comparison between regions can go wrong without a visible error."""

from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import scuola_risultati as etl  # noqa: E402

SPEC = json.loads((ROOT / "scripts/etl/specs/scuola-risultati.source.json").read_text(encoding="utf-8"))
OUTPUT = ROOT / SPEC["output"]["path"]
PUPILS = "REF_AREA,DATA_TYPE,TYPE_SCHOOL_MANAGEMENT,SCHOOL_YEAR,TYPE_SCHOOL,TIME_PERIOD,OBS_VALUE\n"


class StateTests(unittest.TestCase):
    HEAD = ("Regione", "Liv CE", "Codice", "Descr", "Liv", "Missione", "Descr", "2024", "2023")

    def rows(self, staff: float = 100) -> list[tuple]:
        def row(level: str, code: str, value: float, mission: str = "m_22") -> tuple:
            return ("Veneto", level, code, "", "1", mission, "", value, 1)

        return [self.HEAD, row("1", "c_01", staff), row("1", "c_04", 20), row("2", "c_04_02", 20), row("1", "c_22", 5),
                row("1", "c_01", 999, "m_23"), row("0", "Spesa Corrente", 120), row("0", "Totale Spese", 125)]

    def test_other_missions_and_sublevels_are_not_added(self) -> None:
        self.assertEqual(etl.read_state(self.rows(), 2024)["veneto"]["c_01"], 0.1)

    def test_categories_that_do_not_give_the_total_are_refused(self) -> None:
        with self.assertRaises(etl.ScuolaError):
            etl.read_state(self.rows(staff=90_000), 2024)

    def test_cpt_and_rgs_must_agree(self) -> None:
        state = {"Totale Spese": 125.0, "c_04": 20.0, "c_22": 5.0}
        etl.same_state_spending(state, {"centrali": 101.0}, "veneto", 2024)
        with self.assertRaises(etl.ScuolaError):
            etl.same_state_spending(state, {"centrali": 125.0}, "veneto", 2024)


class LocalTests(unittest.TestCase):
    def sheet(self) -> list[tuple]:
        def block(title: str, scale: int) -> list[tuple]:
            return [(title, None, None), ("Istruzione universitaria", 0, 1e6 * scale), ("Istruzione tecnica superiore", 0, 2e6 * scale), ("TOTALE MISSIONE 4", 0, 10e6 * scale)]

        return [*block("Spese correnti - Impegni", 50), *block("Spese correnti - Pagamenti in c/competenza", 2), *block("Spese correnti - Pagamenti in c/residui", 1)]

    def test_payments_only_without_universities(self) -> None:
        self.assertEqual(etl.read_local({"VENETO": self.sheet()}, 2), {"veneto": 21.0})

    def test_a_missing_block_is_an_error(self) -> None:
        with self.assertRaises(etl.ScuolaError):
            etl.read_local({"VENETO": self.sheet()[:8]}, 2)


class PupilTests(unittest.TestCase):
    def test_istat_writes_the_year_in_which_the_school_year_ends(self) -> None:
        text = PUPILS + "".join(f"IT,ENR,{kind},ALL,ALL,2025,{n}\n" for kind, n in (("ALL", 10), ("STA", 7), ("PUB_NSTA", 1), ("PRI", 2), ("PUB", 8)))
        self.assertEqual(list(etl.read_pupils(text)), [("IT", 2024)])

    def test_managements_that_do_not_give_the_total_are_refused(self) -> None:
        with self.assertRaises(etl.ScuolaError):
            etl.read_pupils(PUPILS + "IT,ENR,ALL,ALL,ALL,2025,10\nIT,ENR,STA,ALL,ALL,2025,7\n")


class ResultTests(unittest.TestCase):
    def lines(self, share: str = "66,5") -> list[str]:
        head = "Aggregato_territoriale;aggregazione;Denominazione;Grado;Materia;Anno;Punteggio_wle_medio;media_ESCS;Perc_traguardi"
        rows = [f"Regione;Totale;VENETO;8;{subject};2023-24;204,6;-,01;{share}" for subject in ("Italiano", "Matematica")]
        return [head, *rows, "Regione;Femmina;VENETO;8;Italiano;2023-24;1;1;1", "Provincia;Totale;VENETO;8;Italiano;2023-24;1;1;1"]

    def test_only_the_whole_region_is_read_and_the_year_is_the_one_of_the_test(self) -> None:
        self.assertEqual(etl.read_results(self.lines(), {"veneto": "ITD3"}, [2024], [8])[0], [2024, 8, "italiano", "ITD3", 204.6, 66.5, -0.01])

    def test_missing_codes_and_regions_are_errors(self) -> None:
        with self.assertRaises(etl.ScuolaError):
            etl.read_results(self.lines("888"), {"veneto": "ITD3"}, [2024], [8])
        with self.assertRaises(etl.ScuolaError):
            etl.read_results(self.lines(), {"veneto": "ITD3", "lazio": "ITE4"}, [2024], [8])


class SnapshotTests(unittest.TestCase):
    def setUp(self) -> None:
        self.data = json.loads(OUTPUT.read_text(encoding="utf-8"))

    def test_committed_snapshot_is_the_declared_one(self) -> None:
        etl.check(SPEC)

    def test_known_values(self) -> None:
        results = {tuple(row[:4]): row[4:] for row in self.data["risultati"]["rows"]}
        self.assertEqual([round(n, 1) for n in results[2024, 8, "matematica", "ITG1"][:2]], [178.8, 37.7])
        self.assertEqual([round(n, 1) for n in results[2024, 8, "matematica", "IT"][:2]], [195.2, 56.0])
        pisa = {area["nome"]: area for area in self.data["pisa"]["aree"]}
        self.assertEqual(pisa["Sud"]["matematica"], [436.5, 6.6])

    def test_an_altered_file_is_refused(self) -> None:
        def region(data: dict) -> None:
            del data["spesa"]["rows"][4]

        def pupils(data: dict) -> None:
            data["alunni"]["rows"][0][3] = data["alunni"]["rows"][0][2] + 1

        def results(data: dict) -> None:
            data["risultati"]["rows"][7][5] = 166.5

        def apart(data: dict) -> None:
            data["pisa"]["aree"][0]["regioni"].append("ITG1")

        for change in (region, pupils, results, apart):
            altered = copy.deepcopy(self.data)
            change(altered)
            with self.subTest(change.__name__), self.assertRaises(etl.ScuolaError):
                etl.validate(altered)


if __name__ == "__main__":
    unittest.main()
