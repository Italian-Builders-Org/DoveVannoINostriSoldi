#!/usr/bin/env python3
"""3D model of the ex Ilva plant for /studi/ex-ilva.

The geometry is prepared by the ilva-timeline project from OpenStreetMap (ODbL)
and the MASE LiDAR survey (CC BY 4.0). The inputs are locked by bytes and
SHA-256 at one published commit; the build keeps only the fields the map draws
and stops on an unknown kind, an impossible year or a point outside Taranto.

  --check                        committed asset against spec and contract (offline)
  --input-dir DIR --write        rebuild the asset from the downloaded inputs
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path
from typing import Any, Iterator

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SPEC = ROOT / "scripts/etl/specs/ex-ilva-stabilimento.source.json"
LICENSE = (
    "Contorni © OpenStreetMap contributors, ODbL 1.0: questo file deriva da OpenStreetMap e si riusa con la stessa licenza. "
    "Altezze e rilievi: rilievo LiDAR 2008-2010 del Ministero dell'Ambiente (MASE), CC BY 4.0. "
    "Elaborazione: ilva-timeline, https://github.com/LeandroLP23/ilva-timeline"
)
FACTORY_KINDS = {"tank", "industrial", "silo", "canopy", "shed"}
PLANT_KINDS = {"dome", "furnace", "casthouse", "cowper", "gasholder", "e312", "stack", "battery", "conveyor", "quay"}
RELIEF_KINDS = {"pile", "hill"}
YARDS = {"ore", "coal", "other", "open"}
HEIGHT_SOURCES = {"lidar", "estimate"}
TEXT_FIELDS = ("name", "code", "process", "group")
MAX_TEXT = 80
YEAR_FIELDS = ("since", "stopped", "until")
FIRST_YEAR, LAST_YEAR = 1955, 2030
MAX_HEIGHT = 250
LAYERS = ("sea", "islands", "plant", "roads", "rail", "city", "yards", "concessions", "factory", "plants")
# Blast furnaces 1-2 and 4-5 stand next to each other: one label for each pair.
PAIRED_LABELS = [
    {"text": "Altoforni 1 e 2", "lonlat": [17.2099, 40.5013]},
    {"text": "Altoforni 4 e 5", "lonlat": [17.2147, 40.5063]},
]
EXTRA_LABELS = [
    {"text": "Parchi minerali", "lonlat": [17.2173, 40.4985]},
    {"text": "Tamburi", "lonlat": [17.2335, 40.4955]},
]


class PlantError(Exception):
    """An input or the committed asset does not match its lock or its contract."""


def sha256(body: bytes) -> str:
    return hashlib.sha256(body).hexdigest()


def load_spec(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def read_inputs(spec: dict[str, Any], folder: Path) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for entry in spec["source"]["files"]:
        body = (folder / entry["name"]).read_bytes()
        if len(body) != entry["bytes"] or sha256(body) != entry["sha256"]:
            raise PlantError(f"{entry['name']}: byte o SHA-256 diversi dalla specifica")
        marker = f"window.{entry['variable']}="
        compact = body.decode("utf-8").replace(" = ", "=", 1)
        if marker not in compact:
            raise PlantError(f"{entry['name']}: manca {marker}")
        value, _ = json.JSONDecoder().raw_decode(compact[compact.index(marker) + len(marker):])
        out[entry["variable"]] = value
    return out


def rounded(value: Any) -> Any:
    return [rounded(v) for v in value] if isinstance(value, list) else round(value, 5)


def collection(features: list[dict[str, Any]], keep: tuple[str, ...] = ()) -> dict[str, Any]:
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {k: f["properties"][k] for k in keep if f["properties"].get(k) not in (None, "")},
                "geometry": {"type": f["geometry"]["type"], "coordinates": rounded(f["geometry"]["coordinates"])},
            }
            for f in features
        ],
    }


def build(data: dict[str, Any]) -> dict[str, Any]:
    geo, plants, reliefs, port = data["GEO"], data["PLANTS"], data["RELIEFS"], data["PORT"]
    batteries = set(plants["batteries"])
    asset = {
        "license": LICENSE,
        "bounds": geo["bounds"],
        "sea": collection(geo["sea"]["features"]),
        "islands": collection(geo["islands"]["features"]),
        "plant": collection(geo["plant"]["features"]),
        "roads": collection(geo["roads"]["features"], ("major",)),
        "rail": collection(geo["rail"]["features"]),
        "city": collection(geo["city"]["features"], ("h",)),
        "yards": collection([f for f in geo["zones"]["features"] if f["properties"].get("zone") == "yards"]),
        "concessions": collection(port["concessions"]["features"], ("since", "name")),
        "factory": collection([f for f in geo["factory"]["features"] if f["properties"].get("id") not in batteries], ("kind", "h", "name", "area", "hsource")),
        "plants": collection([*plants["features"], *port["volumes"]["features"]], ("kind", "h", "base", "since", "stopped", "name", "group", "yard", "measured", "official", "code", "process")),
        "reliefs": {
            "grid": reliefs["grid"],
            "groups": [
                {**{k: g["props"][k] for k in ("kind", "until", "tint", "yard", "group") if g["props"].get(k) is not None}, "rows": g["rows"]}
                for g in reliefs["groups"]
            ],
        },
        "labels": [
            *PAIRED_LABELS,
            *({"text": label["text"], "lonlat": label["lonlat"]} for label in plants["labels"] if not label["text"].startswith("AFO")),
            *EXTRA_LABELS,
        ],
    }
    validate(asset)
    return asset


def points(value: Any) -> Iterator[list[float]]:
    if value and isinstance(value[0], (int, float)):
        yield value
    else:
        for item in value:
            yield from points(item)


def rings(geometry: dict[str, Any]) -> Iterator[list[Any]]:
    if geometry["type"] == "Polygon":
        yield from geometry["coordinates"]
    elif geometry["type"] == "MultiPolygon":
        for polygon in geometry["coordinates"]:
            yield from polygon


def validate_properties(where: str, props: dict[str, Any], kinds: set[str] | None) -> None:
    if kinds is not None and props.get("kind") not in kinds:
        raise PlantError(f"{where}: tipo non ammesso ({props.get('kind')})")
    for key in YEAR_FIELDS:
        year = props.get(key)
        if year is not None and (type(year) is not int or not FIRST_YEAR <= year <= LAST_YEAR):
            raise PlantError(f"{where}: anno {key} non ammesso ({year!r})")
    for key in TEXT_FIELDS:
        text = props.get(key)
        if text is not None and (type(text) is not str or not 0 < len(text) <= MAX_TEXT or "<" in text):
            raise PlantError(f"{where}: testo {key} non ammesso ({text!r})")
    for key, allowed in (("yard", YARDS), ("hsource", HEIGHT_SOURCES)):
        if key in props and props[key] not in allowed:
            raise PlantError(f"{where}: {key} non ammesso ({props[key]!r})")
    for key in ("measured", "official"):
        if key in props and type(props[key]) is not bool:
            raise PlantError(f"{where}: {key} non ammesso ({props[key]!r})")
    area = props.get("area")
    if area is not None and (type(area) not in (int, float) or area <= 0):
        raise PlantError(f"{where}: area non ammessa ({area!r})")
    for key in ("h", "base"):
        height = props.get(key)
        if height is not None and not 0 <= height <= MAX_HEIGHT:
            raise PlantError(f"{where}: altezza {key} non ammessa ({height})")


def validate(asset: dict[str, Any]) -> None:
    if "ODbL" not in asset["license"] or "CC BY 4.0" not in asset["license"]:
        raise PlantError("licenze delle fonti assenti")
    (west, south), (east, north) = asset["bounds"]
    # The sea and the roads may run a little past the frame of the map.
    margin = 0.05
    for layer in LAYERS:
        features = asset[layer]["features"]
        if not features:
            raise PlantError(f"{layer}: livello vuoto")
        kinds = {"factory": FACTORY_KINDS, "plants": PLANT_KINDS}.get(layer)
        for feature in features:
            validate_properties(layer, feature["properties"], kinds)
            for lon, lat in points(feature["geometry"]["coordinates"]):
                if not (west - margin <= lon <= east + margin and south - margin <= lat <= north + margin):
                    raise PlantError(f"{layer}: punto fuori dai limiti ({lon}, {lat})")
            for ring in rings(feature["geometry"]):
                if len(ring) < 4 or ring[0] != ring[-1]:
                    raise PlantError(f"{layer}: anello aperto")
    for group in asset["reliefs"]["groups"]:
        validate_properties("reliefs", group, RELIEF_KINDS)
        for start, end, _, height in group["rows"]:
            if end <= start or not 0 < height <= MAX_HEIGHT:
                raise PlantError(f"reliefs: cella non valida ({start}, {end}, {height})")


def serialize(asset: dict[str, Any]) -> bytes:
    return (json.dumps(asset, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def check(spec: dict[str, Any]) -> None:
    body = (ROOT / spec["output"]["path"]).read_bytes()
    if len(body) != spec["output"]["bytes"] or sha256(body) != spec["output"]["sha256"]:
        raise PlantError("asset: byte o SHA-256 diversi dalla specifica")
    validate(json.loads(body))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--input-dir", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    spec = load_spec(args.spec)
    try:
        if args.check:
            check(spec)
            print("ex-ilva-stabilimento: asset conforme")
            return 0
        if not args.input_dir:
            parser.error("serve --check oppure --input-dir")
        body = serialize(build(read_inputs(spec, args.input_dir)))
        if args.write:
            output = ROOT / spec["output"]["path"]
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_bytes(body)
        print(f"ex-ilva-stabilimento: {len(body)} byte, sha256 {sha256(body)}")
    except (PlantError, FileNotFoundError) as error:
        print(f"ex-ilva-stabilimento: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
