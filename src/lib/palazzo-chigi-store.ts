import "server-only";

import path from "node:path";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { parseCapitoli, parsePalazzoChigi, type Capitoli, type PalazzoChigi } from "@/lib/palazzo-chigi";

/** Read by static pages at build time and by the yearly API, whose answers the CDN keeps. */
export const loadPalazzoChigi = (): PalazzoChigi =>
  readCachedJsonSnapshot("palazzo-chigi", path.join(process.cwd(), "src/data/generated/palazzo-chigi.json"), 200_000, parsePalazzoChigi);

const parseItems = (value: unknown): Capitoli => parseCapitoli(value, loadPalazzoChigi().totali);
/** Read only at build time, by the page and by the static file of the items. */
export const loadCapitoli = (): Capitoli =>
  readCachedJsonSnapshot("palazzo-chigi-capitoli", path.join(process.cwd(), "src/data/generated/palazzo-chigi-capitoli.json"), 1_500_000, parseItems);
