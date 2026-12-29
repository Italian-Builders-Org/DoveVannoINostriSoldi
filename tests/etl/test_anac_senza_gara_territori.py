"""Regole dello studio sugli affidamenti senza gara, su record inventati con risultati calcolati a mano."""

from __future__ import annotations

import json
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import anac_offerta_unica as base  # noqa: E402
import anac_senza_gara_territori as module  # noqa: E402

FIXTURE = ROOT / "tests" / "fixtures" / "appalti-senza-gara-sample.json"
DIRETTO = "AFFIDAMENTO DIRETTO"
MILANO = ("80000000001", "COMUNE DI MILANO")
NAPOLI = ("80000000002", "AZIENDA SANITARIA DI NAPOLI")
MINISTERO = ("80000000003", "MINISTERO DI PROVA")
IGNOTA = ("80000000004", "80000000004")
IPA = {MILANO[0]: ("L6", "015146"), NAPOLI[0]: ("L7", "063049"), MINISTERO[0]: ("C1", "058091")}
PLACES = (
    {"015146": 0, "063049": 1, "058091": 2},
    [{"code": "015", "name": "Milano", "sign": "MI", "region": 0}, {"code": "063", "name": "Napoli", "sign": "NA", "region": 1},
     {"code": "058", "name": "Roma", "sign": "RM", "region": 2}],
    [{"code": "03", "name": "Lombardia"}, {"code": "15", "name": "Campania"}, {"code": "12", "name": "Lazio"}],
)
SPEC = {"version": "test", "observedAt": "2026-12-25",
        "sources": [{"id": "anac-cig", "label": "CIG", "owner": "ANAC", "url": "https://dati.anticorruzione.it/", "license": "CC BY-SA 4.0"}]}


def cig(c, sa=MILANO, *, cpv="79410000-1", anno="2025", importo="50000", tipo=DIRETTO, aq="", modalita="CONTRATTO D'APPALTO", cancellato="", flag="0",
        cod="", motivo="", ipotesi="", ipotesi_testo=""):
    return {"cig": c, "anno_pubblicazione": anno, "mese_pubblicazione": "3", "importo_lotto": importo, "tipo_scelta_contraente": tipo,
            "oggetto_principale_contratto": "SERVIZI", "cod_cpv": cpv, "cf_amministrazione_appaltante": sa[0],
            "denominazione_amministrazione_appaltante": sa[1], "settore": "SETTORI ORDINARI", "cig_accordo_quadro": aq,
            "modalita_realizzazione": modalita, "DATA_CANCELLAZIONE": cancellato, "stato": "ATTIVO", "oggetto_lotto": "SERVIZIO",
            "provincia": "", "FLAG_URGENZA": flag, "COD_MOTIVO_URGENZA": cod, "MOTIVO_URGENZA": motivo,
            "COD_IPOTESI_COLLEGAMENTO": ipotesi, "IPOTESI_COLLEGAMENTO": ipotesi_testo}


def records():
    """Milano: 18 diretti, 2 negoziate e 5 aperte nel 2025. Napoli: 4 sopra soglia, uno per tipo di risposta."""
    rows = [cig(f"MD{i}") for i in range(18)]
    rows += [cig(f"MN{i}", tipo=t) for i, t in enumerate(module.NEGOZIATE[:2])]
    rows += [cig(f"MA{i}", tipo="PROCEDURA APERTA", importo="1000000") for i in range(5)]
    rows += [
        cig("MX1", aq="Z123"), cig("MX2", modalita="CONTRATTO DISCENDENTE DA ACCORDO QUADRO"), cig("MX3", cancellato="2025-04-01"),
        cig("MX4", importo="39999.99"), cig("MX5", tipo="AFFIDAMENTO IN HOUSE"), cig("MX6", tipo="AFFIDAMENTO DIRETTO IN ADESIONE AD ACCORDO QUADRO/CONVENZIONE"),
        cig("NU", NAPOLI, anno="2022", importo="300000", flag="1", cod="1.0", motivo="SOMMA URGENZA"),
        cig("NC", NAPOLI, anno="2022", importo="300000", ipotesi="3", ipotesi_testo="CONSEGNE COMPLEMENTARI"),
        cig("NN", NAPOLI, anno="2023", importo="300000"),
        cig("NA", NAPOLI, anno="2024", importo="300000", flag="1", cod="7", motivo="", cpv="99999999"),
        cig("RM", MINISTERO, anno="2024"), cig("IG", IGNOTA, anno="2025", importo="150000000"),
        cig("IS", IGNOTA, anno="2022", importo="300000"),
        cig("SV1", NAPOLI, anno="2021", importo="300000"), cig("SV2", NAPOLI, anno="2021", importo="300000", cpv="79110000-8"),
    ]
    return rows


def build(rows=None):
    db = base.open_db(":memory:")
    rows = records() if rows is None else rows
    base.insert(db, "cig", rows)
    # Le gare aperte restano senza aggiudicatario pubblicato: devono contare lo stesso.
    base.insert(db, "win", [{"cig": r["cig"], "ruolo": "OPERATORE ECONOMICO MONOSOGGETTIVO", "codice_fiscale": "01234567890",
                             "denominazione": "ALFA SRL"} for r in rows if r["tipo_scelta_contraente"] == DIRETTO and not r["cig"].startswith("SV")])
    module.build(db)
    return module.aggregate(db, IPA, PLACES, SPEC)


