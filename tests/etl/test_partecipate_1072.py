import csv
import json
import re
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parents[2] / "data/partecipate-pubbliche-1072"


def leggi(nome):
    return json.loads((BASE / nome).read_text(encoding="utf-8"))


class Partecipate1072Test(unittest.TestCase):
    def test_perdite_ricorrenti_riconciliate_con_tabella_mef(self):
        dati = leggi("mef_perdite_ricorrenti_2019_2023.json")
        per_anni = dati["riconciliazione_tabella_III_7"]["per_esercizi_in_perdita"]
        societa = dati["societa"]
        self.assertEqual(per_anni, [1705, 513, 257, 162, 106, 90])
        self.assertEqual(len({s["cf"] for s in societa}), per_anni[4] + per_anni[5])
        for s in societa:
            valori = list(s["risultati_eur"].values())
            self.assertEqual(sum(v < 0 for v in valori), s["esercizi_in_perdita"], s["cf"])
            self.assertAlmostEqual(sum(valori), s["somma_risultati_eur"], places=2)
        # Un pagamento non dichiarato non deve diventare zero.
        pagamenti = [v for s in societa for v in s["pagamenti_enti_eur"].values()]
        self.assertIn(None, pagamenti)
        # Ogni importo oltre un miliardo deve essere segnalato come anomalo.
        for s in societa:
            for anno, v in s["pagamenti_enti_eur"].items():
                if (v or 0) > 1_000_000_000:
                    self.assertIn(anno, s["pagamenti_anomali"], s["cf"])

    def test_anomalia_curia_esclusa_da_totale_e_classifica(self):
        dati = leggi("mef_partecipazioni_summary.json")
        testo = json.dumps(dati)
        self.assertIn("valore_produzione_esclusi_per_anomalia", testo)
        self.assertNotIn("622346", testo)
        self.assertIn("175838407245", testo)

    def test_csv_e_json_delle_schede_coincidono(self):
        documento = leggi("schede_note_integrative.json")
        schede = {s["id"]: s for s in next(v for v in documento.values() if isinstance(v, list))}
        with (BASE / "schede_note_integrative.csv").open(encoding="utf-8", newline="") as f:
            righe = list(csv.DictReader(f))
        self.assertEqual({r["id"] for r in righe}, set(schede))
        for r in righe:
            for campo, testo in r.items():
                if campo.endswith("_eur"):
                    atteso = schede[r["id"]][campo]
                    self.assertEqual(float(testo) if testo else None, atteso, (r["id"], campo))

    def test_ogni_fonte_ha_url_e_hash(self):
        manifest = leggi("manifest_fonti.json")
        for f in manifest["fonti_macro"] + manifest["fonti_bilanci_societa"]:
            self.assertRegex(f["url"], r"^https?://")
            self.assertTrue(re.fullmatch(r"[0-9a-f]{64}", f["sha256"]), f["titolo"])


if __name__ == "__main__":
    unittest.main()
