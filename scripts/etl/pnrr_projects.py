#!/usr/bin/env python3
"""Project a pinned Italia Domani release and derive exact lookup indexes offline."""
from __future__ import annotations

import argparse
import csv
import gzip
import io
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

_ETL_DIR = str(Path(__file__).resolve().parent)
if _ETL_DIR not in sys.path:
    sys.path.insert(0, _ETL_DIR)
import etl_runtime
import integrated_curated_datasets as corpus
from pnrr_childcare_snapshot import OFFICIAL_CSV_HEADERS

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / 'scripts/etl/specs/pnrr-projects.source.json'
INDEX_DIR = ROOT / 'src/data/generated/pnrr-projects-index'
DATASET = 'pnrr-progetti'
FIELDS = {'cup': 'CUP', 'mission': 'Missione', 'component': 'Componente',
          'measure': 'Codice Univoco Misura', 'submeasure': 'Codice Univoco Submisura',
          'code': 'Codice Fiscale Soggetto Attuatore'}
LOCATION_FIELDS = ['Regione', 'Descrizione Regione', 'Provincia', 'Descrizione Provincia',
                   'Comune', 'Descrizione Comune', 'Percentuale di Localizzazione']
_CUP_RE = re.compile(r'[A-Z0-9]{15}')
_DIGITS3_RE = re.compile(r'\d{3}')
_DEC2_RE = re.compile(r'\d+(?:,\d{1,2})?')
_MISSION_RE = re.compile(r'M[1-7]')
_CF_RE = re.compile(r'\d{11}|FR\d{11}')
_MASKED_CF = '*' * 16
_INDEX_FIELDS = (*FIELDS, 'region', 'province', 'territory', 'regionProvince', 'regionTerritory')
_LABEL_HEADERS = {'mission': 'Descrizione Missione', 'component': 'Descrizione Componente',
                  'measure': 'Descrizione Misura', 'submeasure': 'Descrizione Submisura'}
_PNRR_SHARED_INDEXES: dict[str, dict[str, list[int]]] = {}

class SourceError(ValueError):
    pass


def identity(row: dict) -> tuple[str, str, str]:
    return row['CUP'], row['Codice Locale Progetto'], row['Codice Univoco Submisura']


def source_rows(input_dir: Path, spec: dict, kind: str):
    name = 'PNRR_Progetti.csv' if kind == 'projects' else 'PNRR_Localizzazione.csv'
    path = input_dir / name
    asset = spec['assets'][name]
    if path.stat().st_size != asset['bytes'] or etl_runtime.sha256_path(path) != asset['sha256']:
        raise SourceError(f'Hash/byte sorgente divergenti: {name}')
    expected_date = datetime.fromisoformat(spec['referenceDate']).strftime('%d/%m/%Y')
    with path.open(encoding='utf-8-sig', newline='') as handle:
        reader = csv.DictReader(handle, delimiter=';')
        if reader.fieldnames != list(OFFICIAL_CSV_HEADERS[kind]) or reader.fieldnames != asset['headers']:
            raise SourceError('Schema ufficiale divergente')
        for row in reader:
            if None in row or any(value is None for value in row.values()):
                raise SourceError('Riga troncata o colonne in eccesso')
            if row['Data di Estrazione'] != expected_date:
                raise SourceError('Periodo inatteso')
            if (not _CUP_RE.fullmatch(row['CUP']) and identity(row) not in {('N/A', 'N/A', 'M1C2I1.01.00'), ('N/A2', 'N/A2', 'M2C3I2.01.00')}) or not all(identity(row)):
                raise SourceError('Identità progetto mancante o invalida')
            yield row


