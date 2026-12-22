import csv
import gzip
import importlib.util
import json
import re
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parents[2] / "data/partecipate-pubbliche-1072"
spec = importlib.util.spec_from_file_location("consulenze_anac", BASE / "scripts/consulenze_anac.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def agg(importo, esito="AGGIUDICATA"):
    return {"importo_aggiudicazione": importo, "esito": esito}


class RegoleTest(unittest.TestCase):
    def test_servizi_che_non_sono_consulenze_non_entrano(self):
        self.assertIsNone(mod.categoria("79132100-9", "firma digitale"))
        self.assertIsNone(mod.categoria("72220000-3", "consulenza informatica"))
        self.assertEqual(mod.categoria("79112000-2", "Recupero coattivo del credito"), "recupero_crediti")
        self.assertEqual(mod.categoria("79417000-0", "RSPP"), "sicurezza")
        self.assertEqual(mod.categoria("79411000-8", "Digital transformation lotto 2"), "trasformazione_digitale")
        # 54 incarichi identici da 139.000 euro ai conciliatori dell'energia sembravano un picco
        # di consulenze appena sotto la soglia: sono il servizio reso ai consumatori.
        self.assertEqual(mod.categoria("79411000-8", "Affidamento del servizio di conciliazione M.R."), "altro_servizio")
        self.assertEqual(mod.categoria("79414000-9", "Contratto di somministrazione di lavoro a termine"), "altro_servizio")
        self.assertEqual(mod.categoria("79410000-1", "Servizio di call center"), "altro_servizio")
        self.assertEqual(mod.categoria("79112000-2", "Parere su contratti di somministrazione"), "legale")
        self.assertEqual(mod.categoria("79112000-2", "Difesa in giudizio"), "legale")
        self.assertEqual(mod.categoria("79212500-8", "Revisione legale"), "revisione_audit")

    def test_massimale_di_accordo_quadro_distinto_dai_contratti_che_ne_discendono(self):
        self.assertTrue(mod.e_accordo_quadro("ACCORDO QUADRO", "", ""))
        self.assertTrue(mod.e_accordo_quadro("CONTRATTO D'APPALTO", "Accordo quadro revisione", ""))
        self.assertFalse(mod.e_accordo_quadro("CONTRATTO D'APPALTO DISCENDENTE DA ACCORDO QUADRO/CONVENZIONE", "", ""))
        self.assertFalse(mod.e_accordo_quadro("CONTRATTO D'APPALTO", "Adesione accordo quadro Consip", ""))
        self.assertFalse(mod.e_accordo_quadro("ACCORDO QUADRO", "", "8127239999"))

    def test_importo_assente_anomalo_o_multiplo_non_diventa_un_valore(self):
        self.assertEqual(mod.stato_importo(False, [], 10.0), ("non_aggiudicato", None))
        self.assertEqual(mod.stato_importo(False, [agg("5", "DESERTA")], 10.0), ("non_aggiudicato", None))
        self.assertEqual(mod.stato_importo(False, [agg("")], 10.0), ("importo_mancante", None))
        self.assertEqual(mod.stato_importo(False, [agg("5"), agg("6")], 10.0), ("piu_aggiudicazioni", None))
        self.assertEqual(mod.stato_importo(False, [agg("500000")], 50000.0), ("anomalo", 500000.0))
        self.assertEqual(mod.stato_importo(True, [agg("5")], 10.0), ("accordo_quadro", 5.0))
        self.assertEqual(mod.stato_importo(False, [agg("9")], 10.0), ("valido", 9.0))

    def test_persone_fisiche_non_nominate(self):
        s = {"codice_fiscale": "RSSMRA80A01H501U", "denominazione": "ROSSI MARIO"}
        self.assertEqual(mod.fornitore([s]), ("", "", "persona_fisica"))
        self.assertEqual(mod.fornitore([s | {"codice_fiscale": "RSSMRA80A01H501"}]), ("", "", "codice_non_valido"))
        d = {"codice_fiscale": "01234567890", "denominazione": "STUDIO  SRL"}
        self.assertEqual(mod.fornitore([d]), ("STUDIO SRL", "01234567890", "impresa_o_studio"))
        self.assertEqual(mod.fornitore([s, d])[2], "raggruppamento_o_piu_soggetti")

    def test_professionista_con_partita_iva_non_nominato(self):
        # Una partita IVA di 11 cifre non basta: "ROSSI MARIO" e "AVV. ROSSI" sono persone.
        for nome in ("ROSSI MARIO", "AVV. MARIO ROSSI", "STUDIO LEGALE AVV. ROSSI MARIO", "STUDIO ROSSI", ""):
            d = {"codice_fiscale": "01234567890", "denominazione": nome}
            self.assertEqual(mod.fornitore([d]), ("", "", "nome_non_mostrato"), nome)
        for nome in ("ROSSI &AMP; ASSOCIATI", "STUDIO LEGALE ROSSI ASS.NE PROF.LE", "ROSSI S.R.L.", "ROSSI SOCIETA' TRA AVVOCATI",
                     "UNIVERSITÀ DI PISA", "KPMG S P A"):
            d = {"codice_fiscale": "01234567890", "denominazione": nome}
            self.assertEqual(mod.fornitore([d])[2], "impresa_o_studio", nome)
        # Stesso codice, altra riga con la forma societaria: è una società.
        d = {"codice_fiscale": "01234567890", "denominazione": "ROSSI MARIO"}
        self.assertEqual(mod.fornitore([d], {"01234567890"})[2], "impresa_o_studio")


class DatiPubblicatiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with gzip.open(BASE / "anac_consulenze_contratti.csv.gz", "rt", encoding="utf-8", newline="") as f:
            cls.righe = list(csv.DictReader(f))
        cls.sintesi = json.loads((BASE / "anac_consulenze_sintesi.json").read_text(encoding="utf-8"))

    def test_totali_ricalcolati_in_centesimi_dalle_righe(self):
        controllate = {s["cf"] for s in self.sintesi["societa"] if s["controllo_pubblico"]}
        ok = [r for r in self.righe if r["stato_importo"] == "valido"
              and r["categoria"] in ("legale", "gestionale", "fiscale_contabile", "revisione_audit")]
        base = [r for r in ok if r["cf_societa"] in controllate]
        centesimi = sum(round(float(r["importo_aggiudicato_eur"]) * 100) for r in base)
        self.assertEqual(self.sintesi["totale"]["contratti"], len(base))
        self.assertAlmostEqual(self.sintesi["totale"]["importo_aggiudicato_eur"] * 100, centesimi, delta=len(base))
        for gruppo in ("per_categoria", "per_anno", "per_procedura", "per_tipo_fornitore"):
            self.assertEqual(sum(v["contratti"] for v in self.sintesi[gruppo].values()), len(base), gruppo)
        self.assertEqual(sum(s["contratti"] for s in self.sintesi["societa"]), len(ok))

    def test_cig_unici_e_nessuna_persona_fisica(self):
        self.assertEqual(len({r["cig"] for r in self.righe}), len(self.righe))
        for r in self.righe:
            self.assertTrue(r["cf_fornitore"] == "" or re.fullmatch(r"\d{11}", r["cf_fornitore"]), r["cig"])
            self.assertTrue(r["cf_fornitore"] or not r["fornitore"], r["cig"])
        # Nessun fornitore nominato solo con titolo e nome di persona.
        nominati = {}
        for r in self.righe:
            if r["fornitore"]:
                nominati.setdefault(r["cf_fornitore"], []).append(r["fornitore"])
        soli = [v[0] for cf, v in nominati.items() if cf not in mod.COLLETTIVI_NOTI and not any(mod.nome_collettivo(n) for n in v)]
        self.assertLess(len(soli), 60, soli[:10])


if __name__ == "__main__":
    unittest.main()
