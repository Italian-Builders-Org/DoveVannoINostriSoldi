import path from "node:path";

import "server-only";

import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import { assertScuolaRisultati, type ScuolaRisultati } from "@/lib/scuola-risultati-contract";

export const loadScuolaRisultati = (): ScuolaRisultati =>
  readCachedJsonSnapshot(
    "scuola-risultati",
    path.join(process.cwd(), "src/data/generated/scuola-risultati.json"),
    60_000,
    assertScuolaRisultati,
  );
