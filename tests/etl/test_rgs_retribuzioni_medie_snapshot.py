import copy
import hashlib
import io
import os
import subprocess
import sys
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "etl"))
import rgs_retribuzioni_medie_snapshot as etl  # noqa: E402

RAW_DIR = os.environ.get("DVNS_RGS_CONTO_ANNUALE_ZIP_DIR")

RET_HEADER = "ISTITUZIONE;CONTRATTO;CATEGORIA;STIPENDIO;RIA;TREDICESIMA;STRAORDINARIO;INDENNITA_FISSE;ALTRE_ACCESSORIE"
OCC_HEADER = "ISTITUZIONE;CONTRATTO;CATEGORIA;QUALIFICA;PERSONALE_TEMPO_PIENO_UOMINI;PERSONALE_TEMPO_PIEDO_DONNE;PART_TIME_INF50%_UOMINI;PART_TIME_INF50%_DONNE;PART_TIME_SUP50%_UOMINI;PART_TIME_SUP50%_DONNE"
CC_HEADER = "ANNO;CODI_COMPARTO;DESC_COMPARTO;CODI_AGGREGATO;DESC_AGGREGATO;CODI_CONTRATTO;DESC_CONTRATTO"

# Year A: flat zip, decimal comma. Institution X weighs 1 person, Y weighs 3.
RET_A = "\n".join([RET_HEADER, "X;MGOR;MA;100000,00;0;8000,00;0;2000,00;0", "Y;MGOR;MA;120000,00;0;10000,00;0;0;0", "Z;MNST;DI;30000,50;0;2500,00;100,00;0;0"])
OCC_A = "\n".join([OCC_HEADER, "X;MGOR;MA;Q1;1;0;0;0;0;0", "Y;MGOR;MA;Q1;1;1;0;0;1;0", "Z;MNST;DI;Q9;2;0;0;0;0;0"])
CC_A = "\n".join([CC_HEADER, "2020;DP;PERSONALE IN REGIME DI DIRITTO PUBBLICO;12;MAGISTRATURA;MGOR;MAGISTRATURA ORDINARIA", "2020;FC;FUNZIONI CENTRALI;05;MINISTERI;MNST;MINISTERI"])
# Year B: nested zips, integers, quoted comma-separated cp1252 header (the 2014-2016 layout).
RET_B = '"Istituzione","Contratto","Categoria","Stipendio","Ria","Tredicesima","Straordinario","Indennità Fisse","Altre Accessorie"\n"X","MGOR","MA","110000","0","9000","0","0","0"\n"Z","MNST","DI","31000","0","2600","0","0","0"'
OCC_B = '"Istituzione","Contratto","Categoria","Qualifica","Personale Tempo Pieno Uomini","Personale Tempo Pieno Donne","Part Time Inf50% Uomini","Part Time Inf50% Donne","Part TimeSup50% Uomini","Part Time Sup50% Donne"\n"X","MGOR","MA","Q1","2","0","0","0","0","0"\n"Z","MNST","DI","Q9","1","0","0","0","0","0"'
CC_B = "ANNO|CODI_COMPARTO|DESC_COMPARTO|CODI_CONTRATTO|DESC_CONTRATTO\n2015|12|MAGISTRATURA|MGOR|MAGISTRATURA ORDINARIA\n2015|05|MINISTERI|MNST|MINISTERI"


