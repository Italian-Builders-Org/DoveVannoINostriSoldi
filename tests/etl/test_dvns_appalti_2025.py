"""DVNS Appalti 2025: regole sugli importi, costruzione su dati sintetici, loader e permessi SQL."""

import ast
import contextlib
import gzip
import hashlib
import io
import json
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
ETL = ROOT / "scripts" / "etl"
sys.path.insert(0, str(ETL))

import dvns_appalti_2025_build as build  # noqa: E402
import dvns_appalti_2025_load as load  # noqa: E402

SPEC = ETL / "specs" / "dvns-appalti-2025.source.json"
SCHEMA = "dvns_appalti_2025"
READERS = {"dvns_vercel_preview", "dvns_vercel_prod", "dvns_vercel_build", "dvns_vercel_canary"}
APPALTO = "CONTRATTO D'APPALTO"
OK = "positive-exact-cent"


def read_sql(name):
    text = (ETL / name).read_text(encoding="utf-8")
    return re.sub(r"--[^\n]*", "", text)


def schema_tables():
    """{tabella: {colonna: definizione}} dallo schema."""
    tables = {}
    for name, body in re.findall(rf"CREATE TABLE IF NOT EXISTS {SCHEMA}\.(\w+) \((.*?)\n\);", read_sql("dvns_appalti_2025_schema.sql"), re.S):
        columns = {}
        for line in body.splitlines():
            parts = line.strip().rstrip(",").split(None, 1)
            if parts and parts[0] != "PRIMARY":
                columns[parts[0]] = parts[1]
        tables[name] = columns
    return tables


def loader_tables():
    """{tabella: (file, colonne)} letto dal codice del loader, senza eseguirlo."""
    tree = ast.parse((ETL / "dvns_appalti_2025_load.py").read_text(encoding="utf-8"))
    tables = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and getattr(node.func, "id", None) == "load_table_jsonl_gz":
            _, path, table, columns = node.args[:4]
            tables[table.value] = (path.right.value, ast.literal_eval(columns))
    return tables


