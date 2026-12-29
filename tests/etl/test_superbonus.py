"""Superbonus study: parsing of the ENEA monthly reports and fail-closed reconciliations."""

from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))

import superbonus as etl  # noqa: E402

SPEC = json.loads((ROOT / "scripts/etl/specs/superbonus.source.json").read_text(encoding="utf-8"))

# Page 2 of the ENEA report at 31 October 2026, as pypdf extracts it (ligature glyphs included).
ABRUZZO = """SuperEcobonus 31 oƩobre 2026
Abruzzo
% ediﬁci % Invest.
N. di ediﬁci 15.860
Totale invesƟmenƟ(*) 4.826.894.892,04 €
Totale invesƟmenƟ ammessi a detrazione 4.766.460.274,45 €
Totale invesƟmenƟ per lavori conclusi ammessi a detrazione 4.693.114.282,49 € 98,5%
Detrazioni maturate per i lavori conclusi 5.006.105.412,93 € Onere a carico dello Stato
di cui
Condomini
N. di ediﬁci condominiali 6.262 39,5%
Totale invesƟmenƟ(*) 3.743.299.742,40 €
3.700.187.550,85 € 77,6%
Tot. Lavori Condominiali realizzaƟ ammessi a detrazione 3.642.163.536,31 € 98,4%
Ediﬁci unifamiliari
N. di ediﬁci unifamiliari 7.303 46,0%
Totale invesƟmenƟ(*) 859.984.589,37 €
Tot. Inv. in ediﬁci unifamiliari ammessi a detrazione 845.461.250,50 € 17,7%
Tot. Lavori in ediﬁci unifam. realizzaƟ ammessi a detrazione 833.268.870,75 € 98,6%
U.I. funzionalmente indipendenƟ
N. di unità immobiliari funzionalmente indipendenƟ 2.295 14,5%
Totale invesƟmenƟ(*) 223.610.560,27 €
Tot. Inv. in unità immob. indipend. ammessi a detrazione 220.811.473,10 € 4,6%
Tot. Lavori in unità immob. indipend. realizzaƟ 217.681.875,43 € 98,6%
A/9 aperƟ al pubblico
N. ediﬁci A/9 aperƟ al pubblico 0 0,0%
Totale invesƟmenƟ(*) 0,00 €
Tot. Inv. ammessi a detrazione 0,00 € 0,0%
Tot. Lavori realizzaƟ ammessi a detrazione 0,00 € 0,0%
InvesƟmento medio(*)
Condomini 597.780,22 €
"""


class ParsingTests(unittest.TestCase):
    def test_ligatures_become_plain_letters(self) -> None:
        self.assertEqual(etl.normalize("InvesƟmenƟ ediﬁci oƩobre aƫvità eﬀeƩo"), "Investimenti edifici ottobre attività effetto")

    def test_italian_amounts_in_cents(self) -> None:
        self.assertEqual(etl.cents("4.826.894.892,04"), 482689489204)
        self.assertEqual(etl.cents("0,00"), 0)
        with self.assertRaises(etl.SuperbonusError):
            etl.cents("4.826,0")

    def test_region_page(self) -> None:
        area = etl.parse_page(ABRUZZO)
        self.assertEqual(area["name"], "Abruzzo")
        self.assertEqual(area["date"], "2026-10-31")
        self.assertEqual(area["buildings"], 15860)
        self.assertEqual(area["investmentCents"], 482689489204)
        self.assertEqual(area["admittedCents"], 476646027445)
        self.assertEqual(area["concludedCents"], 469311428249)
        self.assertEqual(area["deductionsCents"], 500610541293)
        self.assertEqual(
            area["types"]["condomini"],
            {"buildings": 6262, "investmentCents": 374329974240, "admittedCents": 370018755085, "concludedCents": 364216353631},
        )
        self.assertEqual(area["types"]["a9"], {"buildings": 0, "investmentCents": 0, "admittedCents": 0, "concludedCents": 0})
        # The building count of A/9 must not be read from the "9" of its label.
        self.assertEqual(area["types"]["indipendenti"]["buildings"], 2295)

    def test_a_missing_line_stops_the_parse(self) -> None:
        broken = ABRUZZO.replace("Detrazioni maturate per i lavori conclusi 5.006.105.412,93 €", "Detrazioni maturate per i lavori conclusi")
        with self.assertRaises(etl.SuperbonusError):
            etl.parse_page(broken)

    def test_types_must_add_up_to_the_area(self) -> None:
        area = etl.parse_page(ABRUZZO)
        etl.check_area(area)
        tampered = copy.deepcopy(area)
        tampered["types"]["unifamiliari"]["buildings"] += 1
        with self.assertRaises(etl.SuperbonusError):
            etl.check_area(tampered)


