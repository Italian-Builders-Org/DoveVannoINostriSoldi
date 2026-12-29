from __future__ import annotations

import importlib.util
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = ROOT / "scripts" / "etl" / "anac_offerta_unica.py"
SPEC = importlib.util.spec_from_file_location("anac_offerta_unica", MODULE_PATH)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = MODULE
SPEC.loader.exec_module(MODULE)

APERTA = "PROCEDURA APERTA"
SA_A = ("80000000001", "COMUNE DI ALFA")
SA_B = ("80000000002", "COMUNE DI BETA")
IMPRESA_1 = "01234567890"
IMPRESA_2 = "09876543210"
PERSONA = "RSSMRA80A01H501U"


def cig_row(cig, *, anno="2021", importo="100000", tipo=APERTA, cpv="45000000-7",
            modalita="CONTRATTO D'APPALTO", sa=SA_A, natura="LAVORI", cancellato=""):
    return {
        "cig": cig, "importo_lotto": importo, "oggetto_principale_contratto": natura,
        "tipo_scelta_contraente": tipo, "anno_pubblicazione": anno, "cod_cpv": cpv,
        "cf_amministrazione_appaltante": sa[0], "denominazione_amministrazione_appaltante": sa[1],
        "provincia": "ROMA", "oggetto_lotto": "lavori", "DATA_CANCELLAZIONE": cancellato,
        "ESITO": "AGGIUDICATA", "modalita_realizzazione": modalita, "stato": "ATTIVO",
    }


def agg_row(cig, offerte, importo="90000"):
    return {"cig": cig, "numero_offerte_ammesse": offerte, "importo_aggiudicazione": importo,
            "data_aggiudicazione_definitiva": "2021-06-01"}


def win_row(cig, cf, nome, ruolo="OPERATORE ECONOMICO MONOSOGGETTIVO"):
    return {"cig": cig, "ruolo": ruolo, "codice_fiscale": cf, "denominazione": nome}


def build(cig_rows, agg_rows, win_rows, **kwargs):
    db = MODULE.open_db(":memory:")
    MODULE.insert(db, "cig", cig_rows)
    MODULE.insert(db, "agg", agg_rows)
    MODULE.insert(db, "win", win_rows)
    MODULE.build(db)
    return db, MODULE.aggregate(db, min_gare=kwargs.get("min_gare", 2), top=kwargs.get("top", 50))


def pick(rows, dimensione, indicatore, categoria=None, sottocategoria=None, periodo=None):
    out = [r for r in rows if r["dimensione"] == dimensione and r["indicatore"] == indicatore
           and (categoria is None or r["categoria"] == categoria)
           and (sottocategoria is None or r["sottocategoria"] == sottocategoria)
           and (periodo is None or r["periodo"] == periodo)]
    return out


class PerimetroTest(unittest.TestCase):
    def test_esclude_procedure_senza_confronto_e_casi_particolari(self):
        cigs = [
            cig_row("OK1"),
            cig_row("DIR", tipo="AFFIDAMENTO DIRETTO"),
            cig_row("ADE", tipo="CONFRONTO COMPETITIVO IN ADESIONE AD ACCORDO QUADRO/CONVENZIONE"),
            cig_row("NSP", tipo="PROCEDURA NEGOZIATA SENZA PREVIA PUBBLICAZIONE"),
            cig_row("PIC", importo="39999.99"),
            cig_row("FIN", cpv="66510000-8"),
            cig_row("CON", modalita="CONCORSI DI PROGETTAZIONE/CONCORSI DI IDEE"),
            cig_row("GEN", modalita="AFFIDAMENTO A CONTRAENTE GENERALE"),
            cig_row("SAQ", modalita="CONTRATTO D'APPALTO DISCENDENTE DA ACCORDO QUADRO/CONVENZIONE SENZA SUCCESSIVO CONFRONTO COMPETITIVO"),
            cig_row("CAN", cancellato="2021-09-01"),
            cig_row("OLD", anno="2018"),
        ]
        aggs = [agg_row(c["cig"], "1") for c in cigs]
        wins = [win_row(c["cig"], IMPRESA_1, "ALFA COSTRUZIONI SRL") for c in cigs]
        db, rows = build(cigs, aggs, wins, min_gare=1)
        self.assertEqual([r[0] for r in db.execute("select cig from ow")], ["OK1"])
        [gare] = pick(rows, "offerta_unica_anno", "gare_con_esito", periodo="2021")
        self.assertEqual(gare["valore"], 1)

    def test_importo_con_virgola_decimale(self):
        db, _ = build([cig_row("V1", importo="40000,00")], [agg_row("V1", "2")],
                      [win_row("V1", IMPRESA_1, "ALFA SRL")], min_gare=1)
        self.assertEqual(db.execute("select count(*) from ow").fetchone()[0], 1)


