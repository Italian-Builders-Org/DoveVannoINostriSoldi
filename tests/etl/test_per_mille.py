"""8 and 2 per mille: readers of the MEF exports and the checks that stop a wrong number.

Behaviour first: every year's beneficiaries must add up to the published TOTALE
(choices exactly, euro within the rounding the MEF declares), the State's
sub-quotas must add up to the State, provisional years carry no amounts, and a
changed header or a missing row stops the build instead of shifting columns.
"""

from __future__ import annotations

import json
import unittest
from pathlib import Path

import per_mille as pm

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/per-mille.source.json"

# Two closed years (one with the expressed/non-expressed split) and one provisional, as in the MEF export.
CONTRIBUENTI = """﻿Analisi statistiche - Otto per mille - Serie storiche ;
Ripartizione del gettito derivante dall'otto per mille dell'IRPEF;
Riepilogo delle scelte espresse e non espresse dai contribuenti;
;Anno di imposta erogato;;;;;;
;Redditi 2019 ripartiti nel 2023;;Redditi 2020 ripartiti nel 2024;;Redditi 2023 ripartiti nel 2027**;;
;Frequenza;%;Frequenza;%;Frequenza;%;
Totale contribuenti;1.000;;2.000;;3.000;;
Scelte espresse valide;400;40,00;800;40,00;1.300;43,33;
Scelte non espresse;590;59,00;1.190;59,50;1.690;56,33;
Anomalie;10;1,00;10;0,50;10;0,33;

** I dati delle scelte sono provvisori.
"""

HEAD = ";Scelte espresse valide;% scelte sul numero contribuenti;% sul totale scelte espresse"
BENEFICIARI = (
    "﻿Analisi statistiche - Otto per mille - Serie storiche ;\n"
    "Ripartizione del gettito derivante dall'otto per mille dell'IRPEF;\n"
    "Ripartizione delle scelte espresse dai contribuenti ed importi erogati;\n"
    "Beneficiari;Anno di imposta erogato;;;;;;;;;;;;;;;\n"
    ";Redditi 2019 ripartiti nel 2023;;;;;Redditi 2020 ripartiti nel 2024;;;;;;;Redditi 2023 ripartiti nel 2027**;;;\n"
    f"{HEAD};importo totale;% importo totale{HEAD};Importo;;;{HEAD};\n"
    ";;;;;;;;;Spettante per le scelte espresse;Derivante delle scelte non espresse;Totale****;% importo totale;;;;\n"
    "Stato*;100;10,00;25,00;1.000;20,00;200;10,00;25,00;800;1.200;2.000;20,00;300;10,00;23,08;\n"
    "Stato - Calamità;60;6,00;15,00;;;120;6,00;15,00;;;;;200;6,67;15,38;\n"
    "Stato - Beni culturali;40;4,00;10,00;;;80;4,00;10,00;;;;;100;3,33;7,69;\n"
    "Chiesa Cattolica (CEI) anticipo;280;28,00;70,00;3.500;70,00;560;28,00;70,00;2.800;4.200;7.000;70,00;910;30,33;70,00;\n"
    "Chiesa Cattolica (CEI) conguaglio;;;;-1;;;;;;;100;;;;;\n"
    "Unione Comunità Ebraiche Italiane;20;2,00;5,00;501;10,02;40;2,00;5,00;400;0;400;4,00;90;3,00;6,92;\n"
    "TOTALE;400;40;100;5.000;100;800;40;100;4.000;5.400;9.500;100;1.300;43;100;\n"
    "\n\nImporti espressi in euro\n"
    "* Per lo Stato, gli importi riportati in tabella sono quelli potenzialmente attribuibili.\n"
    "** I dati delle scelte sono provvisori e gli importi corrispondenti saranno calcolati in base ai dati definitivi.\n"
)

DUE = """﻿Analisi statistiche - Due per mille
Ripartizione del gettito derivante dal due per mille dell'IRPEF
Dichiarazioni 2025 - redditi 2024


Partiti politici;Scelte valide;% scelte sul numero contribuenti;% sul totale scelte;Totale 2‰  spettante;
Partito A;300;0,30%;75,00%;3.001;
Partito B;100;0,10%;25,00%;1.000;
TOTALE;400;0,40%;100,00%;4.000;
Per memoria: Totale contribuenti (1);100.000;;;;

Il totale puo' non corrispondere con la somma dei singoli importi a causa di arrotondamenti.
Importi in euro
(1) Dato provvisorio riferito all'anno di imposta 2023
"""


class NumberTests(unittest.TestCase):
    def test_italian_numbers_signs_percent_and_blanks(self) -> None:
        self.assertEqual(pm.number("1.603.683.324"), 1603683324)
        self.assertEqual(pm.number("-36.469.565"), -36469565)
        self.assertEqual(pm.number("2,99%"), 2.99)
        self.assertEqual(pm.number("0"), 0)
        self.assertIsNone(pm.number(""))
        self.assertIsNone(pm.number("  "))

    def test_unknown_tokens_are_refused_not_read_as_zero(self) -> None:
        for token in ["n.d.", "1e6", "12,3,4", "--"]:
            with self.subTest(token=token), self.assertRaises(pm.PerMilleError):
                pm.number(token)


