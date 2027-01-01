import copy
import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("palazzo_chigi", ROOT / "scripts/etl/palazzo_chigi.py")
M = importlib.util.module_from_spec(SPEC)
sys.modules["palazzo_chigi"] = M
SPEC.loader.exec_module(M)

TESTATA = ["Esercizio Finanziario", "Centro di Responsabilità", "Numero Capitolo", "Denominazione Capitolo", "Titolo", "Categoria", "Descrizione Programma",
           "Descrizione Classe", "Codice Missione", "Stanziamento Iniziale di Competenza", "Stanziamento Definitivo Competenza", "Pagato in C/C",
           "Rimasto da Pagare C/C", "Economie C/C", "Residui Accertati", "Pagato in C/R", "Rimasto da Pagare C/R", "Economie C/R"]


def riga(cap=101, cdr="SEGRETARIATO GENERALE", missione=1, importi=(10, 100.10, 60.05, 20, 20.05, 9, 5, 3, 1)):
    return [2025, cdr, cap, f"VOCE {cap}", "I", "CONSUMI INTERMEDI", "PROGRAMMA", "CLASSE", missione, *importi]


class Base(unittest.TestCase):
    def leggi(self, righe):
        with tempfile.TemporaryDirectory() as cartella:
            p = Path(cartella) / "spese.xlsx"
            wb = openpyxl.Workbook()
            wb.active.append(TESTATA)
            for r in righe:
                wb.active.append(r)
            wb.save(p)
            return M.leggi_spese(p, 2025)

    def righe(self, *prime):
        """Il lettore cerca un foglio con almeno 50 righe."""
        return [*prime, *(riga(cap=500 + i) for i in range(60))]


class Spese(Base):
    def test_importi_in_centesimi_e_struttura_dal_nome(self):
        r = self.leggi(self.righe(riga(cdr="GIOVENTU' E SERVIZIO CIVILE NAZIONALE")))[0]
        self.assertEqual(r["v"], [1000, 10010, 6005, 2000, 2005, 900, 500, 300, 100])
        self.assertEqual((r["struttura"], r["missione"]), ("giovani", 1))

    def test_missione_assente_resta_assente(self):
        self.assertIsNone(self.leggi(self.righe(riga(missione=0)))[0]["missione"])

    def test_si_ferma_su_righe_che_non_quadrano(self):
        with self.assertRaisesRegex(SystemExit, "stanziamento diverso"):
            self.leggi(self.righe(riga(importi=(10, 100, 60, 20, 19, 9, 5, 3, 1))))
        with self.assertRaisesRegex(SystemExit, "residui iniziali"):
            self.leggi(self.righe(riga(importi=(10, 100, 60, 20, 20, 9, 5, 3, 0))))

    def test_si_ferma_su_capitolo_ripetuto_struttura_o_missione_nuova(self):
        for prime, errore in (((riga(), riga()), "ripetuto"), ((riga(cdr="NUOVO DIPARTIMENTO"),), "struttura non censita"), ((riga(missione=99),), "missione non censita")):
            with self.assertRaisesRegex(SystemExit, errore):
                self.leggi(self.righe(*prime))


class Entrate(unittest.TestCase):
    def test_tipi(self):
        self.assertEqual(M.tipo_entrata(890, "AVANZO DI ESERCIZIO"), "avanzo")
        self.assertEqual(M.tipo_entrata(810, "ENTRATE EVENTUALI E DIVERSE"), "restituzioni")
        self.assertEqual(M.tipo_entrata(800, "SOMMA ASSEGNATA"), "stato")


class Testi(unittest.TestCase):
    def test_denominazione_leggibile(self):
        self.assertEqual(M.frase("SPESE PER L'UNITA' TECNICA E LE ATTIVITA' DELLA PRESIDENZA DEL CONSIGLIO"), "Spese per l'unità tecnica e le attività della Presidenza del Consiglio")
        self.assertEqual(M.frase("QUOTA DELL'OTTO PER MILLE IRPEF"), "Quota dell'otto per mille IRPEF")

    def test_nomi_storici_ignorano_la_punteggiatura(self):
        self.assertEqual(M.nomi_storici([(2014, "SPESE A."), (2015, "SPESE  A"), (2016, "SPESE B")]), [[2014, "Spese a"], [2016, "Spese b"]])

    def test_incarichi_aggregati_senza_nomi(self):
        with tempfile.TemporaryDirectory() as cartella:
            p = Path(cartella) / "i.xlsx"
            wb = openpyxl.Workbook()
            wb.active.append(["Struttura", "Cognome", "Nome", "Oggetto", "Atto", "Compenso lordo"])
            wb.active.append(["DIPARTIMENTO CASA ITALIA", "Rossi", "Ada", "x", "y", "Gratuito"])
            wb.active.append(["Dipartimento per lo sport", "Bianchi", "Leo", "x", "y", "€ 12.000 annui"])
            wb.active.append(["Ufficio nuovo", "Verdi", "Lia", "x", "y", None])
            wb.save(p)
            righe = M.leggi_incarichi(p)
        self.assertEqual(righe, [dict(struttura="Casa Italia", compenso="gratuito"), dict(struttura="Sport", compenso="retribuito"), dict(struttura="Altre strutture", compenso="non indicato")])


class Fonti(unittest.TestCase):
    def test_file_cambiato(self):
        spec = json.loads(M.SPEC.read_text(encoding="utf8"))
        self.assertTrue(all(x["url"].startswith("https://presidenza.governo.it/") for x in spec["file"]))
        uno = copy.deepcopy(spec) | {"file": spec["file"][:1]}
        with tempfile.TemporaryDirectory() as cartella:
            with self.assertRaisesRegex(SystemExit, "manca"):
                M.verifica_file(Path(cartella), uno)
            (Path(cartella) / uno["file"][0]["nome"]).write_bytes(b"altro")
            with self.assertRaisesRegex(SystemExit, "cambiato"):
                M.verifica_file(Path(cartella), uno)


if __name__ == "__main__":
    unittest.main()
