"""Rischi dell'aggregazione dei ritardi: stazioni spezzate o doppie, conti che non tornano, mesi persi, dato mancante scambiato per zero."""
import unittest

from ritardi_treni import COLONNE, aggrega, aggrega_tratte, indice_stazioni, mesi_attesi


def riga(mese="2025-06", stazione="ALFA", categoria="REG", **altro):
    base = dict(mese=mese, nome_stazione=stazione, categoria=categoria, fermate_totali=100, fermate_servite=95, fermate_soppresse=3, non_rilevate=2,
                fermate_con_misura=90, in_ritardo=30, in_orario=40, in_anticipo=20, ritardo_medio=2.5, giorni_coperti=30, giorni_attesi=30)
    base.update(altro)
    return tuple(base[c] for c in COLONNE)


SPEC = [{"nome": "Alfa", "lat": 45.0, "lon": 9.0, "regione": "03", "fonte": ["ALFA", "ALFA C.LE"]},
        {"nome": "Bivio", "lat": None, "lon": None, "regione": None, "tecnico": True, "fonte": ["BIVIO"]}]


class RitardiTreni(unittest.TestCase):
    def test_a_renamed_station_stays_one(self):
        dati = aggrega([riga(), riga(stazione="ALFA C.LE", mese="2025-07")], SPEC, ["2025-06", "2025-07"])
        self.assertEqual(dati["anni"]["2025"]["tutti"][0], [200, 180, 60, 6, 450])
        self.assertEqual(dati["mesi"][0][1], [100, 90, 30, 3, 225])

    def test_technical_points_count_for_italy_but_are_no_station(self):
        dati = aggrega([riga(), riga(stazione="BIVIO")], SPEC, ["2025-06"])
        self.assertEqual(dati["italia"]["2025"]["tutti"][0], 200)
        self.assertEqual(len(dati["stazioni"]), 1)

    def test_unknown_name_stops_the_run(self):
        with self.assertRaisesRegex(ValueError, "OMEGA"):
            aggrega([riga(stazione="OMEGA")], SPEC, ["2025-06"])

    def test_one_source_name_cannot_feed_two_stations(self):
        with self.assertRaisesRegex(ValueError, "due stazioni"):
            indice_stazioni([*SPEC, {**SPEC[0], "nome": "Beta"}])

    def test_unknown_category_stops_the_run(self):
        with self.assertRaisesRegex(ValueError, "categoria"):
            aggrega([riga(categoria="XYZ")], SPEC, ["2025-06"])

    def test_counts_that_do_not_add_up_stop_the_run(self):
        for errore in ({"fermate_servite": 94}, {"in_ritardo": 31}, {"ritardo_medio": None}):
            with self.assertRaises(ValueError):
                aggrega([riga(**errore)], SPEC, ["2025-06"])

    def test_missing_month_and_repeated_row_stop_the_run(self):
        with self.assertRaisesRegex(ValueError, "2025-07"):
            aggrega([riga()], SPEC, ["2025-06", "2025-07"])
        with self.assertRaisesRegex(ValueError, "ripetuta"):
            aggrega([riga(), riga()], SPEC, ["2025-06"])

    def test_months_without_trains_are_missing_not_zero(self):
        dati = aggrega([riga(), riga(stazione="BIVIO", mese="2025-07")], SPEC, ["2025-06", "2025-07"])
        self.assertIsNone(dati["mesi"][0][1])
        self.assertIsNone(dati["anni"]["2025"]["alta"][0])

    def test_calendar_has_no_holes(self):
        self.assertEqual(mesi_attesi("2020-11", "2021-02"), ["2020-11", "2020-12", "2021-01", "2021-02"])


def tratta(mese="2025-06", da="ALFA", a="BETA", categoria="REG", numeri=(100, 90, 30, 40, 20, 5, 10, 400.0)):
    return (mese, da, a, categoria, *numeri)


class Tratte(unittest.TestCase):
    STAZIONI = [SPEC[0], SPEC[1], {"nome": "Beta", "lat": 45.1, "lon": 9.1, "regione": "03", "fonte": ["BETA"]}]
    TENUTE = [STAZIONI[0], STAZIONI[2]]

    def conta(self, *righe, mesi=("2024-12", "2025-06", "2025-07")):
        return aggrega_tratte(righe, self.STAZIONI, self.TENUTE, list(mesi))

    def test_two_spellings_and_two_months_are_one_route(self):
        partenze = self.conta(tratta(), tratta(da="ALFA C.LE", mese="2025-07"), tratta(categoria="IC"))
        self.assertEqual(partenze, [[(1, 1, 0, 200, 180, 60, 10, 800, 20, 2), (1, 1, 1, 100, 90, 30, 5, 400, 10, 2)], []])

    def test_direction_is_kept(self):
        partenze = self.conta(tratta(), tratta(da="BETA", a="ALFA", numeri=(50, 40, 1, 39, 0, 0, 0, 5.0)))
        self.assertEqual((partenze[0][0][3], partenze[1][0][3]), (100, 50))

    def test_a_station_with_itself_and_technical_points_are_no_route(self):
        self.assertEqual(self.conta(tratta(a="ALFA C.LE"), tratta(a="BIVIO")), [[], []])

    def test_broken_rows_stop_the_run(self):
        for rotta, testo in ((tratta(a="OMEGA"), "elenco rivisto"), (tratta(categoria="XYZ"), "categoria"), (tratta(mese="2031-01"), "mese"),
                             (tratta(numeri=(100, 90, 30, 40, 19, 5, 10, 400.0)), "non tornano"), (tratta(numeri=(94, 90, 30, 40, 20, 5, 10, 400.0)), "non tornano")):
            with self.subTest(testo), self.assertRaisesRegex(ValueError, testo):
                self.conta(rotta)
        with self.assertRaisesRegex(ValueError, "ripetuta"):
            self.conta(tratta(), tratta())


if __name__ == "__main__":
    unittest.main()
