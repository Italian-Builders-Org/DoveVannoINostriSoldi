"""Outline the DVNS wordmark strings from Geist into SVG path data.

The logotypes in public/brand are drawn from these outlines, so the SVG
masters and PNGs never depend on fonts installed on the machine that renders
them. Run this only when a wordmark string or the typeface changes:

    python3 -m venv /tmp/dvns-wordmark && /tmp/dvns-wordmark/bin/pip install fonttools==4.69.1 uharfbuzz==0.57.0
    curl -L -o /tmp/geist.zip https://github.com/vercel/geist-font/releases/download/v1.9.2/geist-font-v1.9.2.zip
    unzip -q /tmp/geist.zip -d /tmp/geist
    /tmp/dvns-wordmark/bin/python scripts/brand/outline-wordmark.py /tmp/geist/geist-font/Geist/ttf
    npm run brand:generate

Geist is © Vercel, released under the SIL Open Font License 1.1: outlines in
a logo are artwork, not a redistributed font.
"""

import hashlib
import json
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "scripts/brand/wordmark-outlines.json"
FONTS = {
    "SemiBold": "01923aa148e5202ae70a2e11b2ab4dc41b80bcc374aedccc913d47bb2f591c06",
    "Bold": "1c24df313b8ddc9550e060cfe5321c6374997f2892880af303b5ded45fed2582",
    "Medium": "e9099e006d4934cae4a8c7d14a1ca2ea724ee2f69f9bdd5b2ffe715baf5524fc",
}
# key: (weight, text, tracking in em). Size is 100 units: scale at use.
STRINGS = {
    "name": ("SemiBold", "Dove vanno i nostri soldi", -0.02),
    "line1": ("SemiBold", "Dove vanno", -0.02),
    "line2": ("SemiBold", "i nostri soldi", -0.02),
    "question": ("SemiBold", "?", 0.0),
    "short": ("Bold", "DVNS", 0.02),
    "tagline": ("Medium", "Dati pubblici italiani, con la fonte.", -0.01),
    "url": ("Medium", "dovevannoinostrisoldi.com", 0.0),
}


def number(value):
    text = f"{value:.2f}".rstrip("0").rstrip(".")
    return "0" if text in ("-0", "") else text


def shape(path, text, tracking):
    face = hb.Face(hb.Blob.from_file_path(str(path)))
    buffer = hb.Buffer()
    buffer.add_str(text)
    buffer.guess_segment_properties()
    hb.shape(hb.Font(face), buffer, {"kern": True, "liga": True})
    font = TTFont(path)
    glyphs = font.getGlyphSet()
    order = font.getGlyphOrder()
    scale = 100 / font["head"].unitsPerEm
    x, commands = 0.0, []
    for info, position in zip(buffer.glyph_infos, buffer.glyph_positions):
        pen = SVGPathPen(glyphs, ntos=number)
        glyphs[order[info.codepoint]].draw(TransformPen(pen, (scale, 0, 0, -scale, x + position.x_offset * scale, -position.y_offset * scale)))
        commands.append(pen.getCommands())
        x += position.x_advance * scale + tracking * 100
    x -= tracking * 100
    return {"d": "".join(commands), "width": round(x, 2), "capHeight": round(font["OS/2"].sCapHeight * scale, 2)}


def main(font_dir):
    paths = {}
    for weight, digest in FONTS.items():
        path = Path(font_dir) / f"Geist-{weight}.ttf"
        actual = hashlib.sha256(path.read_bytes()).hexdigest()
        if actual != digest:
            raise SystemExit(f"{path}: sha256 {actual} != {digest} (expected Geist v1.9.2)")
        paths[weight] = path
    result = {"font": "Geist v1.9.2 (SIL OFL 1.1)", "unitsPerSize": 100}
    for key, (weight, text, tracking) in STRINGS.items():
        result[key] = {"text": text, "weight": weight, "tracking": tracking, **shape(paths[weight], text, tracking)}
    # Kerning between the last letter and "?" in the full name.
    with_q = shape(paths["SemiBold"], "soldi?", -0.02)["width"]
    without = shape(paths["SemiBold"], "soldi", -0.02)["width"]
    result["questionOffset"] = round(with_q - without - result["question"]["width"], 2)
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
