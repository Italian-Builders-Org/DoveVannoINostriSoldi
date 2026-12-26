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
_load("anac_affidamenti_diretti")
MODULE = _load("anac_subappalti")

SA_A = ("80000000001", "COMUNE DI ALFA")
SA_B = ("80000000002", "COMUNE DI BETA")
A, B, C, D, E = "01111111111", "02222222222", "03333333333", "04444444444", "05555555555"
NOMI = {A: "ALFA SRL", B: "BETA SRL", C: "GAMMA SRL", D: "DELTA SRL", E: "EPSILON SRL"}
PERSONA = "RSSMRA80A01H501U"
MONO = "OPERATORE ECONOMICO MONOSOGGETTIVO"


def cig(c, *, tipo="PROCEDURA APERTA", importo="500000", sa=SA_A, anno="2024"):
    return {"cig": c, "anno_pubblicazione": anno, "mese_pubblicazione": "3", "importo_lotto": importo,
            "tipo_scelta_contraente": tipo, "oggetto_principale_contratto": "LAVORI", "cod_cpv": "45000000-7",
            "cf_amministrazione_appaltante": sa[0], "denominazione_amministrazione_appaltante": sa[1],
            "settore": "SETTORI ORDINARI", "cig_accordo_quadro": "", "modalita_realizzazione": "CONTRATTO D'APPALTO",
            "DATA_CANCELLAZIONE": "", "stato": "ATTIVO"}


def win(c, cf, ruolo=MONO):
    return {"cig": c, "ruolo": ruolo, "codice_fiscale": cf, "denominazione": NOMI.get(cf, "ROSSI MARIO")}


def part(c, cf, ruolo=MONO):
    return {"cig": c, "ruolo": ruolo, "codice_fiscale": cf, "denominazione": NOMI.get(cf, "ROSSI MARIO")}


def sub(c, cf, data="2024-05-10", subappaltante=""):
    return {"cig": c, "cf_subappaltante": subappaltante, "data_autorizzazione": data, "codice_fiscale": cf,
            "denominazione": NOMI.get(cf, "ROSSI MARIO")}


def run(cigs, wins, parts, subs, **kw):
    db = BASE.open_db(":memory:")
    BASE.insert(db, "cig", cigs)
    BASE.insert(db, "win", wins)
    BASE.insert(db, "part", parts)
    BASE.insert(db, "sub", subs)
    MODULE.build(db)
    return db, MODULE.aggregate(db, min_coppia=kw.get("min_coppia", 2), top=kw.get("top", 50))


def pick(rows, dimensione, indicatore, **filtri):
    return [r for r in rows if r["dimensione"] == dimensione and r["indicatore"] == indicatore
            and all(r[k] == v for k, v in filtri.items())]


def gara_g1():
    """A vince da sola; B e D perdono con un'offerta propria; C è mandante di un raggruppamento."""
    cigs = [cig("G1")]
    wins = [win("G1", A)]
    parts = [part("G1", A), part("G1", B), part("G1", D), part("G1", C, "MANDANTE"),
             part("G1", E, "MANDATARIA")]
    return cigs, wins, parts