class OfferteTest(unittest.TestCase):
    def test_zero_o_vuoto_non_sono_offerta_unica(self):
        cigs = [cig_row(c) for c in ("Z0", "VU", "U1", "D2")]
        aggs = [agg_row("Z0", "0"), agg_row("VU", ""), agg_row("U1", "1"), agg_row("D2", "2")]
        wins = [win_row(c["cig"], IMPRESA_1, "ALFA SRL") for c in cigs]
        _, rows = build(cigs, aggs, wins, min_gare=1)
        [esito] = pick(rows, "offerta_unica_anno", "gare_con_esito", periodo="2021")
        [unica] = pick(rows, "offerta_unica_anno", "gare_offerta_unica", periodo="2021")
        [perim] = pick(rows, "offerta_unica_anno", "gare_perimetro", periodo="2021")
        self.assertEqual((perim["valore"], esito["valore"], unica["valore"]), (4, 2, 1))

    def test_piu_esiti_sullo_stesso_cig_prevale_il_numero_piu_alto(self):
        # Un CIG riaggiudicato con 1 e poi 3 offerte non deve risultare a offerta unica.
        _, rows = build([cig_row("R1")], [agg_row("R1", "1"), agg_row("R1", "3")],
                        [win_row("R1", IMPRESA_1, "ALFA SRL")], min_gare=1)
        [unica] = pick(rows, "offerta_unica_anno", "gare_offerta_unica", periodo="2021")
        self.assertEqual(unica["valore"], 0)

    def test_valore_e_il_minimo_tra_base_e_aggiudicazione(self):
        self.assertEqual(MODULE.choose_value(3_000_000, 306_000_000), 3_000_000)
        self.assertEqual(MODULE.choose_value(5_628_490_392, 4_690_408), 4_690_408)
        self.assertEqual(MODULE.choose_value(100_000, None), 100_000)
        self.assertEqual(MODULE.choose_value(100_000, 0), 100_000)


class VincitoriTest(unittest.TestCase):
    def test_mandante_e_ausiliaria_non_sono_vincitori(self):
        cigs = [cig_row(f"T{i}") for i in range(4)]
        aggs = [agg_row(c["cig"], "1") for c in cigs]
        wins = [
            win_row("T0", IMPRESA_1, "ALFA SRL", ruolo="MANDATARIA"),
            win_row("T0", IMPRESA_2, "BETA SRL", ruolo="MANDANTE"),
            win_row("T1", IMPRESA_1, "ALFA SRL", ruolo="02-MANDATARIA"),
            win_row("T1", IMPRESA_2, "BETA SRL", ruolo="01-MANDANTE"),
            win_row("T2", IMPRESA_1, "ALFA SRL", ruolo="MANDATARIA"),
            win_row("T2", PERSONA, "GAMMA SRL", ruolo="IMPRESA AUSILIARIA"),
            win_row("T3", IMPRESA_1, "ALFA SRL", ruolo="CONSORZIO STABILE"),
            win_row("T3", PERSONA, "GAMMA SRL", ruolo="Impresa Ausiliaria"),
        ]
        _, rows = build(cigs, aggs, wins)
        vinte = {r["categoria"]: r["valore"] for r in pick(rows, "offerta_unica_impresa", "gare_vinte")}
        self.assertEqual(vinte, {"ALFA SRL": 4})

    def test_impresa_inesistente_prende_il_nome_reale_dallo_stesso_codice(self):
        cigs = [cig_row(f"N{i}") for i in range(3)]
        aggs = [agg_row(c["cig"], "1") for c in cigs]
        wins = [win_row("N0", IMPRESA_1, "IMPRESA INESISTENTE"),
                win_row("N1", IMPRESA_1, "IMPRESA INESISTENTE"),
                win_row("N2", IMPRESA_1, "GAMMA IMPIANTI SPA")]
        _, rows = build(cigs, aggs, wins)
        [riga] = pick(rows, "offerta_unica_impresa", "gare_vinte")
        self.assertEqual((riga["categoria"], riga["valore"]), ("GAMMA IMPIANTI SPA", 3))

    def test_codice_solo_inesistente_resta_fuori_dalle_classifiche(self):
        cigs = [cig_row(f"X{i}") for i in range(3)]
        aggs = [agg_row(c["cig"], "1") for c in cigs]
        wins = [win_row(c["cig"], IMPRESA_2, "IMPRESA INESISTENTE") for c in cigs]
        _, rows = build(cigs, aggs, wins)
        self.assertEqual(pick(rows, "offerta_unica_impresa", "gare_vinte"), [])
        [unica] = pick(rows, "offerta_unica_anno", "gare_offerta_unica", periodo="2021")
        self.assertEqual(unica["valore"], 3)

    def test_soglia_minima_di_gare_vinte(self):
        cigs = [cig_row("S1"), cig_row("S2"), cig_row("S3")]
        aggs = [agg_row(c["cig"], "1") for c in cigs]
        wins = [win_row("S1", IMPRESA_1, "ALFA SRL"), win_row("S2", IMPRESA_1, "ALFA SRL"),
                win_row("S3", IMPRESA_2, "BETA SRL")]
        _, rows = build(cigs, aggs, wins, min_gare=2)
        self.assertEqual({r["categoria"] for r in pick(rows, "offerta_unica_impresa", "gare_vinte")}, {"ALFA SRL"})


