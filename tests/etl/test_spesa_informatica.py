"""Rischi coperti: codici SIOPE misti contati come informatica, tetti di accordi quadro e
partite IVA scambiati per prezzi, contratti contati due volte, persone nominate."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts/etl"))
import spesa_informatica as si  # noqa: E402


def contratto(cig, **k):
    base = dict(cig=cig, aq="", anno=2024, valore=100_000.0, natura="SERVIZI", cpv="72000000", sa_cf="1", sa="ENTE",
                modalita="CONTRATTO D'APPALTO", tipo="PROCEDURA APERTA", testo="", pnrr="")
    return {**base, **k}


class Pagamenti(unittest.TestCase):
    def test_codici_misti_e_statali_restano_fuori(self):
        self.assertEqual(si.categoria("1.03.02.07.006", "PRO"), "licenze")
        self.assertEqual(si.categoria("5205", "SAN"), "licenze")
        self.assertEqual(si.categoria("3212", "SAN"), "software")
        for codice, comparto in (("3208", "SAN"), ("2204", "SAN"), ("1.03.02.07.007", "PRO"), ("052", "STA"), ("3212", "PRO")):
            self.assertIsNone(si.categoria(codice, comparto), codice)

    def test_riclassificazione_non_crea_una_categoria_nuova(self):
        # La sanità lombarda passa dal codice .011 al .999 nel 2022: stessa voce per il lettore.
        self.assertEqual(si.categoria("1.03.02.19.011", "REG"), si.categoria("1.03.02.19.999", "REG"))

    def test_gestione_sanitaria_della_regione_sta_nella_sanita(self):
        self.assertEqual(si.gruppo("REG", "REG_GEST_SAN"), "sanita")
        self.assertEqual(si.gruppo("REG", "REGIONE"), "regioni")

    def test_enti_presenti_ogni_anno(self):
        tot = {"a": {2019: 1, 2020: 1}, "b": {2020: 5}}
        self.assertEqual(si.presenti_sempre(tot, (2019, 2020)), {"a"})

    def test_buco_di_un_anno_solo(self):
        tot = {"sparito": {2022: 5, 2024: 6}, "nuovo": {2024: 6}, "intero": {2022: 5, 2023: 1, 2024: 6}}
        self.assertEqual(si.assenti(tot, 2023), {"sparito"})


class ImportiImpossibili(unittest.TestCase):
    def test_partita_iva_al_posto_del_prezzo(self):
        self.assertEqual(si.importo_partita_iva(384350435.0, {"00384350435"}), "00384350435")
        self.assertIsNone(si.importo_partita_iva(384350436.0, {"00384350435"}))
        self.assertIsNone(si.importo_partita_iva(384350435.5, {"00384350435"}))
        self.assertIsNone(si.importo_partita_iva(40000.0, {"00000040000"}))

    def test_tetto_dell_accordo_copiato(self):
        righe = [
            contratto("PIENO", aq="Q", valore=10e6), contratto("PARTE", aq="Q", valore=4e6),
            contratto("R1", aq="Z", valore=6e6), contratto("R2", aq="Z", valore=6e6),
            contratto("PICCOLO", aq="P", valore=900_000.0), contratto("IGNOTO", aq="X", valore=50e6),
        ]
        tetti = {"Q": 10e6, "Z": 10e6, "P": 900_000.0}
        self.assertEqual(si.tetti_copiati(righe, tetti), {"PIENO": "tetto", "R1": "ripetuto", "R2": "ripetuto"})


class Contratti(unittest.TestCase):
    def test_canale(self):
        c = lambda **k: si.canale(contratto("x", **k))  # noqa: E731
        self.assertEqual(c(tipo="AFFIDAMENTO DIRETTO", modalita="CONTRATTO D'APPALTO DISCENDENTE DA ACCORDO QUADRO/CONVENZIONE SENZA SUCCESSIVO CONFRONTO COMPETITIVO"), "adesione")
        self.assertEqual(c(tipo="AFFIDAMENTO DIRETTO IN ADESIONE AD ACCORDO QUADRO/CONVENZIONE"), "adesione")
        self.assertEqual(c(tipo="AFFIDAMENTO DIRETTO A SOCIETA' IN HOUSE"), "inhouse")
        self.assertEqual(c(tipo="AFFIDAMENTO DIRETTO"), "diretto")
        self.assertEqual(c(tipo="PROCEDURA NEGOZIATA SENZA PREVIA PUBBLICAZIONE"), "negoziata")
        self.assertEqual(c(), "gara")

    def test_tipo_dal_cpv(self):
        for cpv, tipo in (("48000000-8", "licenze"), ("72268000-1", "licenze"), ("72260000-5", "software"), ("72224000-1", "consulenza"),
                          ("30213100-6", "apparati"), ("72400000-4", "reti"), ("32420000-3", "reti"), ("72500000-0", "gestione"),
                          ("30125100-2", None), ("45000000-7", None), ("71356300-1", None)):
            self.assertEqual(si.tipo_cpv(cpv), tipo, cpv)

    def test_cloud_solo_parole_intere(self):
        self.assertTrue(si.cloud("Servizi SaaS per il protocollo"))
        self.assertTrue(si.cloud("ADESIONE POLO STRATEGICO NAZIONALE"))
        self.assertFalse(si.cloud("LAWS E PAASCHE"))

    def test_quadri_esclusi_e_cig_contato_una_volta(self):
        righe = [contratto("A"), contratto("A"), contratto("Q", modalita="ACCORDO QUADRO"), contratto("M"), contratto("D", aq="M"),
                 contratto("B", valore=39_999.0)]
        self.assertEqual(sorted(r["cig"] for r in si.perimetro(righe, set())), ["A", "D"])
        self.assertEqual(sorted(r["cig"] for r in si.perimetro(righe, {"A"})), ["D"])


class Subappalti(unittest.TestCase):
    def test_quota(self):
        base = [("a", 2022, 200_000.0, "LAVORI", "45", "1", "X"), ("b", 2022, 50_000.0, "LAVORI", "45", "1", "X"), ("c", 2022, 6e6, "SERVIZI", "72", "2", "Y")]
        out = si.quote(base, {"a", "zzz"}, lambda t: t[3])
        self.assertEqual(out, {"LAVORI": (2, 1), "SERVIZI": (1, 0)})

    def test_fasce(self):
        self.assertEqual([si.fascia(v) for v in (40e3, 149_999, 150e3, 1e6, 5e6)], ["40-150 mila", "40-150 mila", "150 mila-1 milione", "1-5 milioni", "oltre 5 milioni"])


class Nomi(unittest.TestCase):
    def test_persone_mai_nominate(self):
        self.assertIsNone(si.nome_impresa("RSSMRA80A01H501U", "ROSSI MARIO", ""))
        self.assertIsNone(si.nome_impresa("00000000000", "ROSSI DI ROSSI MARIO", "DITTA INDIVIDUALE"))
        self.assertIsNone(si.nome_impresa("02102821002", "IMPRESA INESISTENTE", "IMPRESA"))
        self.assertEqual(si.nome_impresa("00488410010", "TIM S.P.A.", "IMPRESA"), "TIM S.P.A.")

    def test_stessa_impresa_con_due_codici(self):
        self.assertEqual(si.impresa("02066400405"), si.impresa("06188330150"))


if __name__ == "__main__":
    unittest.main()
