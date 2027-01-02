"""Verifiche offline sul perimetro sisma 2016."""
from __future__ import annotations

import csv
import io
import json
import re
import unittest
from decimal import Decimal

import sisma_2016 as sisma
import sisma_2016_aperti as aperti

CODICE_FISCALE = re.compile(rb"\b[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-EHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]\b", re.I)
EMAIL = re.compile(rb"[\w.\-]+@[\w\-]+\.\w")


class Sisma2016EtlTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.spec = json.loads(sisma.SPEC_PATH.read_text(encoding="utf-8"))
        cls.payloads = sisma.build_payloads(cls.spec)
        cls.studio = sisma.build_study_snapshot(cls.spec, cls.payloads)
        cls.elenco = aperti.contratti(cls.spec)
        cls.per_cig = {c["cig"]: c for c in cls.elenco}

    def righe(self, codice: str) -> list[dict[str, str]]:
        return list(csv.DictReader(io.StringIO(self.payloads[codice].decode()), delimiter="|"))

    def test_corpus_e_studio_coincidono_con_i_file_pubblicati(self):
        sisma.check_corpus(self.spec, self.payloads)
        sisma.check_study(self.spec, self.studio)

    def test_fa_10_e_una_rinuncia_non_una_fase_iniziale(self):
        self.assertEqual(aperti.macrofase("FA_10 - Rinunce/Revoche"), "rinunce")
        self.assertEqual(aperti.macrofase("FA_1 - Rup nominato"), "pre_lavori")
        with self.assertRaises(aperti.ApertiError):
            aperti.macrofase("FA_11 - Sconosciuta")
        macro = self.studio["pubblicaMacrofasi"]
        self.assertEqual({k: v["interventi"] for k, v in macro.items()}, {"non_avviati": 93, "pre_lavori": 2339, "in_corso": 548, "conclusi": 684, "rinunce": 3})
        opere = sum(Decimal(r["Importo programmato esclusi OC 126 (euro)"] or 0) for r in self.righe("sisma-2016-pubblica-opere"))
        # Le fasi della fonte sono arrotondate riga per riga al centesimo.
        self.assertAlmostEqual(sum(v["importoCents"] for v in macro.values()) / 100, float(opere), delta=0.2)

    def test_un_cig_una_riga_un_importo(self):
        self.assertEqual(len(self.per_cig), len(self.elenco))
        scelta, discordi = aperti.aggiudicazione([
            {"importo": "100", "data": "2024-01-01", "id_aggiudicazione": "1"},
            {"importo": "100.0", "data": "2024-01-01", "id_aggiudicazione": "2"},
        ])
        self.assertEqual((Decimal(scelta["importo"]), discordi), (Decimal(100), False))
        gare = {r["CIG"]: r for r in self.righe("sisma-2016-gare")}
        self.assertEqual(self.studio["gare"]["cigUnici"], len(gare))
        self.assertEqual(self.studio["gare"]["baseAstaCents"], sum(int(Decimal(r["Importo base d'asta (euro)"] or 0) * 100) for r in gare.values()))

    def test_accordi_quadro_e_importi_dubbi_restano_fuori_dai_contratti(self):
        lotto = self.per_cig["9233241782"]
        self.assertEqual(lotto["natura"], aperti.ACCORDO)
        errore = self.per_cig["B2E12BB370"]  # verifica di un progetto registrata per 2,3 miliardi
        self.assertIn(aperti.NOTA_DIRETTO, errore["note"])
        self.assertFalse(aperti.nelle_somme(errore))
        doppio = [c for c in self.elenco if c["cig"] in ("A063A2586A", "B3F339C7AB")]
        self.assertEqual(sum(aperti.nelle_somme(c) for c in doppio), 1)
        singoli = self.studio["contratti"]["singoli"]
        atteso = sum(c["importo"] for c in self.elenco if aperti.nelle_somme(c) and c["natura"] in (aperti.SINGOLO, aperti.DERIVATO))
        self.assertEqual(singoli["importoCents"], aperti.centesimi(atteso))
        self.assertEqual(sum(v["contratti"] for v in self.studio["contratti"]["perSettore"]), singoli["numero"])
        self.assertLess(singoli["importoCents"], 2_000_000_000_00)

    def test_importo_di_un_raggruppamento_non_finisce_a_una_sola_impresa(self):
        def contratto(importo, imprese, senza=0):
            return {"importo": Decimal(importo), "imprese": imprese, "nonNominati": senza}
        esito = aperti.imprese_affidatarie([
            contratto(10, [("1", "ALFA SRL")]), contratto(5, [("1", "ALFA S.R.L.")]),
            contratto(100, [("1", "ALFA SRL"), ("2", "BETA SPA")]), contratto(7, [("2", "BETA SPA")], 1), contratto(3, []),
        ])
        self.assertEqual([(v["contratti"], v["importoCents"]) for v in esito["prime"]], [(2, 1500)])
        self.assertEqual((esito["gruppo"]["importoCents"], esito["altri"]["importoCents"]), (10000, 1000))
        imprese = self.studio["imprese"]
        self.assertAlmostEqual(sum(imprese[k]["importoCents"] for k in ("una", "gruppo", "altri")), self.studio["contratti"]["singoli"]["importoCents"], delta=2)

    def test_ribassi_e_date_impossibili_sono_segnalati(self):
        self.assertFalse(aperti.ribasso_valido("100"))
        self.assertFalse(aperti.ribasso_valido("-32.81"))
        self.assertTrue(aperti.ribasso_valido("15.5"))
        self.assertIn(aperti.NOTA_TERMINE, self.per_cig["BB45B94F7D"]["note"])
        self.assertEqual(self.per_cig["BB45B94F7D"]["termine"], "")
        negativi = [r for r in self.righe("sisma-2016-sospensioni") if r["Giorni"].startswith("-")]
        self.assertEqual(negativi, [])

    def test_confronto_delle_fasi_solo_su_identificativi_univoci(self):
        opere = aperti.confronto_opere(self.spec)
        self.assertEqual(len(opere), 3667)
        ripetuti = [o for o in opere if o["id"].upper().startswith("ES_XX")]
        self.assertTrue(ripetuti)
        self.assertTrue(all(o["esito"] in ("Non confrontabile", "Non presente nel 2025") for o in ripetuti))
        for o in opere:
            if o["esito"] == "Stessa fase":
                self.assertEqual(aperti.numero_fase(o["fase2025"]), aperti.numero_fase(o["fase2026"]))

    def test_nessun_dato_personale_nei_file_pubblicati(self):
        for codice, contenuto in self.payloads.items():
            self.assertIsNone(CODICE_FISCALE.search(contenuto), codice)
            self.assertIsNone(EMAIL.search(contenuto), codice)
        for r in self.righe("sisma-2016-subappalti"):
            if r["Tipo di subappaltatore"] != "impresa o ente":
                self.assertEqual((r["Subappaltatore"], r["CF subappaltatore"]), ("", ""))

    def test_le_somme_restano_dentro_uno_stato_contabile(self):
        quadro = self.studio["quadro"]
        self.assertEqual(len({(r["canale"], r["stato"]) for r in quadro}), len(quadro))
        self.assertFalse([r for r in quadro if r["canale"].lower().startswith("totale")])
        self.assertTrue(all(r["url"].startswith("https://") for r in quadro))
        privata = {r["stato"]: r["importoCents"] for r in quadro if r["canale"] == "Ricostruzione privata"}
        regioni = self.studio["privataRegioni"]
        self.assertAlmostEqual(privata["Concesso"], sum(r["concessoCents"] for r in regioni), delta=4)
        self.assertAlmostEqual(privata["Liquidato (CDP)"], sum(r["liquidatoCents"] for r in regioni), delta=4)


if __name__ == "__main__":
    unittest.main()
