"""Comuni in dissesto e segnali di cassa: each test pins a defect that would change the published numbers."""

from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import comuni_dissesto as etl  # noqa: E402

SPEC = json.loads(etl.DEFAULT_SPEC.read_text(encoding="utf-8"))

# Excerpts of the Corte dei conti layouts (pypdf, extraction_mode="layout"), trimmed.
SIC_TABLE = """
      Tabella SIC/7 – Procedure attive nel Libero Consorzio Comunale di Agrigento (8 Comuni)

               Comune                      Procedura        Anno        Abitanti      Massa passiva           Massa passiva pro capite
Aragona                                         D            2018            9.409            2.419.767                                  257
Canicattì                                       D            2022           34.344           20.940.726                                  610
Santa Margherita di Belice                      D            2025            5.959            6.090.768                                1.022

Fonte: elaborazione Corte dei conti su dati Ca’ Foscari e Ministero dell’Interno – dati aggiornati 31/12/2025; importi in euro
Tra gli 8 Comuni segnalati nella tabella SIC/7 si registrano due grandi centri
"""

PUG_TABLE = """
             Tabella PUG/3 – Elenco dei Comuni con procedure attive al 31 dicembre 2025
                Comune                         Provincia           Abitanti          Procedura           Fase       Anno
Alliste                                           LE                     6.344           R                 I        2025
Chieuti                                           FG                     1.679           D                A         2017
 Fonte: elaborazione Corte dei conti
"""

PIE_TABLE = """
                                                        Tabella PIE/1 – Procedure attive in Piemonte (18 Comuni)
                                                                                                Anno Inizio Procedura         Valutazione          Stato           Massa Passiva
                    Comune                Provincia          Abitanti         Procedura
                                                                                                       Attiva                    Piano           Procedura       (Procedure Attive)
      Alessandria                            AL                    93.191     Riequilibrio                2019                 Approvato          Gestione                75.058.588

      Mongiardino Ligure




                                                                                                                                                                                       Relazione al Parlamento sui Comuni in situazione di crisi finanziaria
                                             AL                         154     Dissesto                  2021                                     Aperto                    251.973

                             Fonte: elaborazione Corte dei conti su dati Ca’ Foscari e Ministero dell’Interno – dati aggiornati al 31/12/2025; importi in euro
"""

CAM_TABLE = """
                   Tabella CAM/11 – Procedure attive nella Provincia di Salerno (16 Comuni)
         Comune                          Procedura             Anno             Abitanti             Massa passiva   Massa passiva pro capite
Cava de’ Tirreni                             R                 2022                     51.101            59.242.217                    1.159
Salerno                                    PATTO               2022                    128.671           169.900.000                    1.320
Cancello ed Arnone                              D               2015 e 2018                       5.715               8.114.205                   1.420
Avellino                              Riequilibrio e PATTO        2019          53.762          21.350.000                             397
  Fonte: elaborazione Corte dei conti
"""

# pypdf can split the heading of a table across columns.
CAL_TABLE = """
     Tabella CAL/        9 – Procedure attive nella           Città metropolitana          di Reggio Calabria          (24 Comuni)

           Comune                    Procedura              Anno               Abitanti            Massa passiva          Massa passiva
                                                                                                                             pro capite
Ardore                                    R                 2025                         5.090             4.136.244                     813
Fonte: elaborazione Corte dei conti
"""

MUNICIPALITIES = [
    {"istat": "084003", "name": "Aragona", "regionCode": "19"},
    {"istat": "084011", "name": "Canicattì", "regionCode": "19"},
    {"istat": "084034", "name": "Santa Margherita di Belice", "regionCode": "19"},
    {"istat": "018012", "name": "Bereguardo", "regionCode": "03"},
    {"istat": "065043", "name": "Cava de' Tirreni", "regionCode": "15"},
    {"istat": "021019", "name": "Campo Tures/Sand in Taufers", "regionCode": "04"},
    # Same name in two regions: never guessed without the region.
    {"istat": "001100", "name": "Castelnuovo", "regionCode": "01"},
    {"istat": "050100", "name": "Castelnuovo", "regionCode": "09"},
]