def project(input_dir: Path, spec: dict) -> bytes:
    if spec['license'] != 'CC-BY-4.0' or spec['locationFields'] != LOCATION_FIELDS:
        raise SourceError('Licenza o contratto localizzazione divergente')
    for name, asset in spec['assets'].items():
        if asset['url'] != 'https://www.italiadomani.gov.it/content/dam/sogei-ng/opendata/' + name:
            raise SourceError('URL ufficiale divergente')
        if name.endswith('.zip'):
            payload = (input_dir / name).read_bytes()
            if len(payload) != asset['bytes'] or corpus.sha256_bytes(payload) != asset['sha256']:
                raise SourceError('Metadati divergenti dal lock')
    locations = defaultdict(list)
    location_count = 0
    for row in source_rows(input_dir, spec, 'locations'):
        if any(not re.fullmatch(r'\d{3}', row[key]) for key in ('Regione', 'Provincia', 'Comune')):
            raise SourceError('Codici territoriali invalidi')
        value = row['Percentuale di Localizzazione']
        if not re.fullmatch(r'\d+(?:,\d{1,2})?', value) or float(value.replace(',', '.')) > 100:
            raise SourceError('Percentuale territoriale invalida')
        locations[identity(row)].append([row[field] or None for field in LOCATION_FIELDS])
        location_count += 1
    records = []
    keys = set()
    cups = set()
    counts = Counter()
    for row in source_rows(input_dir, spec, 'projects'):
        key = identity(row)
        if key in keys: raise SourceError('Identità CUP/CLP/submisura duplicata')
        keys.add(key)
        if re.fullmatch(r'[A-Z0-9]{15}', row['CUP']): cups.add(row['CUP'])
        else: counts['missingCups'] += 1
        if not re.fullmatch(r'M[1-7]', row['Missione']) or not row['Componente'].startswith(row['Missione']):
            raise SourceError('Missione/componente incoerente')
        for field in ('Finanziamento PNRR', 'Finanziamento Totale'):
            if row[field] and not re.fullmatch(r'\d+(?:,\d{1,2})?', row[field]):
                raise SourceError('Importo non decimale esatto')
        cf = row['Codice Fiscale Soggetto Attuatore']
        if cf and cf != '*' * 16 and not re.fullmatch(r'\d{11}|FR\d{11}', cf):
            raise SourceError('Codice fiscale inatteso: revisionare la proiezione privacy')
        counts['maskedTaxCodes'] += cf == '*' * 16
        counts['missingTaxCodes'] += not cf
        counts['missingMeasureCodes'] += not row['Codice Univoco Misura']
        loc = locations.get(key, [])
        counts['withoutLocations'] += not loc
        row['Localizzazioni'] = json.dumps(loc, ensure_ascii=False, separators=(',', ':'))
        row['URL progetti'] = spec['assets']['PNRR_Progetti.csv']['url']
        row['URL localizzazioni'] = spec['assets']['PNRR_Localizzazione.csv']['url']
        records.append([row[field] for field in spec['publicHeaders']])
    if locations.keys() - keys: raise SourceError('Localizzazioni senza progetto')
    actual = dict(counts, projectRows=len(records), uniqueCups=len(cups), locationRows=location_count)
    if actual != spec['coverage']: raise SourceError(f'Copertura divergente: {actual}')
    output = io.StringIO(newline='')
    writer = csv.writer(output, delimiter='|', lineterminator='\n')
    writer.writerow(spec['publicHeaders'])
    writer.writerows(sorted(records, key=lambda row: (row[0], row[1], row[8])))
    return output.getvalue().encode('utf-8')


def public_rows(digest):
    decompress = etl_runtime.decompress_gzip
    parse_jsonl = etl_runtime.parse_jsonl_bytes
    for path in sorted((ROOT / 'src/data/generated/integrated/rows').glob(f'{DATASET}.part-*.jsonl.gz')):
        payload = decompress(path.read_bytes())
        digest.update(payload)
        yield from parse_jsonl(payload)


