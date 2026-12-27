import contextlib
import copy
import hashlib
import io
import json
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock
from xml.sax.saxutils import escape


ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))
import rna_aiuti_stato_snapshot as etl  # noqa: E402

# Invented beneficiaries: the names and tax codes below belong to nobody.
FAKE_NAME = "BENEFICIARIO FINTO DI PROVA"
FAKE_PERSON_CODE = "XXXXXX00X00X000X"
FAKE_COMPANY = "SOCIETA' FINTA DI PROVA S.R.L."
FAKE_COMPANY_CODE = "00000000000"
GRANT = "Sovvenzione/Contributo in conto interessi"
GUARANTEE = "Garanzia (se del caso con un riferimento alla decisione della Commissione)"


def tool(label=GRANT, element="100.00", nominal="150.00"):
    return (
        f"<STRUMENTO_AIUTO><DES_STRUMENTO>{escape(label)}</DES_STRUMENTO>"
        f"<ELEMENTO_DI_AIUTO>{element}</ELEMENTO_DI_AIUTO>"
        f"<IMPORTO_NOMINALE>{nominal}</IMPORTO_NOMINALE></STRUMENTO_AIUTO>"
    )


def component(*tools, regulation="CE1407/13", procedure="De Minimis", sector="(NACE 2) M.70.2"):
    return (
        f"<COMPONENTE_AIUTO><DES_PROCEDIMENTO>{procedure}</DES_PROCEDIMENTO>"
        f"<COD_REGOLAMENTO>{regulation}</COD_REGOLAMENTO><SETTORE_ATTIVITA>{sector}</SETTORE_ATTIVITA>"
        f"<STRUMENTI_AIUTO>{''.join(tools or (tool(),))}</STRUMENTI_AIUTO></COMPONENTE_AIUTO>"
    )


def aid(cor, *components, date="2020-01-15", car="562", title="Misura di prova", body="Ente di Prova",
        code=FAKE_COMPANY_CODE, size="PMI", region="Lazio", project="Progetto di prova", name=None):
    name = name or (FAKE_NAME if code == FAKE_PERSON_CODE else FAKE_COMPANY)
    return (
        f"<AIUTO><CAR>{car}</CAR><TITOLO_MISURA>{title}</TITOLO_MISURA>"
        f"<SOGGETTO_CONCEDENTE>{body}</SOGGETTO_CONCEDENTE><COR>{cor}</COR>"
        f"<DESCRIZIONE_PROGETTO>{project}</DESCRIZIONE_PROGETTO><DATA_CONCESSIONE>{date}</DATA_CONCESSIONE>"
        f"<DENOMINAZIONE_BENEFICIARIO>{name}</DENOMINAZIONE_BENEFICIARIO>"
        f"<CODICE_FISCALE_BENEFICIARIO>{code}</CODICE_FISCALE_BENEFICIARIO>"
        f"<DES_TIPO_BENEFICIARIO>{size}</DES_TIPO_BENEFICIARIO><REGIONE_BENEFICIARIO>{region}</REGIONE_BENEFICIARIO>"
        f"<COMPONENTI_AIUTO>{''.join(components or (component(),))}</COMPONENTI_AIUTO></AIUTO>"
    )


