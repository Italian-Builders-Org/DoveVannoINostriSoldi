import path from "node:path";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { parseLeggiDiBilancio, type LeggiDiBilancio } from "@/lib/leggi-di-bilancio";

/** Read while the static study page is built: no visit reads it again. */
export const loadLeggiDiBilancio = (): LeggiDiBilancio =>
  readCachedJsonSnapshot("leggi-di-bilancio", path.join(process.cwd(), "src/data/generated/leggi-di-bilancio.json"), 1_000_000, parseLeggiDiBilancio);