class SanitaECoppieTest(unittest.TestCase):
    def test_farmaci_e_dispositivi_separati(self):
        cigs = [cig_row("F1", cpv="33600000-6"), cig_row("F2", cpv="33141000-0"),
                cig_row("L1"), cig_row("L2")]
        aggs = [agg_row(c["cig"], "1") for c in cigs]
        wins = [win_row("F1", IMPRESA_2, "PHARMA SPA"), win_row("F2", IMPRESA_2, "PHARMA SPA"),
                win_row("L1", IMPRESA_1, "ALFA SRL"), win_row("L2", IMPRESA_1, "ALFA SRL")]
        _, rows = build(cigs, aggs, wins)
        self.assertEqual({r["categoria"] for r in pick(rows, "offerta_unica_impresa", "gare_vinte")}, {"ALFA SRL"})
        self.assertEqual({r["categoria"] for r in pick(rows, "offerta_unica_sanita_impresa", "gare_vinte")}, {"PHARMA SPA"})

    def test_coppia_con_quota_delle_gare_della_stazione(self):
        cigs = [cig_row("C1"), cig_row("C2"), cig_row("C3"), cig_row("C4", sa=SA_B)]
        aggs = [agg_row("C1", "1"), agg_row("C2", "1"), agg_row("C3", "4"), agg_row("C4", "1")]
        wins = [win_row("C1", IMPRESA_1, "ALFA SRL"), win_row("C2", IMPRESA_1, "ALFA SRL"),
                win_row("C3", IMPRESA_2, "BETA SRL"), win_row("C4", IMPRESA_1, "ALFA SRL")]
        _, rows = build(cigs, aggs, wins)
        [unica] = pick(rows, "offerta_unica_coppia", "gare_offerta_unica", categoria="COMUNE DI ALFA")
        [quota] = pick(rows, "offerta_unica_coppia", "quota_gare_stazione", categoria="COMUNE DI ALFA")
        self.assertEqual((unica["sottocategoria"], unica["valore"]), ("ALFA SRL", 2))
        self.assertAlmostEqual(quota["valore"], 66.7, places=1)


