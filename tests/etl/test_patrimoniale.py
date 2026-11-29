"""Wealth tax study: distribution, Pareto tail and scenarios.

The behaviour comes before the code: every number shown on the page must be
read from a pinned official source or follow from declared hypotheses, and a
source that changes or stops matching must stop the build.
"""

from __future__ import annotations

import json
import math
import unittest
from pathlib import Path

import patrimoniale as pt

ROOT = Path(__file__).resolve().parents[2]
SPEC = ROOT / "scripts/etl/specs/patrimoniale.source.json"


def row(instr: str, group: str, unit: str, value: float, period: str = "2026-Q2", entry: str = "N", mult: str = "6") -> dict[str, str]:
    return {
        "KEY": f"DWA.Q.IT.S14.{entry}.LE.{instr}.{group}.{unit}.S.N",
        "REF_AREA": "IT",
        "ACCOUNT_ENTRY": entry,
        "INSTR_ASSET": instr,
        "DWA_GRP": group,
        "UNIT_MEASURE": unit,
        "TIME_PERIOD": period,
        "OBS_VALUE": str(value),
        "UNIT_MULT": mult,
    }


def toy_rows() -> list[dict[str, str]]:
    """Six bands that do not add up to the published total."""
    rows = [row("NWA", "_Z", "EUR", 11590488.88), row("NWA", "_Z", "EUR_R_NH", 462.57, mult="3")]
    rows += [row("NWA", "_Z", "EUR_MD", 181797.59, mult="0"), row("NWA", "_Z", "EUR_MN", 462571.28, mult="0")]
    for index, group in enumerate(["Q1", "Q2", "Q3", "Q4", "D9", "D10"], start=1):
        rows.append(row("NWA", group, "EUR", 100000.0 * index))
        rows.append(row("NWA", group, "EUR_R_NH", 40.0 * index, mult="3"))
        if group != "Q1":
            rows.append(row("NWA", group, "EUR_T", 30.0 * index, mult="3"))
    rows.append(row("NWA", "D10", "EUR_R_NH", 2802.65, period="2026-Q1", mult="3"))
    for group, value in (("T10", 60.63), ("T5", 50.29), ("B50", 7.22)):
        rows.append(row("NWA", group, "PT", value, entry="_Z", mult="0"))
    rows.append(row("NWA", "_Z", "GI", 72.24, entry="_Z", mult="0"))
    return rows


class DwaTests(unittest.TestCase):
    def test_value_reads_one_series_in_its_declared_unit(self) -> None:
        rows = toy_rows()
        self.assertEqual(pt.dwa_value(rows, "2026-Q2", "NWA", "_Z", "EUR", "N"), 11590488.88)
        self.assertEqual(pt.dwa_value(rows, "2026-Q2", "NWA", "D10", "EUR_R_NH", "N"), 240.0)

    def test_value_refuses_missing_or_duplicated_series(self) -> None:
        rows = toy_rows()
        with self.assertRaises(pt.PatrimonialeError):
            pt.dwa_value(rows, "2026-Q2", "NWA", "D11", "EUR", "N")
        with self.assertRaises(pt.PatrimonialeError):
            pt.dwa_value(rows + [rows[0]], "2026-Q2", "NWA", "_Z", "EUR", "N")

    def test_value_refuses_an_unexpected_unit_multiplier(self) -> None:
        rows = toy_rows()
        rows[0] = {**rows[0], "UNIT_MULT": "3"}
        with self.assertRaisesRegex(pt.PatrimonialeError, "UNIT_MULT"):
            pt.dwa_value(rows, "2026-Q2", "NWA", "_Z", "EUR", "N")

    def test_households_follow_from_total_and_mean(self) -> None:
        # 11.590.488,88 milioni / 462,57 migliaia per famiglia = 25,06 milioni di famiglie.
        self.assertAlmostEqual(pt.households(11590488.88, 462.57), 25.057, places=3)

    def test_distribution_deciles_must_add_up_to_the_total(self) -> None:
        rows = toy_rows()
        with self.assertRaisesRegex(pt.PatrimonialeError, "fasce"):
            pt.distribution(rows, "2026-Q2")


