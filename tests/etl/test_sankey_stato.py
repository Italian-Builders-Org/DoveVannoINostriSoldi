"""Sankey of the 2025 State budget (issue #1119): the two sides must balance to the cent.

Behaviour first: every tax row is allocated in full across the 34 missions, every
mission receives the exact sum of its incoming links, the tax side equals the
mission side, and any rounding residue stays on the side it belongs to.
"""

from __future__ import annotations

import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import sankey_stato as sankey


ROOT = Path(__file__).resolve().parents[2]
SNAPSHOT = ROOT / "src/data/generated/bilancio-stato.json"
SPEC = json.loads((ROOT / "scripts/etl/specs/bilancio-stato.source.json").read_text(encoding="utf-8"))


def sample_network() -> dict:
    taxes, official_revenue, missions, official_impegni, official_pagamenti, snapshot_sha = sankey.snapshot_inputs(SNAPSHOT, SPEC)
    return sankey.build_network(
        taxes,
        official_revenue,
        missions,
        official_impegni,
        "unit-test",
        "2027-01-02",
        snapshot_sha,
    )


class SnapshotNetworkTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.network = sample_network()

    def test_the_two_sides_balance(self) -> None:
        totals = self.network["totals"]
        taxes = [n for n in self.network["nodes"] if n["group"] == "tax"]
        missions = [n for n in self.network["nodes"] if n["group"] == "mission"]
        self.assertEqual(len(taxes), 13)
        self.assertEqual(len(missions), 34)
        self.assertEqual(sum(n["value"] for n in taxes), totals["taxRevenue"])
        self.assertEqual(sum(n["value"] for n in missions), totals["allocated"])
        self.assertEqual(totals["taxRevenue"], totals["allocated"])
        self.assertEqual(sum(link["value"] for link in self.network["links"]), totals["allocated"])
        # The published RGS components are rounded to 0,1 M€: the source total can differ by that rounding.
        self.assertLessEqual(abs(totals["taxRevenue"] - totals["taxRevenueOfficial"]), totals["roundingTolerance"])

    def test_every_tax_row_and_mission_column_sums_exactly(self) -> None:
        outgoing: dict[str, int] = {}
        incoming: dict[str, int] = {}
        for link in self.network["links"]:
            outgoing[link["source"]] = outgoing.get(link["source"], 0) + link["value"]
            incoming[link["target"]] = incoming.get(link["target"], 0) + link["value"]
        for node in self.network["nodes"]:
            if node["group"] == "tax":
                self.assertEqual(outgoing[node["id"]], node["value"], node["code"])
            else:
                self.assertEqual(incoming[node["id"]], node["value"], node["code"])

    def test_mission_shares_follow_published_spending(self) -> None:
        totals = self.network["totals"]
        for node in self.network["nodes"]:
            if node["group"] != "mission":
                continue
            expected = totals["taxRevenue"] * node["spending"] / totals["missionSpending"]
            # One cent at most per tax row is rounded to the nearest mission.
            self.assertLessEqual(abs(node["value"] - expected), 13)
        # The largest mission (public debt in the 2025 table 11) gets the largest share.
        largest = max((n for n in self.network["nodes"] if n["group"] == "mission"), key=lambda n: n["value"])
        self.assertEqual(largest["code"], "034")

    def test_unitary_budget_note_and_provenance_are_explicit(self) -> None:
        self.assertIn("principio di unità", self.network["method"]["principioUnita"])
        self.assertIn("illustrativa", self.network["method"]["principioUnita"])
        self.assertTrue(all(source["url"].startswith("https://") for source in self.network["sources"]))
        self.assertTrue(any(source["id"] == "openbdap-entrate" for source in self.network["sources"]))
        self.assertEqual(self.network["unit"], "EUR_CENTS")

    def test_the_checked_in_snapshot_is_the_one_reported(self) -> None:
        self.assertEqual(self.network["modes"]["verifiedSnapshotSha256"], SPEC["output"]["sha256"])
        self.assertLessEqual(
            abs(self.network["totals"]["taxRevenue"] - self.network["totals"]["taxRevenueOfficial"]),
            self.network["totals"]["roundingTolerance"],
        )
        self.assertLessEqual(
            abs(self.network["totals"]["missionSpending"] - self.network["totals"]["missionSpendingOfficial"]),
            self.network["totals"]["roundingTolerance"],
        )

    def test_alternate_measures_use_their_own_totals_and_method(self) -> None:
        taxes, official_revenue, missions, official_impegni, official_pagamenti, snapshot_sha = sankey.snapshot_inputs(
            SNAPSHOT, SPEC, "incassato"
        )
        network = sankey.build_network(
            taxes,
            official_revenue,
            missions,
            official_pagamenti,
            "unit-test",
            "2027-01-02",
            snapshot_sha,
            "incassato",
            "pagamenti",
        )
        self.assertEqual(network["modes"]["revenueMeasure"], "incassato")
        self.assertEqual(network["modes"]["spendingMeasure"], "pagamenti")
        self.assertIn("incassate", network["method"]["revenue"])
        self.assertIn("pagamenti", network["method"]["spending"])
        self.assertEqual(network["totals"]["taxRevenue"], network["totals"]["allocated"])
        self.assertGreater(network["totals"]["taxRevenue"], 0)


