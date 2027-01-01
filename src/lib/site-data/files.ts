/**
 * Which published files the MCP reads, derived from the registry that every
 * generated file must join (scripts/ci/validate-generated-artifacts.py). A new
 * study is therefore reachable the day it is published, with nothing to add
 * here. Kept free of imports: next.config.ts uses it to package the same files.
 */
export type RegistryArtifact = Readonly<{
  id: string; owner: string; files: readonly string[];
  /** The dataset that already answers for this file; `only` keeps it out of the generic reader. */
  mcp?: Readonly<{ dataset: string; only?: boolean }>;
}>;
export type SiteFileEntry = Readonly<{
  code: string; title: string; artifact: string | null; dataset: string | null;
  kind: "file" | "receipt" | "directory"; path: string; meta: string | null;
}>;

const DATA_ROOTS = ["src/data/", "src/content/"];
/** Folders whose files are published by a page without joining the registry. */
export const CONTENT_FOLDERS = [
  "src/content/studies", "src/content/reports", "src/data", "src/data/editorial-snapshots",
  "public/data/reports", "public/mappe/ilva", "public/studi/dai-fondi-ai-posti/v1.3",
] as const;
/** Checksums and image lists of the site itself: nothing to consult. */
export const isNotData = (path: string): boolean => path === "src/data/supabase-chunk-digests.json" || path === "src/data/region-crests-manifest.json";
export const DATA_FILE = /\.(?:jsonl?(?:\.gz)?|csv)$/u;

const stem = (path: string): string => path
  .replace(/^src\/(?:data\/generated|data\/editorial-snapshots|content\/[a-z]+|data)\//u, "")
  .replace(/^public\/(?:mappe|studi|data)\//u, "")
  .replace(/(?:\.receipt|\.data)?\.(?:jsonl|json|csv)(?:\.gz)?$/u, "")
  // A checksum in the name would change the code at every update.
  .replace(/-[0-9a-f]{12}$/u, "");
const codeOf = (path: string): string => stem(path).toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "");
const isDirectory = (path: string): boolean => !/\.[a-z0-9]+$/iu.test(path);

export function registryEntries(artifacts: readonly RegistryArtifact[]): SiteFileEntry[] {
  const entries: SiteFileEntry[] = [];
  for (const artifact of artifacts) {
    if (artifact.mcp?.only) continue;
    const files = artifact.files.filter((file) => DATA_ROOTS.some((root) => file.startsWith(root)) && (isDirectory(file) || /\.jsonl?(?:\.gz)?$/u.test(file)));
    const metas = new Set(files.filter((file) => file.endsWith(".meta.json")));
    const main = files.filter((file) => !metas.has(file) && !(file.endsWith(".json.gz") && files.includes(file.slice(0, -3))));
    const paired = new Set<string>();
    for (const path of main) {
      const base = path.replace(/(?:\.data)?\.jsonl?(?:\.gz)?$/u, "");
      const meta = metas.has(`${base}.meta.json`) ? `${base}.meta.json` : null;
      if (meta) paired.add(meta);
      entries.push({
        code: codeOf(path), artifact: artifact.id, dataset: artifact.mcp?.dataset ?? null, path, meta,
        title: main.length > 1 ? `${artifact.owner} · ${stem(path)}` : artifact.owner,
        kind: isDirectory(path) ? "directory" : path.endsWith(".receipt.json") ? "receipt" : "file",
      });
    }
    for (const path of metas) {
      if (!paired.has(path)) entries.push({ code: codeOf(path), title: `${artifact.owner} · ${stem(path)}`, artifact: artifact.id, dataset: artifact.mcp?.dataset ?? null, kind: "file", path, meta: null });
    }
  }
  return entries;
}

export function contentEntries(paths: readonly string[]): SiteFileEntry[] {
  const names = paths.map((path) => path.slice(path.lastIndexOf("/") + 1));
  return paths.filter((path, at) => DATA_FILE.test(path) && !isNotData(path)
    // Two folders keep a copy of the same report: one is enough.
    && names.indexOf(names[at]!) === at).map((path) => ({
    // A report may be published both whole and as a sheet of the same name.
    code: path.endsWith(".csv") && paths.includes(path.replace(/\.csv$/u, ".json")) ? `${codeOf(path)}-tabella` : codeOf(path),
    title: `Dati della pagina: ${stem(path).replace(/[-/]+/gu, " ")}`,
    artifact: null, dataset: null, kind: "file" as const, path, meta: null,
  }));
}

/** What the reading route must carry with it. */
export function siteDataRuntimeFiles(artifacts: readonly RegistryArtifact[]): string[] {
  return [
    "scripts/ci/generated-artifacts.json",
    ...CONTENT_FOLDERS.flatMap((folder) => [`${folder}/*.json`, `${folder}/*.csv`]),
    ...registryEntries(artifacts).flatMap((entry) => [entry.kind === "directory" ? `${entry.path}/*` : entry.path, ...(entry.meta ? [entry.meta] : [])]),
  ];
}
