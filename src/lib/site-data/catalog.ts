import "server-only";

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { ARCHIVES, STORES, type SiteSource } from "@/lib/site-data/sources";
import { CONTENT_FOLDERS, contentEntries, registryEntries, type RegistryArtifact, type SiteFileEntry } from "@/lib/site-data/files";

export const REGISTRY_PATH = "scripts/ci/generated-artifacts.json";

let entries: ReadonlyMap<string, SiteFileEntry> | undefined;
export function siteFileEntries(): ReadonlyMap<string, SiteFileEntry> {
  if (entries) return entries;
  const root = process.cwd();
  const registry = JSON.parse(readFileSync(join(/* turbopackIgnore: true */ root, "scripts/ci/generated-artifacts.json"), "utf8")) as { artifacts: RegistryArtifact[] };
  const content = CONTENT_FOLDERS.flatMap((folder) => readdirSync(join(/* turbopackIgnore: true */ root, folder)).sort().map((name) => `${folder}/${name}`));
  const map = new Map<string, SiteFileEntry>();
  for (const entry of [...registryEntries(registry.artifacts), ...contentEntries(content)]) {
    if (map.has(entry.code)) throw new Error(`Codice dati ripetuto: ${entry.code}`);
    map.set(entry.code, entry);
  }
  entries = map;
  return map;
}

export type CatalogRow = Readonly<{ codice: string; titolo: string; dataset?: string; uso?: string }>;
export function siteCatalogRows(): CatalogRow[] {
  return [
    ...([...ARCHIVES, ...STORES] as readonly SiteSource[]).map(({ code, title, usage }) => ({ codice: code, titolo: title, ...(usage ? { uso: usage } : {}) })),
    ...[...siteFileEntries().values()].map(({ code, title, dataset }) => ({ codice: code, titolo: title, ...(dataset ? { dataset } : {}) })),
  ];
}
