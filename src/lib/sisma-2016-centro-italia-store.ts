import path from "node:path";

import "server-only";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { assertSisma2016Snapshot, type Sisma2016Snapshot } from "@/lib/sisma-2016-centro-italia-contract";

export const loadSisma2016Snapshot = (): Sisma2016Snapshot =>
  readCachedJsonSnapshot(
    "sisma-2016-centro-italia",
    path.join(process.cwd(), "src/data/generated/sisma-2016-centro-italia.json"),
    120_000,
    assertSisma2016Snapshot,
  );