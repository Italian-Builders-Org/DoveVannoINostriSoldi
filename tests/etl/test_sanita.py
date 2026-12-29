import importlib.util
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("sanita", ROOT / "scripts/etl/sanita.py")
M = importlib.util.module_from_spec(SPEC)
sys.modules["sanita"] = M
SPEC.loader.exec_module(M)
COL = "CDEFGHIJKL"


def tavola():
    f = {2: {"B": "Tabella 1.3 - Spesa sanitaria corrente"}, 3: dict(zip(COL, map(str, M.ANNI)))}
    for n, (nome, *_) in enumerate(M.REGIONI, 4):
        f[n] = {"B": nome, **{c: 1.5 for c in COL}}
    f[25] = {"B": "ITALIA", **{c: 31.5 for c in COL}}
    return f


class TavolaRegionale(unittest.TestCase):
    def test_milioni_in_centesimi(self):
        regioni, italia = M.tavola_regionale(tavola(), "spesa sanitaria corrente")
        self.assertEqual((regioni["ITH1"][0], italia[9]), (150_000_000, 3_150_000_000))

    def test_si_ferma_se_cambia_ordine_totale_anno_o_titolo(self):
        def scambia(f): f[4], f[5] = f[5], f[4]
        def totale(f): f[25]["L"] = 32.0
        def anno(f): f[3]["L"] = "2026"
        def assente(f): f[9]["D"] = "n.d."
        for rompi, errore in ((scambia, "atteso Piemonte"), (totale, "non sommano"), (anno, "anni inattesi"), (assente, "non numerico")):
            f = tavola()
            rompi(f)
            with self.assertRaisesRegex(M.ErroreSanita, errore):
                M.tavola_regionale(f, "spesa sanitaria corrente")
        with self.assertRaisesRegex(M.ErroreSanita, "tavola inattesa"):
            M.tavola_regionale(tavola(), "lavoro dipendente")


class Ticket(unittest.TestCase):
    def foglio(self, con_totale=True):
        f = {n: {} for n in range(4, 15)}
        colonne = "CDEFGHIJKLMNO"
        anni = ["2016", "2017", "2018", "2019", "2020", "", "", "2021", "2022", "", "2023", "2024", "2025"]
        for c, a in zip(colonne, anni):
            if a:
                f[4][c] = a
        f[5] = {"G": "gen-ago", "H": "set-dic", "K": "gen-ago", "L": "set-dic", "I": "Totale" if con_totale else "dic"}
        for n, nome, v in ((6, "Ticket", 0.4), (7, "Differenza prezzo", 1.0), (12, "Franchigia", 1.2), (13, "Quota fissa", 0.1)):
            f[n] = {"B": nome, **{c: v for c in colonne}, "G": v / 4, "H": v / 2, "K": v / 8, "L": v / 8, "I": v if con_totale else v / 4}
        f[8] = {"B": "Totale", **{c: 1.4 for c in colonne}}
        f[14] = {"B": "Totale", **{c: 1.3 for c in colonne}}
        return f

    def test_anno_diviso_in_periodi(self):
        completo = M.ticket(self.foglio())["farmaciTicket"]
        self.assertEqual((completo[4], completo[6]), (40_000_000_000, 10_000_000_000))
        self.assertEqual(M.ticket(self.foglio(con_totale=False))["farmaciTicket"][4], 40_000_000_000)

    def test_si_ferma_se_le_voci_non_sommano(self):
        f = self.foglio()
        f[8]["O"] = 1.5
        with self.assertRaisesRegex(M.ErroreSanita, "ticket 2025"):
            M.ticket(f)


class Eurostat(unittest.TestCase):
    def test_osservazione_mancante_resta_assente(self):
        dati = {"extension": {"id": "DEMO"}, "id": ["geo", "time"], "dimension": {"geo": {"category": {"index": {"IT": 0, "FR": 1}}}, "time": {"category": {"index": {"2024": 0, "2025": 1}}}},
                "value": {"0": 0, "3": 7}, "status": {"3": "p"}}
        self.assertEqual(M.eurostat(json.dumps(dati).encode(), "demo"), [({"geo": "IT", "time": "2024"}, 0, None), ({"geo": "FR", "time": "2025"}, 7, "p")])
        with self.assertRaisesRegex(M.ErroreSanita, "dataset Eurostat"):
            M.eurostat(json.dumps(dati).encode(), "altro")


if __name__ == "__main__":
    unittest.main()