class PrivacyTest(unittest.TestCase):
    def test_nessun_codice_fiscale_nelle_righe(self):
        cigs = [cig_row("P1"), cig_row("P2")]
        aggs = [agg_row("P1", "1"), agg_row("P2", "1")]
        wins = [win_row("P1", PERSONA, "ROSSI MARIO"), win_row("P2", PERSONA, "ROSSI MARIO")]
        _, rows = build(cigs, aggs, wins)
        self.assertTrue(rows)
        MODULE.check_privacy(rows)
        testo = repr(rows)
        self.assertNotIn(PERSONA, testo)
        self.assertNotIn(SA_A[0], testo)

    def test_ditte_individuali_e_professionisti_non_sono_nominati(self):
        # Una ditta individuale può avere una partita IVA di 11 cifre: va riconosciuta dal tipo
        # di soggetto o dal titolo professionale, non solo dal codice fiscale di 16 caratteri.
        cigs = [cig_row(f"D{i}") for i in range(6)]
        aggs = [agg_row(c["cig"], "1") for c in cigs]
        wins = [dict(win_row("D0", PERSONA, "ROSSI MARIO")), dict(win_row("D1", PERSONA, "ROSSI MARIO")),
                dict(win_row("D2", "05555555555", "BIANCHI LUCA"), tipo_soggetto="DITTA INDIVIDUALE"),
                dict(win_row("D3", "05555555555", "BIANCHI LUCA"), tipo_soggetto="IMPRESA"),
                win_row("D4", "06666666666", "ING. VERDI ANNA"), win_row("D5", "06666666666", "ING. VERDI ANNA")]
        _, rows = build(cigs, aggs, wins, min_gare=2)
        testo = repr(rows)
        for nome in ("ROSSI MARIO", "BIANCHI LUCA", "VERDI ANNA"):
            self.assertNotIn(nome, testo)

    def test_ditta_riconosciuta_dal_nome_con_titolare(self):
        # "INSEGNA DI COGNOME NOME" senza forma societaria e con tipo generico ("IMPRESA") è la
        # forma tipica della ditta individuale; con S.N.C. o S.A.S. resta una società.
        cigs = [cig_row(f"N{i}") for i in range(6)]
        aggs = [agg_row(c["cig"], "1") for c in cigs]
        wins = [dict(win_row(f"N{i}", "07777777777", "ROSSI VIAGGI DI ROSSI CIRO"), tipo_soggetto="IMPRESA")
                for i in range(2)]
        wins += [win_row(f"N{i}", "08888888888", "BIANCHI TOURS S.N.C. DI BIANCHI LUCA E C.") for i in (2, 3)]
        wins += [win_row(f"N{i}", "09999999999", "COMUNE DI POGGIO TORRIANA") for i in (4, 5)]
        _, rows = build(cigs, aggs, wins, min_gare=2)
        nomi = {r["categoria"] for r in pick(rows, "offerta_unica_impresa", "gare_vinte")}
        self.assertNotIn("ROSSI VIAGGI DI ROSSI CIRO", repr(rows))
        self.assertEqual(nomi, {"BIANCHI TOURS S.N.C. DI BIANCHI LUCA E C.", "COMUNE DI POGGIO TORRIANA"})

    def test_societa_con_titolo_nel_nome_resta_nominata(self):
        cigs = [cig_row("T1"), cig_row("T2")]
        aggs = [agg_row(c["cig"], "1") for c in cigs]
        wins = [win_row(c["cig"], IMPRESA_1, "ING. DE ALOE COSTRUZIONI S.R.L.") for c in cigs]
        _, rows = build(cigs, aggs, wins, min_gare=2)
        self.assertEqual({r["categoria"] for r in pick(rows, "offerta_unica_impresa", "gare_vinte")},
                         {"ING. DE ALOE COSTRUZIONI S.R.L."})

    def test_check_privacy_blocca_codici(self):
        for valore in (PERSONA, IMPRESA_1):
            with self.assertRaises(ValueError):
                MODULE.check_privacy([{"categoria": "X", "sottocategoria": valore, "nota": ""}])

    def test_nomi_uguali_con_codici_diversi_restano_distinti(self):
        cigs = [cig_row(f"D{i}") for i in range(4)]
        aggs = [agg_row(c["cig"], "1") for c in cigs]
        wins = [win_row("D0", IMPRESA_1, "OMONIMA SRL"), win_row("D1", IMPRESA_1, "OMONIMA SRL"),
                win_row("D2", IMPRESA_2, "OMONIMA SRL"), win_row("D3", IMPRESA_2, "OMONIMA SRL")]
        _, rows = build(cigs, aggs, wins)
        chiavi = [(r["categoria"], r["sottocategoria"]) for r in pick(rows, "offerta_unica_impresa", "gare_vinte")]
        self.assertEqual(len(chiavi), 2)
        self.assertEqual(len(set(chiavi)), 2)


if __name__ == "__main__":
    unittest.main()
