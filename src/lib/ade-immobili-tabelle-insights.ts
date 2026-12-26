import "server-only";

import { join } from "node:path";
import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import type { AdeImmobiliTabelleInsights } from "@/lib/data/ade-immobili-tabelle-derive";

const snapshot = readCachedJsonSnapshot(
  "ade-immobili-editorial",
  join(process.cwd(), "src/data/editorial-snapshots/ade-immobili.json"),
  2 * 1024 * 1024,
  (raw) => raw,
) as { tables: AdeImmobiliTabelleInsights };

export function getAdeImmobiliTabelleInsights(): AdeImmobiliTabelleInsights {
  return snapshot.tables;
}
