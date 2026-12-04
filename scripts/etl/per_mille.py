#!/usr/bin/env python3
"""8 and 2 per mille of IRPEF: choices and amounts from the MEF statistics (issue #569).

The Dipartimento delle Finanze publishes the 8 per mille series (choices by
beneficiary, amounts paid, payout year = tax year + 4) and the 2 per mille
tables for political parties, one per declaration year, under Creative Commons
3.0 (page "Dichiarazioni fiscali"). Every export is pinned by SHA-256 in
scripts/etl/specs/per-mille.source.json and every quoted sentence is searched in
its locked page.

Nothing is estimated: provisional years keep their amounts missing, rows keep
the published names, and every year must add up to the published TOTALE
(choices exactly, euro within the rounding the MEF declares) before anything is
written.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any

from patrimoniale import PatrimonialeError, check_quotes, read_locked, sha256

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/per-mille.source.json"
DEFAULT_OUTPUT = GEN / "per-mille.json"
DEFAULT_RECEIPT = GEN / "per-mille.receipt.json"

# The MEF rounds each amount to the euro; its notes say the totals may differ from the sum.
ROUNDING_EURO = 5
# Shares are published with two decimals; in a few years the MEF moves the last digit by one
# hundredth so the column adds up to 100 (8 per mille, CEI 2006 and 2007). A shifted column is
# off by whole points, far beyond this tolerance.
SHARE_TOLERANCE = 0.0151

OTTO_HEAD = ["Scelte espresse valide", "% scelte sul numero contribuenti", "% sul totale scelte espresse"]
OTTO_SPLIT = ["Spettante per le scelte espresse", "Derivante delle scelte non espresse", "Totale****", "% importo totale"]
YEAR_LABEL = re.compile(r"Redditi (\d{4}) ripartiti nel (\d{4})(\**)")
NUMBER = re.compile(r"-?\d{1,3}(?:\.\d{3})*(?:,\d+)?")


class PerMilleError(Exception):
    """An export does not match its lock, its layout or its own totals."""


def number(text: str) -> int | float | None:
    """Italian number: dots for thousands, comma for decimals, optional %. Blank is missing, not zero."""
    value = text.strip().rstrip("%").strip()
    if value == "":
        return None
    if not NUMBER.fullmatch(value):
        raise PerMilleError(f"valore non numerico: {text!r}")
    whole, _, fraction = value.replace(".", "").partition(",")
    return float(f"{whole}.{fraction}") if fraction else int(whole)


def integer(text: str, label: str) -> int | None:
    value = number(text)
    if value is not None and not isinstance(value, int):
        raise PerMilleError(f"{label}: atteso un intero, trovato {text!r}")
    return value


def rows_of(text: str) -> list[list[str]]:
    return list(csv.reader(io.StringIO(text.lstrip("﻿")), delimiter=";"))


def slug(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")


def clean_name(name: str) -> str:
    return name.strip().rstrip("*").strip()


def year_blocks(labels: list[str]) -> list[dict[str, Any]]:
    """Column ranges of each year: a label opens a block that ends at the next label."""
    starts = [i for i, value in enumerate(labels) if value.strip()]
    blocks = []
    for k, start in enumerate(starts):
        match = YEAR_LABEL.fullmatch(labels[start].strip())
        if not match:
            raise PerMilleError(f"intestazione dell'anno inattesa: {labels[start]!r}")
        tax, payout, stars = int(match[1]), int(match[2]), match[3]
        if payout != tax + 4:
            raise PerMilleError(f"redditi {tax}: ripartiti nel {payout}, attesi quattro anni dopo")
        end = starts[k + 1] if k + 1 < len(starts) else len(labels)
        blocks.append({"taxYear": tax, "payoutYear": payout, "provisional": stars == "**", "start": start, "end": end})
    # Gaps are caught by build(), which compares the series with the contract.
    return blocks


# ── 8 per mille ───────────────────────────────────────────────────────────


def read_otto_contributors(text: str) -> list[dict[str, Any]]:
    rows = rows_of(text)
    index = next((i for i, row in enumerate(rows) if row and row[0] == "Totale contribuenti"), None)
    if index is None:
        raise PerMilleError("riepilogo contribuenti: riga 'Totale contribuenti' assente")
    blocks = year_blocks(rows[index - 2])
    named = {row[0]: row for row in rows[index : index + 4]}
    expected = ["Totale contribuenti", "Scelte espresse valide", "Scelte non espresse", "Anomalie"]
    if list(named) != expected:
        raise PerMilleError(f"riepilogo contribuenti: righe inattese {list(named)}")
    out = []
    for block in blocks:
        cell = lambda label: integer(named[label][block["start"]], f"{label} {block['taxYear']}")  # noqa: E731
        item = {
            "taxYear": block["taxYear"], "payoutYear": block["payoutYear"], "provisional": block["provisional"],
            "contributors": cell("Totale contribuenti"), "validChoices": cell("Scelte espresse valide"),
            "notExpressed": cell("Scelte non espresse"), "anomalies": cell("Anomalie"),
        }
        if None in item.values():
            raise PerMilleError(f"riepilogo contribuenti {block['taxYear']}: valore mancante")
        if item["validChoices"] + item["notExpressed"] + item["anomalies"] != item["contributors"]:
            raise PerMilleError(f"riepilogo contribuenti {block['taxYear']}: scelte valide, non espresse e anomalie non sommano ai contribuenti")
        out.append(item)
    return out


def group_of(name: str) -> str:
    if name == "Stato":
        return "stato"
    if name.startswith("Stato - ") or name.startswith("Recupero da tossicodipendenze"):
        return "stato-quota"
    if name.startswith("Chiesa Cattolica (CEI)"):
        return "cei"
    return "confessione"


def id_of(name: str) -> str:
    if name.startswith("Chiesa Cattolica (CEI)"):
        return "cei-" + name.rsplit(" ", 1)[-1].lower()
    if name.startswith("Recupero da tossicodipendenze"):
        return "stato-" + slug(name)
    return slug(name)


def read_otto_beneficiaries(text: str) -> list[dict[str, Any]]:
    rows = rows_of(text)
    index = next((i for i, row in enumerate(rows) if row and row[0] == "Beneficiari"), None)
    if index is None:
        raise PerMilleError("beneficiari: intestazione assente")
    labels, head, sub = rows[index + 1], rows[index + 2], rows[index + 3]
    blocks = year_blocks(labels)
    for block in blocks:
        cols = [head[i].strip() for i in range(block["start"], block["end"])]
        if cols[:3] != OTTO_HEAD:
            raise PerMilleError(f"beneficiari {block['taxYear']}: intestazione delle colonne inattesa {cols}")
        amounts = [c for c in cols[3:] if c]
        if not amounts:
            block["layout"] = "choices"
        elif cols[3:] == ["importo totale", "% importo totale"]:
            block["layout"] = "amount"
        elif cols[3] == "Importo" and [sub[i].strip() for i in range(block["start"] + 3, block["end"])] == OTTO_SPLIT:
            block["layout"] = "split"
        else:
            raise PerMilleError(f"beneficiari {block['taxYear']}: intestazione delle colonne inattesa {cols}")
        if block["provisional"] != (block["layout"] == "choices"):
            raise PerMilleError(f"beneficiari {block['taxYear']}: un anno provvisorio non ha importi, uno definitivo sì")

    body = []
    for row in rows[index + 4 :]:
        if not row or not row[0].strip():
            break
        body.append(row)
    if not body or body[-1][0] != "TOTALE":
        raise PerMilleError("beneficiari: riga TOTALE assente o non in fondo")

    years = []
    for block in blocks:
        s, layout, label = block["start"], block["layout"], block["taxYear"]
        items = []
        total = None
        for row in body:
            name = clean_name(row[0])
            choices = integer(row[s], f"{name} {label}")
            share = number(row[s + 2])
            expressed = non_expressed = amount = None
            if layout == "amount":
                amount = integer(row[s + 3], f"{name} {label}")
            elif layout == "split":
                expressed, non_expressed = integer(row[s + 3], f"{name} {label}"), integer(row[s + 4], f"{name} {label}")
                amount = integer(row[s + 5], f"{name} {label}")
            if name == "TOTALE":
                total = {"choices": choices, "amount": amount}
                continue
            if choices is None and amount is None:
                continue  # beneficiary not admitted in that year
            items.append({
                "id": id_of(name), "name": name, "group": group_of(name), "choices": choices, "publishedShare": share,
                "amount": amount, "expressedAmount": expressed, "nonExpressedAmount": non_expressed,
            })
        ids = [item["id"] for item in items]
        if len(ids) != len(set(ids)):
            raise PerMilleError(f"beneficiari {label}: beneficiari duplicati")
        years.append({"taxYear": block["taxYear"], "payoutYear": block["payoutYear"], "provisional": block["provisional"], "total": total, "rows": items})
    return years


def read_otto_notes(text: str) -> list[str]:
    return [line.strip() for line in text.lstrip("﻿").splitlines() if line.startswith("*")]


def check_otto(contributors: list[dict[str, Any]], years: list[dict[str, Any]], known: list[dict[str, Any]] | None = None) -> None:
    """`known` lists the declared differences between the two MEF tables: only those exact values pass."""
    by_year = {item["taxYear"]: item for item in contributors}
    declared = {item["taxYear"]: item for item in known or []}
    if sorted(by_year) != [year["taxYear"] for year in years]:
        raise PerMilleError("anni diversi fra riepilogo contribuenti e beneficiari")
    for year in years:
        label = f"8 per mille, redditi {year['taxYear']}"
        rows, total = year["rows"], year["total"]
        main = [r for r in rows if r["group"] != "stato-quota"]
        if sum(r["choices"] or 0 for r in main) != total["choices"]:
            raise PerMilleError(f"{label}: le scelte dei beneficiari non sommano al TOTALE")
        valid = by_year[year["taxYear"]]["validChoices"]
        gap = declared.get(year["taxYear"])
        if gap and (gap["beneficiariesChoices"], gap["contributorsValidChoices"]) != (total["choices"], valid):
            raise PerMilleError(f"{label}: la differenza dichiarata fra le due tabelle non corrisponde più ai file")
        if not gap and total["choices"] != valid:
            raise PerMilleError(f"{label}: il TOTALE delle scelte non coincide con le scelte valide del riepilogo contribuenti")
        quotas = [r for r in rows if r["group"] == "stato-quota"]
        state = next(r for r in rows if r["group"] == "stato")
        if quotas and sum(r["choices"] for r in quotas) != state["choices"]:
            raise PerMilleError(f"{label}: le quote dello Stato non sommano alle scelte per lo Stato")
        for row in rows:
            if row["choices"] is not None and row["publishedShare"] is not None and abs(row["choices"] / total["choices"] * 100 - row["publishedShare"]) > SHARE_TOLERANCE:
                raise PerMilleError(f"{label}: quota pubblicata di {row['name']} diversa da quella ricalcolata")
        if year["provisional"]:
            if total["amount"] is not None or any(r["amount"] is not None for r in rows):
                raise PerMilleError(f"{label}: anno provvisorio con importi")
            continue
        if abs(sum(r["amount"] or 0 for r in rows) - total["amount"]) > ROUNDING_EURO:
            raise PerMilleError(f"{label}: gli importi dei beneficiari non sommano al TOTALE")
        for row in rows:
            if row["expressedAmount"] is not None and abs(row["expressedAmount"] + row["nonExpressedAmount"] - row["amount"]) > 1:
                raise PerMilleError(f"{label}: per {row['name']} quote da scelte espresse e non espresse non sommano al totale")


# ── 2 per mille ───────────────────────────────────────────────────────────


def read_due(text: str, year: int) -> dict[str, Any]:
    rows = rows_of(text)
    title = next((row[0] for row in rows if row and row[0].startswith("Dichiarazioni ")), "")
    match = re.fullmatch(r"Dichiarazioni (\d{4}) - redditi (\d{4})", title.strip())
    if not match or int(match[1]) != year or int(match[2]) != year - 1:
        raise PerMilleError(f"2 per mille: attese dichiarazioni {year}, trovato {title!r}")
    index = next((i for i, row in enumerate(rows) if row and row[0] == "Partiti politici"), None)
    if index is None:
        raise PerMilleError(f"2 per mille {year}: intestazione assente")
    head = [c.strip() for c in rows[index] if c.strip()]
    if [re.sub(r"\s+", " ", c) for c in head[1:4]] != ["Scelte valide", "% scelte sul numero contribuenti", "% sul totale scelte"]:
        raise PerMilleError(f"2 per mille {year}: intestazione inattesa {head}")
    amount_head = re.sub(r"\s+", " ", head[4])
    if amount_head == "2‰ teorico":
        label = "teorico"
        if len(head) != 7 or not head[5].startswith("Totale 2‰") or not head[6].startswith("Somme erogate nel"):
            raise PerMilleError(f"2 per mille {year}: colonne dei pagamenti inattese {head}")
    elif amount_head in ("Totale 2‰ spettante", "Totale 2‰ erogato"):
        label = amount_head.rsplit(" ", 1)[-1]
        if len(head) != 5:
            raise PerMilleError(f"2 per mille {year}: colonne inattese {head}")
    else:
        raise PerMilleError(f"2 per mille {year}: colonna degli importi inattesa {head[4]!r}")

    parties, total, contributors, shares = [], None, None, {}
    for row in rows[index + 1 :]:
        if not row or not row[0].strip():
            continue
        name = row[0].strip()
        if name.startswith("Per memoria: Totale contribuenti"):
            contributors = integer(row[1], f"contribuenti {year}")
            continue
        if len(row) < 5 or name.startswith(("Il totale", "Importi", "(")):
            continue
        item: dict[str, Any] = {"name": name, "choices": integer(row[1], f"{name} {year}"), "amount": integer(row[4], f"{name} {year}")}
        printed = (number(row[2]), number(row[3]))
        if label == "teorico":
            item["paidSameYear"], item["paidFollowingYear"] = integer(row[5], name), integer(row[6], name)
        if name == "TOTALE":
            total = item
            continue
        shares[name] = printed
        parties.append(item)
    if total is None or contributors is None or not parties:
        raise PerMilleError(f"2 per mille {year}: TOTALE, contribuenti o partiti assenti")
    if len({p["name"] for p in parties}) != len(parties):
        raise PerMilleError(f"2 per mille {year}: partiti duplicati")
    note = next((line.strip()[3:].strip() for line in text.splitlines() if line.startswith("(1)")), None)
    out: dict[str, Any] = {
        "declarationYear": year, "incomeYear": year - 1, "amountLabel": label, "contributors": contributors,
        "contributorsNote": note, "total": {"choices": total["choices"], "amount": total["amount"]}, "parties": parties,
        # Shares as printed by the MEF, used only to cross-check the recomputed ones.
        "publishedShares": shares,
    }
    if label == "teorico":
        out["paid"] = {"sameYear": total["paidSameYear"], "followingYear": total["paidFollowingYear"]}
    return out


def check_due(year: dict[str, Any]) -> None:
    label = f"2 per mille {year['declarationYear']}"
    parties, total = year["parties"], year["total"]
    if sum(p["choices"] for p in parties) != total["choices"]:
        raise PerMilleError(f"{label}: le scelte dei partiti non sommano al TOTALE")
    if abs(sum(p["amount"] for p in parties) - total["amount"]) > ROUNDING_EURO:
        raise PerMilleError(f"{label}: gli importi dei partiti non sommano al TOTALE")
    if "paid" in year:
        for key, field in (("sameYear", "paidSameYear"), ("followingYear", "paidFollowingYear")):
            if abs(sum(p[field] for p in parties) - year["paid"][key]) > ROUNDING_EURO:
                raise PerMilleError(f"{label}: gli importi erogati non sommano al TOTALE")
        for party in parties:
            if abs(party["paidSameYear"] + party["paidFollowingYear"] - party["amount"]) > 1:
                raise PerMilleError(f"{label}: per {party['name']} gli importi erogati non sommano al teorico")
    for party in parties:
        of_contributors, of_choices = year["publishedShares"].get(party["name"], (None, None))
        if of_choices is None or abs(party["choices"] / total["choices"] * 100 - of_choices) > SHARE_TOLERANCE:
            raise PerMilleError(f"{label}: quota pubblicata di {party['name']} diversa da quella ricalcolata")
        if of_contributors is None or abs(party["choices"] / year["contributors"] * 100 - of_contributors) > SHARE_TOLERANCE:
            raise PerMilleError(f"{label}: quota sui contribuenti di {party['name']} diversa da quella ricalcolata")


# ── Build ─────────────────────────────────────────────────────────────────


def locked_text(spec: dict[str, Any], key: str) -> str:
    entry = spec["artefacts"][key]
    payload = read_locked(spec, key)
    if len(payload) != entry["bytes"]:
        raise PerMilleError(f"{entry['path']}: byte diversi dal source lock")
    return payload.decode("utf-8")


def build(spec: dict[str, Any]) -> dict[str, Any]:
    check_quotes(spec)
    otto_text = locked_text(spec, "ottoBeneficiari")
    contributors = read_otto_contributors(locked_text(spec, "ottoContribuenti"))
    years = read_otto_beneficiaries(otto_text)
    cfg = spec["otto"]
    check_otto(contributors, years, cfg.get("knownDiscrepancies"))
    if [y["taxYear"] for y in years] != list(range(cfg["firstTaxYear"], cfg["lastTaxYear"] + 1)):
        raise PerMilleError("8 per mille: serie diversa da quella attesa dal contratto")
    if [y["taxYear"] for y in years if y["provisional"]] != cfg["provisionalTaxYears"]:
        raise PerMilleError("8 per mille: anni provvisori diversi da quelli attesi")
    by_year = {item["taxYear"]: item for item in contributors}
    otto_years = []
    for year in years:
        summary = by_year[year["taxYear"]]
        otto_years.append({
            **{k: summary[k] for k in ("taxYear", "payoutYear", "provisional", "contributors", "validChoices", "notExpressed", "anomalies")},
            "amount": year["total"]["amount"],
            "rows": [{k: v for k, v in row.items() if k != "publishedShare"} for row in year["rows"]],
        })

    due_years = []
    for value in range(spec["due"]["firstYear"], spec["due"]["lastYear"] + 1):
        item = read_due(locked_text(spec, f"due{value}"), value)
        check_due(item)
        del item["publishedShares"]
        item["parties"].sort(key=lambda p: (-p["amount"], p["name"]))
        due_years.append(item)

    return {
        "schemaVersion": 1,
        "datasetId": "otto-e-due-per-mille",
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "license": {k: spec["license"][k] for k in ("id", "url", "attribution")},
        "otto": {"years": otto_years, "notes": read_otto_notes(otto_text), "discrepancies": cfg.get("knownDiscrepancies", [])},
        "due": {"years": due_years},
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
    except (PerMilleError, PatrimonialeError, FileNotFoundError) as error:
        print(f"per-mille: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print("per-mille: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
            return 1
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {"schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha, "sourceSha256": sha256(payload), "sourceBytes": len(payload), "version": spec["version"]}
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"per-mille: payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
