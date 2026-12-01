#!/usr/bin/env python3
"""La manovra 2027 in numeri (A.C. 3174-bis): macro, saldi, entrate, missioni, misure e Ministeri.

Every value comes from two locked dossiers of the Camera dei deputati Servizio
Studi (the «dossier di sintesi» ID0016b and «Le principali misure» ID0016a) and
from the act page for the iter. The spec types each number and quotes the text
that carries it: the build stops if the text is no longer in the document, if
the number read from the text is not the typed one, or if a table no longer
adds up to the total the dossier publishes. A year the dossier does not state
stays null. Measures measured on different balances are never summed together.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from patrimoniale import PatrimonialeError, compact, require_phrases, sha256, source_text

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/manovra-2027.source.json"
DEFAULT_OUTPUT = GEN / "manovra-2027-riepilogo.json"
DEFAULT_RECEIPT = GEN / "manovra-2027-riepilogo.receipt.json"
DATASET = "manovra-2027-riepilogo"
YEARS = range(2025, 2030)
UNITS = {"pct", "mld", "mln"}
GROUPS = {"macro", "conti", "bilancio"}
AREAS = {"fisco", "famiglie", "lavoro", "sanita", "imprese", "difesa", "pa", "territorio", "sezione2"}
STEP_STATUS = {"done", "current", "next"}
NUMBER = re.compile(r"([+\-−]?)\s?(\d[\d.]*(?:,\d+)?)")


class ManovraError(Exception):
    """A quoted value does not match its text, or a table no longer adds up."""


def number(text: str) -> float:
    """First number in Italian notation, with its sign: «−132.380», «+7.596,7», «-340,3 milioni», «1%»."""
    match = NUMBER.search(text)
    if not match:
        raise ManovraError(f"nessun numero in «{text}»")
    value = float(match.group(2).replace(".", "").replace(",", "."))
    return -value if match.group(1) in ("-", "−") else value


def millions(text: str) -> float:
    """Amount in millions: «2,4 miliardi» → 2400; «1198,2 milioni» and a bare «196,7» stay in millions."""
    value = abs(number(text))
    if re.search(r"miliard", text):
        value *= 1000
    return round(value, 3)


def _signed(text: str) -> bool:
    return bool(re.match(r"\s*[+\-−]", text))


def _close(a: float, b: float, tol: float = 0.0005) -> bool:
    return abs(a - b) <= tol


def check_series(series: dict[str, Any]) -> dict[str, Any]:
    label = series.get("id", "?")
    if series.get("unit") not in UNITS:
        raise ManovraError(f"{label}: unità non ammessa ({series.get('unit')})")
    if series.get("group") not in GROUPS:
        raise ManovraError(f"{label}: gruppo non ammesso ({series.get('group')})")
    seen: set[int] = set()
    for point in series["points"]:
        year, text = point["year"], point["text"]
        if year not in YEARS or year in seen:
            raise ManovraError(f"{label}: anno non ammesso o ripetuto ({year})")
        seen.add(year)
        phrase = point.get("phrase") or series["phrase"]
        if compact(text) not in compact(phrase):
            raise ManovraError(f"{label} {year}: «{text}» non è nella frase citata")
        if series["unit"] == "pct" or _signed(text):
            read = number(text) if _signed(text) else abs(number(text))
            expected = point["value"] if _signed(text) else abs(point["value"])
        else:
            read = millions(text) if series["unit"] == "mln" else (millions(text) / 1000 if re.search(r"miliard", text) else abs(number(text)))
            expected = abs(point["value"])
        if not _close(read, expected):
            raise ManovraError(f"{label} {year}: valore {point['value']} diverso dal testo «{text}»")
    return series


def check_cells(row: dict[str, Any], values: list[float], pct_of: tuple[int, int] | None = None) -> None:
    """The cell text carries the typed numbers in order; a published percentage must follow from them."""
    text = row["text"]
    pct = re.search(r"\(([^)]*)%\)", text)
    plain_part = re.sub(r"\([^)]*\)", " ", text)
    read = [(-1 if m.group(1) in ("-", "−") else 1) * float(m.group(2).replace(".", "").replace(",", ".")) for m in NUMBER.finditer(plain_part)]
    if len(read) != len(values) or any(not _close(a, b) for a, b in zip(read, values)):
        raise ManovraError(f"{row['id']}: cella «{text}» diversa dai valori {values}")
    if pct_of and pct:
        num, den = values[pct_of[0]], values[pct_of[1]]
        shown = number(pct.group(1)) if _signed(pct.group(1)) else abs(number(pct.group(1)))
        computed = 100 * num / den if den else 0
        if abs(computed - shown) > 0.051 or (_signed(pct.group(1)) and computed * shown < 0):
            raise ManovraError(f"{row['id']}: percentuale {pct.group(1)}% non coerente con {num}/{den}")


def reconcile_entrate(rows: list[dict[str, Any]], finali: float) -> dict[str, Any]:
    """The three titles rebuild the final revenue; each title's items rebuild it within one million per item (rounding)."""
    titles = [r for r in rows if r["parent"] is None]
    rebuilt = sum(r["blv"] + r["ddl"] for r in titles)
    if abs(rebuilt - finali) > len(titles):
        raise ManovraError(f"entrate finali: i titoli danno {rebuilt}, non {finali}")
    for title in titles:
        items = [r for r in rows if r["parent"] == title["id"]]
        if not items:
            continue
        for key in ("blv", "ddl"):
            total = sum(r[key] for r in items)
            if abs(total - title[key]) > len(items):
                raise ManovraError(f"voci di {title['id']} ({key}): {total} invece di {title[key]}")
    return {"rebuilt": rebuilt, "published": finali}


