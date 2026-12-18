from __future__ import annotations

import json
import modulefinder
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CI_DIR = ROOT / "scripts" / "ci"
if str(CI_DIR) not in sys.path:
    sys.path.insert(0, str(CI_DIR))

import heavy_verification_cache as cache


class HeavyVerificationCacheTests(unittest.TestCase):
    def test_discovered_modules_are_in_declared_cache_inputs(self) -> None:
        for check_id, check in cache.CHECKS.items():
            declared = {path.resolve() for path in cache.declared_input_paths(check)}
            for script in check.discovery_scripts:
                finder = modulefinder.ModuleFinder(
                    [str(ROOT / "scripts/etl"), str(ROOT / "scripts/ci")]
                )
                finder.run_script(str(script))
                for name, module in finder.modules.items():
                    file_name = getattr(module, "__file__", None)
                    if not file_name or file_name.startswith("<"):
                        continue
                    path = Path(file_name).resolve()
                    if path.suffix != ".py" or "site-packages" in path.parts:
                        continue
                    if path.is_relative_to(ROOT):
                        self.assertIn(
                            path,
                            declared,
                            f"{check_id}: modulo importato {name} ({path}) assente dalla chiave",
                        )

    def test_cache_key_changes_when_a_policy_changes(self) -> None:
        check_id = "integrated-corpus-release"
        before = cache.cache_key(check_id)
        policy = cache.INTEGRATED_POLICY_PATHS[0]
        original = policy.read_bytes()
        try:
            policy.write_bytes(original + b"\n")
            after = cache.cache_key(check_id)
        finally:
            policy.write_bytes(original)
        self.assertNotEqual(before, after)

    def test_marker_validation_rejects_wrong_cache_key(self) -> None:
        check_id = "medical-device-spending-index"
        key = cache.cache_key(check_id)
        with tempfile.TemporaryDirectory() as directory:
            marker_path = Path(directory) / "marker.json"
            cache.write_marker(
                marker_path,
                check_id=check_id,
                cache_key_value="0" * 64,
                commit_sha="abc",
                workflow_run_id="1",
                workflow_run_number=2,
            )
            marker = json.loads(marker_path.read_text(encoding="utf-8"))
            self.assertEqual(marker["checkId"], check_id)
            with self.assertRaises(ValueError):
                cache.validate_marker(marker, expected_check_id=check_id, expected_cache_key=key)


if __name__ == "__main__":
    unittest.main()