"""Verifiche offline sul perimetro sisma 2016."""
from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class Sisma2016EtlTest(unittest.TestCase):
    def run_sisma(self, *args: str) -> subprocess.CompletedProcess[str]:
        env = {"PYTHONPATH": "scripts/etl:scripts/ci", "DVNS_OFFLINE_GUARD": "1", **dict(__import__("os").environ)}
        return subprocess.run(
            ["python3", "scripts/etl/sisma_2016.py", *args],
            cwd=ROOT,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )

    def test_corpus_and_study_check(self):
        for flag in ("--check-corpus", "--check-study"):
            proc = self.run_sisma(flag)
            self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)

    def test_gare_deduplication_documented(self):
        snap = json.loads((ROOT / "src/data/generated/sisma-2016-centro-italia.json").read_bytes())
        self.assertGreaterEqual(snap["gare"]["cigUnici"], 7000)
        self.assertLess(snap["gare"]["cigUnici"], snap["gare"]["righe"])


if __name__ == "__main__":
    unittest.main()