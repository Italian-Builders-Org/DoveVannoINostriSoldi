"""Regole dei pagamenti per il debito, su enti inventati con somme calcolate a mano."""

from __future__ import annotations

import copy
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import enti_debito as module  # noqa: E402

FIXTURE = ROOT / "tests" / "fixtures" / "enti-debito-sample.json"
PAYLOAD = "src/data/generated/enti-debito.json"
# key, SIOPE code, IPA code, type, full name, province, region
ALFA = ("000000001", "r_alfa", "REGIONE", "REGIONE ALFA", "Capoluogo", "Alfa")
BETA = ("000000002", "p_beta", "PROVINCIA", "AMMINISTRAZIONE PROVINCIALE DI BETA", "Beta", "Alfa")
GAMMA = ("000000003", "", "PROVINCIA", "PROVINCIA DEL GAMMA", "Gamma", "")
METRO = ("000000004", "cmdelta", "CITTA_METROP", "CITTA' METROPOLITANA DI DELTA", "Delta", "Alfa")
LABELS = {
    "1.01.01.01.001": "Stipendi", "1.07.05.04.003": "Interessi su mutui", "1.07.06.01.001": "Flussi periodici netti in uscita",
    "4.03.01.04.003": "Rimborso mutui", "4.04.04.01.001": "Rimborso prestiti - Derivati",
}


def row(who, year, month, code, cents):
    siope, ipa, kind, name, province, region = who
    return {"entityCode": siope, "codiceIpa": ipa, "entityType": kind, "entityName": name, "province": province, "region": region,
            "year": str(year), "month": str(month), "managementCode": code, "managementLabel": LABELS.get(code, code), "titleCode": code[0], "amountCents": str(cents)}


ROWS = [
    # Alfa 2025: interest 300 + 100 of derivatives, loans 500 + 200 of derivatives, out of 10,000.
    row(ALFA, 2025, 6, "1.07.05.04.003", 10000), row(ALFA, 2025, 12, "1.07.05.04.003", 20000), row(ALFA, 2025, 12, "1.07.06.01.001", 10000),
    row(ALFA, 2025, 6, "4.03.01.04.003", 50000), row(ALFA, 2025, 12, "4.04.04.01.001", 20000), row(ALFA, 2025, 1, "1.01.01.01.001", 890000),
    row(ALFA, 2026, 1, "1.01.01.01.001", 500000), row(ALFA, 2026, 2, "1.07.05.04.003", 2500),
    # Beta 2025: interest observed and equal to zero, no loan rows at all.
    row(BETA, 2025, 1, "1.07.05.04.003", 0), row(BETA, 2025, 2, "1.01.01.01.001", 40000),
    row(BETA, 2026, 1, "1.01.01.01.001", 3000),
    # Gamma is outside the IPA register and stops in 2025.
    row(GAMMA, 2025, 3, "4.03.01.04.003", 1500), row(GAMMA, 2025, 3, "1.01.01.01.001", 8500),
    row(METRO, 2025, 5, "1.01.01.01.001", 70000), row(METRO, 2026, 5, "1.01.01.01.001", 7000),
]


def source(year):
    return {"acquisitionDate": "2026-09-07T00:11:56+00:00", "siopeOwner": "Titolare di prova", "siopeMovementsUrl": f"https://example.org/{year}.zip", "siopeMovementsSha256": str(year)[-1] * 64}


PROVENANCE = {"releaseId": "a1" * 32, "acquiredAt": "2026-09-07T00:11:56+00:00", "sources": {"2025": source(2025), "2026": source(2026)}}


def year(number, months, loans, total):
    return {"year": number, "status": "available", "amountCents": total, "monthsObserved": months, "titles": [{"code": "1", "amountCents": total - loans}, {"code": "4", "amountCents": loans}] if loans else [{"code": "1", "amountCents": total}]}


