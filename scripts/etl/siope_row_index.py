#!/usr/bin/env python3
"""Build the proof-bound row-position index for non-municipal SIOPE chunks."""

import gzip
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = ROOT / "src/data/generated/integrated/catalog.json"
PROOF_PATH = ROOT / "data/source-ledger/dataset-proof.json"
OUTPUT_PATH = ROOT / "src/data/generated/siope-nonmunicipal-row-index.json"
DATASET_IDS = [
    "siope-uscite-asl",
    "siope-uscite-province",
    "siope-uscite-regioni",
    "siope-uscite-citta-metropolitane",
]


def canonical_json(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n"


def chunk_name(dataset_id, ordinal):
    return f"{dataset_id}.part-{ordinal:05d}.jsonl.gz"


def build_index():
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    proof = json.loads(PROOF_PATH.read_text(encoding="utf-8"))
    artifact_hashes = proof["artifactSha256"]
    datasets = {}

    for dataset_id in DATASET_IDS:
        entry = next((item for item in catalog["datasets"] if item["id"] == dataset_id), None)
        if entry is None:
            raise ValueError(f"Dataset assente dal catalogo: {dataset_id}")
        public_rows = entry["publicRows"]
        chunk_count = (public_rows + 999) // 1000
        entities = {}
        row_number = 0
        current_year = None
        seen_in_year = set()
        chunk_hashes = []

        for ordinal in range(chunk_count):
            name = chunk_name(dataset_id, ordinal)
            relative = f"src/data/generated/integrated/rows/{name}"
            path = ROOT / relative
            compressed = path.read_bytes()
            digest = hashlib.sha256(compressed).hexdigest()
            if artifact_hashes.get(relative) != digest:
                raise ValueError(f"Hash chunk divergente dalla prova: {relative}")
            chunk_hashes.append(digest)
            for raw_line in gzip.decompress(compressed).decode("utf-8").splitlines():
                row = json.loads(raw_line)
                row_number += 1
                if row["sourceRow"] != row_number:
                    raise ValueError(f"sourceRow non sequenziale in {dataset_id}: {row['sourceRow']} != {row_number}")
                cells = row["cells"]
                year = cells["year"]
                key = (
                    cells.get("codiceIpa", ""),
                    cells.get("taxCode", ""),
                    cells.get("entityName", ""),
                    cells.get("region", ""),
                )
                if year != current_year:
                    if current_year is not None and int(year) < int(current_year):
                        raise ValueError(f"Anni non ordinati in {dataset_id}: {current_year} -> {year}")
                    current_year = year
                    seen_in_year = set()

                entity = entities.get(key)
                if key not in seen_in_year:
                    seen_in_year.add(key)
                    entity = entities.setdefault(key, {
                        "codiceIpa": key[0],
                        "taxCode": key[1],
                        "entityName": key[2],
                        "region": key[3],
                        "ranges": [],
                    })
                    entity["ranges"].append({"year": year, "first": row_number, "last": row_number})
                else:
                    current_range = entity["ranges"][-1]
                    if current_range["year"] != year or current_range["last"] != row_number - 1:
                        raise ValueError(f"Righe ente non contigue in {dataset_id}: {key} anno {year} riga {row_number}")
                    current_range["last"] = row_number

        if row_number != public_rows:
            raise ValueError(f"Righe osservate diverse dal catalogo in {dataset_id}: {row_number} != {public_rows}")
        covered = sum(item["last"] - item["first"] + 1 for entity in entities.values() for item in entity["ranges"])
        if covered != public_rows:
            raise ValueError(f"Copertura indice incompleta in {dataset_id}: {covered} != {public_rows}")

        datasets[dataset_id] = {
            "publicRows": public_rows,
            "receiptSha256": entry["receiptSha256"],
            "chunkSha256": chunk_hashes,
            "entities": sorted(entities.values(), key=lambda item: item["ranges"][0]["first"]),
        }

    return {
        "schemaVersion": 1,
        "datasets": datasets,
    }


def validate_committed_index():
    rendered = canonical_json(build_index())
    if not OUTPUT_PATH.exists() or OUTPUT_PATH.read_text(encoding="utf-8") != rendered:
        raise ValueError("Indice righe SIOPE non aggiornato: eseguire scripts/etl/siope_row_index.py")


def main():
    if "--check" in sys.argv:
        try:
            validate_committed_index()
        except ValueError as error:
            raise SystemExit(str(error)) from error
        return
    OUTPUT_PATH.write_text(canonical_json(build_index()), encoding="utf-8")


if __name__ == "__main__":
    main()
