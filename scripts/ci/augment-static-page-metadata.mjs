/**
 * One-shot helper: wrap static `export const metadata` objects with publicPageMetadata().
 * Skips dynamic route segments, redirect-only pages, and files already using the helper.
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
const appRoot = path.join(repositoryRoot, "src", "app");

async function collectStaticPageFiles(directory, segments = []) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isFile() && entry.name === "page.tsx") {
      if (!segments.some((segment) => segment.startsWith("["))) {
        files.push({
          filePath: path.join(directory, entry.name),
          routePath: segments.length === 0 ? "/" : `/${segments.join("/")}`,
        });
      }
      continue;
    }
    if (entry.isDirectory()) {
      files.push(...await collectStaticPageFiles(path.join(directory, entry.name), [...segments, entry.name]));
    }
  }
  return files;
}

function shouldSkip(source) {
  if (source.includes("publicPageMetadata(")) return true;
  if (source.includes("mergePublicPageMetadata(")) return true;
  if (source.includes("generateMetadata")) return true;
  if (source.includes("permanentRedirect(")) return true;
  if (!source.includes("export const metadata")) return true;
  return false;
}

function transform(source, routePath) {
  const exportMatch = source.match(/export const metadata(?:: Metadata)?\s*=\s*\{/);
  if (!exportMatch) return null;
  const start = exportMatch.index;
  let depth = 0;
  let end = start + exportMatch[0].length - 1;
  for (let i = end; i < source.length; i += 1) {
    const char = source[i];
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  const objectLiteral = source.slice(start + exportMatch[0].length - 1, end + 1);
  const inner = objectLiteral.slice(1, -1).trim();
  const replacement = `export const metadata = publicPageMetadata({\n  path: ${JSON.stringify(routePath)},\n  ${inner}\n});`;
  let next = `${source.slice(0, start)}${replacement}${source.slice(end + 1)}`;
  if (!next.includes('from "@/lib/page-metadata"')) {
    const importMatch = next.match(/^import .+ from .+;\n/m);
    if (importMatch) {
      const insertAt = importMatch.index + importMatch[0].length;
      next = `${next.slice(0, insertAt)}import { publicPageMetadata } from "@/lib/page-metadata";\n${next.slice(insertAt)}`;
    } else {
      next = `import { publicPageMetadata } from "@/lib/page-metadata";\n${next}`;
    }
  }
  if (next.includes('import type { Metadata } from "next";')) {
    next = next.replace(/\nimport type \{ Metadata \} from "next";/, "");
  }
  return next;
}

const files = await collectStaticPageFiles(appRoot);
let updated = 0;
for (const { filePath, routePath } of files) {
  const source = await readFile(filePath, "utf8");
  if (shouldSkip(source)) continue;
  const next = transform(source, routePath);
  if (next && next !== source) {
    await writeFile(filePath, next);
    updated += 1;
    console.log(`updated ${path.relative(repositoryRoot, filePath)} (${routePath})`);
  }
}
console.log(`Done. Updated ${updated} pages.`);