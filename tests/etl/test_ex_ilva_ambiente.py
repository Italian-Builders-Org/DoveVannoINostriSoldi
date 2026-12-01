"""Steel, PM10 and declared emissions of the ex Ilva: what stops the build.

Behaviour first: a steel figure must be in its locked document and years without
one stay empty; a PM10 mean needs enough days and repeated rows count once;
emissions are the operator's declarations for the steelworks alone; nothing is
interpolated and no amount of money enters.
"""

from __future__ import annotations

import copy
import json
import unittest
from pathlib import Path

import ex_ilva_ambiente as env

ROOT = Path(__file__).resolve().parents[2]
HEAD = "data_di_misurazione,id_station,denominazione,inquinante_misurato,valore_inquinante_misurato,unita_misura\n"


def days(year: int, count: int, value: str = "30", station: str = "20", name: str = "Taranto - Machiavelli") -> str:
    import datetime as dt

    start = dt.date(year, 1, 1)
    return HEAD + "".join(
        f'{start + dt.timedelta(days=i)},{station},"{name}","PM10",{value},"µg/m³"\n' for i in range(count)
    )


STATION = {"id": "machiavelli", "stationId": "20", "name": "Tamburi, via Machiavelli", "officialName": "Taranto - Machiavelli"}
ITEM = {"year": 2013, "phrase": "Anno 2013 - Produzione acciaio solido: 5.682.106 t", "valueText": "5.682.106", "unit": "t", "mt": 5.682106, "measure": "acciaio solido", "basis": "direct", "artefact": "cciv", "page": "p. 1"}


class SteelTests(unittest.TestCase):
    def test_value_is_read_from_the_quoted_phrase(self) -> None:
        self.assertEqual(env.steel_value(ITEM)["mt"], 5.682)
        for change in ({"mt": 6.0}, {"valueText": "6.000.000"}, {"unit": "kg"}, {"basis": "press"}, {"phrase": "altro"}):
            with self.subTest(change=change), self.assertRaises(env.AmbienteError):
                env.steel_value({**ITEM, **change})

    def test_units_and_number_formats(self) -> None:
        for text, unit, fmt, mt in (("9.368", "kt", "it", 9.368), ("2,2", "Mt", "it", 2.2), ("1,500,000", "t", "us", 1.5), ("3357", "kt", "it", 3.357)):
            item = {**ITEM, "phrase": f"x {text} y", "valueText": text, "unit": unit, "format": fmt, "mt": mt}
            self.assertEqual(env.steel_value(item)["mt"], mt)

    def test_years_are_unique_and_sorted(self) -> None:
        with self.assertRaisesRegex(env.AmbienteError, "2013"):
            env.steel_series([ITEM, ITEM])
        later = {**ITEM, "year": 2014}
        self.assertEqual([v["year"] for v in env.steel_series([later, ITEM])], [2013, 2014])

    def test_a_range_is_never_filled(self) -> None:
        later = {**ITEM, "year": 2016}
        self.assertEqual([v["year"] for v in env.steel_series([ITEM, later])], [2013, 2016])


class AirTests(unittest.TestCase):
    def test_mean_of_the_days_with_a_value(self) -> None:
        self.assertEqual(env.yearly_pm10(days(2015, 365), 2015, STATION), {"year": 2015, "mean": 30.0, "days": 365})

    def test_repeated_rows_count_once(self) -> None:
        body = days(2015, 340)
        self.assertEqual(env.yearly_pm10(body + body.split("\n", 1)[1], 2015, STATION)["days"], 340)

    def test_two_values_for_one_day_fail(self) -> None:
        body = days(2015, 340) + '2015-01-01,20,"Taranto - Machiavelli","PM10",99,"µg/m³"\n'
        with self.assertRaisesRegex(env.AmbienteError, "2015-01-01"):
            env.yearly_pm10(body, 2015, STATION)

    def test_null_is_not_zero(self) -> None:
        body = days(2015, 340) + '2015-12-31,20,"Taranto - Machiavelli","PM10",null,"µg/m³"\n'
        self.assertEqual(env.yearly_pm10(body, 2015, STATION), {"year": 2015, "mean": 30.0, "days": 340})

    def test_too_few_days_leave_a_gap(self) -> None:
        kept, short = env.station_series({2014: days(2014, 365), 2015: days(2015, 301)}, STATION)
        self.assertEqual([v["year"] for v in kept], [2014])
        self.assertEqual(short, [{"year": 2015, "days": 301}])

    def test_a_disputed_year_stays_empty(self) -> None:
        station = {**STATION, "disputed": {"2014": "due rilasci discordi"}}
        kept, short = env.station_series({2014: days(2014, 365), 2015: days(2015, 365)}, station)
        self.assertEqual([v["year"] for v in kept], [2015])
        self.assertEqual(short, [{"year": 2014, "days": 365, "reason": "due rilasci discordi"}])

    def test_leap_years_need_their_own_days(self) -> None:
        self.assertEqual(env.days_in(2016), 366)
        self.assertEqual(env.days_in(2015), 365)

    def test_wrong_station_unit_year_or_value_fail(self) -> None:
        bad = (
            days(2015, 340, station="38", name="Taranto - Talsano"),
            days(2015, 340).replace("µg/m³", "mg/m³"),
            days(2014, 340),
            days(2015, 340, value="-3"),
            days(2015, 340, value="5000"),
            "{Error:'Specificare un anno'}",
        )
        for body in bad:
            with self.subTest(body=body[:120]), self.assertRaises(env.AmbienteError):
                env.yearly_pm10(body, 2015, STATION)


