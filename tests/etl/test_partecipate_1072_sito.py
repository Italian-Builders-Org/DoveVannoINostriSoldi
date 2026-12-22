"""Dati derivati per /studi/societa-partecipate e /partecipazioni/societa.

Errori che questi test devono intercettare: un campo vuoto che diventa zero, un pagamento
palesemente errato alla fonte che entra in un grafico, un totale della pagina diverso dalle
righe pubblicate, una società con numeri di un'altra, il nome di una persona tra i fornitori.
"""
import collections
import csv
import gzip
import json
import unittest
from pathlib import Path

import partecipate_1072_sito as sito

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / "data/partecipate-pubbliche-1072"
CONSULENZA = ("legale", "gestionale", "fiscale_contabile", "revisione_audit")


class RegoleTest(unittest.TestCase):
    def test_vuoto_zero_e_bilancio_non_compilato(self):
        self.assertIsNone(sito.risultato(None, None, True))
        self.assertEqual(sito.risultato(None, 0, True), 0)
        self.assertIsNone(sito.risultato(None, 0, False), "zero di un bilancio tutto a zero: non compilato")
        self.assertEqual(sito.risultato(-5, 0, True), -5, "prevale la serie della revisione periodica")

    def test_pagamento_anomalo(self):
        self.assertEqual(sito.anni_anomali([4e6, 5e6, 4e6, 6.2e9, 5e6], 6e6), [3])
        self.assertEqual(sito.anni_anomali([None, None, None, 6.2e9, None], 6e6), [3])
        self.assertEqual(sito.anni_anomali([8e8, 1e9, 1.1e9, 8e8, None], 8e8), [])
        self.assertEqual(sito.anni_anomali([1e5, None, 3e6, None, None], 4e6), [], "una crescita piccola non è un errore")

    def test_nomi_leggibili(self):
        self.assertEqual(sito.nome_ente("COMUNE DI ROMA CAPITALE (RM)"), "Comune di Roma Capitale (RM)")
        self.assertEqual(sito.nome_breve("CASSA DEPOSITI E PRESTITI SOCIETA' PER AZIONI' (DENOMINATA ANCHE : 'CDP S.P.A.)"),
                         "Cassa Depositi e Prestiti S.p.A.")
        self.assertEqual(sito.nome_breve("EY S.P.A., PER ESTESO ANCHE ERNST & YOUNG S.P.A."), "EY S.p.A.")
        self.assertEqual(sito.nome_breve("SOCIETA' SERVIZI PER LA MOBILITA' DELL'UMBRIA SPA"), "Società Servizi per la Mobilità dell'Umbria S.p.A.")
        self.assertEqual(sito.nome_breve("F.A.P. AUTOSERVIZI S.P.A. % F.A.P. AG"), "F.A.P. Autoservizi S.p.A.")
        self.assertEqual(sito.nome_breve("ACQUA NOVARA.VCO S.P.A."), "Acqua Novara.VCO S.p.A.")


class DatiSitoTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.studio = json.loads((ROOT / "src/data/generated/partecipate-studio.json").read_text(encoding="utf-8"))
        cls.societa = json.loads((ROOT / "src/data/generated/partecipate-societa.json").read_text(encoding="utf-8"))["societa"]
        with gzip.open(BASE / "anac_consulenze_contratti.csv.gz", "rt", encoding="utf-8", newline="") as f:
            cls.righe = list(csv.DictReader(f))
        cls.valide = [r for r in cls.righe if r["stato_importo"] == "valido" and r["categoria"] in CONSULENZA]

    def test_ogni_scheda_riporta_i_contratti_della_sua_societa(self):
        attesi = collections.defaultdict(lambda: [0, 0])
        for r in self.valide:
            attesi[r["cf_societa"]][0] += 1
            attesi[r["cf_societa"]][1] += round(float(r["importo_aggiudicato_eur"]) * 100)
        ottenuti = {s["cf"]: s["consulenze"] for s in self.societa if s.get("consulenze", {}).get("n")}
        self.assertEqual(set(ottenuti), set(attesi))
        for cf, c in ottenuti.items():
            self.assertEqual(c["n"], attesi[cf][0], cf)
            self.assertAlmostEqual(c["eur"] * 100, attesi[cf][1], delta=c["n"] + 100, msg=cf)
            self.assertEqual(sum(a[0] for a in c["anni"]), c["n"], cf)
            self.assertEqual(sum(v[0] for v in c["categorie"].values()), c["n"], cf)
            self.assertEqual(sum(f["n"] for f in c["fornitori"]) + c["altriFornitori"], c["n"], cf)

    def test_perdite_uguali_al_dataset_riconciliato_con_il_mef(self):
        perdite = json.loads((BASE / "mef_perdite_ricorrenti_2019_2023.json").read_text(encoding="utf-8"))["societa"]
        per_cf = {s["cf"]: s for s in self.societa}
        self.assertEqual(len(per_cf), len(self.societa))
        for p in perdite:
            s = per_cf[p["cf"]]
            self.assertEqual(s["risultati"], [round(v) for v in p["risultati_eur"].values()], p["cf"])
            self.assertEqual(s["perditeRicorrenti"], p["esercizi_in_perdita"])
        self.assertEqual(sum(1 for s in self.societa if s.get("perditeRicorrenti")), 196)
        self.assertEqual(sum(x["n"] for x in self.studio["perdite"]["anniInPerdita"]), 2833)
        lorde = -sum(v for p in perdite for v in p["risultati_eur"].values() if v < 0)
        self.assertAlmostEqual(self.studio["perdite"]["perditeLordeEur"], lorde, delta=1)

    def test_soglia_ricontata_dai_contratti(self):
        controllate = {s["cf"] for s in json.loads((BASE / "anac_consulenze_sintesi.json").read_text(encoding="utf-8"))["societa"]
                       if s["controllo_pubblico"]}
        diretti = [float(r["importo_aggiudicato_eur"]) for r in self.valide
                   if r["cf_societa"] in controllate and r["anno"] in ("2024", "2025") and r["procedura"] == "AFFIDAMENTO DIRETTO"]
        fasce = {b["da"]: b["legale"] + b["altro"] for b in self.studio["soglia"]["fasce"]}
        for da in (130_000, 135_000, 140_000, 145_000):
            self.assertEqual(fasce[da], sum(da <= v < da + 5_000 for v in diretti), da)
        massimo = max(self.studio["soglia"]["peso"], key=lambda p: p["n"])
        self.assertLess(massimo["n"], fasce[135_000] * 0.2, "il gradino non può dipendere da una sola società")

    def test_nessun_fornitore_senza_forma_collettiva(self):
        nomi = {r["cf_fornitore"]: r["fornitore"] for r in self.righe if r["fornitore"]}
        for s in self.societa:
            for f in s.get("consulenze", {}).get("fornitori", []):
                self.assertIn(f["cf"], nomi)
        for c in self.studio["ripetuti"]["coppie"]:
            self.assertIn(c["cfFornitore"], nomi)
            self.assertTrue(all(x["eur"] < 140_000 for x in c["contratti"]))
            self.assertGreater(sum(x["eur"] for x in c["contratti"]), 140_000)


if __name__ == "__main__":
    unittest.main()
