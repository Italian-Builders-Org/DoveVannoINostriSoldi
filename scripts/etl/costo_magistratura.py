#!/usr/bin/env python3
"""Study on the cost of the judiciary: staff, pay and State spending (issue #901).

Staff, average pay and labour cost come from the RGS Conto annuale open data
and from the RGS Annuario statistico; posts by law and magistrates in service
from the Corte dei conti, the Ministry of Justice and the laws in force; the
pay adjustment and the budget from the 2027 budget bill and its dossiers.

Every file is pinned by SHA-256 (scripts/etl/specs/magistratura.source.json)
and every quoted figure is searched in the text of its document: a source that
changes stops the build. Figures computed here (sums by type, cost per head)
are reconciled with the published totals before anything is written.
"""

from __future__ import annotations

import argparse
import io
import json
import re
import sys
import zipfile
from pathlib import Path
from typing import Any

from patrimoniale import PatrimonialeError, compact, read_locked, require_phrases, sha256, source_text

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "src/data/generated"
DEFAULT_SPEC = ROOT / "scripts/etl/specs/magistratura.source.json"
DEFAULT_OUTPUT = GEN / "costo-magistratura.json"
DEFAULT_RECEIPT = GEN / "costo-magistratura.receipt.json"
YEARS = range(2019, 2025)
LATEST = 2024


class MagistraturaError(Exception):
    """A source does not match its lock, or the figures do not reconcile."""


def number(text: str) -> float:
    return float(text.replace(",", ".") or 0)


def parse_csv(text: str) -> list[dict[str, str]]:
    lines = [line for line in text.lstrip("﻿").splitlines() if line.strip()]
    header = lines[0].split(";")
    return [dict(zip(header, line.split(";"))) for line in lines[1:]]


def average_pay(rows: list[dict[str, str]], codes: list[str]) -> dict[str, dict[str, float]]:
    """Average gross pay per head by type: the Conto annuale publishes six components, the total is their sum."""
    out: dict[str, dict[str, float]] = {}
    for row in rows:
        code = row["CONTRATTO"]
        if code not in codes:
            continue
        if code in out:
            raise MagistraturaError(f"retribuzione media: più righe per {code}")
        base = number(row["STIPENDIO"]) + number(row["RIA"]) + number(row["TREDICESIMA"])
        accessory = number(row["STRAORDINARIO"]) + number(row["INDENNITA_FISSE"]) + number(row["ALTRE_ACCESSORIE"])
        out[code] = {"base": round(base, 2), "accessory": round(accessory, 2), "total": round(base + accessory, 2)}
    return out


def staff(rows: list[dict[str, str]], codes: list[str]) -> dict[str, dict[str, int]]:
    out = {code: {"men": 0, "women": 0, "total": 0} for code in codes}
    for row in rows:
        if row["CONTRATTO"] not in out:
            continue
        men = sum(number(v) for k, v in row.items() if k.endswith("_UOMINI"))
        women = sum(number(v) for k, v in row.items() if k.endswith("_DONNE"))
        out[row["CONTRATTO"]]["men"] += round(men)
        out[row["CONTRATTO"]]["women"] += round(women)
    for item in out.values():
        item["total"] = item["men"] + item["women"]
    return {code: item for code, item in out.items() if item["total"]}


def labour_cost(rows: list[dict[str, str]], codes: list[str]) -> dict[str, float]:
    """Labour cost by type, millions of euro: all the spending items of the Conto annuale."""
    out = {code: 0.0 for code in codes}
    for row in rows:
        if row["CONTRATTO"] in out:
            out[row["CONTRATTO"]] += number(row["TOTALE_SPESA"])
    return {code: value / 1e6 for code, value in out.items() if value}


def reconcile(label: str, published: float, computed: float, tolerance: float) -> None:
    if abs(published - computed) > tolerance:
        raise MagistraturaError(f"{label}: il valore ricalcolato ({computed}) non coincide con quello pubblicato ({published})")


