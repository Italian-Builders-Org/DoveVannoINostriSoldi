import path from "node:path";

import "server-only";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { assertDeficitPrestiti, type DeficitPrestiti } from "@/lib/deficit-prestiti-contract";

export const loadDeficitPrestiti = (): DeficitPrestiti =>
  readCachedJsonSnapshot(
    "deficit-prestiti",
    path.join(process.cwd(), "src/data/generated/deficit-prestiti.json"),
    60_000,
    assertDeficitPrestiti,
  );
