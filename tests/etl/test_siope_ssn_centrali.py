"""SIOPE regional payment centres of the health service: the checks that stop a wrong attribution.

Behaviour first: a central code is attributed to an ASL only when the locked spec
names it and the SIOPE registry still carries the same name and type; a centre
with movements that the spec does not classify stops the build; pooled regional
management is never split across ASL; a year without movements stays null, never
zero; the classified totals add up to every GEST_PAGAM_SSN movement of the year.
"""

from __future__ import annotations

import copy
import json
import unittest
from collections import Counter
from pathlib import Path

import siope_ssn_centrali as centrali

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/siope-ssn-centrali.source.json"

REGISTRY = {
    "C1": centrali.Identity("C1", "CENTRALE PAGAMENTI PER ASL UNO", "111", "GEST_PAGAM_SSN"),
    "C2": centrali.Identity("C2", "GESTIONE UNICA REGIONALE", "111", "GEST_PAGAM_SSN"),
    "C3": centrali.Identity("C3", "CENTRALE PAGAMENTI PER OSPEDALE", "111", "GEST_PAGAM_SSN"),
    "A1": centrali.Identity("A1", "ASL UNO", "222", "ASL"),
}
SPEC_MINI = {
    "years": [2024, 2025],
    "entityType": "GEST_PAGAM_SSN",
    "attributed": [{"centralCode": "C1", "registryName": "CENTRALE PAGAMENTI PER ASL UNO", "codiceIpa": "asl_uno", "basis": "nome"}],
    "pooled": [{"centralCode": "C2", "registryName": "GESTIONE UNICA REGIONALE", "region": "Regione", "appliesTo": ["asl_uno"], "note": "non ripartita"}],
    "excluded": [{"centralCode": "C3", "registryName": "CENTRALE PAGAMENTI PER OSPEDALE", "reason": "ospedale"}],
}
MOVEMENTS = {
    2024: {"C1": Counter({2: 1000, 3: 500}), "C2": Counter({1: 7000}), "C3": Counter({5: 300})},
    2025: {"C1": Counter({1: 200}), "C3": Counter({1: 10})},
}


class ClassifyTests(unittest.TestCase):
    def test_attributes_pools_and_excludes_with_monthly_detail(self) -> None:
        out = centrali.classify(SPEC_MINI, REGISTRY, MOVEMENTS)
        by_code = {row["centralCode"]: row for row in out["centrals"]}
        self.assertEqual(by_code["C1"]["role"], "attributed")
        self.assertEqual(by_code["C1"]["codiceIpa"], "asl_uno")
        first = by_code["C1"]["years"][0]
        self.assertEqual((first["year"], first["amountCents"], first["monthsObserved"]), (2024, 1500, [2, 3]))
        self.assertEqual(by_code["C2"]["role"], "pooled")
        self.assertEqual(by_code["C2"]["appliesTo"], ["asl_uno"])
        self.assertEqual(by_code["C3"]["role"], "excluded")

    def test_a_year_without_movements_is_null_not_zero(self) -> None:
        out = centrali.classify(SPEC_MINI, REGISTRY, MOVEMENTS)
        pooled = next(row for row in out["centrals"] if row["centralCode"] == "C2")
        y2025 = next(item for item in pooled["years"] if item["year"] == 2025)
        self.assertIsNone(y2025["amountCents"])
        self.assertEqual(y2025["monthsObserved"], [])

    def test_classified_totals_reconcile_with_every_centre_movement(self) -> None:
        out = centrali.classify(SPEC_MINI, REGISTRY, MOVEMENTS)
        self.assertEqual(out["reconciliation"]["2024"], {"allCents": 8800, "attributedCents": 1500, "pooledCents": 7000, "excludedCents": 300})
        self.assertEqual(out["reconciliation"]["2025"]["allCents"], 210)

    def test_an_unclassified_centre_with_movements_stops_the_build(self) -> None:
        registry = dict(REGISTRY, C4=centrali.Identity("C4", "NUOVA CENTRALE", "111", "GEST_PAGAM_SSN"))
        movements = copy.deepcopy(MOVEMENTS)
        movements[2025]["C4"] = Counter({4: 1})
        with self.assertRaisesRegex(centrali.CentraliError, "C4"):
            centrali.classify(SPEC_MINI, registry, movements)

    def test_a_renamed_centre_stops_the_build(self) -> None:
        registry = dict(REGISTRY, C1=centrali.Identity("C1", "CENTRALE PAGAMENTI PER ASL DUE", "111", "GEST_PAGAM_SSN"))
        with self.assertRaisesRegex(centrali.CentraliError, "denominazione"):
            centrali.classify(SPEC_MINI, registry, MOVEMENTS)

    def test_a_code_of_another_type_cannot_be_classified(self) -> None:
        spec = copy.deepcopy(SPEC_MINI)
        spec["excluded"].append({"centralCode": "A1", "registryName": "ASL UNO", "reason": "x"})
        with self.assertRaisesRegex(centrali.CentraliError, "tipo"):
            centrali.classify(spec, REGISTRY, MOVEMENTS)

    def test_a_code_is_classified_once(self) -> None:
        spec = copy.deepcopy(SPEC_MINI)
        spec["excluded"].append({"centralCode": "C1", "registryName": "CENTRALE PAGAMENTI PER ASL UNO", "reason": "x"})
        with self.assertRaisesRegex(centrali.CentraliError, "più volte"):
            centrali.classify(spec, REGISTRY, MOVEMENTS)


class RealSpecTests(unittest.TestCase):
    def test_spec_attributes_only_asl_published_on_the_site(self) -> None:
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        detail = json.loads((ROOT / "src/data/generated/siope-nonmunicipal-detail.json").read_text(encoding="utf-8"))
        asl = {entity["codiceIpa"] for entity in detail["entities"] if entity["entityType"] == "ASL"}
        targets = {row["codiceIpa"] for row in spec["attributed"]} | {code for row in spec["pooled"] for code in row["appliesTo"]}
        self.assertEqual(targets - asl, set())
        for entry in spec["artefacts"].values():
            self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$")
            self.assertTrue(entry["url"].startswith("https://www.siope.it/"))


if __name__ == "__main__":
    unittest.main()
