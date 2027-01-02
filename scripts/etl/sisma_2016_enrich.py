#!/usr/bin/env python3
"""Download and derive enrichment sources for sisma 2016 (network + PNRR slice).

Writes pinned fixtures under tests/fixtures/sisma-2016/ and logs probe errors.
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import io
import json
import re
import ssl
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / "tests/fixtures/sisma-2016"
ROWS = ROOT / "src/data/generated/integrated/rows"
PNRR_PARTS = "pnrr-progetti.part-*.jsonl.gz"
UA = "DoveVannoINostriSoldi-ETL/1.0 (+https://www.dovevannoinostrisoldi.com)"

ONDATA_ASSETS = {
    "riscontro_action_aid.csv": "https://raw.githubusercontent.com/ondata/liberiamoli-tutti/main/dati_ricostruzione/data/17/riscontro_action_aid.csv",
}

PROBE_URLS = {
    "anac_bdncp_cig_zip": "https://dati.anticorruzione.it/opendata/download/dataset/cig/filesystem/cig_csv.zip",
    "anac_aggiudicazioni_zip": "https://dati.anticorruzione.it/opendata/download/dataset/aggiudicazioni/filesystem/aggiudicazioni_csv.zip",
    "opencoesione_api": "https://opencoesione.gov.it/it/api/progetti/?limit=1",
    "opencoesione_export": "https://opencoesione.gov.it/it/opendata/dataset/progetti-2021/export/zip",
    "italiadomani_pnrr": "https://www.italiadomani.gov.it/content/dam/sogei-ng/opendata/PNRR_Progetti.csv",
    "rna_incentivitalia": "https://www.incentivitalia.gov.it/open-data/",
    "protezione_civile_placeholder": "https://www.protezionecivile.gov.it/documents/dpc.open_data/ricostruzione_sisma.csv",
}


def sha256_path(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def probe(url: str, *, method: str = "HEAD") -> dict[str, object]:
    request = urllib.request.Request(url, method=method, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return {
                "ok": True,
                "status": getattr(response, "status", 200),
                "contentType": response.headers.get("content-type"),
                "contentLength": response.headers.get("content-length"),
            }
    except urllib.error.HTTPError as error:
        return {"ok": False, "error": f"HTTPError {error.code}: {error.reason}"}
    except urllib.error.URLError as error:
        return {"ok": False, "error": f"URLError: {error.reason}"}
    except ssl.SSLError as error:
        return {"ok": False, "error": f"SSLError: {error}"}
    except TimeoutError:
        return {"ok": False, "error": "TimeoutError"}


def download(url: str, dest: Path) -> dict[str, object]:
    dest.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=900) as response, dest.open("wb") as out:
        out.write(response.read())
    return {"bytes": dest.stat().st_size, "sha256": sha256_path(dest)}


def cratere_comune_codes() -> set[str]:
    codes: set[str] = set()
    for relative in (
        "cleaned/pubblica_opere_2026.csv",
        "cleaned/privata_per_comune_2026.csv",
    ):
        path = FIXTURE / relative
        for row in csv.DictReader(path.open(encoding="utf-8")):
            for key, value in row.items():
                if "istat" in key.lower() and value and value.strip():
                    codes.add(value.strip().zfill(6))
                    break
            for value in row.values():
                if value and re.fullmatch(r"\d{6}", value.strip()):
                    codes.add(value.strip())
    return codes


def localization_hits(cells: dict[str, str], codes: set[str]) -> bool:
    try:
        locations = json.loads(cells.get("Localizzazioni") or "[]")
    except json.JSONDecodeError:
        return False
    for item in locations:
        if not isinstance(item, list) or len(item) < 5:
            continue
        key = f"{str(item[2]).zfill(3)}{str(item[4]).zfill(3)}"
        if key in codes:
            return True
    return False


def build_pnrr_cratere_fixture(dest: Path) -> dict[str, object]:
    codes = cratere_comune_codes()
    headers = [
        "CUP",
        "Codice Locale Progetto",
        "Codice Univoco Submisura",
        "Missione",
        "Componente",
        "Titolo Progetto",
        "Soggetto Attuatore",
        "Finanziamento PNRR (euro)",
        "Finanziamento Totale (euro)",
        "Stato Avanzamento Progetto",
        "Localizzazioni",
        "URL progetti",
    ]
    body: list[list[str]] = []
    for part in sorted(ROWS.glob(PNRR_PARTS)):
        with gzip.open(part, "rt", encoding="utf-8") as handle:
            for line in handle:
                cells = json.loads(line)["cells"]
                if not localization_hits(cells, codes):
                    continue
                body.append(
                    [
                        cells.get("CUP") or "",
                        cells.get("Codice Locale Progetto") or "",
                        cells.get("Codice Univoco Submisura") or "",
                        cells.get("Missione") or "",
                        cells.get("Componente") or "",
                        cells.get("Titolo Progetto") or "",
                        cells.get("Soggetto Attuatore") or "",
                        (cells.get("Finanziamento PNRR") or "").replace(",", "."),
                        (cells.get("Finanziamento Totale") or "").replace(",", "."),
                        cells.get("Stato Avanzamento Progetto") or "",
                        cells.get("Localizzazioni") or "",
                        cells.get("URL progetti") or "",
                    ]
                )
    buffer = io.StringIO(newline="")
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(headers)
    writer.writerows(body)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(buffer.getvalue(), encoding="utf-8")
    return {"rows": len(body), "bytes": dest.stat().st_size, "sha256": sha256_path(dest), "cratereCodes": len(codes)}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--probe-sources", action="store_true")
    parser.add_argument("--fetch-ondata", action="store_true")
    parser.add_argument("--write-pnrr-cratere-fixture", action="store_true")
    args = parser.parse_args()
    if not any(vars(args).values()):
        parser.error("specificare un'azione")

    if args.probe_sources:
        report = {name: probe(url) for name, url in PROBE_URLS.items()}
        print(json.dumps(report, ensure_ascii=False, indent=2))
    if args.fetch_ondata:
        for name, url in ONDATA_ASSETS.items():
            meta = download(url, FIXTURE / "ondata" / name)
            print(json.dumps({"asset": name, **meta}, ensure_ascii=False))
    if args.write_pnrr_cratere_fixture:
        meta = build_pnrr_cratere_fixture(FIXTURE / "derived/pnrr_progetti_cratere.csv")
        print(json.dumps(meta, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())