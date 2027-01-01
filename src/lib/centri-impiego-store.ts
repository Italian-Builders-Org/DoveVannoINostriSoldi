import path from "node:path";

import "server-only";

import { assertCentriImpiego, type CentriImpiego } from "@/lib/centri-impiego-contract";
import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";

export const loadCentriImpiego = (): CentriImpiego =>
  readCachedJsonSnapshot(
    "centri-impiego",
    path.join(process.cwd(), "src/data/generated/centri-impiego.json"),
    60_000,
    assertCentriImpiego,
  );
