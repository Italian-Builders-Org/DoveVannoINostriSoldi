"""3D model of the ex Ilva plant: the checks that stop a changed input or a wrong geometry.

Behaviour first: inputs are locked by bytes and SHA-256 at one commit; only the
listed kinds and years reach the page; every coordinate stays in the Taranto
bounds; the committed asset is the one the spec describes and carries the
licences of its sources.
"""

from __future__ import annotations

import copy
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

import ex_ilva_stabilimento as plant

ROOT = Path(__file__).resolve().parents[2]
BOUNDS = [[17.14, 40.44], [17.31, 40.545]]
RING = [[17.2, 40.5], [17.201, 40.5], [17.201, 40.501], [17.2, 40.5]]


def feature(geometry: dict | None = None, **properties: object) -> dict:
    return {"type": "Feature", "properties": properties, "geometry": geometry or {"type": "Polygon", "coordinates": [RING]}}


def fc(*features: dict) -> dict:
    return {"type": "FeatureCollection", "features": list(features)}


def inputs() -> dict:
    line = {"type": "LineString", "coordinates": RING[:2]}
    return {
        "GEO": {
            "bounds": BOUNDS, "sea": fc(feature()), "islands": fc(feature()), "plant": fc(feature()),
            "roads": fc(feature(line, major=1, name="via")), "rail": fc(feature(line)), "city": fc(feature(h=9, tamburi=1)),
            "zones": fc(feature(zone="yards"), feature(zone="hot")),
            "factory": fc(feature(kind="shed", h=12, id="1", name="", area=340, hsource="lidar"), feature(kind="industrial", h=20, id="99")),
        },
        "PLANTS": {
            "type": "FeatureCollection", "batteries": ["99"],
            "features": [feature(kind="furnace", h=84, since=1965, stopped=2026, name="AFO1", group="AFO1", measured=True, internal="x"), feature(kind="dome", h=40, since=2020, yard="ore")],
            "labels": [{"text": "AFO1", "lonlat": [17.2, 40.5], "kind": "unit", "since": 1965}, {"text": "Cokerie", "lonlat": [17.2, 40.5], "kind": "unit"}],
        },
        "RELIEFS": {
            "grid": {"lon0": 17.2, "lat1": 40.515, "dlon": 4.7e-05, "dlat": 3.6e-05},
            "groups": [{"props": {"kind": "pile", "until": 2019, "tint": "#8a4b2e", "yard": "ore", "group": "piles-ore", "measured": True}, "rows": [[10, 12, 40, 3]]}],
        },
        "PORT": {"concessions": fc(feature(since=1964, name="2° sporgente")), "volumes": fc(feature(kind="conveyor", h=10, base=7))},
    }


