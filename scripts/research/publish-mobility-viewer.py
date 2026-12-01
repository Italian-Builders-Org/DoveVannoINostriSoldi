#!/usr/bin/env python3
"""Copy a rendered GTFS explorer directory into public/ for static delivery."""

from __future__ import annotations

import argparse
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SOURCE = ROOT / "research/trasporti-gtfs/output"
DEFAULT_TARGET = ROOT / "public/mappe/mobilita/explorer"
LAYER_CSS = Path(__file__).with_name("mobility-viewer-dvns.css")
THEME_JS = Path(__file__).with_name("mobility-viewer-theme.js")
LAYER_START = "<!-- dvns-layer -->"
LAYER_END = "<!-- /dvns-layer -->"


def inject_dvns_layer(index: Path) -> None:
    """Add the DVNS look and theme sync inline (the viewer CSP allows inline only).

    Idempotent: an existing layer is replaced, so publishing twice changes nothing.
    """
    html = index.read_text(encoding="utf-8")
    html = re.sub(re.escape(LAYER_START) + r".*?" + re.escape(LAYER_END) + r"\n?", "", html, flags=re.S)
    layer = (
        f"{LAYER_START}\n<style>\n{LAYER_CSS.read_text(encoding='utf-8').strip()}\n</style>\n"
        f"<script>\n{THEME_JS.read_text(encoding='utf-8').strip()}\n</script>\n{LAYER_END}\n"
    )
    if "</head>" not in html:
        raise SystemExit(f"No </head> in {index}")
    index.write_text(html.replace("</head>", layer + "</head>", 1), encoding="utf-8")


def publish(source: Path, target: Path) -> None:
    index = source / "index.html"
    if not index.is_file():
        raise SystemExit(f"Missing rendered viewer: {index}")
    if target.exists():
        shutil.rmtree(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(source, target, ignore=shutil.ignore_patterns("analysis.json", "analysis.json.gz"))
    for leftover in ("analysis.json", "analysis.json.gz"):
        path = target / leftover
        if path.exists():
            path.unlink()
    inject_dvns_layer(target / "index.html")
    print(f"Published {index} -> {target / 'index.html'}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--target", type=Path, default=DEFAULT_TARGET)
    parser.add_argument("--layer-only", action="store_true", help="Refresh the DVNS layer of the published page only")
    args = parser.parse_args()
    if args.layer_only:
        inject_dvns_layer(args.target.resolve() / "index.html")
        return
    publish(args.source.resolve(), args.target.resolve())


if __name__ == "__main__":
    main()
