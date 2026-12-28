"""Rischi dell'aggregazione dei ritardi: stazioni spezzate o doppie, conti che non tornano, mesi persi, dato mancante scambiato per zero."""
import unittest

from ritardi_treni import COLONNE, aggrega, indice_stazioni, mesi_attesi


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


if __name__ == "__main__":
    unittest.main()
