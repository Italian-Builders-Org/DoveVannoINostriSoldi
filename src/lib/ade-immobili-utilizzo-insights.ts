import "server-only";

import { join } from "node:path";
import { readCachedJsonSnapshot } from "@/lib/data/read-json-snapshot";
import type { buildAdeImmobiliHousingInsights } from "@/lib/data/ade-immobili-utilizzo-derive";

export type { HousingTerritoryInsight } from "@/lib/data/ade-immobili-utilizzo-derive";

const snapshot = readCachedJsonSnapshot(
  "ade-immobili-editorial",
  join(process.cwd(), "src/data/editorial-snapshots/ade-immobili.json"),
  2 * 1024 * 1024,
  (raw) => raw,
) as { housing: ReturnType<typeof buildAdeImmobiliHousingInsights> };

const { national, provinces, byProvince } = snapshot.housing;

export function getAdeImmobiliHousingInsights(provincia?: string | null) {
  const code = provincia?.trim().toUpperCase() || null;
  const selected = code && /^[A-Z]{2}$/.test(code) ? byProvince[code] ?? null : null;
  return { national, provinces, selectedProvince: selected, requestedProvince: code };
}