class RulesTest(unittest.TestCase):
    def assert_excluded(self, result, flag):
        clean, ok, found, reason = result
        self.assertIsNone(clean)
        self.assertIs(ok, False)
        self.assertEqual(found, flag)
        self.assertTrue(reason)

    def assert_kept(self, result, amount, flag):
        clean, ok, found, _ = result
        self.assertEqual(clean, amount)
        self.assertIs(ok, True)
        self.assertEqual(found, flag)

    def test_normalize_procedure_class(self):
        cases = [
            ("AFFIDAMENTO DIRETTO", APPALTO, "affidamento_diretto"),
            ("AFFIDAMENTO DIRETTO A SOCIETA' IN HOUSE", APPALTO, "affidamento_diretto_in_house"),
            ("AFFIDAMENTO DIRETTO", "CONTRATTO D'APPALTO DISCENDENTE DA ACCORDO QUADRO/CONVENZIONE SENZA SUCCESSIVO CONFRONTO COMPETITIVO", "adesione_aq"),
            ("PROCEDURA APERTA", APPALTO, "procedura_aperta"),
            (None, None, "non_disponibile"),
        ]
        for procedure, realization, expected in cases:
            with self.subTest(procedure=procedure, realization=realization):
                self.assertEqual(build.normalize_procedure_class(procedure, realization), expected)

    def test_detect_amount_anomaly_hard_and_soft(self):
        detect = build.detect_amount_anomaly
        # Esclusi dai totali: 13,46 miliardi su un lotto da 3.224 euro, affidamento diretto oltre 10 milioni,
        # contratto discendente da accordo quadro da 500 milioni in su.
        self.assert_excluded(detect(13464890154.0, OK, 3224.0, "altra_procedura", "SERVIZI", False, False, APPALTO), "award_lot_ratio_gt_10x")
        self.assert_excluded(detect(5206930488.0, OK, 5206930488.0, "affidamento_diretto", "SERVIZI", False, False, APPALTO), "extreme_direct_award_gt_10m")
        self.assert_excluded(
            detect(3184951910.0, OK, 3184951910.0, "adesione_aq", "SERVIZI", False, True, "CONTRATTO DISCENDENTE DA ACCORDO QUADRO"),
            "extreme_derived_aq_gt_500m",
        )
        # Solo segnalati: servizio idrico in house oltre il miliardo, servizi a 180 mila euro (soglia 140 mila).
        self.assert_kept(
            detect(17367530034.85, OK, 17367530034.85, "affidamento_diretto_in_house", "SERVIZI", False, False, APPALTO),
            17367530034.85, "large_in_house_or_concession_gt_1b",
        )
        self.assert_kept(detect(180000.0, OK, 180000.0, "affidamento_diretto", "SERVIZI", False, False, APPALTO), 180000.0, "direct_above_threshold")
        self.assert_kept(detect(35000.0, OK, 38000.0, "affidamento_diretto", "SERVIZI", False, False, APPALTO), 35000.0, None)

    def test_missing_zero_and_invalid_amounts_stay_distinct(self):
        detect = build.detect_amount_anomaly
        self.assertEqual(detect(None, "missing", 1000.0, "procedura_aperta", "SERVIZI", False, False, APPALTO), (None, True, None, None))
        self.assert_kept(detect(0.0, "zero", 1000.0, "procedura_aperta", "SERVIZI", False, False, APPALTO), 0.0, None)
        self.assert_excluded(detect(-5.0, "negative", 1000.0, "procedura_aperta", "SERVIZI", False, False, APPALTO), "negative_or_invalid")
        self.assert_excluded(detect(500.0, "conflicting", 1000.0, "procedura_aperta", "SERVIZI", False, False, APPALTO), "negative_or_invalid")
        for raw in (None, "", "n.d.", "nan", "inf"):
            self.assertIsNone(build.parse_amount(raw), raw)
        self.assertEqual(build.parse_amount("0"), 0.0)

    def test_thresholds_are_applied_on_the_right_side(self):
        detect = build.detect_amount_anomaly
        # I lavori hanno una soglia più alta dei servizi; sulla soglia esatta non c'è segnalazione.
        self.assert_kept(detect(145000.0, OK, 145000.0, "affidamento_diretto", "LAVORI", False, False, APPALTO), 145000.0, None)
        self.assert_kept(detect(145000.0, OK, 145000.0, "affidamento_diretto", "SERVIZI", False, False, APPALTO), 145000.0, "direct_above_threshold")
        self.assert_kept(detect(140000.0, OK, 140000.0, "affidamento_diretto", "SERVIZI", False, False, APPALTO), 140000.0, None)
        self.assert_kept(detect(200000.0, OK, 20000.0, "procedura_aperta", "SERVIZI", False, False, APPALTO), 200000.0, "award_lot_ratio_2x_10x")
        self.assert_excluded(detect(200001.0, OK, 20000.0, "procedura_aperta", "SERVIZI", False, False, APPALTO), "award_lot_ratio_gt_10x")
        self.assert_excluded(detect(1e9, OK, 1e9, "procedura_aperta", "LAVORI", False, False, APPALTO), "extreme_single_contract_gt_1b")
        self.assert_kept(detect(1e9, OK, 1e9, "procedura_aperta", "LAVORI", False, False, "CONTRATTO DI CONCESSIONE"), 1e9, "large_in_house_or_concession_gt_1b")
        self.assertIsNone(build.clean_lot_amount(1e9, OK, "procedura_aperta", False, False, APPALTO))
        self.assertEqual(build.clean_lot_amount(1e9, OK, "procedura_aperta", True, False, "ACCORDO QUADRO"), 1e9)

    def test_compute_concentration(self):
        top, top1, top3, hhi = build.compute_concentration({"op-1": 500.0, "op-2": 300.0, "op-3": 100.0, "op-4": 100.0})
        self.assertEqual((top, top1, top3, hhi), ("op-1", 0.5, 0.9, 0.36))

    def test_concentration_without_positive_amounts_is_missing(self):
        self.assertEqual(build.compute_concentration({}), (None, None, None, None))
        self.assertEqual(build.compute_concentration({"op-1": 0.0, "op-2": -10.0}), (None, None, None, None))
        # A parità di importo vince il riferimento più basso, qualunque sia l'ordine di arrivo.
        self.assertEqual(build.compute_concentration({"op-2": 10.0, "op-1": 10.0})[0], "op-1")


