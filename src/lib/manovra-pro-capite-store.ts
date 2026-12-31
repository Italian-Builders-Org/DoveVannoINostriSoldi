import path from "node:path";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { parsePopolazione, type Popolazione } from "@/lib/manovra-pro-capite";

/** Ten kilobytes, parsed once per instance. */
export const loadPopolazione = (): Popolazione =>
  readCachedJsonSnapshot("manovra-2027-popolazione", path.join(process.cwd(), "src/data/generated/manovra-2027-popolazione.json"), 100_000, parsePopolazione);