def _pnrr_hash_parts(path_strs: list[str]) -> tuple[str, list[bytes]]:
    etl_runtime.disable_gc_in_worker()
    decompress = etl_runtime.decompress_gzip
    sha256 = hashlib.sha256
    digest = sha256()
    part_digests: list[bytes] = []

    def load_one(p: str) -> bytes:
        return decompress(Path(p).read_bytes())

    with ThreadPoolExecutor(max_workers=2) as pool:
        batch_size = 32
        for start in range(0, len(path_strs), batch_size):
            for raw in pool.map(load_one, path_strs[start : start + batch_size]):
                digest.update(raw)
                part_digests.append(sha256(raw).digest())
    return digest.hexdigest(), part_digests


def _pnrr_index_chunk(
    chunk: list[tuple[int, str]],
    *,
    compute_full_digest: bool = False,
) -> tuple[
    list[tuple[int, int, int]],
    list[tuple[int, bytes]],
    str | None,
    int,
    dict[str, dict[str, list[int]]],
    dict[str, dict[str, str]],
]:
    etl_runtime.disable_gc_in_worker()
    decompress = etl_runtime.decompress_gzip
    parse_jsonl = etl_runtime.parse_jsonl_bytes
    loads = json.loads
    sha256 = hashlib.sha256
    full_digest = sha256() if compute_full_digest else None
    masked_cf = _MASKED_CF

    idx_cup: dict[str, list[int]] = {}
    idx_mission: dict[str, list[int]] = {}
    idx_component: dict[str, list[int]] = {}
    idx_measure: dict[str, list[int]] = {}
    idx_submeasure: dict[str, list[int]] = {}
    idx_code: dict[str, list[int]] = {}
    idx_region: dict[str, list[int]] = {}
    idx_province: dict[str, list[int]] = {}
    idx_territory: dict[str, list[int]] = {}
    idx_reg_prov: dict[str, list[int]] = {}
    idx_reg_terr: dict[str, list[int]] = {}

    lbl_mission: dict[str, str] = {}
    lbl_component: dict[str, str] = {}
    lbl_measure: dict[str, str] = {}
    lbl_submeasure: dict[str, str] = {}
    lbl_region: dict[str, str] = {}

    part_checks: list[tuple[int, int, int]] = []
    part_digests: list[tuple[int, bytes]] = []
    locations_count = 0

    for part_idx, path_str in chunk:
        raw = decompress(Path(path_str).read_bytes())
        if full_digest is not None:
            full_digest.update(raw)
        else:
            part_digests.append((part_idx, sha256(raw).digest()))
        rows = parse_jsonl(raw)
        if not rows:
            part_checks.append((part_idx, 0, 0))
            continue
        first_sr = rows[0]['sourceRow']
        if type(first_sr) is not int:
            raise SourceError('Ordine pubblico divergente')
        expected_sr = first_sr
        for row in rows:
            sr = row['sourceRow']
            if sr != expected_sr:
                raise SourceError('Ordine pubblico divergente')
            expected_sr += 1
            cells = row['cells']

            v_cup = cells['CUP']
            if (
                v_cup
                and len(v_cup) == 15
                and v_cup.isascii()
                and v_cup.isalnum()
                and (v_cup.isupper() or v_cup.isdigit())
            ):
                lst = idx_cup.get(v_cup)
                if lst is None:
                    idx_cup[v_cup] = [sr]
                else:
                    lst.append(sr)

            v_m = cells['Missione']
            if v_m and v_m != masked_cf:
                lst = idx_mission.get(v_m)
                if lst is None:
                    idx_mission[v_m] = [sr]
                else:
                    lst.append(sr)
                lbl_mission[v_m] = cells['Descrizione Missione']

            v_c = cells['Componente']
            if v_c and v_c != masked_cf:
                lst = idx_component.get(v_c)
                if lst is None:
                    idx_component[v_c] = [sr]
                else:
                    lst.append(sr)
                lbl_component[v_c] = cells['Descrizione Componente']

            v_ms = cells['Codice Univoco Misura']
            if v_ms and v_ms != masked_cf:
                lst = idx_measure.get(v_ms)
                if lst is None:
                    idx_measure[v_ms] = [sr]
                else:
                    lst.append(sr)
                lbl_measure[v_ms] = cells['Descrizione Misura']

            v_sm = cells['Codice Univoco Submisura']
            if v_sm and v_sm != masked_cf:
                lst = idx_submeasure.get(v_sm)
                if lst is None:
                    idx_submeasure[v_sm] = [sr]
                else:
                    lst.append(sr)
                lbl_submeasure[v_sm] = cells['Descrizione Submisura']

            v_cd = cells['Codice Fiscale Soggetto Attuatore']
            if v_cd and v_cd != masked_cf:
                lst = idx_code.get(v_cd)
                if lst is None:
                    idx_code[v_cd] = [sr]
                else:
                    lst.append(sr)

            loc_str = cells['Localizzazioni']
            if loc_str == '[]':
                continue
            locations = loads(loc_str)
            n_loc = len(locations)
            locations_count += n_loc
            if n_loc == 1:
                region, name, province, _pn, municipality, _mn, _sh = locations[0]
                lbl_region[region] = name
                lst = idx_region.get(region)
                if lst is None:
                    idx_region[region] = [sr]
                else:
                    lst.append(sr)
                if province != '000':
                    lst = idx_province.get(province)
                    if lst is None:
                        idx_province[province] = [sr]
                    else:
                        lst.append(sr)
                    rp = region + ':' + province
                    lst = idx_reg_prov.get(rp)
                    if lst is None:
                        idx_reg_prov[rp] = [sr]
                    else:
                        lst.append(sr)
                    if municipality != '000':
                        terr = province + municipality
                        lst = idx_territory.get(terr)
                        if lst is None:
                            idx_territory[terr] = [sr]
                        else:
                            lst.append(sr)
                        rt = region + ':' + terr
                        lst = idx_reg_terr.get(rt)
                        if lst is None:
                            idx_reg_terr[rt] = [sr]
                        else:
                            lst.append(sr)
            elif n_loc > 1:
                seen_reg: set[str] = set()
                seen_prov: set[str] = set()
                seen_terr: set[str] = set()
                seen_rp: set[str] = set()
                seen_rt: set[str] = set()
                for region, name, province, _pn, municipality, _mn, _sh in locations:
                    seen_reg.add(region)
                    lbl_region[region] = name
                    if province != '000':
                        seen_prov.add(province)
                        seen_rp.add(region + ':' + province)
                        if municipality != '000':
                            terr = province + municipality
                            seen_terr.add(terr)
                            seen_rt.add(region + ':' + terr)
                for val in seen_reg:
                    lst = idx_region.get(val)
                    if lst is None:
                        idx_region[val] = [sr]
                    else:
                        lst.append(sr)
                for val in seen_prov:
                    lst = idx_province.get(val)
                    if lst is None:
                        idx_province[val] = [sr]
                    else:
                        lst.append(sr)
                for val in seen_terr:
                    lst = idx_territory.get(val)
                    if lst is None:
                        idx_territory[val] = [sr]
                    else:
                        lst.append(sr)
                for val in seen_rp:
                    lst = idx_reg_prov.get(val)
                    if lst is None:
                        idx_reg_prov[val] = [sr]
                    else:
                        lst.append(sr)
                for val in seen_rt:
                    lst = idx_reg_terr.get(val)
                    if lst is None:
                        idx_reg_terr[val] = [sr]
                    else:
                        lst.append(sr)
        part_checks.append((part_idx, first_sr, len(rows)))

    indexes = {
        'cup': idx_cup,
        'mission': idx_mission,
        'component': idx_component,
        'measure': idx_measure,
        'submeasure': idx_submeasure,
        'code': idx_code,
        'region': idx_region,
        'province': idx_province,
        'territory': idx_territory,
        'regionProvince': idx_reg_prov,
        'regionTerritory': idx_reg_terr,
    }
    labels = {
        'mission': lbl_mission,
        'component': lbl_component,
        'measure': lbl_measure,
        'submeasure': lbl_submeasure,
        'region': lbl_region,
    }
    return (
        part_checks,
        part_digests,
        full_digest.hexdigest() if full_digest is not None else None,
        locations_count,
        indexes,
        labels,
    )