def write_gz(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(gzip.compress("".join(json.dumps(r) + "\n" for r in rows).encode("utf-8")))


def award(cig, amount, lot=None, procedure="AFFIDAMENTO DIRETTO", realization=APPALTO, attribution="single-operator", year=2025):
    return {
        "cig": cig, "awardId": f"a-{cig}", "amount": amount, "amountStatus": OK, "attribution": attribution, "awardedAt": f"{year}-03-10",
        "procedure": {
            "cigYear": year, "authorityRef": "auth-esterno", "authorityLabel": "Societa &amp; Figli", "description": "Lavori PNRR d'arredo",
            "cpvCode": "45000000", "cpvLabel": "Lavori", "category": "LAVORI", "procedure": procedure, "realization": realization,
            "state": "ATTIVO", "lotAmount": amount if lot is None else lot, "lotAmountStatus": OK,
        },
    }


def write_fixture(root):
    data = root / "data"
    direct = [award(f"C{i}", 50000.0) for i in range(3)]
    shared = award("RTI", 90000.0, procedure="PROCEDURA APERTA", attribution="multipart")
    wrong = award("ERR", 200000000.0, lot=1000.0, procedure="PROCEDURA APERTA")
    frame = award("AQ", 300000.0, procedure="PROCEDURA APERTA", realization="ACCORDO QUADRO")
    outside = award("EXT", 7000.0)
    old = award("OLD", 7000.0, year=2024)
    ipa = [a["cig"] for a in [*direct, shared, wrong, frame]] + ["NONE", "NOWIN"]
    write_gz(data / "anac-procurement-cpv" / "00.jsonl.gz", [{"procedures": [{"cig": "NONE", "rawCode": "33100000", "description": "Farmaci"}]}])
    write_gz(data / "anac-entity-procurement-page" / "entities" / "00.jsonl.gz", [
        {
            "codiceIpa": "c_x", "codiceFiscaleEnte": "00000000000",
            "procedures": [{"cig": c, "publishedAt": "2025-02-01"} for c in ipa],
            "awards": [
                {k: direct[0][k] for k in ("cig", "awardId", "amount", "amountStatus", "attribution", "awardedAt")},
                {"cig": "NOWIN", "awardId": "a-NOWIN", "amount": 1000.0, "amountStatus": OK, "attribution": "no-awardee", "awardedAt": "2025-04-01"},
            ],
        },
        {"codiceIpa": "c_vuoto", "procedures": [], "awards": []},
    ])
    pack, index = b"", []
    for ref, awards in (("op-00000001", [*direct, shared, wrong, outside, old]), ("op-00000002", [shared, frame])):
        block = gzip.compress(json.dumps({"awards": awards}).encode("utf-8"))
        index.append({"ref": ref, "name": f"Impresa {ref}", "yearMax": 2025, "detail": {"blocks": [{"offset": len(pack), "bytes": len(block)}]}})
        pack += block
    write_gz(data / "anac-operator-history" / "00.jsonl.gz", index)
    (data / "anac-operator-history" / "00.pack").write_bytes(pack)
    (data / "anac-entity-procurement-coverage.json").write_text(json.dumps({
        "coverage": {"procedures": {"primaryRows": 10}},
        "amounts": {"procedureLot": {"positiveSum": "1000000"}, "awardContributionInCohort": {"positiveSum": "1000000"}},
        "reconciliation": {"awardPairsInCohort": 8},
    }), encoding="utf-8")
    (root / "ipa.tsv").write_text(
        "Codice_IPA\tCodice_comune_ISTAT\tDenominazione_ente\tCodice_fiscale_ente\tTipologia\tCodice_Categoria\n"
        "c_x\t1272\tComune di Prova\t11111111111\tPubbliche Amministrazioni\tL6\n", encoding="utf-8")
    (root / "istat.json").write_text(json.dumps([{"istat": "001272", "nome": "Torino", "provincia": "Torino", "regione": "Piemonte"}]), encoding="utf-8")
    (root / "single.json").write_text(json.dumps([{
        "indicatore": "lotti_con_una_sola_offerta", "periodo": "2025", "dimensione": "area", "categoria": "Centro",
        "sottocategoria": "", "valore": 28.5, "unita": "%", "fonte_id": "ted_aggiudicazioni",
    }]), encoding="utf-8")


def run_build(root, out):
    argv = ["build", "--data-dir", str(root / "data"), "--ipa-tsv", str(root / "ipa.tsv"), "--istat-json", str(root / "istat.json"),
            "--single-bid-json", str(root / "single.json"), "--out-dir", str(out)]
    with mock.patch.object(sys, "argv", argv), contextlib.redirect_stdout(io.StringIO()):
        build.main()
    receipt = json.loads((out / "receipt.json").read_text(encoding="utf-8"))
    rows = {name.split(".")[0]: [json.loads(line) for line in gzip.decompress((out / name).read_bytes()).decode("utf-8").splitlines()]
            for name in receipt["files"]}
    return receipt, rows


class BuildTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.root = Path(tmp.name)
        write_fixture(cls.root)
        cls.receipt, cls.rows = run_build(cls.root, cls.root / "out")
        cls.contracts = {c["cig"]: c for c in cls.rows["contracts"]}

    def test_each_award_counts_once_and_shared_awards_are_not_attributed(self):
        self.assertNotIn("OLD", self.contracts)
        self.assertEqual(self.contracts["C0"]["award_count"], 1)
        self.assertEqual(self.contracts["C0"]["award_amount_raw"], 50000.0)
        shared = self.contracts["RTI"]
        self.assertEqual((shared["award_amount_clean"], shared["winner_count"], shared["is_rti_or_group"]), (90000.0, 2, True))
        links = [w for w in self.rows["contract_winners"] if w["cig"] == "RTI"]
        self.assertEqual(len(links), 2)
        self.assertTrue(all(w["is_shared"] and w["attributed_amount_clean"] is None for w in links))
        suppliers = {s["supplier_ref"]: s for s in self.rows["suppliers"]}
        self.assertEqual(suppliers["op-00000001"]["total_attributed_clean"], 157000.0)
        self.assertEqual(suppliers["op-00000002"]["total_attributed_clean"], 300000.0)

    def test_anomalies_stay_visible_and_totals_reconcile(self):
        wrong = self.contracts["ERR"]
        self.assertEqual((wrong["award_amount_raw"], wrong["award_amount_clean"], wrong["is_amount_clean"]), (200000000.0, None, False))
        self.assertEqual([e["cig"] for e in self.receipt["topAnomalyExamples"]], ["ERR"])
        empty = self.contracts["NONE"]
        self.assertEqual((empty["has_award"], empty["award_amount_raw"], empty["cpv_division"]), (False, None, "33"))
        self.assertEqual(self.contracts["NOWIN"]["attribution"], "no-awardee")
        kpi = self.receipt["nationalKpis"]
        self.assertEqual((kpi["cigs_total"], kpi["cigs_awarded"], kpi["cigs_unawarded"]), (9, 8, 1))
        self.assertEqual(kpi["award_raw_sum"], 200548000.0)
        self.assertEqual(kpi["award_clean_sum"], 548000.0)
        self.assertEqual(kpi["award_clean_no_aq_sum"], 248000.0)
        # Il lettore del sito rifiuta ripartizioni che non tornano con il totale.
        for dimension in ("sector", "cpv_division", "procedure_class", "region", "month"):
            part = [b for b in self.rows["agg_breakdowns"] if b["dimension"] == dimension]
            self.assertEqual(sum(b["cigs_count"] for b in part), kpi["cigs_total"], dimension)
            self.assertEqual(sum(b["award_clean"] for b in part), kpi["award_clean_sum"], dimension)

    def test_authorities_geography_and_repeated_direct_awards(self):
        authorities = {a["authority_id"]: a for a in self.rows["authorities"]}
        self.assertEqual(set(authorities), {"ipa:c_x", "auth-esterno"})
        town, outside = authorities["ipa:c_x"], authorities["auth-esterno"]
        self.assertEqual((town["istat_code"], town["region"], town["cf_ente"]), ("001272", "Piemonte", "00000000000"))
        self.assertEqual((town["top1_supplier_ref"], town["distinct_suppliers_count"]), ("op-00000002", 2))
        self.assertEqual((outside["name"], outside["region"], outside["hhi"]), ("Societa & Figli", None, None))
        self.assertTrue(self.contracts["EXT"]["is_pnrr"])
        [pair] = self.rows["agg_repeated_direct_awards"]
        self.assertEqual((pair["contracts_count"], pair["total_clean"], pair["threshold_eur"]), (3, 150000.0, 150000))
        self.assertIs(pair["exceeds_single_threshold"], False)

    def test_output_matches_loader_and_schema(self):
        tables, loaded = schema_tables(), loader_tables()
        self.assertEqual(set(loaded), set(tables) - {"agg_national_kpis", "metadata"})
        self.assertEqual({f for f, _ in loaded.values()}, set(self.receipt["files"]))
        for table, (_, columns) in loaded.items():
            self.assertEqual(set(columns), set(tables[table]), table)
            self.assertTrue(self.rows[table], table)
            for row in self.rows[table]:
                # Il loader scrive NULL per una chiave assente: una rinomina passerebbe in silenzio.
                self.assertEqual(set(row), set(columns), table)
                for column, definition in tables[table].items():
                    if "NOT NULL" in definition or "PRIMARY KEY" in definition:
                        self.assertIsNotNone(row[column], f"{table}.{column}")

    def test_receipt_matches_spec_and_output_is_reproducible(self):
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        self.assertEqual((self.receipt["schemaVersion"], self.receipt["dataset"]), (spec["schemaVersion"], spec["dataset"]))
        self.assertIs(self.receipt["privacy"]["containsPersonalTaxIds"], spec["privacy"]["containsPersonalTaxIds"])
        self.assertLessEqual(set(self.receipt["licences"].values()), {s["licence"] for s in spec["sources"]})
        cutoffs = []
        for source in spec["sources"]:
            value = source.get("cutoff", [])
            cutoffs += list(value.values()) if isinstance(value, dict) else [value] if value else []
        self.assertEqual({c[:10] for c in cutoffs}, {c[:10] for c in self.receipt["cutoff"].values()})
        for name, meta in self.receipt["files"].items():
            self.assertEqual(hashlib.sha256((self.root / "out" / name).read_bytes()).hexdigest(), meta["sha256"])
        again, _ = run_build(self.root, self.root / "again")
        self.assertEqual(again["files"], self.receipt["files"])


class LoaderTest(unittest.TestCase):
    def refuse(self, env):
        """Avvia main senza dati né indici e con la rete bloccata: deve fermarsi prima di ogni chiamata."""
        argv = ["load", "--build-dir", "assente", "--indexes-sql", "assente.sql", "--skip-data", "--skip-indexes"]
        blocked = AssertionError("il loader ha provato a contattare il database")
        with mock.patch.dict(os.environ, env, clear=True), mock.patch.object(sys, "argv", argv), \
                mock.patch.object(load, "run_sql", side_effect=blocked), \
                mock.patch.object(load.urllib.request, "urlopen", side_effect=blocked), \
                contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit) as stop:
            load.main()
        self.assertIsInstance(stop.exception.code, str)
        return stop.exception.code

    def test_refuses_missing_or_malformed_project_ref(self):
        for ref in (None, "", "   ", "abc/../altro", "https://esempio.supabase.co"):
            env = {"SUPABASE_ACCESS_TOKEN": "finto"}
            if ref is not None:
                env["DVNS_SUPABASE_PROJECT_REF"] = ref
            with self.subTest(ref=ref):
                message = self.refuse(env)
                self.assertIn("DVNS_SUPABASE_PROJECT_REF", message)
                self.assertNotIn("finto", message)

    def test_refuses_missing_token(self):
        self.assertIn("SUPABASE_ACCESS_TOKEN", self.refuse({"DVNS_SUPABASE_PROJECT_REF": "a" * 20}))

    def test_project_ref_is_checked_before_any_request(self):
        with mock.patch.dict(os.environ, {"DVNS_SUPABASE_PROJECT_REF": "a" * 20}, clear=True):
            self.assertEqual(load.api_url(), f"https://api.supabase.com/v1/projects/{'a' * 20}/database/query")
        with mock.patch.dict(os.environ, {}, clear=True), mock.patch.object(load.urllib.request, "urlopen") as urlopen, \
                self.assertRaises(SystemExit):
            load.run_sql("finto", "select 1", retries=1)
        urlopen.assert_not_called()

    def test_sql_literals(self):
        self.assertEqual([load.sql_lit(v) for v in (None, 0, 0.0, True, False, "")], ["NULL", "0", "0.0", "true", "false", "''"])
        self.assertEqual(load.sql_lit("l'ente\x00"), "'l''ente'")

    def test_index_statements_keep_the_rls_block_whole(self):
        text = (ETL / "dvns_appalti_2025_indexes_rls.sql").read_text(encoding="utf-8")
        statements = load.split_statements(text)
        blocks = [s for s in statements if s.startswith("DO $$")]
        self.assertEqual(len(blocks), 1)
        self.assertTrue(blocks[0].endswith("END $$;"))
        self.assertIn("ENABLE ROW LEVEL SECURITY", blocks[0])
        self.assertEqual(len(statements) - 1, read_sql("dvns_appalti_2025_indexes_rls.sql").split("DO $$")[0].count(";") + text.count("ANALYZE "))