class ReconciliationTests(unittest.TestCase):
    def report(self):
        area = etl.parse_page(ABRUZZO)
        other = copy.deepcopy(area)
        other["name"] = "Basilicata"
        national = copy.deepcopy(area)
        national["name"] = "Dato Nazionale"
        for key in ("buildings", "investmentCents", "admittedCents", "concludedCents", "deductionsCents"):
            national[key] = area[key] * 2
        for kind in national["types"]:
            for key in national["types"][kind]:
                national["types"][kind][key] = area["types"][kind][key] * 2
        return national, [area, other]

    def test_regions_add_up_to_the_national_figure(self) -> None:
        national, regions = self.report()
        etl.reconcile(national, regions, ["Abruzzo", "Basilicata"])

    def test_a_region_off_by_one_building_is_refused(self) -> None:
        national, regions = self.report()
        regions[1]["buildings"] += 1
        with self.assertRaises(etl.SuperbonusError):
            etl.reconcile(national, regions, ["Abruzzo", "Basilicata"])

    def test_a_missing_or_renamed_region_is_refused(self) -> None:
        national, regions = self.report()
        with self.assertRaises(etl.SuperbonusError):
            etl.reconcile(national, regions, ["Abruzzo", "Calabria"])


class SeriesTests(unittest.TestCase):
    def test_series_point_keeps_national_totals_and_regional_deductions(self) -> None:
        area = etl.parse_page(ABRUZZO)
        point = etl.series_point({"date": "2026-10-31", "national": area, "regions": [area]})
        self.assertEqual(point["date"], "2026-10-31")
        self.assertEqual(point["national"]["deductionsCents"], 500610541293)
        self.assertEqual(point["regions"], {"Abruzzo": {"deductionsCents": 500610541293, "buildings": 15860}})


class PopulationTests(unittest.TestCase):
    def test_trentino_is_the_sum_of_the_two_provinces(self) -> None:
        population = etl.population_by_region(SPEC)
        self.assertEqual(set(population), set(SPEC["regions"]))
        self.assertEqual(sum(population.values()), SPEC["population"]["total"])
        self.assertEqual(population["Trentino-Alto Adige"], 545169 + 537533)


class LockTests(unittest.TestCase):
    def test_a_file_that_differs_from_the_lock_is_refused(self) -> None:
        spec = copy.deepcopy(SPEC)
        spec["artefacts"]["2026-10-31"]["path"] = "scripts/etl/specs/superbonus.source.json"
        with self.assertRaises(etl.SuperbonusError):
            etl.read_locked(spec, "2026-10-31")


if __name__ == "__main__":
    unittest.main()


# Page 25 of the Agenzia delle Entrate statement of 2 March 2023, as pypdf extracts it
# (words broken by stray spaces, as in the real file).
IRREGULAR_2023 = """Camera dei Deputati
VI Commissione Finanze
Decreto-legge 16 febbraio 2023, n. 11
Nella tabella seguente sono riportati i crediti irr egolari individuati a seguito delle indagini condot te
Crediti irregolari individuati
1.  Oggetto di sequestri preventivi riferiti
prevalentemente a crediti generati
ante d.l. 157/2021
3,7
2.  Sospesi e scartati dall’Agenzia sulla
piattaforma “cessione crediti” –
procedura art. 122 bis D.L. 34/2020
2,1
3.  Indagini in corso (stima): crediti
individuati come fittizi e oggetto di
valutazione da parte
dell’amministrazione
3,2
TOTALE 9,0
Di seguito viene fornito il dettaglio della distrib uzione percentuale delle irregolarità tra le varie
tipologie di bonus :
Tipologia bonus  % statistica crediti irregolari
Bonus  facciate 58%
Ecobonus  ordinario 23%
Sismabonus  ordinario 8%
Superbonus 5%
Bonus  locazioni 5%
Ristrutturazione 1%
* * *
Grazie per l’attenzione."""

