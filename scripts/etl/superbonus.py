#!/usr/bin/env python3
"""Superbonus 110%: ENEA monthly reports by region, with population and fail-closed reconciliations.

Every report is pinned in scripts/etl/specs/superbonus.source.json (byte size and
SHA-256). A report has one national page and one page per region (Trentino-Alto
Adige as a single region), all with the same layout; pypdf prints some letter
pairs as ligature glyphs, which are turned back into plain letters before parsing.

A report enters the snapshot only when, for every area, the four building types
add up to the area, and the twenty regions add up to the national page, to the
building and to the cent. ENEA publishes
no province or municipality breakdown.

Population is the ISTAT resident population at 31 December 2023 already locked in
the CPT regional snapshot (src/data/generated/cpt-regional-fiscal.json): it is
read from there, not downloaded again.

Amounts are in euro cents. "Detrazioni maturate" are the deductions accrued for
completed works, the figure ENEA labels as the burden on the State.

Frauds come from two written statements of the Agenzia delle Entrate to Parliament,
pinned like the reports: the statement of 2 March 2023 (irregular credits on all
building bonuses, with the share of each bonus) and the one of 29 October 2025
(credits blocked by preventive checks, 2021-2025). Neither gives a newer split by
bonus; the page shows them as published, without deriving amounts from percentages.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/superbonus.source.json"
DEFAULT_OUTPUT = GEN / "superbonus.json"
DEFAULT_RECEIPT = GEN / "superbonus.receipt.json"

NATIONAL = "Dato Nazionale"
TYPES = ("condomini", "unifamiliari", "indipendenti", "a9")
TYPE_HEADERS = {
    "condomini": "Condomini",
    "unifamiliari": "Edifici unifamiliari",
    "indipendenti": "U.I. funzionalmente indipendenti",
    "a9": "A/9 aperti al pubblico",
}
TOP_LABELS = (
    ("buildings", "N. di edifici "),
    ("investmentCents", "Totale investimenti(*)"),
    ("admittedCents", "Totale investimenti ammessi a detrazione"),
    ("concludedCents", "Totale investimenti per lavori conclusi ammessi a detrazione"),
    ("deductionsCents", "Detrazioni maturate per i lavori conclusi"),
)
MONTHS = {
    "gennaio": 1, "febbraio": 2, "marzo": 3, "aprile": 4, "maggio": 5, "giugno": 6,
    "luglio": 7, "agosto": 8, "settembre": 9, "ottobre": 10, "novembre": 11, "dicembre": 12,
}
LIGATURES = {"Ɵ": "ti", "Ʃ": "tt", "ƫ": "tti", "ﬁ": "fi", "ﬂ": "fl", "ﬀ": "ff", "ﬃ": "ffi", "ﬄ": "ffl"}
AMOUNT = re.compile(r"(\d{1,3}(?:\.\d{3})*,\d{2})\s*€")
COUNT_AT_END = re.compile(r"\s(\d{1,3}(?:\.\d{3})*)(?:\s+\d{1,3},\d%)?$")


class SuperbonusError(Exception):
    """A report does not match its lock, cannot be parsed or does not reconcile."""


def sha256(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def read_locked(spec: dict[str, Any], key: str) -> bytes:
    return read_entry(spec["artefacts"][key])


def read_entry(entry: dict[str, Any]) -> bytes:
    try:
        payload = (ROOT / entry["path"]).read_bytes()
    except FileNotFoundError as error:
        raise SuperbonusError(f"{entry['path']}: file assente, scaricalo da {entry['url']}") from error
    if len(payload) != entry["bytes"] or sha256(payload) != entry["sha256"]:
        raise SuperbonusError(f"{entry['path']}: dimensione o SHA-256 diversi dal source lock")
    return payload


def normalize(text: str) -> str:
    for glyph, letters in LIGATURES.items():
        text = text.replace(glyph, letters)
    return text


def cents(text: str) -> int:
    if not re.fullmatch(r"\d{1,3}(?:\.\d{3})*,\d{2}", text):
        raise SuperbonusError(f"importo non valido: {text!r}")
    whole, decimals = text.replace(".", "").split(",")
    return int(whole) * 100 + int(decimals)


def count_in(line: str) -> int:
    match = COUNT_AT_END.search(line)
    if not match:
        raise SuperbonusError(f"numero di edifici non trovato: {line!r}")
    return int(match.group(1).replace(".", ""))


def amount_in(line: str) -> int:
    match = AMOUNT.search(line)
    if not match:
        raise SuperbonusError(f"importo non trovato: {line!r}")
    return cents(match.group(1))


def report_date(line: str) -> str:
    match = re.fullmatch(r"SuperEcobonus (\d{1,2}) ([a-z]+) (\d{4})", line.strip())
    if not match or match.group(2) not in MONTHS:
        raise SuperbonusError(f"data del report non trovata: {line!r}")
    return f"{match.group(3)}-{MONTHS[match.group(2)]:02d}-{int(match.group(1)):02d}"


def parse_page(text: str) -> dict[str, Any]:
    """One area (national or regional) from the text of its page."""
    lines = [line.strip() for line in normalize(text).splitlines() if line.strip()]
    if len(lines) < 3:
        raise SuperbonusError("pagina vuota")
    area: dict[str, Any] = {"name": lines[1], "date": report_date(lines[0])}
    try:
        split = lines.index("di cui")
        end = next(i for i, line in enumerate(lines) if line.startswith("Investimento medio"))
    except (ValueError, StopIteration) as error:
        raise SuperbonusError(f"{area['name']}: struttura della pagina diversa") from error
    top = lines[2:split]
    for key, label in TOP_LABELS:
        found = [line for line in top if line.startswith(label)]
        if len(found) != 1:
            raise SuperbonusError(f"{area['name']}: riga {label!r} assente o ripetuta")
        area[key] = count_in(found[0]) if key == "buildings" else amount_in(found[0])
    body = lines[split + 1 : end]
    starts = []
    for kind in TYPES:
        if body.count(TYPE_HEADERS[kind]) != 1:
            raise SuperbonusError(f"{area['name']}: sezione {TYPE_HEADERS[kind]!r} assente o ripetuta")
        starts.append(body.index(TYPE_HEADERS[kind]))
    if starts != sorted(starts):
        raise SuperbonusError(f"{area['name']}: sezioni in ordine diverso")
    area["types"] = {}
    for position, kind in enumerate(TYPES):
        stop = starts[position + 1] if position + 1 < len(starts) else len(body)
        rows = body[starts[position] + 1 : stop]
        if len(rows) != 4:
            raise SuperbonusError(f"{area['name']}: sezione {kind} con {len(rows)} righe invece di 4")
        area["types"][kind] = {
            "buildings": count_in(rows[0]),
            "investmentCents": amount_in(rows[1]),
            "admittedCents": amount_in(rows[2]),
            "concludedCents": amount_in(rows[3]),
        }
    return area


def check_area(area: dict[str, Any]) -> None:
    """The four building types must add up to the totals of their area, to the cent and to the building."""
    for key in ("buildings", "investmentCents", "admittedCents", "concludedCents"):
        total = sum(area["types"][kind][key] for kind in TYPES)
        if total != area[key]:
            raise SuperbonusError(f"{area['name']} {area['date']}: tipi di edificio {key} {total} invece di {area[key]}")
    if not area["concludedCents"] <= area["admittedCents"] <= area["investmentCents"]:
        raise SuperbonusError(f"{area['name']} {area['date']}: conclusi, ammessi e totale non ordinati")


def reconcile(national: dict[str, Any], regions: list[dict[str, Any]], expected: list[str]) -> None:
    """The regions of a report are the expected ones and add up to its national page."""
    names = [region["name"] for region in regions]
    if names != expected:
        raise SuperbonusError(f"regioni diverse dallo spec: {names}")
    keys = ["buildings", "investmentCents", "admittedCents", "concludedCents", "deductionsCents"]
    pairs = [(key, national[key], [region[key] for region in regions]) for key in keys]
    for kind in TYPES:
        for key in ("buildings", "investmentCents", "admittedCents", "concludedCents"):
            pairs.append((f"{kind}.{key}", national["types"][kind][key], [region["types"][kind][key] for region in regions]))
    for key, whole, parts in pairs:
        if sum(parts) != whole:
            raise SuperbonusError(f"{national['date']}: somma delle regioni {key} {sum(parts)} invece di {whole}")


def population_by_region(spec: dict[str, Any]) -> dict[str, int]:
    source = spec["population"]
    data = json.loads((ROOT / source["path"]).read_text(encoding="utf-8"))
    inputs = [entry for entry in data["provenance"]["inputs"] if entry.get("kind") == "population"]
    if len(inputs) != 1 or inputs[0]["sha256"] != source["inputSha256"] or inputs[0]["referenceDate"] != source["referenceDate"]:
        raise SuperbonusError("popolazione: fonte diversa da quella attesa nello snapshot CPT")
    rows = {row["region"]: row["population"] for row in data["rows"] if row["year"] == source["year"]}
    result: dict[str, int] = {}
    for region in spec["regions"]:
        names = source["aliases"].get(region, [region])
        values = [rows.get(name) for name in names]
        if any(not isinstance(value, int) or value <= 0 for value in values):
            raise SuperbonusError(f"popolazione assente per {region}")
        result[region] = sum(values)  # type: ignore[arg-type]
    if sum(result.values()) != source["total"]:
        raise SuperbonusError(f"popolazione totale {sum(result.values())} invece di {source['total']}")
    return result


def parse_report(spec: dict[str, Any], key: str) -> dict[str, Any]:
    import pypdf  # imported here: parsing tests do not need it

    pages = pypdf.PdfReader(io.BytesIO(read_locked(spec, key))).pages
    areas = [parse_page(page.extract_text() or "") for page in pages[: 1 + len(spec["regions"])]]
    for area in areas:
        if area["date"] != key:
            raise SuperbonusError(f"{area['name']}: data {area['date']} invece di {key}")
        check_area(area)
    national, regions = areas[0], areas[1:]
    if national["name"] != NATIONAL:
        raise SuperbonusError("prima pagina diversa dal dato nazionale")
    reconcile(national, regions, spec["regions"])
    strip = lambda area: {k: v for k, v in area.items() if k != "date"}  # noqa: E731
    return {"date": key, "national": strip(national), "regions": [strip(region) for region in regions]}


TOTALS = ("buildings", "investmentCents", "admittedCents", "concludedCents", "deductionsCents")


def series_point(report: dict[str, Any]) -> dict[str, Any]:
    """One month of the series: national totals and, per region, deductions and buildings."""
    return {
        "date": report["date"],
        "national": {key: report["national"][key] for key in TOTALS},
        "regions": {region["name"]: {"deductionsCents": region["deductionsCents"], "buildings": region["buildings"]} for region in report["regions"]},
    }


def build(spec: dict[str, Any]) -> dict[str, Any]:
    population = population_by_region(spec)
    parsed = [parse_report(spec, key) for key in sorted(spec["artefacts"])]
    # Full detail for the first and the latest report; every report enters the monthly series.
    reports = [parsed[0], parsed[-1]]
    for report in reports:
        for region in report["regions"]:
            region["population"] = population[region["name"]]
    source = spec["population"]
    return {
        "schemaVersion": 1,
        "datasetId": spec["datasetId"],
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "reports": reports,
        "series": [series_point(report) for report in parsed],
        "frauds": parse_frauds(spec),
        "population": {
            "label": source["label"],
            "referenceDate": source["referenceDate"],
            "url": source["url"],
            "sha256": source["inputSha256"],
            "total": source["total"],
        },
        "sources": {
            "page": spec["page"],
            "owner": spec["owner"],
            "reports": [
                {"date": key, "label": entry["label"], "url": entry["url"], "sha256": entry["sha256"], "bytes": entry["bytes"]}
                for key, entry in sorted(spec["artefacts"].items())
            ],
        },
    }


BILLION_CENTS = 100_000_000_000
# Rows of the 2 March 2023 table, in the published order.
FRAUD_SHARES = (
    ("facciate", "Bonus facciate", "Bonusfacciate"),
    ("ecobonus", "Ecobonus ordinario", "Ecobonusordinario"),
    ("sismabonus", "Sismabonus ordinario", "Sismabonusordinario"),
    ("superbonus", "Superbonus", "Superbonus"),
    ("locazioni", "Bonus locazioni", "Bonuslocazioni"),
    ("ristrutturazione", "Ristrutturazione", "Ristrutturazione"),
)


def squash(text: str) -> str:
    """pypdf breaks words with stray spaces ("irr egolari"): match on text without any whitespace."""
    return re.sub(r"\s+", "", normalize(text))


def tenths(value: str) -> int:
    whole, decimal = value.split(",")
    return (int(whole) * 10 + int(decimal)) * BILLION_CENTS // 10


def find(pattern: str, text: str, what: str) -> re.Match[str]:
    match = re.search(pattern, text)
    if not match:
        raise SuperbonusError(f"frodi: {what} non trovato")
    return match


def parse_irregular(text: str) -> dict[str, Any]:
    """Table at the end of the 2 March 2023 statement: irregular credits and their split by bonus."""
    flat = squash(text)
    find(r"CameradeiDeputati", flat, "intestazione Camera")
    find(r"Decreto-legge16febbraio2023,n\.11", flat, "decreto-legge n. 11 del 2023")
    seized = tenths(find(r"anted\.l\.157/2021(\d+,\d)", flat, "crediti sequestrati").group(1))
    suspended = tenths(find(r"art\.122bisD\.L\.34/2020(\d+,\d)", flat, "crediti sospesi e scartati").group(1))
    investigating = tenths(find(r"dell.amministrazione(\d+,\d)", flat, "crediti in indagine").group(1))
    total = tenths(find(r"TOTALE(\d+,\d)", flat, "totale").group(1))
    if seized + suspended + investigating != total:
        raise SuperbonusError("frodi: le tre voci non sommano al totale")
    block = find(r"Tipologiabonus%statisticacreditiirregolari(.*?)\*\*\*", flat, "tabella per tipo di bonus").group(1)
    rows = re.findall(r"([A-Za-z]+?)(\d{1,2})%", block)
    if [label for label, _ in rows] != [key for _, _, key in FRAUD_SHARES]:
        raise SuperbonusError(f"frodi: righe per tipo di bonus inattese: {[label for label, _ in rows]}")
    shares = [{"kind": kind, "label": label, "pct": int(pct)} for (kind, label, _), (_, pct) in zip(FRAUD_SHARES, rows)]
    if sum(row["pct"] for row in shares) != 100:
        raise SuperbonusError("frodi: le quote per tipo di bonus non sommano a 100")
    return {"totalCents": total, "seizedCents": seized, "suspendedCents": suspended, "investigatingCents": investigating, "shares": shares}


def parse_blocked(text: str) -> dict[str, Any]:
    """Sentence of the 29 October 2025 statement on preventive checks of building-bonus credits."""
    flat = squash(text)
    find(r"Commissioneparlamentaredivigilanzasull.Anagrafetributaria", flat, "intestazione della Commissione")
    match = find(
        r"controllipreventivisuibonusedilizi,nelperiodo(\d{4})-(\d{4}),sonostatevagliate.*?circa(\d+)milionidicomunicazioni"
        r".*?creditiinesistentiperoltre(\d+,\d)miliardi",
        flat,
        "crediti bloccati dai controlli preventivi",
    )
    return {
        "fromYear": int(match.group(1)),
        "toYear": int(match.group(2)),
        "communicationsMillions": int(match.group(3)),
        "atLeastCents": tenths(match.group(4)),
    }


def parse_frauds(spec: dict[str, Any]) -> dict[str, Any]:
    import pypdf

    def text(entry: dict[str, Any]) -> str:
        return "\n".join(page.extract_text() or "" for page in pypdf.PdfReader(io.BytesIO(read_entry(entry))).pages)

    result = {}
    for key, parse in (("irregular", parse_irregular), ("blocked", parse_blocked)):
        entry = spec["frauds"][key]
        meta = {name: entry[name] for name in ("date", "label", "url", "sha256", "bytes")}
        result[key] = {**meta, **parse(text(entry))}
    return result


def serialize(data: dict[str, Any]) -> bytes:
    return (json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--spec", type=Path, default=DEFAULT_SPEC)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--code-sha")
    args = parser.parse_args()
    spec = json.loads(args.spec.read_text(encoding="utf-8"))
    try:
        data = build(spec)
    except (SuperbonusError, FileNotFoundError) as error:
        print(f"superbonus: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print("superbonus: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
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
    print(f"superbonus: payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
