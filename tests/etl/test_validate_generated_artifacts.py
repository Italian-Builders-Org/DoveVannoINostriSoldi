"""Regression tests for the generated-artifact registry boundary."""

from __future__ import annotations

import copy
import importlib.util
import json
import os
import sys
import threading
import time
from pathlib import Path
from subprocess import CompletedProcess
from unittest import TestCase, main
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "ci" / "validate-generated-artifacts.py"
SPEC = importlib.util.spec_from_file_location("validate_generated_artifacts", SCRIPT)
assert SPEC and SPEC.loader
validator = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = validator
SPEC.loader.exec_module(validator)


class GeneratedArtifactsRegistryTests(TestCase):
    def test_committed_registry_passes_schema_validation_with_education_atlas(self) -> None:
        registry = json.loads(
            (ROOT / "scripts/ci/generated-artifacts.json").read_text(encoding="utf-8")
        )

        self.assertEqual(validator.validate_schema(registry), [])

    def test_committed_registry_references_existing_files_and_directories(self) -> None:
        # Directories go through the stat-mode branch, which must not rely on posixpath internals.
        registry = json.loads(
            (ROOT / "scripts/ci/generated-artifacts.json").read_text(encoding="utf-8")
        )

        self.assertEqual(validator.validate_references(registry), [])

    def test_shared_inventory_rejects_an_unapproved_third_owner(self) -> None:
        registry = json.loads(
            (ROOT / "scripts/ci/generated-artifacts.json").read_text(encoding="utf-8")
        )
        education = next(
            item for item in registry["artifacts"] if item["id"] == "education-atlas"
        )
        third_owner = copy.deepcopy(education)
        third_owner["id"] = "unrelated-artifact"
        third_owner["publication"] = None
        registry["artifacts"].append(third_owner)

        errors = validator.validate_schema(registry)

        self.assertTrue(
            any(
                "docs/SOURCE_SNAPSHOT_INVENTORY.md" in error
                and "duplicate file mapping" in error
                for error in errors
            ),
            errors,
        )


class OfflineCheckCommandTests(TestCase):
    REGISTRY = {
        "artifacts": [
            {"id": "shell-check", "offlineCheck": {"coveredBy": "standalone", "command": "bash scripts/etl/x_check.sh"}}
        ]
    }

    def test_command_runs_with_the_executable_resolved_on_path(self) -> None:
        # On Windows a bare "bash" reaches System32's WSL launcher before PATH.
        with patch("shutil.which", return_value="/resolved/bash") as which, patch.object(
            validator.subprocess, "run", return_value=CompletedProcess([], 0, "", "")
        ) as run:
            executed, _, failed, _, skipped = validator.run_offline_checks(self.REGISTRY)

        which.assert_called_once_with("bash")
        self.assertEqual(run.call_args.args[0], ["/resolved/bash", "scripts/etl/x_check.sh"])
        self.assertEqual((executed, failed), (["shell-check: bash scripts/etl/x_check.sh"], []))

    def test_skipped_ids_never_reach_the_worker_pool(self) -> None:
        with patch("shutil.which", return_value="/resolved/bash"), patch.object(validator.subprocess, "run") as run:
            executed, _, failed, timings, skipped = validator.run_offline_checks(
                self.REGISTRY, skip_artifact_ids=frozenset({"shell-check"})
            )

        run.assert_not_called()
        self.assertEqual((executed, failed, timings, skipped), ([], [], [], ["shell-check"]))

    def test_missing_executable_fails_the_check_without_running_it(self) -> None:
        with patch("shutil.which", return_value=None), patch.object(validator.subprocess, "run") as run:
            executed, _, failed, _, skipped = validator.run_offline_checks(self.REGISTRY)

        run.assert_not_called()
        self.assertEqual(executed, [])
        self.assertEqual(len(failed), 1)
        self.assertIn("eseguibile non trovato nel PATH", failed[0])

    def test_checks_run_concurrently_and_report_in_registry_order(self) -> None:
        registry = {
            "artifacts": [
                {"id": f"check-{i}", "offlineCheck": {"coveredBy": "standalone", "command": f"bash c{i}.sh"}}
                for i in range(3)
            ]
        }
        both_started = threading.Barrier(2, timeout=5)

        def fake_run(parts, **_):
            # check-0 and check-1 only finish if both are running at once; check-1 finishes first.
            if parts[1] in ("c0.sh", "c1.sh"):
                both_started.wait()
                if parts[1] == "c0.sh":
                    time.sleep(0.2)
            return CompletedProcess(parts, 0, "", "")

        with patch.dict(os.environ, {"DVNS_SNAPSHOT_CHECK_WORKERS": "2"}), patch(
            "shutil.which", return_value="/resolved/bash"
        ), patch.object(validator.subprocess, "run", side_effect=fake_run):
            executed, _, failed, timings, _ = validator.run_offline_checks(registry)

        self.assertEqual(failed, [])
        self.assertEqual(executed, [f"check-{i}: bash c{i}.sh" for i in range(3)])
        self.assertEqual([art_id for art_id, _ in timings], ["check-0", "check-1", "check-2"])


if __name__ == "__main__":
    main()
