#!/usr/bin/env python3
"""Contract tests for the entity-local -> national ANAC operator crosswalk.

The comune and entity pages publish per-entity operator refs (op-NNNNNN)
while the national operator pages use op-NNNNNNNN.  A wrong crosswalk would
send a reader to the page of a different company, so every check here fails
closed instead of skipping an operator.
"""
from __future__ import annotations

import gzip
import importlib.util
import json
import sqlite3
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "etl" / "anac_entity_operator_refs.py"
FIXTURE_AWARDEES = ROOT / "tests" / "fixtures" / "anac-awardees" / "awardees.csv"
FIXTURE_AWARDS = ROOT / "tests" / "fixtures" / "anac-awardees" / "awards.csv"

sys.path.insert(0, str(ROOT / "scripts" / "etl"))
SPEC = importlib.util.spec_from_file_location("anac_entity_operator_refs", SCRIPT)
assert SPEC and SPEC.loader
MODULE = importlib.util.module_from_spec(SPEC)
sys.modules["anac_entity_operator_refs"] = MODULE
SPEC.loader.exec_module(MODULE)


def national_record(ref: str, name: str, award_count: int) -> dict[str, object]:
    return {"ref": ref, "name": name, "awardCount": award_count}


def entity_record(awards: list[tuple[str, str, list[str]]], operators: int) -> dict[str, object]:
    return {
        "codiceIpa": "c_test",
        "operators": [{"ref": f"op-{index:06d}"} for index in range(1, operators + 1)],
        "awards": [
            {"cig": cig, "awardId": award_id, "operatorRefs": refs}
            for cig, award_id, refs in awards
        ],
    }


class NationalRefMapTests(unittest.TestCase):
    def test_sorted_tax_codes_get_published_national_refs(self) -> None:
        refs = MODULE.national_ref_map(
            ["AAA", "BBB"],
            [national_record("op-00000001", "ALFA", 2), national_record("op-00000002", "BETA", 1)],
            [national_record("op-00000001", "ALFA", 2), national_record("op-00000002", "BETA", 1)],
        )
        self.assertEqual(refs, {"AAA": "op-00000001", "BBB": "op-00000002"})

    def test_any_difference_from_published_index_fails(self) -> None:
        rebuilt = [national_record("op-00000001", "ALFA", 2), national_record("op-00000002", "BETA", 1)]
        for published in (
            [national_record("op-00000001", "ALFA", 2), national_record("op-00000002", "GAMMA", 1)],
            [national_record("op-00000001", "ALFA", 3), national_record("op-00000002", "BETA", 1)],
            [national_record("op-00000001", "ALFA", 2)],
            [*rebuilt, national_record("op-00000003", "DELTA", 1)],
        ):
            with self.subTest(published=published):
                with self.assertRaises(MODULE.ContractError):
                    MODULE.national_ref_map(["AAA", "BBB"], rebuilt, published)

    def test_tax_code_count_must_match_rebuilt_records(self) -> None:
        with self.assertRaises(MODULE.ContractError):
            MODULE.national_ref_map(
                ["AAA"],
                [national_record("op-00000001", "ALFA", 2), national_record("op-00000002", "BETA", 1)],
                [national_record("op-00000001", "ALFA", 2), national_record("op-00000002", "BETA", 1)],
            )


