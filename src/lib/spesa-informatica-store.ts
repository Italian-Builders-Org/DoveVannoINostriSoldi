import path from "node:path";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { parseSpesaInformatica, type SpesaInformatica } from "@/lib/spesa-informatica";

/** Read while the static study page is built: no visit reads it again. */
export const loadSpesaInformatica = (): SpesaInformatica =>
  readCachedJsonSnapshot("spesa-informatica", path.join(process.cwd(), "src/data/generated/spesa-informatica.json"), 500_000, parseSpesaInformatica);
