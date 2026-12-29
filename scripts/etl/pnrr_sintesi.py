#!/usr/bin/env python3
"""Summarise the national PNRR catalog for the charts of /pnrr, offline.

Reads the committed public rows and the committed payments index, in the same
corpus order, and writes one small JSON: how many registrations, how much PNRR
funding and how much PNRR payment by mission, measure, administration, Region,
state, planned end year and size. All amounts are integer cents. A registration
without a payment row adds nothing to the payments and is counted apart, so
missing never reads as zero. A registration spread over several Regions is not
split: it has its own group.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import etl_runtime
import integrated_curated_datasets as corpus
from pnrr_payments import INDEX_PATH, META_PATH, SourceError, cents, corpus_projects
from pnrr_projects import DATASET, public_rows

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / 'src/data/generated/pnrr-sintesi.json'
PLACES = ROOT / 'src/data/generated/pnrr-luoghi.json'
RESIDENTS = ROOT / 'src/data/generated/manovra-2027-popolazione.json'
PROJECTS_URL = 'https://www.italiadomani.gov.it/content/sogei-ng/it/it/catalogo-open-data/Progetti_del_PNRR.html'
NATIONAL = '000'
MULTIPLE = 'piu-regioni'
MISSING = 'senza-luogo'
SIZES = ((10_000, 'fino a 10 mila'), (100_000, '10-100 mila'), (1_000_000, '100 mila-1 milione'),
         (10_000_000, '1-10 milioni'), (100_000_000, '10-100 milioni'), (None, 'oltre 100 milioni'))
# Two rows of the source gather a whole tax credit: no CUP, no place, one amount.
TAX_CREDITS = {'N/A', 'N/A2'}
TOP = 25


def region_of(cell: str) -> tuple[str, str]:
    """The only Region of a registration, or why there is not one."""
    regions = {(place[0], place[1]) for place in json.loads(cell or '[]')}
    if not regions:
        return MISSING, 'Luogo non indicato'
    if len(regions) > 1:
        return MULTIPLE, 'Più Regioni'
    return regions.pop()


def size_of(amount: int) -> str:
    return next(label for limit, label in SIZES if limit is None or amount <= limit * 100)


def end_year(value: str | None) -> str:
    return value[-4:] if value else 'non indicato'


def empty(name: str) -> dict:
    return {'name': name, 'registrations': 0, 'fundingCents': 0, 'paidCents': 0, 'withPaymentRow': 0, 'concluded': 0}


def add(group: dict, funding: int | None, paid: int | None, state: str) -> None:
    group['registrations'] += 1
    group['fundingCents'] += funding or 0
    if paid is not None:
        group['paidCents'] += paid
        group['withPaymentRow'] += 1
    group['concluded'] += state == 'Concluso'


def summarise(rows, entries: list) -> dict:
    groups = {key: {} for key in ('missions', 'measures', 'administrations', 'regions', 'states', 'endYears', 'sizes', 'implementers')}
    crossed: dict[tuple[str, str], int] = {}
    totals = empty('Tutto il PNRR')
    credits, largest = [], []
    seen = 0
    for cells, entry in zip(rows, entries, strict=True):
        funding, paid = entry[0], entry[2]
        if funding != cents(cells['Finanziamento PNRR'] or '', required=False):
            raise SourceError(f'Finanziamento diverso fra catalogo e pagamenti alla riga {seen + 1}')
        seen += 1
        state = cells['Stato Avanzamento Progetto'] or ''
        credit = cells['CUP'] in TAX_CREDITS
        region, region_name = region_of(cells['Localizzazioni'])
        # The place and the size of a whole tax credit say nothing: it stays out of both.
        keys = {
            'missions': (cells['Missione'], cells['Descrizione Missione']),
            'measures': (cells['Codice Univoco Misura'] or cells['Codice Univoco Submisura'].rsplit('.', 1)[0], cells['Descrizione Misura']),
            'administrations': (cells['Amministrazione Titolare'],) * 2,
            'regions': (region, region_name),
            'states': (state,) * 2,
            'endYears': (end_year(cells['Data Fine Progetto Prevista']),) * 2,
            'sizes': (size_of(funding or 0),) * 2,
            'implementers': (cells['Codice Fiscale Soggetto Attuatore'] or '', cells['Soggetto Attuatore'] or ''),
        }
        add(totals, funding, paid, state)
        if credit:
            credits.append({'measure': keys['measures'][0], 'name': cells['Titolo Progetto'], 'fundingCents': funding, 'paidCents': paid})
        for field, (code, name) in keys.items():
            if credit and field in ('regions', 'states', 'endYears', 'sizes', 'implementers'):
                continue
            add(groups[field].setdefault(code, empty(name)), funding, paid, state)
        if not credit:
            pair = (region, cells['Missione'])
            crossed[pair] = crossed.get(pair, 0) + (funding or 0)
            largest.append((-(funding or 0), seen, {
                'cup': cells['CUP'], 'title': cells['Titolo Progetto'], 'implementer': cells['Soggetto Attuatore'],
                'measure': keys['measures'][0], 'region': region, 'state': state, 'fundingCents': funding, 'paidCents': paid}))
            if len(largest) > 4 * TOP:
                largest = sorted(largest, key=lambda item: item[:2])[:TOP]

    def listed(field: str, order) -> list[dict]:
        return [{'code': code, **group} for code, group in sorted(groups[field].items(), key=order)]

    by_funding = lambda item: (-item[1]['fundingCents'], item[0])
    by_code = lambda item: item[0]
    regions = listed('regions', by_funding)
    for region in regions:
        region['missionsCents'] = {mission: crossed.get((region['code'], mission), 0) for mission in sorted(groups['missions'])}
    implementers = [row for row in listed('implementers', by_funding) if '*' not in row['code'] and row['code']][:TOP]
    del totals['name']
    return {
        'totals': totals, 'taxCredits': credits, 'missions': listed('missions', by_code), 'measures': listed('measures', by_funding),
        'administrations': listed('administrations', by_funding), 'regions': regions, 'states': listed('states', by_funding),
        'endYears': listed('endYears', by_code),
        'sizes': [{'code': label, **groups['sizes'].get(label, empty(label))} for _, label in SIZES],
        'implementers': implementers, 'largest': [item[2] for item in sorted(largest, key=lambda item: item[:2])[:TOP]],
    }


def places(rows) -> dict:
    """Names the source gives to the codes the search accepts, with their registrations.

    A town that changed province keeps both codes in the source, old and new:
    they stay apart here, and the page offers both. A code the source leaves
    without a name (the newest Sardinian provinces) keeps a null name.
    """
    provinces, towns = {}, {}
    for cells in rows:
        found = set()
        for _, _, province, province_name, town, town_name, _ in json.loads(cells['Localizzazioni'] or '[]'):
            if province != NATIONAL:
                found.add(('province', province, province_name))
                if town != NATIONAL:
                    found.add(('town', province + town, town_name))
        for kind, code, name in found:
            entry = (provinces if kind == 'province' else towns).setdefault(code, [name, 0])
            if entry[0] != name:
                raise SourceError(f'Codice {code} con due nomi: {entry[0]} e {name}')
            entry[1] += 1
    return {'provinces': dict(sorted(provinces.items())), 'municipalities': dict(sorted(towns.items()))}


def reconcile(summary: dict, projects: int, payments: dict) -> None:
    """Every partition must return the totals the payments receipt already declares."""
    totals = summary['totals']
    if (totals['registrations'], totals['withPaymentRow'], totals['paidCents']) != (
            projects, payments['coverage']['matchedRows'], payments['totals']['matchedPaymentPnrrCents']):
        raise SourceError('Totali diversi da quelli dei pagamenti')
    credits = {key: sum(row[key] for row in summary['taxCredits']) for key in ('fundingCents', 'paidCents')}
    for field in ('missions', 'measures', 'administrations', 'regions', 'states', 'endYears', 'sizes'):
        aside = credits if field in ('regions', 'states', 'endYears', 'sizes') else dict.fromkeys(credits, 0)
        for key in credits:
            if sum(row[key] for row in summary[field]) + aside[key] != totals[key]:
                raise SourceError(f'{field}: somma di {key} diversa dal totale')
    for region in summary['regions']:
        if sum(region['missionsCents'].values()) != region['fundingCents']:
            raise SourceError(f"{region['name']}: le missioni non sommano al finanziamento")


def build() -> dict[Path, bytes]:
    identities, receipt_sha = corpus_projects()
    projects = sum(1 for _ in identities)  # verifies order and hash of the public rows
    raw = INDEX_PATH.read_bytes()
    payments = json.loads(META_PATH.read_bytes())
    if hashlib.sha256(raw).hexdigest() != payments['file']['sha256'] or receipt_sha != payments['projectsReceiptSha256']:
        raise SourceError('Pagamenti e catalogo non sono della stessa versione')
    entries = json.loads(etl_runtime.decompress_gzip(raw))
    summary = summarise((row['cells'] for row in public_rows(hashlib.sha256())), entries)
    reconcile(summary, projects, payments)
    residents = json.loads(RESIDENTS.read_bytes())
    for region in summary['regions']:
        # ReGiS writes the ISTAT code of a Region with three digits.
        region['residents'] = residents['regioni'].get(region['code'][1:]) if region['code'].isdigit() else None
    if sum(region['residents'] or 0 for region in summary['regions']) != residents['italia']:
        raise SourceError('Residenti delle Regioni diversi da quelli dell’Italia')
    common = {'schemaVersion': 1, 'sourceDatasetId': DATASET, 'referenceDate': payments['referenceDate'],
              'license': 'CC BY 4.0', 'sourceUrls': [PROJECTS_URL, payments['catalogUrl']],
              'projectsReceiptSha256': receipt_sha, 'paymentsSha256': payments['file']['sha256']}
    names = places(row['cells'] for row in public_rows(hashlib.sha256()))
    return {OUTPUT: corpus.canonical_json({**common, 'datasetId': 'pnrr-sintesi',
                                           'residentsYear': residents['anno'], 'residentsSource': residents['fonte'], **summary}),
            PLACES: corpus.canonical_json({**common, 'datasetId': 'pnrr-luoghi', **names})}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Rebuild and compare with the committed file')
    args = parser.parse_args()
    for path, payload in build().items():
        if not args.check:
            corpus.write_bytes(path, payload)
        elif path.read_bytes() != payload:
            raise SourceError(f'{path.name} diverso dai dati: rieseguire scripts/etl/pnrr_sintesi.py')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