def annuario_blocks(rows: list[list[Any]], fields: list[str]) -> list[dict[str, Any]]:
    """Row MAGISTRATURA of an Annuario table: one block of three years per field."""
    found = [row for row in rows if len(row) > 1 and isinstance(row[1], str) and row[1].strip().upper() == "MAGISTRATURA"]
    if len(found) != 1:
        raise MagistraturaError(f"Annuario: {len(found)} righe MAGISTRATURA invece di una")
    header = next(row for row in rows if sum(isinstance(c, (int, float)) and 2000 < c < 2100 for c in row) >= 3)
    years = [int(c) for c in header if isinstance(c, (int, float)) and 2000 < c < 2100][:3]
    values = [c for c in found[0][2:] if isinstance(c, (int, float))]
    if len(values) < 3 * len(fields):
        raise MagistraturaError("Annuario: riga MAGISTRATURA più corta del previsto")
    return [{"year": year, **{field: values[b * 3 + i] for b, field in enumerate(fields)}} for i, year in enumerate(years)]


def check_pay_rows(rows: list[dict[str, Any]]) -> None:
    for row in rows:
        if abs(row["base"] + row["accessory"] - row["total"]) > 1.5:
            raise MagistraturaError(f"retribuzione {row['year']}: voci stipendiali e accessorie non sommano al totale")


def closest(series: list[dict[str, Any]], claim: float) -> dict[str, Any]:
    return min(series, key=lambda row: abs(row["total"] - claim))


# ── Source readers ────────────────────────────────────────────────────────


def conto_member(spec: dict[str, Any], year: int, name: str) -> list[dict[str, str]]:
    archive = zipfile.ZipFile(io.BytesIO(read_locked(spec, f"conto{year}")))
    members = [m for m in archive.namelist() if m.upper().endswith(f"/{name}_{year}.CSV")]
    if len(members) != 1:
        raise MagistraturaError(f"Conto annuale {year}: file {name} assente o duplicato")
    return parse_csv(archive.read(members[0]).decode("utf-8-sig"))


def annuario_sheet(spec: dict[str, Any], key: str, sheet: str) -> list[list[Any]]:
    import openpyxl

    archive = zipfile.ZipFile(io.BytesIO(read_locked(spec, key)))
    members = [m for m in archive.namelist() if "Cap.5" in m and m.endswith(".xlsx")]
    if len(members) != 1:
        raise MagistraturaError(f"{key}: capitolo 5 assente")
    workbook = openpyxl.load_workbook(io.BytesIO(archive.read(members[0])), read_only=True, data_only=True)
    return [list(row) for row in workbook[sheet].iter_rows(values_only=True)]


def check_facts(spec: dict[str, Any]) -> dict[str, float]:
    texts: dict[str, str] = {}
    values: dict[str, float] = {}
    for fact in spec["facts"]:
        if compact(fact["valueText"]) not in compact(fact["phrase"]):
            raise MagistraturaError(f"{fact['id']}: il valore non è nella frase citata")
        key = fact["artefact"]
        if key not in texts:
            texts[key] = source_text(spec, key)
        require_phrases(texts[key], [fact["phrase"]], f"{key} ({fact['id']})")
        values[fact["id"]] = fact["value"]
    return values