class TableParsingTests(unittest.TestCase):
    def test_reads_rows_with_mass_and_checks_the_per_capita_column(self) -> None:
        rows, patti = etl.parse_active_tables(SIC_TABLE)
        self.assertEqual([row["name"] for row in rows], ["Aragona", "Canicattì", "Santa Margherita di Belice"])
        self.assertEqual(rows[0]["procedure"], "D")
        self.assertEqual(rows[0]["years"], [2018])
        self.assertEqual(rows[0]["inhabitants"], 9409)
        self.assertEqual(rows[0]["passiveMassEuro"], 2419767)
        self.assertEqual(rows[2]["passiveMassEuro"], 6090768)
        self.assertEqual(rows[0]["region"], "SIC")
        self.assertEqual(patti, [])
        # The text after "Fonte" is prose, not rows.
        self.assertNotIn("Tra gli 8 Comuni", [row["name"] for row in rows])

    def test_tables_without_mass_keep_it_missing_not_zero(self) -> None:
        rows, _ = etl.parse_active_tables(PUG_TABLE)
        self.assertEqual([(r["name"], r["province"], r["procedure"], r["years"]) for r in rows],
                         [("Alliste", "LE", "R", [2025]), ("Chieuti", "FG", "D", [2017])])
        self.assertEqual(rows[0]["inhabitants"], 6344)
        self.assertIsNone(rows[0]["passiveMassEuro"])

    def test_procedure_words_and_names_broken_by_a_page_header(self) -> None:
        rows, _ = etl.parse_active_tables(PIE_TABLE)
        self.assertEqual([(r["name"], r["procedure"], r["inhabitants"], r["passiveMassEuro"]) for r in rows],
                         [("Alessandria", "R", 93191, 75058588), ("Mongiardino Ligure", "D", 154, 251973)])

    def test_pacts_are_not_procedures_and_double_dissesto_keeps_both_years(self) -> None:
        rows, patti = etl.parse_active_tables(CAM_TABLE)
        self.assertEqual([r["name"] for r in rows], ["Cava de’ Tirreni", "Cancello ed Arnone", "Avellino"])
        # A pact alone is not a procedure; a riequilibrio with a pact is still a riequilibrio.
        self.assertEqual(patti, ["Salerno"])
        self.assertEqual((rows[2]["procedure"], rows[2]["pact"]), ("R", True))
        self.assertFalse(rows[0]["pact"])
        self.assertEqual(rows[1]["years"], [2015, 2018])
        self.assertEqual(rows[1]["inhabitants"], 5715)

    def test_heading_split_by_the_layout_is_still_a_table(self) -> None:
        rows, _ = etl.parse_active_tables(CAL_TABLE)
        self.assertEqual([(r["region"], r["table"], r["name"]) for r in rows], [("CAL", "Tabella CAL/9", "Ardore")])

    def test_inconsistent_per_capita_is_refused(self) -> None:
        broken = SIC_TABLE.replace("2.419.767", "24.197.670")
        with self.assertRaisesRegex(etl.DissestoError, "pro capite"):
            etl.parse_active_tables(broken)

    def test_repeated_continuation_tables_count_once(self) -> None:
        rows, _ = etl.parse_active_tables(SIC_TABLE + SIC_TABLE.replace("Tabella SIC/7 –", "Tabella SIC/7 – (segue)"))
        self.assertEqual(len(rows), 3)


class MatchingTests(unittest.TestCase):
    def test_match_by_name_within_the_region(self) -> None:
        rows = [{"name": "Cava de’ Tirreni", "region": "CAM"}, {"name": "Campo Tures", "region": "TAA"}]
        matched, unmatched = etl.match_istat(rows, MUNICIPALITIES, {})
        self.assertEqual([m["istat"] for m in matched], ["065043", "021019"])
        self.assertEqual(unmatched, [])

    def test_typo_is_fixed_only_by_a_declared_override(self) -> None:
        rows = [{"name": "Berenguardo", "region": "LOM"}]
        matched, unmatched = etl.match_istat(rows, MUNICIPALITIES, {})
        self.assertEqual(matched, [])
        self.assertEqual(unmatched, ["Berenguardo (LOM)"])
        matched, unmatched = etl.match_istat(rows, MUNICIPALITIES, {"Berenguardo": "Bereguardo"})
        self.assertEqual(matched[0]["istat"], "018012")
        self.assertEqual(matched[0]["sourceName"], "Berenguardo")
        self.assertEqual(matched[0]["name"], "Bereguardo")

    def test_homonyms_need_the_region(self) -> None:
        matched, _ = etl.match_istat([{"name": "Castelnuovo", "region": "TOS"}], MUNICIPALITIES, {})
        self.assertEqual(matched[0]["istat"], "050100")

    def test_override_that_matches_nothing_is_an_error(self) -> None:
        with self.assertRaisesRegex(etl.DissestoError, "override"):
            etl.match_istat([{"name": "Aragona", "region": "SIC"}], MUNICIPALITIES, {"Inesistente": "Aragona"})


