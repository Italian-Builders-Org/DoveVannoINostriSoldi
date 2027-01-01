import path from "node:path";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { parseFondiManovre, type FondiManovre } from "@/lib/fondi-manovre";

/** Read while the static study page is built: no visit reads it again. */
export const loadFondiManovre = (): FondiManovre =>
  readCachedJsonSnapshot("fondi-manovre", path.join(process.cwd(), "src/data/generated/fondi-manovre.json"), 1_000_000, parseFondiManovre);