def reconcile_missioni(rows: list[dict[str, Any]], published: float) -> dict[str, Any]:
    top = [r for r in rows if r["parent"] is None]
    rebuilt = sum(r["lv"] + r["ddl"] for r in top)
    if abs(rebuilt - published) > len(top):
        raise ManovraError(f"missioni: la somma è {rebuilt}, non {published}")
    by_id = {r["id"]: r for r in top}
    for r in rows:
        if r["parent"] is not None and r["lv"] > by_id[r["parent"]]["lv"]:
            raise ManovraError(f"{r['id']}: la voce «di cui» supera la missione {r['parent']}")
    return {"rebuilt": rebuilt, "published": published, "ddl": sum(r["ddl"] for r in top)}


def reconcile_ministeri(rows: list[dict[str, Any]], total: dict[str, float]) -> dict[str, Any]:
    for r in rows:
        if r["blv"] + r["ddl"] != r["total"]:
            raise ManovraError(f"{r['id']}: {r['blv']} + {r['ddl']} non dà {r['total']}")
    sums = {key: sum(r[key] for r in rows) for key in ("blv", "ddl", "total")}
    for key, value in sums.items():
        if abs(value - total[key]) > len(rows):
            raise ManovraError(f"spese finali ({key}): i Ministeri danno {value}, non {total[key]}")
    return sums


def check_multi_year(row: dict[str, Any]) -> dict[str, Any]:
    label = row.get("id", "?")
    if row.get("area") not in AREAS:
        raise ManovraError(f"{label}: area non ammessa ({row.get('area')})")
    phrases = [row["phrase"], *row.get("extraPhrases", [])]
    years = [y["year"] for y in row["years"]]
    if years != [2027, 2028, 2029]:
        raise ManovraError(f"{label}: servono gli anni 2027-2029 in ordine")
    for y in row["years"]:
        if y["mln"] is None:
            if y["text"] is not None:
                raise ManovraError(f"{label} {y['year']}: anno null con un testo")
            continue
        if not any(compact(y["text"]) in compact(p) for p in phrases):
            raise ManovraError(f"{label} {y['year']}: «{y['text']}» non è nella frase citata")
        if not _close(abs(y["mln"]), millions(y["text"])):
            raise ManovraError(f"{label} {y['year']}: importo {y['mln']} diverso dal testo «{y['text']}»")
    return row


