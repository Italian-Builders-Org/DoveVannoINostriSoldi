from __future__ import annotations
import copy
import csv
import io
import json
import tempfile
import unittest
from pathlib import Path

import pnrr_payments as etl


def project(cup, clp, sub, pnrr='100', total='150,5'):
    return {'identity': (cup, clp, sub), 'Finanziamento PNRR': pnrr, 'Finanziamento Totale': total}


class PnrrPaymentsTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.spec = json.loads(etl.SPEC.read_bytes())
        base = dict.fromkeys(etl.HEADERS, '0')
        base.update({'Codice Univoco Submisura': 'M1C1I1.01.00', 'Descrizione Submisura': 'Prova',
                     'CUP': 'A12B34567890001', 'Codice Locale Progetto': 'first',
                     'Finanziamento PNRR': '100', 'Finanziamento Totale': '150,5',
                     'Pagamento PNRR': '40,25', 'Pagamento Totale': '60,1', 'Data di Estrazione': '13/06/2026'})
        zero = dict(base, **{'Codice Locale Progetto': 'zero', 'Pagamento PNRR': '0', 'Pagamento Totale': '0'})
        orphan = dict(base, **{'CUP': 'Z99Z99999999999', 'Codice Locale Progetto': 'orphan',
                               'Pagamento PNRR': '7', 'Pagamento Totale': '9,99'})
        self.payments = [base, zero, orphan]
        # Corpus order: 'missing' has no payment row and must stay missing, not zero.
        self.projects = [project('A12B34567890001', 'first', 'M1C1I1.01.00'),
                         project('A12B34567890001', 'missing', 'M1C1I1.01.00', pnrr='', total='5'),
                         project('A12B34567890001', 'zero', 'M1C1I1.01.00')]
        self.spec['coverage'] = {'paymentRows': 3, 'matchedRows': 2, 'orphanRows': 1,
                                 'projectRows': 3, 'projectsWithoutPaymentRow': 1}
        self.spec['totals'] = {'matchedPaymentPnrrCents': 4025, 'matchedPaymentTotalCents': 6010,
                               'orphanPaymentPnrrCents': 700, 'orphanPaymentTotalCents': 999}
        payload = b'metadata fixture'
        (self.root / etl.METADATA).write_bytes(payload)
        self.spec['assets'][etl.METADATA].update(bytes=len(payload), sha256=etl.corpus.sha256_bytes(payload))
        self.write_sources()

    def tearDown(self): self.temporary.cleanup()

    def write_sources(self):
        output = io.StringIO(newline='')
        writer = csv.DictWriter(output, fieldnames=etl.HEADERS, delimiter=';', lineterminator='\r\n')
        writer.writeheader(); writer.writerows(self.payments)
        payload = output.getvalue().encode('utf-8-sig')
        (self.root / etl.CSV).write_bytes(payload)
        self.spec['assets'][etl.CSV].update(bytes=len(payload), sha256=etl.corpus.sha256_bytes(payload))

    def build(self):
        return etl.join(etl.read_payments(self.root, self.spec), self.projects, self.spec)

    def test_join_keeps_exact_cents_missing_rows_and_counts_orphans(self):
        entries, summary = self.build()
        self.assertEqual(entries, [[10000, 15050, 4025, 6010], [None, 500, None, None], [10000, 15050, 0, 0]])
        self.assertEqual(summary['coverage'], self.spec['coverage'])
        self.assertEqual(summary['totals'], self.spec['totals'])

    def test_amounts_do_not_round_or_coerce_unknown_tokens(self):
        for amount in ['1,001', '-1', '1.000,00', 'n.d.', '1e6', '']:
            with self.subTest(amount=amount):
                self.payments[0]['Pagamento PNRR'] = amount; self.write_sources()
                with self.assertRaisesRegex(etl.SourceError, 'decimale'): self.build()

    def test_duplicate_identity_blocks_join(self):
        self.payments.append(copy.deepcopy(self.payments[0])); self.write_sources()
        with self.assertRaisesRegex(etl.SourceError, 'duplicata'): self.build()

    def test_financing_must_match_the_project_catalog(self):
        self.payments[0]['Finanziamento PNRR'] = '101'; self.write_sources()
        with self.assertRaisesRegex(etl.SourceError, 'Finanziamento divergente'): self.build()

    def test_source_hash_schema_and_period_fail_closed(self):
        path = self.root / etl.CSV; path.write_bytes(path.read_bytes() + b'\r\n')
        with self.assertRaisesRegex(etl.SourceError, 'Hash'): self.build()
        self.write_sources()
        self.spec['assets'][etl.CSV]['headers'] = ['unexpected']
        with self.assertRaisesRegex(etl.SourceError, 'Schema'): self.build()
        self.spec['assets'][etl.CSV]['headers'] = list(etl.HEADERS)
        self.payments[0]['Data di Estrazione'] = '14/06/2026'; self.write_sources()
        with self.assertRaisesRegex(etl.SourceError, 'Periodo'): self.build()

    def test_metadata_archive_is_locked(self):
        (self.root / etl.METADATA).write_bytes(b'changed')
        with self.assertRaisesRegex(etl.SourceError, 'Metadati'): self.build()

    def test_coverage_and_totals_must_close(self):
        self.spec['coverage']['orphanRows'] = 0
        with self.assertRaisesRegex(etl.SourceError, 'Copertura'): self.build()
        self.spec['coverage']['orphanRows'] = 1
        self.spec['totals']['orphanPaymentTotalCents'] += 1
        with self.assertRaisesRegex(etl.SourceError, 'Totali'): self.build()

    def test_artifacts_are_canonical_and_bound_to_the_lock(self):
        entries, summary = self.build()
        first = etl.artifacts(entries, summary, self.spec, receipt_sha256='a' * 64)
        second = etl.artifacts(entries, summary, self.spec, receipt_sha256='a' * 64)
        self.assertEqual(first, second)
        meta = json.loads(first[etl.META_PATH])
        self.assertEqual(meta['file']['sha256'], etl.corpus.sha256_bytes(first[etl.INDEX_PATH]))
        self.assertEqual(meta['projectsReceiptSha256'], 'a' * 64)
        self.assertEqual(meta['totals'], self.spec['totals'])


if __name__ == '__main__': unittest.main()
