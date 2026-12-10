#!/usr/bin/env python3
"""Build verified search and aggregate views for medical-device spending.

The committed integrated corpus is the only input. A temporary SQLite database
keeps the spending facts off the Python heap; it is never shipped or
used at runtime. Public artifacts contain only derived views and source-row
references bound to the corpus receipts and release proof.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import marshal
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import time
import unicodedata
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path

_ETL_DIR = str(Path(__file__).resolve().parent)
if _ETL_DIR not in sys.path:
    sys.path.insert(0, _ETL_DIR)
import etl_runtime
import integrated_curated_datasets as corpus
import medical_device_spending_profile as source


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "src/data/generated/medical-device-spending-index"
ROWS = ROOT / "src/data/generated/integrated/rows"
PROOF = ROOT / "data/source-ledger/dataset-proof.json"
RECEIPTS = ROOT / "data/source-ledger/datasets"
SOURCE_SPEC = ROOT / "scripts/etl/specs/medical-device-spending-pilot.source.json"
SPENDING = tuple(f"salute-spesa-dispositivi-{year}" for year in range(2018, 2022))
REGISTRY = "salute-dispositivi-bdrdm"
DATASETS = (*SPENDING, REGISTRY)
DETAIL_PREFIXES = 256
MAX_TEMP_DB_BYTES = 3_000_000_000
NON_ASCII_ALNUM = re.compile("[^0-9A-Za-z]")


class IndexError(ValueError):
    """Raised when corpus rows or generated views violate the contract."""


def canonical_line(value: object) -> bytes:
    return corpus.canonical_json(value)


_ASCII_SEARCH_TRANS = str.maketrans(
    {
        code: (
            chr(code).upper()
            if (48 <= code <= 57 or 65 <= code <= 90 or 97 <= code <= 122)
            else None
        )
        for code in range(128)
    }
)
_JSON_ENCODE = json.JSONEncoder(ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode


def sha256_path(path: Path) -> str:
    return etl_runtime.sha256_path(path)


def normalized_search(*values: str | None) -> str:
    text = " ".join(value or "" for value in values)
    if text.isascii():
        return text.translate(_ASCII_SEARCH_TRANS)
    folded = unicodedata.normalize("NFKD", text.upper())
    return NON_ASCII_ALNUM.sub("", folded)


def euro_to_cents(raw: str) -> int:
    if type(raw) is str and raw and "." not in raw:
        neg = raw[0] == "-"
        body = raw[1:] if neg else raw
        comma = body.find(",")
        if comma == -1:
            if body and body.isascii() and body.isdigit():
                val = int(body) * 100
                return -val if neg else val
        elif comma > 0:
            whole = body[:comma]
            frac = body[comma + 1 :]
            flen = len(frac)
            if (
                1 <= flen <= 2
                and whole.isascii()
                and whole.isdigit()
                and frac.isascii()
                and frac.isdigit()
            ):
                if flen == 1:
                    val = int(whole) * 100 + (ord(frac) - 48) * 10
                else:
                    val = int(whole) * 100 + (ord(frac[0]) - 48) * 10 + (ord(frac[1]) - 48)
                return -val if neg else val
    amount = source.parse_source_euros(raw)
    cents = amount * 100
    if cents != cents.to_integral_value():
        raise IndexError("Importo con precisione superiore al centesimo")
    return int(cents)


def cents_to_euro(value: int) -> str:
    if value < 0:
        q, r = divmod(-value, 100)
        return f"-{q}.{r:02d}"
    q, r = divmod(value, 100)
    return f"{q}.{r:02d}"


def load_contract() -> tuple[dict, dict, str]:
    proof = json.loads(PROOF.read_bytes())
    spec_bytes = SOURCE_SPEC.read_bytes()
    spec = source.load_spec(SOURCE_SPEC)
    if not proof.get("complete") or proof.get("schemaVersion") != 1:
        raise IndexError("Prova del corpus incompleta")
    return proof, spec, hashlib.sha256(spec_bytes).hexdigest()


def public_rows(dataset: str, proof: dict) -> Iterator[dict]:
    receipt_path = RECEIPTS / f"{dataset}.receipt.json"
    receipt = json.loads(receipt_path.read_bytes())
    expected_receipt = proof["artifactSha256"].get(receipt_path.relative_to(ROOT).as_posix())
    if expected_receipt != sha256_path(receipt_path) or receipt.get("datasetId") != dataset:
        raise IndexError(f"Ricevuta del corpus non valida: {dataset}")
    rows_digest = hashlib.sha256()
    count = 0
    paths = sorted(ROWS.glob(f"{dataset}.part-*.jsonl.gz"))
    if not paths:
        raise IndexError(f"Partizioni del corpus assenti: {dataset}")
    for path in paths:
        relative = path.relative_to(ROOT).as_posix()
        if proof["artifactSha256"].get(relative) != sha256_path(path):
            raise IndexError(f"Partizione del corpus non valida: {relative}")
        raw = gzip.decompress(path.read_bytes())
        rows_digest.update(raw)
        for line in raw.splitlines():
            count += 1
            row = json.loads(line)
            if row.get("sourceRow") != count or not isinstance(row.get("cells"), dict):
                raise IndexError(f"Ordine o forma delle righe non valida: {dataset}")
            yield row
    if count != receipt["publication"]["publicRows"] or rows_digest.hexdigest() != receipt["rowsSha256"]:
        raise IndexError(f"Riconciliazione delle righe fallita: {dataset}")


def prepare_database(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(path)
    connection.executescript(
        """
        PRAGMA journal_mode=OFF;
        PRAGMA synchronous=OFF;
        PRAGMA temp_store=FILE;
        PRAGMA cache_size=-65536;
        CREATE TABLE devices (
          ref TEXT PRIMARY KEY, prefix TEXT NOT NULL, type TEXT NOT NULL, number TEXT NOT NULL,
          registry_record_id TEXT, name TEXT, catalog TEXT, maker TEXT, role TEXT,
          registry_cnd TEXT, registry_cnd_label TEXT,
          UNIQUE(type, number)
        );
        CREATE TABLE facts (
          ref TEXT NOT NULL, dataset TEXT NOT NULL, source_row INTEGER NOT NULL,
          year INTEGER NOT NULL, region TEXT NOT NULL, company TEXT NOT NULL, company_name TEXT NOT NULL,
          source_cnd TEXT NOT NULL, cents INTEGER NOT NULL, negative INTEGER NOT NULL, zero INTEGER NOT NULL,
          PRIMARY KEY(dataset, source_row)
        );
        """
    )
    return connection


def index_facts(connection: sqlite3.Connection) -> None:
    # Built after the bulk load: maintaining them row by row during the inserts costs more.
    connection.executescript(
        """
        CREATE INDEX facts_ref_idx ON facts(ref, year, region, company, source_row);
        CREATE INDEX facts_scope_idx ON facts(year, region, company);
        """
    )


def device_ref(kind: str, number: str) -> str:
    return "dm-" + hashlib.sha256(f"{kind}\0{number}".encode()).hexdigest()[:20]


def load_spending(connection: sqlite3.Connection, proof: dict, spec: dict) -> dict[int, dict[str, int]]:
    actual: dict[int, dict[str, int]] = {}
    for dataset in SPENDING:
        year = int(dataset.rsplit("-", 1)[1])
        batch: list[tuple] = []
        devices: dict[tuple[str, str], tuple[str, str, str, str]] = {}
        totals = {"rows": 0, "cents": 0, "negativeRows": 0, "zeroRows": 0}
        for row in public_rows(dataset, proof):
            cells = row["cells"]
            if cells.get("Anno") != str(year):
                raise IndexError(f"Anno divergente: {dataset}")
            kind, number = cells.get("CodTipoDM"), cells.get("NumRep")
            if kind not in {"1", "2"} or not source.DEVICE_NUMBER_RE.fullmatch(number or ""):
                raise IndexError(f"Chiave del fatto non valida: {dataset}:{row['sourceRow']}")
            ref = device_ref(kind, number)
            devices[(kind, number)] = (ref, ref[3:5], kind, number)
            cents = euro_to_cents(cells.get("CostoAcq"))
            batch.append((ref, dataset, row["sourceRow"], year,
                          cells.get("CodRegCommit"), cells.get("CodASL"), cells.get("AziendaSanitaria"),
                          cells.get("CodiceCND"), cents, int(cents < 0), int(cents == 0)))
            totals["rows"] += 1
            totals["cents"] += cents
            totals["negativeRows"] += cents < 0
            totals["zeroRows"] += cents == 0
            if len(batch) == 20_000:
                connection.executemany("INSERT INTO facts VALUES (?,?,?,?,?,?,?,?,?,?,?)", batch)
                batch.clear()
        connection.executemany("INSERT OR IGNORE INTO devices(ref,prefix,type,number) VALUES (?,?,?,?)", devices.values())
        if batch:
            connection.executemany("INSERT INTO facts VALUES (?,?,?,?,?,?,?,?,?,?,?)", batch)
        connection.commit()
        expected = spec["spendingReleases"][str(year)]["expected"]
        if (totals["rows"] != expected["rows"] or cents_to_euro(totals["cents"]) != expected["totalEuroExact"]
                or totals["negativeRows"] != expected["negativeAmounts"]
                or totals["zeroRows"] != expected["zeroAmounts"]):
            raise IndexError(f"Totali della spesa non riconciliati: {year}")
        actual[year] = totals
    return actual


def join_registry(connection: sqlite3.Connection, proof: dict) -> int:
    keys = {(row[0], row[1]) for row in connection.execute("SELECT type,number FROM devices")}
    matched = 0
    updates: list[tuple] = []
    for row in public_rows(REGISTRY, proof):
        cells = row["cells"]
        key = (cells.get("tipologia_dm"), cells.get("progressivo_dm_ass"))
        if key not in keys:
            continue
        updates.append((row["id"], cells.get("denominazione_commerciale"),
                        cells.get("cod_catalogo_fabbr_ass"), cells.get("fabbricante_assemblatore"),
                        "fabbricante" if key[0] == "1" else "assemblatore",
                        cells.get("classificazione_cnd"), cells.get("descrizione_cnd"), key[0], key[1]))
        matched += 1
        if len(updates) == 20_000:
            connection.executemany("""UPDATE devices SET registry_record_id=?,name=?,catalog=?,maker=?,role=?,
                registry_cnd=?,registry_cnd_label=? WHERE type=? AND number=?""", updates)
            updates.clear()
    if updates:
        connection.executemany("""UPDATE devices SET registry_record_id=?,name=?,catalog=?,maker=?,role=?,
            registry_cnd=?,registry_cnd_label=? WHERE type=? AND number=?""", updates)
    connection.commit()
    if matched != connection.execute("SELECT count(*) FROM devices WHERE registry_record_id IS NOT NULL").fetchone()[0]:
        raise IndexError("Join BD/RDM non univoco")
    return matched


def verify_join(connection: sqlite3.Connection, spec: dict) -> None:
    coverage = {year: values for year, *values in connection.execute(
        """SELECT f.year,sum(d.registry_record_id IS NOT NULL),sum(d.registry_record_id IS NULL),
           sum(CASE WHEN d.registry_record_id IS NULL THEN f.cents ELSE 0 END)
           FROM facts f JOIN devices d ON d.ref=f.ref GROUP BY f.year""")}
    for year in sorted(int(dataset.rsplit("-", 1)[1]) for dataset in SPENDING):
        matched_rows, unresolved_rows, unresolved_cents = coverage.get(year, (None, None, None))
        expected = spec["spendingReleases"][str(year)]["expected"]
        if (matched_rows != expected["matchedRows"] or unresolved_rows != expected["unresolvedRows"]
                or cents_to_euro(unresolved_cents) != expected["unresolvedEuroExact"]):
            raise IndexError(f"Copertura del join non riconciliata: {year}")


def scope_rows(connection: sqlite3.Connection) -> list[dict]:
    scopes: list[dict] = []
    for year, in connection.execute("SELECT DISTINCT year FROM facts ORDER BY year"):
        scopes.append({"key": str(year), "year": year, "region": None, "company": None, "companyName": None})
        for region, in connection.execute("SELECT DISTINCT region FROM facts WHERE year=? ORDER BY region", (year,)):
            scopes.append({"key": f"{year}:{region}", "year": year, "region": region,
                           "company": None, "companyName": None})
            for company, names in connection.execute("""SELECT company,group_concat(DISTINCT hex(company_name)) FROM facts
                    WHERE year=? AND region=? GROUP BY company ORDER BY company""", (year, region)):
                labels = sorted(bytes.fromhex(name).decode("utf-8") for name in names.split(","))
                scopes.append({"key": f"{year}:{region}:{company}", "year": year, "region": region,
                               "company": company, "companyName": labels[0] if len(labels) == 1 else None,
                               "companyNames": labels})
    return scopes


# Exact integer totals of the facts in a group (FACT_TOTALS) and of a set of groups
# (GROUP_TOTALS): rows, cents, negative and zero rows,
# rows and cents matched to the registry, rows and cents left unresolved.
FACT_TOTALS = """count(*) AS fact_rows,sum(f.cents) AS cents,sum(f.negative) AS negative_rows,sum(f.zero) AS zero_rows,
    sum(d.registry_record_id IS NOT NULL) AS matched_rows,
    sum(CASE WHEN d.registry_record_id IS NOT NULL THEN f.cents ELSE 0 END) AS matched_cents,
    sum(d.registry_record_id IS NULL) AS unresolved_rows,
    sum(CASE WHEN d.registry_record_id IS NULL THEN f.cents ELSE 0 END) AS unresolved_cents"""
GROUP_TOTALS = """sum(fact_rows),sum(cents),sum(negative_rows),sum(zero_rows),
    sum(matched_rows),sum(matched_cents),sum(unresolved_rows),sum(unresolved_cents)"""


def add_totals(groups: dict, key: object, values: tuple) -> None:
    totals = groups.get(key)
    if totals is None:
        groups[key] = list(values)
    else:
        for position, value in enumerate(values):
            totals[position] += value


def aggregate_rows(groups: dict, labels_for=None) -> list[dict]:
    """Rows of one view, ordered by spending, label and code as the public contract requires.

    Groups are visited in ascending key order, the order of SQLite GROUP BY under the
    BINARY collation, so equal sort keys keep the tie-break of the per-scope queries.
    """
    rows = []
    cents = []
    for key, values in sorted(groups.items()):
        code, label, role = key if isinstance(key, tuple) else (key, None, None)
        if labels_for:
            # Company views carry the registry names: a single name is also the label.
            labels = labels_for(key)
            row_label = labels[0] if len(labels) == 1 else None
        else:
            labels = []
            row_label = label or None
        rows.append({"code": code or None,
                     "label": row_label,
                     "labels": labels, "role": role or None, "rows": values[0],
                     "spending": cents_to_euro(values[1]), "negativeRows": values[2], "zeroRows": values[3],
                     "matchedRows": values[4], "unresolvedRows": values[6]})
        cents.append(values[1])
    order = sorted(range(len(rows)), key=lambda i: (-cents[i], rows[i]["label"] or "", rows[i]["code"] or ""))
    return [rows[i] for i in order]


def scope_payloads(connection: sqlite3.Connection, scopes: list[dict]) -> Iterator[dict]:
    """Aggregate every scope from a single join of the facts with the registry.

    The facts are grouped once at the finest grain (company, CND, manufacturer); the
    views are rolled up from those groups, and region and year totals are exact integer
    sums of the company groups, instead of one join per scope and view.
    """
    connection.execute(f"""CREATE TEMP TABLE scope_groups AS
        SELECT f.year AS year,f.region AS region,f.company AS company,f.company_name AS company_name,
          f.source_cnd AS source_cnd,coalesce(d.maker,'') AS maker,coalesce(d.role,'') AS role,
          {FACT_TOTALS}
        FROM facts f JOIN devices d ON d.ref=f.ref
        GROUP BY f.year,f.region,f.company,f.company_name,f.source_cnd,coalesce(d.maker,''),coalesce(d.role,'')""")
    totals: dict[tuple, list[int]] = {}
    territories: dict[tuple, dict] = {}
    classifications: dict[tuple, dict] = {}
    manufacturers: dict[tuple, dict] = {}
    company_names: dict[tuple, set[str]] = {}

    for year, region, company, name, cnd, *values in connection.execute(
            f"""SELECT year,region,company,company_name,source_cnd,{GROUP_TOTALS}
            FROM scope_groups GROUP BY year,region,company,company_name,source_cnd"""):
        year_key, region_key, company_key = (year, None, None), (year, region, None), (year, region, company)
        company_names.setdefault((year, region, company), set()).add(name)
        add_totals(territories.setdefault(year_key, {}), region, values)
        add_totals(territories.setdefault(region_key, {}), company, values)
        for key in (year_key, region_key, company_key):
            add_totals(totals, key, values)
            add_totals(classifications.setdefault(key, {}), cnd, values)
    for year, region, company, maker, role, *values in connection.execute(
            f"""SELECT year,region,company,maker,role,{GROUP_TOTALS}
            FROM scope_groups GROUP BY year,region,company,maker,role"""):
        for key in ((year, None, None), (year, region, None), (year, region, company)):
            add_totals(manufacturers.setdefault(key, {}), (None, maker, role), values)
    connection.execute("DROP TABLE scope_groups")

    def names_for(year: int, region: str):
        def labels(company: str) -> list[str]:
            names = company_names[(year, region, company)]
            # As group_concat(DISTINCT hex(...)) did: a lone empty name yields no labels.
            return [] if names == {""} else sorted(names)
        return labels

    for scope in scopes:
        key = (scope["year"], scope["region"], scope["company"])
        values = totals[key]
        coverage = {"rows": values[0], "spending": cents_to_euro(values[1]), "negativeRows": values[2],
                    "zeroRows": values[3], "matchedRows": values[4], "matchedSpending": cents_to_euro(values[5]),
                    "unresolvedRows": values[6], "unresolvedSpending": cents_to_euro(values[7])}
        if scope["company"] is not None:
            territory_rows = []
        elif scope["region"] is not None:
            territory_rows = aggregate_rows(territories[key], names_for(scope["year"], scope["region"]))
        else:
            territory_rows = aggregate_rows(territories[key])
        yield {"schemaVersion": 1, "scope": scope, "coverage": coverage,
               "territories": territory_rows,
               "classifications": aggregate_rows(classifications[key]),
               "manufacturers": aggregate_rows(manufacturers[key])}


def write_packed(path: Path, payloads: Iterator[tuple[str, bytes]]) -> tuple[list[dict], int, str]:
    blocks: list[dict] = []
    digest = hashlib.sha256()
    offset = 0
    with path.open("wb") as output:
        for key, raw in payloads:
            compressed = corpus.canonical_gzip(raw)
            output.write(compressed)
            digest.update(compressed)
            blocks.append({"key": key, "offset": offset, "bytes": len(compressed),
                           "rawBytes": len(raw), "sha256": hashlib.sha256(compressed).hexdigest()})
            offset += len(compressed)
    return blocks, offset, digest.hexdigest()


def build_artifacts(connection: sqlite3.Connection, destination: Path, proof: dict, spec: dict,
                    spec_sha: str, yearly: dict[int, dict[str, int]], matched: int,
                    *, show_timings: bool = False) -> None:
    checkpoint = time.perf_counter()

    def report(label: str) -> None:
        nonlocal checkpoint
        now = time.perf_counter()
        if show_timings:
            print(f"[ok] Medical device artifact: {label} ({now - checkpoint:.2f}s)", flush=True)
        checkpoint = now

    destination.mkdir(parents=True)
    scopes = scope_rows(connection)
    scope_ids = {scope["key"]: index for index, scope in enumerate(scopes)}
    report("scope inventory")

    connection.executescript("""
        CREATE TEMP TABLE search_records(ref TEXT PRIMARY KEY, payload TEXT NOT NULL);
    """)

    def store_search_records() -> None:
        sql = """SELECT d.ref,d.type,d.number,d.registry_record_id,d.name,d.catalog,d.maker,d.role,
          d.registry_cnd,d.registry_cnd_label,f.year,f.region,f.company,count(*),sum(f.cents)
          FROM devices d JOIN facts f ON f.ref=d.ref GROUP BY d.ref,f.year,f.region,f.company
          ORDER BY d.ref,f.year,f.region,f.company"""
        current = None
        item = None
        for row in connection.execute(sql):
            if row[0] != current:
                if item is not None:
                    store_search_record(connection, item)
                current = row[0]
                item = {"schemaVersion": 1, "ref": row[0], "type": row[1], "number": row[2],
                        "registryRecordId": row[3], "name": row[4], "catalog": row[5], "manufacturer": row[6],
                        "role": row[7], "classification": row[8], "classificationLabel": row[9],
                        "searchKey": normalized_search(row[2], row[4], row[5], row[6], row[8], row[9]),
                        "scopes": [], "years": {}}
            item["scopes"].append(scope_ids[f"{row[10]}:{row[11]}:{row[12]}"])
            year = str(row[10])
            # Spending stays in integer cents until the record is stored.
            summary = item["years"].setdefault(year, {"rows": 0, "spending": 0})
            summary["rows"] += row[13]
            summary["spending"] += row[14]
        if item is not None:
            store_search_record(connection, item)
        connection.commit()

    def store_search_record(connection: sqlite3.Connection, item: dict) -> None:
        lightweight = {key: item[key] for key in ("schemaVersion", "ref", "type", "number", "searchKey", "scopes")}
        lightweight["years"] = {year: {"rows": summary["rows"], "spending": cents_to_euro(summary["spending"])}
                                for year, summary in item["years"].items()}
        connection.execute("INSERT INTO search_records VALUES (?,?)", (item["ref"], canonical_line(lightweight).decode("utf-8")))

    store_search_records()
    report("search records")
    search_raw = "".join(row[0] for row in connection.execute("SELECT payload FROM search_records ORDER BY ref")).encode("utf-8")
    search_payload = corpus.canonical_gzip(search_raw)
    (destination / "search.jsonl.gz").write_bytes(search_payload)
    report("search artifact")

    connection.execute("CREATE INDEX devices_prefix_idx ON devices(prefix, ref)")
    report("detail lookup index")

    def detail_payloads() -> Iterator[tuple[str, bytes]]:
        for value in range(DETAIL_PREFIXES):
            prefix = f"{value:02x}"
            lines = []
            sql = """SELECT d.ref,d.type,d.number,d.registry_record_id,d.name,d.catalog,d.maker,d.role,
              d.registry_cnd,d.registry_cnd_label,f.dataset,f.source_row,f.year,f.region,f.company,
              f.company_name,f.source_cnd,f.cents
              FROM devices d JOIN facts f ON f.ref=d.ref WHERE d.prefix=?
              ORDER BY d.ref,f.year,f.region,f.company,f.source_row"""
            current = None
            item = None
            for row in connection.execute(sql, (prefix,)):
                if row[0] != current:
                    if item is not None:
                        lines.append(canonical_line(item))
                    current = row[0]
                    item = {"schemaVersion": 1, "ref": row[0], "type": row[1], "number": row[2],
                            "registryRecordId": row[3], "name": row[4], "catalog": row[5],
                            "manufacturer": row[6], "role": row[7], "classification": row[8],
                            "classificationLabel": row[9], "facts": []}
                item["facts"].append({"datasetId": row[10], "sourceRow": row[11],
                                      "year": row[12], "region": row[13], "company": row[14],
                                      "companyName": row[15], "sourceClassification": row[16],
                                      "spending": cents_to_euro(row[17]),
                                      "joinStatus": "matched" if row[3] is not None else "not_found"})
            if item is not None:
                lines.append(canonical_line(item))
            yield prefix, b"".join(lines)

    detail_blocks, detail_bytes, detail_sha = write_packed(destination / "details.jsonl.gz", detail_payloads())
    report("detail artifact")
    detail_counts = {row[0]: (row[1], row[2]) for row in connection.execute(
        """SELECT d.prefix,count(DISTINCT d.ref),count(*) FROM devices d JOIN facts f ON f.ref=d.ref GROUP BY d.prefix"""
    )}
    detail_blocks = [{**block, "records": detail_counts[block["key"]][0],
                      "facts": detail_counts[block["key"]][1]} for block in detail_blocks]
    scope_blocks, scope_bytes, scope_sha = write_packed(
        destination / "aggregates.json.gz",
        ((payload["scope"]["key"], corpus.canonical_json(payload)) for payload in scope_payloads(connection, scopes)),
    )
    report("aggregate artifact")
    device_count = connection.execute("SELECT count(*) FROM devices").fetchone()[0]
    fact_count = connection.execute("SELECT count(*) FROM facts").fetchone()[0]
    receipt_sha = {dataset: sha256_path(RECEIPTS / f"{dataset}.receipt.json") for dataset in DATASETS}
    meta = {
        "schemaVersion": 1, "dataset": "salute-spesa-dispositivi-index",
        "distributionKind": "derived-corpus-search-and-aggregate-index",
        "registrySnapshotDate": spec["registry"]["referenceDate"],
        # Bound to the receipts of its own datasets, not to the catalog: an unrelated append keeps it valid.
        "sourceSpecSha256": spec_sha, "sourceReceiptSha256": receipt_sha,
        "coverage": {"devicesWithSpending": device_count, "matchedDevices": matched,
                     "unresolvedDevices": device_count - matched, "facts": fact_count,
                     "years": {str(year): {**values, "spending": cents_to_euro(values["cents"])}
                               for year, values in yearly.items()}},
        "contract": {"money": "integer cents derived from exact source decimals; negative adjustments retained",
                     "deviceKey": ["type", "number"], "companyKey": ["year", "region", "company"],
                     "manufacturerRole": "current BD/RDM snapshot; not supplier, payee or historical attribution",
                     "unresolved": "retained in facts, coverage and aggregate null manufacturer group"},
        "search": {"path": "search.jsonl.gz", "bytes": len(search_payload), "rawBytes": len(search_raw),
                   "sha256": hashlib.sha256(search_payload).hexdigest(), "records": device_count},
        "details": {"path": "details.jsonl.gz", "bytes": detail_bytes, "sha256": detail_sha,
                    "blocks": detail_blocks},
        "aggregates": {"path": "aggregates.json.gz", "bytes": scope_bytes, "sha256": scope_sha,
                       "scopes": [{**scope, **block} for scope, block in zip(scopes, scope_blocks, strict=True)]},
    }
    (destination / "meta.json").write_bytes(corpus.canonical_json(meta))
    report("metadata")


def compare_directories(actual: Path, expected: Path) -> None:
    actual_files = {path.relative_to(actual) for path in actual.rglob("*") if path.is_file()}
    expected_files = {path.relative_to(expected) for path in expected.rglob("*") if path.is_file()}
    if actual_files != expected_files:
        raise IndexError("Inventario dell'indice divergente")
    for relative in sorted(actual_files):
        if (actual / relative).read_bytes() != (expected / relative).read_bytes():
            raise IndexError(f"Indice divergente: {relative}")


_FAST_DEVICE_KEYS: set[tuple[str, str]] = set()
_FAST_DEVICES_BY_REF: dict[str, tuple] = {}
_FAST_SCOPE_IDS: dict[tuple[int, str, str], int] = {}
_FAST_REGION_BUCKET: dict[tuple[int, str], int] = {}
_FAST_STAGING_DIR: str = ""
_FAST_ARTIFACT_DIR: str = ""
_FAST_SPEND_WORKERS: int = 0
_FAST_SEARCH_RAW: bytes = b""
_FAST_SCOPES: list[dict] = []
_FAST_SCOPE_BY_KEY: dict[tuple, int] = {}
_FAST_COMPANY_NAMES: dict[tuple, set[str]] = {}
_FAST_COMPANY_TOTALS: dict[tuple, list[int]] = {}
_FAST_YEARS: tuple[int, ...] = ()
_FAST_SPENDING_JSON: tuple[str, ...] = ()
_FAST_NUM_RB: int = 16


def _fast_verify_one_dataset_sha(
    args: tuple[str, str, list[tuple[str, str, str | None]], int],
) -> None:
    etl_runtime.disable_gc_in_worker()
    dataset, expected_rows_sha, parts, n_threads = args
    decompress = etl_runtime.decompress_gzip
    sha256 = hashlib.sha256
    digest = sha256()

    if n_threads <= 1 or len(parts) < 8:
        for path_str, relative, expected_sha in parts:
            data = Path(path_str).read_bytes()
            if sha256(data).hexdigest() != expected_sha:
                raise IndexError(f"Partizione del corpus non valida: {relative}")
            digest.update(decompress(data))
    else:
        def load_one(item: tuple[str, str, str | None]) -> bytes:
            path_str, relative, expected_sha = item
            data = Path(path_str).read_bytes()
            if sha256(data).hexdigest() != expected_sha:
                raise IndexError(f"Partizione del corpus non valida: {relative}")
            return decompress(data)

        with ThreadPoolExecutor(max_workers=n_threads) as pool:
            batch_size = 32
            for start in range(0, len(parts), batch_size):
                for raw in pool.map(load_one, parts[start : start + batch_size]):
                    digest.update(raw)

    if digest.hexdigest() != expected_rows_sha:
        raise IndexError(f"Riconciliazione delle righe fallita: {dataset}")


def _fast_ingest_spending_worker(
    args: tuple[int, list[tuple[int, int, str, str, str | None]]],
) -> tuple[
    list[tuple[int, int, int, int]],
    dict[int, list[int]],
    list[tuple[str, str]],
    dict[tuple[int, str, str], set[str]],
    int,
]:
    etl_runtime.disable_gc_in_worker()
    wid, part_items = args
    staging = Path(_FAST_STAGING_DIR)
    years = _FAST_YEARS
    year_strs = tuple(str(y) for y in years)
    decompress = etl_runtime.decompress_gzip
    parse_jsonl = etl_runtime.parse_jsonl_bytes
    sha256 = hashlib.sha256
    e2c = euro_to_cents

    intern: dict[str, str] = {}
    intern_setdefault = intern.setdefault
    ref_cache: dict[tuple[str, str], tuple[str, int]] = {}
    buckets: list[list[tuple]] = [[] for _ in range(16)]
    yearly: dict[int, list[int]] = {y: [0, 0, 0, 0] for y in years}
    scope_names: dict[tuple[int, str, str], set[str]] = {}
    part_checks: list[tuple[int, int, int, int]] = []

    for ds_idx, part_idx, path_str, relative, expected_sha in part_items:
        dataset = SPENDING[ds_idx]
        year = years[ds_idx]
        year_str = year_strs[ds_idx]
        yt = yearly[year]
        compressed = Path(path_str).read_bytes()
        if sha256(compressed).hexdigest() != expected_sha:
            raise IndexError(f"Partizione del corpus non valida: {relative}")
        raw = decompress(compressed)
        rows = parse_jsonl(raw)
        if not rows:
            part_checks.append((ds_idx, part_idx, 0, 0))
            continue
        first_sr = rows[0].get("sourceRow")
        if type(first_sr) is not int:
            raise IndexError(f"Ordine o forma delle righe non valida: {dataset}")
        expected_sr = first_sr
        for row in rows:
            sr = row.get("sourceRow")
            cells = row.get("cells")
            if sr != expected_sr or type(cells) is not dict:
                if sr != expected_sr or not isinstance(cells, dict):
                    raise IndexError(f"Ordine o forma delle righe non valida: {dataset}")
            expected_sr += 1
            if cells.get("Anno") != year_str:
                raise IndexError(f"Anno divergente: {dataset}")
            kind = cells.get("CodTipoDM")
            number = cells.get("NumRep")
            if (
                (kind != "1" and kind != "2")
                or type(number) is not str
                or not number
                or not number.isascii()
                or not number.isdigit()
            ):
                raise IndexError(f"Chiave del fatto non valida: {dataset}:{sr}")
            key = (kind, number)
            cached = ref_cache.get(key)
            if cached is None:
                ref = "dm-" + sha256(f"{kind}\0{number}".encode()).hexdigest()[:20]
                grp = int(ref[3:4], 16)
                cached = (ref, grp)
                ref_cache[key] = cached
            else:
                ref, grp = cached
            cents = e2c(cells.get("CostoAcq"))
            region = cells.get("CodRegCommit")
            company = cells.get("CodASL")
            company_name = cells.get("AziendaSanitaria")
            source_cnd = cells.get("CodiceCND")
            if region is None or company is None or company_name is None or source_cnd is None:
                raise IndexError(f"Campi obbligatori mancanti: {dataset}:{sr}")
            r_int = intern_setdefault(region, region)
            c_int = intern_setdefault(company, company)
            cn_int = intern_setdefault(company_name, company_name)
            cnd_int = intern_setdefault(source_cnd, source_cnd)
            buckets[grp].append((ref, sr, ds_idx, r_int, c_int, cn_int, cnd_int, cents))
            yt[0] += 1
            yt[1] += cents
            if cents < 0:
                yt[2] += 1
            elif cents == 0:
                yt[3] += 1
            sn_key = (year, r_int, c_int)
            sn_set = scope_names.get(sn_key)
            if sn_set is None:
                scope_names[sn_key] = {cn_int}
            else:
                sn_set.add(cn_int)
        part_checks.append((ds_idx, part_idx, first_sr, len(rows)))

    bytes_written = 0
    for grp in range(16):
        bucket = buckets[grp]
        if bucket:
            out_path = staging / f"sp_{wid}_{grp}.m"
            with out_path.open("wb") as handle:
                marshal.dump(bucket, handle)
            bytes_written += out_path.stat().st_size
            bucket.clear()

    return part_checks, yearly, list(ref_cache.keys()), scope_names, bytes_written


def _fast_join_registry_worker(
    part_items: list[tuple[int, str, str, str | None]],
) -> tuple[list[tuple[int, int, int]], list[tuple]]:
    etl_runtime.disable_gc_in_worker()
    device_keys = _FAST_DEVICE_KEYS
    decompress = etl_runtime.decompress_gzip
    parse_jsonl = etl_runtime.parse_jsonl_bytes
    sha256 = hashlib.sha256
    part_checks: list[tuple[int, int, int]] = []
    matched: list[tuple] = []

    for part_idx, path_str, relative, expected_sha in part_items:
        compressed = Path(path_str).read_bytes()
        if sha256(compressed).hexdigest() != expected_sha:
            raise IndexError(f"Partizione del corpus non valida: {relative}")
        raw = decompress(compressed)
        rows = parse_jsonl(raw)
        if not rows:
            part_checks.append((part_idx, 0, 0))
            continue
        first_sr = rows[0].get("sourceRow")
        if type(first_sr) is not int:
            raise IndexError(f"Ordine o forma delle righe non valida: {REGISTRY}")
        expected_sr = first_sr
        for row in rows:
            sr = row.get("sourceRow")
            cells = row.get("cells")
            if sr != expected_sr or type(cells) is not dict:
                if sr != expected_sr or not isinstance(cells, dict):
                    raise IndexError(f"Ordine o forma delle righe non valida: {REGISTRY}")
            expected_sr += 1
            key = (cells.get("tipologia_dm"), cells.get("progressivo_dm_ass"))
            if key in device_keys:
                matched.append((
                    key[0],
                    key[1],
                    row["id"],
                    cells.get("denominazione_commerciale"),
                    cells.get("cod_catalogo_fabbr_ass"),
                    cells.get("fabbricante_assemblatore"),
                    "fabbricante" if key[0] == "1" else "assemblatore",
                    cells.get("classificazione_cnd"),
                    cells.get("descrizione_cnd"),
                ))
        part_checks.append((part_idx, first_sr, len(rows)))

    return part_checks, matched


def _fast_group_search_and_details_worker(
    grp: int,
) -> tuple[
    int,
    bytes,
    dict[int, list[int]],
    dict[tuple[int, str, str], list[int]],
    list[tuple[str, int, int, str, int, int]],
]:
    etl_runtime.disable_gc_in_worker()
    staging = Path(_FAST_STAGING_DIR)
    devices_by_ref = _FAST_DEVICES_BY_REF
    scope_ids = _FAST_SCOPE_IDS
    region_bucket = _FAST_REGION_BUCKET
    num_rb = _FAST_NUM_RB
    years = _FAST_YEARS
    year_strs = tuple(str(y) for y in years)
    ds_json = _FAST_SPENDING_JSON
    c2e = cents_to_euro
    norm_search = normalized_search
    jenc = _JSON_ENCODE
    gz_fn = corpus.canonical_gzip
    sha256 = hashlib.sha256

    by_ref: dict[str, list[tuple]] = {}
    for wid in range(_FAST_SPEND_WORKERS):
        in_path = staging / f"sp_{wid}_{grp}.m"
        if not in_path.exists():
            continue
        with in_path.open("rb") as handle:
            rows = marshal.load(handle)
        in_path.unlink()
        for tup in rows:
            ref = tup[0]
            lst = by_ref.get(ref)
            if lst is None:
                by_ref[ref] = [tup]
            else:
                lst.append(tup)

    str_cache: dict[object, str] = {None: "null"}
    str_cache_get = str_cache.get

    def jval(val: object) -> str:
        cached = str_cache_get(val)
        if cached is None:
            cached = jenc(val)
            str_cache[val] = cached
        return cached

    prefix_base = grp * 16
    refs_by_offset: list[list[str]] = [[] for _ in range(16)]
    for ref in sorted(by_ref):
        refs_by_offset[int(ref[3:5], 16) - prefix_base].append(ref)

    search_lines: list[str] = []
    join_cov: dict[int, list[int]] = {y: [0, 0, 0] for y in years}
    company_totals: dict[tuple[int, str, str], list[int]] = {}
    cnd_by_rb: list[dict[tuple[int, str], list[int]]] = [{} for _ in range(num_rb)]
    maker_by_rb: list[dict[tuple[int, str, str], list[int]]] = [{} for _ in range(num_rb)]
    block_meta: list[tuple[str, int, int, str, int, int]] = []

    bin_path = staging / f"det_{grp:x}.bin"
    with bin_path.open("wb") as out_bin:
        for offset_in_grp in range(16):
            prefix = f"{prefix_base + offset_in_grp:02x}"
            ref_list = refs_by_offset[offset_in_grp]
            det_lines: list[str] = []
            fact_total = 0

            for ref in ref_list:
                facts = by_ref.pop(ref)
                facts.sort(key=lambda t: (t[2], t[3], t[4], t[1]))
                fact_total += len(facts)

                kind, number, reg_id, name, catalog, maker, role, reg_cnd, reg_cnd_label = devices_by_ref[ref]
                is_matched = reg_id is not None
                join_status = '"matched"' if is_matched else '"not_found"'
                maker_key = maker if maker is not None else ""
                role_key = role if role is not None else ""

                dev_scopes: list[str] = []
                last_scope_key: tuple[int, str, str] | None = None
                last_sid = -1
                last_rb = -1
                sc_rows = sc_cents = sc_neg = sc_zero = 0
                year_rows = [0] * len(years)
                year_cents = [0] * len(years)
                fact_strs: list[str] = []
                fact_append = fact_strs.append

                for _, sr, ds_idx, region, company, cname, source_cnd, cents in facts:
                    yr = years[ds_idx]
                    jc = join_cov[yr]
                    if is_matched:
                        jc[0] += 1
                    else:
                        jc[1] += 1
                        jc[2] += cents
                    year_rows[ds_idx] += 1
                    year_cents[ds_idx] += cents
                    s_key = (yr, region, company)
                    if s_key != last_scope_key:
                        if last_scope_key is not None:
                            u_r = 0 if is_matched else sc_rows
                            u_c = 0 if is_matched else sc_cents
                            ct = company_totals.get(last_scope_key)
                            if ct is None:
                                company_totals[last_scope_key] = [sc_rows, sc_cents, sc_neg, sc_zero, u_r, u_c]
                            else:
                                ct[0] += sc_rows
                                ct[1] += sc_cents
                                ct[2] += sc_neg
                                ct[3] += sc_zero
                                if not is_matched:
                                    ct[4] += sc_rows
                                    ct[5] += sc_cents
                            maker_map = maker_by_rb[last_rb]
                            mk = (last_sid, maker_key, role_key)
                            mv = maker_map.get(mk)
                            if mv is None:
                                maker_map[mk] = [sc_rows, sc_cents, sc_neg, sc_zero, u_r, u_c]
                            else:
                                mv[0] += sc_rows
                                mv[1] += sc_cents
                                mv[2] += sc_neg
                                mv[3] += sc_zero
                                if not is_matched:
                                    mv[4] += sc_rows
                                    mv[5] += sc_cents
                        last_scope_key = s_key
                        last_sid = scope_ids[s_key]
                        last_rb = region_bucket[(yr, region)]
                        dev_scopes.append(str(last_sid))
                        sc_rows = sc_cents = sc_neg = sc_zero = 0

                    sc_rows += 1
                    sc_cents += cents
                    neg = 0
                    zero = 0
                    if cents <= 0:
                        if cents < 0:
                            neg = 1
                            sc_neg += 1
                        else:
                            zero = 1
                            sc_zero += 1

                    cnd_map = cnd_by_rb[last_rb]
                    ck = (last_sid, source_cnd)
                    cv = cnd_map.get(ck)
                    if cv is None:
                        cnd_map[ck] = [1, cents, neg, zero, 0 if is_matched else 1, 0 if is_matched else cents]
                    else:
                        cv[0] += 1
                        cv[1] += cents
                        if neg:
                            cv[2] += 1
                        elif zero:
                            cv[3] += 1
                        if not is_matched:
                            cv[4] += 1
                            cv[5] += cents

                    jc_comp = str_cache_get(company)
                    if jc_comp is None:
                        jc_comp = jenc(company)
                        str_cache[company] = jc_comp
                    jc_cname = str_cache_get(cname)
                    if jc_cname is None:
                        jc_cname = jenc(cname)
                        str_cache[cname] = jc_cname
                    jc_reg = str_cache_get(region)
                    if jc_reg is None:
                        jc_reg = jenc(region)
                        str_cache[region] = jc_reg
                    jc_cnd = str_cache_get(source_cnd)
                    if jc_cnd is None:
                        jc_cnd = jenc(source_cnd)
                        str_cache[source_cnd] = jc_cnd
                    if cents >= 0:
                        sp_str = f"{cents // 100}.{cents % 100:02d}"
                    else:
                        ac = -cents
                        sp_str = f"-{ac // 100}.{ac % 100:02d}"
                    fact_append(
                        f'{{"company":{jc_comp},"companyName":{jc_cname},'
                        f'"datasetId":{ds_json[ds_idx]},"joinStatus":{join_status},'
                        f'"region":{jc_reg},"sourceClassification":{jc_cnd},'
                        f'"sourceRow":{sr},"spending":"{sp_str}","year":{yr}}}'
                    )

                if last_scope_key is not None:
                    u_r = 0 if is_matched else sc_rows
                    u_c = 0 if is_matched else sc_cents
                    ct = company_totals.get(last_scope_key)
                    if ct is None:
                        company_totals[last_scope_key] = [sc_rows, sc_cents, sc_neg, sc_zero, u_r, u_c]
                    else:
                        ct[0] += sc_rows
                        ct[1] += sc_cents
                        ct[2] += sc_neg
                        ct[3] += sc_zero
                        if not is_matched:
                            ct[4] += sc_rows
                            ct[5] += sc_cents
                    maker_map = maker_by_rb[last_rb]
                    mk = (last_sid, maker_key, role_key)
                    mv = maker_map.get(mk)
                    if mv is None:
                        maker_map[mk] = [sc_rows, sc_cents, sc_neg, sc_zero, u_r, u_c]
                    else:
                        mv[0] += sc_rows
                        mv[1] += sc_cents
                        mv[2] += sc_neg
                        mv[3] += sc_zero
                        if not is_matched:
                            mv[4] += sc_rows
                            mv[5] += sc_cents

                det_lines.append(
                    f'{{"catalog":{jenc(catalog)},"classification":{jval(reg_cnd)},'
                    f'"classificationLabel":{jval(reg_cnd_label)},'
                    f'"facts":[{",".join(fact_strs)}],'
                    f'"manufacturer":{jval(maker)},"name":{jenc(name)},'
                    f'"number":"{number}","ref":"{ref}","registryRecordId":{jenc(reg_id)},'
                    f'"role":{jval(role)},"schemaVersion":1,"type":"{kind}"}}\n'
                )

                sk = norm_search(number, name, catalog, maker, reg_cnd, reg_cnd_label)
                yr_parts = [
                    f'"{year_strs[i]}":{{"rows":{year_rows[i]},"spending":"{c2e(year_cents[i])}"}}'
                    for i in range(len(years))
                    if year_rows[i]
                ]
                search_lines.append(
                    f'{{"number":"{number}","ref":"{ref}","schemaVersion":1,'
                    f'"scopes":[{",".join(dev_scopes)}],"searchKey":"{sk}",'
                    f'"type":"{kind}","years":{{{",".join(yr_parts)}}}}}\n'
                )

            raw = "".join(det_lines).encode("utf-8")
            compressed = gz_fn(raw)
            out_bin.write(compressed)
            block_meta.append((
                prefix,
                len(compressed),
                len(raw),
                sha256(compressed).hexdigest(),
                len(ref_list),
                fact_total,
            ))

    for rb in range(num_rb):
        cnd_map = cnd_by_rb[rb]
        maker_map = maker_by_rb[rb]
        if cnd_map or maker_map:
            cnd_list = [(k[0], k[1], v[0], v[1], v[2], v[3], v[4], v[5]) for k, v in cnd_map.items()]
            maker_list = [(k[0], k[1], k[2], v[0], v[1], v[2], v[3], v[4], v[5]) for k, v in maker_map.items()]
            with (staging / f"agg_{grp}_{rb}.m").open("wb") as handle:
                marshal.dump((cnd_list, maker_list), handle)

    return grp, "".join(search_lines).encode("utf-8"), join_cov, company_totals, block_meta


def _fast_compress_search() -> tuple[int, str]:
    etl_runtime.disable_gc_in_worker()
    compressed = corpus.canonical_gzip(_FAST_SEARCH_RAW)
    (Path(_FAST_ARTIFACT_DIR) / "search.jsonl.gz").write_bytes(compressed)
    return len(compressed), hashlib.sha256(compressed).hexdigest()


def _fast_agg_rows_sorted(groups: dict, labels_for=None) -> list[dict]:
    c2e = cents_to_euro
    rows = []
    cents = []
    for key, values in sorted(groups.items()):
        if type(key) is tuple:
            code, label, role = key
        else:
            code, label, role = key, None, None
        if labels_for is not None:
            labels = labels_for(key)
            row_label = labels[0] if len(labels) == 1 else None
        else:
            labels = []
            row_label = label or None
        rows.append({
            "code": code or None,
            "label": row_label,
            "labels": labels,
            "matchedRows": values[0] - values[4],
            "negativeRows": values[2],
            "role": role or None,
            "rows": values[0],
            "spending": c2e(values[1]),
            "unresolvedRows": values[4],
            "zeroRows": values[3],
        })
        cents.append(values[1])
    order = sorted(range(len(rows)), key=lambda i: (-cents[i], rows[i]["label"] or "", rows[i]["code"] or ""))
    return [rows[i] for i in order]


def _fast_serialize_scope_payload(
    scope: dict,
    values: list[int],
    territories_rows: list[dict],
    class_rows: list[dict],
    maker_rows: list[dict],
) -> bytes:
    c2e = cents_to_euro
    # Build keys in exact alphabetical order so sort_keys=False is byte-for-byte identical to canonical_json.
    if "companyNames" in scope:
        sorted_scope = {
            "company": scope["company"],
            "companyName": scope["companyName"],
            "companyNames": scope["companyNames"],
            "key": scope["key"],
            "region": scope["region"],
            "year": scope["year"],
        }
    else:
        sorted_scope = {
            "company": scope["company"],
            "companyName": scope["companyName"],
            "key": scope["key"],
            "region": scope["region"],
            "year": scope["year"],
        }
    payload = {
        "classifications": class_rows,
        "coverage": {
            "matchedRows": values[0] - values[4],
            "matchedSpending": c2e(values[1] - values[5]),
            "negativeRows": values[2],
            "rows": values[0],
            "spending": c2e(values[1]),
            "unresolvedRows": values[4],
            "unresolvedSpending": c2e(values[5]),
            "zeroRows": values[3],
        },
        "manufacturers": maker_rows,
        "schemaVersion": 1,
        "scope": sorted_scope,
        "territories": territories_rows,
    }
    return (_JSON_ENCODE(payload) + "\n").encode("utf-8")


def _fast_build_agg_region_bucket(
    rb: int,
) -> tuple[
    list[tuple[int, bytes, int, str]],
    dict[int, dict[str, list[int]]],
    dict[int, dict[tuple[None, str, str], list[int]]],
]:
    etl_runtime.disable_gc_in_worker()
    staging = Path(_FAST_STAGING_DIR)
    scopes = _FAST_SCOPES
    scope_by_key = _FAST_SCOPE_BY_KEY
    company_names = _FAST_COMPANY_NAMES
    company_totals = _FAST_COMPANY_TOTALS
    gz_fn = corpus.canonical_gzip
    sha256 = hashlib.sha256

    # Accumulate at company level first (by integer sid), then roll up company -> region -> year
    # once per unique key instead of 16x per prefix-group.
    comp_cnd_by_sid: dict[int, dict[str, list[int]]] = {}
    comp_maker_by_sid: dict[int, dict[tuple[None, str, str], list[int]]] = {}

    for grp in range(16):
        p = staging / f"agg_{grp}_{rb}.m"
        if not p.exists():
            continue
        with p.open("rb") as handle:
            cnd_list, maker_list = marshal.load(handle)
        p.unlink()
        for sid, cnd, v0, v1, v2, v3, v4, v5 in cnd_list:
            cm = comp_cnd_by_sid.get(sid)
            if cm is None:
                comp_cnd_by_sid[sid] = {cnd: [v0, v1, v2, v3, v4, v5]}
            else:
                cur = cm.get(cnd)
                if cur is None:
                    cm[cnd] = [v0, v1, v2, v3, v4, v5]
                else:
                    cur[0] += v0
                    cur[1] += v1
                    cur[2] += v2
                    cur[3] += v3
                    cur[4] += v4
                    cur[5] += v5
        for sid, mk_name, mk_role, v0, v1, v2, v3, v4, v5 in maker_list:
            mkey = (None, mk_name, mk_role)
            cm = comp_maker_by_sid.get(sid)
            if cm is None:
                comp_maker_by_sid[sid] = {mkey: [v0, v1, v2, v3, v4, v5]}
            else:
                cur = cm.get(mkey)
                if cur is None:
                    cm[mkey] = [v0, v1, v2, v3, v4, v5]
                else:
                    cur[0] += v0
                    cur[1] += v1
                    cur[2] += v2
                    cur[3] += v3
                    cur[4] += v4
                    cur[5] += v5

    reg_cnd: dict[tuple[int, str], dict[str, list[int]]] = {}
    yr_cnd: dict[int, dict[str, list[int]]] = {}
    reg_maker: dict[tuple[int, str], dict[tuple[None, str, str], list[int]]] = {}
    yr_maker: dict[int, dict[tuple[None, str, str], list[int]]] = {}

    results: list[tuple[int, bytes, int, str]] = []
    # Emit all company scopes and roll up into region scopes.
    for sid, cnd_groups in comp_cnd_by_sid.items():
        scope = scopes[sid]
        yr = scope["year"]
        reg = scope["region"]
        comp = scope["company"]
        maker_groups = comp_maker_by_sid[sid]
        raw = _fast_serialize_scope_payload(
            scope,
            company_totals[(yr, reg, comp)],
            [],
            _fast_agg_rows_sorted(cnd_groups),
            _fast_agg_rows_sorted(maker_groups),
        )
        compressed = gz_fn(raw)
        results.append((sid, compressed, len(raw), sha256(compressed).hexdigest()))

        rk = (yr, reg)
        rm = reg_cnd.get(rk)
        if rm is None:
            reg_cnd[rk] = {k: list(v) for k, v in cnd_groups.items()}
        else:
            for k, v in cnd_groups.items():
                cur = rm.get(k)
                if cur is None:
                    rm[k] = list(v)
                else:
                    cur[0] += v[0]
                    cur[1] += v[1]
                    cur[2] += v[2]
                    cur[3] += v[3]
                    cur[4] += v[4]
                    cur[5] += v[5]

        rmk = reg_maker.get(rk)
        if rmk is None:
            reg_maker[rk] = {k: list(v) for k, v in maker_groups.items()}
        else:
            for k, v in maker_groups.items():
                cur = rmk.get(k)
                if cur is None:
                    rmk[k] = list(v)
                else:
                    cur[0] += v[0]
                    cur[1] += v[1]
                    cur[2] += v[2]
                    cur[3] += v[3]
                    cur[4] += v[4]
                    cur[5] += v[5]

    # Emit all region scopes and roll up into year partials.
    for (yr, reg), cnd_groups in reg_cnd.items():
        idx = scope_by_key[(yr, reg, None)]
        scope = scopes[idx]
        maker_groups = reg_maker[(yr, reg)]
        reg_tot = [0, 0, 0, 0, 0, 0]
        terr: dict[str, list[int]] = {}
        for (cy, cr, cc), vals in company_totals.items():
            if cy == yr and cr == reg:
                terr[cc] = vals
                for i in range(6):
                    reg_tot[i] += vals[i]

        def make_labels(y: int, r: str):
            def labels(company: str) -> list[str]:
                names = company_names[(y, r, company)]
                return [] if names == {""} else sorted(names)
            return labels

        raw = _fast_serialize_scope_payload(
            scope,
            reg_tot,
            _fast_agg_rows_sorted(terr, make_labels(yr, reg)),
            _fast_agg_rows_sorted(cnd_groups),
            _fast_agg_rows_sorted(maker_groups),
        )
        compressed = gz_fn(raw)
        results.append((idx, compressed, len(raw), sha256(compressed).hexdigest()))

        ym = yr_cnd.get(yr)
        if ym is None:
            yr_cnd[yr] = {k: list(v) for k, v in cnd_groups.items()}
        else:
            for k, v in cnd_groups.items():
                cur = ym.get(k)
                if cur is None:
                    ym[k] = list(v)
                else:
                    cur[0] += v[0]
                    cur[1] += v[1]
                    cur[2] += v[2]
                    cur[3] += v[3]
                    cur[4] += v[4]
                    cur[5] += v[5]

        ymk = yr_maker.get(yr)
        if ymk is None:
            yr_maker[yr] = {k: list(v) for k, v in maker_groups.items()}
        else:
            for k, v in maker_groups.items():
                cur = ymk.get(k)
                if cur is None:
                    ymk[k] = list(v)
                else:
                    cur[0] += v[0]
                    cur[1] += v[1]
                    cur[2] += v[2]
                    cur[3] += v[3]
                    cur[4] += v[4]
                    cur[5] += v[5]

    return results, yr_cnd, yr_maker


def _fast_build_year_scope(
    args: tuple[int, dict, list[int], dict[str, list[int]], dict[str, list[int]], dict[tuple[None, str, str], list[int]]],
) -> tuple[int, bytes, int, str]:
    etl_runtime.disable_gc_in_worker()
    idx, scope, yr_tot, terr, cnd_groups, maker_groups = args
    raw = _fast_serialize_scope_payload(
        scope,
        yr_tot,
        _fast_agg_rows_sorted(terr),
        _fast_agg_rows_sorted(cnd_groups),
        _fast_agg_rows_sorted(maker_groups),
    )
    compressed = corpus.canonical_gzip(raw)
    return idx, compressed, len(raw), hashlib.sha256(compressed).hexdigest()


def _verify_part_sequence(
    dataset: str,
    checks: list[tuple[int, int, int]],
    expected_public_rows: int,
) -> None:
    checks.sort(key=lambda item: item[0])
    running = 0
    for _part_idx, first_sr, count in checks:
        if count == 0:
            continue
        if first_sr != running + 1:
            raise IndexError(f"Ordine o forma delle righe non valida: {dataset}")
        running += count
    if running != expected_public_rows:
        raise IndexError(f"Riconciliazione delle righe fallita: {dataset}")


def _clear_fast_globals() -> None:
    global _FAST_DEVICE_KEYS, _FAST_DEVICES_BY_REF, _FAST_SCOPE_IDS, _FAST_SEARCH_RAW
    global _FAST_SCOPES, _FAST_SCOPE_BY_KEY, _FAST_COMPANY_NAMES, _FAST_COMPANY_TOTALS
    global _FAST_REGION_BUCKET
    _FAST_DEVICE_KEYS = set()
    _FAST_DEVICES_BY_REF = {}
    _FAST_SCOPE_IDS = {}
    _FAST_REGION_BUCKET = {}
    _FAST_SEARCH_RAW = b""
    _FAST_SCOPES = []
    _FAST_SCOPE_BY_KEY = {}
    _FAST_COMPANY_NAMES = {}
    _FAST_COMPANY_TOTALS = {}


def build(destination: Path, *, show_timings: bool = False) -> None:
    global _FAST_DEVICE_KEYS, _FAST_DEVICES_BY_REF, _FAST_SCOPE_IDS, _FAST_STAGING_DIR
    global _FAST_ARTIFACT_DIR, _FAST_SPEND_WORKERS, _FAST_SEARCH_RAW, _FAST_SCOPES
    global _FAST_SCOPE_BY_KEY, _FAST_COMPANY_NAMES, _FAST_COMPANY_TOTALS
    global _FAST_REGION_BUCKET, _FAST_YEARS, _FAST_SPENDING_JSON, _FAST_NUM_RB

    def phase(label: str, operation, *args):
        if show_timings:
            print(f"[start] Medical device index: {label}", flush=True)
        started = time.perf_counter()
        try:
            result = operation(*args)
        except Exception:
            if show_timings:
                print(f"[fail] Medical device index: {label} ({time.perf_counter() - started:.2f}s)", flush=True)
            raise
        if show_timings:
            print(f"[ok] Medical device index: {label} ({time.perf_counter() - started:.2f}s)", flush=True)
        return result

    proof, spec, spec_sha = phase("load contract", load_contract)
    if shutil.disk_usage(destination.parent).free < MAX_TEMP_DB_BYTES:
        raise IndexError("Spazio insufficiente per la derivazione dell'indice")

    # Validate all dataset receipts and enumerate part files upfront.
    receipts: dict[str, dict] = {}
    receipt_sha: dict[str, str] = {}
    dataset_parts: dict[str, list[tuple[str, str, str | None]]] = {}
    artifact_sha_map = proof["artifactSha256"]
    for dataset in DATASETS:
        receipt_path = RECEIPTS / f"{dataset}.receipt.json"
        r_bytes = receipt_path.read_bytes()
        r_sha = hashlib.sha256(r_bytes).hexdigest()
        receipt = json.loads(r_bytes)
        expected_receipt = artifact_sha_map.get(receipt_path.relative_to(ROOT).as_posix())
        if expected_receipt != r_sha or receipt.get("datasetId") != dataset:
            raise IndexError(f"Ricevuta del corpus non valida: {dataset}")
        paths = sorted(ROWS.glob(f"{dataset}.part-*.jsonl.gz"))
        if not paths:
            raise IndexError(f"Partizioni del corpus assenti: {dataset}")
        receipts[dataset] = receipt
        receipt_sha[dataset] = r_sha
        dataset_parts[dataset] = [
            (str(p), p.relative_to(ROOT).as_posix(), artifact_sha_map.get(p.relative_to(ROOT).as_posix()))
            for p in paths
        ]

    workers = etl_runtime.default_workers()
    use_fork = workers > 1 and etl_runtime.can_fork()
    years_tuple = tuple(int(ds.rsplit("-", 1)[1]) for ds in SPENDING)
    _FAST_YEARS = years_tuple
    _FAST_SPENDING_JSON = tuple(_JSON_ENCODE(ds) for ds in SPENDING)

    with tempfile.TemporaryDirectory(prefix=".medical-device-index-", dir=destination.parent) as directory:
        staging = Path(directory)
        artifact_dir = staging / "artifact"
        artifact_dir.mkdir(parents=True)
        _FAST_STAGING_DIR = str(staging)
        _FAST_ARTIFACT_DIR = str(artifact_dir)

        try:
            # Stage 1: Spending ingestion + 4 parallel spending rowsSha256 tasks
            # (bdrdm rowsSha256 runs overlapped inside Stage 2 so Phase 1 never stalls on 2.08 GB bdrdm).
            def run_stage1():
                all_spend_parts: list[tuple[int, int, str, str, str | None]] = []
                for ds_idx, dataset in enumerate(SPENDING):
                    for part_idx, (p_str, rel, exp_sha) in enumerate(dataset_parts[dataset]):
                        all_spend_parts.append((ds_idx, part_idx, p_str, rel, exp_sha))

                n_spend_workers = max(1, workers - 4) if use_fork else 1
                spend_chunks = etl_runtime.split_evenly(all_spend_parts, n_spend_workers)
                n_spend_workers = len(spend_chunks)
                spend_hash_tasks = [
                    (ds, receipts[ds]["rowsSha256"], dataset_parts[ds], 1)
                    for ds in SPENDING
                ]

                if use_fork:
                    with etl_runtime.fork_pool(n_spend_workers + len(spend_hash_tasks)) as pool:
                        f_hashes = [
                            pool.apply_async(_fast_verify_one_dataset_sha, (t,))
                            for t in spend_hash_tasks
                        ]
                        f_spends = [
                            pool.apply_async(_fast_ingest_spending_worker, ((wid, chunk),))
                            for wid, chunk in enumerate(spend_chunks)
                        ]
                        spend_results = [f.get() for f in f_spends]
                        for fh in f_hashes:
                            fh.get()
                else:
                    spend_results = [_fast_ingest_spending_worker((0, spend_chunks[0]))]
                    for t in spend_hash_tasks:
                        _fast_verify_one_dataset_sha(t)

                checks_by_ds: list[list[tuple[int, int, int]]] = [[] for _ in SPENDING]
                yearly: dict[int, dict[str, int]] = {
                    y: {"rows": 0, "cents": 0, "negativeRows": 0, "zeroRows": 0}
                    for y in years_tuple
                }
                device_keys: set[tuple[str, str]] = set()
                scope_names: dict[tuple[int, str, str], set[str]] = {}
                total_spool_bytes = 0

                for part_checks, part_yearly, keys_list, part_scope_names, bw in spend_results:
                    total_spool_bytes += bw
                    for ds_idx, part_idx, first_sr, count in part_checks:
                        checks_by_ds[ds_idx].append((part_idx, first_sr, count))
                    for y, vals in part_yearly.items():
                        yt = yearly[y]
                        yt["rows"] += vals[0]
                        yt["cents"] += vals[1]
                        yt["negativeRows"] += vals[2]
                        yt["zeroRows"] += vals[3]
                    device_keys.update(keys_list)
                    for sn_key, sn_set in part_scope_names.items():
                        existing = scope_names.get(sn_key)
                        if existing is None:
                            scope_names[sn_key] = set(sn_set)
                        else:
                            existing.update(sn_set)

                if total_spool_bytes > MAX_TEMP_DB_BYTES:
                    raise IndexError("Database temporaneo oltre il budget dichiarato")

                for ds_idx, dataset in enumerate(SPENDING):
                    _verify_part_sequence(
                        dataset,
                        checks_by_ds[ds_idx],
                        receipts[dataset]["publication"]["publicRows"],
                    )
                    year = years_tuple[ds_idx]
                    totals = yearly[year]
                    expected = spec["spendingReleases"][str(year)]["expected"]
                    if (
                        totals["rows"] != expected["rows"]
                        or cents_to_euro(totals["cents"]) != expected["totalEuroExact"]
                        or totals["negativeRows"] != expected["negativeAmounts"]
                        or totals["zeroRows"] != expected["zeroAmounts"]
                    ):
                        raise IndexError(f"Totali della spesa non riconciliati: {year}")

                return n_spend_workers, yearly, device_keys, scope_names

            n_spend_workers, yearly, device_keys, scope_names = phase("load spending", run_stage1)
            _FAST_SPEND_WORKERS = n_spend_workers
            _FAST_DEVICE_KEYS = device_keys

            # Stage 2: Parallel BD/RDM registry join overlapped with bdrdm rowsSha256 verification.
            def run_stage2():
                bdrdm_items = [
                    (part_idx, p_str, rel, exp_sha)
                    for part_idx, (p_str, rel, exp_sha) in enumerate(dataset_parts[REGISTRY])
                ]
                bdrdm_hash_task = (REGISTRY, receipts[REGISTRY]["rowsSha256"], dataset_parts[REGISTRY], 3)
                if use_fork:
                    n_reg_workers = max(1, workers - 1)
                    chunks = etl_runtime.split_evenly(bdrdm_items, n_reg_workers)
                    with etl_runtime.fork_pool(len(chunks) + 1) as pool:
                        f_hash = pool.apply_async(_fast_verify_one_dataset_sha, (bdrdm_hash_task,))
                        f_regs = [pool.apply_async(_fast_join_registry_worker, (ch,)) for ch in chunks]
                        reg_results = [f.get() for f in f_regs]
                        f_hash.get()
                else:
                    _fast_verify_one_dataset_sha(bdrdm_hash_task)
                    reg_results = [_fast_join_registry_worker(bdrdm_items)]

                reg_checks: list[tuple[int, int, int]] = []
                matched_by_key: dict[tuple[str, str], tuple] = {}
                matched_count = 0
                for part_checks, part_matched in reg_results:
                    reg_checks.extend(part_checks)
                    for rec in part_matched:
                        key = (rec[0], rec[1])
                        matched_by_key[key] = rec[2:]
                        matched_count += 1

                _verify_part_sequence(
                    REGISTRY,
                    reg_checks,
                    receipts[REGISTRY]["publication"]["publicRows"],
                )
                if matched_count != len(matched_by_key):
                    raise IndexError("Join BD/RDM non univoco")

                devices_by_ref: dict[str, tuple] = {}
                sha256 = hashlib.sha256
                empty_meta = (None, None, None, None, None, None, None)
                for kind, number in device_keys:
                    ref = "dm-" + sha256(f"{kind}\0{number}".encode()).hexdigest()[:20]
                    meta_vals = matched_by_key.get((kind, number), empty_meta)
                    devices_by_ref[ref] = (kind, number, *meta_vals)

                return matched_count, devices_by_ref

            matched, devices_by_ref = phase("join registry", run_stage2)
            _FAST_DEVICES_BY_REF = devices_by_ref

            # Build scope inventory and balanced (year, region) bucket assignment.
            scopes: list[dict] = []
            scope_ids_tuple: dict[tuple[int, str, str], int] = {}
            scope_by_key: dict[tuple, int] = {}
            by_year_reg: dict[int, dict[str, list[str]]] = {}
            for yr, reg, comp in scope_names:
                by_year_reg.setdefault(yr, {}).setdefault(reg, []).append(comp)
            yr_reg_pairs: list[tuple[int, str]] = []
            for yr in sorted(by_year_reg):
                scope_by_key[(yr, None, None)] = len(scopes)
                scopes.append({"key": str(yr), "year": yr, "region": None, "company": None, "companyName": None})
                regs = by_year_reg[yr]
                for reg in sorted(regs):
                    yr_reg_pairs.append((yr, reg))
                    scope_by_key[(yr, reg, None)] = len(scopes)
                    scopes.append({"key": f"{yr}:{reg}", "year": yr, "region": reg, "company": None, "companyName": None})
                    for comp in sorted(regs[reg]):
                        labels = sorted(scope_names[(yr, reg, comp)])
                        idx = len(scopes)
                        scope_ids_tuple[(yr, reg, comp)] = idx
                        scope_by_key[(yr, reg, comp)] = idx
                        scopes.append({
                            "key": f"{yr}:{reg}:{comp}",
                            "year": yr,
                            "region": reg,
                            "company": comp,
                            "companyName": labels[0] if len(labels) == 1 else None,
                            "companyNames": labels,
                        })
            # LPT bin-pack (year, region) pairs by company count across (workers - 1) buckets
            # so aggregate work completes in a single balanced wave alongside search.jsonl.gz.
            num_rb = min(max(1, workers - 1), max(1, len(yr_reg_pairs)))
            rb_loads = [0] * num_rb
            region_bucket: dict[tuple[int, str], int] = {}
            for pair in sorted(yr_reg_pairs, key=lambda p: len(by_year_reg[p[0]][p[1]]), reverse=True):
                rb_idx = min(range(num_rb), key=rb_loads.__getitem__)
                region_bucket[pair] = rb_idx
                rb_loads[rb_idx] += len(by_year_reg[pair[0]][pair[1]]) + 2
            _FAST_NUM_RB = num_rb
            _FAST_REGION_BUCKET = region_bucket
            _FAST_SCOPE_IDS = scope_ids_tuple
            _FAST_SCOPES = scopes
            _FAST_SCOPE_BY_KEY = scope_by_key
            _FAST_COMPANY_NAMES = scope_names

            # Stage 3: Group, verify join, serialize & compress all artifacts in parallel.
            def run_stage3():
                checkpoint = time.perf_counter()

                def report(label: str) -> None:
                    nonlocal checkpoint
                    now = time.perf_counter()
                    if show_timings:
                        print(f"[ok] Medical device artifact: {label} ({now - checkpoint:.2f}s)", flush=True)
                    checkpoint = now

                if use_fork:
                    with etl_runtime.fork_pool(min(16, workers)) as pool:
                        grp_results = pool.map(_fast_group_search_and_details_worker, range(16))
                else:
                    grp_results = [_fast_group_search_and_details_worker(g) for g in range(16)]
                grp_results.sort(key=lambda item: item[0])

                total_join_cov: dict[int, list[int]] = {y: [0, 0, 0] for y in years_tuple}
                company_totals_map: dict[tuple[int, str, str], list[int]] = {}
                search_parts: list[bytes] = []
                detail_group_metas: list[list[tuple[str, int, int, str, int, int]]] = []

                for _g, s_bytes, j_cov, part_comp_totals, d_meta in grp_results:
                    search_parts.append(s_bytes)
                    detail_group_metas.append(d_meta)
                    for y, vals in j_cov.items():
                        tjc = total_join_cov[y]
                        tjc[0] += vals[0]
                        tjc[1] += vals[1]
                        tjc[2] += vals[2]
                    for ck, vals in part_comp_totals.items():
                        cur = company_totals_map.get(ck)
                        if cur is None:
                            company_totals_map[ck] = list(vals)
                        else:
                            for i in range(6):
                                cur[i] += vals[i]

                for yr in sorted(years_tuple):
                    matched_rows, unresolved_rows, unresolved_cents = total_join_cov[yr]
                    expected = spec["spendingReleases"][str(yr)]["expected"]
                    if (
                        matched_rows != expected["matchedRows"]
                        or unresolved_rows != expected["unresolvedRows"]
                        or cents_to_euro(unresolved_cents) != expected["unresolvedEuroExact"]
                    ):
                        raise IndexError(f"Copertura del join non riconciliata: {yr}")

                search_raw = b"".join(search_parts)
                search_parts.clear()
                report("details, search raw and join verification")

                global _FAST_SEARCH_RAW, _FAST_COMPANY_TOTALS
                _FAST_SEARCH_RAW = search_raw
                _FAST_COMPANY_TOTALS = company_totals_map

                agg_by_idx: list[tuple[bytes, int, str] | None] = [None] * len(scopes)

                def build_year_tasks(agg_rb_results):
                    yr_cnd_all: dict[int, dict[str, list[int]]] = {y: {} for y in years_tuple}
                    yr_maker_all: dict[int, dict[tuple[None, str, str], list[int]]] = {y: {} for y in years_tuple}
                    for rb_entries, part_yr_cnd, part_yr_maker in agg_rb_results:
                        for idx, comp_bytes, raw_len, bsha in rb_entries:
                            agg_by_idx[idx] = (comp_bytes, raw_len, bsha)
                        for y, cnd_map in part_yr_cnd.items():
                            dst = yr_cnd_all[y]
                            for k, v in cnd_map.items():
                                cur = dst.get(k)
                                if cur is None:
                                    dst[k] = list(v)
                                else:
                                    for i in range(6):
                                        cur[i] += v[i]
                        for y, mk_map in part_yr_maker.items():
                            dst = yr_maker_all[y]
                            for k, v in mk_map.items():
                                cur = dst.get(k)
                                if cur is None:
                                    dst[k] = list(v)
                                else:
                                    for i in range(6):
                                        cur[i] += v[i]
                    year_tasks = []
                    for y in sorted(years_tuple):
                        yr_tot = [0, 0, 0, 0, 0, 0]
                        terr: dict[str, list[int]] = {}
                        for (cy, cr, _cc), vals in company_totals_map.items():
                            if cy == y:
                                for i in range(6):
                                    yr_tot[i] += vals[i]
                                cur = terr.get(cr)
                                if cur is None:
                                    terr[cr] = list(vals)
                                else:
                                    for i in range(6):
                                        cur[i] += vals[i]
                        idx = scope_by_key[(y, None, None)]
                        year_tasks.append((idx, scopes[idx], yr_tot, terr, yr_cnd_all[y], yr_maker_all[y]))
                    return year_tasks

                if use_fork:
                    with etl_runtime.fork_pool(workers) as pool:
                        f_search = pool.apply_async(_fast_compress_search)
                        f_aggs = [pool.apply_async(_fast_build_agg_region_bucket, (rb,)) for rb in range(num_rb)]
                        agg_rb_results = [f.get() for f in f_aggs]
                        year_tasks = build_year_tasks(agg_rb_results)
                        f_years = [pool.apply_async(_fast_build_year_scope, (t,)) for t in year_tasks]
                        for idx, comp_bytes, raw_len, bsha in (f.get() for f in f_years):
                            agg_by_idx[idx] = (comp_bytes, raw_len, bsha)
                        search_bytes, search_sha = f_search.get()
                else:
                    search_bytes, search_sha = _fast_compress_search()
                    agg_rb_results = [_fast_build_agg_region_bucket(rb) for rb in range(num_rb)]
                    year_tasks = build_year_tasks(agg_rb_results)
                    for idx, comp_bytes, raw_len, bsha in (_fast_build_year_scope(t) for t in year_tasks):
                        agg_by_idx[idx] = (comp_bytes, raw_len, bsha)

                # Stitch details.jsonl.gz from the 16 prefix-group binaries.
                detail_blocks: list[dict] = []
                detail_digest = hashlib.sha256()
                detail_offset = 0
                with (artifact_dir / "details.jsonl.gz").open("wb") as out_det:
                    for g in range(16):
                        bin_path = staging / f"det_{g:x}.bin"
                        data = bin_path.read_bytes()
                        bin_path.unlink()
                        out_det.write(data)
                        detail_digest.update(data)
                        for prefix, blen, raw_len, bsha, rec_cnt, fact_cnt in detail_group_metas[g]:
                            detail_blocks.append({
                                "key": prefix,
                                "offset": detail_offset,
                                "bytes": blen,
                                "rawBytes": raw_len,
                                "sha256": bsha,
                                "records": rec_cnt,
                                "facts": fact_cnt,
                            })
                            detail_offset += blen

                # Stitch aggregates.json.gz in exact scope order.
                scope_blocks: list[dict] = []
                scope_digest = hashlib.sha256()
                scope_offset = 0
                with (artifact_dir / "aggregates.json.gz").open("wb") as out_agg:
                    for idx, scope in enumerate(scopes):
                        entry = agg_by_idx[idx]
                        assert entry is not None
                        comp_bytes, raw_len, bsha = entry
                        out_agg.write(comp_bytes)
                        scope_digest.update(comp_bytes)
                        scope_blocks.append({
                            "key": scope["key"],
                            "offset": scope_offset,
                            "bytes": len(comp_bytes),
                            "rawBytes": raw_len,
                            "sha256": bsha,
                        })
                        scope_offset += len(comp_bytes)
                report("compressed artifacts")

                device_count = len(devices_by_ref)
                fact_count = sum(vals["rows"] for vals in yearly.values())
                meta = {
                    "schemaVersion": 1,
                    "dataset": "salute-spesa-dispositivi-index",
                    "distributionKind": "derived-corpus-search-and-aggregate-index",
                    "registrySnapshotDate": spec["registry"]["referenceDate"],
                    "sourceSpecSha256": spec_sha,
                    "sourceReceiptSha256": receipt_sha,
                    "coverage": {
                        "devicesWithSpending": device_count,
                        "matchedDevices": matched,
                        "unresolvedDevices": device_count - matched,
                        "facts": fact_count,
                        "years": {
                            str(year): {**values, "spending": cents_to_euro(values["cents"])}
                            for year, values in yearly.items()
                        },
                    },
                    "contract": {
                        "money": "integer cents derived from exact source decimals; negative adjustments retained",
                        "deviceKey": ["type", "number"],
                        "companyKey": ["year", "region", "company"],
                        "manufacturerRole": "current BD/RDM snapshot; not supplier, payee or historical attribution",
                        "unresolved": "retained in facts, coverage and aggregate null manufacturer group",
                    },
                    "search": {
                        "path": "search.jsonl.gz",
                        "bytes": search_bytes,
                        "rawBytes": len(search_raw),
                        "sha256": search_sha,
                        "records": device_count,
                    },
                    "details": {
                        "path": "details.jsonl.gz",
                        "bytes": detail_offset,
                        "sha256": detail_digest.hexdigest(),
                        "blocks": detail_blocks,
                    },
                    "aggregates": {
                        "path": "aggregates.json.gz",
                        "bytes": scope_offset,
                        "sha256": scope_digest.hexdigest(),
                        "scopes": [
                            {**scope, **block}
                            for scope, block in zip(scopes, scope_blocks, strict=True)
                        ],
                    },
                }
                (artifact_dir / "meta.json").write_bytes(corpus.canonical_json(meta))
                report("metadata")

            phase("build artifacts", run_stage3)
        finally:
            _clear_fast_globals()

        if destination.exists():
            shutil.rmtree(destination)
        artifact_dir.rename(destination)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.check:
        with tempfile.TemporaryDirectory(prefix="medical-device-index-check-") as directory:
            candidate = Path(directory) / "artifact"
            build(candidate, show_timings=True)
            started = time.perf_counter()
            print("[start] Medical device index: compare committed artifacts", flush=True)
            try:
                compare_directories(candidate, OUTPUT)
            except Exception:
                print(f"[fail] Medical device index: compare committed artifacts ({time.perf_counter() - started:.2f}s)", flush=True)
                raise
            print(f"[ok] Medical device index: compare committed artifacts ({time.perf_counter() - started:.2f}s)", flush=True)
    else:
        build(OUTPUT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
