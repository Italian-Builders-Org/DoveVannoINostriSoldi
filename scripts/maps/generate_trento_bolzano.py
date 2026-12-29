#!/usr/bin/env python3
"""Split the Trentino-Alto Adige outline of the regions map into its two autonomous provinces.

Health accounts treat Trento and Bolzano as two separate territories. The outer
border stays the one already published in italy-regions.ts; only the border
between the two provinces is added, taken from the ISTAT Comuni boundaries that
the project already ships for the Comuni map (same release, same licence).

Usage: python3 scripts/maps/generate_trento_bolzano.py
"""
from __future__ import annotations

import gzip
import json
import math
import re
import struct
from pathlib import Path

RADICE = Path(__file__).resolve().parents[2]
USCITA = RADICE / "src/data/generated/trento-bolzano.json"


def leggi_confini() -> tuple[list[list[tuple[float, float]]], list[list[int]]]:
    """Arcs in Web Mercator units and, for each Comune, the arcs it uses."""
    manifest = json.loads((RADICE / "src/data/generated/comuni-map-geometry.json").read_text())
    b = gzip.decompress((RADICE / "public/mappe/comuni" / manifest["file"]["file"]).read_bytes())
    assert b[:8] == b"DVNSCOM1"
    n_archi, n_comuni = struct.unpack_from("<II", b, 8)
    ox, oy, passo = struct.unpack_from("<ddd", b, 16)
    i = 40

    def varint() -> int:
        nonlocal i
        valore = scorri = 0
        while True:
            x = b[i]
            i += 1
            valore |= (x & 127) << scorri
            if x < 128:
                return valore
            scorri += 7

    def zig() -> int:
        v = varint()
        return (v >> 1) ^ -(v & 1)

    archi, x, y = [], 0, 0
    for _ in range(n_archi):
        punti = []
        for _ in range(varint()):
            x += zig()
            y += zig()
            punti.append((ox + x * passo, oy + y * passo))
        archi.append(punti)
    comuni = [[varint() >> 1 for _ in range(varint()) for _ in range(varint()) for _ in range(varint())] for _ in range(n_comuni)]
    return archi, comuni


def utm32(p: tuple[float, float]) -> tuple[float, float]:
    """Web Mercator unit square to UTM 32N metres, the projection of the regions map."""
    lon = p[0] * 360 - 180
    lat = math.atan(math.sinh(math.pi * (1 - 2 * p[1])))
    a, f, k0 = 6378137.0, 1 / 298.257223563, 0.9996
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    n = a / math.sqrt(1 - e2 * math.sin(lat) ** 2)
    t, c = math.tan(lat) ** 2, ep2 * math.cos(lat) ** 2
    aa = math.cos(lat) * math.radians(lon - 9)
    m = a * ((1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256) * lat - (3 * e2 / 8 + 3 * e2**2 / 32 + 45 * e2**3 / 1024) * math.sin(2 * lat)
             + (15 * e2**2 / 256 + 45 * e2**3 / 1024) * math.sin(4 * lat) - (35 * e2**3 / 3072) * math.sin(6 * lat))
    x = k0 * n * (aa + (1 - t + c) * aa**3 / 6 + (5 - 18 * t + t**2 + 72 * c - 58 * ep2) * aa**5 / 120) + 500000
    y = k0 * (m + n * math.tan(lat) * (aa**2 / 2 + (5 - t + 9 * c + 4 * c**2) * aa**4 / 24 + (61 - 58 * t + t**2 + 600 * c - 330 * ep2) * aa**6 / 720))
    return x, y


def semplifica(p: list, tolleranza: float) -> list:
    if len(p) < 3:
        return p
    (x1, y1), (x2, y2) = p[0], p[-1]
    d = [abs((y2 - y1) * x - (x2 - x1) * y + x2 * y1 - y2 * x1) / math.hypot(x2 - x1, y2 - y1) for x, y in p]
    k = max(range(len(p)), key=d.__getitem__)
    return [p[0], p[-1]] if d[k] <= tolleranza else semplifica(p[: k + 1], tolleranza)[:-1] + semplifica(p[k:], tolleranza)