class SiopeLinkTests(unittest.TestCase):
    GEO = [
        {"istat": "062037", "taxCode": "90000360629", "name": "Guardia Sanframondi", "regionCode": "15"},
        {"istat": "001001", "taxCode": "83501790014", "name": "Agliè", "regionCode": "01"},
        {"istat": "013249", "taxCode": None, "name": "Gravedona ed Uniti", "regionCode": "03"},
        {"istat": "001100", "taxCode": "1", "name": "Castelnuovo", "regionCode": "01"},
        {"istat": "050100", "taxCode": "2", "name": "Castelnuovo", "regionCode": "09"},
    ]

    def test_tax_code_first_then_name_within_the_region(self) -> None:
        siope = {
            "83501790014": {"name": "COMUNE DI AGLIE'", "region": "Piemonte"},
            # Same Comune, another fiscal code (partita IVA) in the SIOPE registry.
            "00076020627": {"name": "COMUNE DI GUARDIA SANFRAMONDI", "region": "Campania"},
            "03322340138": {"name": "COMUNE DI GRAVEDONA ED UNITI", "region": "Lombardia"},
            # Suppressed by a merger: no current Comune with this name.
            "00207050253": {"name": "COMUNE DI ALANO DI PIAVE", "region": None},
            # No region in the SIOPE registry: a name unique in Italy is enough.
            "00182090241": {"name": "COMUNE DI GUARDIA SANFRAMONDI", "region": None},
            # Homonym without region: never guessed.
            "99": {"name": "COMUNE DI CASTELNUOVO", "region": None},
        }
        links, unmatched = etl.link_siope(siope, self.GEO)
        self.assertEqual(links["83501790014"], ("001001", "codice fiscale"))
        self.assertEqual(links["00076020627"], ("062037", "nome e Regione"))
        self.assertEqual(links["03322340138"], ("013249", "nome e Regione"))
        # Guardia Sanframondi is already linked once: the second entity is not merged into it.
        self.assertEqual(sorted(unmatched), ["00182090241", "00207050253", "99"])

    def test_without_region_a_unique_name_links(self) -> None:
        links, unmatched = etl.link_siope({"00182090241": {"name": "COMUNE DI AGLIE'", "region": None}}, self.GEO[1:])
        self.assertEqual(links["00182090241"], ("001001", "nome"))
        self.assertEqual(unmatched, [])

    def test_a_comune_already_linked_by_tax_code_is_not_linked_twice(self) -> None:
        siope = {"83501790014": {"name": "COMUNE DI AGLIE'", "region": "Piemonte"},
                 "11111111111": {"name": "COMUNE DI AGLIE'", "region": "Piemonte"}}
        links, unmatched = etl.link_siope(siope, self.GEO)
        self.assertEqual(list(links), ["83501790014"])
        self.assertEqual(unmatched, ["11111111111"])


def titles(**values: int | None) -> dict[str, int | None]:
    return {str(key).lstrip("t"): value for key, value in values.items()}


class SignalTests(unittest.TestCase):
    def test_missing_year_is_null_and_observed_zero_is_zero(self) -> None:
        signal = etl.municipality_signals(
            population=1000,
            receipts={2024: None, 2025: titles(t1=600_00, t2=300_00, t3=100_00, t7=0), 2026: titles(t1=1, t7=500_00)},
            payments={2025: titles(t2=50_000_00, t4=100_00)},
            delays={2025: 12.5},
        )
        self.assertIsNone(signal["advances2024Cents"])
        self.assertEqual(signal["advances2025Cents"], 0)
        self.assertEqual(signal["advances2026Cents"], 500_00)
        self.assertEqual(signal["advanceShare2025"], 0.0)
        self.assertEqual(signal["yearsObserved"], 2)
        self.assertEqual(signal["yearsWithAdvances"], 1)
        self.assertEqual(signal["repaymentShare2025"], 0.1)
        self.assertEqual(signal["capitalPerCapita2025"], 50.0)
        self.assertIsNone(signal["delay2024"])
        self.assertEqual(signal["delay2025"], 12.5)

    def test_without_current_revenue_the_ratios_are_missing(self) -> None:
        signal = etl.municipality_signals(
            population=1000, receipts={2025: titles(t1=0, t2=0, t3=0, t7=10_00)}, payments={2025: titles(t4=5_00)}, delays={})
        self.assertIsNone(signal["advanceShare2025"])
        self.assertIsNone(signal["repaymentShare2025"])
        self.assertEqual(signal["advancesPerCapita2025"], 0.01)

    def test_advances_are_gross_flows_not_netted_with_repayments(self) -> None:
        # The same advance taken and returned twice in a year counts twice: SIOPE gives gross monthly flows.
        signal = etl.municipality_signals(
            population=100, receipts={2025: titles(t1=1000_00, t7=2 * 300_00)}, payments={2025: titles(t5=2 * 300_00)}, delays={})
        self.assertEqual(signal["advances2025Cents"], 600_00)
        self.assertEqual(signal["advanceShare2025"], 0.6)