PORTAL_HEAD = "pollutant,Release Target,Year,facility,Units,Method,Release Target,amount tooltip,amount,amount<1\n"
PORTAL = PORTAL_HEAD + (
    "Particulate matter (PM10),AIR,2007,ILVA S....Taranto(2007001763),Kg,Estimated,AIR,3 510 000,3 510 000,\n"
    "Particulate matter (PM10),AIR,2007,Centrale(999),Kg,Measured,AIR,50 000,50 000,\n"
)
V16_HEAD = "reportingYear,FacilityInspireId,TargetRelease,Pollutant,Releases\n"
V16 = V16_HEAD + (
    "2007,IT.CAED/741231004.FACILITY,AIR,Particulate matter (PM10),3510000\n"
    "2024,IT.CAED/741231004.FACILITY,AIR,Particulate matter (PM10),60510\n"
)
SERIES = {"id": "pm10", "pollutant": "Particulate matter (PM10)", "label": "Polveri PM10", "unit": "t", "perUnitKg": 1000}


class EmissionTests(unittest.TestCase):
    def test_only_the_steelworks_declarations(self) -> None:
        self.assertEqual(
            env.emission_series(PORTAL, V16, SERIES),
            [{"year": 2007, "value": 3510.0, "method": "stimato"}, {"year": 2024, "value": 60.51, "method": None}],
        )

    def test_small_values_use_the_scientific_column(self) -> None:
        portal = PORTAL_HEAD + "PCDD,AIR,2023,ILVA(2007001763),Kg,Measured,AIR,0,0,5.1E-4\n"
        v16 = V16_HEAD + "2023,IT.CAED/741231004.FACILITY,AIR,PCDD,0.00051\n"
        series = {**SERIES, "id": "dioxins", "pollutant": "PCDD", "unit": "g TEQ", "perUnitKg": 0.001}
        self.assertEqual(env.emission_series(portal, v16, series)[0]["value"], 0.51)

    def test_the_two_releases_must_agree(self) -> None:
        with self.assertRaisesRegex(env.AmbienteError, "2007"):
            env.emission_series(PORTAL, V16.replace("3510000", "3000000"), SERIES)

    def test_water_releases_and_duplicates_fail(self) -> None:
        with self.assertRaises(env.AmbienteError):
            env.emission_series(PORTAL + PORTAL.split("\n")[1] + "\n", V16, SERIES)
        water = V16 + "2024,IT.CAED/741231004.FACILITY,WATER,Particulate matter (PM10),1\n"
        self.assertEqual(env.emission_series(PORTAL, water, SERIES)[-1]["value"], 60.51)


class CommittedTests(unittest.TestCase):
    def setUp(self) -> None:
        self.spec = env.load_spec(env.DEFAULT_SPEC)
        self.data = json.loads((ROOT / self.spec["output"]["path"]).read_text(encoding="utf-8"))

    def test_committed_file_matches_the_spec_and_the_contract(self) -> None:
        env.check(self.spec)

    def test_altered_file_is_refused(self) -> None:
        spec = copy.deepcopy(self.spec)
        spec["output"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(env.AmbienteError, "SHA-256"):
            env.check(spec)

    def test_years_without_a_document_stay_empty(self) -> None:
        years = {v["year"] for v in self.data["steel"]["values"]}
        for missing in (1967, 1980, 1995, 2001, 2006, 2012, 2015, 2021, 2023, 2024, 2025):
            self.assertNotIn(missing, years)
        machiavelli = next(s for s in self.data["pm10"]["stations"] if s["id"] == "machiavelli")
        self.assertNotIn(2008, {v["year"] for v in machiavelli["values"]}, "two ARPA releases disagree")

    def test_no_money_and_every_series_has_a_licensed_source(self) -> None:
        self.assertIsNone(self.data["money"])
        sources = {s["id"]: s for s in self.data["sources"]}
        for value in self.data["steel"]["values"]:
            self.assertIn(value["sourceId"], sources)
        self.assertEqual(sources["arpa"]["license"], "CC BY 4.0")
        self.assertEqual(sources["eprtr"]["license"], "CC BY 4.0")


if __name__ == "__main__":
    unittest.main()
