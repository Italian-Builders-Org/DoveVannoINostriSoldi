#!/usr/bin/env python3
"""Tax credit granted to Christmas films and series, from the official MiC lists 2014-2024.

Every list is pinned in scripts/etl/specs/tax-credit-natale.source.json (byte size
and SHA-256). A title enters the study only when the Christmas keyword is in the
title printed by the Ministry, or when the spec lists it among the Christmas
releases without the keyword (the holiday comedies of the Grantzy review); every
matched title must be reviewed in the spec (display name and expected total), so a
new or changed row stops the build instead of slipping into the published figures.

Box office and admissions are not in the MiC lists: the spec carries them title by
title with their quality ("totale", "parziale", "mancante", "niente_sala") and a
public source for every figure. The external investors carry a reviewed sector.

The amounts are credits granted ("riconosciuti"), as printed in the lists: they
are not the tax actually offset in a given year.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/tax-credit-natale.source.json"
DEFAULT_OUTPUT = GEN / "tax-credit-natale.json"
DEFAULT_RECEIPT = GEN / "tax-credit-natale.receipt.json"


class TaxCreditError(Exception):
    """A source does not match its lock or the extracted rows differ from the reviewed spec."""


def sha256(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def read_locked(spec: dict[str, Any], key: str) -> bytes:
    entry = spec["artefacts"][key]
    payload = (ROOT / entry["path"]).read_bytes()
    if len(payload) != entry["bytes"] or sha256(payload) != entry["sha256"]:
        raise TaxCreditError(f"{entry['path']}: dimensione o SHA-256 diversi dal source lock")
    return payload


def title_key(text: str) -> str:
    """Accent-free upper case with single spaces: the lists mix "E'", "È", "?" and double spaces."""
    text = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Z0-9]+", " ", text.upper()).strip()


LEGAL_FORM = re.compile(r"\s+(S R L|SRL|S P A|SPA|S A S|SAS|CON UNICO SOCIO|SOCIETA A RESPONSABILITA LIMITATA)$")


def company_key(text: str) -> str:
    """One key for the spellings of the same company: "MEDUSA FILM S.P.A." and "MEDUSA FILM SPA"."""
    key = title_key(text)
    while True:
        shorter = LEGAL_FORM.sub("", key)
        if shorter == key:
            return key
        key = shorter


def parse_amount(value: Any) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).replace("€", "").replace(" ", "").strip()
    if not re.fullmatch(r"-?[\d.]*\d(,\d+)?", text):
        return None
    return float(text.replace(".", "").replace(",", "."))


def measure_of(label: str) -> str:
    text = title_key(label)
    if "SVILUPPO" in text:
        return "sviluppo"
    if "INVESTITORI" in text:
        return "investitori esterni"
    if "DISTRIBUZIONE" in text:
        return "distribuzione"
    if "PRODUZIONE" in text or re.search(r"\b(CINEMA|AUDIOVISIVO|AV)\b", text):
        return "produzione"
    return "altro"


def kind_of(label: str) -> str:
    """Cinema, TV or web, from the measure name (2019 onwards) or the sheet name (2015-2017)."""
    text = title_key(label)
    if re.search(r"\bWEB\b", text):
        return "web"
    if re.search(r"\b(TV|AUDIOVISIVO|AV)\b", text) and "OPERE AUDIOVISIVE" not in text:
        return "tv"
    return "cinema"


HEADER = {
    "title": [r"^TITOLO"],
    "credit": [r"CREDITO.*TOTA", r"CREDITO SPETTANTE", r"CREDITO (CONCESSO|AUTORIZZATO)"],
    "company": [r"NOMINATIVO", r"DENOMINAZIONE"],
    "sector": [r"^SETTORE"],
    "norm": [r"^NORMA"],
    "code": [r"^CODICE DOMANDA"],
}
# 2014-2017: the per-work credit ("per singolo film", "per singola opera", split in
# preventiva and definitiva for TV works); the "totale" column is the company total.
PER_WORK = re.compile(r"PER SINGOL")


def parse_workbook(payload: bytes, year: int) -> list[dict[str, Any]]:
    import io

    import openpyxl

    rows: list[dict[str, Any]] = []
    book = openpyxl.load_workbook(io.BytesIO(payload), read_only=True, data_only=True)
    for sheet in book.worksheets:
        values = list(sheet.iter_rows(values_only=True))
        header_at = next((i for i, row in enumerate(values[:15]) if sum(1 for cell in row if cell) >= 4), None)
        if header_at is None:
            raise TaxCreditError(f"{year}/{sheet.title}: intestazione non trovata")
        header = [str(cell or "").strip().upper() for cell in values[header_at]]

        def column(name: str) -> int | None:
            for pattern in HEADER[name]:
                for index, cell in enumerate(header):
                    if re.search(pattern, cell):
                        return index
            return None

        cols = {name: column(name) for name in HEADER}
        credit_cols = [i for i, cell in enumerate(header) if PER_WORK.search(cell)] or ([cols["credit"]] if cols["credit"] is not None else [])
        if not credit_cols:
            raise TaxCreditError(f"{year}/{sheet.title}: colonna del credito non trovata")
        company = norm = ""
        for row in values[header_at + 1:]:
            amounts = [parse_amount(row[i]) if i < len(row) else None for i in credit_cols]
            if all(a is None for a in amounts):
                continue

            def cell(name: str) -> str:
                index = cols[name]
                return str(row[index] or "").strip() if index is not None and index < len(row) else ""

            # Continuation rows leave company and norm empty: they belong to the row above.
            company = cell("company") or company
            norm = cell("norm") or norm
            rows.append({
                "year": year,
                "title": cell("title"),
                "company": company,
                "code": cell("code"),
                "kindLabel": cell("sector") or sheet.title,
                "label": cell("sector") or norm or sheet.title,
                "amount": sum(a for a in amounts if a is not None),
            })
    return rows


ROW_2018 = re.compile(r"^(.+?) ([0-9]{11}|[A-Z0-9]{16}) (.+?) ([\d.]+,\d{2}) €\s*(.*)$")
# Second table of the 2018 PDF: preventive requests under the 2016 law, one row
# often wrapped over two or three lines: title, request code, status, measure,
# company, tax code, "€ amount".
CODE = re.compile(r"(?:INTEGRA-)?(?:DOM|CONS)-20\d\d-\d+-[A-Z0-9]+-\d+")
ROW_2018_PREVENTIVE = re.compile(r"^(?P<title>.+?) (?P<code>" + CODE.pattern + r") (?P<status>\S+) (?P<rest>.*?) € (?P<amount>[\d.]+,\d{2})$")
SPLIT_2018 = re.compile(r"^(Tax Credit .*?(?:FILM|TV|WEB|AUDIOVISIVE|straniere)(?: - Passaggio nuove aliquote)?) (.+?) ([0-9]{11}|[A-Z0-9]{16})\b")
CHRISTMAS_HINT = re.compile(r"natale|babbo|christmas|santa claus", re.I)


def parse_2018(payload: bytes) -> list[dict[str, Any]]:
    """The 2018 list is a PDF with two tables: the 2009-2010 decrees and the 2016-law preventive requests."""
    import io

    import pypdf

    text = "\n".join(page.extract_text() or "" for page in pypdf.PdfReader(io.BytesIO(payload)).pages)
    rows: list[dict[str, Any]] = []
    pending = ""
    for raw in text.splitlines():
        line = raw.strip()
        if pending or CODE.search(line):
            pending = f"{pending} {line}".strip()
            if not re.search(r"€ [\d.]+,\d{2}$", pending):
                continue
            match = ROW_2018_PREVENTIVE.match(pending)
            if not match:
                if CHRISTMAS_HINT.search(pending):
                    raise TaxCreditError(f"2018: riga natalizia non leggibile: {pending[:80]}")
                pending = ""
                continue
            pending = ""
            if match.group("status") != "Approvata":
                continue
            rest = re.sub(r"\s+", " ", match.group("rest"))
            parts = SPLIT_2018.match(rest)
            rows.append({"year": 2018, "title": match.group("title"), "company": parts.group(2) if parts else rest, "code": match.group("code"),
                         "label": rest, "kindLabel": rest, "amount": parse_amount(match.group("amount"))})
            continue
        match = ROW_2018.match(line)
        if match:
            norm = re.sub(r"\s+", "", match.group(5))
            rows.append({"year": 2018, "title": match.group(3), "company": match.group(1), "code": "", "label": norm, "kindLabel": norm, "amount": parse_amount(match.group(4))})
        elif "€" in line and CHRISTMAS_HINT.search(line):
            # A Christmas row the table regex cannot split would silently drop out of the totals.
            raise TaxCreditError(f"2018: riga natalizia non leggibile: {line[:80]}")
    return rows


PRODUCTION_CODE = re.compile(r"-(TCPF|TCAV)[A-Z0-9]*-")


def request_key(code: str) -> str:
    """DOM-2018-22860-TCDN for both "INTEGRA-DOM-2018-22860-TCDN-00003" and "DOM-2018-22860-TCDN-00001"."""
    return re.sub(r"-\d+$", "", code.replace("INTEGRA-", ""))


def drop_superseded(items: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Keep one row per credit when the lists repeat it.

    The lists overlap in three ways, all visible on Christmas titles:
    1. the same request code in two lists (Super vacanze di Natale, distribution,
       in the 2018 and in the 2019 list): keep the latest;
    2. a 2018 preventive-table row with the same amount (one cent of rounding) as a row
       of another table (Un Natale al Sud, already in the 2017 list): keep the other;
    3. a preventive production request (DOM) and the final one (CONS) for the
       same work (Natale a 5 stelle, 2018 and 2019): keep the final.
    """
    by_code: dict[str, dict[str, Any]] = {}
    rest: list[dict[str, Any]] = []
    dropped: list[dict[str, Any]] = []
    for r in sorted(items, key=lambda r: r["year"]):
        code = r.get("code", "")
        if code:
            key = request_key(code)
            if key in by_code:
                dropped.append(by_code[key])
            by_code[key] = r
        else:
            rest.append(r)
    rows = rest + list(by_code.values())

    def preventive_2018(r: dict[str, Any]) -> bool:
        return r["year"] == 2018 and bool(r.get("code"))

    kept = []
    for r in rows:
        twin = any(o is not r and not preventive_2018(o) and abs(o["amount"] - r["amount"]) <= 0.011 for o in rows)
        if preventive_2018(r) and twin:
            dropped.append(r)
        else:
            kept.append(r)

    finals = any(r.get("code", "").replace("INTEGRA-", "").startswith("CONS") and PRODUCTION_CODE.search(r["code"]) for r in kept)
    out = []
    for r in kept:
        code = r.get("code", "")
        if finals and code.replace("INTEGRA-", "").startswith("DOM") and PRODUCTION_CODE.search(code):
            dropped.append(r)
        else:
            out.append(r)
    return out, dropped