DETAIL = {"entities": [
    {"codiceIpa": "r_alfa", "entityType": "REGIONE", "years": [year(2025, [1, 6, 12], 70000, 1000000), year(2026, [1, 2], 0, 502500)]},
    {"codiceIpa": "p_beta", "entityType": "PROVINCIA", "years": [year(2025, [1, 2], 0, 40000), year(2026, [1], 0, 3000)]},
    {"codiceIpa": "cmdelta", "entityType": "CITTA_METROP", "years": [year(2025, [5], 0, 70000), year(2026, [5], 0, 7000)]},
    {"codiceIpa": "asl", "entityType": "ASL", "years": [year(2025, [1], 0, 1)]},
]}


def sample():
    return module.compose(ROWS, DETAIL, PROVENANCE)


class EntiDebitoTests(unittest.TestCase):
    def broken(self, message, rows=ROWS, detail=DETAIL):
        with self.assertRaisesRegex(module.EntiDebitoError, message):
            module.compose(rows, detail, PROVENANCE)

    def test_interest_and_loans_are_summed_apart_by_kind_of_authority(self) -> None:
        totals = {(r[0], r[1]): r[2:] for r in sample()["totali"]["rows"]}
        self.assertEqual(totals["REGIONE", 2025], [1, 1000000, 40000, 70000])
        self.assertEqual(totals["PROVINCIA", 2025], [2, 50000, 0, 1500])
        self.assertEqual(totals["REGIONE", 2026], [1, 502500, 2500, 0])
        self.assertEqual(totals["PROVINCIA", 2026], [1, 3000, 0, 0], "un ente cessato non conta negli anni senza pagamenti")

    def test_absent_is_not_zero(self) -> None:
        rows = [r for r in sample()["dettaglio"]["rows"] if r[0] == "p_beta"]
        self.assertEqual(rows, [["p_beta", 2025, "1.07.05.04.003", 0]])

    def test_an_authority_outside_the_register_keeps_its_payments(self) -> None:
        entity = next(r for r in sample()["enti"]["rows"] if r[0] == "siope-000000003")
        self.assertEqual(entity, ["siope-000000003", None, "Gamma", "provincia", None, "000000003"])

    def test_only_a_file_taken_after_the_year_is_a_whole_year(self) -> None:
        self.assertEqual([(p["anno"], p["completo"]) for p in sample()["periodi"]], [(2025, True), (2026, False)])

    def test_unknown_debt_code_or_changed_totals_stop_the_build(self) -> None:
        self.broken("senza classe", [*ROWS, row(ALFA, 2025, 1, "1.07.03.01.001", 1)])
        self.broken("titolo 7 inatteso", [*ROWS, {**row(ALFA, 2025, 1, "4.03.01.04.003", 1), "titleCode": "7"}])
        self.broken("non coincidono con la scheda", ROWS[1:])
        detail = copy.deepcopy(DETAIL)
        detail["entities"][0]["years"][0]["titles"][1]["amountCents"] -= 1
        self.broken("non coincidono con la scheda", detail=detail)
        self.broken("due enti", [*ROWS, {**row(ALFA, 2025, 1, "1.01.01.01.001", 1), "entityCode": "000000009"}])
        self.broken("gli enti non coincidono", [r for r in ROWS if r["codiceIpa"] != "cmdelta"])

    def test_a_name_of_another_authority_is_refused(self) -> None:
        self.broken("non corrisponde", [{**r, "province": "Omega"} if r["codiceIpa"] == "p_beta" else r for r in ROWS])

    def test_fixture_of_the_node_tests_is_this_output(self) -> None:
        text = json.dumps(sample(), ensure_ascii=False, indent=1) + "\n"
        if os.environ.get("DVNS_WRITE_FIXTURES") == "1":
            FIXTURE.write_text(text, encoding="utf-8")
        self.assertEqual(FIXTURE.read_text(encoding="utf-8"), text)

    def test_full_payload_is_excluded_from_git_and_registered(self) -> None:
        registry = json.loads((ROOT / "scripts" / "ci" / "generated-artifacts.json").read_text(encoding="utf-8"))
        self.assertIn(PAYLOAD, {item["path"] for item in registry["exclusions"]})
        ignored = subprocess.run(["git", "check-ignore", "-q", PAYLOAD], cwd=ROOT, check=False)
        self.assertEqual(ignored.returncode, 0, "il payload deve restare fuori da Git")


if __name__ == "__main__":
    unittest.main()