class Regole(unittest.TestCase):
    def test_i_tre_codici_delle_negoziate_senza_bando_sono_una_famiglia(self):
        self.assertEqual({module.famiglia(t) for t in module.NEGOZIATE}, {"negoziata"})
        self.assertEqual(module.famiglia("PROCEDURA NEGOZIATA CON PREVIA INDIZIONE DI GARA (SETTORI SPECIALI)"), "altra")
        self.assertIsNone(module.famiglia("AFFIDAMENTO DIRETTO IN ADESIONE AD ACCORDO QUADRO/CONVENZIONE"))
        self.assertIsNone(module.famiglia(""))

    def test_il_codice_vale_piu_della_spunta_e_della_descrizione(self):
        c = module.classe_motivo
        self.assertEqual(c("1", "7", "", ""), "codiceSenzaTesto")  # nel 2024 la spunta è 1 anche senza urgenza
        self.assertEqual(c("1", "7.0", "NON APPLICABILE", ""), "nonApplicabile")
        self.assertEqual(c("0", "", "", ""), "nessuna")
        self.assertEqual(c("", "", "", ""), "vuoto")
        self.assertEqual(c("1", "2", "", ""), "urgenza")
        self.assertEqual(c("0", "", "", "0"), "nessuna")

    def test_categoria_ipa_nuova_ferma_la_costruzione(self):
        header = ("Codice_fiscale_ente", "Codice_Categoria", "Codice_comune_ISTAT")
        self.assertEqual(module.read_ipa([header, ("80000000001", "L6", "15146")]), {"80000000001": ("L6", "015146")})
        with self.assertRaisesRegex(module.SenzaGaraError, "categoria"):
            module.read_ipa([header, ("80000000001", "L99", "015146")])


class Aggregazione(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = build()

    def test_contano_le_gare_senza_aggiudicatario_e_non_gli_attuativi(self):
        anno = next(y for y in self.data["national"] if y["year"] == 2025)
        self.assertEqual([anno[f][0] for f in module.FAMIGLIE], [19, 2, 0, 5, 0])
        self.assertEqual(self.data["awardCoverage"][-1], {"year": 2025, "diretto": 100.0, "aperta": 0.0})

    def test_un_contratto_enorme_resta_nel_numero_ma_non_negli_euro(self):
        anno = next(y for y in self.data["national"] if y["year"] == 2025)
        self.assertEqual(anno["diretto"], [19, 900_000])
        self.assertEqual(anno["oltre100Milioni"]["diretto"], [1, 150_000_000])

    def test_il_ministero_non_entra_nel_lazio(self):
        lazio = next(r for r in self.data["byRegion"] if r["name"] == "Lazio")
        self.assertEqual(sum(y["diretto"][0] for y in lazio["years"]), 0)
        self.assertEqual(next(t for t in self.data["byType"] if t["id"] == "centrali")["diretto"][0], 1)
        lombardia = next(r for r in self.data["byRegion"] if r["name"] == "Lombardia")
        self.assertEqual(lombardia["years"][-1]["diretto"], [18, 900_000])

    def test_ogni_caso_sopra_soglia_ha_la_sua_risposta(self):
        casi = {r[0]: r[5] for r in self.data["cases"]["rows"]}
        self.assertEqual(casi, {"NU": "urgenza", "NC": "collegamento", "NN": "nessuna", "NA": "codiceSenzaTesto", "IS": "nessuna"})
        napoli = next(p for p in self.data["byProvince"] if p["name"] == "Napoli")
        self.assertEqual(napoli["sopraSoglia"], 4)
        self.assertEqual(self.data["reasons"]["genericCpv"], [0, 0, 0, 0, 0, 1, 0])

    def test_i_casi_senza_vincitore_pubblicato_sono_dichiarati_a_parte(self):
        # SV1 è sopra soglia, SV2 è un incarico legale: nessuno dei due ha un vincitore, solo il primo sarebbe un caso.
        self.assertEqual(self.data["withoutWinner"], [0, 0, 1, 0, 0, 0, 0])
        self.assertNotIn("SV1", [r[0] for r in self.data["cases"]["rows"]])

    def test_il_codice_fiscale_usato_come_nome_non_si_pubblica(self):
        self.assertNotIn(IGNOTA[0], json.dumps(self.data))
        self.assertIn("Nome non indicato", [r[0] for r in self.data["stations"]["rows"]])

    def test_totali_attesi_diversi_fermano_la_pubblicazione(self):
        module.reconcile(self.data, SPEC, None)
        with self.assertRaisesRegex(module.SenzaGaraError, "attesi 6"):
            module.reconcile(self.data, {**SPEC, "expectedCases": 6}, None)

    def test_il_campione_usato_dai_test_node_e_quello_prodotto_qui(self):
        testo = json.dumps(self.data, ensure_ascii=False, indent=1) + "\n"
        if os.environ.get("DVNS_WRITE_FIXTURE"):
            FIXTURE.write_text(testo, encoding="utf-8")
        self.assertEqual(json.loads(FIXTURE.read_text(encoding="utf-8")), json.loads(testo))


if __name__ == "__main__":
    unittest.main()
