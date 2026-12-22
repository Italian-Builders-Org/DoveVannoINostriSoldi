#!/usr/bin/env python3
"""Where the money of the Comuni comes from and where it goes, for the national map.

Two sources, never added together:

* SIOPE cash movements say, code by code, who paid a Comune and whom it paid
  (ministries, Regions, European Union, households, firms). Every code falls in
  exactly one group, so the groups add up to the SIOPE total of the Comune.
* ANAC contracts published in the year, joined to the registered office that the
  Consip directory gives for the winner. They are awarded amounts, not payments.

ANAC amounts contain typing errors (cents typed as euro, the value of a whole
national framework agreement repeated by each Comune that joins it). The rules
in `contract_value` drop or cap them, and the coverage block counts every case.
No operator is named and no tax code is written: contracts are summed by the
Comune of the registered office.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sqlite3
import zipfile
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterable

from comuni_map import GEN, OUT, Geography, load, need, plain, write_gz

MANIFEST = GEN / "comuni-map-flows.json"
IN = ("tributi", "tariffe", "stato", "regione", "enti", "ue", "privati", "patrimonio", "prestiti", "tesoreria", "giri", "altro")
PAID = ("fornitori", "opere", "personale", "famiglie", "imprese", "associazioni", "enti", "stato", "regione", "banche", "tesoreria", "giri", "altro")
# One moving dot on the map stands for this many euro.
DOT = 5_000_000
TOP = 12
URL = "https://www.siope.it/documenti/siope2/open/last/"


def public_body(code: list[str], at: int) -> str:
    """Level `at` tells central, local, social security or internal; the next one singles out the Regions."""
    kind = code[at]
    if kind in ("01", "03"):
        return "stato"
    if kind == "02":
        return "regione" if code[at + 1] == "001" else "enti"
    need(kind == "04", f"amministrazione sconosciuta: {'.'.join(code)}")
    return "altro"


def receipt_group(text: str) -> str:
    if text == "9999":
        return "altro"
    code = text.split(".")
    title, head = code[0], ".".join(code[:2])
    if title == "1":
        return ("stato" if code[2] == "01" else "regione") if head == "1.03" else "tributi"
    if title == "2":
        return {"01": public_body(code, 3) if code[2] == "01" else "", "02": "privati", "03": "privati", "04": "privati", "05": "ue"}[code[2]]
    if title == "3":
        return "tariffe"
    if title == "4":
        if head == "4.02":
            if code[2] in ("01", "06"):
                return public_body(code, 3)
            return "ue" if code[2] == "05" else "privati"
        if head == "4.03":
            if code[2] in ("01", "04", "07", "10"):
                return public_body(code, 3)
            return "ue" if code[2] in ("06", "09", "14") else "privati"
        return "tributi" if head == "4.01" else "patrimonio"
    return {"0": "altro", "5": "patrimonio", "6": "prestiti", "7": "tesoreria", "9": "giri"}[title]


def payment_group(text: str) -> str:
    if text == "9999":
        return "altro"
    code = text.split(".")
    title, head = code[0], ".".join(code[:2])
    if head in ("1.04", "2.03", "2.04"):
        kind = (int(code[2]) - 1) % 5
        return public_body(code, 3) if kind == 0 and head != "2.04" else ("altro" if kind == 0 else ("famiglie", "imprese", "associazioni", "altro")[kind - 1])
    if text.startswith("1.02.01.01."):
        return "regione"  # IRAP
    if text.startswith(("1.10.03.", "7.01.01.", "7.01.02.", "7.01.03.")):
        return "stato"  # VAT and withholdings paid to the tax office
    return {
        "1.01": "personale", "1.03": "fornitori", "2.02": "opere", "1.07": "banche", "1.08": "banche",
    }.get(head) or {"0": "altro", "1": "altro", "2": "altro", "3": "altro", "4": "banche", "5": "tesoreria", "7": "giri"}[title]


def dots(amounts: Iterable[float], seed: str) -> list[int]:
    """How many dots leave in each month: one every DOT euro, from a start fixed by the place."""
    level = int(hashlib.sha256(seed.encode()).hexdigest()[:8], 16) / 2**32 * DOT
    out = []
    for amount in amounts:
        level += max(0.0, amount)
        count = int(level // DOT)
        level -= count * DOT
        out.append(count)
    return out


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        while block := handle.read(1 << 20):
            digest.update(block)
    return digest.hexdigest()


def registry(siope: Path) -> tuple[dict[str, str], str]:
    with zipfile.ZipFile(siope / "SIOPE_ANAGRAFICHE.zip") as archive:
        name = next(item for item in archive.namelist() if item.startswith("ANAG_ENTI_SIOPE"))
        with archive.open(name) as handle:
            rows = list(csv.reader(io.TextIOWrapper(handle, "latin-1")))
    stamp = re.search(r"\.D(\d{2})(\d{2})(\d{2})\.", name)
    need(stamp, "data dell'anagrafica SIOPE")
    return {row[0]: row[3] for row in rows if row[8] == "COMUNE"}, "20{}-{}-{}".format(*stamp.groups())


def movements(path: Path, comuni: dict[str, str], geo: Geography, group_of, names: tuple[str, ...]):
    """cents[comune][group][month], plus the amounts of tax codes without a place on the map."""
    cents = [None] * geo.size
    lost: Counter[str] = Counter()
    known: dict[str, int] = {}
    with zipfile.ZipFile(path) as archive, archive.open(archive.namelist()[0]) as handle:
        for line in io.TextIOWrapper(handle, "latin-1"):
            part = line.split('"')
            tax = comuni.get(part[1])
            if tax is None:
                continue
            code, amount, month = part[7], int(part[9]), int(part[5]) - 1
            index = geo.by_tax.get(tax)
            if index is None:
                lost[tax] += amount
                continue
            at = known.get(code)
            if at is None:
                at = known[code] = names.index(group_of(code))
            if cents[index] is None:
                cents[index] = [[0] * 12 for _ in names]
            cents[index][at][month] += amount
    return cents, lost


def seats(operators: Path, geo: Geography) -> tuple[dict[str, int | None], dict[str, str]]:
    """VAT number to Comune of the registered office; None abroad."""
    by_place: dict[tuple[str, str], int] = {}
    signs = load("comuni-map-geometry.json")["units"]
    for index, row in enumerate(geo.rows):
        province = signs["provinces"][signs["provinceOf"][index]]["name"]
        for name in {row["name"], *row["name"].split("/")}:
            by_place[(plain(province), plain(name))] = index
    alone = {}
    count = Counter(name for _, name in by_place)
    for (_, name), index in by_place.items():
        if count[name] == 1:
            alone[name] = index
    found: dict[str, int | None] = {}
    digests = {}
    for path in sorted(operators.glob("operatori_economici20*.csv")):
        digests[path.name] = sha256(path)
        raw = path.read_bytes()
        try:
            text = raw.decode("utf-8")
        except UnicodeDecodeError:
            text = raw.decode("latin-1")
        rows = csv.reader(io.StringIO(text))
        head = next(rows)
        need(head[0] == "#Partita_Iva" and head[3] == "Nazione_Sede_legale" and head[6] == "Comune_Sede_legale", f"colonne: {path.name}")
        for row in rows:
            if len(row) < 7:
                continue
            if row[3] != "ITALIA":
                found[row[0]] = None
                continue
            index = by_place.get((plain(row[5]), plain(row[6])), alone.get(plain(row[6])))
            if index is not None:
                found[row[0]] = index
    return found, digests


def contract_value(awarded: float, base: float, yearly: float) -> tuple[float, str]:
    """The amount to count and the reason when it is not the declared one."""
    if awarded <= 0:
        return 0.0, "senza-importo"
    value, reason = awarded, "valido"
    if base > 0 and awarded > base * 1.0001:
        value, reason = base, "oltre-base"
    if yearly <= 0 or value > yearly:
        return 0.0, "oltre-bilancio"
    return value, reason


def contracts(db: Path, geo: Geography, seat: dict[str, int | None], yearly: dict[str, list[float]]):
    link = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    link.execute("pragma mmap_size=8000000000")
    tenders: dict[str, tuple[Any, ...]] = {}
    for row in link.execute(
        "select cig, importo_lotto, anno_pubblicazione, mese_pubblicazione, cf_amministrazione_appaltante, ESITO, DATA_CANCELLAZIONE, cig_accordo_quadro, src"
        f" from cig where anno_pubblicazione in ({','.join(repr(y) for y in yearly)})"):
        index = geo.by_tax.get(row[4])
        if index is not None and (row[0] not in tenders or row[8] > tenders[row[0]][8]):
            tenders[row[0]] = (*row, index)
    winners: dict[tuple[str, str], set[str]] = defaultdict(set)
    for cig, tax, award in link.execute("select cig, codice_fiscale, id_aggiudicazione from win"):
        if cig in tenders and tax:
            winners[(cig, award)].add(tax)
    awards: dict[str, dict[str, float]] = defaultdict(dict)
    for cig, award, value in link.execute("select cig, id_aggiudicazione, importo_aggiudicazione from agg"):
        if cig in tenders:
            awards[cig][award] = float(value or 0)
    # The value of a national framework agreement copied by the Comuni that join it.
    shared: Counter[tuple[str, float]] = Counter()
    for cig, tender in tenders.items():
        if tender[7]:
            for award, value in awards.get(cig, {}).items():
                shared[(tender[7], round(value))] += 1
    tally: dict[str, Counter[str]] = {year: Counter() for year in yearly}
    out: dict[str, list[Any]] = {year: [None] * geo.size for year in yearly}
    monthly: dict[str, Counter[tuple[int, int, int]]] = {year: Counter() for year in yearly}
    for cig, (_, base, year, month, _, outcome, cancelled, frame, _, index) in tenders.items():
        count = tally[year]
        if outcome != "AGGIUDICATA" or cancelled:
            count["non-aggiudicati"] += 1
            continue
        if frame and frame in tenders:
            count["dentro-accordo-dello-stesso-elenco"] += 1
            continue
        for award, amount in awards.get(cig, {}).items():
            value, reason = contract_value(amount, float(base or 0), yearly[year][index])
            if frame and amount >= 1_000_000 and shared[(frame, round(amount))] > 1:
                value, reason = 0.0, "valore-dell-accordo"
            count[reason] += 1
            if value <= 0:
                continue
            who = winners.get((cig, award), set())
            single = next(iter(who)) if len(who) == 1 else None
            place = out[year][index]
            if place is None:
                place = out[year][index] = {"n": 0, "known": defaultdict(lambda: [0.0, 0]), "abroad": 0.0, "unknown": 0.0, "several": 0.0}
            place["n"] += 1
            if single is None:
                place["several"] += value
            elif single not in seat:
                place["unknown"] += value
            elif seat[single] is None:
                place["abroad"] += value
            else:
                entry = place["known"][seat[single]]
                entry[0] += value; entry[1] += 1
                monthly[year][(index, seat[single], int(month) - 1)] += round(value)
    return out, monthly, tally


def export(folder: Path, geo: Geography, years: list[str], cash: dict[str, dict[str, Any]], deals: dict[str, list[Any]]) -> None:
    """Every amount behind the map, month by month and seat by seat, for the database copy."""
    folder.mkdir(parents=True, exist_ok=True)
    with open(folder / "flussi.csv", "w", encoding="utf-8") as handle:
        handle.write("anno,istat,verso,gruppo,centesimi_mese\n")
        for year in years:
            for side, verso, names in (("in", "entrano", IN), ("out", "escono", PAID)):
                for index, item in enumerate(cash[year][side]):
                    for name, row in zip(names, item or ()):
                        if any(row):
                            handle.write(f'{year},{geo.codes[index]},{verso},{name},"{{{",".join(map(str, row))}}}"\n')
    with open(folder / "contratti.csv", "w", encoding="utf-8") as handle:
        handle.write("anno,istat,sede,sede_istat,euro,contratti\n")
        for year, items in deals.items():
            for index, item in enumerate(items):
                if not item:
                    continue
                for place, (value, count) in sorted(item["known"].items()):
                    handle.write(f"{year},{geo.codes[index]},italia,{geo.codes[place]},{round(value, 2)},{count}\n")
                for key, name in (("abroad", "estero"), ("unknown", "non trovata"), ("several", "piu vincitori")):
                    if item[key]:
                        handle.write(f"{year},{geo.codes[index]},{name},,{round(item[key], 2)},\n")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--siope", type=Path, required=True, help="cartella con gli archivi SIOPE")
    parser.add_argument("--anac-db", type=Path, required=True, help="database dei CIG prodotto da anac_offerta_unica.py")
    parser.add_argument("--operators", type=Path, required=True, help="cartella con operatori_economici20XX.csv")
    parser.add_argument("--export", type=Path, help="scrive anche i valori completi in CSV")
    parser.add_argument("--years", default="2024,2025,2026")
    args = parser.parse_args()
    geo = Geography()
    units = load("comuni-map-geometry.json")["units"]
    comuni, observed = registry(args.siope)
    years = args.years.split(",")
    cash: dict[str, dict[str, Any]] = {}
    coverage: dict[str, Any] = {}
    sources = {}
    for year in years:
        cash[year] = {}
        for side, name, group_of, names in (("in", "ENTRATE", receipt_group, IN), ("out", "USCITE", payment_group, PAID)):
            path = args.siope / f"SIOPE_{name}.{year}.zip"
            cents, lost = movements(path, comuni, geo, group_of, names)
            cash[year][side] = cents
            total = sum(sum(sum(row) for row in item) for item in cents if item)
            months = [m for m in range(12) if any(item and any(row[m] for row in item) for item in cents)]
            coverage[f"siope-{side}-{year}"] = {"euro": round(total / 100), "comuni": sum(item is not None for item in cents), "months": len(months), "unplacedEuro": round(sum(lost.values()) / 100), "unplaced": len(lost)}
            need(abs(sum(lost.values())) < total * 0.002, f"incassi o pagamenti senza Comune: {year}")
            sources[path.name] = {"url": URL + path.name, "sha256": sha256(path)}
    seat, digests = seats(args.operators, geo)
    contract_years = [year for year in years if coverage[f"siope-out-{year}"]["months"] == 12 and year <= "2025"]
    yearly = {year: [sum(sum(row) for row in item) / 100 if item else 0.0 for item in cash[year]["out"]] for year in contract_years}
    deals, monthly, tally = contracts(args.anac_db, geo, seat, yearly)
    for year in contract_years:
        done = [item for item in deals[year] if item]
        coverage[f"anac-{year}"] = {
            "contracts": sum(item["n"] for item in done), "comuni": len(done),
            "seatEuro": round(sum(sum(v[0] for v in item["known"].values()) for item in done)),
            **{f"{key}Euro": round(sum(item[key] for item in done)) for key in ("abroad", "unknown", "several")},
            "rules": dict(sorted(tally[year].items())),
        }

    if args.export:
        export(args.export, geo, years, cash, deals)
    for old in [*OUT.glob("flussi/*.gz"), *OUT.glob("flussi-*.gz")]:
        old.unlink()
    euro = lambda rows: [round(sum(row) / 100) for row in rows]
    national = {}
    for year in years:
        entry: dict[str, Any] = {"months": coverage[f"siope-in-{year}"]["months"]}
        for side, names in (("in", IN), ("out", PAID)):
            cents = cash[year][side]
            for level, member, size in (("p", units["provinceOf"], len(units["provinces"])), ("r", units["regionOf"], len(units["regions"]))):
                sums = [[0] * len(names) for _ in range(size)]
                for index, item in enumerate(cents):
                    if item:
                        for at, row in enumerate(item):
                            sums[member[index]][at] += sum(row)
                entry[f"{side}{level.upper()}"] = [[round(v / 100) for v in row] for row in sums]
            entry[f"{side}Month"] = [round(sum(sum(row[m] for row in item) for item in cents if item) / 100) for m in range(12)]
            # Dots of the groups that have a place on the map: month by month, one entry per dot.
            for group in ("stato", "regione", "ue") if side == "in" else ("stato", "regione"):
                at, trail = names.index(group), [[] for _ in range(12)]
                for index, item in enumerate(cents):
                    if item:
                        for month, count in enumerate(dots([v / 100 for v in item[at]], f"{year}{side}{group}{geo.codes[index]}")):
                            trail[month] += [index] * count
                entry[f"{side}-{group}"] = trail
        if year in contract_years:
            trail = [[] for _ in range(12)]
            pairs: dict[tuple[int, int], list[int]] = defaultdict(lambda: [0] * 12)
            for (start, end, month), value in monthly[year].items():
                pairs[(start, end)][month] += value
            for (start, end), values in sorted(pairs.items()):
                for month, count in enumerate(dots(values, f"{year}{geo.codes[start]}{geo.codes[end]}")):
                    trail[month] += [start, end] * count
            entry["contracts"] = trail
            entry["contractTotals"] = {level: [[0, 0, 0, 0, 0] for _ in range(size)] for level, size in (("p", len(units["provinces"])), ("r", len(units["regions"])))}
            for index, item in enumerate(deals[year]):
                if item:
                    line = [item["n"], sum(v[0] for v in item["known"].values()), item["abroad"], item["unknown"], item["several"]]
                    for level, member in (("p", units["provinceOf"]), ("r", units["regionOf"])):
                        row = entry["contractTotals"][level][member[index]]
                        for k, value in enumerate(line):
                            row[k] += value
            entry["contractTotals"] = {level: [[round(v) for v in row] for row in rows] for level, rows in entry["contractTotals"].items()}
        national[year] = entry
    summary = write_gz("flussi", {"in": IN, "out": PAID, "dot": DOT, "years": national})
    sheets = {}
    for g, province in enumerate(units["provinces"]):
        body = {}
        for i in range(geo.size):
            if units["provinceOf"][i] != g:
                continue
            body[geo.codes[i]] = {}
            for year in years:
                item = {"in": euro(cash[year]["in"][i]) if cash[year]["in"][i] else None, "out": euro(cash[year]["out"][i]) if cash[year]["out"][i] else None}
                deal = deals[year][i] if year in contract_years else None
                if deal:
                    order = sorted(deal["known"].items(), key=lambda pair: (-pair[1][0], pair[0]))
                    rest = order[TOP:]
                    item["contracts"] = {"n": deal["n"], "abroad": round(deal["abroad"]), "unknown": round(deal["unknown"]), "several": round(deal["several"]),
                                         "top": [[index, round(value), count] for index, (value, count) in order[:TOP]],
                                         "rest": [len(rest), round(sum(value for _, (value, _) in rest)), sum(count for _, (_, count) in rest)]}
                body[geo.codes[i]][year] = item
        sheets[province["code"]] = write_gz(f"flussi/{province['code']}", {"comuni": body})
    manifest = {
        "schemaVersion": 1, "datasetId": "comuni-map-flows", "observedAt": observed, "years": years, "contractYears": contract_years,
        "dotEuro": DOT, "groups": {"in": IN, "out": PAID}, "summary": summary, "sheets": sheets, "coverage": coverage,
        "sources": {**sources, "SIOPE_ANAGRAFICHE.zip": {"url": URL + "SIOPE_ANAGRAFICHE.zip", "sha256": sha256(args.siope / "SIOPE_ANAGRAFICHE.zip")},
                    **{name: {"url": f"https://dati.consip.it/download/dataset/{name}", "sha256": digest} for name, digest in digests.items()}},
    }
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(json.dumps(coverage, ensure_ascii=False, indent=1))
    print("riepilogo", summary["bytes"], "schede", sum(s["bytes"] for s in sheets.values()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
