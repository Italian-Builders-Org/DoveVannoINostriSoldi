#!/usr/bin/env python3
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "etl" / "anac_operator_awards_index.py"
FIXTURE_AWARDEES = ROOT / "tests" / "fixtures" / "anac-awardees" / "awardees.csv"
FIXTURE_AWARDS = ROOT / "tests" / "fixtures" / "anac-awardees" / "awards.csv"


class AnacOperatorAwardsIndexTests(unittest.TestCase):
    def test_fixture_build_has_no_tax_ids_and_searchable_names(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            output = Path(temp_dir) / "index"
            completed = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT),
                    "--fixture",
                    "--awardees-input",
                    str(FIXTURE_AWARDEES),
                    "--awards-input",
                    str(FIXTURE_AWARDS),
                    "--output",
                    str(output),
                ],
                cwd=ROOT,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(completed.returncode, 0, completed.stderr)
            meta = json.loads((output / "meta.json").read_text(encoding="utf-8"))
            self.assertEqual(meta["dataset"], "anac-operator-awards-index")
            self.assertEqual(meta["privacy"]["containsOperatorTaxIds"], False)
            self.assertEqual(meta["privacy"]["containsOperatorTaxIdHashes"], False)
            self.assertGreaterEqual(meta["totals"]["operators"], 2)
            check = subprocess.run(
                [sys.executable, str(SCRIPT), "--check", "--output", str(output)],
                cwd=ROOT,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(check.returncode, 0, check.stderr)

    def test_validate_meta_rejects_duplicate_and_omitted_shard_ids(self) -> None:
        etl_dir = str(ROOT / "scripts" / "etl")
        if etl_dir not in sys.path:
            sys.path.insert(0, etl_dir)
        import anac_operator_awards_index as mod

        spec, spec_sha = mod.load_source_spec(mod.DEFAULT_SPEC)
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            completed = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPT),
                    "--fixture",
                    "--awardees-input",
                    str(FIXTURE_AWARDEES),
                    "--awards-input",
                    str(FIXTURE_AWARDS),
                    "--output",
                    str(output),
                ],
                cwd=ROOT,
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(completed.returncode, 0, completed.stderr)
            meta = json.loads((output / "meta.json").read_text(encoding="utf-8"))
            meta["shards"] = [meta["shards"][0]] * 256
            with self.assertRaisesRegex(mod.ContractError, "shards non validi"):
                mod.validate_all(meta, output=output, specification=spec, specification_sha=spec_sha)

    def test_parse_jsonl_bytes_rejects_split_and_concatenated_lines(self) -> None:
        etl_dir = str(ROOT / "scripts" / "etl")
        if etl_dir not in sys.path:
            sys.path.insert(0, etl_dir)
        import etl_runtime

        # 16 lines with 16 objects overall, but line 1 is split and line 3 has two objects.
        malformed = (
            b'{"a":\n1}\n{"b":2},{"c":3}\n'
            + b'{"x":1}\n' * 13
        )
        with self.assertRaises(json.JSONDecodeError):
            etl_runtime.parse_jsonl_bytes(malformed)
        with self.assertRaises(UnicodeDecodeError):
            etl_runtime.parse_jsonl_bytes(b'{"a":"\xff"}\n')
        with self.assertRaises(json.JSONDecodeError):
            etl_runtime.parse_jsonl_bytes(b'\xef\xbb\xbf{"a":1}\n')
        with self.assertRaises(json.JSONDecodeError):
            etl_runtime.parse_jsonl_bytes(b'{"a":1}\n\xef\xbb\xbf{"b":2}\n')

    def test_fast_gzip_compress_matches_stdlib_gzip_bytes(self) -> None:
        import gzip

        etl_dir = str(ROOT / "scripts" / "etl")
        if etl_dir not in sys.path:
            sys.path.insert(0, etl_dir)
        import etl_runtime

        payload = b'{"hello":"world","n":123}\n' * 32
        self.assertEqual(
            etl_runtime.fast_gzip_compress(payload, compresslevel=9, canonical_os=False),
            gzip.compress(payload, compresslevel=9, mtime=0),
        )
        self.assertEqual(
            etl_runtime.fast_gzip_compress(payload, compresslevel=6, canonical_os=False),
            gzip.compress(payload, compresslevel=6, mtime=0),
        )

    def test_default_workers_validates_env_override(self) -> None:
        import os
        from unittest.mock import patch

        etl_dir = str(ROOT / "scripts" / "etl")
        if etl_dir not in sys.path:
            sys.path.insert(0, etl_dir)
        import etl_runtime

        fallback = max(1, min(os.cpu_count() or 1, 16))
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("DVNS_ETL_WORKERS", None)
            self.assertEqual(etl_runtime.default_workers(), fallback)
        for blank in ("", "   "):
            with patch.dict(os.environ, {"DVNS_ETL_WORKERS": blank}):
                self.assertEqual(etl_runtime.default_workers(), fallback)
        with patch.dict(os.environ, {"DVNS_ETL_WORKERS": " 3 "}):
            self.assertEqual(etl_runtime.default_workers(), 3)
        with patch.dict(os.environ, {"DVNS_ETL_WORKERS": "64"}):
            self.assertEqual(etl_runtime.default_workers(cap=8), 8)
        for invalid in ("abc", "2.5", "0", "-1"):
            with patch.dict(os.environ, {"DVNS_ETL_WORKERS": invalid}):
                with self.assertRaisesRegex(ValueError, "DVNS_ETL_WORKERS"):
                    etl_runtime.default_workers()


if __name__ == "__main__":
    unittest.main()