def fix_swapped(row: dict[str, Any], keyword: re.Pattern[str], exclude: re.Pattern[str]) -> dict[str, Any]:
    """Some 2024 rows have the title in the company column and vice versa."""
    company, title = row["company"], row["title"]
    if keyword.search(company.lower()) and not exclude.search(company.lower()) and not keyword.search(title.lower()):
        return {**row, "company": title, "title": company}
    return row


def all_rows(spec: dict[str, Any]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for key, entry in sorted(spec["artefacts"].items()):
        if not key.startswith("mic"):
            continue
        payload = read_locked(spec, key)
        rows += parse_2018(payload) if entry["year"] == 2018 else parse_workbook(payload, entry["year"])
    return rows


def require_phrases(text: str, phrases: list[str]) -> None:
    def squash(value: str) -> str:
        value = unicodedata.normalize("NFKC", value).replace("’", "'")
        return re.sub(r"\s+", "", value)

    body = squash(text)
    missing = [phrase for phrase in phrases if squash(phrase) not in body]
    if missing:
        raise TaxCreditError(f"decreto 281/2026: frasi non trovate {missing}")


def christmas_titles(rows: list[dict[str, Any]], spec: dict[str, Any]) -> list[dict[str, Any]]:
    keyword = re.compile(spec["keyword"], re.I)
    exclude = re.compile(spec["keywordExclude"], re.I)
    extra = set(spec.get("extraTitles", []))
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        row = fix_swapped(row, keyword, exclude)
        if title_key(row["company"]) in extra and title_key(row["title"]) not in extra:
            row = {**row, "company": row["title"], "title": row["company"]}
        title = row["title"].lower()
        if (keyword.search(title) and not exclude.search(title)) or title_key(row["title"]) in extra:
            grouped[title_key(row["title"])].append(row)
    excluded = {item["key"] for item in spec["excludedTitles"]}
    reviewed = spec["titles"]
    unknown = sorted(set(grouped) - set(reviewed) - excluded)
    if unknown:
        raise TaxCreditError(f"titoli natalizi non revisionati nello spec: {unknown}")
    missing = sorted(set(reviewed) - set(grouped))
    if missing:
        raise TaxCreditError(f"titoli dello spec non trovati negli elenchi: {missing}")

    titles = []
    for key, meta in reviewed.items():
        items, dropped = drop_superseded(grouped[key])
        items = sorted(items, key=lambda r: (r["year"], -r["amount"]))
        total = round(sum(r["amount"] for r in items), 2)
        if abs(total - meta["expectedEur"]) > 0.01:
            raise TaxCreditError(f"{meta['title']}: totale {total} diverso dall'atteso {meta['expectedEur']}")
        by_kind: dict[str, float] = defaultdict(float)
        for r in items:
            by_kind[kind_of(r["kindLabel"])] += r["amount"]
        titles.append({
            "key": key,
            "title": meta["title"],
            "kind": meta["kind"],
            "release": meta["release"],
            **({"boxOffice": meta["boxOffice"]} if "boxOffice" in meta else {}),
            **({"grantzyEur": meta["grantzyEur"]} if "grantzyEur" in meta else {}),
            "creditEur": total,
            "years": sorted({r["year"] for r in items}),
            "rows": [{"year": r["year"], "measure": measure_of(r["label"]), "company": r["company"], "companyKey": company_key(r["company"]), "amountEur": round(r["amount"], 2)} for r in items],
            "repeated": [{"year": r["year"], "amountEur": round(r["amount"], 2)} for r in dropped],
        })
    return sorted(titles, key=lambda t: -t["creditEur"])


SECTORS = {"cinema", "banca", "assicurazione", "altra_impresa", "societa_pubblica", "non_identificata"}


def beneficiary_table(titles: list[dict[str, Any]], spec: dict[str, Any]) -> list[dict[str, Any]]:
    """Credit per company, with the spellings merged; every external investor needs a reviewed sector."""
    sectors = spec["investorSectors"]
    table: dict[str, dict[str, Any]] = {}
    for t in titles:
        for row in t["rows"]:
            slot = table.setdefault(row["companyKey"], {"key": row["companyKey"], "names": defaultdict(float), "byMeasure": defaultdict(float), "titles": set()})
            slot["names"][row["company"]] += row["amountEur"]
            slot["byMeasure"][row["measure"]] += row["amountEur"]
            slot["titles"].add(t["title"])
    out = []
    for key, slot in table.items():
        investor = slot["byMeasure"].get("investitori esterni", 0) > 0
        if investor and key not in sectors:
            raise TaxCreditError(f"investitore esterno senza settore revisionato: {key}")
        sector = sectors.get(key, {"sector": "cinema"})
        if sector["sector"] not in SECTORS:
            raise TaxCreditError(f"{key}: settore {sector['sector']} non valido")
        name = max(slot["names"].items(), key=lambda kv: (kv[1], len(kv[0])))[0]
        out.append({
            "key": key,
            "name": sector.get("name", name),
            "sector": sector["sector"],
            **({"activity": sector["activity"]} if "activity" in sector else {}),
            "creditEur": round(sum(slot["byMeasure"].values()), 2),
            "byMeasure": {m: round(v, 2) for m, v in sorted(slot["byMeasure"].items(), key=lambda kv: -kv[1])},
            "titles": sorted(slot["titles"]),
        })
    unused = sorted(set(sectors) - set(table))
    if unused:
        raise TaxCreditError(f"settori revisionati per società assenti: {unused}")
    return sorted(out, key=lambda b: -b["creditEur"])


def excluded_titles(rows: list[dict[str, Any]], spec: dict[str, Any]) -> list[dict[str, Any]]:
    out = []
    for item in spec["excludedTitles"]:
        amount = sum(r["amount"] for r in rows if title_key(r["title"]) == item["key"])
        if amount <= 0:
            raise TaxCreditError(f"{item['title']}: titolo escluso non trovato negli elenchi")
        out.append({"title": item["title"], "reason": item["reason"], "creditEur": round(amount, 2)})
    return out


def build(spec: dict[str, Any]) -> dict[str, Any]:
    import io

    import pypdf

    decree = read_locked(spec, "dm281")
    require_phrases("\n".join(page.extract_text() or "" for page in pypdf.PdfReader(io.BytesIO(decree)).pages), spec["rates"]["phrases"])

    rows = all_rows(spec)
    titles = christmas_titles(rows, spec)
    total = round(sum(t["creditEur"] for t in titles), 2)
    expected = spec["expected"]
    if len(titles) != expected["titles"] or abs(total - expected["totalEur"]) > 0.01:
        raise TaxCreditError(f"{len(titles)} titoli e {total} euro, attesi {expected['titles']} e {expected['totalEur']}")

    by_year: dict[int, dict[str, float]] = {}
    for year in sorted({entry["year"] for key, entry in spec["artefacts"].items() if key.startswith("mic")}):
        christmas = sum(row["amountEur"] for t in titles for row in t["rows"] if row["year"] == year)
        by_year[year] = {"creditEur": round(christmas, 2)}
    by_kind: dict[str, dict[str, float]] = {}
    for t in titles:
        slot = by_kind.setdefault(t["kind"], {"creditEur": 0.0, "titles": 0})
        slot["creditEur"] = round(slot["creditEur"] + t["creditEur"], 2)
        slot["titles"] += 1
    by_measure: dict[str, float] = defaultdict(float)
    for t in titles:
        for row in t["rows"]:
            by_measure[row["measure"]] += row["amountEur"]

    beneficiaries = beneficiary_table(titles, spec)
    grantzy = spec["grantzy"]
    reviewed = [t for t in titles if "grantzyEur" in t]
    if len(reviewed) != grantzy["titles"] or abs(sum(t["grantzyEur"] for t in reviewed) - grantzy["creditEur"]) > 0.01:
        raise TaxCreditError("totali Grantzy diversi dallo spec")

    return {
        "schemaVersion": 1,
        "datasetId": spec["datasetId"],
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "keyword": spec["keyword"],
        "repeatedEur": round(sum(x["amountEur"] for t in titles for x in t["repeated"]), 2),
        "totals": {
            "creditEur": total,
            "titles": len(titles),
            "rows": sum(len(t["rows"]) for t in titles),
        },
        "byKind": by_kind,
        "byMeasure": {k: round(v, 2) for k, v in sorted(by_measure.items(), key=lambda kv: -kv[1])},
        "byYear": [{"year": year, **values} for year, values in by_year.items()],
        "titles": titles,
        "excluded": excluded_titles(rows, spec),
        "beneficiaries": beneficiaries,
        "grantzy": {
            "url": grantzy["url"],
            "titles": grantzy["titles"],
            "creditEur": grantzy["creditEur"],
            "differences": [
                {"title": t["title"], "grantzyEur": t["grantzyEur"], "creditEur": t["creditEur"], "repeatedEur": round(t["grantzyEur"] - t["creditEur"], 2)}
                for t in reviewed if abs(t["grantzyEur"] - t["creditEur"]) > 0.01
            ],
        },
        "boxOfficeSources": spec["boxOfficeSources"],
        "rates": {k: v for k, v in spec["rates"].items() if k != "phrases"},
        "sources": {
            "listsPage": spec["listsPage"],
            "lists": [{"year": e["year"], "url": e["url"], "sha256": e["sha256"]} for k, e in sorted(spec["artefacts"].items()) if k.startswith("mic")],
            "decree": {"url": spec["artefacts"]["dm281"]["url"], "sha256": spec["artefacts"]["dm281"]["sha256"]},
        },
    }


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    parser.add_argument("--dump-candidates", action="store_true", help="stampa i titoli trovati, per la revisione dello spec")
    args = parser.parse_args()
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    try:
        if args.dump_candidates:
            keyword = re.compile(spec["keyword"], re.I)
            exclude = re.compile(spec["keywordExclude"], re.I)
            totals: dict[str, float] = defaultdict(float)
            for row in all_rows(spec):
                row = fix_swapped(row, keyword, exclude)
                if keyword.search(row["title"].lower()) and not exclude.search(row["title"].lower()):
                    totals[f"{title_key(row['title'])}\t{kind_of(row['kindLabel'])}"] += row["amount"]
            for key, amount in sorted(totals.items()):
                print(f"{key}\t{amount:.2f}")
            return 0
        data = build(spec)
    except (TaxCreditError, FileNotFoundError) as error:
        print(f"tax-credit-natale: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print("tax-credit-natale: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
            return 1
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {
            "schemaVersion": 1,
            "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(),
            "codeSha": args.code_sha,
            "sourceSha256": sha256(payload),
            "sourceBytes": len(payload),
            "version": spec["version"],
        }
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"tax-credit-natale: payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