class PerdenteTest(unittest.TestCase):
    def test_solo_chi_ha_offerto_da_solo_o_da_capogruppo_e_ha_perso(self):
        cigs, wins, parts = gara_g1()
        subs = [sub("G1", B), sub("G1", C), sub("G1", A)]
        _, rows = run(cigs, wins, parts, subs)
        [n] = pick(rows, "sub_perdente", "casi", periodo="2024")
        self.assertEqual(n["valore"], 1)
        [rec] = pick(rows, "sub_perdente_record", "concorrenti")
        self.assertEqual((rec["categoria"], rec["valore"]), ("G1", 4))
        self.assertIn("ALFA SRL", rec["sottocategoria"])
        self.assertIn("BETA SRL", rec["sottocategoria"])

    def test_fasce_di_concorrenti(self):
        cigs, wins, parts = gara_g1()
        cigs.append(cig("G2"))
        wins.append(win("G2", A))
        parts += [part("G2", f"0{i:010d}") for i in range(10, 17)] + [part("G2", A), part("G2", B)]
        _, rows = run(cigs, wins, parts, [sub("G1", B), sub("G2", B)])
        fasce = {r["categoria"]: r["valore"] for r in pick(rows, "sub_perdente_fasce", "casi")}
        self.assertEqual(fasce, {"Fino a 5 concorrenti": 1, "Da 6 a 20 concorrenti": 1, "Oltre 20 concorrenti": 0})

    def test_senza_vincitore_pubblicato_non_e_un_caso(self):
        cigs, _, parts = gara_g1()
        _, rows = run(cigs, [], parts, [sub("G1", B)])
        [n] = pick(rows, "sub_perdente", "casi", periodo="2024")
        self.assertEqual(n["valore"], 0)

    def test_mandataria_di_un_altro_raggruppamento_conta(self):
        cigs, wins, parts = gara_g1()
        _, rows = run(cigs, wins, parts, [sub("G1", E)])
        [n] = pick(rows, "sub_perdente", "casi", periodo="2024")
        self.assertEqual(n["valore"], 1)


class StessoAggiudicatarioTest(unittest.TestCase):
    def test_subappaltatore_uguale_al_vincitore(self):
        cigs, wins, parts = gara_g1()
        _, rows = run(cigs, wins, parts, [sub("G1", A), sub("G1", B)])
        [n] = pick(rows, "sub_anno", "stesso_aggiudicatario", periodo="2024")
        self.assertEqual(n["valore"], 1)


class AnnoTest(unittest.TestCase):
    def test_anno_di_autorizzazione_e_date_impossibili(self):
        cigs, wins, parts = gara_g1()
        subs = [sub("G1", B, "2024-01-01"), sub("G1", D, "2018-12-31"), sub("G1", C, ""), sub("G1", E, "2055-01-01")]
        _, rows = run(cigs, wins, parts, subs)
        tot = {r["periodo"]: r["valore"] for r in pick(rows, "sub_anno", "subappalti")}
        self.assertEqual(tot["2024"], 1)
        self.assertEqual(sum(tot.values()), 1)

    def test_subappalti_su_affidamenti_senza_gara(self):
        cigs = [cig("D1", tipo="AFFIDAMENTO DIRETTO", importo="120000"), cig("N1"), cig("Q1", tipo="AFFIDAMENTO DIRETTO", importo="90000")]
        wins = [win("D1", A), win("N1", A), win("Q1", A)]
        _, rows = run(cigs, wins, [], [sub("D1", B), sub("N1", B)])
        [n] = pick(rows, "sub_anno", "cig_senza_gara", periodo="2024")
        self.assertEqual(n["valore"], 1)


class CoppieTest(unittest.TestCase):
    def test_coppia_ricorrente_vincitore_subappaltatore(self):
        cigs = [cig("K1"), cig("K2"), cig("K3", sa=SA_B), cig("K4")]
        wins = [win("K1", A), win("K2", A), win("K3", A), win("K4", D)]
        subs = [sub("K1", E), sub("K2", E), sub("K3", E), sub("K4", E)]
        _, rows = run(cigs, wins, [], subs, min_coppia=3)
        [n] = pick(rows, "sub_coppia", "cig", categoria="ALFA SRL")
        [s] = pick(rows, "sub_coppia", "stazioni_distinte", categoria="ALFA SRL")
        self.assertEqual((n["sottocategoria"], n["valore"], s["valore"]), ("EPSILON SRL", 3, 2))
        self.assertEqual(pick(rows, "sub_coppia", "cig", categoria="DELTA SRL"), [])

    def test_vincitore_che_subappalta_a_se_stesso_non_e_una_coppia(self):
        cigs = [cig(f"S{i}") for i in range(3)]
        _, rows = run(cigs, [win(c["cig"], A) for c in cigs], [], [sub(c["cig"], A) for c in cigs], min_coppia=2)
        self.assertEqual(pick(rows, "sub_coppia", "cig"), [])

    def test_subappaltatore_senza_nome_nel_dataset_non_e_una_coppia(self):
        cigs = [cig(f"N{i}") for i in range(3)]
        senza_nome = [dict(sub(c["cig"], "06666666666"), denominazione="") for c in cigs]
        _, rows = run(cigs, [win(c["cig"], A) for c in cigs], [], senza_nome, min_coppia=2)
        self.assertEqual(pick(rows, "sub_coppia", "cig"), [])
        self.assertEqual([r for r in rows if r["dimensione"] == "sub_impresa" and not r["categoria"]], [])

    def test_stazioni_non_disponibili_se_i_cig_non_sono_nel_periodo(self):
        # I CIG pubblicati prima del 2019 non sono nell'elenco dei CIG: la stazione non è nota,
        # quindi il conteggio manca invece di valere zero.
        wins = [win("V1", A), win("V2", A)]
        _, rows = run([], wins, [], [sub("V1", E), sub("V2", E)], min_coppia=2)
        [n] = pick(rows, "sub_coppia", "cig", categoria="ALFA SRL")
        self.assertEqual(n["valore"], 2)
        self.assertEqual(pick(rows, "sub_coppia", "stazioni_distinte", categoria="ALFA SRL"), [])