def zip_of(files: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, payload in files.items():
            archive.writestr(name, payload)
    return buffer.getvalue()


def member(path: list[str], payload: bytes, encoding: str, delimiter: str) -> dict:
    return {"path": path, "bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest(), "encoding": encoding, "delimiter": delimiter}


def synthetic() -> tuple[dict, dict[str, bytes]]:
    a = {k: v.encode("utf-8") for k, v in (("ret", RET_A), ("occ", OCC_A), ("cc", CC_A))}
    b = {"ret": RET_B.encode("cp1252"), "occ": OCC_B.encode("utf-8"), "cc": CC_B.encode("utf-8")}
    zip_a = zip_of({"2020Dati/RETRIBUZIONE_MEDIA_2020.CSV": a["ret"], "2020Dati/OCCUPAZIONE_2020.CSV": a["occ"], "2020Anagrafiche/CompartoContratto_2020.CSV": a["cc"]})
    zip_b = zip_of({
        "2015Dati.zip": zip_of({"2015Dati/RETRIBUZIONE_MEDIA_2015.csv": b["ret"], "2015Dati/OCCUPAZIONE_2015.csv": b["occ"]}),
        "2015Anagrafiche.zip": zip_of({"2015Anagrafiche/CompartoContratto_2015.csv": b["cc"]}),
    })
    years = [
        {"year": 2015, "url": "https://contoannuale.rgs.mef.gov.it/ext/CSV/2015Tutto.zip", "filename": "2015Tutto.zip", "numberFormat": "integer", "members": {
            "retribuzione": member(["2015Dati.zip", "2015Dati/RETRIBUZIONE_MEDIA_2015.csv"], b["ret"], "cp1252", ","),
            "occupazione": member(["2015Dati.zip", "2015Dati/OCCUPAZIONE_2015.csv"], b["occ"], "utf-8", ","),
            "contratti": member(["2015Anagrafiche.zip", "2015Anagrafiche/CompartoContratto_2015.csv"], b["cc"], "utf-8", "|"),
        }},
        {"year": 2020, "url": "https://contoannuale.rgs.mef.gov.it/ext/CSV/2020Tutto.zip", "filename": "2020Tutto.zip", "numberFormat": "decimal-comma", "members": {
            "retribuzione": member(["2020Dati/RETRIBUZIONE_MEDIA_2020.CSV"], a["ret"], "utf-8", ";"),
            "occupazione": member(["2020Dati/OCCUPAZIONE_2020.CSV"], a["occ"], "utf-8", ";"),
            "contratti": member(["2020Anagrafiche/CompartoContratto_2020.CSV"], a["cc"], "utf-8", ";"),
        }},
    ]
    for item, payload in zip(years, (zip_b, zip_a)):
        item["observedZip"] = {"bytes": len(payload), "sha256": hashlib.sha256(payload).hexdigest()}
    spec = copy.deepcopy(etl.load_spec(etl.DEFAULT_SPEC))
    spec["period"] = {"from": 2015, "to": 2020}
    spec["source"]["years"] = years
    spec["groups"] = [
        {"id": "magistratura-ordinaria", "label": "Magistratura ordinaria", "contracts": [{"code": "MGOR"}]},
        {"id": "ministeri", "label": "Ministeri", "contracts": [{"code": "MNST"}]},
    ]
    return spec, {"2015Tutto.zip": zip_b, "2020Tutto.zip": zip_a}


def value(snapshot: dict, group: str, year: int) -> dict:
    series = next(g for g in snapshot["groups"] if g["id"] == group)["years"]
    return next(row for row in series if row["year"] == year)


class RgsRetribuzioniMedieTest(unittest.TestCase):
    def test_average_is_weighted_by_headcount(self) -> None:
        spec, inputs = synthetic()
        snapshot = etl.build_snapshot(inputs, spec)
        row = value(snapshot, "magistratura-ordinaria", 2020)
        # X: 110,000 x 1 person; Y: 130,000 x 3 people (part time counts as one).
        self.assertEqual((row["averageCents"], row["headcount"]), (12_500_000, 4))
        self.assertEqual(row["components"]["stipendioCents"], 11_500_000)
        self.assertEqual(value(snapshot, "ministeri", 2020)["averageCents"], 3_260_050)

    def test_nested_zip_integer_and_cp1252_layout(self) -> None:
        spec, inputs = synthetic()
        row = value(etl.build_snapshot(inputs, spec), "magistratura-ordinaria", 2015)
        self.assertEqual((row["averageCents"], row["headcount"]), (11_900_000, 2))

    def test_changed_member_fails_the_lock(self) -> None:
        spec, inputs = synthetic()
        spec["source"]["years"][1]["members"]["retribuzione"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(etl.SnapshotError, "byte/hash"):
            etl.build_snapshot(inputs, spec)

    def test_number_outside_the_declared_format_fails(self) -> None:
        spec, inputs = synthetic()
        spec["source"]["years"][1]["numberFormat"] = "integer"
        with self.assertRaisesRegex(etl.SnapshotError, "formato"):
            etl.build_snapshot(inputs, spec)

    def test_contract_missing_in_a_year_fails(self) -> None:
        spec, inputs = synthetic()
        spec["groups"][1]["contracts"].append({"code": "SCLA"})
        with self.assertRaisesRegex(etl.SnapshotError, "SCLA"):
            etl.build_snapshot(inputs, spec)

    def test_contract_declared_from_a_later_year_is_not_required_before(self) -> None:
        spec, inputs = synthetic()
        spec["groups"][1]["contracts"].append({"code": "SCLA", "from": 2021})
        etl.build_snapshot(inputs, spec)

    def test_unexpected_header_fails(self) -> None:
        spec, inputs = synthetic()
        payload = OCC_A.replace("PERSONALE_TEMPO_PIENO_UOMINI", "PERSONALE_UOMINI").encode()
        inputs["2020Tutto.zip"] = zip_of({
            "2020Dati/RETRIBUZIONE_MEDIA_2020.CSV": RET_A.encode(), "2020Dati/OCCUPAZIONE_2020.CSV": payload,
            "2020Anagrafiche/CompartoContratto_2020.CSV": CC_A.encode(),
        })
        spec["source"]["years"][1]["members"]["occupazione"].update(bytes=len(payload), sha256=hashlib.sha256(payload).hexdigest())
        with self.assertRaisesRegex(etl.SnapshotError, "intestazione"):
            etl.build_snapshot(inputs, spec)


class CommittedSnapshotTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.spec = etl.load_spec(etl.DEFAULT_SPEC)
        cls.snapshot = etl.json.loads(etl.DEFAULT_DATA.read_text(encoding="utf-8"))

    def test_check_passes_offline(self) -> None:
        result = subprocess.run([sys.executable, "scripts/etl/rgs_retribuzioni_medie_snapshot.py", "--check"], cwd=ROOT, capture_output=True, text=True, check=False)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_magistrates_match_the_rgs_chart_2015_2024(self) -> None:
        # RGS, "Magistrature e personale equiparato: andamento della retribuzione media", thousands of euro.
        chart = {2015: 138, 2016: 138, 2017: 137, 2018: 137, 2019: 138, 2020: 136, 2021: 144, 2022: 148, 2023: 152, 2024: 158}
        for year, thousands in chart.items():
            cents = value(self.snapshot, "magistratura", year)["averageCents"]
            self.assertLess(abs(cents - thousands * 100_000), 100_000, year)

    def test_artifact_must_carry_the_locked_provenance(self) -> None:
        broken = copy.deepcopy(self.snapshot)
        broken["semantics"]["provenance"]["years"][0]["members"]["retribuzione"]["sha256"] = "0" * 64
        with self.assertRaisesRegex(etl.SnapshotError, "provenienza"):
            etl.validate_snapshot(broken, self.spec)

    @unittest.skipUnless(RAW_DIR, "zip RGS non disponibili in locale")
    def test_raw_zips_rebuild_the_committed_artifact(self) -> None:
        inputs = {y["filename"]: (Path(RAW_DIR) / y["filename"]).read_bytes() for y in self.spec["source"]["years"]}
        self.assertEqual(etl.encode(etl.build_snapshot(inputs, self.spec)), etl.DEFAULT_DATA.read_bytes())


if __name__ == "__main__":
    unittest.main()
