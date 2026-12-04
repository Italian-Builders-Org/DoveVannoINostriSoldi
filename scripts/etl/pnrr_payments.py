#!/usr/bin/env python3
"""Join the pinned Italia Domani project payments to the national PNRR catalog, offline.

The payments CSV shares the catalog key (CUP, Codice Locale Progetto, Codice
Univoco Submisura) and extraction date. Each catalog registration gets one
entry, in corpus order: [financing PNRR, financing total, payment PNRR,
payment total] in integer cents. A registration absent from the payments file
keeps null payments (missing is not zero). Payment rows without a catalog
registration are counted and totalled, never attached elsewhere.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
from datetime import datetime
from pathlib import Path

import integrated_curated_datasets as corpus
from pnrr_projects import DATASET as PROJECTS_DATASET, public_rows

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / 'scripts/etl/specs/pnrr-payments.source.json'
INDEX_DIR = ROOT / 'src/data/generated/pnrr-projects-index'
INDEX_PATH = INDEX_DIR / 'payments.json.gz'
META_PATH = INDEX_DIR / 'payments-meta.json'
CSV = 'PNRR_Pagamenti_di_Progetto.csv'
METADATA = 'PNRR_Pagamenti_di_Progetto_Metadati.zip'
HEADERS = [
    'Codice Univoco Submisura', 'Descrizione Submisura', 'CUP', 'Codice Locale Progetto',
    'Finanziamento Totale', 'Finanziamento PNRR', 'Pagamento Totale', 'Pagamento PNRR',
    'Pagamento - Stato', 'Pagamento Stato - Bilancio', 'Pagamento Stato - FOI',
    'Pagamento Prosecuzione Opere Pubbliche - FPOP', 'Pagamento UE (Diverso da PNRR)',
    'Pagamento Regione', 'Pagamento Provincia', 'Pagamento Comune', 'Pagamento Altro Pubblico',
    'Pagamento Privato', 'Pagamento da Reperire', 'Pagamento PNC', 'Pagamento Altri Fondi',
    'Data di Estrazione',
]
AMOUNT = re.compile(r'\d+(?:,\d{1,2})?')
PLACEHOLDERS = {('N/A', 'N/A', 'M1C2I1.01.00'), ('N/A2', 'N/A2', 'M2C3I2.01.00')}


class SourceError(ValueError):
    pass


def cents(value: str, *, required: bool) -> int | None:
    """Exact euro decimal with comma and at most two digits, as integer cents."""
    if value == '' and not required:
        return None
    if not AMOUNT.fullmatch(value):
        raise SourceError(f'Importo non decimale esatto: {value!r}')
    euros, _, fraction = value.partition(',')
    return int(euros) * 100 + int(fraction.ljust(2, '0') or 0)


def identity(row: dict) -> tuple[str, str, str]:
    return row['CUP'], row['Codice Locale Progetto'], row['Codice Univoco Submisura']


def verify_asset(path: Path, asset: dict, label: str) -> None:
    digest = hashlib.sha256()
    with path.open('rb') as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b''): digest.update(block)
    if path.stat().st_size != asset['bytes'] or digest.hexdigest() != asset['sha256']:
        raise SourceError(f'{label} divergenti dal lock: {path.name}')


def read_payments(input_dir: Path, spec: dict) -> list[dict]:
    if spec['license'] != 'CC-BY-4.0' or spec['joinedDatasetId'] != PROJECTS_DATASET:
        raise SourceError('Licenza o dataset collegato divergente')
    for name, asset in spec['assets'].items():
        if asset['url'] != 'https://www.italiadomani.gov.it/content/dam/sogei-ng/opendata/' + name:
            raise SourceError('URL ufficiale divergente')
    verify_asset(input_dir / METADATA, spec['assets'][METADATA], 'Metadati')
    verify_asset(input_dir / CSV, spec['assets'][CSV], 'Hash/byte sorgente')
    period = datetime.fromisoformat(spec['referenceDate']).strftime('%d/%m/%Y')
    rows = []
    with (input_dir / CSV).open(encoding='utf-8-sig', newline='') as handle:
        reader = csv.DictReader(handle, delimiter=';')
        if reader.fieldnames != HEADERS or reader.fieldnames != spec['assets'][CSV]['headers']:
            raise SourceError('Schema ufficiale divergente')
        for row in reader:
            if None in row or any(value is None for value in row.values()):
                raise SourceError('Riga troncata o colonne in eccesso')
            if row['Data di Estrazione'] != period:
                raise SourceError('Periodo inatteso')
            key = identity(row)
            if not all(key) or (not re.fullmatch(r'[A-Z0-9]{15}', key[0]) and key not in PLACEHOLDERS):
                raise SourceError('Identità progetto mancante o invalida')
            parsed = {'identity': key}
            for field in HEADERS[4:-1]:
                parsed[field] = cents(row[field], required=True)
            rows.append(parsed)
    return rows


def join(payments: list[dict], projects, spec: dict):
    """`projects` yields, in corpus order, identity plus the two financing cells."""
    by_key = {}
    for row in payments:
        if row['identity'] in by_key: raise SourceError('Identità CUP/CLP/submisura duplicata nei pagamenti')
        by_key[row['identity']] = row
    entries = []
    matched = 0
    totals = dict.fromkeys(('matchedPaymentPnrrCents', 'matchedPaymentTotalCents',
                            'orphanPaymentPnrrCents', 'orphanPaymentTotalCents'), 0)
    seen = set()
    for item in projects:
        key = tuple(item['identity'])
        if key in seen: raise SourceError('Identità duplicata nel catalogo')
        seen.add(key)
        funding = [cents(item['Finanziamento PNRR'], required=False), cents(item['Finanziamento Totale'], required=False)]
        payment = by_key.get(key)
        if payment is None:
            entries.append([*funding, None, None])
            continue
        if funding != [payment['Finanziamento PNRR'], payment['Finanziamento Totale']]:
            raise SourceError(f'Finanziamento divergente fra pagamenti e catalogo: {key}')
        matched += 1
        totals['matchedPaymentPnrrCents'] += payment['Pagamento PNRR']
        totals['matchedPaymentTotalCents'] += payment['Pagamento Totale']
        entries.append([*funding, payment['Pagamento PNRR'], payment['Pagamento Totale']])
    orphans = [row for key, row in by_key.items() if key not in seen]
    for row in orphans:
        totals['orphanPaymentPnrrCents'] += row['Pagamento PNRR']
        totals['orphanPaymentTotalCents'] += row['Pagamento Totale']
    coverage = {'paymentRows': len(payments), 'matchedRows': matched, 'orphanRows': len(orphans),
                'projectRows': len(entries), 'projectsWithoutPaymentRow': len(entries) - matched}
    if coverage != spec['coverage']: raise SourceError(f'Copertura divergente: {coverage}')
    if totals != spec['totals']: raise SourceError(f'Totali divergenti: {totals}')
    return entries, {'coverage': coverage, 'totals': totals}


def corpus_projects():
    """Catalog identities and financing from the committed public rows, in order."""
    receipt = (ROOT / f'data/source-ledger/datasets/{PROJECTS_DATASET}.receipt.json').read_bytes()
    digest = hashlib.sha256()
    expected = 0
    def rows():
        nonlocal expected
        for row in public_rows(digest):
            expected += 1
            if row['sourceRow'] != expected: raise SourceError('Ordine pubblico divergente')
            cells = row['cells']
            yield {'identity': (cells['CUP'], cells['Codice Locale Progetto'], cells['Codice Univoco Submisura']),
                   'Finanziamento PNRR': cells['Finanziamento PNRR'] or '',
                   'Finanziamento Totale': cells['Finanziamento Totale'] or ''}
        if digest.hexdigest() != json.loads(receipt)['rowsSha256']:
            raise SourceError('Righe pubbliche divergenti dalla ricevuta')
    return rows(), corpus.sha256_bytes(receipt)


def artifacts(entries: list, summary: dict, spec: dict, *, receipt_sha256: str) -> dict[Path, bytes]:
    raw = corpus.canonical_json(entries)
    payload = corpus.canonical_gzip(raw)
    meta = {
        'schemaVersion': 1, 'datasetId': spec['datasetId'], 'joinedDatasetId': spec['joinedDatasetId'],
        'referenceDate': spec['referenceDate'], 'acquisitionDate': spec['acquisitionDate'],
        'catalogUrl': spec['catalogUrl'], 'csvUrl': spec['assets'][CSV]['url'],
        'sourceSpecSha256': corpus.sha256_bytes(SPEC.read_bytes()) if SPEC.exists() else None,
        'projectsReceiptSha256': receipt_sha256,
        'coverage': summary['coverage'], 'totals': summary['totals'],
        'file': {'bytes': len(payload), 'rawBytes': len(raw), 'sha256': corpus.sha256_bytes(payload)},
    }
    return {INDEX_PATH: payload, META_PATH: corpus.canonical_json(meta)}


def check_committed(spec: dict) -> None:
    """Without the originals: payments stay aligned with the committed catalog and totals."""
    import gzip
    meta = json.loads(META_PATH.read_bytes())
    payload = INDEX_PATH.read_bytes()
    if len(payload) != meta['file']['bytes'] or corpus.sha256_bytes(payload) != meta['file']['sha256']:
        raise SourceError('Indice pagamenti divergente dal manifest')
    entries = json.loads(gzip.decompress(payload))
    rows, receipt_sha = corpus_projects()
    projects = list(rows)
    if len(entries) != len(projects) or receipt_sha != meta['projectsReceiptSha256']:
        raise SourceError('Indice pagamenti non allineato al catalogo')
    matched = 0
    sums = [0, 0]
    for entry, item in zip(entries, projects):
        funding = [cents(item['Finanziamento PNRR'], required=False), cents(item['Finanziamento Totale'], required=False)]
        if entry[:2] != funding: raise SourceError(f'Finanziamento divergente: {item["identity"]}')
        if (entry[2] is None) != (entry[3] is None): raise SourceError('Pagamento parziale')
        if entry[2] is not None:
            matched += 1; sums[0] += entry[2]; sums[1] += entry[3]
    if matched != spec['coverage']['matchedRows'] or sums != [spec['totals']['matchedPaymentPnrrCents'], spec['totals']['matchedPaymentTotalCents']]:
        raise SourceError('Copertura o totali dei pagamenti divergenti')
    expected = artifacts(entries, {'coverage': spec['coverage'], 'totals': spec['totals']}, spec, receipt_sha256=receipt_sha)
    if META_PATH.read_bytes() != expected[META_PATH]: raise SourceError('Manifest pagamenti divergente')


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input-dir', type=Path, help='Directory with the pinned payments CSV and metadata zip')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    spec = json.loads(SPEC.read_bytes())
    if args.input_dir:
        rows, receipt_sha = corpus_projects()
        entries, summary = join(read_payments(args.input_dir, spec), rows, spec)
        for path, payload in artifacts(entries, summary, spec, receipt_sha256=receipt_sha).items():
            if args.check:
                if path.read_bytes() != payload: raise SourceError(f'Artefatto divergente: {path.name}')
            else: corpus.write_bytes(path, payload)
    elif args.check:
        check_committed(spec)
    else:
        parser.error('specificare --input-dir oppure --check')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
