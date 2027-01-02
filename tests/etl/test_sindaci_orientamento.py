"""Mayors and supporting lists (issue #1153): classification stays transparent and fail-closed."""

from __future__ import annotations

import copy
import csv
import io
import tempfile
import unittest
from pathlib import Path

import sindaci_orientamento as sindaci


def anagrafe_csv(rows: list[list[str]], updated: str = "24/08/2026") -> bytes:
    out = io.StringIO()
    writer = csv.writer(out, delimiter=";", lineterminator="\r\n")
    writer.writerow(["Sindaci - elenco completo Italia"])
    writer.writerow([f"Aggiornato al {updated}"])
    writer.writerow(sindaci.EXPECTED_ANAGRAFE_HEADERS)
    for row in rows:
        writer.writerow(row)
    return out.getvalue().encode("utf-8")


def mayor_row(
    name: str = "ACQUI TERME",
    sigla: str = "AL",
    lists: str = "PARTITO DEMOCRATICO",
    region: str = "01",
    province: str = "002",
    comune: str = "0010",
) -> list[str]:
    return [
        region, province, comune, name, sigla, "1000", "ROSSI", "MARIO", "M", "01/01/1970",
        "ROMA (RM)", "10", "Sindaco", "12/06/2022", "12/06/2022", lists, "Laurea", "Dipentente",
    ]


def istat_xlsx(rows: list[list[str]], sheet_title: str = "CODICI al 21_02_2026") -> bytes:
    from openpyxl import Workbook

    book = Workbook()
    sheet = book.active
    sheet.title = sheet_title
    sheet.append([
        "Codice Regione",
        "Codice Provincia (Storico)(1)",
        "Progressivo del Comune (2)",
        "Codice Comune formato alfanumerico",
        "Denominazione in italiano",
        "Sigla automobilistica",
        "Codice Catastale del Comune",
    ])
    for row in rows:
        sheet.append(row)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def istat_row(name: str = "Acqui Terme", sigla: str = "AL", istat: str = "006001", catastale: str = "A052") -> list[str]:
    return ["01", "006", "001", istat, name, sigla, catastale]


class ClassificationTests(unittest.TestCase):
    def test_single_party_and_coalition_rules(self) -> None:
        cases = [
            (["PARTITO DEMOCRATICO"], "centrosinistra"),
            (["PARTITO DEMOCRATICO", "LISTA CIVICA DEL PAESE"], "centrosinistra"),
            (["PARTITO DEMOCRATICO", "AZIONE - ITALIA VIVA"], "centrosinistra"),
            (["FRATELLI D'ITALIA", "LEGA SALVINI PIEMONTE", "FORZA ITALIA", "UNA NUOVA STAGIONE"], "centrodestra"),
            (["NOI MODERATI-PPE", "LISTA CIVICA"], "centrodestra"),
            (["LISTA CIVICA DEL PAESE"], "civica"),
            (["PARTITO DEMOCRATICO", "FRATELLI D'ITALIA"], "altro"),
            (["MOVIMENTO 5 STELLE"], "altro"),
            (["MOVIMENTO 5 STELLE", "PARTITO DEMOCRATICO"], "altro"),
            (["AZIONE"], "altro"),
            (["SUEDTIROLER VOLKSPARTEI (SVP)"], "altro"),
            (["Südtiroler Volkspartei"], "altro"),
            (["DC"], "altro"),
            (["AVS"], "centrosinistra"),
            (["FI"], "centrodestra"),
            (["IV"], "altro"),
            ([], None),
        ]
        for lists, expected in cases:
            with self.subTest(lists=lists):
                classification, reason, parties = sindaci.classify_lists(lists)
                self.assertEqual(classification, expected)
                self.assertTrue(reason)
                self.assertEqual(bool(parties), classification not in (None, "civica"))

    def test_name_words_inside_civic_lists_are_not_parties(self) -> None:
        for name in (
            "CASTAGNETO POSSIBILE",
            "LISTA CIVICA STELLA ALPINA",
            "LISTE PERCHA 2020 MIT KLEINEM EDELWEISS",
            "GALLIATE IN AZIONE",
            "AZIONE POLITICA",
            "NOI DI CENTRO DESTRA - ALLEANZA PER GAIARINE",
            "LISTA CIVICA LEGA DEI CITTADINI",
            "LISTA CIVICA VERDI PER L'AMBIENTE",
        ):
            with self.subTest(name=name):
                classification, _, parties = sindaci.classify_lists([name])
                self.assertEqual(classification, "civica")
                self.assertEqual(parties, [])

    def test_hyphen_separated_list_brands_are_recognised(self) -> None:
        _, _, parties = sindaci.classify_lists(["+EUROPA-AZIONE-ITALIA VIVA", "ALLEANZA VERDI E SINISTRA-POSSIBILE"])
        self.assertEqual({p["id"] for p in parties}, {"piu_europa", "azione", "italia_viva", "avs", "possibile"})

    def test_missing_or_unavailable_list_is_never_civic(self) -> None:
        for value in ("", "- Lista non Pervenuta -", "  - Lista non Pervenuta -  ", "LISTA NON PERVENUTA", "- Lista non pervenuta - | LISTA NON PERVENUTA"):
            with self.subTest(value=value):
                self.assertEqual(sindaci.parse_lists(value), [])
                classification, _, _ = sindaci.classify_lists(sindaci.parse_lists(value))
                self.assertIsNone(classification)
        self.assertEqual(sindaci.parse_lists("UNO | DUE"), ["UNO", "DUE"])
        self.assertEqual(sindaci.parse_lists("- Lista non Pervenuta - | PARTITO DEMOCRATICO"), ["PARTITO DEMOCRATICO"])