class BuildTests(unittest.TestCase):
    def test_keeps_only_what_the_map_draws(self) -> None:
        asset = plant.build(inputs())
        self.assertEqual(asset["roads"]["features"][0]["properties"], {"major": 1})
        self.assertEqual(len(asset["factory"]["features"]), 1, "coke batteries are drawn once, from the plants")
        self.assertEqual([f["properties"]["kind"] for f in asset["plants"]["features"]], ["furnace", "dome", "conveyor"])
        self.assertEqual(asset["reliefs"]["groups"], [{"kind": "pile", "until": 2019, "tint": "#8a4b2e", "yard": "ore", "group": "piles-ore", "rows": [[10, 12, 40, 3]]}])
        self.assertEqual(asset["factory"]["features"][0]["properties"], {"kind": "shed", "h": 12, "area": 340, "hsource": "lidar"}, "an empty name is absent")
        self.assertEqual(asset["plants"]["features"][0]["properties"], {"kind": "furnace", "h": 84, "since": 1965, "stopped": 2026, "name": "AFO1", "group": "AFO1", "measured": True})
        self.assertEqual(asset["concessions"]["features"][0]["properties"], {"since": 1964, "name": "2° sporgente"})
        self.assertIn("ODbL", asset["license"])
        self.assertIn("CC BY 4.0", asset["license"])

    def test_coordinates_are_rounded_to_about_a_metre(self) -> None:
        data = inputs()
        data["GEO"]["sea"]["features"][0]["geometry"]["coordinates"] = [[[17.2000004, 40.5], [17.201, 40.5], [17.201, 40.501], [17.2000004, 40.5]]]
        self.assertEqual(plant.build(data)["sea"]["features"][0]["geometry"]["coordinates"][0][0], [17.2, 40.5])

    def test_geometry_outside_taranto_fails(self) -> None:
        data = inputs()
        data["PLANTS"]["features"][0]["geometry"]["coordinates"] = [[[12.5, 41.9], [12.6, 41.9], [12.6, 42.0], [12.5, 41.9]]]
        with self.assertRaisesRegex(plant.PlantError, "fuori dai limiti"):
            plant.build(data)

    def test_open_ring_fails(self) -> None:
        data = inputs()
        data["PLANTS"]["features"][0]["geometry"]["coordinates"] = [RING[:3]]
        with self.assertRaisesRegex(plant.PlantError, "anello"):
            plant.build(data)

    def test_unknown_kind_fails(self) -> None:
        data = inputs()
        data["PLANTS"]["features"][0]["properties"]["kind"] = "reactor"
        with self.assertRaisesRegex(plant.PlantError, "reactor"):
            plant.build(data)

    def test_impossible_year_or_height_fails(self) -> None:
        for key, value in (("since", 1800), ("stopped", 2099), ("since", "1965"), ("h", -1), ("h", 900)):
            data = inputs()
            data["PLANTS"]["features"][0]["properties"][key] = value
            with self.subTest(key=key, value=value), self.assertRaises(plant.PlantError):
                plant.build(data)

    def test_unexpected_text_fails(self) -> None:
        for key, value in (("name", "<b>AFO1</b>"), ("name", "x" * 81), ("process", 7), ("yard", "gold"), ("measured", "yes"), ("official", 1)):
            data = inputs()
            data["PLANTS"]["features"][0]["properties"][key] = value
            with self.subTest(key=key, value=value), self.assertRaisesRegex(plant.PlantError, key):
                plant.build(data)
        for key, value in (("hsource", "guess"), ("area", -1), ("area", "340")):
            data = inputs()
            data["GEO"]["factory"]["features"][0]["properties"][key] = value
            with self.subTest(key=key, value=value), self.assertRaisesRegex(plant.PlantError, key):
                plant.build(data)

    def test_missing_layer_fails(self) -> None:
        data = inputs()
        data["GEO"]["zones"]["features"] = [feature(zone="hot")]
        with self.assertRaisesRegex(plant.PlantError, "yards"):
            plant.build(data)


class LockTests(unittest.TestCase):
    def test_changed_input_fails_the_lock(self) -> None:
        body = b'// generated\nwindow.GEO={"a":1};\n'
        spec = {"source": {"files": [{"name": "map-data.js", "variable": "GEO", "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest()}]}}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "map-data.js"
            path.write_bytes(body)
            self.assertEqual(plant.read_inputs(spec, Path(folder)), {"GEO": {"a": 1}})
            path.write_bytes(body.replace(b"1", b"2"))
            with self.assertRaisesRegex(plant.PlantError, "map-data.js"):
                plant.read_inputs(spec, Path(folder))


class CommittedAssetTests(unittest.TestCase):
    def setUp(self) -> None:
        self.spec = plant.load_spec(plant.DEFAULT_SPEC)

    def test_committed_asset_matches_the_spec_and_the_contract(self) -> None:
        plant.check(self.spec)

    def test_altered_asset_is_refused(self) -> None:
        spec = copy.deepcopy(self.spec)
        spec["output"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(plant.PlantError, "SHA-256"):
            plant.check(spec)

    def test_every_input_is_pinned_to_one_commit(self) -> None:
        commit = self.spec["source"]["commit"]
        self.assertRegex(commit, r"^[0-9a-f]{40}$")
        for file in self.spec["source"]["files"]:
            self.assertIn(f"/{commit}/", file["url"])

    def test_the_four_blast_furnaces_stop_in_the_recorded_years(self) -> None:
        asset = json.loads((ROOT / self.spec["output"]["path"]).read_text(encoding="utf-8"))
        stops = sorted(f["properties"]["stopped"] for f in asset["plants"]["features"] if f["properties"]["kind"] == "furnace")
        self.assertEqual(stops, [2015, 2026, 2026, 2026])

    def test_no_open_air_pile_after_the_yards_are_covered(self) -> None:
        # ISPRA, 13th inspection report (2026), pp. 14 and 69: primary and secondary yards covered, checked in June 2022.
        asset = json.loads((ROOT / self.spec["output"]["path"]).read_text(encoding="utf-8"))
        piles = {g["group"]: g["until"] for g in asset["reliefs"]["groups"] if g["kind"] == "pile"}
        self.assertEqual(piles, {"piles-coal": 2021, "piles-ore": 2019, "piles-other": 2021, "piles-open": 2021})


if __name__ == "__main__":
    unittest.main()
