import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";

const testDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(testDirectory, "..");
const manifest = JSON.parse(
  await readFile(join(projectRoot, "src/data/region-crests-manifest.json"), "utf8"),
);
const regionCodes = Object.keys(manifest.regions).sort();
const localEntries = Object.entries(manifest.regions).filter(([, entry]) => entry.asset);

test("manifest copre tutti i 20 codici ISTAT con simboli locali", () => {
  assert.deepEqual(
    regionCodes,
    Array.from({ length: 20 }, (_, index) => String(index + 1).padStart(2, "0")),
  );
  assert.equal(manifest.coverage.totalRegions, 20);
  assert.equal(manifest.coverage.localAssetCount, 20);
  assert.equal(manifest.coverage.metadataVerifiedCount, 20);
  assert.equal(manifest.coverage.fallbackCount, 0);
  assert.deepEqual(manifest.coverage.fallbackCodes, []);
  assert.equal(localEntries.length, 20);
  assert.equal(localEntries.filter(([, entry]) => entry.assetType === "commons-crest").length, 19);
  assert.equal(localEntries.filter(([, entry]) => entry.assetType === "commons-regional-flag").length, 1);
  for (const [code, entry] of Object.entries(manifest.regions)) {
    assert.ok(entry.name, code + ": nome mancante");
    assert.ok(entry.asset, code + ": asset locale mancante");
    assert.ok(["commons-crest", "commons-regional-flag"].includes(entry.assetType));
    assert.ok(entry.asset.startsWith("/region-crests/") && entry.asset.endsWith(".svg"));
    assert.ok(entry.assetFile.startsWith("public/region-crests/") && entry.assetFile.endsWith(".svg"));
    assert.ok(entry.sourceUrl.startsWith("https://upload.wikimedia.org/wikipedia/commons/"));
    assert.ok(entry.sourcePage.startsWith("https://commons.wikimedia.org/wiki/File:"));
    assert.ok(["Public domain", "CC BY-SA 3.0", "CC BY-SA 4.0"].includes(entry.license));
    assert.ok(entry.licenseUrl.startsWith("https://"));
    assert.ok(entry.author, code + ": autore mancante");
    assert.ok(entry.attribution, code + ": attribuzione mancante");
    assert.match(entry.sha1, /^[a-f0-9]{40}$/);
    assert.ok(Number.isInteger(entry.width) && entry.width > 0);
    assert.ok(Number.isInteger(entry.height) && entry.height > 0);
  }
});

test("ogni SVG locale è presente, hashato e senza contenuto eseguibile o riferimenti esterni", async () => {
  for (const [code, entry] of localEntries) {
    const svg = await readFile(join(projectRoot, entry.assetFile), "utf8");
    assert.ok(svg.toLowerCase().includes("<svg"), code + ": root SVG mancante");
    assert.doesNotMatch(svg, new RegExp("<(script|foreignObject|iframe|object|embed|audio|video|form)", "i"));
    assert.doesNotMatch(svg, new RegExp(" on[a-z]+[[:space:]]*=", "i"));
    assert.ok(!svg.includes('href="http') && !svg.includes('xlink:href="http'));
    assert.ok(!svg.includes('href="//') && !svg.includes('xlink:href="//'));
    assert.ok(!svg.match(new RegExp("url\\([[:space:]]*[\"']?(https?:|//)", "i")));
    const hash = createHash("sha1").update(svg).digest("hex");
    assert.equal(hash, entry.sha1, code + ": hash locale diverso dal manifest");
  }
});

test("RegionCrest usa asset locali, label semantiche e fallback accessibile", async () => {
  const [component, css] = await Promise.all([
    readFile(join(projectRoot, "src/components/region-crest.tsx"), "utf8"),
    readFile(join(projectRoot, "src/components/region-crest.module.css"), "utf8"),
  ]);
  assert.ok(component.includes('from "next/image"'));
  assert.ok(component.includes("src={entry.asset}"));
  assert.ok(component.includes("unoptimized"));
  assert.ok(component.includes('loading={loading}'));
  assert.ok(component.includes('loading?: "eager" | "lazy"'));
  // Lazy by default since the 2026-12-01 perf audit (crests up to 591 KB, twenty per table); a lazy
  // image already in the viewport still loads at once. tests/prefetch-budget.test.mjs owns the default.
  assert.ok(component.includes('loading = "lazy"'));
  assert.ok(component.includes('alt={decorative ? "" :'));
  assert.ok(component.includes("Bandiera regionale"));
  assert.ok(component.includes("data-region-crest-type"));
  assert.ok(component.includes('data-region-crest="fallback"'));
  assert.ok(component.includes("Stemma non disponibile per"));
  assert.match(css, /\.crest \{[\s\S]*?overflow: visible;/);
  assert.doesNotMatch(css, /\.crest \{[\s\S]*?border:/);
  assert.doesNotMatch(css, /\.crest \{[\s\S]*?background:/);
  assert.match(css, /\.image \{[\s\S]*?width: 100%;[\s\S]*?height: 100%;[\s\S]*?object-fit: contain;/);
  for (const route of ["src/app/regioni/page.tsx", "src/app/territori/page.tsx"]) {
    const source = await readFile(join(projectRoot, route), "utf8");
    assert.ok(source.includes("RegionCrest"), route + ": integrazione mancante");
  }
});

test("la home resta hub verso Comuni e territori; le tabelle regionali restano contenute", async () => {
  const home = await readFile(join(projectRoot, "src/app/page.tsx"), "utf8");
  const pathways = await readFile(join(projectRoot, "src/components/home-pathways.tsx"), "utf8");
  assert.match(home, /HomePathways/);
  assert.match(home, /buildHomeItalyFunnel/);
  // The Comuni map is linked once from the hero and once from the "Le mappe" mosaic,
  // not again from the Comuni topic.
  const maps = await readFile(join(projectRoot, "src/lib/immersive-maps.ts"), "utf8");
  assert.ok(home.includes('href="/comuni/mappa"'), "la home deve collegare la mappa dei Comuni");
  assert.ok(maps.includes('href: "/comuni/mappa"'), "il mosaico Le mappe deve includere i Comuni");
  assert.match(pathways, /href=\{`\/territori\/lazio\?anno=\$\{siope\.year\}`\}/);
  assert.match(pathways, /regionTerritoryPath\("Calabria"\)/);
  for (const cssPath of ["src/app/regioni/regioni.module.css", "src/app/territori/territori.module.css"]) {
    const css = await readFile(join(projectRoot, cssPath), "utf8");
    assert.doesNotMatch(css, /overflow-x:\s*visible/i);
  }
  for (const route of ["src/app/regioni/page.tsx", "src/app/territori/page.tsx"]) {
    const source = await readFile(join(projectRoot, route), "utf8");
    assert.ok(source.includes("table-scroll"), route + ": contenitore tabella mancante");
  }
});
