import unittest

import appalti_formule_simulazione as sim


class FormuleTest(unittest.TestCase):
    """Valori calcolati a mano sullo scenario base: offerte con ribasso 10, 20 e 30%."""

    def setUp(self):
        self.offerte = [10.0, 20.0, 30.0]

    def test_lineare_proporzionale_al_ribasso_massimo(self):
        self.assertAlmostEqual(sim.lineare(10, self.offerte), 1 / 3)
        self.assertAlmostEqual(sim.lineare(30, self.offerte), 1.0)

    def test_prezzo_minimo_su_prezzo_offerto(self):
        # prezzo minimo 70, prezzo offerto 90
        self.assertAlmostEqual(sim.prezzo_minimo(10, self.offerte), 70 / 90)

    def test_bilineare_sotto_e_sopra_la_media(self):
        # media 20: sotto la media coefficiente X * R / Rmedia, sopra X + (1 - X) * quota residua
        self.assertAlmostEqual(sim.bilineare(10, self.offerte, x=0.9), 0.45)
        self.assertAlmostEqual(sim.bilineare(20, self.offerte, x=0.9), 0.9)
        self.assertAlmostEqual(sim.bilineare(30, self.offerte, x=0.9), 1.0)

    def test_concava_con_esponente(self):
        self.assertAlmostEqual(sim.concava(10, self.offerte, alfa=0.5), (1 / 3) ** 0.5)

    def test_tetto_punteggio_pieno_oltre_la_soglia(self):
        self.assertAlmostEqual(sim.con_tetto(10, self.offerte, tetto=20), 0.5)
        self.assertAlmostEqual(sim.con_tetto(30, self.offerte, tetto=20), 1.0)

    def test_offerta_unica_prende_il_massimo_nelle_formule_relative(self):
        for nome, formula in sim.FORMULE.items():
            if nome.startswith("Con tetto"):
                continue
            with self.subTest(formula=nome):
                self.assertAlmostEqual(formula(15, [15.0]), 1.0)

    def test_tetto_assoluto_anche_con_offerta_unica(self):
        # il tetto non dipende dalle altre offerte: 15% su tetto 20% vale 0,75 anche se è l'unica offerta
        self.assertAlmostEqual(sim.FORMULE["Con tetto al 20%"](15, [15.0]), 0.75)

    def test_ribasso_zero_non_divide_per_zero(self):
        for nome, formula in sim.FORMULE.items():
            with self.subTest(formula=nome):
                valore = formula(0, [0.0, 0.0])
                self.assertGreaterEqual(valore, 0.0)
                self.assertLessEqual(valore, 1.0)

    def test_ribasso_fuori_scenario_rifiutato(self):
        with self.assertRaises(ValueError):
            sim.lineare(40, self.offerte)
        with self.assertRaises(ValueError):
            sim.lineare(-1, [-1.0, 10.0])

    def test_righe_nel_modello_degli_indicatori(self):
        righe = sim.righe_indicatori(pesi=(20, 30))
        chiavi = {(r["indicatore"], r["periodo"], r["dimensione"], r["categoria"], r["sottocategoria"]) for r in righe}
        self.assertEqual(len(chiavi), len(righe), "righe duplicate")
        self.assertEqual(len(righe), len(sim.FORMULE) * 3 * 2 + len(sim.FORMULE) * 2)
        for r in righe:
            self.assertEqual(r["fonte_id"], sim.FONTE_ID)
            self.assertIsNotNone(r["valore"])
        # il divario tra 30% e 10% di ribasso misura quanto la formula appiattisce le offerte
        divario = {r["categoria"]: r["valore"] for r in righe if r["indicatore"] == "divario_punti_30_10" and r["periodo"] == "peso 30"}
        self.assertGreater(divario["Lineare"], divario["Concava (radice)"])
        self.assertGreater(divario["Lineare"], divario["Con tetto al 20%"])


if __name__ == "__main__":
    unittest.main()