class EntityCrosswalkTests(unittest.TestCase):
    national = {"AAA": "op-00000010", "BBB": "op-00000020", "CCC": "op-00000030"}

    def pairs(self, mapping: dict[tuple[str, str], list[str]]):
        return lambda cig, award_id: mapping.get((cig, award_id), [])

    def test_local_refs_follow_entity_sorted_tax_codes(self) -> None:
        record = entity_record(
            [("CIG1", "1", ["op-000001", "op-000002"]), ("CIG2", "1", ["op-000002"]), ("CIG3", "1", [])],
            operators=2,
        )
        pairs = self.pairs({("CIG1", "1"): ["CCC", "BBB"], ("CIG2", "1"): ["CCC"]})
        self.assertEqual(
            MODULE.entity_national_refs(record, pairs, self.national),
            {"op-000001": "op-00000020", "op-000002": "op-00000030"},
        )

    def test_award_operator_mismatch_fails(self) -> None:
        # CIG2 publishes op-000001 (BBB) but the national awardees say CCC.
        record = entity_record(
            [("CIG1", "1", ["op-000001", "op-000002"]), ("CIG2", "1", ["op-000001"])],
            operators=2,
        )
        pairs = self.pairs({("CIG1", "1"): ["BBB", "CCC"], ("CIG2", "1"): ["CCC"]})
        with self.assertRaises(MODULE.ContractError):
            MODULE.entity_national_refs(record, pairs, self.national)

    def test_operator_count_mismatch_fails(self) -> None:
        record = entity_record([("CIG1", "1", ["op-000001"])], operators=2)
        pairs = self.pairs({("CIG1", "1"): ["BBB"]})
        with self.assertRaises(MODULE.ContractError):
            MODULE.entity_national_refs(record, pairs, self.national)

    def test_tax_code_missing_from_national_index_fails(self) -> None:
        record = entity_record([("CIG1", "1", ["op-000001"])], operators=1)
        pairs = self.pairs({("CIG1", "1"): ["ZZZ"]})
        with self.assertRaises(MODULE.ContractError):
            MODULE.entity_national_refs(record, pairs, self.national)

    def test_award_without_national_awardees_but_local_refs_fails(self) -> None:
        record = entity_record([("CIG1", "1", ["op-000001"])], operators=1)
        with self.assertRaises(MODULE.ContractError):
            MODULE.entity_national_refs(record, self.pairs({}), self.national)


