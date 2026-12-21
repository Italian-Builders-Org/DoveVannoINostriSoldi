from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
ETL = ROOT / "scripts" / "etl"


def _load(name):
    spec = importlib.util.spec_from_file_location(name, ETL / f"{name}.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


BASE = _load("anac_offerta_unica")
MODULE = _load("anac_affidamenti_diretti")

DIRETTO = "AFFIDAMENTO DIRETTO"
SA_A = ("80000000001", "COMUNE DI ALFA")
SA_B = ("80000000002", "COMUNE DI BETA")
IMPRESA_1 = "01234567890"
IMPRESA_2 = "09876543210"
PERSONA = "RSSMRA80A01H501U"


def cig(c, *, anno="2024", mese="3", importo="50000", tipo=DIRETTO, natura="SERVIZI", cpv="79410000-1",
        sa=SA_A, settore="SETTORI ORDINARI", aq="", modalita="CONTRATTO D'APPALTO", cancellato=""):
    return {"cig": c, "anno_pubblicazione": anno, "mese_pubblicazione": mese, "importo_lotto": importo,
            "tipo_scelta_contraente": tipo, "oggetto_principale_contratto": natura, "cod_cpv": cpv,
            "cf_amministrazione_appaltante": sa[0], "denominazione_amministrazione_appaltante": sa[1],
            "settore": settore, "cig_accordo_quadro": aq, "modalita_realizzazione": modalita,
            "DATA_CANCELLAZIONE": cancellato, "stato": "ATTIVO"}


def win(c, cf=IMPRESA_1, nome="ALFA SRL", ruolo="OPERATORE ECONOMICO MONOSOGGETTIVO"):
    return {"cig": c, "ruolo": ruolo, "codice_fiscale": cf, "denominazione": nome}


def run(cigs, wins, **kw):
    db = BASE.open_db(":memory:")
    BASE.insert(db, "cig", cigs)
    BASE.insert(db, "win", wins)
    MODULE.build(db)
    return db, MODULE.aggregate(db, min_coppia=kw.get("min_coppia", 2), top=kw.get("top", 50))


def pick(rows, dimensione, indicatore, **filtri):
    return [r for r in rows if r["dimensione"] == dimensione and r["indicatore"] == indicatore
            and all(r[k] == v for k, v in filtri.items())]


class SogliaTest(unittest.TestCase):
    def test_soglie_servizi_e_forniture_per_periodo(self):
        s = MODULE.soglia
        self.assertEqual(s("SERVIZI", 2020, 6, "SETTORI ORDINARI"), 40_000)
        self.assertEqual(s("FORNITURE", 2020, 7, "SETTORI ORDINARI"), 75_000)
        self.assertEqual(s("SERVIZI", 2021, 5, "SETTORI ORDINARI"), 75_000)
        self.assertEqual(s("SERVIZI", 2021, 6, "SETTORI ORDINARI"), 139_000)
        self.assertEqual(s("SERVIZI", 2023, 6, "SETTORI ORDINARI"), 139_000)
        self.assertEqual(s("FORNITURE", 2023, 7, "SETTORI ORDINARI"), 140_000)

    def test_lavori_e_settori_speciali(self):
        self.assertEqual(MODULE.soglia("LAVORI", 2019, 1, "SETTORI ORDINARI"), 150_000)
        self.assertEqual(MODULE.soglia("LAVORI", 2025, 1, "SETTORI ORDINARI"), 150_000)
        self.assertIsNone(MODULE.soglia("SERVIZI", 2024, 1, "SETTORI SPECIALI"))
        self.assertIsNone(MODULE.soglia("", 2024, 1, "SETTORI ORDINARI"))


class PerimetroTest(unittest.TestCase):
    def test_esclude_attuativi_di_accordi_quadro_e_altri_tipi(self):
        cigs = [cig("OK"), cig("AQ1", aq="Z00000000A"),
                cig("AQ2", modalita="CONTRATTO D'APPALTO DISCENDENTE DA ACCORDO QUADRO/CONVENZIONE SENZA SUCCESSIVO CONFRONTO COMPETITIVO"),
                cig("HOU", tipo="AFFIDAMENTO DIRETTO A SOCIETA' IN HOUSE"),
                cig("ADE", tipo="AFFIDAMENTO DIRETTO IN ADESIONE AD ACCORDO QUADRO/CONVENZIONE"),
                cig("CAN", cancellato="2024-05-01"), cig("OLD", anno="2018")]
        db, _ = run(cigs, [win(c["cig"]) for c in cigs])
        self.assertEqual([r[0] for r in db.execute("select cig from ad order by cig")], ["OK"])

    def test_negoziata_senza_bando_tenuta_separata(self):
        cigs = [cig("D1"), cig("N1", tipo="PROCEDURA NEGOZIATA SENZA PREVIA PUBBLICAZIONE")]
        db, _ = run(cigs, [win(c["cig"]) for c in cigs])
        self.assertEqual(dict(db.execute("select cig, tipo from ad")), {"D1": "diretto", "N1": "negoziata"})

    def test_mandante_non_e_affidatario(self):
        db, _ = run([cig("M1")], [win("M1", ruolo="MANDATARIA"), win("M1", IMPRESA_2, "BETA SRL", ruolo="MANDANTE")])
        self.assertEqual([r[0] for r in db.execute("select wcf from ad")], [IMPRESA_1])


class SopraSogliaTest(unittest.TestCase):
    def test_conta_solo_settori_ordinari_sopra_la_soglia_del_periodo(self):
        cigs = [cig("A1", anno="2020", mese="6", importo="50000"),       # sopra 40k
                cig("A2", anno="2020", mese="8", importo="50000"),       # sotto 75k
                cig("A3", anno="2022", mese="1", importo="139000"),      # pari alla soglia: sopra
                cig("A4", anno="2024", mese="1", importo="139999.99"),   # sotto 140k
                cig("A5", anno="2024", mese="1", importo="900000", settore="SETTORI SPECIALI"),
                cig("A6", anno="2024", mese="1", importo="149000", natura="LAVORI"),
                cig("A7", anno="2024", mese="1", importo="150000", natura="LAVORI")]
        db, rows = run(cigs, [win(c["cig"]) for c in cigs])
        sopra = sorted(r[0] for r in db.execute("select cig from ad where sopra_soglia = 1"))
        self.assertEqual(sopra, ["A1", "A3", "A7"])
        tot = sum(r["valore"] for r in pick(rows, "diretti_anno", "sopra_soglia"))
        self.assertEqual(tot, 3)


class ImportiDaVerificareTest(unittest.TestCase):
    def test_importi_da_cento_milioni_fuori_da_somme_e_soglie(self):
        cigs = [cig("N1", importo="200000"), cig("X1", importo="150000000"), cig("X2", importo="1234567890")]
        db, rows = run(cigs, [win(c["cig"]) for c in cigs])
        self.assertEqual([r[0] for r in db.execute("select cig from ad where sopra_soglia = 1")], ["N1"])
        [v] = pick(rows, "diretti_anno", "valore_diretti_da_40000", periodo="2024")
        self.assertEqual(v["valore"], 200000)
        [n] = pick(rows, "diretti_anno", "importo_da_verificare", periodo="2024")
        self.assertEqual(n["valore"], 2)
        record = {r["categoria"]: r for r in pick(rows, "diretti_importo_da_verificare", "importo")}
        self.assertEqual(set(record), {"X1", "X2"})
        self.assertEqual(record["X2"]["valore"], 1234567890)

    def test_importo_uguale_alla_partita_iva_del_vincitore(self):
        cigs = [cig("X2", importo="1234567890"), cig("X3", importo="987654321")]
        _, rows = run(cigs, [win(c["cig"]) for c in cigs])
        record = {r["categoria"]: r for r in pick(rows, "diretti_importo_da_verificare", "importo")}
        self.assertIn("partita IVA", record["X2"]["nota"])
        self.assertNotIn("partita IVA", record["X3"]["nota"])
        BASE.check_privacy(rows)


class NomiTest(unittest.TestCase):
    def test_nome_che_e_un_codice_non_viene_usato(self):
        cigs = [cig("X4", importo="300000000")]
        wins = [win("X4", IMPRESA_2, "12345678901"), win("X4", IMPRESA_2, "12345678901"), win("X4", IMPRESA_2, "BETA SRL")]
        _, rows = run(cigs, wins)
        BASE.check_privacy(rows)
        [rec] = pick(rows, "diretti_importo_da_verificare", "importo")
        self.assertTrue(rec["sottocategoria"].endswith("BETA SRL"))

    def test_entita_html_nel_nome_diventano_caratteri(self):
        # ANAC riporta alcune denominazioni con "&AMP;" al posto di "&".
        cigs = [cig("X5", importo="300000000")]
        _, rows = run(cigs, [win("X5", IMPRESA_2, "A2A CALORE &AMP; SERVIZI SRL")])
        [rec] = pick(rows, "diretti_importo_da_verificare", "importo")
        self.assertTrue(rec["sottocategoria"].endswith("A2A CALORE & SERVIZI SRL"), rec["sottocategoria"])


class NomiRecordTest(unittest.TestCase):
    # Un CIG con più aggiudicatari compare una volta sola: il nome mostrato non deve dipendere da
    # quale riga capita prima, e il segnaposto ANAC "IMPRESA INESISTENTE" non lascia il nome vuoto.
    def test_sopra_soglia_con_piu_vincitori_usa_il_nome_noto(self):
        cigs = [cig("R1", importo="900000")]
        wins = [win("R1", "00670261205", "IMPRESA INESISTENTE"), win("R1", IMPRESA_1, "ALFA SRL")]
        _, rows = run(cigs, wins)
        [rec] = pick(rows, "diretti_sopra_soglia_record", "importo")
        self.assertEqual(rec["sottocategoria"], "COMUNE DI ALFA | ALFA SRL")

    def test_piu_vincitori_con_nome_sono_dichiarati(self):
        cigs = [cig("R5", importo="900000")]
        wins = [win("R5", IMPRESA_1, "BETA SRL"), win("R5", "02222222222", "ALFA SRL"), win("R5", "03333333333", "GAMMA SRL")]
        _, rows = run(cigs, wins)
        [rec] = pick(rows, "diretti_sopra_soglia_record", "importo")
        self.assertEqual(rec["sottocategoria"], "COMUNE DI ALFA | ALFA SRL e altre 2 imprese")

    def test_impresa_inesistente_ha_un_segnaposto_leggibile(self):
        cigs = [cig("R2", importo="900000"), cig("R3", importo="140000000")]
        wins = [win(c["cig"], "01671411005", "IMPRESA INESISTENTE") for c in cigs]
        _, rows = run(cigs, wins)
        recs = pick(rows, "diretti_sopra_soglia_record", "importo") + pick(rows, "diretti_importo_da_verificare", "importo")
        self.assertEqual(len(recs), 2)
        for rec in recs:
            self.assertEqual(rec["sottocategoria"], "COMUNE DI ALFA | Impresa non identificata nella fonte")

    def test_ditta_individuale_sopra_soglia_ha_l_etichetta(self):
        cigs = [cig("R4", importo="900000")]
        _, rows = run(cigs, [win("R4", PERSONA, "ROSSI MARIO")])
        [rec] = pick(rows, "diretti_sopra_soglia_record", "importo")
        self.assertEqual(rec["sottocategoria"], "COMUNE DI ALFA | Ditta individuale")


class FrazionamentoTest(unittest.TestCase):
    def test_stesso_mese_stessa_impresa_stessa_categoria(self):
        cigs = [cig("F1", importo="80000"), cig("F2", importo="80000", cpv="79411000-8"),  # stessa categoria 794
                cig("G1", importo="80000", mese="4"), cig("G2", importo="80000", mese="5"),  # mesi diversi
                cig("H1", importo="80000", mese="6"), cig("H2", importo="80000", mese="6"),   # imprese diverse
                cig("K1", importo="80000", anno="2022", mese="3"), cig("K2", importo="80000", anno="2022", mese="3"),
                cig("L1", importo="30000", mese="7"), cig("L2", importo="30000", mese="7")]    # somma sotto soglia
        wins = [win(c["cig"]) for c in cigs if c["cig"] != "H2"] + [win("H2", IMPRESA_2, "BETA SRL")]
        _, rows = run(cigs, wins)
        [gruppi] = pick(rows, "diretti_frazionamento", "gruppi", categoria="Tutte le stazioni")
        [contratti] = pick(rows, "diretti_frazionamento", "affidamenti", categoria="Tutte le stazioni")
        self.assertEqual((gruppi["valore"], contratti["valore"]), (1, 2))

    def test_affidamenti_singoli_sopra_soglia_non_sono_frazionamento(self):
        cigs = [cig("S1", importo="200000"), cig("S2", importo="60000")]
        _, rows = run(cigs, [win(c["cig"]) for c in cigs])
        [gruppi] = pick(rows, "diretti_frazionamento", "gruppi", categoria="Tutte le stazioni")
        self.assertEqual(gruppi["valore"], 0)


class VicinoSogliaTest(unittest.TestCase):
    def test_fasce_da_mille_euro_attorno_alla_soglia(self):
        cigs = [cig("V1", importo="139500"), cig("V2", importo="139999"), cig("V3", importo="140500"),
                cig("V4", importo="125000"), cig("V5", importo="139500", anno="2023", mese="6")]
        _, rows = run(cigs, [win(c["cig"]) for c in cigs])
        fasce = {r["categoria"]: r["valore"] for r in pick(rows, "diretti_vicino_soglia", "affidamenti", sottocategoria="Servizi e forniture")}
        self.assertEqual(fasce["139.000-139.999 €"], 2)
        self.assertEqual(fasce["140.000-140.999 €"], 1)
        self.assertEqual(fasce["125.000-125.999 €"], 1)


class CoppieTest(unittest.TestCase):
    def test_coppia_con_anni_distinti(self):
        cigs = [cig("C1", anno="2022"), cig("C2", anno="2023"), cig("C3", anno="2024"), cig("C4", anno="2024"),
                cig("C5", sa=SA_B)]
        _, rows = run(cigs, [win(c["cig"]) for c in cigs])
        [n] = pick(rows, "diretti_coppia", "affidamenti", categoria="COMUNE DI ALFA")
        [anni] = pick(rows, "diretti_coppia", "anni_distinti", categoria="COMUNE DI ALFA")
        self.assertEqual((n["sottocategoria"], n["valore"], anni["valore"]), ("ALFA SRL", 4, 3))

    def test_sanita_ed_energia_fuori_dalle_classifiche_principali(self):
        cigs = [cig("E1", cpv="09310000-5"), cig("E2", cpv="09310000-5"),
                cig("S1", cpv="33600000-6"), cig("S2", cpv="33600000-6")]
        wins = [win("E1", IMPRESA_2, "LUCE SPA"), win("E2", IMPRESA_2, "LUCE SPA"), win("S1"), win("S2")]
        _, rows = run(cigs, wins)
        self.assertEqual(pick(rows, "diretti_impresa", "affidamenti"), [])
        self.assertEqual([r["categoria"] for r in pick(rows, "diretti_impresa_energia", "affidamenti")], ["LUCE SPA"])


class PrivacyTest(unittest.TestCase):
    def test_nessun_codice_fiscale(self):
        cigs = [cig("P1"), cig("P2")]
        _, rows = run(cigs, [win(c["cig"], PERSONA, "ROSSI MARIO") for c in cigs])
        BASE.check_privacy(rows)
        self.assertNotIn(PERSONA, repr(rows))
        self.assertNotIn(SA_A[0], repr(rows))
        self.assertNotIn("ROSSI MARIO", repr(rows))

    def test_ditta_individuale_non_nominata_negli_importi_da_verificare(self):
        cigs = [cig("P3", importo="453170002")]
        _, rows = run(cigs, [win("P3", PERSONA, "ROSSI MARIO")])
        [rec] = pick(rows, "diretti_importo_da_verificare", "importo")
        self.assertEqual(rec["sottocategoria"], "COMUNE DI ALFA | Ditta individuale")

    def test_ditta_individuale_con_partita_iva_non_nominata(self):
        cigs = [cig("P4", importo="453170002")]
        w = dict(win("P4", "01000550945", "L.S.F DI ROSSI MARIO"), tipo_soggetto="DITTA INDIVIDUALE")
        _, rows = run(cigs, [w])
        [rec] = pick(rows, "diretti_importo_da_verificare", "importo")
        self.assertEqual(rec["sottocategoria"], "COMUNE DI ALFA | Ditta individuale")

    def test_professionista_riconosciuto_dal_titolo_non_nominato(self):
        cigs = [cig("P5", importo="453170002"), cig("P6"), cig("P7")]
        wins = [win(c["cig"], "01260300098", "ING. ROSSI MARIA") for c in cigs]
        _, rows = run(cigs, wins)
        self.assertNotIn("ROSSI MARIA", repr(rows))
        [rec] = pick(rows, "diretti_importo_da_verificare", "importo")
        self.assertEqual(rec["sottocategoria"], "COMUNE DI ALFA | Professionista")


if __name__ == "__main__":
    unittest.main()