class PrivacyTest(unittest.TestCase):
    def test_persone_contate_ma_non_nominate(self):
        cigs = [cig("P1"), cig("P2")]
        wins = [win("P1", A), win("P2", A)]
        parts = [part("P1", A), part("P1", PERSONA), part("P2", A), part("P2", PERSONA)]
        subs = [sub("P1", PERSONA), sub("P2", PERSONA)]
        _, rows = run(cigs, wins, parts, subs)
        [n] = pick(rows, "sub_perdente", "casi", periodo="2024")
        self.assertEqual(n["valore"], 2)
        self.assertNotIn("ROSSI MARIO", repr(rows))
        self.assertNotIn(PERSONA, repr(rows))
        BASE.check_privacy(rows)

    def test_vincitore_persona_non_nominato_nei_casi(self):
        cigs = [cig("P3")]
        wins = [win("P3", PERSONA)]
        parts = [part("P3", PERSONA), part("P3", B)]
        _, rows = run(cigs, wins, parts, [sub("P3", B)])
        [rec] = pick(rows, "sub_perdente_record", "concorrenti")
        self.assertEqual(rec["sottocategoria"], "COMUNE DI ALFA | Ditta individuale | BETA SRL")
        self.assertNotIn("ROSSI MARIO", repr(rows))


if __name__ == "__main__":
    unittest.main()


class PersoneConPartitaIvaTest(unittest.TestCase):
    def test_subappaltatore_ditta_individuale_con_partita_iva_non_nominato(self):
        cigs = [cig(f"I{i}") for i in range(3)]
        subs = [dict(sub(c["cig"], "07777777777"), denominazione="VERDI LUCA", tipo_soggetto="DITTE INDIVIDUALI")
                for c in cigs]
        _, rows = run(cigs, [win(c["cig"], A) for c in cigs], [], subs, min_coppia=2)
        self.assertNotIn("VERDI LUCA", repr(rows))
        self.assertEqual(pick(rows, "sub_coppia", "cig"), [])


class FonteIdTest(unittest.TestCase):
    """Il caricamento cancella le righe della propria fonte prima di inserirle:
    un id già usato da un altro indicatore della pagina ne cancellerebbe i dati."""

    def test_id_nuovi_non_usati_da_altri_indicatori(self):
        import re

        pagina = (ROOT / "src" / "app" / "appalti" / "concorrenza" / "page.tsx").read_text(encoding="utf-8")
        esistenti = set(re.findall(r'fonte:\s*"([^"]+)"', pagina))
        self.assertIn("anac_od_varianti", esistenti)
        nuovi = {BASE.FONTE_ID, sys.modules["anac_affidamenti_diretti"].FONTE_ID, MODULE.FONTE_ID}
        self.assertEqual(len(nuovi), 3)
        self.assertFalse(nuovi & esistenti, nuovi & esistenti)