class ParetoTests(unittest.TestCase):
    def test_alpha_from_threshold_and_mean_of_the_top_decile(self) -> None:
        # Pareto: media sopra la soglia = soglia * a / (a - 1).
        alpha = pt.pareto_alpha(785.07, 2802.65)
        self.assertAlmostEqual(alpha, 1.3891, places=4)
        self.assertAlmostEqual(785.07 * alpha / (alpha - 1), 2802.65, places=6)

    def test_alpha_refuses_a_mean_not_above_the_threshold(self) -> None:
        with self.assertRaises(pt.PatrimonialeError):
            pt.pareto_alpha(800.0, 700.0)

    def test_tail_above_a_threshold(self) -> None:
        tail = pt.pareto_tail(threshold_k=785.07, alpha=1.3891, households_m=2.5057)
        at_start = tail(785.07)
        self.assertAlmostEqual(at_start["households"], 2505700, delta=1)
        # La base sopra la soglia di partenza è la ricchezza meno la soglia per ogni famiglia.
        self.assertAlmostEqual(at_start["wealthBn"] - at_start["baseBn"], 2505700 * 785.07 / 1e6, delta=0.5)
        one_million = tail(1000.0)
        self.assertLess(one_million["households"], at_start["households"])
        self.assertAlmostEqual(one_million["households"], 2505700 * (785.07 / 1000) ** 1.3891, delta=1)
        with self.assertRaises(pt.PatrimonialeError):
            tail(500.0)

    def test_top5_check_compares_the_model_with_the_published_share(self) -> None:
        check = pt.top5_check(alpha=1.3891, threshold_k=785.07, households_m=25.057, total_bn=11590.49, published_pct=50.29)
        self.assertAlmostEqual(check["modelPct"], 49.9, delta=0.3)
        self.assertLess(abs(check["gapPts"]), 1.0)


class ScenarioTests(unittest.TestCase):
    def test_every_cell_is_a_hypothesis_and_follows_from_its_parameters(self) -> None:
        tail = pt.pareto_tail(threshold_k=785.07, alpha=1.3891, households_m=2.5057)
        grid = pt.scenario_grid(tail, thresholds_k=[1000, 5000], rates_pct=[0.5, 2])
        self.assertEqual(len(grid), 4)
        for cell in grid:
            self.assertEqual(cell["kind"], "scenario")
            base = tail(cell["thresholdK"])["baseBn"]
            self.assertAlmostEqual(cell["revenueBn"], round(base * cell["ratePct"] / 100, 2), places=2)
        low = next(c for c in grid if c["thresholdK"] == 5000 and c["ratePct"] == 0.5)
        high = next(c for c in grid if c["thresholdK"] == 1000 and c["ratePct"] == 2)
        self.assertLess(low["revenueBn"], high["revenueBn"])

    def test_erosion_reduces_the_base_and_is_declared(self) -> None:
        tail = pt.pareto_tail(threshold_k=785.07, alpha=1.3891, households_m=2.5057)
        grid = pt.scenario_grid(tail, thresholds_k=[1000], rates_pct=[1], erosion_pct=[0, 30])
        full, eroded = sorted(grid, key=lambda c: c["erosionPct"])
        self.assertAlmostEqual(eroded["revenueBn"], round(full["baseBn"] * 0.7 * 0.01, 2), places=2)

    def test_progressive_schedule_taxes_each_slice_at_its_rate(self) -> None:
        tail = pt.pareto_tail(threshold_k=785.07, alpha=1.3891, households_m=2.5057)
        schedule = [{"fromK": 1000, "ratePct": 1.0}, {"fromK": 5000, "ratePct": 2.0}]
        result = pt.progressive_revenue(tail, schedule)
        expected = (tail(1000)["baseBn"] - tail(5000)["baseBn"]) * 0.01 + tail(5000)["baseBn"] * 0.02
        self.assertAlmostEqual(result["revenueBn"], round(expected, 2), places=2)