class AggregateTests(unittest.TestCase):
    def setUp(self) -> None:
        def row(istat: str, area: str, ant: int | None, share: float | None, years: int = 1) -> dict:
            return {"istat": istat, "regionCode": "19" if area == "Sud e Isole" else "01", "area": area,
                    "populationBand": 1, "population": 1000, "advances2024Cents": ant, "advances2025Cents": ant,
                    "advances2026Cents": ant, "currentRevenue2025Cents": 1000, "advanceShare2025": share,
                    "advancesPerCapita2025": None if ant is None else ant / 100 / 1000, "yearsObserved": 3,
                    "yearsWithAdvances": years if ant else 0, "repaymentShare2025": 0.05, "capitalPerCapita2025": 10.0,
                    "delay2024": None, "delay2025": 5.0}
        self.rows = [row("a", "Sud e Isole", 100, 0.1, 3), row("b", "Sud e Isole", 100, 0.6, 1), row("c", "Nord", 0, 0.0),
                     row("d", "Nord", 0, 0.0), row("e", "Nord", None, None)]
        self.procedures = {"a", "c", "z"}  # z has no SIOPE data

    def test_validation_counts_hits_misses_and_false_positives(self) -> None:
        table = {item["id"]: item for item in etl.validation(self.rows, self.procedures)}
        use = table["anticipazioni-2025"]
        self.assertEqual((use["withSignal"], use["withSignalInProcedure"]), (2, 1))
        self.assertEqual((use["withoutSignal"], use["withoutSignalInProcedure"]), (2, 1))
        self.assertEqual(use["falsePositives"], 1)
        # Recall is over procedure Comuni with SIOPE data (a, c), not over the official list.
        self.assertEqual((use["intercepted"], use["procedureWithData"]), (1, 2))
        self.assertEqual(table["anticipazioni-tre-anni"]["withSignal"], 1)
        self.assertEqual(table["anticipazioni-meta-entrate"]["withSignal"], 1)

    def test_distribution_groups_never_carry_names(self) -> None:
        groups = etl.group_distribution(self.rows, self.procedures, key="area")
        self.assertEqual({g["key"] for g in groups}, {"Nord", "Sud e Isole"})
        text = json.dumps(groups)
        self.assertNotIn("name", text)
        south = next(g for g in groups if g["key"] == "Sud e Isole")
        self.assertEqual(south["withAdvances2025"], 2)
        self.assertEqual(south["inProcedure"], 1)
        north = next(g for g in groups if g["key"] == "Nord")
        self.assertEqual(north["municipalities"], 3)
        self.assertEqual(north["withData2025"], 2)

    def test_median(self) -> None:
        self.assertEqual(etl.median([3, 1, 2]), 2)
        self.assertEqual(etl.median([4, 1, 2, 3]), 2.5)
        self.assertIsNone(etl.median([]))


class SpecTests(unittest.TestCase):
    def test_every_locked_input_has_a_digest_and_remote_inputs_an_https_url(self) -> None:
        for key, entry in SPEC["artefacts"].items():
            self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$", key)
            if entry["path"].startswith(".cache/"):
                self.assertTrue(entry["url"].startswith("https://"), key)

    def test_overrides_are_motivated(self) -> None:
        for item in SPEC["overrides"]["nameFixes"]:
            self.assertTrue(item["reason"].strip())
        for item in SPEC["overrides"]["additions"]:
            self.assertTrue(item["reason"].strip())
            self.assertIn(item["procedure"], {"D", "R"})
        for item in SPEC["overrides"]["gaps"]:
            self.assertGreater(item["missing"], 0)
            self.assertTrue(item["reason"].strip())


if __name__ == "__main__":
    unittest.main()
