"""Contratto della ricerca sui fondi nuovi delle leggi di bilancio 2008-2025."""

import copy
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "research/fondi-manovre-2008-2025/scripts"))

import fondi_manovre as etl  # noqa: E402
import leggi_conti  # noqa: E402
import verifica  # noqa: E402

# Due capitoli in una pagina: il secondo ha un numero nelle note a sinistra che non va letto.
PAGINA = """\
2016_080                 CONSUNTIVO PER CAPITOLI/PIANI DI GESTIONE
                                               RESIDUI        COMPETENZA             CASSA
  1234 FONDO DI PROVA               INIZ.       100,00          1.000,00          1.100,00
       TOTALE 99,00                 VARIAZ.                      -200,50           -200,50
                                    P. DEF.     100,00            799,50            899,50
                                    PAGATO       40,00            300,00            340,00
                                    RIM. PG.     60,00            400,00
                                    TOTALE      100,00            700,00
                                    EC/MSP                         99,50            559,50
                                    RS31/12     460,00
"""


class LettoreTest(unittest.TestCase):
    def test_copies_each_figure_from_its_own_column(self):
        (riga,) = leggi_conti.leggi("2016_080.pdf", PAGINA)
        self.assertEqual((riga["anno"], riga["ministero"], riga["capitolo"], riga["pagina"]), ("2016", "080", "1234", "1"))
        attesi = {
            "iniziale": 100000,
            "variazioni": -20050,
            "definitivo": 79950,
            "pagato_competenza": 30000,
            "pagato_residui": 4000,
            "da_pagare": 40000,
            "economie": 9950,
            "economie_residui": 0,
            "residui_finali": 46000,
        }
        self.assertEqual({campo: riga[campo] for campo in leggi_conti.IMPORTI}, attesi)

    def test_refuses_a_figure_it_cannot_read(self):
        with self.assertRaisesRegex(ValueError, "illeggibile"):
            leggi_conti.leggi("2016_080.pdf", PAGINA.replace("40,00 ", "4O,00 "))

    def test_ignores_pages_that_are_not_the_account_by_chapter(self):
        self.assertEqual(leggi_conti.leggi("2016_080.pdf", PAGINA.replace("CONSUNTIVO PER CAPITOLI", "RIEPILOGO")), [])


class DatiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fondi = verifica.tabella("fondi.csv")
        cls.anni = verifica.tabella("fondi_anni.csv")
        cls.tagli = verifica.tabella("tagli_2008.csv")
        cls.fonti = verifica.fonti()

    def test_committed_tables_respect_the_contract(self):
        verifica.verifica_dati(self.fondi, self.anni, self.fonti)
        verifica.verifica_tagli(self.tagli, self.fondi, self.anni)
        self.assertEqual({r["file"] for r in self.anni}, set(self.fonti))

    def test_readme_tables_match_the_data(self):
        testo = (verifica.QUI / "README.md").read_text(encoding="utf-8")
        for riga in verifica.tabelle(self.fondi, self.anni):
            self.assertIn(riga, testo)

    def test_refuses_figures_that_do_not_add_up_or_say_too_much(self):
        leggibile = next(i for i, f in enumerate(self.fondi) if f["lettura"] == "leggibile")
        condiviso = next(i for i, f in enumerate(self.fondi) if f["lettura"] == "capitolo condiviso")
        casi = {
            "definitivo": lambda fondi, anni: anni[0].__setitem__("definitivo", str(int(anni[0]["definitivo"]) + 1)),
            "economie": lambda fondi, anni: anni[0].__setitem__("economie", str(int(anni[0]["economie"]) + 1)),
            "riga ripetuta": lambda fondi, anni: anni.append(dict(anni[0])),
            "fonte ignota": lambda fondi, anni: anni[0].__setitem__("file", "2008_999.pdf"),
            "pagato ritoccato": lambda fondi, anni: fondi[leggibile].__setitem__("pagato_mln", "1.234"),
            "pagato su capitolo condiviso": lambda fondi, anni: fondi[condiviso].__setitem__("pagato_mln", "0.000"),
            "legame diretto senza pagina": lambda fondi, anni: next(f for f in fondi if f["legame"] == "diretto").__setitem__(
                "prova_legame", "Fonte ufficiale con comma e capitolo:"
            ),
            "trasferito dato per pagato": lambda fondi, anni: next(a for a in anni if a["id"] == fondi[leggibile]["id"]).__setitem__(
                "nome", "SOMMA DA TRASFERIRE ALLA PRESIDENZA DEL CONSIGLIO DEI MINISTRI"
            ),
            "legame senza prova": lambda fondi, anni: fondi[0].__setitem__("prova_legame", ""),
        }
        for nome, rovina in casi.items():
            fondi, anni = copy.deepcopy(self.fondi), copy.deepcopy(self.anni)
            rovina(fondi, anni)
            with self.subTest(nome), self.assertRaises(verifica.ErroreRicerca):
                verifica.verifica_dati(fondi, anni, self.fonti)

    def test_refuses_amounts_of_the_presidency_and_of_shared_chapters_that_do_not_match(self):
        girato = next(i for i, f in enumerate(self.fondi) if f["pagato_presidenza_mln"] not in ("", "0.000"))
        condiviso = next(i for i, f in enumerate(self.fondi) if f["pagato_massimo_mln"] not in ("", "0.0"))
        casi = {
            "trasferito": (girato, "trasferito_presidenza_mln"),
            "pagato dalla Presidenza": (girato, "pagato_presidenza_mln"),
            "massimo": (condiviso, "pagato_massimo_mln"),
        }
        for nome, (indice, campo) in casi.items():
            fondi = copy.deepcopy(self.fondi)
            fondi[indice][campo] = str(float(fondi[indice][campo]) * 1000)
            with self.subTest(nome), self.assertRaises(verifica.ErroreRicerca):
                verifica.verifica_dati(fondi, self.anni, self.fonti)

    def test_refuses_changed_2025_measures(self):
        decreti = verifica.tabella("decreti_2025.csv")
        verifica.verifica_decreti(decreti)
        seguito = next(i for i, r in enumerate(decreti) if r["legame"] == "capitolo proprio" and "feb26" in r["mancante_a"])
        for campo, valore in {"iniziale": "1.00", "pagato": "0.01", "stanziato_manovra": "1", "mancante_a": "mag25", "presidenza": "sì"}.items():
            rovinati = copy.deepcopy(decreti)
            rovinati[seguito][campo] = valore
            with self.subTest(campo), self.assertRaises(verifica.ErroreRicerca):
                verifica.verifica_decreti(rovinati)

    def test_refuses_residues_of_another_chapter(self):
        letture = {f["id"]: f["lettura"] for f in self.fondi}
        self.assertEqual(letture["2020-443-1884"], "capitolo condiviso")
        fondi = copy.deepcopy(self.fondi)
        fondo = next(f for f in fondi if f["id"] == "2020-443-1884")
        fondo.update(lettura="leggibile", stanziato_mln="422.139", pagato_mln=fondo["pagato_massimo_mln"], pagato_minimo_mln="", pagato_massimo_mln="")
        with self.assertRaisesRegex(verifica.ErroreRicerca, "residui di altri capitoli"):
            verifica.verifica_dati(fondi, self.anni, self.fonti)

    def test_refuses_a_zero_payment_without_an_amount(self):
        fondi = copy.deepcopy(self.fondi)
        next(f for f in fondi if f["id"] == "2023-651-3782").update(pagato_minimo_mln="0", pagato_massimo_mln="0")
        with self.assertRaisesRegex(verifica.ErroreRicerca, "zero pagato"):
            verifica.verifica_dati(fondi, self.anni, self.fonti)

    def test_refuses_swapped_funds_in_the_2008_cuts(self):
        tagli = verifica.tabella("tagli_2008.csv")
        uno, due = [r for r in tagli if r["id_fondo"]][:2]
        uno["id_fondo"], due["id_fondo"] = due["id_fondo"], uno["id_fondo"]
        with self.assertRaises(verifica.ErroreRicerca):
            verifica.verifica_tagli(tagli, self.fondi, self.anni)

    def test_refuses_a_changed_2008_cut(self):
        tagli = copy.deepcopy(self.tagli)
        tagli[0]["variazione"] = str(int(tagli[0]["variazione"]) - 1)
        with self.assertRaises(verifica.ErroreRicerca):
            verifica.verifica_tagli(tagli, self.fondi, self.anni)