def build(spec: dict[str, Any]) -> dict[str, Any]:
    facts = check_facts(spec)
    codes = [code for code, _ in spec["types"]]
    labels = dict(spec["types"])

    comparto_staff, comparto_pay, comparto_cost = [], [], []
    for key in ("annuario2020", "annuario2023", "annuario2026"):
        comparto_staff += [{"year": r["year"], "total": int(r["total"])} for r in annuario_blocks(annuario_sheet(spec, key, "tavola 5.2"), ["total"])]
        comparto_pay += [{k: (v if k == "year" else round(v, 2)) for k, v in r.items()} for r in annuario_blocks(annuario_sheet(spec, key, "tavola 5.4"), ["base", "accessory", "total"])]
        rows = annuario_sheet(spec, key, "tavola 5.3")
        left = annuario_blocks(rows, ["gross", "social", "other"])
        # The second half of the table repeats the label: employed labour, external staff, total.
        right_row = next(row for row in rows if len(row) > 1 and isinstance(row[1], str) and row[1].strip().upper() == "MAGISTRATURA")
        tail = [c for c in right_row[2:] if isinstance(c, (int, float))][9:18]
        for i, item in enumerate(left):
            comparto_cost.append({"year": item["year"], "gross": round(item["gross"], 1), "social": round(item["social"], 1), "other": round(item["other"], 1), "total": round(tail[6 + i], 1)})
    check_pay_rows(comparto_pay)
    for row in comparto_cost:
        if abs(row["gross"] + row["social"] + row["other"] - row["total"]) > 8:
            raise MagistraturaError(f"costo {row['year']}: le voci non sommano al totale")
    if [r["year"] for r in comparto_staff] != list(range(2016, 2025)):
        raise MagistraturaError("serie del comparto incompleta")

    by_year = {year: average_pay(conto_member(spec, year, "RETRIBUZIONE_MEDIA"), codes) for year in YEARS}
    staff_by_year = {year: staff(conto_member(spec, year, "OCCUPAZIONE"), codes) for year in YEARS}
    cost_latest = labour_cost(conto_member(spec, LATEST, "COSTO_LAVORO"), codes)
    for year in YEARS:
        published = next(r["total"] for r in comparto_staff if r["year"] == year)
        reconcile(f"personale {year}", published, sum(item["total"] for item in staff_by_year[year].values()), 0)
    reconcile("costo del lavoro", next(r["total"] for r in comparto_cost if r["year"] == LATEST), round(sum(cost_latest.values()), 1), 0.2)

    types = []
    for code in codes:
        if code not in staff_by_year[LATEST]:
            raise MagistraturaError(f"{code}: nessun dipendente nel {LATEST}")
        head = staff_by_year[LATEST][code]
        types.append({
            "code": code,
            "label": labels[code],
            "staff": head,
            "pay": by_year[LATEST][code],
            "costMn": round(cost_latest[code], 1),
            "costPerHeadEuro": round(cost_latest[code] * 1e6 / head["total"] / 100) * 100,
            "series": [
                {"year": year, "staff": staff_by_year[year][code]["total"], "total": by_year[year][code]["total"]}
                for year in YEARS if code in by_year[year] and code in staff_by_year[year]
            ],
        })

    ordinary = next(t for t in types if t["code"] == "MGOR")
    ordinary_2023 = next(r for r in ordinary["series"] if r["year"] == 2023)
    claims = {
        "ordinaryClaim": 146000,
        "ordinaryOfficial": {"year": 2023, "total": ordinary_2023["total"]},
        "ordinaryLatest": {"year": LATEST, "total": ordinary["pay"]["total"]},
        "compartoClaim": 138000,
        "compartoClosest": closest(comparto_pay, 138000),
        "compartoLatest": comparto_pay[-1],
        "staffClaim": 10200,
        "fundClaimMn": 979,
    }

    administrative = sum(facts[k] for k in ("amministrativiPresidente", "amministrativiAggiunto", "amministrativiSezione", "amministrativiPresidentiTar", "amministrativiConsiglieri", "amministrativiTar"))
    posts = [
        {"id": "ordinaria", "label": "Ordinaria", "posts": facts["ordinariOrganicoRendiconto"], "inService": facts["ordinariServizio2025"], "reference": "2025", "note": f"Di cui {int(facts['ordinariTirocinio'])} in tirocinio. Organico in vigore dal 1° luglio 2026; la legge ne prevede {int(facts['ordinariOrganicoLegge']):,} dal 1° luglio 2027.".replace(",", "."), "source": "rendiconto"},
        {"id": "contabile", "label": "Contabile (Corte dei conti)", "posts": facts["contabiliOrganico"], "inService": facts["contabiliServizio"], "reference": "31 dicembre 2025", "note": "Compresi i magistrati di nomina governativa.", "source": "corteconti"},
        {"id": "amministrativa", "label": "Amministrativa (Consiglio di Stato e TAR)", "posts": administrative, "inService": None, "reference": "Tabella aggiornata al 18 novembre 2026", "note": "Somma delle voci della tabella A della legge 186/1982; esclusi i posti per Sicilia, Trento e Bolzano. I presenti non sono pubblicati in una fonte che abbiamo potuto scaricare.", "source": "ga"},
        {"id": "militare", "label": "Militare", "posts": facts["militariOrganico"], "inService": None, "reference": "Norma vigente", "note": "Presenti non trovati in una fonte ufficiale scaricabile.", "source": "militare"},
        {"id": "tributaria", "label": "Tributaria", "posts": facts["tributariPrimo"] + facts["tributariSecondo"], "inService": None, "reference": "Norma vigente dal 26 agosto 2026", "note": "Nuova magistratura professionale, in corso di reclutamento.", "source": "tributaria"},
    ]
    for row in posts:
        if row["inService"] is not None and row["inService"] > row["posts"]:
            raise MagistraturaError(f"{row['id']}: più presenti che posti in organico")

    return {
        "schemaVersion": 1,
        "datasetId": "costo-magistratura",
        "version": spec["version"],
        "observedAt": spec["observedAt"],
        "latestYear": LATEST,
        "comparto": {"staff": comparto_staff, "pay": comparto_pay, "cost": comparto_cost},
        "types": types,
        "posts": posts,
        "ordinary": {
            "inService2024": facts["ordinariServizio2024"], "inService2025": facts["ordinariServizio2025"], "trainees": facts["ordinariTirocinio"],
            "vacancies": facts["ordinariVacanti"], "expected2028": facts["ordinariPrevisti2028"], "postsByLaw": facts["ordinariOrganicoLegge"],
            "honoraryPosts": facts["onorariDotazione"], "honoraryInService": facts["onorariServizio"],
        },
        "claims": claims,
        "adjustment": {"dpcm2021Pct": facts["dpcm2021Aumento"], "dpcm2024Pct": facts["dpcm2024Aumento"], "advancePct": facts["dpcmAcconti"], "tarDays": facts["sentenzaTarTermine"]},
        "fund": {"dpbPctGdp": facts["fondoSentenzeDpb"], "litigationFundMn": facts["fondoContenziosi"]},
        "budget": {
            "year": 2027,
            "magistratesProgramme": facts["bilancioMagistrati2027"],
            "chapter1400": facts["capitolo1400"],
            "chapter1400Salaries": facts["capitolo1400Stipendi"],
            "corteContiTransfer": facts["trasferimentoCorteConti"],
            "consiglioStatoTransfer": facts["trasferimentoCds"],
            "justiceMissionMn": facts["missioneGiustizia"],
        },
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
    except (MagistraturaError, PatrimonialeError, FileNotFoundError) as error:
        print(f"costo-magistratura: {error}", file=sys.stderr)
        return 1
    payload = serialize(data)
    if args.write:
        if not args.code_sha or not re.fullmatch(r"[0-9a-f]{40}", args.code_sha):
            print("costo-magistratura: --write richiede --code-sha di 40 caratteri", file=sys.stderr)
            return 1
        DEFAULT_OUTPUT.write_bytes(payload)
        receipt = {"schemaVersion": 1, "documentPath": DEFAULT_OUTPUT.relative_to(ROOT).as_posix(), "codeSha": args.code_sha, "sourceSha256": sha256(payload), "sourceBytes": len(payload), "version": spec["version"]}
        DEFAULT_RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"costo-magistratura: payload {len(payload)} byte, sha256 {sha256(payload)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