def genera() -> dict:
    archi, comuni = leggi_confini()
    elenco = next((RADICE / "public/mappe/comuni").glob("elenco-*.json.gz"))
    codici = [r[0] for r in json.loads(gzip.decompress(elenco.read_bytes()))["rows"]]
    assert len(codici) == len(comuni)
    di = {p: [a for c, usati in zip(codici, comuni) if str(c).zfill(6).startswith(p) for a in usati] for p in ("021", "022")}
    assert di["021"] and di["022"]
    tutti = di["021"] + di["022"]
    esterno = [utm32(p) for a in set(tutti) if tutti.count(a) == 1 for p in archi[a]]
    # Border arcs, joined end to end.
    pezzi = [archi[a] for a in set(di["021"]) & set(di["022"])]
    linea = pezzi.pop()
    while pezzi:
        for k, p in enumerate(pezzi):
            capi = {(linea[-1], p[0]): (linea, p), (linea[-1], p[-1]): (linea, p[::-1]), (linea[0], p[-1]): (p, linea), (linea[0], p[0]): (p[::-1], linea)}
            trovato = next((v for (x, y), v in capi.items() if x == y), None)
            if trovato:
                linea = trovato[0] + trovato[1][1:]
                pezzi.pop(k)
                break
        else:
            raise SystemExit("Il confine tra le due province non è una linea continua")
    testo = (RADICE / "src/data/generated/italy-regions.ts").read_text()
    anello = [tuple(map(float, p)) for p in re.findall(r"([\d.]+) ([\d.]+)", re.search(r'code: "04".*?path: "([^"]+)"', testo)[1])]
    # The published outline is a subset of the same points: the extremes give scale and origin.
    ux, uy = [p[0] for p in esterno], [p[1] for p in esterno]
    rx, ry = [p[0] for p in anello], [p[1] for p in anello]
    sx, sy = (max(rx) - min(rx)) / (max(ux) - min(ux)), (max(ry) - min(ry)) / (max(uy) - min(uy))
    assert abs(sx / sy - 1) < 0.01, "scale diverse sui due assi"
    confine = semplifica([(min(rx) + (x - min(ux)) * sx, min(ry) + (max(uy) - y) * sy) for x, y in map(utm32, linea)], 1.1)

    def aggancia(p: tuple[float, float]) -> tuple[int, tuple[float, float]]:
        def su(i: int):
            (x1, y1), (x2, y2) = anello[i], anello[(i + 1) % len(anello)]
            t = max(0, min(1, ((p[0] - x1) * (x2 - x1) + (p[1] - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)))
            q = (x1 + t * (x2 - x1), y1 + t * (y2 - y1))
            return math.dist(p, q), i, q
        distanza, i, q = min(su(i) for i in range(len(anello)))
        assert distanza < 3, f"confine lontano dal bordo: {distanza:.1f}"
        return i, q

    (i, qi), (j, qj) = aggancia(confine[0]), aggancia(confine[-1])
    interno = [qi, *confine[1:-1], qj]
    giro = lambda da, a: [anello[k % len(anello)] for k in range(da + 1, (a if a > da else a + len(anello)) + 1)]  # noqa: E731
    parti = [interno + giro(j, i), interno[::-1] + giro(i, j)]
    parti.sort(key=lambda p: sum(y for _, y in p) / len(p))
    d = lambda p: "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in p) + "Z"  # noqa: E731
    return {"fonte": "https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/2026/Limiti01012026_g.zip", "licenza": "CC BY 4.0",
            "bolzano": d(parti[0]), "trento": d(parti[1])}


if __name__ == "__main__":
    USCITA.write_text(json.dumps(genera(), ensure_ascii=False, indent=1) + "\n")
    print(USCITA.stat().st_size, "byte")
