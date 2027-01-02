#!/usr/bin/env python3
"""Sankey data for the 2025 State budget: taxes allocated to missions (issue #1119).

Revenue is Titolo I of the 2025 Rendiconto, by tipologia (OpenBDAP CSV,
`Totale CP` = accertato); spending is the 34 missions of the 2025 Rendiconto,
from table 11 of the RGS Relazione illustrativa (impegni, or pagamenti with
`--spending-measure`). The State budget is unitary: every tax is allocated to
all missions in proportion to each mission's spending, as an illustrative
breakdown and never as a legal earmarking. Every tax row and both sides of the
network balance to the cent.

  --fetch                     download the locked inputs and build the network
  --input-dir DIR             build from the locked inputs already in DIR
  --snapshot FILE             build offline from the verified bilancio-stato.json
  --output FILE               write the network JSON (never inside the repo by default)
  --check FILE                validate an existing network JSON offline
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import sys
import urllib.request
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any

import bilancio_stato as bil

ROOT = Path(__file__).resolve().parents[2]
SPEC_PATH = ROOT / "scripts/etl/specs/bilancio-stato.source.json"
YEAR = 2025
MILLION_CENTS = Decimal(100_000_000)
# Published tables are rounded to 0.1 M€; 34 mission rows can accumulate up to 1.7 M€.
ROUNDING_TOLERANCE_CENTS = 200_000_000  # 2 M€
SHORT_TAX_LABELS = {
    "11": "IRPEF",
    "12": "IRES",
    "13": "Imposte sostitutive sui redditi",
    "14": "Altre imposte su patrimonio e reddito",
    "15": "Condoni patrimonio e reddito",
    "21": "IVA",
    "22": "Registro e bollo",
    "23": "Altre imposte sugli affari",
    "24": "Condoni sugli affari",
    "31": "Accise su energia e gas",
    "32": "Altre imposte su produzione e consumi",
    "41": "Monopolio",
    "51": "Giochi",
}
def method(revenue_measure: str, spending_measure: str) -> dict[str, str]:
    revenue_label = "accertate (Totale CP)" if revenue_measure == "accertato" else "incassate (Versato CS)"
    spending_label = "impegni di competenza" if spending_measure == "impegni" else "pagamenti (competenza più residui)"
    return {
        "revenue": f"Titolo I del Rendiconto 2025, entrate {revenue_label} per tipologia (OpenBDAP)",
        "spending": f"34 missioni del Rendiconto 2025, {spending_label} dalla tavola 11 della Relazione illustrativa RGS",
        "allocation": (
            "Ogni tipologia di imposta è ripartita su tutte le missioni in proporzione "
            f"al peso di ciascuna missione sul totale {'degli impegni' if spending_measure == 'impegni' else 'dei pagamenti'}."
        ),
        "principioUnita": (
            "Per il principio di unità del bilancio dello Stato le imposte confluiscono nella "
            "fiscalità generale. Questa ripartizione è illustrativa e proporzionale, non indica "
            "una destinazione reale né un vincolo di spesa."
        ),
        "rounding": (
            "Valori in centesimi di euro interi; il residuo di arrotondamento di ogni imposta "
            "va alle missioni con resto maggiore, così ogni imposta e il totale quadrano."
        ),
    }


class SankeyError(Exception):
    """The source or the network does not satisfy the contract."""


def sha256(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def load_spec() -> dict[str, Any]:
    return json.loads(SPEC_PATH.read_text(encoding="utf-8"))


def cents_from_millions(value: Decimal | float | str) -> int:
    amount = Decimal(str(value)) * MILLION_CENTS
    if amount != amount.to_integral_value():
        raise SankeyError(f"importo non convertibile in centesimi: {value!r}")
    return int(amount)


def cents_from_euro(value: Decimal) -> int:
    amount = value * 100
    if amount != amount.to_integral_value():
        raise SankeyError(f"importo non convertibile in centesimi: {value!r}")
    return int(amount)


def fetch_locked(artefact: dict[str, Any], destination: Path) -> bytes:
    expected = artefact["bytes"], artefact["sha256"]
    if destination.exists():
        payload = destination.read_bytes()
        if len(payload) == expected[0] and sha256(payload) == expected[1]:
            return payload
    request = urllib.request.Request(
        artefact["url"],
        headers={"User-Agent": "DoveVannoINostriSoldi/0.2 source-verifier"},
    )
    with urllib.request.urlopen(request, timeout=90) as response:
        if response.status != 200:
            raise SankeyError(f"HTTP inatteso {response.status} per {artefact['url']}")
        payload = response.read()
    if len(payload) != expected[0] or sha256(payload) != expected[1]:
        raise SankeyError(
            f"{artefact['url']}: byte o SHA-256 diversi dal lock "
            f"(atteso {expected[0]} byte, {expected[1]}; ricevuti {len(payload)} byte, {sha256(payload)})"
        )
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(payload)
    return payload


def locked(input_dir: Path, name: str, artefact: dict[str, Any]) -> bytes:
    filename = Path(artefact["path"]).name
    payload = (input_dir / filename).read_bytes()
    if len(payload) != artefact["bytes"] or sha256(payload) != artefact["sha256"]:
        raise SankeyError(f"{input_dir / filename}: byte o SHA-256 diversi dal source lock")
    return payload


def parse_openbdap_revenue(
    payload: bytes, spec: dict[str, Any], revenue_measure: str = "accertato"
) -> tuple[list[dict[str, Any]], int]:
    artefact = spec["artefacts"]["entrate-2025"]
    parsed = bil.revenue_year(payload, YEAR, artefact["trailingSeparator"])
    items = []
    for (code, label), (accertato, incassato) in parsed["types"].items():
        items.append({
            "code": code.strip(),
            "label": label.strip(),
            "accertatoCents": cents_from_euro(accertato),
            "incassatoCents": cents_from_euro(incassato),
        })
    return items, cents_from_euro(parsed[revenue_measure])


def parse_rgs_missions(payload: bytes, spec: dict[str, Any]) -> tuple[list[dict[str, Any]], int, int]:
    try:
        from pypdf import PdfReader
    except ImportError as error:  # pragma: no cover - dependency belongs to the ETL venv
        raise SankeyError("pypdf non installato") from error
    page = spec["artefacts"]["relazione2025"]["pages"][2]  # page 41
    reader = PdfReader(io.BytesIO(payload))
    text = reader.pages[page - 1].extract_text() or ""
    rows, totals = bil.parse_tav11(text, spec["spesa"]["missions2025"])
    missions = [
        {
            "code": f"{index:03d}",
            "label": row["name"],
            "impegniCents": cents_from_millions(row["impegni"]),
            "pagamentiCents": cents_from_millions(row["pagamenti"]),
        }
        for index, row in enumerate(rows, start=1)
    ]
    official_impegni = int(
        (Decimal(spec["spesa"]["anchor2025"]["impegni"].replace(".", "").replace(",", ".")) * 100).to_integral_value()
    )
    official_pagamenti = int(
        (
            (
                Decimal(spec["spesa"]["anchor2025"]["pagamentiCompetenza"].replace(".", "").replace(",", "."))
                + Decimal(spec["spesa"]["anchor2025"]["pagamentiResidui"].replace(".", "").replace(",", "."))
            )
            * 100
        ).to_integral_value()
    )
    anchor_millions = Decimal(official_impegni) / MILLION_CENTS
    if abs(Decimal(str(totals["impegni"])) - anchor_millions) > Decimal("0.1"):
        raise SankeyError("totale RGS incoerente con l'ancora della specifica")
    return missions, official_impegni, official_pagamenti


def snapshot_inputs(
    path: Path, spec: dict[str, Any], revenue_measure: str = "accertato"
) -> tuple[list[dict[str, Any]], int, list[dict[str, Any]], int, int, str]:
    payload = path.read_bytes()
    if len(payload) != spec["output"]["bytes"] or sha256(payload) != spec["output"]["sha256"]:
        raise SankeyError("snapshot bilancio-stato diverso dal lock della specifica")
    data = json.loads(payload)
    bil.validate(data)
    composition = next(item for item in data["entrate"]["composition"] if item["year"] == YEAR)
    taxes = [
        {
            "code": item["code"],
            "label": item["label"],
            "accertatoCents": cents_from_millions(item["accertato"]),
            "incassatoCents": cents_from_millions(item["incassato"]),
        }
        for item in composition["items"]
    ]
    revenue_total = next(item for item in data["entrate"]["totals"] if item["year"] == YEAR)[revenue_measure]
    missions = [
        {
            "code": mission["code"],
            "label": mission["y2025"]["label"],
            "impegniCents": cents_from_millions(mission["y2025"]["impegni"]),
            "pagamentiCents": cents_from_millions(mission["y2025"]["pagamenti"]),
        }
        for mission in data["spesa"]["missions"]
    ]
    spending_total = next(item for item in data["spesa"]["totals"] if item["year"] == YEAR)
    return (
        taxes,
        cents_from_millions(revenue_total),
        missions,
        cents_from_millions(spending_total["impegni"]),
        cents_from_millions(spending_total["pagamenti"]),
        sha256(payload),
    )


def allocate(taxes: list[dict[str, Any]], revenue_key: str, missions: list[dict[str, Any]], spending_key: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """Allocate each tax across missions, using largest remainders so rows and sides balance."""
    tax_items = sorted(
        (
            {"code": item["code"], "label": item["label"], "value": item[revenue_key]}
            for item in taxes
        ),
        key=lambda item: (-item["value"], int(item["code"])),
    )
    mission_items = [
        {"code": item["code"], "label": item["label"], "spending": item[spending_key]}
        for item in missions
    ]
    if any(item["value"] <= 0 for item in tax_items):
        raise SankeyError("entrata non positiva")
    if any(item["spending"] <= 0 for item in mission_items):
        raise SankeyError("spesa per missione non positiva")
    total_weight = sum(item["spending"] for item in mission_items)
    if total_weight <= 0:
        raise SankeyError("spesa totale non positiva")
    links: list[dict[str, Any]] = []
    allocated = {item["code"]: 0 for item in mission_items}
    for tax in tax_items:
        numerator = [tax["value"] * item["spending"] for item in mission_items]
        floors = [n // total_weight for n in numerator]
        remaining = tax["value"] - sum(floors)
        order = sorted(
            range(len(mission_items)),
            key=lambda index: (-(numerator[index] % total_weight), mission_items[index]["code"]),
        )
        if remaining < 0 or remaining > len(mission_items):
            raise SankeyError("residuo di ripartizione inatteso")
        for index in order[:remaining]:
            floors[index] += 1
        for item, value in zip(mission_items, floors):
            allocated[item["code"]] += value
            if value:
                links.append({"source": f"tax:{tax['code']}", "target": f"mission:{item['code']}", "value": value})
    nodes = [
        {
            "id": f"tax:{tax['code']}",
            "group": "tax",
            "code": tax["code"],
            "label": tax["label"],
            "shortLabel": SHORT_TAX_LABELS.get(tax["code"], tax["label"]),
            "value": tax["value"],
        }
        for tax in tax_items
    ] + [
        {
            "id": f"mission:{mission['code']}",
            "group": "mission",
            "code": mission["code"],
            "label": mission["label"],
            "spending": mission["spending"],
            "value": allocated[mission["code"]],
        }
        for mission in mission_items
    ]
    return nodes, links, [{"code": m["code"], "value": allocated[m["code"]]} for m in mission_items]


def build_network(
    taxes: list[dict[str, Any]],
    official_revenue: int,
    missions: list[dict[str, Any]],
    official_spending: int,
    mode: str,
    observed_at: str,
    snapshot_sha: str | None = None,
    revenue_measure: str = "accertato",
    spending_measure: str = "impegni",
) -> dict[str, Any]:
    revenue_key = f"{revenue_measure}Cents"
    spending_key = f"{spending_measure}Cents"
    if not taxes or not missions:
        raise SankeyError("entrate o missioni mancanti")
    nodes, links, allocated = allocate(taxes, revenue_key, missions, spending_key)
    tax_nodes = [node for node in nodes if node["group"] == "tax"]
    mission_nodes = [node for node in nodes if node["group"] == "mission"]
    tax_total = sum(node["value"] for node in tax_nodes)
    mission_total = sum(node["spending"] for node in mission_nodes)
    allocated_total = sum(item["value"] for item in allocated)
    if allocated_total != tax_total:
        raise SankeyError("i due lati non quadrano")
    if abs(tax_total - official_revenue) > ROUNDING_TOLERANCE_CENTS:
        raise SankeyError("imposte diverse dal totale ufficiale")
    if abs(mission_total - official_spending) > ROUNDING_TOLERANCE_CENTS:
        raise SankeyError("missioni diverse dal totale ufficiale")
    spec = load_spec()
    sources = []
    for source in bil.SOURCES:
        if source["id"] not in ("openbdap-entrate", "rgs-relazione-2025"):
            continue
        entry = dict(source)
        if source["id"] == "openbdap-entrate":
            artefact = spec["artefacts"]["entrate-2025"]
            entry.update({"url": artefact["url"], "landingUrl": artefact["landingUrl"],
                          "bytes": artefact["bytes"], "sha256": artefact["sha256"]})
        elif source["id"] == "rgs-relazione-2025":
            artefact = spec["artefacts"]["relazione2025"]
            entry.update({"url": artefact["url"], "bytes": artefact["bytes"], "sha256": artefact["sha256"]})
        sources.append(entry)
    dataset = {
        "schemaVersion": 1,
        "datasetId": f"sankey-stato-{YEAR}",
        "year": YEAR,
        "unit": "EUR_CENTS",
        "observedAt": observed_at,
        "modes": {
            "revenueMeasure": revenue_measure,
            "spendingMeasure": spending_measure,
            "input": mode,
        },
        "method": method(revenue_measure, spending_measure),
        "sources": sources,
        "totals": {
            "taxRevenue": tax_total,
            "taxRevenueOfficial": official_revenue,
            "missionSpending": mission_total,
            "missionSpendingOfficial": official_spending,
            "allocated": allocated_total,
            "roundingTolerance": ROUNDING_TOLERANCE_CENTS,
            "taxNodes": len(tax_nodes),
            "missionNodes": len(mission_nodes),
            "links": len(links),
        },
        "nodes": tax_nodes + mission_nodes,
        "links": links,
    }
    if snapshot_sha:
        dataset["modes"]["verifiedSnapshotSha256"] = snapshot_sha
    validate(dataset)
    return dataset


def validate(dataset: dict[str, Any]) -> None:
    if dataset.get("schemaVersion") != 1 or dataset.get("year") != YEAR or dataset.get("unit") != "EUR_CENTS":
        raise SankeyError("intestazione del dataset non valida")
    observed = dataset.get("observedAt")
    if not isinstance(observed, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", observed):
        raise SankeyError("data di osservazione non valida")
    modes = dataset.get("modes") or {}
    if modes.get("revenueMeasure") not in ("accertato", "incassato") or modes.get("spendingMeasure") not in ("impegni", "pagamenti"):
        raise SankeyError("misure del dataset non valide")
    nodes = dataset.get("nodes") or []
    links = dataset.get("links") or []
    if any(node.get("group") not in ("tax", "mission") for node in nodes):
        raise SankeyError("gruppo di nodo inatteso")
    if any(not isinstance(node.get("value"), int) or node["value"] <= 0 for node in nodes):
        raise SankeyError("valore di nodo non valido")
    missions_raw = [node for node in nodes if node.get("group") == "mission"]
    if any(not isinstance(node.get("spending"), int) or node["spending"] <= 0 for node in missions_raw):
        raise SankeyError("spesa di missione non valida")
    if any(not isinstance(link.get("value"), int) or link["value"] <= 0 for link in links):
        raise SankeyError("valore di collegamento non valido")
    by_id = {node["id"]: node for node in nodes}
    if len(by_id) != len(nodes):
        raise SankeyError("id di nodo duplicato")
    taxes = [node for node in nodes if node.get("group") == "tax"]
    missions = missions_raw
    if len(taxes) != 13 or len(missions) != 34 or len(taxes) + len(missions) != len(nodes):
        raise SankeyError("servono 13 tipologie e 34 missioni")
    if {node["code"] for node in taxes} != set(SHORT_TAX_LABELS):
        raise SankeyError("codici tipologia non validi")
    if [node["code"] for node in missions] != [f"{i:03d}" for i in range(1, 35)]:
        raise SankeyError("codici missione non validi")
    incoming = {node["id"]: 0 for node in missions}
    outgoing = {node["id"]: 0 for node in taxes}
    seen_links: set[tuple[str, str]] = set()
    for link in links:
        source, target = link["source"], link["target"]
        if (source, target) in seen_links:
            raise SankeyError("collegamento duplicato")
        seen_links.add((source, target))
        if source not in by_id or target not in by_id or by_id[source]["group"] != "tax" or by_id[target]["group"] != "mission":
            raise SankeyError("collegamento fuori dal reticolo")
        outgoing[source] += link["value"]
        incoming[target] += link["value"]
    tax_total = sum(node["value"] for node in taxes)
    mission_total = sum(node["spending"] for node in missions)
    allocated_total = sum(link["value"] for link in links)
    if any(outgoing[node["id"]] != node["value"] for node in taxes):
        raise SankeyError("una imposta non è distribuita per intero")
    if any(incoming[node["id"]] != node["value"] for node in missions):
        raise SankeyError("una missione non riceve la sua quota")
    if tax_total != allocated_total or sum(incoming.values()) != allocated_total:
        raise SankeyError("i due lati non quadrano")
    totals = dataset.get("totals") or {}
    if totals.get("roundingTolerance") != ROUNDING_TOLERANCE_CENTS:
        raise SankeyError("tolleranza di arrotondamento non valida")
    if (
        totals.get("taxRevenue") != tax_total
        or totals.get("missionSpending") != mission_total
        or totals.get("allocated") != allocated_total
        or totals.get("taxNodes") != len(taxes)
        or totals.get("missionNodes") != len(missions)
        or totals.get("links") != len(links)
    ):
        raise SankeyError("totali del dataset incoerenti con il reticolo")
    if not isinstance(totals.get("taxRevenueOfficial"), int) or abs(tax_total - totals["taxRevenueOfficial"]) > ROUNDING_TOLERANCE_CENTS:
        raise SankeyError("totale imposte diverso dalla fonte")
    if not isinstance(totals.get("missionSpendingOfficial"), int) or abs(mission_total - totals["missionSpendingOfficial"]) > ROUNDING_TOLERANCE_CENTS:
        raise SankeyError("totale missioni diverso dalla fonte")
    spec = load_spec()
    expected_sources = {
        "openbdap-entrate": spec["artefacts"]["entrate-2025"],
        "rgs-relazione-2025": spec["artefacts"]["relazione2025"],
    }
    sources = dataset.get("sources") or []
    if {source.get("id") for source in sources} != set(expected_sources):
        raise SankeyError("fonti del dataset mancanti o inattese")
    for source in sources:
        artefact = expected_sources[source["id"]]
        if (
            source.get("url") != artefact["url"]
            or source.get("bytes") != artefact["bytes"]
            or source.get("sha256") != artefact["sha256"]
            or not source.get("license")
        ):
            raise SankeyError(f"fonte {source['id']} diversa dal lock")
    method_data = dataset.get("method") or {}
    for key in ("revenue", "spending", "allocation", "principioUnita", "rounding"):
        if not isinstance(method_data.get(key), str) or not method_data[key]:
            raise SankeyError(f"metodo mancante: {key}")


def serialize(dataset: dict[str, Any]) -> bytes:
    return (json.dumps(dataset, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n").encode("utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--fetch", action="store_true", help="scarica gli input bloccati e costruisce il reticolo")
    parser.add_argument("--input-dir", type=Path, help="usa gli input bloccati già scaricati in questa cartella")
    parser.add_argument("--snapshot", type=Path, help="usa lo snapshot verificato bilancio-stato.json")
    parser.add_argument("--output", type=Path, help="file JSON da scrivere (fuori dal repo)")
    parser.add_argument("--observed-at", default=date.today().isoformat())
    parser.add_argument("--revenue-measure", choices=("accertato", "incassato"), default="accertato")
    parser.add_argument("--spending-measure", choices=("impegni", "pagamenti"), default="impegni")
    parser.add_argument("--check", type=Path, help="valida un file JSON offline")
    args = parser.parse_args()
    try:
        if args.check:
            payload = args.check.read_bytes()
            validate(json.loads(payload))
            print(f"sankey-stato: valido ({len(payload)} byte, sha256 {sha256(payload)})")
            return 0
        if not args.output:
            raise SankeyError("--output è obbligatorio")
        spec = load_spec()
        if args.snapshot:
            taxes, official_revenue, missions, official_impegni, official_pagamenti, snapshot_sha = snapshot_inputs(
                args.snapshot, spec, args.revenue_measure
            )
            official_spending = official_impegni if args.spending_measure == "impegni" else official_pagamenti
            mode = "verified-snapshot"
        elif args.fetch or args.input_dir:
            if args.fetch and args.input_dir:
                raise SankeyError("usa --fetch oppure --input-dir")
            cache = args.input_dir or (ROOT / ".cache/sankey-stato-2025")
            revenue_payload = fetch_locked(spec["artefacts"]["entrate-2025"], cache / Path(spec["artefacts"]["entrate-2025"]["path"]).name) if args.fetch else locked(cache, "entrate-2025", spec["artefacts"]["entrate-2025"])
            pdf_payload = fetch_locked(spec["artefacts"]["relazione2025"], cache / Path(spec["artefacts"]["relazione2025"]["path"]).name) if args.fetch else locked(cache, "relazione2025", spec["artefacts"]["relazione2025"])
            taxes, official_revenue = parse_openbdap_revenue(revenue_payload, spec, args.revenue_measure)
            missions, official_impegni, official_pagamenti = parse_rgs_missions(pdf_payload, spec)
            official_spending = official_impegni if args.spending_measure == "impegni" else official_pagamenti
            snapshot_sha = None
            mode = "openbdap-rgs-fetch" if args.fetch else "openbdap-rgs-input-dir"
        else:
            raise SankeyError("usa --fetch, --input-dir oppure --snapshot")
        dataset = build_network(
            taxes,
            official_revenue,
            missions,
            official_spending,
            mode,
            args.observed_at,
            snapshot_sha,
            args.revenue_measure,
            args.spending_measure,
        )
        body = serialize(dataset)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_bytes(body)
        print(f"sankey-stato: {len(body)} byte, sha256 {sha256(body)}, nodi {dataset['totals']['taxNodes'] + dataset['totals']['missionNodes']}, collegamenti {dataset['totals']['links']}")
        return 0
    except (SankeyError, OSError, KeyError, ValueError, bil.BilancioError) as error:
        print(f"sankey-stato: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
