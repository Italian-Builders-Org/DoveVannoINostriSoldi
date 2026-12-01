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
# Geist, latin subset (SIL Open Font License 1.1, https://github.com/vercel/geist-font): the
# site's face, the same file next/font serves to the rest of the site.
GEIST_WOFF2 = Path(__file__).parent / "fonts/geist-latin.woff2"
SITE_WEIGHTS = {"400", "500", "600"}
MIN_FONT_PX = 12
LAYER_START = "<!-- dvns-layer -->"
LAYER_END = "<!-- /dvns-layer -->"


def _css_rules(css: str, media: str = ""):
    """Yield (media, prelude, body) for each style rule, descending into @media blocks."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    index = 0
    while index < len(css):
        brace = css.find("{", index)
        if brace < 0:
            return
        prelude = css[index:brace].strip().split(";")[-1].strip()
        depth, end = 1, brace + 1
        while depth and end < len(css):
            depth += {"{": 1, "}": -1}.get(css[end], 0)
            end += 1
        body = css[brace + 1 : end - 1]
        if prelude.startswith("@media"):
            yield from _css_rules(body, prelude)
        elif not prelude.startswith("@"):
            yield media, prelude, body
        index = end


def site_type_overrides(css: str) -> str:
    """Restate each off-scale rule of the viewer on the site type scale.

    Same selector, same media context, later in the page: equal specificity, so the
    restatement wins without !important. Weights go to 400 or 600, sizes under 12px to 12px.
    """
    blocks: dict[str, list[str]] = {}
    for media, prelude, body in _css_rules(css):
        changes = []
        weight = re.search(r"font-weight:\s*(\d+)\s*;", body)
        if weight and weight.group(1) not in SITE_WEIGHTS:
            changes.append(f"font-weight: {400 if int(weight.group(1)) < 500 else 600};")
        size = re.search(r"font-size:\s*(\d+(?:\.\d+)?)px\s*;", body) or re.search(
            r"font:\s*(?:\d+\s+)?(\d+(?:\.\d+)?)px", body
        )
        if size and float(size.group(1)) < MIN_FONT_PX:
            changes.append(f"font-size: {MIN_FONT_PX}px;")
        if changes:
            blocks.setdefault(media, []).append(f"{prelude} {{ {' '.join(changes)} }}")
    out = []
    for media, rules in blocks.items():
        out.append("\n".join(rules) if not media else f"{media} {{\n" + "\n".join(rules) + "\n}")
    return "\n".join(out)


def inject_dvns_layer(index: Path) -> None:
    """Add the DVNS look and theme sync inline (the viewer CSP allows inline only).

    Idempotent: an existing layer is replaced, so publishing twice changes nothing.
    """
    html = index.read_text(encoding="utf-8")
    html = re.sub(re.escape(LAYER_START) + r".*?" + re.escape(LAYER_END) + r"\n?", "", html, flags=re.S)
    if "</head>" not in html:
        raise SystemExit(f"No </head> in {index}")
    # The viewer's CSP has no font-src: allow the site face from the viewer's own folder.
    html = re.sub(
        r'(http-equiv="Content-Security-Policy"\s+content=")([^"]*)"',
        lambda m: m.group(0) if "font-src" in m.group(2) else f"{m.group(1)}{m.group(2)}; font-src 'self'\"",
        html,
        count=1,
    )
    fonts = index.parent / "fonts"
    fonts.mkdir(exist_ok=True)
    shutil.copyfile(GEIST_WOFF2, fonts / GEIST_WOFF2.name)
    viewer_css = "\n".join(re.findall(r"<style>(.*?)</style>", html, flags=re.S))
    layer = (
        f"{LAYER_START}\n<style>\n/* Site type scale, restated from the viewer's own rules. */\n"
        f"{site_type_overrides(viewer_css)}\n</style>\n"
        f"<style>\n{LAYER_CSS.read_text(encoding='utf-8').strip()}\n</style>\n"
        f"<script>\n{THEME_JS.read_text(encoding='utf-8').strip()}\n</script>\n{LAYER_END}\n"
    )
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
