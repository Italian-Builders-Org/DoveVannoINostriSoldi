import importlib.util
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("sanita_servizi", ROOT / "scripts/etl/sanita_servizi.py")
M = importlib.util.module_from_spec(SPEC)
sys.modules["sanita_servizi"] = M
SPEC.loader.exec_module(M)

TIPI = {"s": "OSPEDALIERA_STRU_TIPO_1_2", "t": "OSPEDALIERA_STRU_TREND_TIPO_1_2", "r": "MOR_TREND"}
STRUTTURE = {
    "it": {"codice": "00000001", "nome": "Italia", "comune": None},
    "a": {"codice": "01000501", "nome": "Ospedale A", "comune": "Alba"},
    "b": {"codice": "20000301", "nome": "Ospedale B", "comune": "Olbia"},
}
ANNI = [str(a) for a in M.ANNI]


def riga(tipo, struttura, valore):
    return {"type": {"id": tipo}, "struttura": {"id": struttura}, "regione": None, "valore": valore}


def esiti(n, k, adj, soglia="50"):
    return {"anno": "2025", "n": str(n), "esiti": str(k), "tasso_grezzo": f"{100 * k / n:.2f}", "tasso_adj": adj, "soglia": soglia}


def righe():
    serie = [{"anno": a, "n": "100", "tasso_grezzo": "66.00"} for a in reversed(ANNI)]
    return [riga("s", "it", esiti(100, 66, "666")), riga("s", "a", esiti(90, 60, "65.50")), riga("s", "b", esiti(10, 6, "666")), riga("t", "it", serie)]


class Esiti(unittest.TestCase):
    def test_ospedali_e_italia(self):
        r = M.indicatore(righe(), TIPI, STRUTTURE, {})
        self.assertEqual(r["italia"], [66.0] * 6)
        # 666 is how the source says "not computed": it must never become a rate, and small numbers are not published.
        self.assertEqual(r["ospedali"], {"01000501": [90, 65.5], "20000301": [None, None]})

    def test_si_ferma_se_i_ricoveri_non_sommano(self):
        for i, campo in ((1, "n"), (1, "esiti")):
            r = righe()
            r[i]["valore"][campo] = "61"
            with self.assertRaisesRegex(M.ErroreServizi, "non sommano"):
                M.indicatore(r, TIPI, STRUTTURE, {})

    def test_si_ferma_su_valore_ambiguo(self):
        r = righe()
        r[1]["valore"]["tasso_adj"] = "666"
        with self.assertRaisesRegex(M.ErroreServizi, "sopra soglia"):
            M.indicatore(r, TIPI, STRUTTURE, {})


T = "Anno;Codice Regione;Descrizione Regione;Codice ASL;ASL;SERD;Nuovi Utenti;Utenti rientrati o già in carico; Totale\n"
S = "Anno;Codice regione;Regione;Codice ASL;ASL;SERD;Categoria Sostanza;Utenti\n"


class Dipendenze(unittest.TestCase):
    def test_celle_vuote_e_riga_di_totale(self):
        t = M.dipendenze(2025, (T + "2025;10;PIEMONTE;203;TO3;A1 ;1;;1\n2025;200;SARDEGNA;308;CA;S1;;4;4\n2025;;TOTALE;;;;1;4;5\n").encode("cp1252"),
                         (S + "2025;010;PIEMONTE;203;TO3;A1;COCAINA;1\n2025;200;SARDEGNA;308;CA;S1;OPPIACEI;4\n2025;200;SARDEGNA;308;CA;S1;STIMOLANTI;\n").encode())
        self.assertEqual((t["totale"], t["nuovi"], t["servizi"]), (5, 1, 2))
        self.assertEqual((t["regioni"]["010"], t["regioni"]["200"], t["sostanze"]["COCAINA"]), (1, 4, 1))

    def test_si_ferma_se_i_due_file_non_coincidono(self):
        with self.assertRaisesRegex(M.ErroreServizi, "non coincidono"):
            M.dipendenze(2025, (T + "2025;10;PIEMONTE;203;TO3;A1;1;1;2\n").encode(), (S + "2025;10;PIEMONTE;203;TO3;A1;COCAINA;3\n").encode())


if __name__ == "__main__":
    unittest.main()
