import copy
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))
import mef_swiss_border_municipalities as etl  # noqa: E402


class MefSwissBorderMunicipalitiesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.spec = etl.load_spec(etl.DEFAULT_SPEC)
        cls.rows = etl.load_transcription(cls.spec)
        cls.geography = etl.load_reference(cls.spec, "geography")
        cls.irpef = etl.load_reference(cls.spec, "irpef")
        cls.snapshot = etl.build_snapshot(cls.rows, cls.spec, cls.geography, cls.irpef)

    def build(self, rows=None, spec=None) -> dict:
        return etl.build_snapshot(
            rows if rows is not None else self.rows,
            spec if spec is not None else self.spec,
            self.geography,
            self.irpef,
        )

    def test_committed_artifact_is_rebuilt_byte_for_byte_and_check_passes(self) -> None:
        self.assertEqual(etl.encode(self.snapshot), etl.output_path(self.spec).read_bytes())
        result = subprocess.run(
            [sys.executable, "scripts/etl/mef_swiss_border_municipalities.py", "--check"],
            cwd=ROOT, capture_output=True, text=True, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_518_list_rows_become_517_irpef_municipalities_through_the_declared_merger(self) -> None:
        municipalities = {row[0]: row for row in self.snapshot["municipalities"]}
        self.assertEqual(self.snapshot["counts"], {"listRows": 518, "irpefMunicipalities": 517})
        self.assertNotIn("013199", municipalities)
        self.assertNotIn("013228", municipalities)
        merged = municipalities["013256"]
        self.assertEqual(merged[2], "Uggiate con Ronago")
        self.assertEqual(sorted(merged[4]), [133, 152])
        # Known border municipalities from issue #869 and the decree's Annex 1.
        for code in ("012059", "013044", "103041", "012119", "007071"):
            self.assertIn(code, municipalities)
        self.assertEqual(municipalities["012119"][2], "Saronno")
        self.assertEqual(municipalities["012119"][3], "VA")

    def test_far_municipalities_are_not_flagged(self) -> None:
        codes = {row[0] for row in self.snapshot["municipalities"]}
        for code in ("015146", "058091", "001272", "016024"):  # Milano, Roma, Torino, Bergamo
            self.assertNotIn(code, codes)

    def test_a_numbering_gap_fails_closed(self) -> None:
        rows = [dict(row, numero=999) if row["numero"] == 200 else row for row in self.rows]
        with self.assertRaisesRegex(etl.SnapshotError, "numerazione"):
            self.build(rows=rows)

    def test_a_duplicate_code_fails_closed(self) -> None:
        rows = copy.deepcopy(self.rows)
        rows[1]["codice_istat"] = rows[0]["codice_istat"]
        with self.assertRaisesRegex(etl.SnapshotError, "duplicato|nome|ordine"):
            self.build(rows=rows)

    def test_a_name_that_does_not_match_istat_fails_closed(self) -> None:
        rows = copy.deepcopy(self.rows)
        rows[10]["comune"] = "Comune inventato"
        with self.assertRaisesRegex(etl.SnapshotError, "nome"):
            self.build(rows=rows)

    def test_a_code_in_the_wrong_province_fails_closed(self) -> None:
        rows = copy.deepcopy(self.rows)
        saronno = next(row for row in rows if row["comune"] == "Saronno")
        saronno["provincia"] = "Como"
        with self.assertRaisesRegex(etl.SnapshotError, "provincia"):
            self.build(rows=rows)

    def test_a_missing_decree_annex_name_fails_closed(self) -> None:
        rows = [row for row in self.rows if row["comune"] != "Stresa"]
        rows = [dict(row, numero=index) for index, row in enumerate(rows, start=1)]
        spec = copy.deepcopy(self.spec)
        spec["expected"] = {"listRows": 517, "irpefMunicipalities": 516}
        with self.assertRaisesRegex(etl.SnapshotError, "Allegato 1"):
            self.build(rows=rows, spec=spec)

    def test_an_undeclared_merger_fails_closed(self) -> None:
        spec = copy.deepcopy(self.spec)
        spec["successions"] = []
        with self.assertRaisesRegex(etl.SnapshotError, "IRPEF"):
            self.build(spec=spec)

    def test_a_transcription_hash_drift_fails_closed(self) -> None:
        spec = copy.deepcopy(self.spec)
        spec["transcription"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(etl.SnapshotError, "trascrizione"):
            etl.load_transcription(spec)


if __name__ == "__main__":
    unittest.main()