class ArtifactCheckTests(unittest.TestCase):
    def write_shards(self, root: Path, rows: list[dict[str, object]]) -> None:
        entities = root / "entities"
        entities.mkdir(parents=True, exist_ok=True)
        for bucket in MODULE.BUCKETS:
            with gzip.GzipFile(entities / f"{bucket}.jsonl.gz", "wb", mtime=0) as stream:
                for row in rows:
                    if MODULE.bucket_of(str(row["codiceIpa"])) == bucket:
                        stream.write(MODULE.canonical_line(row))

    def build_fixture(self, temp: Path, profile_awards: list[dict[str, object]], operators: int) -> dict[str, Path]:
        """National index from the awardees fixture plus one entity profile."""
        index = temp / "index"
        national = MODULE.national
        connection = sqlite3.connect(temp / "national.sqlite")
        observed = date(2026, 9, 8)
        national.prepare_db(connection)
        national.load_awards(connection, FIXTURE_AWARDS, FIXTURE_AWARDS.name, "utf-8-sig", observed)
        national.load_relations(connection, FIXTURE_AWARDEES, FIXTURE_AWARDEES.name, "utf-8-sig")
        national.award_operator_counts(connection)
        index.mkdir()
        with gzip.GzipFile(index / "search.jsonl.gz", "wb", mtime=0) as stream:
            for record in national.build_operator_records(connection, award_limit=0):
                record.pop("awards")
                stream.write(MODULE.canonical_line(record))
        connection.close()
        (index / "meta.json").write_text('{"dataset":"anac-operator-awards-index"}\n', encoding="utf-8")
        profiles = temp / "profiles"
        self.write_shards(profiles, [
            {"codiceIpa": "c_test", "operators": [{"ref": f"op-{i:06d}"} for i in range(1, operators + 1)], "awards": profile_awards},
            {"codiceIpa": "c_empty", "operators": [], "awards": []},
        ])
        (profiles / "meta.json").write_text(json.dumps({"totals": {"operators": operators}}) + "\n", encoding="utf-8")
        spec = json.loads(MODULE.DEFAULT_SPEC.read_text(encoding="utf-8"))
        spec["profiles"]["sha256"] = MODULE.sha256_path(profiles / "meta.json")
        spec["operatorIndex"]["sha256"] = MODULE.sha256_path(index / "meta.json")
        spec["operatorIndex"]["searchSha256"] = MODULE.sha256_path(index / "search.jsonl.gz")
        spec_path = temp / "spec.json"
        spec_path.write_text(json.dumps(spec), encoding="utf-8")
        return {"index": index, "profiles": profiles, "spec": spec_path, "output": temp / "out"}

    def run_generate(self, paths: dict[str, Path]) -> dict[str, object]:
        return MODULE.generate(
            awards=FIXTURE_AWARDS, awardees=FIXTURE_AWARDEES, output=paths["output"],
            specification_path=paths["spec"], profiles=paths["profiles"], index=paths["index"],
            fixture=True, generated_at="2026-12-02T00:00:00Z",
        )

    def test_fixture_build_maps_entity_operators_and_passes_check(self) -> None:
        # Fixture tax codes sort as 11111111115 (op-00000001), 12345678903 (op-00000002).
        awards = [
            {"cig": "A000000001", "awardId": "100", "operatorRefs": ["op-000001", "op-000002"]},
            {"cig": "B000000002", "awardId": "200", "operatorRefs": ["op-000002"]},
        ]
        with tempfile.TemporaryDirectory() as temp_dir:
            paths = self.build_fixture(Path(temp_dir), awards, operators=2)
            meta = self.run_generate(paths)
            self.assertEqual(meta["totals"], {"entities": 1, "operators": 2, "distinctNationalRefs": 2})
            rows = [
                row for bucket in MODULE.BUCKETS
                for row in MODULE.iter_shard(paths["output"] / "entities" / f"{bucket}.jsonl.gz")
            ]
            self.assertEqual(rows, [{"codiceIpa": "c_test", "nationalRefs": {"op-000001": "op-00000001", "op-000002": "op-00000002"}}])
            text = b"".join(
                gzip.decompress((paths["output"] / "entities" / f"{bucket}.jsonl.gz").read_bytes())
                for bucket in MODULE.BUCKETS
            ).decode()
            self.assertNotIn("12345678903", text)
            self.assertNotIn("11111111115", text)
            MODULE.check_artifact(paths["output"], paths["spec"], profiles=paths["profiles"], index=paths["index"])

    def test_fixture_build_aborts_when_profile_disagrees_with_awardees(self) -> None:
        awards = [
            {"cig": "A000000001", "awardId": "100", "operatorRefs": ["op-000001", "op-000002"]},
            {"cig": "B000000002", "awardId": "200", "operatorRefs": ["op-000001"]},
        ]
        with tempfile.TemporaryDirectory() as temp_dir:
            paths = self.build_fixture(Path(temp_dir), awards, operators=2)
            with self.assertRaises(MODULE.ContractError):
                self.run_generate(paths)
            self.assertFalse(paths["output"].exists())

    def test_check_rejects_crosswalk_after_profiles_change(self) -> None:
        awards = [{"cig": "B000000002", "awardId": "200", "operatorRefs": ["op-000001"]}]
        with tempfile.TemporaryDirectory() as temp_dir:
            paths = self.build_fixture(Path(temp_dir), awards, operators=1)
            self.run_generate(paths)
            (paths["profiles"] / "meta.json").write_text('{"totals":{"operators":1},"regenerated":true}\n', encoding="utf-8")
            with self.assertRaises(MODULE.ContractError):
                MODULE.check_artifact(paths["output"], paths["spec"], profiles=paths["profiles"], index=paths["index"])

    def test_record_validator_rejects_tax_codes_and_bad_refs(self) -> None:
        good = {"codiceIpa": "c_test", "nationalRefs": {"op-000001": "op-00000010"}}
        MODULE.validate_record(good, {"op-000001"}, "row")
        for bad in (
            {"codiceIpa": "c_test", "nationalRefs": {"op-000001": "op-0000010"}},
            {"codiceIpa": "c_test", "nationalRefs": {"op-00000001": "op-00000010"}},
            {"codiceIpa": "c_test", "nationalRefs": {"op-000001": "op-00000010"}, "cf": "AAA"},
            {"codiceIpa": "c_test", "nationalRefs": {}},
        ):
            with self.subTest(bad=bad):
                with self.assertRaises(MODULE.ContractError):
                    MODULE.validate_record(bad, {"op-000001"}, "row")
        with self.assertRaises(MODULE.ContractError):
            MODULE.validate_record(good, {"op-000001", "op-000002"}, "row")
        with self.assertRaises(MODULE.ContractError):
            MODULE.validate_record(
                {"codiceIpa": "c_test", "nationalRefs": {"op-000001": "op-00000010", "op-000002": "op-00000010"}},
                {"op-000001", "op-000002"},
                "row",
            )


if __name__ == "__main__":
    unittest.main()
