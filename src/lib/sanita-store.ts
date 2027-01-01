import "server-only";

import path from "node:path";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { parseSanita, type Sanita } from "@/lib/sanita";
import { parseSanitaServizi, type SanitaServizi } from "@/lib/sanita-servizi";

/** Read at build time only, by the static page and by the static data files. */
export const loadSanita = (): Sanita =>
  readCachedJsonSnapshot("sanita", path.join(process.cwd(), "src/data/generated/sanita.json"), 200_000, parseSanita);
export const loadSanitaServizi = (): SanitaServizi =>
  readCachedJsonSnapshot("sanita-servizi", path.join(process.cwd(), "src/data/generated/sanita-servizi.json"), 200_000, parseSanitaServizi);
