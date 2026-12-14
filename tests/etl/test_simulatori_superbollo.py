"""Build and contract checks for simulatori-superbollo from pinned CSVs."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

import simulatori_superbollo_build as build

ROOT = Path(__file__).resolve().parents[2]
RECEIPT = ROOT / "src" / "data" / "generated" / "simulatori-superbollo.receipt.json"
# Copia versionata dei parametri usata dal test di robustezza JS (lo snapshot completo non è in Git).
FIXTURE = ROOT / "tests" / "fixtures" / "simulatori-superbollo" / "parametri.json"


class SimulatoriSuperbolloBuildTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        # Costruisce lo snapshot in memoria dalle fonti bloccate: il file generato
        # resta fuori da Git e non esiste in CI.
        spec = build.load_verified_spec(build.DEFAULT_SPEC)
        cls.payload_bytes = build.serialize(build.build_snapshot(spec))
        cls.payload = json.loads(cls.payload_bytes)

    def test_build_matches_pins_and_contract(self) -> None:
        payload = self.payload
        self.assertEqual(payload["schemaVersion"], 1)
        self.assertEqual(payload["datasetId"], "simulatori-superbollo")
        self.assertTrue(any(m["id"] == "superbollo" for m in payload["misure"]))
        chiavi = [p["chiave"] for p in payload["parametri"]]
        self.assertEqual(len(chiavi), len(set(chiavi)))
        self.assertTrue(any(d["id"] == "gettito_2025" for d in payload["discrepanze"]))
        serie_keys = {(s["metrica"], s["anno"], s["perimetro"]) for s in payload["serie"]}
        self.assertEqual(len(serie_keys), len(payload["serie"]))

    def test_build_reproduces_the_receipt(self) -> None:
        receipt = json.loads(RECEIPT.read_text(encoding="utf-8"))
        self.assertEqual(build.sha256_bytes(self.payload_bytes), receipt["sourceSha256"])
        self.assertEqual(len(self.payload_bytes), receipt["sourceBytes"])

    def test_js_fixture_matches_built_parameters(self) -> None:
        fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
        self.assertEqual(fixture["parametri"], self.payload["parametri"])


if __name__ == "__main__":
    unittest.main()
