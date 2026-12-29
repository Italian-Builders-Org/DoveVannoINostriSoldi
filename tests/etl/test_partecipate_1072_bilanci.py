import json
import re
import sys
import unittest
from decimal import Decimal
from pathlib import Path

RADICE = Path(__file__).resolve().parents[2]
BASE = RADICE / "data/partecipate-pubbliche-1072"
sys.path.insert(0, str(RADICE / "scripts/etl"))
import partecipate_1072_load as carico  # noqa: E402


def leggi(nome):
    return json.loads((BASE / nome).read_text(encoding="utf-8"))


class BilanciEIncarichiTest(unittest.TestCase):
    def test_gran_sasso_acqua_coincide_con_il_mef(self):
        # Due fonti indipendenti: il bilancio approvato e la rilevazione MEF.
        mef = next(s for s in leggi("mef_perdite_ricorrenti_2019_2023.json")["societa"] if s["cf"] == "00083520668")
        bilanci = {str(e["esercizio"]): e["voci"]["risultato_eur"]["valore"] for e in leggi("gran_sasso_acqua_2020_2025.json")["esercizi"]}
        for anno in ("2020", "2021", "2022", "2023"):
            self.assertAlmostEqual(bilanci[anno], mef["risultati_eur"][anno], delta=1, msg=anno)

    def test_patrimonio_gran_sasso_si_muove_con_il_risultato(self):
        # Senza ricapitalizzazioni la variazione del patrimonio segue il risultato (scarto: altre riserve).
        e = leggi("gran_sasso_acqua_2020_2025.json")["esercizi"]
        for prima, dopo in zip(e, e[1:]):
            variazione = dopo["voci"]["patrimonio_netto_eur"]["valore"] - prima["voci"]["patrimonio_netto_eur"]["valore"]
            self.assertLess(abs(variazione - dopo["voci"]["risultato_eur"]["valore"]), 200_000, dopo["esercizio"])

    def test_ogni_voce_di_bilancio_e_nella_riga_citata(self):
        schede = {s["id"] for s in leggi("schede_note_integrative.json")["societa"]}
        for v in leggi("contenzioso_consulenze_bilanci.json")["voci"]:
            self.assertIn(v["scheda"], schede)
            cifre = {int(c.replace(".", "")) for c in re.findall(r"\d[\d.]*\d", v["riga_del_bilancio"])}
            scala = 1000 if v["arrotondato_alle_migliaia"] else 1
            for k in ("valore_eur", "valore_anno_precedente_eur"):
                if v[k] is not None:
                    self.assertIn(v[k] // scala, cifre, v["voce"])

    def test_incarichi_completi_riconciliati_e_senza_nomi(self):
        d = leggi("gran_sasso_acqua_incarichi.json")
        righe = d["incarichi"]
        self.assertEqual(len(righe), d["schede_dichiarate_dal_portale"])
        self.assertEqual(len({r["id_scheda"] for r in righe}), len(righe))
        unici = [r for r in righe if not r["ripetizione"]]
        self.assertAlmostEqual(sum(r["compenso_eur"] for r in unici), d["totale"]["compenso_eur"], places=2)
        for gruppo in ("per_categoria", "per_anno_atto"):
            self.assertEqual(sum(g["incarichi"] for g in d[gruppo].values()), len(unici))
            self.assertAlmostEqual(sum(g["compenso_eur"] for g in d[gruppo].values()), d["totale"]["compenso_eur"], places=2)
        # Un "Importo Compenso" a zero con compenso fisso valorizzato non è un incarico gratuito.
        self.assertTrue(any(r["importo_compenso_portale_eur"] == 0 and r["compenso_eur"] > 0 for r in righe))
        # Gli oggetti rari degli incarichi legali citano le parti in causa.
        for r in righe:
            if r["categoria"] in ("legale_e_contenzioso", "recupero_crediti") and r["oggetto"] is not None:
                self.assertGreaterEqual(sum(x["oggetto"] == r["oggetto"] for x in righe), 4, r["url"])


class CaricamentoTest(unittest.TestCase):
    def test_mancante_resta_null_e_apici_protetti(self):
        self.assertEqual([carico.lit(v) for v in ("", None, 0, False)], ["null", "null", "0", "false"])
        self.assertEqual(carico.lit("L'Aquila"), "'L''Aquila'")

    def test_il_caricamento_contiene_tutto_il_dataset(self):
        tabelle = carico.dati()
        colonne, righe = tabelle["consulenze_contratti"]
        self.assertEqual(len({r[colonne.index("cig")] for r in righe}), len(righe))
        self.assertEqual(len(tabelle["perdite_ricorrenti"][1]), 196 * 5)
        self.assertEqual({r[0] for r in tabelle["documenti"][1]}, {p.name for p in BASE.glob("*.json")} | {"partecipate-societa.json", "partecipate-studio.json"})
        oggetto, categoria, tipo = (colonne.index(c) for c in ("oggetto", "categoria", "tipo_fornitore"))
        for r in righe:
            if r[categoria] == "legale" or r[tipo] == "persona_fisica":
                self.assertTrue(r[oggetto].startswith("[omesso"), r[colonne.index("cig")])
        testo, attesi, totale = carico.sql(tabelle)
        self.assertEqual(attesi["consulenze_contratti"], len(righe))
        self.assertGreater(totale, Decimal(0))
        self.assertTrue(testo.startswith("begin;") and testo.endswith("commit;\n"))


if __name__ == "__main__":
    unittest.main()