class SnapshotTest(unittest.TestCase):
    def setUp(self):
        self.tables = [etl.table(name) for name in ("fondi.csv", "fondi_anni.csv", "tagli_2008.csv", "decreti_2025.csv")]

    def test_the_committed_snapshot_is_the_research(self):
        self.assertEqual(etl.OUTPUT.read_text(encoding="utf-8"), etl.rebuild())

    def test_an_empty_cell_is_null_and_a_printed_zero_stays_zero(self):
        self.assertIsNone(etl.millions(""))
        self.assertEqual(etl.millions("0.000"), 0)
        self.assertIsNone(etl.euro(""))

    def test_check_fails_when_the_snapshot_differs(self):
        with tempfile.TemporaryDirectory() as folder:
            changed = Path(folder) / "snapshot.json"
            changed.write_text(etl.rebuild().replace("557", "558") + " ", encoding="utf-8")
            with mock.patch.object(etl, "OUTPUT", changed), mock.patch.object(sys, "argv", ["fondi_manovre.py", "--check"]):
                with self.assertRaises(SystemExit):
                    etl.main()

    def test_refuses_amounts_in_the_wrong_place(self):
        funds, years, cuts, decrees = self.tables
        own = next(f for f in funds if f["lettura"] == "leggibile")["id"]
        cases = {
            "allocation on a shared chapter": lambda: next(f for f in funds if f["lettura"] == "capitolo condiviso").__setitem__("stanziato_mln", "1.000"),
            "yearly accounts changed": lambda: next(y for y in years if y["id"] == own).__setitem__("definitivo", "1"),
            "decree repeated": lambda: decrees.append(dict(decrees[0])),
            "payment on a shared chapter": lambda: next(f for f in funds if f["lettura"] == "capitolo condiviso").__setitem__("pagato_mln", "1.000"),
            "fund repeated": lambda: funds.append(dict(funds[0])),
            "2025 payment without a chapter": lambda: next(d for d in decrees if d["legame"] == "non trovato").__setitem__("pagato", "1.00"),
            "2008 cut repeated": lambda: cuts.append(dict(cuts[0])),
        }
        for name, damage in cases.items():
            self.setUp()
            funds, years, cuts, decrees = self.tables
            damage()
            with self.subTest(name), self.assertRaises(etl.FundsError):
                etl.build(funds, years, cuts, decrees)


if __name__ == "__main__":
    unittest.main()