class OttoTests(unittest.TestCase):
    def test_contributors_by_year_and_provisional_flag(self) -> None:
        years = pm.read_otto_contributors(CONTRIBUENTI)
        self.assertEqual([(y["taxYear"], y["payoutYear"], y["provisional"]) for y in years], [(2019, 2023, False), (2020, 2024, False), (2023, 2027, True)])
        self.assertEqual(years[1], {"taxYear": 2020, "payoutYear": 2024, "provisional": False, "contributors": 2000, "validChoices": 800, "notExpressed": 1190, "anomalies": 10})

    def test_contributors_must_add_up(self) -> None:
        broken = CONTRIBUENTI.replace("Anomalie;10;1,00;10", "Anomalie;10;1,00;11")
        with self.assertRaisesRegex(pm.PerMilleError, "2020"):
            pm.read_otto_contributors(broken)

    def test_beneficiaries_keep_split_amounts_and_null_for_provisional_years(self) -> None:
        years = pm.read_otto_beneficiaries(BENEFICIARI)
        closed, split, provisional = years
        self.assertEqual(closed["total"], {"choices": 400, "amount": 5000})
        state = closed["rows"][0]
        self.assertEqual((state["id"], state["name"], state["group"], state["choices"], state["amount"]), ("stato", "Stato", "stato", 100, 1000))
        self.assertIsNone(state["expressedAmount"])
        cei = next(r for r in split["rows"] if r["id"] == "cei-anticipo")
        self.assertEqual((cei["expressedAmount"], cei["nonExpressedAmount"], cei["amount"]), (2800, 4200, 7000))
        adjustment = next(r for r in split["rows"] if r["id"] == "cei-conguaglio")
        self.assertEqual((adjustment["choices"], adjustment["amount"], adjustment["group"]), (None, 100, "cei"))
        self.assertTrue(provisional["provisional"])
        self.assertIsNone(provisional["total"]["amount"])
        self.assertTrue(all(r["amount"] is None for r in provisional["rows"]))
        quota = next(r for r in provisional["rows"] if r["id"] == "stato-calamita")
        self.assertEqual((quota["group"], quota["choices"]), ("stato-quota", 200))

    def test_notes_are_kept_verbatim(self) -> None:
        notes = pm.read_otto_notes(BENEFICIARI)
        self.assertIn("* Per lo Stato, gli importi riportati in tabella sono quelli potenzialmente attribuibili.", notes)
        self.assertEqual(len(notes), 2)

    def test_reconcile_against_totals_and_contributors(self) -> None:
        contributors = pm.read_otto_contributors(CONTRIBUENTI)
        years = pm.read_otto_beneficiaries(BENEFICIARI)
        pm.check_otto(contributors, years)  # 1 euro of rounding in 2023 is accepted

    def test_choices_must_match_exactly(self) -> None:
        contributors = pm.read_otto_contributors(CONTRIBUENTI)
        years = pm.read_otto_beneficiaries(BENEFICIARI.replace("Unione Comunità Ebraiche Italiane;20;", "Unione Comunità Ebraiche Italiane;21;"))
        with self.assertRaisesRegex(pm.PerMilleError, "scelte"):
            pm.check_otto(contributors, years)

    def test_amounts_beyond_rounding_are_refused(self) -> None:
        contributors = pm.read_otto_contributors(CONTRIBUENTI)
        years = pm.read_otto_beneficiaries(BENEFICIARI.replace(";501;10,02;", ";520;10,40;"))
        with self.assertRaisesRegex(pm.PerMilleError, "importi"):
            pm.check_otto(contributors, years)

    def test_split_amounts_must_add_up_per_row(self) -> None:
        contributors = pm.read_otto_contributors(CONTRIBUENTI)
        years = pm.read_otto_beneficiaries(BENEFICIARI.replace("800;1.200;2.000", "800;1.100;2.000"))
        with self.assertRaisesRegex(pm.PerMilleError, "espresse"):
            pm.check_otto(contributors, years)

    def test_state_quotas_must_add_up_to_the_state(self) -> None:
        contributors = pm.read_otto_contributors(CONTRIBUENTI)
        years = pm.read_otto_beneficiaries(BENEFICIARI.replace("Stato - Beni culturali;40;", "Stato - Beni culturali;41;"))
        with self.assertRaisesRegex(pm.PerMilleError, "Stato"):
            pm.check_otto(contributors, years)

    def test_valid_choices_must_match_the_contributors_table(self) -> None:
        contributors = pm.read_otto_contributors(CONTRIBUENTI.replace("Scelte espresse valide;400;40,00;800", "Scelte espresse valide;400;40,00;801").replace("Scelte non espresse;590;59,00;1.190", "Scelte non espresse;590;59,00;1.189"))
        with self.assertRaisesRegex(pm.PerMilleError, "contribuenti"):
            pm.check_otto(contributors, pm.read_otto_beneficiaries(BENEFICIARI))

    def test_a_declared_gap_between_the_two_tables_passes_only_with_its_exact_values(self) -> None:
        contributors = pm.read_otto_contributors(CONTRIBUENTI.replace("Scelte espresse valide;400;40,00;800", "Scelte espresse valide;400;40,00;791").replace("Scelte non espresse;590;59,00;1.190", "Scelte non espresse;590;59,00;1.199"))
        years = pm.read_otto_beneficiaries(BENEFICIARI)
        pm.check_otto(contributors, years, [{"taxYear": 2020, "beneficiariesChoices": 800, "contributorsValidChoices": 791}])
        with self.assertRaisesRegex(pm.PerMilleError, "differenza dichiarata"):
            pm.check_otto(contributors, years, [{"taxYear": 2020, "beneficiariesChoices": 800, "contributorsValidChoices": 790}])
        with self.assertRaisesRegex(pm.PerMilleError, "differenza dichiarata"):
            pm.check_otto(pm.read_otto_contributors(CONTRIBUENTI), years, [{"taxYear": 2020, "beneficiariesChoices": 800, "contributorsValidChoices": 791}])

    def test_a_changed_header_stops_the_reader(self) -> None:
        with self.assertRaisesRegex(pm.PerMilleError, "intestazione"):
            pm.read_otto_beneficiaries(BENEFICIARI.replace("% sul totale scelte espresse", "% scelte", 1))

    def test_provisional_year_with_an_amount_is_refused(self) -> None:
        with self.assertRaisesRegex(pm.PerMilleError, "provvisor"):
            pm.read_otto_beneficiaries(BENEFICIARI.replace(";Redditi 2023 ripartiti nel 2027**", ";Redditi 2023 ripartiti nel 2027"))


