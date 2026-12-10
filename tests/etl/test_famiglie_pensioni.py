"""Famiglie e pensioni: lettura fail-closed delle risposte Eurostat JSON-stat.

Ogni caso riproduce un guasto possibile della fonte: byte diversi da quelli
vincolati, una revisione silenziosa, una cella che sparisce, un flag nuovo,
una cifra più fine di quella pubblicata, una lacuna nuova nei dati demografici
e una somma vecchiaia + superstiti che non torna.
"""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import famiglie_pensioni as etl  # noqa: E402


def jsonstat(dims: dict[str, list[str]], values: dict[tuple[str, ...], float], *, status=None,
             structure="SPR_EXP_FUNC", updated="2026-10-26T23:00:00+0100") -> bytes:
    ids = list(dims)
    sizes = [len(dims[k]) for k in ids]
    out_values, out_status = {}, {}
    for key, value in values.items():
        idx = 0
        for dim, code in zip(ids, key):
            idx = idx * len(dims[dim]) + dims[dim].index(code)
        out_values[str(idx)] = value
        if status and key in status:
            out_status[str(idx)] = status[key]
    doc = {
        "version": "2.0", "class": "dataset", "source": "ESTAT", "updated": updated,
        "id": ids, "size": sizes, "value": out_values, "status": out_status,
        "dimension": {k: {"category": {"index": {c: i for i, c in enumerate(v)}}} for k, v in dims.items()},
        "extension": {"datastructure": {"id": structure, "agencyId": "ESTAT", "version": "27.0"}},
    }
    return json.dumps(doc).encode()


ASSET = {
    "datasetCode": "spr_exp_func",
    "structure": {"id": "SPR_EXP_FUNC", "agencyId": "ESTAT", "version": "27.0"},
    "sourceUpdated": "2026-10-26T23:00:00+0100",
    "keyDimensions": ["spfunc", "geo", "time"],
    "fixed": {"unit": "PC_GDP"},
    "codes": {"spfunc": ["OLD", "SRV", "OLD_SRV"], "geo": ["IT"], "time": ["2024"]},
    "decimals": 2,
    "expectedGaps": [],
}
DIMS = {"unit": ["PC_GDP"], "spfunc": ["OLD", "SRV", "OLD_SRV"], "geo": ["IT"], "time": ["2024"]}
GOOD = {("PC_GDP", "OLD", "IT", "2024"): 14.53, ("PC_GDP", "SRV", "IT", "2024"): 2.39, ("PC_GDP", "OLD_SRV", "IT", "2024"): 16.92}


class ReadTests(unittest.TestCase):
    def test_well_formed_response_is_read_in_hundredths(self) -> None:
        cells, gaps = etl.read_asset("x", jsonstat(DIMS, GOOD, status={("PC_GDP", "OLD", "IT", "2024"): "p"}), ASSET)
        self.assertEqual(gaps, [])
        self.assertIn(["OLD", "IT", 2024, 1453, "p"], cells)
        self.assertIn(["OLD_SRV", "IT", 2024, 1692, None], cells)

    def test_a_silent_revision_of_the_source_is_refused(self) -> None:
        with self.assertRaisesRegex(etl.SnapshotError, "updated"):
            etl.read_asset("x", jsonstat(DIMS, GOOD, updated="2027-01-01T00:00:00+0100"), ASSET)

    def test_a_missing_required_cell_is_not_turned_into_zero(self) -> None:
        values = dict(GOOD)
        del values[("PC_GDP", "SRV", "IT", "2024")]
        with self.assertRaisesRegex(etl.SnapshotError, "lacuna non prevista"):
            etl.read_asset("x", jsonstat(DIMS, values), ASSET)

    def test_a_declared_gap_is_kept_as_a_gap(self) -> None:
        values = dict(GOOD)
        del values[("PC_GDP", "SRV", "IT", "2024")]
        asset = {**ASSET, "expectedGaps": [["SRV", "IT", 2024]]}
        cells, gaps = etl.read_asset("x", jsonstat(DIMS, values), asset)
        self.assertEqual(gaps, [["SRV", "IT", 2024]])
        self.assertEqual(len(cells), 2)

    def test_a_declared_gap_that_gets_filled_is_also_a_change(self) -> None:
        asset = {**ASSET, "expectedGaps": [["SRV", "IT", 2024]]}
        with self.assertRaisesRegex(etl.SnapshotError, "lacuna dichiarata"):
            etl.read_asset("x", jsonstat(DIMS, GOOD), asset)

    def test_an_unknown_status_flag_is_refused(self) -> None:
        with self.assertRaisesRegex(etl.SnapshotError, "flag"):
            etl.read_asset("x", jsonstat(DIMS, GOOD, status={("PC_GDP", "OLD", "IT", "2024"): "z"}), ASSET)

    def test_more_precision_than_declared_is_refused(self) -> None:
        values = {**GOOD, ("PC_GDP", "OLD", "IT", "2024"): 14.531}
        with self.assertRaisesRegex(etl.SnapshotError, "precisione"):
            etl.read_asset("x", jsonstat(DIMS, values), ASSET)

    def test_a_different_structure_is_refused(self) -> None:
        with self.assertRaisesRegex(etl.SnapshotError, "struttura"):
            etl.read_asset("x", jsonstat(DIMS, GOOD, structure="SPR_NET_FUNC"), ASSET)

    def test_an_extra_or_missing_code_is_refused(self) -> None:
        dims = {**DIMS, "geo": ["IT", "FR"]}
        with self.assertRaisesRegex(etl.SnapshotError, "codici"):
            etl.read_asset("x", jsonstat(dims, GOOD), ASSET)


class IntegrityTests(unittest.TestCase):
    def test_bytes_different_from_the_lock_are_refused(self) -> None:
        with self.assertRaisesRegex(etl.SnapshotError, "sha256"):
            etl.verify_bytes("x", b"{}", {"bytes": 2, "sha256": "0" * 64})

    def test_old_plus_survivors_must_match_their_published_sum(self) -> None:
        cells = [["OLD", "IT", 2024, 1453, None], ["SRV", "IT", 2024, 239, None], ["OLD_SRV", "IT", 2024, 1692, None]]
        etl.check_old_survivors(cells)
        cells[2][3] = 1700
        with self.assertRaisesRegex(etl.SnapshotError, "vecchiaia"):
            etl.check_old_survivors(cells)


class CommittedArtifactTests(unittest.TestCase):
    def test_committed_artifact_matches_the_lock(self) -> None:
        etl.check(etl.DEFAULT_SPEC, etl.DEFAULT_OUTPUT)


if __name__ == "__main__":
    unittest.main()