class PermissionsTest(unittest.TestCase):
    def setUp(self):
        self.tables = schema_tables()
        self.indexes = read_sql("dvns_appalti_2025_indexes_rls.sql")
        self.sql = read_sql("dvns_appalti_2025_schema.sql") + self.indexes

    def test_every_table_has_rls_and_a_read_policy(self):
        self.assertGreaterEqual(len(self.tables), 11)
        self.assertEqual(len(self.tables), len(re.findall(r"CREATE TABLE", self.sql, re.I)))
        listed = re.findall(r"'(\w+)'", re.search(r"FOREACH t IN ARRAY ARRAY\[(.*?)\]", self.indexes, re.S).group(1))
        self.assertEqual(sorted(listed), sorted(self.tables))
        self.assertIn(f"ALTER TABLE {SCHEMA}.%I ENABLE ROW LEVEL SECURITY", self.indexes)
        self.assertNotRegex(self.sql, r"(?i)(DISABLE|NO FORCE) ROW LEVEL SECURITY")
        policies = re.findall(r"CREATE POLICY .*? FOR (\w+) TO ([\w, ]+?) USING", self.sql)
        self.assertEqual(len(policies), len(re.findall(r"CREATE POLICY", self.sql, re.I)))
        for command, roles in policies:
            self.assertEqual(command, "SELECT")
            self.assertEqual(set(roles.split(", ")), READERS)

    def test_grants_are_read_only_and_limited_to_site_readers(self):
        grants = re.findall(r"GRANT (.+?) ON (.+?) TO ([^;]+);", self.sql, re.I | re.S)
        self.assertEqual(len(grants), len(re.findall(r"\bGRANT\b", self.sql, re.I)))
        self.assertIn(("USAGE", f"SCHEMA {SCHEMA}"), {(g[0], g[1]) for g in grants})
        self.assertIn(("SELECT", f"ALL TABLES IN SCHEMA {SCHEMA}"), {(g[0], g[1]) for g in grants})
        for privilege, target, roles in grants:
            self.assertIn(privilege, {"USAGE", "SELECT"}, target)
            self.assertEqual(set(roles.split(", ")), READERS)

    def test_suppliers_carry_no_tax_code(self):
        for table in ("suppliers", "contract_winners", "contracts"):
            for column in self.tables[table]:
                self.assertNotRegex(column, r"(^|_)(cf|piva|vat|tax|fiscal|fiscale)(_|$)")


if __name__ == "__main__":
    unittest.main()