class SourceTests(unittest.TestCase):
    def setUp(self) -> None:
        self._anagrafe_min = sindaci.MIN_ANAGRAFE_ROWS
        self._istat_min = sindaci.MIN_ISTAT_ROWS
        sindaci.MIN_ANAGRAFE_ROWS = 1
        sindaci.MIN_ISTAT_ROWS = 1

    def tearDown(self) -> None:
        sindaci.MIN_ANAGRAFE_ROWS = self._anagrafe_min
        sindaci.MIN_ISTAT_ROWS = self._istat_min

    def test_anagrafe_metadata_duplicate_and_conflict(self) -> None:
        rows = [mayor_row(), mayor_row()]
        records, updated, rows_read, duplicates = sindaci.parse_anagrafe(anagrafe_csv(rows))
        self.assertEqual((len(records), updated, rows_read, duplicates), (1, "2026-08-24", 2, 1))
        conflict = [mayor_row(), mayor_row(lists="FRATELLI D'ITALIA")]
        with self.assertRaises(sindaci.SindaciError):
            sindaci.parse_anagrafe(anagrafe_csv(conflict))
        with self.assertRaises(sindaci.SindaciError):
            sindaci.parse_anagrafe(anagrafe_csv([mayor_row()[:-1]]))
        with self.assertRaises(sindaci.SindaciError):
            sindaci.parse_anagrafe(anagrafe_csv([mayor_row()], updated=""))

    def test_istat_sheet_date_and_matching(self) -> None:
        payload = istat_xlsx([istat_row()])
        rows, source_date = sindaci.parse_istat(payload)
        self.assertEqual(source_date, "2026-02-21")
        by_key, by_prov = sindaci.istat_lookup(rows)
        self.assertEqual(sindaci.match_istat({"sigla_provincia": "AL", "denominazione_comune": "ACQUI TERME"}, by_key, by_prov)[0]["istat"], "006001")
        self.assertEqual(sindaci.match_istat({"sigla_provincia": "AL", "denominazione_comune": "ACQUI TERME SPA"}, by_key, by_prov)[0]["istat"], "006001")
        with self.assertRaises(sindaci.SindaciError):
            sindaci.match_istat({"sigla_provincia": "TO", "denominazione_comune": "NONESISTE"}, by_key, by_prov)
        short = istat_xlsx([istat_row("Laigueglia", "SV", "009001", "E415")])
        short_rows, _ = sindaci.parse_istat(short)
        short_by_key, short_by_prov = sindaci.istat_lookup(short_rows)
        with self.assertRaises(sindaci.SindaciError):
            sindaci.match_istat({"sigla_provincia": "SV", "denominazione_comune": "LAI"}, short_by_key, short_by_prov)
        with self.assertRaises(sindaci.SindaciError):
            sindaci.parse_istat(istat_xlsx([istat_row()], sheet_title="CODICI"))

    def test_synthetic_dataset_validates_and_minimises_personal_data(self) -> None:
        mayors = [
            mayor_row(lists="PARTITO DEMOCRATICO | LISTA CIVICA", name="ACQUI TERME"),
            mayor_row(name="ALBERA LIGURE", sigla="AL", region="01", province="002", comune="0020", lists="- Lista non Pervenuta -"),
        ]
        istat = [
            istat_row("Acqui Terme", "AL", "006001", "A052"),
            istat_row("Albera Ligure", "AL", "006002", "A079"),
        ]
        dataset = sindaci.build_dataset(anagrafe_csv(mayors), istat_xlsx(istat), "2027-01-02", "unit-test")
        self.assertEqual(dataset["coverage"]["mayors"], 2)
        self.assertEqual(dataset["coverage"]["classification"]["centrosinistra"], 1)
        self.assertEqual(dataset["coverage"]["classification"]["non-disponibile"], 1)
        record = dataset["records"][0]
        self.assertEqual(record["classificazione"], "centrosinistra")
        self.assertEqual(record["liste"], ["PARTITO DEMOCRATICO", "LISTA CIVICA"])
        self.assertNotIn("data_nascita", record["sindaco"])
        self.assertNotIn("professione", record)
        self.assertIsNone(dataset["records"][1]["classificazione"])
        self.assertEqual(dataset["sources"][0]["license"], "not-declared")
        sindaci.validate(dataset)

    def test_a_broken_dataset_is_refused(self) -> None:
        dataset = sindaci.build_dataset(
            anagrafe_csv([mayor_row()]),
            istat_xlsx([istat_row()]),
            "2027-01-02",
            "unit-test",
        )
        changes = [
            lambda d: d["records"].append(copy.deepcopy(d["records"][0])),
            lambda d: d["records"][0].__setitem__("classificazione", "inventata"),
            lambda d: d["records"][0].__setitem__("classificazione", None),
            lambda d: d["records"][0].__setitem__("partitiRiconosciuti", [{"id": "x"}]),
            lambda d: d["records"][0].__setitem__("liste", ["FRATELLI D'ITALIA"]),
            lambda d: d["records"][0]["sindaco"].__setitem__("sesso", "M"),
            lambda d: d["records"][0].__setitem__("professione", "x"),
            lambda d: d.pop("referenceDate"),
            lambda d: d.__setitem__("observedAt", ""),
            lambda d: d["sources"][0].pop("referenceDate"),
            lambda d: d["coverage"]["classification"].__setitem__("civica", 99),
            lambda d: d["method"].pop("classificazione"),
            lambda d: d["sources"][0].__setitem__("sha256", "corto"),
        ]
        for change in changes:
            broken = copy.deepcopy(dataset)
            change(broken)
            with self.subTest(change=change), self.assertRaises(sindaci.SindaciError):
                sindaci.validate(broken)


if __name__ == "__main__":
    unittest.main()
