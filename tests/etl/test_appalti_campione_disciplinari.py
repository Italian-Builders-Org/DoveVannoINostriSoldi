import unittest

import appalti_campione_disciplinari as camp


def riga(cig, natura="SERVIZI", importo="200000", sezione="SEZIONE REGIONALE LAZIO", scelta="PROCEDURA APERTA"):
    return {
        "cig": cig,
        "oggetto_principale_contratto": natura,
        "importo_lotto": importo,
        "sezione_regionale": sezione,
        "tipo_scelta_contraente": scelta,
        "oggetto_lotto": f"Oggetto {cig}",
        "denominazione_amministrazione_appaltante": "Ente",
    }


class StratiTest(unittest.TestCase):
    def test_area_da_sezione_regionale(self):
        self.assertEqual(camp.area("SEZIONE REGIONALE LAZIO"), "Centro")
        self.assertEqual(camp.area("SEZIONE REGIONALE SICILIA"), "Sud e Isole")
        self.assertEqual(camp.area("SEZIONE REGIONALE PROVINCIA AUTONOMA DI BOLZANO"), "Nord Est")
        self.assertIsNone(camp.area("SEZIONE CENTRALE"))

    def test_fasce_di_valore_ai_confini(self):
        self.assertIsNone(camp.fascia(39999.99))
        self.assertEqual(camp.fascia(40000), "40 mila-140 mila")
        self.assertEqual(camp.fascia(140000), "140 mila-1 mln")
        self.assertEqual(camp.fascia(1_000_000), "1-5 mln")
        self.assertEqual(camp.fascia(5_000_000), "5 mln e oltre")

    def test_escluse_le_procedure_senza_disciplinare(self):
        self.assertFalse(camp.ammissibile(riga("A", scelta="AFFIDAMENTO DIRETTO")))
        self.assertFalse(camp.ammissibile(riga("B", importo="")))
        self.assertFalse(camp.ammissibile(riga("C", natura="")))
        self.assertTrue(camp.ammissibile(riga("D")))


class CampioneTest(unittest.TestCase):
    def setUp(self):
        self.righe = [riga(f"S{i:03d}") for i in range(20)] + [riga(f"L{i:03d}", natura="LAVORI") for i in range(3)]

    def test_campione_ripetibile_con_lo_stesso_seme(self):
        a = camp.estrai(self.righe, per_strato=5, quota_doppia=0.2, seme=7)
        b = camp.estrai(self.righe, per_strato=5, quota_doppia=0.2, seme=7)
        self.assertEqual([r["cig"] for r in a], [r["cig"] for r in b])

    def test_strato_piccolo_preso_tutto_senza_duplicati(self):
        campione = camp.estrai(self.righe, per_strato=5, quota_doppia=0.2, seme=7)
        cig = [r["cig"] for r in campione]
        self.assertEqual(len(cig), len(set(cig)))
        lavori = [r for r in campione if r["natura"] == "LAVORI"]
        self.assertEqual(len(lavori), 3)
        self.assertEqual(len(campione), 8)

    def test_doppia_codifica_almeno_una_per_strato(self):
        campione = camp.estrai(self.righe, per_strato=5, quota_doppia=0.2, seme=7)
        for strato in {r["strato"] for r in campione}:
            doppie = [r for r in campione if r["strato"] == strato and r["doppia_codifica"] == "si"]
            self.assertGreaterEqual(len(doppie), 1, strato)

    def test_peso_di_campionamento(self):
        campione = camp.estrai(self.righe, per_strato=5, quota_doppia=0.2, seme=7)
        servizi = [r for r in campione if r["natura"] == "SERVIZI"]
        self.assertAlmostEqual(servizi[0]["peso"], 20 / 5)


class AccordoTest(unittest.TestCase):
    def test_kappa_perfetto_e_casuale(self):
        self.assertAlmostEqual(camp.kappa_cohen(["a", "b", "a"], ["a", "b", "a"]), 1.0)
        self.assertAlmostEqual(camp.kappa_cohen(["a", "a", "b", "b"], ["a", "b", "a", "b"]), 0.0)

    def test_kappa_rifiuta_liste_diverse(self):
        with self.assertRaises(ValueError):
            camp.kappa_cohen(["a"], ["a", "b"])


if __name__ == "__main__":
    unittest.main()