def _unique(rows: list[dict[str, Any]], label: str) -> None:
    ids = [r["id"] for r in rows]
    if len(ids) != len(set(ids)):
        raise ManovraError(f"{label}: identificativi duplicati")


def check_spec(spec: dict[str, Any]) -> dict[str, Any]:
    """Every check that needs no document: values against texts, tables against totals."""
    series = [check_series(s) for s in spec["series"]]
    _unique(series, "serie")
    state = {r["id"]: r for r in spec["state"]["rows"]}
    for r in spec["state"]["rows"]:
        check_cells({"id": r["id"], "text": r["text"]}, [r["mln"] if _signed(r["text"]) else abs(r["mln"])])
        if compact(r["text"]) not in compact(r["phrase"]):
            raise ManovraError(f"{r['id']}: il valore non è nella frase citata")
    saldo = state["entrateFinali"]["mln"] - state["speseFinali"]["mln"]
    if saldo != state["saldoNetto2027"]["mln"]:
        raise ManovraError(f"saldo netto: {saldo} invece di {state['saldoNetto2027']['mln']}")

    entrate = spec["entrate"]["rows"]
    _unique(entrate, "entrate")
    for r in entrate:
        check_cells(r, [r["blv"], r["ddl"]])
    if spec["entrate"]["finali"] != state["entrateFinali"]["mln"]:
        raise ManovraError("entrate finali: la tabella e la scheda non coincidono")
    rec_entrate = reconcile_entrate(entrate, spec["entrate"]["finali"])
    ddl_titles = sum(r["ddl"] for r in entrate if r["parent"] is None)
    if abs(ddl_titles - state["entrateDdl"]["mln"]) > 3:
        raise ManovraError(f"effetto DDL sulle entrate: {ddl_titles} invece di {state['entrateDdl']['mln']}")

    missioni = spec["missioni"]["rows"]
    _unique(missioni, "missioni")
    for r in missioni:
        check_cells(r, [r["lv"], r["ddl"]], pct_of=(1, 0))
    if sum(1 for r in missioni if r["parent"] is None) != 34:
        raise ManovraError("missioni: il bilancio dello Stato ne ha 34")
    rec_missioni = reconcile_missioni(missioni, spec["missioni"]["totalPublished"])

    misure = spec["misure"]["rows"]
    _unique(misure, "misure")
    for r in misure:
        check_cells({"id": r["id"], "text": r["text"]}, [abs(r["mln"])])
        if r["section"] not in ("I", "II"):
            raise ManovraError(f"{r['id']}: sezione non ammessa")
    manovra = round(state["sezione1"]["mln"] + state["sezione2"]["mln"], 1)
    indotti = round(manovra + state["retroazione"]["mln"] + state["interessi"]["mln"], 1)
    # The text rounds the two totals to «2,3 miliardi» and «3,2 miliardi».
    if not (_close(manovra / 1000, 2.3, 0.05) and _close(indotti / 1000, 3.2, 0.05)):
        raise ManovraError(f"sezioni: {manovra} e {indotti} lontani da 2,3 e 3,2 miliardi")

    ministeri = spec["ministeri"]["rows"]
    _unique(ministeri, "ministeri")
    for r in ministeri:
        check_cells(r, [r["blv"], r["ddl"], r["total"]], pct_of=(1, 0))
    rec_ministeri = reconcile_ministeri(ministeri, spec["ministeri"]["total"])
    if spec["ministeri"]["total"]["total"] != state["speseFinali"]["mln"]:
        raise ManovraError("spese finali: la tabella dei Ministeri e la scheda non coincidono")

    plur = [check_multi_year(r) for r in spec["pluriennali"]["rows"]]
    _unique(plur, "misure pluriennali")
    for step in spec["iter"]["steps"]:
        if step["status"] not in STEP_STATUS:
            raise ManovraError(f"{step['id']}: stato non ammesso")
    if [s["status"] for s in spec["iter"]["steps"]].count("current") != 1:
        raise ManovraError("iter: serve una sola fase in corso")

    return {
        "series": series,
        "state": spec["state"]["rows"],
        "entrate": entrate,
        "missioni": missioni,
        "misure": misure,
        "ministeri": ministeri,
        "ministeriTotal": spec["ministeri"]["total"],
        "pluriennali": plur,
        "reconciliation": {
            "entrate": rec_entrate,
            "missioni": rec_missioni,
            "ministeri": rec_ministeri,
            "sezioni": {"sezioneI": state["sezione1"]["mln"], "sezioneII": state["sezione2"]["mln"], "manovra": manovra, "conEffettiIndotti": indotti},
            "saldo": saldo,
        },
    }


