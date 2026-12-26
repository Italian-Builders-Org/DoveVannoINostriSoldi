from __future__ import annotations

import csv
import importlib.util
import io
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ETL = Path(__file__).resolve().parents[2] / "scripts" / "etl"


def _load(name):
    spec = importlib.util.spec_from_file_location(name, ETL / f"{name}.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


BASE = _load("anac_offerta_unica")
MODULE = _load("anac_salti_fornitori")
SENZA = "PROCEDURA NEGOZIATA SENZA PREVIA PUBBLICAZIONE"
ALFA = "01234567890"


def contratto(c, *, anno="2016", base="20000000", agg="20000000", tipo="PROCEDURA APERTA", cpv="45000000-7", offerte="1",
              cf=ALFA, nome="ALFA SRL", modo="CONTRATTO D'APPALTO", ruolo="", data=None, cancellato="", oggetto="X", gara=""):
    return ((c, anno, base, tipo, modo, cpv, "ENTE ALFA", oggetto, gara, "ATTIVO", cancellato),
            {"cig": c, "ruolo": ruolo, "codice_fiscale": cf, "denominazione": nome},
            {"cig": c, "importo_aggiudicazione": agg, "numero_offerte_ammesse": offerte,
             "data_aggiudicazione_definitiva": data or f"{anno}-06-01"})


def database(contratti, solo_esito=()):
    db = BASE.open_db(":memory:")
    MODULE.crea_cig(db)
    righe = [r for r in (MODULE.riga_cig(c[0]) for c in contratti) if r]
    db.executemany("insert or replace into sl_c values (?,?,?,?,?,?,?,?,?)", righe)
    tutti = [*contratti, *solo_esito]
    BASE.insert(db, "win", [c[1] for c in tutti])
    BASE.insert(db, "agg", list({c[2]["cig"]: c[2] for c in tutti}.values()))
    MODULE.build(db)
    return db


def anno(contratti, periodo="2016", **k):
    righe = MODULE.aggregate(database(contratti, **k))
    return {r["indicatore"]: r["valore"] for r in righe if r["dimensione"] == "salto_anno" and r["periodo"] == periodo}


def caso(**k):
    return {"cig": "A2", "registro": "ALFA S.R.L.", "nome": "Alfa", "ted": {"avviso": "1-2017", "importo": 20_000_000},
            "sede": {"indirizzo": "Via Uno 1, Roma", "precisione": "indirizzo", "fonte": "VIES", "lat": 41.87523, "lon": 12.48391}, **k}


class SaltoTest(unittest.TestCase):
    def assertSalti(self, n, contratti, **k):
        self.assertEqual(anno(contratti, **k)["imprese"], n)

    def test_da_quasi_zero_a_milioni(self):
        r = anno([contratto("A1", anno="2010", base="90000", agg="90000"), contratto("A2")])
        self.assertEqual(r, {"covid": 0, "imprese": 1, "valore": 20_000_000, "senza_confronto": 1})

    def test_chi_aveva_gia_contratti_non_e_un_salto(self):
        self.assertSalti(0, [contratto("A1", anno="2008", base="900000", agg="900000"), contratto("A2")])

    def test_un_esito_senza_gara_o_senza_data_conta_come_storia(self):
        for data in ("2014-03-01", ""):
            vecchio = contratto("V1", agg="4000000")
            vecchio[2]["data_aggiudicazione_definitiva"] = data
            self.assertSalti(0, [contratto("A2")], solo_esito=[vecchio])

    def test_stessa_impresa_con_un_altro_codice(self):
        altro = {"cf": "09876543210", "nome": "ALFA S.R.L."}
        self.assertSalti(0, [contratto("A1", anno="2009", base="900000", agg="900000", **altro), contratto("A2")])
        # Due codici nello stesso anno sono un caso solo, con la somma dei contratti.
        r = anno([contratto("A1", **altro), contratto("A2")])
        self.assertEqual((r["imprese"], r["valore"]), (1, 40_000_000))

    def test_accordi_quadro_e_raggruppamenti_contano_come_storia(self):
        self.assertSalti(0, [contratto("A1", anno="2009", base="9000000", agg="9000000", modo="ACCORDO QUADRO", ruolo="MANDANTE"), contratto("A2")])

    def test_importi_incoerenti_o_non_confrontabili_esclusi(self):
        for k in ({"agg": "900000000"}, {"base": "0"}, {"cancellato": "2016-07-01"}, {"cpv": "33600000-6"}, {"cpv": "66510000-8"},
                  {"tipo": "AFFIDAMENTO DIRETTO"}, {"tipo": "AFFIDAMENTO IN HOUSE"}, {"modo": "ACCORDO QUADRO"}):
            self.assertSalti(0, [contratto("A2", **k)])

    def test_una_concessione_non_e_denaro_ricevuto(self):
        self.assertSalti(0, [contratto("A2", oggetto="PISCINA", gara="AFFIDAMENTO IN CONCESSIONE DELLA PISCINA")])

    def test_si_usa_il_valore_piu_basso(self):
        self.assertEqual(anno([contratto("A2", base="30000000", agg="8000000")])["valore"], 8_000_000)

    def test_un_raggruppamento_non_crea_un_salto(self):
        self.assertSalti(0, [contratto("A2"), contratto("A2", cf="09876543210", nome="BETA SPA")])

    def test_covid_riconosciuto_dal_testo_dal_2020(self):
        r = anno([contratto("A2", anno="2021", gara="Emergenza Covid-19: mascherine"),
                  contratto("B2", anno="2021", cf="09876543210", nome="BETA SPA", oggetto="Ponte")], "2021")
        self.assertEqual((r["covid"], r["imprese"], r["valore"]), (1, 1, 20_000_000))
        self.assertEqual(anno([contratto("A2", oggetto="VACCINI")])["covid"], 0)

    def test_chi_dopo_continua_a_vincere_non_e_un_salto(self):
        self.assertSalti(0, [contratto("A2"), contratto("A3", anno="2018", base="400000", agg="400000")])
        self.assertSalti(1, [contratto("A2"), contratto("A3", anno="2018", base="200000", agg="200000")])

    def test_un_ribasso_scritto_come_importo_non_nasconde_il_contratto_dopo(self):
        self.assertSalti(0, [contratto("A2"), contratto("A3", anno="2025", base="26000000", agg="45.48")])

    def test_due_anni_di_fila_sono_un_salto_solo_tre_no(self):
        due = [contratto("A2"), contratto("A3", anno="2017", base="2000000", agg="2000000")]
        self.assertEqual((anno(due)["imprese"], anno(due)["valore"], anno(due, "2017")["imprese"]), (1, 22_000_000, 0))
        self.assertSalti(0, [*due, contratto("A4", anno="2018", base="2000000", agg="2000000")])

    def test_chi_salta_nel_2025_non_ha_ancora_un_dopo(self):
        righe = MODULE.aggregate(database([contratto("A2", anno="2025")]))
        self.assertEqual(sum(r["valore"] for r in righe if r["indicatore"] == "imprese"), 0)

    def test_piu_offerte_non_sono_senza_concorrenti(self):
        self.assertEqual(anno([contratto("A2", offerte="5")])["senza_confronto"], 0)
        self.assertEqual(anno([contratto("A2", offerte="5", tipo=SENZA)])["senza_confronto"], 1)

    def test_i_settori_sommano_ai_salti_non_covid(self):
        righe = MODULE.aggregate(database([contratto("A2"), contratto("B2", cf="09876543210", nome="BETA SPA", cpv="99999999-9"),
                                           contratto("C2", cf="11111111115", nome="GAMMA SPA", anno="2020", oggetto="VACCINI")]))
        self.assertEqual({r["categoria"]: r["valore"] for r in righe if r["dimensione"] == "salto_settore" and r["indicatore"] == "imprese"},
                         {"Lavori e cantieri": 1, "Altri settori": 1})


class CasoTest(unittest.TestCase):
    def test_caso_confermato_con_storia_e_coordinate_intere(self):
        db = database([contratto("A1", anno="2010", base="90000", agg="90000"), contratto("A2"),
                       contratto("A3", anno="2018", base="50000", agg="60000")])
        righe = [r for r in MODULE.aggregate(db, [caso()]) if r["dimensione"] == "salto_caso"]
        v = {(r["indicatore"], r["periodo"]): r["valore"] for r in righe}
        self.assertEqual(v["anno_migliore_prima", "2016"], 90_000)
        self.assertEqual(v["anno_migliore_dopo", "2016"], 60_000)
        self.assertEqual([v["storia", a] for a in ("2010", "2011", "2016", "2018")], [90_000, 0, 20_000_000, 60_000])
        self.assertEqual(v["sede_lat", "2016"], 41.87523)

    def test_un_caso_che_non_torna_ferma_tutto(self):
        dopo = contratto("A3", anno="2018", base="9000000", agg="9000000")
        for contratti, k, errore in (
            ([contratto("A2")], {"ted": {"avviso": "1", "importo": 9e6}}, "Gazzetta"),
            ([contratto("A2")], {"registro": "ALTRA SRL"}, "nome"),
            ([contratto("A2", offerte="3")], {}, "offerta"),
            ([contratto("A2", anno="2020", oggetto="TAMPONI")], {}, "Covid"),
            ([contratto("A2"), dopo], {}, "salto"),
            ([contratto("A2")], {"cig": "Z9"}, "salto"),
        ):
            with self.assertRaisesRegex(ValueError, errore):
                MODULE.aggregate(database(contratti), [caso(**k)])


class FileTest(unittest.TestCase):
    def test_carica_i_cig_dagli_zip_e_vince_il_file_piu_recente(self):
        with tempfile.TemporaryDirectory() as d:
            for mese, importo in (("2009_12", "50000"), ("2010_01", "70000")):
                out = io.StringIO()
                w = csv.writer(out, delimiter=";")
                w.writerow(MODULE.CAMPI_CIG)
                w.writerow(contratto("A1", base=importo)[0])
                w.writerow(contratto("A9", base="39999")[0])
                with zipfile.ZipFile(Path(d) / f"cig_csv_{mese}.zip", "w") as z:
                    z.writestr("x.csv", out.getvalue())
            db = BASE.open_db(":memory:")
            MODULE.carica_cig(db, Path(d))
            self.assertEqual(db.execute("select cig, base from sl_c").fetchall(), [("A1", 70_000)])

    def test_casi_pubblicati_senza_codici_fiscali_e_con_fonti(self):
        testo = (ETL / "specs" / "anac-salti-casi.json").read_text(encoding="utf-8")
        casi = json.loads(testo)["casi"]
        BASE.check_privacy([{"categoria": c["nome"], "nota": json.dumps(c, ensure_ascii=False)} for c in casi])
        for c in casi:
            self.assertTrue(c["contesto"][1].startswith("https://"), c["nome"])
            self.assertTrue(36 < c["sede"]["lat"] < 47.2 and 6.5 < c["sede"]["lon"] < 18.6, c["nome"])


if __name__ == "__main__":
    unittest.main()