class SourceLockTests(unittest.TestCase):
    def test_every_artefact_has_url_hash_and_path(self) -> None:
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        for key, entry in spec["artefacts"].items():
            self.assertRegex(entry["sha256"], r"^[0-9a-f]{64}$", key)
            self.assertTrue(entry["url"].startswith("https://"), key)
            self.assertTrue(entry["path"].startswith(".cache/patrimoniale/") or entry["path"].startswith("src/data/generated/"), key)
            path = ROOT / entry["path"]
            # CI has no cache: the lock is still checked whenever the file is here.
            if path.exists():
                self.assertEqual(pt.sha256(path.read_bytes()), entry["sha256"], key)

    def test_scenarios_and_sources_are_declared(self) -> None:
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        self.assertTrue(spec["scenarios"]["note"].startswith("Ipotesi"))
        self.assertTrue(all(source["url"].startswith("https://") for source in spec["sources"]))
        self.assertTrue(all(math.isfinite(value) for value in spec["scenarios"]["ratesPct"]))


class SourceReaderTests(unittest.TestCase):
    def test_every_fact_quotes_its_value(self) -> None:
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        for fact in spec["facts"]:
            self.assertIn(pt.compact(fact["valueText"]), pt.compact(fact["phrase"]), fact["id"])
            self.assertIn(fact["artefact"], spec["artefacts"], fact["id"])

    def test_regions_must_add_up_to_the_national_total(self) -> None:
        table = [{"body": [
            {"stile": "", "celle": ["Lazio", "600", "0.9"]},
            {"stile": "", "celle": ["Puglia", "200", "0.9"]},
            {"stile": "subtotale", "celle": ["Sud Totale ", "800", "0.9"]},
            {"stile": "", "celle": ["Italia", "800", "0.9"]},
        ]}]
        self.assertEqual([r["region"] for r in pt.region_values(table)], ["Lazio", "Puglia"])
        table[0]["body"][-1]["celle"][1] = "900"
        with self.assertRaisesRegex(pt.PatrimonialeError, "regioni"):
            pt.region_values(table)

    @staticmethod
    def oecd_row(code: str, area: str, year: str, value: str) -> dict[str, str]:
        return {"REF_AREA": area, "SECTOR": "S13", "STANDARD_REVENUE": code, "UNIT_MEASURE": "PT_B1GQ", "TIME_PERIOD": year, "OBS_VALUE": value}

    def test_oecd_ranking_takes_the_latest_year_and_names_every_country(self) -> None:
        r = lambda area, year, value: self.oecd_row("T_4200", area, year, value)
        rows = [r("CHE", "2023", "1.3"), r("CHE", "2024", "1.34"), r("GRC", "2023", "0.58"), r("ITA", "2024", "0.01"), r("USA", "2024", "0"), r("ISL", "2024", "0.0004")]
        ranking = pt.oecd_ranking(rows, [], {"CHE": "Svizzera", "GRC": "Grecia", "ITA": "Italia"}, 2024)
        self.assertEqual([(x["code"], x["year"]) for x in ranking], [("CHE", 2024), ("GRC", 2023), ("ITA", 2024)])
        # Values are kept as published: rounding is for display only.
        self.assertEqual(ranking[0]["pct4200"], 1.34)
        with self.assertRaisesRegex(pt.PatrimonialeError, "nome"):
            pt.oecd_ranking(rows, [], {"CHE": "Svizzera"}, 2024)

    def test_individuals_share_uses_the_same_year_and_keeps_zero_apart_from_missing(self) -> None:
        r42 = lambda area, year, value: self.oecd_row("T_4200", area, year, value)
        r421 = lambda area, year, value: self.oecd_row("T_4210", area, year, value)
        rows4200 = [r42("CHE", "2024", "1.344924"), r42("GRC", "2023", "0.580825"), r42("ITA", "2024", "0.010547"), r42("HUN", "2024", "0.122078")]
        # Greece has a 4210 value only for another year; Hungary's 2024 cell is empty; Italy's is a real zero.
        rows4210 = [r421("CHE", "2023", "1.13557"), r421("CHE", "2024", "1.140894"), r421("GRC", "2022", "0.5"), r421("ITA", "2024", "0"), r421("HUN", "2024", "")]
        names = {"CHE": "Svizzera", "GRC": "Grecia", "ITA": "Italia", "HUN": "Ungheria"}
        by_code = {x["code"]: x for x in pt.oecd_ranking(rows4200, rows4210, names, 2024)}
        self.assertEqual(by_code["CHE"]["pct4210"], 1.140894)
        self.assertIsNone(by_code["GRC"]["pct4210"], "non si prende il valore di un altro anno")
        self.assertIsNone(by_code["HUN"]["pct4210"], "una cella vuota è un dato non disponibile")
        self.assertEqual(by_code["ITA"]["pct4210"], 0.0)

    def test_individuals_cannot_exceed_the_total_for_a_country(self) -> None:
        rows4200 = [self.oecd_row("T_4200", "CHE", "2024", "1.0")]
        rows4210 = [self.oecd_row("T_4210", "CHE", "2024", "1.2")]
        with self.assertRaisesRegex(pt.PatrimonialeError, "4210"):
            pt.oecd_ranking(rows4200, rows4210, {"CHE": "Svizzera"}, 2024)

    def test_italian_property_taxes_by_year(self) -> None:
        rows = [self.oecd_row("T_4000", "ITA", "2020", "2.426989"), self.oecd_row("T_4200", "ITA", "2020", "0.025569"),
                self.oecd_row("T_4000", "ITA", "2024", "2.252344"), self.oecd_row("T_4200", "ITA", "2024", "0.010547")]
        self.assertEqual(pt.italy_property(rows, [2020, 2024]), [
            {"year": 2020, "pct4000": 2.426989, "pct4200": 0.025569},
            {"year": 2024, "pct4000": 2.252344, "pct4200": 0.010547},
        ])
        with self.assertRaisesRegex(pt.PatrimonialeError, "2021"):
            pt.italy_property(rows, [2021])

    def composition_rows(self, area: str, year: str, total: str, parts: dict[str, str]) -> list[dict[str, str]]:
        rows = [self.oecd_row("T_4000", area, year, total)]
        rows += [self.oecd_row(f"T_{code}", area, year, value) for code, value in parts.items()]
        return rows

    def test_composition_splits_4000_into_its_six_parts_for_one_year(self) -> None:
        full = {"4100": "1.05", "4200": "0.011", "4300": "0.047", "4400": "1.049", "4500": "0.025", "4600": "0.071"}
        empty = {code: "" for code in full}
        rows = (
            self.composition_rows("ITA", "2024", "2.253", full)
            # Greece publishes the 2024 total without its parts: the whole row falls back to 2023, never mixing years.
            + self.composition_rows("GRC", "2024", "2.56", empty)
            + self.composition_rows("GRC", "2023", "2.545", {**full, "4100": "1.342", "4600": "0.071"})
        )
        out = pt.oecd_composition(rows, {"ITA": "Italia", "GRC": "Grecia"}, 2024)
        self.assertEqual([(x["code"], x["year"]) for x in out], [("GRC", 2023), ("ITA", 2024)])
        italy = out[1]
        self.assertEqual(italy["pct4000"], 2.253)
        self.assertEqual(italy["parts"], {"4100": 1.05, "4200": 0.011, "4300": 0.047, "4400": 1.049, "4500": 0.025, "4600": 0.071})
        # A published zero is a part like any other.
        zero = self.composition_rows("EST", "2024", "0.146", {**{c: "0" for c in full}, "4100": "0.146"})
        self.assertEqual(pt.oecd_composition(zero, {"EST": "Estonia"}, 2024)[0]["parts"]["4300"], 0.0)

    def test_composition_refuses_parts_that_do_not_add_up_or_unnamed_or_incomplete_countries(self) -> None:
        parts = {"4100": "1", "4200": "0", "4300": "0", "4400": "0.5", "4500": "0", "4600": "0"}
        with self.assertRaisesRegex(pt.PatrimonialeError, "non sommano"):
            pt.oecd_composition(self.composition_rows("ITA", "2024", "2", parts), {"ITA": "Italia"}, 2024)
        with self.assertRaisesRegex(pt.PatrimonialeError, "nome"):
            pt.oecd_composition(self.composition_rows("ITA", "2024", "1.5", parts), {}, 2024)
        missing = self.composition_rows("ITA", "2024", "1.5", {**parts, "4600": ""})
        with self.assertRaisesRegex(pt.PatrimonialeError, "nessun anno completo"):
            pt.oecd_composition(missing, {"ITA": "Italia"}, 2024)

    def test_italian_detail_lists_named_taxes_inside_each_category(self) -> None:
        def row(code: str, specific: str, label: str, value: str) -> dict[str, str]:
            return {"REF_AREA": "ITA", "SECTOR": "S13", "STANDARD_REVENUE": code, "CTRY_SPECIFIC_REVENUE": specific,
                    "Country-specific revenue category": label, "UNIT_MEASURE": "EUR", "UNIT_MULT": "6", "TIME_PERIOD": "2024", "OBS_VALUE": value}
        rows = [
            row("T_4000", "_T", "Total", "24000"), row("T_4100", "_T", "Total", "23096"), row("T_4200", "_T", "Total", "232"),
            row("T_4300", "_T", "Total", "0"), row("T_4400", "_T", "Total", "672"), row("T_4500", "_T", "Total", "0"), row("T_4600", "_T", "Total", "0"),
            row("T_4100", "L_3996", "Municipal real estate tax", "23039"), row("T_4100", "L_3997", "Tax on indivisible services (TASI)", "57"),
            row("T_4100", "L_3990", "Old tax", "0"), row("T_4400", "L_9999", "Other", "672"),
        ]
        labels = {"L_3996": "IMU", "L_3997": "TASI", "L_9999": "Altre"}
        detail = pt.italy_detail(rows, 2024, labels)
        self.assertEqual(detail["totalMn"], 24000)
        by_code = {c["code"]: c for c in detail["categories"]}
        self.assertEqual([t["label"] for t in by_code["4100"]["taxes"]], ["IMU", "TASI"])
        # The OECD label travels with the Italian name: "Registration tax" is not the MEF "Registro".
        self.assertEqual(by_code["4100"]["taxes"][0]["oecdLabel"], "Municipal real estate tax")
        # A category without named taxes keeps its total and an empty list: the OECD does not publish its detail.
        self.assertEqual((by_code["4200"]["mn"], by_code["4200"]["taxes"]), (232, []))
        with self.assertRaisesRegex(pt.PatrimonialeError, "dettaglio"):
            pt.italy_detail(rows[:-1] + [row("T_4400", "L_9999", "Other", "600")], 2024, labels)
        with self.assertRaisesRegex(pt.PatrimonialeError, "senza etichetta"):
            pt.italy_detail(rows, 2024, {"L_3996": "IMU", "L_9999": "Altre"})
        with self.assertRaisesRegex(pt.PatrimonialeError, "categorie"):
            pt.italy_detail([r for r in rows if r["STANDARD_REVENUE"] != "T_4600"], 2024, labels)

    def test_avs_schedule_is_read_from_the_quoted_brackets(self) -> None:
        facts = {"avsSoglia": 5400000, "avsAliquota1": 1.7, "avsAliquota2": 2.1, "avsAliquota3": 3.5}
        schedule = pt.avs_schedule(facts, upper_first=2100000, upper_second=4600000)
        self.assertEqual(schedule, [{"fromK": 5400.0, "ratePct": 1.7}, {"fromK": 7500.0, "ratePct": 2.1}, {"fromK": 10000.0, "ratePct": 3.5}])


if __name__ == "__main__":
    unittest.main()