def _check_documents(spec: dict[str, Any]) -> None:
    texts: dict[str, str] = {}

    def need(key: str, phrases: list[str], label: str) -> None:
        if key not in spec["artefacts"]:
            raise ManovraError(f"{label}: documento {key} non dichiarato")
        if key not in texts:
            texts[key] = source_text(spec, key)
        require_phrases(texts[key], phrases, f"{key} ({label})")

    for s in spec["series"]:
        need(s["artefact"], [s["phrase"], *[p["phrase"] for p in s["points"] if p.get("phrase")]], s["id"])
    need(spec["state"]["artefact"], [r["phrase"] for r in spec["state"]["rows"]], "saldi")
    # Tables are printed as a column of labels followed by a column of values: both must be in order.
    for key, label_key in (("entrate", "label"), ("missioni", None)):
        rows = spec[key]["rows"]
        labels = [r["label"] if label_key or r["code"] is None else f"{r['code']} {r['label']}" for r in rows]
        need(spec[key]["artefact"], [" ".join(labels), " ".join(r["text"] for r in rows)], key)
    need(spec["missioni"]["artefact"], [spec["missioni"]["totalPhrase"]], "totale missioni")
    need(spec["misure"]["artefact"], [r["phrase"] for r in spec["misure"]["rows"]], "misure")
    need(spec["ministeri"]["artefact"], [r["phrase"] for r in spec["ministeri"]["rows"]] + [spec["ministeri"]["total"]["phrase"], spec["ministeri"]["notePhrase"]], "ministeri")
    for r in spec["pluriennali"]["rows"]:
        need(spec["pluriennali"]["artefact"], [r["phrase"], *r.get("extraPhrases", [])], r["id"])
    need(spec["act"]["articlesArtefact"], [spec["act"]["articlesPhrase"]], "articoli")
    need(spec["iter"]["artefact"], [s["phrase"] for s in spec["iter"]["steps"] if s["phrase"]], "iter")


def build(spec: dict[str, Any]) -> dict[str, Any]:
    checked = check_spec(spec)
    _check_documents(spec)
    for s in spec["sources"]:
        if not s["url"].startswith("https://"):
            raise ManovraError(f"fonte {s['id']} senza https")
    return {
        "schemaVersion": 1,
        "datasetId": DATASET,
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "act": {k: v for k, v in spec["act"].items() if k not in ("articlesPhrase", "articlesArtefact")},
        **checked,
        "ministeriNote": spec["ministeri"]["note"],
        "iter": spec["iter"]["steps"],
        "pages": {key: spec[key]["page"] for key in ("state", "entrate", "missioni", "misure", "ministeri")},
        "notes": spec["notes"],
        "sources": spec["sources"],
    }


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
    except (ManovraError, PatrimonialeError, FileNotFoundError) as error:
        print(f"{DATASET}: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print(f"{DATASET}: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
            return 1
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {"schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha, "sourceSha256": sha256(payload), "sourceBytes": len(payload), "version": spec["version"]}
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{DATASET}: payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