# Page 8 of the statement of 29 October 2025 to the Anagrafe tributaria committee.
BLOCKED_2025 = """Commissione parlamentare di vigilanza sull’Anagrafe tributaria
Ad esempio, in tema d i controlli preventivi sui bonus edilizi, nel  periodo 2021-2025, sono state vagliate,
nello svolgimento delle attività di analisi del rischio, circa  9 milioni di comunicazioni, con conseguente
inibizione dell’utilizzo indebito di crediti inesistenti per  oltre 7,8 miliardi di euro, che rappresentano"""

BILLION_CENTS = 100_000_000_000


class FraudTests(unittest.TestCase):
    def test_irregular_credits_and_shares_by_bonus(self) -> None:
        parsed = etl.parse_irregular(IRREGULAR_2023)
        self.assertEqual(parsed["totalCents"], 9 * BILLION_CENTS)
        self.assertEqual(parsed["seizedCents"], 37 * BILLION_CENTS // 10)
        self.assertEqual(parsed["suspendedCents"], 21 * BILLION_CENTS // 10)
        self.assertEqual(parsed["investigatingCents"], 32 * BILLION_CENTS // 10)
        shares = {row["kind"]: row["pct"] for row in parsed["shares"]}
        self.assertEqual(shares, {"facciate": 58, "ecobonus": 23, "sismabonus": 8, "superbonus": 5, "locazioni": 5, "ristrutturazione": 1})
        self.assertEqual([row["kind"] for row in parsed["shares"]][0], "facciate")

    def test_components_must_add_up_to_the_total(self) -> None:
        with self.assertRaisesRegex(etl.SuperbonusError, "totale"):
            etl.parse_irregular(IRREGULAR_2023.replace("TOTALE 9,0", "TOTALE 9,1"))

    def test_shares_must_add_up_to_one_hundred(self) -> None:
        with self.assertRaisesRegex(etl.SuperbonusError, "100"):
            etl.parse_irregular(IRREGULAR_2023.replace("Superbonus 5%", "Superbonus 6%"))

    def test_an_unknown_or_missing_bonus_row_is_refused(self) -> None:
        with self.assertRaises(etl.SuperbonusError):
            etl.parse_irregular(IRREGULAR_2023.replace("Superbonus 5%\n", ""))
        with self.assertRaises(etl.SuperbonusError):
            etl.parse_irregular(IRREGULAR_2023.replace("Ristrutturazione 1%", "Bonus mobili 1%"))

    def test_a_statement_about_another_decree_is_refused(self) -> None:
        with self.assertRaises(etl.SuperbonusError):
            etl.parse_irregular(IRREGULAR_2023.replace("16 febbraio 2023, n. 11", "29 marzo 2024, n. 39"))

    def test_blocked_credits_from_preventive_checks(self) -> None:
        parsed = etl.parse_blocked(BLOCKED_2025)
        self.assertEqual(parsed, {"fromYear": 2021, "toYear": 2025, "communicationsMillions": 9, "atLeastCents": 78 * BILLION_CENTS // 10})

    def test_blocked_figure_must_be_present(self) -> None:
        with self.assertRaises(etl.SuperbonusError):
            etl.parse_blocked(BLOCKED_2025.replace("oltre 7,8 miliardi", "oltre molti miliardi"))

    def test_fraud_documents_are_locked_in_the_spec(self) -> None:
        for key in ("irregular", "blocked"):
            entry = SPEC["frauds"][key]
            self.assertTrue(entry["url"].startswith("https://www.agenziaentrate.gov.it/"))
            self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$")
            self.assertRegex(entry["date"], r"^\d{4}-\d{2}-\d{2}$")