class RnaSyntheticArchiveTest(unittest.TestCase):
    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.archives = self.root / "raw"
        self.archives.mkdir()

    def archive(self, month, *aids):
        """Write one monthly archive with the envelope of the real files."""
        name = f"OpenData_Aiuti_{month.replace('-', '_')}"
        xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            f'<LISTA_AIUTI xmlns="http://www.rna.it/RNA_aiuto/schema">{"".join(aids)}</LISTA_AIUTI>'
        )
        path = self.archives / f"{name}.zip"
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as handle:
            handle.writestr(f"{name}.xml", xml.encode("utf-8"))
        return path

    def build(self, *paths):
        parts = [etl.parse_archive(path) for path in paths]
        return etl.build_data(parts, parts[-1]["month"])

    def forms(self, data, table="total"):
        rows = data["totals"] if table == "total" else data["tables"][table]
        return {(row.get("key"), row["form"]): (row["elementCents"], row["nominalCents"]) for row in rows}

    def keys(self, data, table):
        return {row["key"] for row in data["tables"][table]}

    def assertRejects(self, message, *aids, month="2020-01"):
        with self.assertRaisesRegex(etl.SnapshotError, message):
            self.build(self.archive(month, *aids))

    def test_amounts_are_exact_cents(self) -> None:
        # 0.1 + 0.2 in floating point is not 0.3: a float parser would break these sums.
        data = self.build(self.archive(
            "2020-01",
            aid(1, component(tool(element="0.1", nominal="0.2"), tool(element="0.20", nominal="7"))),
            aid(2, component(tool(element="1234567.8900", nominal="0"))),
        ))
        self.assertEqual(self.forms(data), {(None, "sovvenzione"): (10 + 20 + 123_456_789, 20 + 700)})
        self.assertEqual(data["totals"][0]["components"], 3)
        self.assertEqual(data["aidsByYear"], [{"year": 2020, "aids": 2}])

    def test_malformed_amounts_are_rejected(self) -> None:
        for value in ("10.001", "-5.00", "1,50", "1.000,00", "", "1e3"):
            with self.subTest(value=value):
                self.assertRejects("importo non valido", aid(1, component(tool(element=value))))

    def test_guarantees_are_split_by_temporary_framework(self) -> None:
        data = self.build(self.archive(
            "2020-01",
            aid(1, component(tool(GUARANTEE, "90.00", "100.00"), regulation="CE1863-3.2/2020")),
            aid(2, component(tool(GUARANTEE, "80.00", "100.00"), regulation="CE1890-2.2/2022")),
            aid(3, component(tool(GUARANTEE, "5.00", "100.00"), regulation="CE1407/13")),
            # A grant under the same framework is still a grant.
            aid(4, component(tool(GRANT, "7.00", "7.00"), regulation="CE1863-3.1/2020")),
        ))
        self.assertEqual(self.forms(data), {
            (None, "garanzia-quadro-temporaneo"): (17_000, 20_000),
            (None, "garanzia-altra"): (500, 10_000),
            (None, "sovvenzione"): (700, 700),
        })

    def test_the_category_suffix_wins_over_the_instrument_name(self) -> None:
        label = "Altro strumento di prova (Categoria: Prestito/Anticipo rimborsabile)"
        data = self.build(self.archive("2020-01", aid(1, component(tool(label)))))
        self.assertEqual({row["form"] for row in data["totals"]}, {"prestito"})

    def test_unknown_values_stop_the_build(self) -> None:
        cases = {
            "strumento di aiuto sconosciuto": aid(1, component(tool("Strumento inventato"))),
            "procedimento inatteso": aid(1, component(procedure="Altro")),
            "settore di attività inatteso": aid(1, component(sector="(NACE 3) A.1")),
            "dimensione inatteso": aid(1, size="Media"),
            "regione del beneficiario assente": aid(1, region=""),
        }
        # Another spelling of an Italian region must not become foreign aid.
        for region in ("Emilia Romagna", "Trentino-Alto Adige", "ITALIA", "-", "Uno, Due"):
            with self.subTest(region=region):
                self.assertRejects("regione del beneficiario inattesa", aid(1, region=region))
        for message, item in cases.items():
            with self.subTest(message=message):
                self.assertRejects(message, item)

    def test_several_regions_and_foreign_regions_have_their_own_rows(self) -> None:
        data = self.build(self.archive(
            "2020-01",
            aid(1, region="Campania"),
            aid(2, region="Campania, Lazio"),
            aid(3, region="Berlin"),
            aid(4, region="Région lémanique, Lazio"),
        ))
        self.assertEqual(self.keys(data, "region"), {"campania", "piu-regioni", "estero"})
        self.assertEqual(self.forms(data, "region")["campania", "sovvenzione"], (10_000, 15_000))

    def test_the_two_nace_versions_stay_apart(self) -> None:
        data = self.build(self.archive(
            "2020-01",
            aid(1, component(sector="(NACE 2) K.64")),
            aid(2, component(sector="(NACE 2.1) K.61")),
            aid(3, component(sector="-")),
        ))
        self.assertEqual(self.keys(data, "sector"), {"nace2-k", "nace2.1-k", "nd"})

    def test_forbidden_characters_in_an_unused_field_are_counted(self) -> None:
        first = self.archive("2020-01", aid(1, project="Testo\x01 con\x1f errori"))
        second = self.archive("2020-02", aid(2, date="2020-02-01"))
        coverage = self.build(first, second)["coverage"]
        self.assertEqual(coverage["forbiddenCharacters"], 2)
        self.assertEqual(coverage["filesWithForbiddenCharacters"], 1)
        self.assertEqual(coverage["forbiddenCharacterFields"], ["DESCRIZIONE_PROGETTO"])

    def test_a_forbidden_character_in_a_used_field_stops_the_build(self) -> None:
        self.assertRejects("carattere vietato nel campo usato SOGGETTO_CONCEDENTE", aid(1, body="Ente\x02 di Prova"))

    def test_an_aid_repeated_in_another_file_is_rejected(self) -> None:
        first = self.archive("2020-01", aid(77))
        second = self.archive("2020-02", aid(77, date="2020-02-01"))
        with self.assertRaisesRegex(etl.SnapshotError, "codice di concessione ripetuto"):
            self.build(first, second)

    def test_a_missing_month_is_rejected(self) -> None:
        first = self.archive("2019-12", aid(1, date="2019-12-31"))
        third = self.archive("2020-02", aid(2, date="2020-02-01"))
        with self.assertRaisesRegex(etl.SnapshotError, "mese mancante nella serie: 2020-01"):
            self.build(first, third)

    def test_a_missing_part_of_a_split_month_is_rejected(self) -> None:
        name = "OpenData_Aiuti_2020_01"
        self.assertEqual(etl.check_months([f"{name}.zip", f"{name}_002.zip", f"{name}_003.zip"]), ["2020-01"])
        for names in ([f"{name}.zip", f"{name}_003.zip"], [f"{name}_002.zip"]):
            with self.subTest(names=names), self.assertRaisesRegex(etl.SnapshotError, "parte mancante per il mese 2020-01"):
                etl.check_months(names)

    def test_the_snapshot_rejects_repeated_rows_extra_fields_and_a_false_period(self) -> None:
        def published():
            return self.build(self.archive("2020-01", aid(1), aid(2, region="Lazio")))

        data = published()
        data["tables"]["region"].append(dict(data["tables"]["region"][0]))
        with self.assertRaisesRegex(etl.SnapshotError, "righe ripetute"):
            etl.validate_snapshot(data)
        data = published()
        data["tables"]["region"][0]["beneficiario"] = FAKE_NAME
        with self.assertRaisesRegex(etl.SnapshotError, "campi inattesi"):
            etl.validate_snapshot(data)
        data = published()
        data["period"]["from"] = "2019-01"
        with self.assertRaisesRegex(etl.SnapshotError, "mesi diversi dal periodo"):
            etl.validate_snapshot(data)

    def test_a_date_outside_the_month_of_the_file_is_rejected(self) -> None:
        self.assertRejects("data di concessione fuori dal mese", aid(1, date="2020-02-01"))

    def test_an_aid_without_a_granting_body_stays_in_the_total_and_is_counted(self) -> None:
        data = self.build(self.archive("2020-01", aid(1, body=""), aid(2)))
        self.assertEqual(self.keys(data, "body"), {"altri-enti", "ente-di-prova"})
        self.assertEqual(data["coverage"]["aidsWithoutBody"], 1)

    def test_an_aid_with_several_components_counts_once(self) -> None:
        data = self.build(self.archive("2020-01", aid(
            1, component(tool()), component(tool(), procedure="Notifica", sector="(NACE 2) A.1"),
        )))
        self.assertEqual(data["coverage"]["aids"], 1)
        self.assertEqual(data["totals"][0]["components"], 2)
        self.assertEqual(self.keys(data, "procedure"), {"de-minimis", "notifica"})

    def test_small_bodies_and_measures_fold_into_the_rest(self) -> None:
        aids = [
            aid(number, component(tool(element=f"{1000 - number}.00")), car=str(number), body=f"Ente {number:02d}")
            for number in range(1, etl.TOP_BODIES + 4)
        ]
        data = self.build(self.archive("2020-01", *aids))
        for table, rest in (("body", "altri-enti"), ("measure", "altre-misure")):
            items = {item["id"]: item for item in data["dimensions"][table]}
            self.assertEqual(len(items), 41, table)
            self.assertEqual(items[rest]["members"], 3, table)
        self.assertNotIn("ente-43", self.keys(data, "body"))

    def test_long_body_names_with_the_same_start_stay_apart(self) -> None:
        # Cutting the id at 90 characters once merged two real offices into one row.
        start = "Ministero di Prova - Dipartimento per le verifiche - Direzione generale per i controlli della qualità "
        self.assertGreater(len(start), 90)
        data = self.build(self.archive(
            "2020-01",
            aid(1, component(tool(element="10.00")), body=f"{start} ufficio uno"),
            aid(2, component(tool(element="20.00")), body=f"{start} ufficio due"),
            # Case and spacing do not make a new body.
            aid(3, component(tool(element="1.00")), body=f"{start.upper()}  UFFICIO  DUE"),
        ))
        labels = {item["id"]: item["label"] for item in data["dimensions"]["body"]}
        amounts = {labels[row["key"]].casefold()[-3:]: row["elementCents"] for row in data["tables"]["body"]}
        self.assertEqual(amounts, {"uno": 1_000, "due": 2_100})
        self.assertTrue(all(len(key) <= 90 for key in labels))

    def test_measures_report_their_bodies_and_the_largest_single_aid(self) -> None:
        data = self.build(self.archive(
            "2020-01",
            # Several components of one aid are one amount. Guarantees do not count.
            aid(1, component(tool(element="30.00"), tool(element="40.00"), tool(GUARANTEE, "900.00", "900.00"))),
            aid(2, component(tool(element="60.00"))),
            aid(3, component(tool(element="5.00")), body="Altro Ente di Prova"),
            aid(4, component(tool(element="5.00")), body=""),
        ))
        [measure] = data["dimensions"]["measure"]
        self.assertEqual((measure["body"], measure["bodies"]), ("Ente di Prova", 2))
        self.assertEqual(measure["largestAidCents"], 7_000)

    def test_companies_are_ranked_by_tax_code_without_guarantees_or_people(self) -> None:
        big = "1000000.00"
        data = self.build(self.archive(
            "2020-01",
            aid(1, component(tool(element=big)), code="00000000001", name='"Alfa Finta S.P.A."'),
            aid(2, component(tool(element="2000000.00")), code="00000000001", name="ALFA FINTA SPA", car="7", title="Altra"),
            aid(3, component(tool(element="5000000.00")), code=FAKE_PERSON_CODE),
            aid(4, component(tool(GUARANTEE, "9000000.00", "9000000.00")), code="00000000002"),
            aid(5, component(tool(element=big), tool(GUARANTEE, big, big)), code="00000000003"),
        ))
        self.assertEqual([row["taxCode"] for row in data["companies"]], ["00000000001", "00000000003"])
        first, second = data["companies"]
        self.assertEqual((first["aids"], first["elementCents"], first["largestAidCents"]), (2, 300_000_000, 200_000_000))
        self.assertEqual((first["mainMeasure"], first["mainMeasureTitle"]), ("7", "Altra"))
        self.assertEqual(second["elementCents"], 100_000_000)

    def test_crisis_frameworks_are_counted_by_year_without_guarantees(self) -> None:
        data = self.build(self.archive(
            "2020-01",
            aid(1, component(tool(element="10.00"), regulation="CE1863-3.1/20")),
            aid(2, component(tool(element="5.00"), tool(GUARANTEE, "7.00", "7.00"), regulation="CE1890-2.1/22")),
            aid(3, component(tool(element="3.00"), regulation="CE2593-2.2/2026")),
            aid(4, component(tool(element="99.00"))),
        ))
        self.assertEqual(
            [(row["year"], row["framework"], row["components"], row["elementCents"]) for row in data["frameworks"]],
            [(2020, "covid", 1, 1000), (2020, "medio-oriente", 1, 300), (2020, "ucraina", 1, 500)],
        )

    def test_a_company_code_with_the_name_of_a_person_stops_the_build(self) -> None:
        # A sole trader can be registered with a VAT number of 11 digits.
        self.assertRejects("società senza forma giuridica", aid(1, component(tool(element="1000000.00")), name="ROSSI FINTO"))

    def test_nominal_amounts_far_above_the_aid_element_are_counted_not_removed(self) -> None:
        data = self.build(self.archive(
            "2020-01",
            aid(1, component(tool(element="1000.00", nominal="100000000.00"))),
            # Below 100 million, exactly 100 times the element, and a guarantee: none is an outlier.
            aid(2, component(tool(element="1000.00", nominal="99999999.99"))),
            aid(3, component(tool(element="1000000.00", nominal="100000000.00"))),
            aid(4, component(tool(GUARANTEE, "1000.00", "500000000.00"))),
        ))
        self.assertEqual(data["coverage"]["nominalOutliers"], {"aids": 1, "nominalCents": 10_000_000_000})
        self.assertEqual(self.forms(data)[None, "sovvenzione"][1], 10_000_000_000 * 2 + 9_999_999_999)

    def write_lock(self, *paths):
        spec = json.loads(etl.DEFAULT_SPEC.read_text(encoding="utf-8"))
        spec["source"]["partialMonth"] = etl.month_of(paths[-1].name)
        spec["files"] = {
            path.name: {"bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
            for path in paths
        }
        lock = self.root / "lock.json"
        lock.write_text(json.dumps(spec), encoding="utf-8")
        return lock

    def run_main(self, *arguments):
        """Run the command on temporary files only. Returns exit code and error text."""
        errors = io.StringIO()
        argv = ["rna", "--spec", str(self.root / "lock.json"), "--data", str(self.root / "data.json"),
                "--meta", str(self.root / "meta.json"), "--workers", "1", *arguments]
        with mock.patch.object(sys, "argv", argv), contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(errors):
            return etl.main(), errors.getvalue()

    def test_written_artifacts_hold_no_personal_data_and_pass_the_check(self) -> None:
        self.write_lock(
            self.archive("2020-01", aid(1, code=FAKE_PERSON_CODE), aid(2)),
            self.archive("2020-02", aid(3, date="2020-02-01")),
        )
        code, errors = self.run_main("--input-dir", str(self.archives), "--write")
        self.assertEqual(code, 0, errors)
        output = (self.root / "data.json").read_text(encoding="utf-8")
        for secret in (FAKE_NAME, FAKE_PERSON_CODE, "Progetto di prova"):
            self.assertNotIn(secret.casefold(), output.casefold())
        self.assertEqual(json.loads(output)["period"]["lastGrantDate"], "2020-02-01")
        self.assertEqual(self.run_main("--check")[0], 0)

        (self.root / "data.json").write_text(output.replace('"aids":3', '"aids":4'), encoding="utf-8")
        self.assertEqual(self.run_main("--check")[0], 1)

    def test_bytes_different_from_the_lock_are_rejected(self) -> None:
        path = self.archive("2020-01", aid(1))
        self.write_lock(path)
        self.archive("2020-01", aid(2))
        code, errors = self.run_main("--input-dir", str(self.archives), "--write")
        self.assertEqual(code, 1)
        self.assertIn("byte diversi da quelli del lock", errors)
        self.assertFalse((self.root / "data.json").exists())

    def test_a_file_outside_the_lock_is_rejected(self) -> None:
        self.write_lock(self.archive("2020-01", aid(1)))
        self.archive("2020-02", aid(2, date="2020-02-01"))
        code, errors = self.run_main("--input-dir", str(self.archives))
        self.assertEqual(code, 1)
        self.assertIn("non sono quelli del lock", errors)


class RnaCommittedArtifactTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.data = json.loads(etl.DEFAULT_DATA.read_text(encoding="utf-8"))

    def test_the_committed_artifacts_pass_the_offline_check(self) -> None:
        result = subprocess.run(
            [sys.executable, "scripts/etl/rna_aiuti_stato_snapshot.py", "--check"],
            cwd=ROOT, capture_output=True, text=True, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_a_table_that_no_longer_adds_up_is_rejected(self) -> None:
        tampered = copy.deepcopy(self.data)
        tampered["tables"]["region"][0]["elementCents"] += 1
        with self.assertRaisesRegex(etl.SnapshotError, "non sommano al totale nazionale"):
            etl.validate_snapshot(tampered)

    def test_a_lookalike_host_is_rejected(self) -> None:
        spec = json.loads(etl.DEFAULT_SPEC.read_text(encoding="utf-8"))
        spec["source"]["landingUrl"] = "https://www.incentivitalia.gov.it.example.org/open-data/aiuti"
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "lock.json"
            path.write_text(json.dumps(spec), encoding="utf-8")
            with self.assertRaisesRegex(etl.SnapshotError, "landing URL non ufficiale"):
                etl.load_source_spec(path)


if __name__ == "__main__":
    unittest.main()
