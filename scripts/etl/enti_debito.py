#!/usr/bin/env python3
"""Interessi e rimborso dei prestiti di Regioni, Province e Città metropolitane (/debito/enti-territoriali).

Nessuna fonte nuova: legge i tre dataset SIOPE già nel corpus integrato e ne ricava uno snapshot annuale
per ente. Il payload vive in dvns_snapshots; nel repository resta la ricevuta.

    python3 scripts/etl/enti_debito.py --check                  # offline: ricostruisce e confronta con la ricevuta
    python3 scripts/etl/enti_debito.py --write --code-sha SHA   # dopo un aggiornamento SIOPE

Un codice senza righe per un ente e un anno non compare nel dettaglio: assente non è zero.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
import sys
import unicodedata
from collections import defaultdict
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
GENERATED = ROOT / "src" / "data" / "generated"
RECEIPTS = ROOT / "data" / "source-ledger" / "datasets"
DEFAULT_OUTPUT = GENERATED / "enti-debito.json"
DEFAULT_RECEIPT = GENERATED / "enti-debito.receipt.json"
PROVENANCE = GENERATED / "siope-nonmunicipal-provenance.json"
DETAIL = GENERATED / "siope-nonmunicipal-detail.json"
DATASETS = {"siope-uscite-regioni": "REGIONE", "siope-uscite-province": "PROVINCIA", "siope-uscite-citta-metropolitane": "CITTA_METROP"}

# Level of the SIOPE plan that decides the kind of debt; the longest matching prefix wins.
KINDS = {
    "1.07.02": ("interessi", "obbligazioni"), "1.07.04": ("interessi", "breve"), "1.07.05": ("interessi", "mutui"),
    "1.07.06.01": ("interessi", "derivati"), "1.07.06.02": ("interessi", "mora"), "1.07.06.04": ("interessi", "breve"),
    "1.07.06.05": ("interessi", "leasing"), "1.07.06.99": ("interessi", "altro"),
    "4.01": ("rimborsi", "obbligazioni"), "4.02": ("rimborsi", "breve"), "4.03.01": ("rimborsi", "mutui"), "4.03.02": ("rimborsi", "altro"),
    "4.04.02": ("rimborsi", "leasing"), "4.04.04": ("rimborsi", "derivati"),
}
# Names the source writes in capitals, cut or in two languages. Everything else comes from its own columns.
NAMES = {
    "r_trenti": "Trentino-Alto Adige", "r_vda": "Valle d'Aosta", "p_bz": "Bolzano", "p_re": "Reggio Emilia", "cmdrc": "Reggio Calabria",
    "p_PU": "Pesaro e Urbino", "p_fc": "Forlì-Cesena", "p_FM": "Fermo", "p_mb": "Monza e Brianza", "p_bt": "Barletta-Andria-Trani",
    "siope-030861184": "Sud Sardegna",
}
ENTITY_COLUMNS = ["id", "ipa", "nome", "tipo", "regione", "codiceSiope"]
PAYMENT_COLUMNS = ["ente", "anno", "mesi", "totale"]
ITEM_COLUMNS = ["ente", "anno", "codice", "centesimi"]
TOTAL_COLUMNS = ["tipo", "anno", "enti", "totale", "interessi", "rimborsi"]


class EntiDebitoError(Exception):
    pass


def classify(code: str, title: str) -> tuple[str, str] | None:
    """Kind of debt of a payment code; None when it is not debt. An unknown debt code stops the build."""
    parts = code.split(".")
    for size in range(len(parts), 1, -1):
        if found := KINDS.get(".".join(parts[:size])):
            if (found[0] == "rimborsi") != (title == "4"):
                raise EntiDebitoError(f"{code}: titolo {title} inatteso")
            return found
    if code.startswith("1.07") or title == "4":
        raise EntiDebitoError(f"{code}: voce del debito senza classe")
    return None


def plain(text: str) -> str:
    ascii_text = unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().lower()
    return " ".join(re.findall(r"[a-z]+", ascii_text))


def words(text: str) -> set[str]:
    """Articles are left out: the source writes both «L'Aquila» and «dell'Aquila»."""
    return {word for word in plain(text).split() if len(word) > 2}


def describe(key: str, cells: dict[str, str]) -> tuple[str, str]:
    """Short name and kind of authority, checked against the full name of the source."""
    full, kind = cells["entityName"], cells["entityType"]
    autonomous = kind == "REGIONE" and full.startswith("PROVINCIA AUTONOMA")
    consortium = full.startswith("LIBERO CONSORZIO")
    label = "provincia-autonoma" if autonomous else "consorzio" if consortium else {"REGIONE": "regione", "PROVINCIA": "provincia", "CITTA_METROP": "citta-metropolitana"}[kind]
    if key in NAMES:
        return NAMES[key], label
    name = cells["region"] if kind == "REGIONE" and not autonomous else cells["province"]
    # Sicilia is «Regione siciliana»: the stem is enough to catch a name paired with the wrong code.
    if not name or any(not any(w[:5] == f[:5] for f in words(full)) for w in words(name)):
        raise EntiDebitoError(f"{key}: il nome «{name}» non corrisponde a «{full}»")
    return name, label


def compose(rows: Iterable[dict[str, str]], detail: dict[str, Any], provenance: dict[str, Any]) -> dict[str, Any]:
    entities: dict[str, dict[str, str]] = {}
    totals: dict[tuple[str, int], int] = defaultdict(int)
    titles: dict[tuple[str, int, str], int] = defaultdict(int)
    months: dict[tuple[str, int], set[int]] = defaultdict(set)
    items: dict[tuple[str, int, str], int] = defaultdict(int)
    labels: dict[str, tuple[str, str, str]] = {}
    for cells in rows:
        key = cells["codiceIpa"] or f"siope-{cells['entityCode']}"
        known = entities.setdefault(key, cells)
        if any(known[name] != cells[name] for name in ("entityCode", "entityName", "entityType")):
            raise EntiDebitoError(f"{key}: due enti con lo stesso codice")
        year, amount, code, title = int(cells["year"]), int(cells["amountCents"]), cells["managementCode"], cells["titleCode"]
        totals[key, year] += amount
        titles[key, year, title] += amount
        months[key, year].add(int(cells["month"]))
        if kind := classify(code, title):
            items[key, year, code] += amount
            if labels.setdefault(code, (*kind, cells["managementLabel"])) != (*kind, cells["managementLabel"]):
                raise EntiDebitoError(f"{code}: due descrizioni diverse")

    reconcile(detail, totals, titles, months)
    described = {key: describe(key, cells) for key, cells in entities.items()}
    order = sorted(entities, key=lambda key: (list(DATASETS.values()).index(entities[key]["entityType"]), plain(described[key][0]), key))
    years = sorted({year for _, year in totals})
    by_group: dict[tuple[str, int, str], int] = defaultdict(int)
    for (key, year, code), amount in items.items():
        by_group[entities[key]["entityType"], year, labels[code][0]] += amount
    grand = []
    for kind in DATASETS.values():
        for year in years:
            own = [key for key in order if entities[key]["entityType"] == kind and (key, year) in totals]
            if own:
                grand.append([kind, year, len(own), sum(totals[key, year] for key in own), by_group[kind, year, "interessi"], by_group[kind, year, "rimborsi"]])
    sources = provenance["sources"]
    if sorted(sources) != [str(year) for year in years]:
        raise EntiDebitoError("gli anni dei pagamenti non coincidono con quelli delle fonti")
    return {
        "schemaVersion": 1, "datasetId": "enti-debito", "version": provenance["releaseId"], "observedAt": provenance["acquiredAt"][:10],
        "unita": "centesimi di euro; interessi e rimborsi non si sommano: i primi sono un costo, i secondi riducono il debito",
        # A year is whole only when the file was taken after its end.
        "periodi": [{"anno": year, "completo": sources[str(year)]["acquisitionDate"][:4] > str(year), "scaricato": sources[str(year)]["acquisitionDate"][:10]} for year in years],
        "voci": [{"codice": code, "gruppo": group, "tipo": kind, "nome": name} for code, (group, kind, name) in sorted(labels.items())],
        "enti": {"columns": ENTITY_COLUMNS, "rows": [[key, entities[key]["codiceIpa"] or None, *described[key], entities[key]["region"] or None, entities[key]["entityCode"]] for key in order]},
        "pagamenti": {"columns": PAYMENT_COLUMNS, "rows": [[key, year, sorted(months[key, year]), totals[key, year]] for key in order for year in years if (key, year) in totals]},
        "dettaglio": {"columns": ITEM_COLUMNS, "rows": [[key, year, code, items[key, year, code]] for key in order for year in years for code in sorted(labels) if (key, year, code) in items]},
        "totali": {"columns": TOTAL_COLUMNS, "rows": grand},
        "fonti": [{"id": f"siope-{year}", "nome": f"SIOPE, pagamenti {year}", "ente": sources[str(year)]["siopeOwner"], "url": sources[str(year)]["siopeMovementsUrl"],
                   "periodo": str(year), "sha256": sources[str(year)]["siopeMovementsSha256"]} for year in reversed(years)],
    }


def reconcile(detail: dict[str, Any], totals: dict[tuple[str, int], int], titles: dict[tuple[str, int, str], int], months: dict[tuple[str, int], set[int]]) -> None:
    """Every authority with an IPA code must give the totals already shown on its own page."""
    expected = {(e["codiceIpa"], y["year"]): y for e in detail["entities"] if e["entityType"] in DATASETS.values() for y in e["years"] if y["status"] == "available"}
    if set(expected) != {where for where in totals if not where[0].startswith("siope-")}:
        raise EntiDebitoError("gli enti non coincidono con quelli delle schede SIOPE")
    for (key, year), own in expected.items():
        loans = sum(t["amountCents"] for t in own["titles"] if t["code"] == "4")
        if own["amountCents"] != totals[key, year] or loans != titles.get((key, year, "4"), 0) or set(own["monthsObserved"]) != months[key, year]:
            raise EntiDebitoError(f"{key} {year}: i pagamenti non coincidono con la scheda dell'ente")


def read_rows(provenance: dict[str, Any]) -> Iterator[dict[str, str]]:
    for dataset in DATASETS:
        source = json.loads((RECEIPTS / f"{dataset}.receipt.json").read_text(encoding="utf-8"))["source"]
        expected = provenance["projections"][dataset]
        if (source["rows"], source["sha256"]) != (expected["rows"], expected["sha256"]):
            raise EntiDebitoError(f"{dataset}: ricevuta e provenienza di due versioni diverse")
        count = 0
        for path in sorted((GENERATED / "integrated" / "rows").glob(f"{dataset}.part-*.jsonl.gz")):
            with gzip.open(path, "rt", encoding="utf-8") as stream:
                for line in stream:
                    cells = json.loads(line)["cells"]
                    if cells["entityType"] != DATASETS[dataset]:
                        raise EntiDebitoError(f"{dataset}: ente di tipo {cells['entityType']}")
                    count += 1
                    yield cells
        if count != source["rows"]:
            raise EntiDebitoError(f"{dataset}: {count} righe lette, {source['rows']} attese")


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    if args.write and not re.fullmatch(r"[0-9a-f]{40}", args.code_sha or ""):
        print("enti-debito: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
        return 1
    provenance = json.loads(PROVENANCE.read_text(encoding="utf-8"))
    receipt = json.loads(DEFAULT_RECEIPT.read_text(encoding="utf-8")) if args.check else {}
    if args.check and receipt["version"] != provenance["releaseId"]:
        # The monthly SIOPE refresh must not fail because this page still shows the previous, dated release.
        print(f"enti-debito: ferma alla versione SIOPE {receipt['version'][:12]}, nel corpus c'è {provenance['releaseId'][:12]}; rigenerare con --write e ricaricare il payload")
        return 0
    try:
        payload = serialize(data := compose(read_rows(provenance), json.loads(DETAIL.read_text(encoding="utf-8")), provenance))
    except EntiDebitoError as error:
        print(f"enti-debito: {error}", file=sys.stderr)
        return 1
    digest = hashlib.sha256(payload).hexdigest()
    if args.check and (receipt["sourceSha256"], receipt["sourceBytes"]) != (digest, len(payload)):
        print(f"enti-debito: il payload ricostruito ({len(payload)} byte, {digest}) non corrisponde alla ricevuta", file=sys.stderr)
        return 1
    if args.write:
        DEFAULT_OUTPUT.write_bytes(payload)
        DEFAULT_RECEIPT.write_text(json.dumps({
            "schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha,
            "sourceSha256": digest, "sourceBytes": len(payload), "version": data["version"],
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    counts = {name: len(data[name]["rows"]) for name in ("enti", "pagamenti", "dettaglio", "totali")}
    print(f"enti-debito: {counts}; payload {len(payload)} byte, sha256 {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