class AllocationTests(unittest.TestCase):
    def test_largest_remainders_make_rows_and_columns_exact(self) -> None:
        taxes = [
            {"code": "11", "label": "A", "accertatoCents": 100},
            {"code": "21", "label": "B", "accertatoCents": 1},
            {"code": "31", "label": "C", "accertatoCents": 7},
        ]
        missions = [
            {"code": "001", "label": "M1", "impegniCents": 1},
            {"code": "002", "label": "M2", "impegniCents": 1},
            {"code": "003", "label": "M3", "impegniCents": 1},
        ]
        nodes, links, allocated = sankey.allocate(taxes, "accertatoCents", missions, "impegniCents")
        self.assertEqual(sum(link["value"] for link in links), sum(t["accertatoCents"] for t in taxes))
        for tax in taxes:
            parts = [link["value"] for link in links if link["source"] == f"tax:{tax['code']}"]
            self.assertEqual(sum(parts), tax["accertatoCents"])
        # Equal weights: every row splits as evenly as possible; ties go to the lowest mission code.
        self.assertEqual({item["code"]: item["value"] for item in allocated}, {"001": 38, "002": 35, "003": 35})
        self.assertTrue(all(link["value"] > 0 for link in links))

    def test_ties_are_deterministic(self) -> None:
        taxes = [{"code": "21", "label": "B", "accertatoCents": 1}]
        missions = [
            {"code": "002", "label": "M2", "impegniCents": 1},
            {"code": "001", "label": "M1", "impegniCents": 1},
        ]
        _, links, _ = sankey.allocate(taxes, "accertatoCents", missions, "impegniCents")
        self.assertEqual([link["target"] for link in links], ["mission:001"])

    def test_a_broken_network_is_refused(self) -> None:
        base = sample_network()
        broken = [
            lambda d: d["links"].pop(),
            lambda d: d["links"][0].__setitem__("value", d["links"][0]["value"] + 1),
            lambda d: d["links"][0].__setitem__("value", 0),
            lambda d: d["links"].append(copy.deepcopy(d["links"][0])),
            lambda d: d["nodes"][0].__setitem__("value", -1),
            lambda d: d["nodes"].pop(),
            lambda d: d["nodes"][13].__setitem__("spending", -1),
            lambda d: d["nodes"].append({"id": "other:1", "group": "other", "value": 1}),
            lambda d: d["method"].pop("principioUnita"),
            lambda d: d.__setitem__("unit", "EUR"),
            lambda d: d["totals"].__setitem__("taxRevenue", 0),
            lambda d: d["totals"].__setitem__("links", 999),
            lambda d: d["totals"].__setitem__("taxRevenueOfficial", 0),
            lambda d: d["totals"].__setitem__("roundingTolerance", 10**30),
            lambda d: d.__setitem__("sources", []),
            lambda d: d["sources"][0].__setitem__("sha256", "corto"),
        ]
        for change in broken:
            dataset = copy.deepcopy(base)
            change(dataset)
            with self.subTest(change=change), self.assertRaises(sankey.SankeyError):
                sankey.validate(dataset)

    def test_a_corrupted_locked_input_is_refused(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            filename = Path(SPEC["artefacts"]["entrate-2025"]["path"]).name
            (Path(directory) / filename).write_bytes(b"not the locked CSV")
            with self.assertRaises(sankey.SankeyError):
                sankey.locked(Path(directory), "entrate-2025", SPEC["artefacts"]["entrate-2025"])

    def test_fetch_uses_a_valid_cache_and_rejects_bad_bytes(self) -> None:
        payload = b"official bytes"
        artefact = {
            "url": "https://example.invalid/input.csv",
            "bytes": len(payload),
            "sha256": hashlib.sha256(payload).hexdigest(),
            "path": ".cache/x/input.csv",
        }
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / "input.csv"
            destination.write_bytes(payload)
            with mock.patch.object(sankey.urllib.request, "urlopen") as urlopen:
                self.assertEqual(sankey.fetch_locked(artefact, destination), payload)
                urlopen.assert_not_called()
            destination.write_bytes(b"corrupted")
            response = mock.MagicMock()
            response.status = 200
            response.read.return_value = payload
            response.__enter__.return_value = response
            with mock.patch.object(sankey.urllib.request, "urlopen", return_value=response):
                self.assertEqual(sankey.fetch_locked(artefact, destination), payload)
            self.assertEqual(destination.read_bytes(), payload)
            response.read.return_value = b"wrong"
            with mock.patch.object(sankey.urllib.request, "urlopen", return_value=response):
                destination.write_bytes(b"corrupted")
                with self.assertRaises(sankey.SankeyError):
                    sankey.fetch_locked(artefact, destination)

    def test_rgs_page_extraction_reads_missions_and_checks_the_anchor(self) -> None:
        spec = copy.deepcopy(SPEC)
        spec["spesa"]["anchor2025"] = {
            "impegni": "20.000.000,00",
            "pagamentiCompetenza": "15.000.000,00",
            "pagamentiResidui": "3.000.000,00",
        }
        page = mock.MagicMock()
        page.extract_text.return_value = "table 11"
        reader = mock.MagicMock()
        reader.pages = [None] * 40 + [page]
        rows = [
            {"name": "Missione uno", "impegni": 10.0, "pagamenti": 8.0},
            {"name": "Missione due", "impegni": 10.0, "pagamenti": 8.0},
        ]
        with mock.patch("pypdf.PdfReader", return_value=reader) as pdf_reader:
            with mock.patch.object(sankey.bil, "parse_tav11", return_value=(rows, {"impegni": 20.0})) as parser:
                missions, official_impegni, official_pagamenti = sankey.parse_rgs_missions(b"pdf bytes", spec)
                pdf_reader.assert_called_once()
                self.assertEqual(parser.call_args.args[1], spec["spesa"]["missions2025"])
                self.assertEqual(parser.call_args.args[0], "table 11")
        self.assertEqual(reader.pages[40].extract_text.call_count, 1)
        self.assertEqual([m["code"] for m in missions], ["001", "002"])
        self.assertEqual(missions[0]["impegniCents"], 1_000_000_000)
        self.assertEqual(official_impegni, 2_000_000_000)
        self.assertEqual(official_pagamenti, 1_800_000_000)
        with mock.patch("pypdf.PdfReader", return_value=reader):
            with mock.patch.object(sankey.bil, "parse_tav11", return_value=(rows, {"impegni": 25.0})):
                with self.assertRaises(sankey.SankeyError):
                    sankey.parse_rgs_missions(b"pdf bytes", spec)


class OpenBDAPRevenueTests(unittest.TestCase):
    def test_only_titolo_one_counts_and_cents_are_preserved(self) -> None:
        headers = "Esercizio Finanziario;Codice Titolo;Codice Tipologia;Tipologia;Previsioni Definitive CP;Versato CS;Totale CP"
        body = "\r\n".join(
            [
                headers,
                "2025;1;11;Imposta sul reddito delle persone fisiche;100.00;80.50;90.25",
                "2025;1;21;Imposta sul valore aggiunto;50.00;40.00;45.00",
                "2025;2;21;Proventi extra;999.00;999.00;999.00",
            ]
        ).encode("cp1252") + b"\r\n"
        items, official = sankey.parse_openbdap_revenue(body, SPEC)
        self.assertEqual(official, 13_525)
        self.assertEqual(
            {(item["code"], item["accertatoCents"], item["incassatoCents"]) for item in items},
            {("11", 9025, 8050), ("21", 4500, 4000)},
        )
        _, official_incassato = sankey.parse_openbdap_revenue(body, SPEC, "incassato")
        self.assertEqual(official_incassato, 12_050)


if __name__ == "__main__":
    unittest.main()
