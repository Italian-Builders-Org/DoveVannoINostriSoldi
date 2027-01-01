import path from "node:path";

import "server-only";

import { assertConsolati, type Consolati } from "@/lib/consolati-contract";
import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";

export const loadConsolati = (): Consolati =>
  readCachedJsonSnapshot("consolati", path.join(process.cwd(), "src/data/generated/consolati.json"), 150_000, assertConsolati);
