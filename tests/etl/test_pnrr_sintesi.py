from __future__ import annotations
import json
import unittest

import pnrr_sintesi as etl


def row(cup, *, funding='100', mission='M1', state='In Corso', places=(('003', 'LOMBARDIA', '015', 'MILANO', '146', 'MILANO'),), end='30/06/2026', code='01234567890', measure='M1C1I1.01'):
    return {'CUP': cup, 'Finanziamento PNRR': funding, 'Missione': mission, 'Descrizione Missione': f'Missione {mission}',
            'Codice Univoco Misura': measure, 'Codice Univoco Submisura': 'M1C1I1.01.00', 'Descrizione Misura': 'Prova',
            'Amministrazione Titolare': 'MINISTERO', 'Localizzazioni': json.dumps([[*place, '100,00'] for place in places]),
            'Stato Avanzamento Progetto': state, 'Data Fine Progetto Prevista': end, 'Titolo Progetto': cup,
            'Codice Fiscale Soggetto Attuatore': code, 'Soggetto Attuatore': 'COMUNE'}


LAZIO = ('012', 'LAZIO', '058', 'ROMA', '091', 'ROMA')
MILANO = ('003', 'LOMBARDIA', '015', 'MILANO', '146', 'MILANO')


class PnrrSintesiTests(unittest.TestCase):
    def setUp(self):
        self.rows = [row('A'), row('B', funding='', state='Concluso', end=''), row('C', places=(MILANO, LAZIO), mission='M2'),
                     row('D', places=(), code='****************'), row('N/A', funding='1000', places=(), state='N/A'), row('E', measure='')]
        # [funding PNRR, funding total, paid PNRR, paid total]: B and D have no payment row.
        self.entries = [[10000, 0, 4000, 0], [None, 0, None, None], [10000, 0, 0, 0], [10000, 0, None, None], [100000, 0, 100000, 0], [10000, 0, 10000, 0]]
        self.payments = {'coverage': {'matchedRows': 4}, 'totals': {'matchedPaymentPnrrCents': 114000}}

    def build(self): return etl.summarise(self.rows, self.entries)

    def by(self, field): return {item['code']: item for item in self.build()[field]}

    def test_missing_payment_is_counted_apart_from_zero(self):
        lombardia = self.by('regions')['003']
        self.assertEqual((lombardia['registrations'], lombardia['withPaymentRow'], lombardia['paidCents']), (3, 2, 14000))

    def test_registration_in_two_regions_is_not_given_to_either(self):
        regions = self.by('regions')
        self.assertEqual(regions[etl.MULTIPLE]['fundingCents'], 10000)
        self.assertNotIn('012', regions)
        self.assertEqual(regions[etl.MISSING]['registrations'], 1)

    def test_tax_credit_stays_in_missions_but_not_in_places_or_sizes(self):
        summary = self.build()
        self.assertEqual(summary['taxCredits'][0]['fundingCents'], 100000)
        self.assertEqual(self.by('missions')['M1']['fundingCents'], 130000)
        self.assertEqual(sum(item['registrations'] for item in summary['sizes']), 5)
        self.assertNotIn('N/A', [item['cup'] for item in summary['largest']])

    def test_masked_implementers_are_not_listed_and_missing_dates_are_named(self):
        self.assertNotIn('****************', self.by('implementers'))
        self.assertEqual(self.by('endYears')['non indicato']['registrations'], 1)

    def test_row_without_measure_code_keeps_the_measure_of_its_submeasure(self):
        self.assertEqual(self.by('measures')['M1C1I1.01']['registrations'], 6)

    def test_every_partition_must_reconcile(self):
        summary = self.build()
        etl.reconcile(summary, 6, self.payments)
        for field in ('missions', 'regions', 'sizes', 'endYears', 'administrations', 'measures', 'states'):
            with self.subTest(field=field):
                broken = json.loads(json.dumps(summary)); broken[field][0]['fundingCents'] += 1
                with self.assertRaisesRegex(etl.SourceError, field): etl.reconcile(broken, 6, self.payments)
        with self.assertRaisesRegex(etl.SourceError, 'pagamenti'): etl.reconcile(summary, 7, self.payments)

    def test_misaligned_or_shorter_payments_block_the_summary(self):
        self.entries[0][0] = 9999
        with self.assertRaisesRegex(etl.SourceError, 'riga 1'): self.build()
        self.entries[0][0] = 10000; self.entries.pop()
        with self.assertRaises(ValueError): self.build()

    def test_places_count_a_registration_once_and_keep_old_and_new_codes(self):
        meda_old = ('003', 'LOMBARDIA', '015', 'MILANO', '138', 'MEDA'); meda_new = ('003', 'LOMBARDIA', '108', 'MONZA', '030', 'MEDA')
        names = etl.places([row('A', places=(meda_old, meda_old)), row('B', places=(meda_new,)), row('C', places=(('000', 'AMBITO NAZIONALE', '000', '', '000', ''),))])
        self.assertEqual(names['municipalities'], {'015138': ['MEDA', 1], '108030': ['MEDA', 1]})
        self.assertEqual(sorted(names['provinces']), ['015', '108'])
        with self.assertRaisesRegex(etl.SourceError, 'due nomi'):
            etl.places([row('A'), row('B', places=(('003', 'LOMBARDIA', '015', 'MILANO', '146', 'ALTRO'),))])


if __name__ == '__main__':
    unittest.main()
