#!/usr/bin/env python3
"""Snapshot of /studi/fondi-manovre from the committed research tables, without network.

Input: research/fondi-manovre-2008-2025/data (fondi.csv, fondi_anni.csv, tagli_2008.csv,
decreti_2025.csv). Funds with a chapter of their own keep the cents of the yearly accounts:
on rounded millions a fund paid at 89.96% would count as 90%.
The figures were read from the State accounts by the research scripts, which can read every
PDF again (scripts/verifica.py --scarica --pdf). Here nothing is estimated: an empty cell
becomes null, never zero, and a table that breaks its contract stops the build.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "research/fondi-manovre-2008-2025/data"
INPUTS = ("data/decreti_2025.csv", "data/fondi.csv", "data/fondi_anni.csv", "data/tagli_2008.csv", "sources/manifest.json")
OUTPUT = ROOT / "src/data/generated/fondi-manovre.json"
OBSERVED = "2026-12-28"
AMOUNTS = {
    "previstoMln": "previsto_mln",
    "stanziatoMln": "stanziato_mln",
    "pagatoMln": "pagato_mln",
    "pagatoMinimoMln": "pagato_minimo_mln",
    "pagatoMassimoMln": "pagato_massimo_mln",
    "trasferitoPresidenzaMln": "trasferito_presidenza_mln",
    "impegnatoPresidenzaMln": "impegnato_presidenza_mln",
    "pagatoPresidenzaMln": "pagato_presidenza_mln",
}
OWN = "capitolo proprio"
STILL_MISSING = "feb26"


class FundsError(Exception):
    """The research tables cannot give this snapshot."""


def millions(text: str) -> float | None:
    return round(float(text), 3) if text else None


def euro(text: str) -> float | None:
    """Euro with cents, as printed by the source."""
    return round(float(text), 2) if text else None


def fund(row: dict[str, str]) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": row["id"],
        "manovra": int(row["manovra"]),
        "legge": row["legge"],
        "articolo": row["articolo"],
        "comma": row["comma"],
        "fondo": row["fondo"],
        "norma": row["url_norma"],
        "capitolo": row["capitolo"] or None,
        "capitoliSuccessivi": row["capitoli_successivi"] or None,
        "legame": row["legame"],
        "prova": row["prova_legame"],
        "lettura": row["lettura"],
        "esito": row["esito"] or None,
        "certezzaEsito": row["certezza_esito"] or None,
        "nota": row["nota"] or None,
        "fontiEsito": row["url_esito"].split(),
    }
    out.update({name: millions(row[column]) for name, column in AMOUNTS.items()})
    return out


def decree(row: dict[str, str]) -> dict[str, Any]:
    return {
        "comma": int(row["comma"]),
        "oggetto": row["oggetto"],
        "previstoEuro": euro(row["stanziato_manovra"]),
        "legame": row["legame"],
        "prova": row["livello"] or None,
        "capitolo": row["capitolo"] or None,
        "inElencoFebbraio2026": STILL_MISSING in row["mancante_a"].split(),
        "giratoPresidenza": {"": False, "sì": True}[row["presidenza"]],
        "inizialeEuro": euro(row["iniziale"]),
        "definitivoEuro": euro(row["definitivo"]),
        "impegnatoEuro": euro(row["impegnato"]),
        "pagatoEuro": euro(row["pagato"]),
        "nonUsatoEuro": euro(row["non_usato"]),
    }


def totals(years: list[dict[str, str]]) -> dict[str, tuple[int, int]]:
    """Cents allocated and paid by each fund, over all its years."""
    out: dict[str, tuple[int, int]] = {}
    for row in years:
        allocated, paid = out.get(row["id"], (0, 0))
        out[row["id"]] = (allocated + int(row["definitivo"]), paid + int(row["pagato_competenza"]) + int(row["pagato_residui"]))
    return out


def build(funds: list[dict[str, str]], years: list[dict[str, str]], cuts: list[dict[str, str]], decrees: list[dict[str, str]]) -> dict[str, Any]:
    rows = [fund(row) for row in funds]
    accounts = totals(years)
    known = {row["id"]: row for row in rows}
    if len(known) != len(rows):
        raise FundsError("fondi ripetuti")
    for row in rows:
        own = row["lettura"] == "leggibile"
        if own != (row["pagatoMln"] is not None) or own != (row["stanziatoMln"] is not None):
            raise FundsError(f"{row['id']}: pagato e lettura non concordano")
        if own:
            allocated, paid = accounts.get(row["id"], (0, 0))
            if (row["stanziatoMln"], row["pagatoMln"]) != (millions(f"{allocated / 1e8:.3f}"), millions(f"{paid / 1e8:.3f}")):
                raise FundsError(f"{row['id']}: importi diversi dai conti annuali")
            row["stanziatoMln"], row["pagatoMln"] = allocated / 1e8, paid / 1e8
    laws = [decree(row) for row in decrees]
    if len({row["comma"] for row in laws}) != len(laws):
        raise FundsError("decreti 2025 ripetuti")
    for row in laws:
        if (row["legame"] == OWN) != (row["pagatoEuro"] is not None):
            raise FundsError(f"comma {row['comma']}: importi e legame non concordano")
    changes = {(row["ministero"], row["capitolo"]): int(row["variazione"]) for row in cuts}
    if len(changes) != len(cuts):
        raise FundsError("capitoli ripetuti nei tagli del 2008")
    followed = [
        {"id": row["id_fondo"], "toltoEuro": -int(row["variazione"]) / 100, "azzerato": known[row["id_fondo"]]["esito"] == "tagliato nel 2008"}
        for row in cuts
        if row["id_fondo"]
    ]
    return {
        "schemaVersion": 1,
        "datasetId": "fondi-manovre",
        "osservato": OBSERVED,
        "unita": "Importi Mln in milioni di euro, importi Euro in euro. null: dato non disponibile o non attribuibile al fondo, mai zero",
        "fondi": rows,
        "decreti2025": laws,
        "tagli2008": {
            "decreto": "DMT 94704 del 2008",
            "capitoliTagliati": sum(value < 0 for value in changes.values()),
            "toltoEuro": -sum(value for value in changes.values() if value < 0) / 100,
            "fondi": sorted(followed, key=lambda row: (-row["toltoEuro"], row["id"])),
        },
    }


def table(name: str) -> list[dict[str, str]]:
    with (DATA / name).open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def provenance() -> dict[str, Any]:
    """Who publishes the accounts and the hash of what was read; the 217 PDFs are hashed in the manifest."""
    manifest = json.loads((DATA.parent / "sources/manifest.json").read_text(encoding="utf-8"))
    return {
        "titolare": "Ministero dell'economia e delle finanze, Ragioneria generale dello Stato",
        "licenza": "not-declared",
        "periodo": [2008, 2025],
        "documenti": len(manifest["rendiconti"]),
        "sha256": {name: hashlib.sha256((DATA.parent / name).read_bytes()).hexdigest() for name in INPUTS},
    }


def rebuild() -> str:
    payload = build(table("fondi.csv"), table("fondi_anni.csv"), table("tagli_2008.csv"), table("decreti_2025.csv"))
    head = {key: payload.pop(key) for key in ("schemaVersion", "datasetId", "osservato", "unita")}
    payload = {**head, "provenienza": provenance(), **payload}
    return json.dumps(payload, ensure_ascii=False, indent=1) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    text = rebuild()
    if args.write:
        OUTPUT.write_text(text, encoding="utf-8")
    elif OUTPUT.read_text(encoding="utf-8") != text:
        raise SystemExit("fondi-manovre.json diverso dalle tabelle della ricerca: rigenera con --write")
    data = json.loads(text)
    print(json.dumps({"fondi": len(data["fondi"]), "decreti2025": len(data["decreti2025"]), "tagli2008": len(data["tagli2008"]["fondi"])}))


if __name__ == "__main__":
    main()