def _pnrr_serialize_field(field: str) -> tuple[str, bytes, int, str]:
    etl_runtime.disable_gc_in_worker()
    raw = corpus.canonical_json(_PNRR_SHARED_INDEXES[field])
    payload = corpus.canonical_gzip(raw)
    return field, payload, len(raw), hashlib.sha256(payload).hexdigest()


def index_artifacts(spec: dict) -> dict[Path, bytes]:
    global _PNRR_SHARED_INDEXES
    paths = sorted((ROOT / 'src/data/generated/integrated/rows').glob(f'{DATASET}.part-*.jsonl.gz'))
    path_strs = [str(p) for p in paths]
    indexed_parts = list(enumerate(path_strs))

    workers = etl_runtime.default_workers()
    use_fork = len(paths) >= 8 and workers > 1 and etl_runtime.can_fork()

    if use_fork:
        n_idx_workers = max(1, workers - 1)
        chunks = etl_runtime.split_evenly(indexed_parts, n_idx_workers)
        with etl_runtime.fork_pool(len(chunks) + 1) as pool:
            f_hash = pool.apply_async(_pnrr_hash_parts, (path_strs,))
            f_chunks = [pool.apply_async(_pnrr_index_chunk, (ch,)) for ch in chunks]
            chunk_results = [f.get() for f in f_chunks]
            rows_sha256, hashed_part_digests = f_hash.get()
        verified_parts = 0
        for _checks, part_digests, _full, _loc, _idx, _lbl in chunk_results:
            for part_idx, part_digest in part_digests:
                if part_idx < 0 or part_idx >= len(hashed_part_digests) or part_digest != hashed_part_digests[part_idx]:
                    raise SourceError('Partizione modificata durante la lettura')
                verified_parts += 1
        if verified_parts != len(hashed_part_digests):
            raise SourceError('Partizioni non riconciliate durante la lettura')
    else:
        single_result = _pnrr_index_chunk(indexed_parts, compute_full_digest=True)
        chunk_results = [single_result]
        assert single_result[2] is not None
        rows_sha256 = single_result[2]

    # Verify unbroken sourceRow sequence 1..row_count.
    all_checks: list[tuple[int, int, int]] = []
    locations_count = 0
    for part_checks, _pd, _full, loc_cnt, _, _ in chunk_results:
        all_checks.extend(part_checks)
        locations_count += loc_cnt
    all_checks.sort(key=lambda item: item[0])
    row_count = 0
    for _part_idx, first_sr, count in all_checks:
        if count == 0:
            continue
        if first_sr != row_count + 1:
            raise SourceError('Ordine pubblico divergente')
        row_count += count

    if row_count != spec['coverage']['projectRows'] or locations_count != spec['coverage']['locationRows']:
        raise SourceError('Copertura indice divergente')

    # Merge partial indexes and labels in ascending chunk order (preserves ascending row order and last-wins labels).
    indexes: dict[str, dict[str, list[int]]] = {field: {} for field in _INDEX_FIELDS}
    labels: dict[str, dict[str, str]] = {field: {} for field in ('mission', 'component', 'measure', 'submeasure', 'region')}
    for _checks, _pd, _full, _loc, part_indexes, part_labels in chunk_results:
        for field in _INDEX_FIELDS:
            dst = indexes[field]
            src = part_indexes[field]
            if not dst:
                indexes[field] = src
            else:
                for key, rows_list in src.items():
                    existing = dst.get(key)
                    if existing is None:
                        dst[key] = rows_list
                    else:
                        existing.extend(rows_list)
        for field in labels:
            labels[field].update(part_labels[field])

    # Serialize and canonical-gzip all 11 index files in parallel (cup first since it is largest).
    ordered_fields = ['cup', *(f for f in _INDEX_FIELDS if f != 'cup')]
    _PNRR_SHARED_INDEXES = indexes
    try:
        if use_fork:
            with etl_runtime.fork_pool(min(len(ordered_fields), workers)) as pool:
                serialized = pool.map(_pnrr_serialize_field, ordered_fields)
        else:
            serialized = [_pnrr_serialize_field(field) for field in ordered_fields]
    finally:
        _PNRR_SHARED_INDEXES = {}

    by_field = {field: (payload, raw_len, sha) for field, payload, raw_len, sha in serialized}
    artifacts: dict[Path, bytes] = {}
    files: dict[str, dict[str, object]] = {}
    for field in _INDEX_FIELDS:
        payload, raw_len, sha = by_field[field]
        artifacts[INDEX_DIR / f'{field}.json.gz'] = payload
        files[field] = {'bytes': len(payload), 'rawBytes': raw_len, 'sha256': sha}

    receipt = (ROOT / f'data/source-ledger/datasets/{DATASET}.receipt.json').read_bytes()
    receipt_data = json.loads(receipt)
    if receipt_data['datasetId'] != DATASET or rows_sha256 != receipt_data['rowsSha256'] or receipt_data['publication']['publicRows'] != row_count:
        raise SourceError('Righe pubbliche divergenti dalla ricevuta')
    meta = {'schemaVersion': 1, 'datasetId': DATASET, 'referenceDate': spec['referenceDate'],
            'acquisitionDate': spec['acquisitionDate'], 'sourceSpecSha256': corpus.sha256_bytes(SPEC.read_bytes()),
            'receiptSha256': corpus.sha256_bytes(receipt), 'coverage': spec['coverage'], 'files': files,
            'options': {field: [{'code': key, 'label': labels[field][key], 'rows': len(indexes[field][key])}
                                for key in sorted(labels[field])] for field in labels}}
    artifacts[INDEX_DIR / 'meta.json'] = corpus.canonical_json(meta)
    return artifacts


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input-dir', type=Path)
    parser.add_argument('--output-dir', type=Path)
    parser.add_argument('--build-index', action='store_true')
    parser.add_argument('--promote', action='store_true', help='Append verified projection, indexes and release proof in an isolated checkout')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    if args.promote and (not args.input_dir or not args.output_dir or args.check or args.build_index):
        parser.error('--promote richiede input-dir e output-dir, senza check/build-index')
    spec = json.loads(SPEC.read_bytes())
    if spec['license'] != 'CC-BY-4.0' or spec['locationFields'] != LOCATION_FIELDS:
        raise SourceError('Licenza o contratto localizzazione divergente')
    if args.input_dir:
        payload = project(args.input_dir, spec)
        if args.output_dir:
            corpus.write_bytes(args.output_dir / f'{DATASET}.psv', payload)
        if args.check:
            _, items = corpus.load_spec(corpus.DEFAULT_SPEC)
            item = next(item for item in items if item['id'] == DATASET)
            if len(payload) != item['expected']['bytes'] or corpus.sha256_bytes(payload) != item['expected']['sha256']:
                raise SourceError('Proiezione divergente dal corpus')
    if args.promote:
        from siope_nonmunicipal_corpus import append
        append(spec_path=corpus.DEFAULT_SPEC, source_root=args.output_dir, dataset_ids={DATASET},
               catalog_path=ROOT / 'src/data/generated/integrated/catalog.json',
               rows_dir=ROOT / 'src/data/generated/integrated/rows',
               receipts_dir=ROOT / 'data/source-ledger/datasets',
               proof_path=ROOT / 'data/source-ledger/dataset-proof.json')
    if args.build_index or args.check or args.promote:
        for path, payload in index_artifacts(spec).items():
            if args.check:
                if path.read_bytes() != payload: raise SourceError(f'Indice divergente: {path.name}')
            else: corpus.write_bytes(path, payload)
    if args.promote:
        from integrated_source_release import build_release, ReleasePaths
        build_release(ReleasePaths())
        from siope_nonmunicipal import build_committed_view_proof
        build_committed_view_proof()
    if not (args.input_dir or args.build_index or args.check): parser.error('specificare input-dir, build-index o check')
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