class DueTests(unittest.TestCase):
    def test_parties_total_and_contributors(self) -> None:
        year = pm.read_due(DUE, 2025)
        self.assertEqual((year["declarationYear"], year["incomeYear"], year["contributors"]), (2025, 2024, 100000))
        self.assertEqual(year["total"], {"choices": 400, "amount": 4000})
        self.assertEqual(year["parties"][0], {"name": "Partito A", "choices": 300, "amount": 3001})
        self.assertEqual(year["amountLabel"], "spettante")
        self.assertEqual(year["contributorsNote"], "Dato provvisorio riferito all'anno di imposta 2023")
        pm.check_due(year)

    def test_due_choices_exact_and_amounts_within_rounding(self) -> None:
        with self.assertRaisesRegex(pm.PerMilleError, "scelte"):
            pm.check_due(pm.read_due(DUE.replace("Partito B;100;", "Partito B;101;"), 2025))
        with self.assertRaisesRegex(pm.PerMilleError, "importi"):
            pm.check_due(pm.read_due(DUE.replace("3.001", "3.050"), 2025))

    def test_published_shares_must_match(self) -> None:
        with self.assertRaisesRegex(pm.PerMilleError, "quota"):
            pm.check_due(pm.read_due(DUE.replace("75,00%", "70,00%"), 2025))

    def test_year_label_must_match_the_requested_year(self) -> None:
        with self.assertRaisesRegex(pm.PerMilleError, "2024"):
            pm.read_due(DUE, 2024)

    def test_first_year_keeps_the_cap_and_the_later_payment(self) -> None:
        first = DUE.replace("Dichiarazioni 2025 - redditi 2024", "Dichiarazioni 2015 - redditi 2014").replace(
            "Totale 2‰  spettante;", "2‰ teorico;Totale 2‰  erogato nel 2015;Somme erogate nel 2016 in base all'art. 11 D.L. 28 dicembre 2013 n. 149;"
        ).replace("Partito A;300;0,30%;75,00%;3.001;", "Partito A;300;0,30%;75,00%;3.001;2.400;601;").replace(
            "Partito B;100;0,10%;25,00%;1.000;", "Partito B;100;0,10%;25,00%;1.000;800;200;"
        ).replace("TOTALE;400;0,40%;100,00%;4.000;", "TOTALE;400;0,40%;100,00%;4.000;3.200;800;").replace(" (1);100.000;;;;", ";100.000;;;;;;")
        year = pm.read_due(first, 2015)
        self.assertEqual(year["amountLabel"], "teorico")
        self.assertEqual(year["paid"], {"sameYear": 3200, "followingYear": 800})
        self.assertEqual(year["parties"][0], {"name": "Partito A", "choices": 300, "amount": 3001, "paidSameYear": 2400, "paidFollowingYear": 601})
        pm.check_due(year)


class SpecTests(unittest.TestCase):
    def test_every_artefact_is_pinned_to_an_official_https_url(self) -> None:
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        for key, entry in spec["artefacts"].items():
            with self.subTest(key=key):
                self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$")
                self.assertTrue(entry["url"].startswith("https://www1.finanze.gov.it/finanze/"))
                self.assertGreater(entry["bytes"], 0)
        self.assertEqual(spec["license"]["id"], "CC-BY-3.0-IT")
        self.assertEqual({f"due{year}" for year in range(2015, 2026)} - set(spec["artefacts"]), set())


if __name__ == "__main__":
    unittest.main()
