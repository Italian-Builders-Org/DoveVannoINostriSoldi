"""Build and contract checks for simulatori-superbollo from pinned CSVs."""

from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class SimulatoriSuperbolloBuildTests(unittest.TestCase):
    def test_build_matches_pins_and_contract(self) -> None:
        proc = subprocess.run(
            ["python3", "scripts/etl/simulatori_superbollo_build.py"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr or proc.stdout)
        payload = json.loads((ROOT / "src/data/generated/simulatori-superbollo.json").read_text(encoding="utf-8"))
        self.assertEqual(payload["schemaVersion"], 1)
        self.assertEqual(payload["datasetId"], "simulatori-superbollo")
        self.assertTrue(any(m["id"] == "superbollo" for m in payload["misure"]))
        chiavi = [p["chiave"] for p in payload["parametri"]]
        self.assertEqual(len(chiavi), len(set(chiavi)))
        self.assertTrue(any(d["id"] == "gettito_2025" for d in payload["discrepanze"]))
        serie_keys = {(s["metrica"], s["anno"], s["perimetro"]) for s in payload["serie"]}
        self.assertEqual(len(serie_keys), len(payload["serie"]))


if __name__ == "__main__":
    unittest.main()