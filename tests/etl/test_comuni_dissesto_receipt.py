"""Receipt pin for the Comuni in dissesto study payload stored in dvns_snapshots."""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RECEIPT = ROOT / "src" / "data" / "generated" / "comuni-dissesto.receipt.json"
PAYLOAD = "src/data/generated/comuni-dissesto.json"
SPEC = ROOT / "scripts" / "etl" / "specs" / "comuni-dissesto.source.json"


class ComuniDissestoReceiptTests(unittest.TestCase):
    def test_receipt_pins_the_document_and_the_spec_version(self) -> None:
        receipt = json.loads(RECEIPT.read_text(encoding="utf-8"))
        spec = json.loads(SPEC.read_text(encoding="utf-8"))
        self.assertEqual(receipt["schemaVersion"], 1)
        self.assertEqual(receipt["documentPath"], PAYLOAD)
        # A placeholder SHA would point the reader at no document in dvns_snapshots.
        self.assertRegex(receipt["codeSha"], r"^[0-9a-f]{40}$")
        self.assertNotEqual(receipt["codeSha"], "0" * 40)
        self.assertRegex(receipt["sourceSha256"], r"^[0-9a-f]{64}$")
        self.assertIsInstance(receipt["sourceBytes"], int)
        self.assertGreater(receipt["sourceBytes"], 0)
        self.assertEqual(receipt["version"], spec["version"])
        self.assertEqual(set(receipt), {"schemaVersion", "documentPath", "codeSha", "sourceSha256", "sourceBytes", "version"})

    def test_full_payload_is_excluded_from_git_and_registered(self) -> None:
        registry = json.loads((ROOT / "scripts" / "ci" / "generated-artifacts.json").read_text(encoding="utf-8"))
        self.assertIn(PAYLOAD, {item["path"] for item in registry["exclusions"]})
        files = {path for artifact in registry["artifacts"] for path in artifact["files"]}
        self.assertIn(RECEIPT.relative_to(ROOT).as_posix(), files)
        self.assertNotIn(PAYLOAD, files)
        ignored = subprocess.run(["git", "check-ignore", "-q", PAYLOAD], cwd=ROOT, check=False)
        self.assertEqual(ignored.returncode, 0, "il payload deve restare fuori da Git")

    def test_supabase_importer_carries_the_payload_as_a_document(self) -> None:
        # The page reads the payload from dvns_snapshots.documents: the importer must see it as a JSON
        # document and the receipt as a registered artifact, otherwise the study renders "non disponibile".
        sys.path.insert(0, str(ROOT / "scripts" / "etl"))
        from supabase_snapshot_documents import file_inventory

        registry = json.loads((ROOT / "scripts" / "ci" / "generated-artifacts.json").read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            generated = root / "src" / "data" / "generated"
            generated.mkdir(parents=True)
            (generated / "comuni-dissesto.json").write_text("{}", encoding="utf-8")
            (generated / "comuni-dissesto.receipt.json").write_text("{}", encoding="utf-8")
            narrowed = {**registry, "generatedDataRoots": ["src/data/generated"]}
            inventory = {item["path"]: item for item in file_inventory(root, narrowed)}
        self.assertEqual(inventory[PAYLOAD]["disposition"], "json-document")
        receipt = inventory[RECEIPT.relative_to(ROOT).as_posix()]
        self.assertEqual(receipt["groups"], ["comuni-dissesto"])


if __name__ == "__main__":
    unittest.main()
